import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../ConfirmDialog';

function findElement(
  node: unknown,
  predicate: (el: { type: unknown; props: Record<string, unknown> }) => boolean,
): { type: unknown; props: Record<string, unknown> } | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findElement(item, predicate);
      if (hit) return hit;
    }
    return null;
  }
  const el = node as { type?: unknown; props?: Record<string, unknown> };
  if (el.props && predicate({ type: el.type, props: el.props })) return { type: el.type, props: el.props };
  if (el.props?.children) return findElement(el.props.children, predicate);
  return null;
}

describe('ConfirmDialog & intégrations A26', () => {
  afterEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('rend ConfirmDialog via ModalDialog uniquement quand open=true et câble Annuler / Confirmer', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const closed = renderToStaticMarkup(
      createElement(ConfirmDialog, {
        open: false,
        titleId: 'c-title',
        title: 'Confirmer ?',
        message: 'Action critique',
        onConfirm,
        onCancel,
      }),
    );
    expect(closed).toBe('');

    const el = createElement(ConfirmDialog, {
      open: true,
      titleId: 'c-title',
      title: 'Abandonner ?',
      message: 'Cette action met fin au contrat.',
      confirmLabel: 'Abandonner',
      cancelLabel: 'Annuler',
      onConfirm,
      onCancel,
    });
    const html = renderToStaticMarkup(el);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('Abandonner ?');
    expect(html).toContain('Cette action met fin au contrat.');
    expect(html).toContain('Annuler');

    // Vérification du câblage des boutons dans le footer passé à ModalDialog
    vi.resetModules();
    vi.doMock('react', async () => {
      const actual = await vi.importActual<typeof import('react')>('react');
      return { ...actual, useRef: <T,>(init: T) => ({ current: init }) };
    });
    const { ConfirmDialog: IsolatedConfirmDialog } = await import('../ConfirmDialog');
    const modalEl = IsolatedConfirmDialog({
      open: true,
      titleId: 'c-title',
      title: 'Abandonner ?',
      message: 'Cette action met fin au contrat.',
      confirmLabel: 'Abandonner',
      cancelLabel: 'Annuler',
      onConfirm,
      onCancel,
    });
    const footer = (modalEl as { props: { footer: unknown } }).props.footer;
    const cancelBtn = findElement(
      footer,
      (e) => e.type === 'button' && e.props.children === 'Annuler',
    );
    const confirmBtn = findElement(
      footer,
      (e) => e.props.children === 'Abandonner' && typeof e.props.onClick === 'function',
    );
    expect(cancelBtn).not.toBeNull();
    expect(confirmBtn).not.toBeNull();

    (cancelBtn!.props.onClick as () => void)();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    (confirmBtn!.props.onClick as () => void)();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('PreloadErrorDialog : intercepte vite:preloadError sans window.confirm, annule ou recharge', async () => {
    vi.resetModules();

    const listeners = new Map<string, Set<(e: Event) => void>>();
    const winStub = {
      addEventListener: (evt: string, cb: (e: Event) => void) => {
        if (!listeners.has(evt)) listeners.set(evt, new Set());
        listeners.get(evt)!.add(cb);
      },
      removeEventListener: (evt: string, cb: (e: Event) => void) => {
        listeners.get(evt)?.delete(cb);
      },
    };
    const states: unknown[] = [];
    let stateCursor = 0;

    vi.doMock('react', async () => {
      const actual = await vi.importActual<typeof import('react')>('react');
      return {
        ...actual,
        useState: <T,>(init: T | (() => T)) => {
          const idx = stateCursor++;
          if (!(idx in states)) {
            states[idx] = typeof init === 'function' ? (init as () => T)() : init;
          }
          const setter = (next: T | ((prev: T) => T)) => {
            states[idx] =
              typeof next === 'function' ? (next as (prev: T) => T)(states[idx] as T) : next;
          };
          return [states[idx] as T, setter] as const;
        },
        useEffect: (fn: () => void | (() => void)) => {
          fn();
        },
        useRef: <T,>(init: T) => ({ current: init }),
      };
    });

    const bus = await import('../../pwa/preloadErrorBus');
    const { PreloadErrorDialog } = await import('../PreloadErrorDialog');

    const detach = bus.attachPreloadErrorListener(winStub);
    const preventDefault = vi.fn();
    for (const cb of listeners.get('vite:preloadError') ?? []) {
      cb({ preventDefault } as unknown as Event);
    }
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(bus.isPreloadErrorPending()).toBe(true);

    const onReload = vi.fn();
    const renderDlg = () => {
      stateCursor = 0;
      return PreloadErrorDialog({ onReload });
    };

    const opened = renderDlg() as { props: Record<string, unknown> };
    expect(opened.props.open).toBe(true);

    // Annuler (« Plus tard ») : ferme sans recharger
    (opened.props.onCancel as () => void)();
    expect(onReload).not.toHaveBeenCalled();
    expect(bus.isPreloadErrorPending()).toBe(false);

    const closed = renderDlg() as { props: Record<string, unknown> };
    expect(closed.props.open).toBe(false);

    // Confirmer (« Recharger ») : déclenche le rechargement
    for (const cb of listeners.get('vite:preloadError') ?? []) {
      cb({ preventDefault: vi.fn() } as unknown as Event);
    }
    const reopened = renderDlg() as { props: Record<string, unknown> };
    expect(reopened.props.open).toBe(true);
    (reopened.props.onConfirm as () => void)();
    expect(onReload).toHaveBeenCalledTimes(1);

    detach();
    bus.dismissPreloadError();
  });

  it('MapEditorPage : confirmation non native pour supprimer une carte ou un tronçon (Annuler vs Supprimer)', async () => {
    vi.resetModules();

    const deleteDevRecordMock = vi.fn().mockResolvedValue(undefined);
    const sampleMapRecord = {
      id: 'map-1',
      name: 'Secteur Test',
      description: '10×10',
      data: {
        id: 'map-1',
        code: 'M1',
        title: 'Secteur Test',
        subtitle: '',
        description: '',
        winType: 'ESCAPE',
        map: [
          [0, 0, 0],
          [0, 1, 0],
          [0, 0, 0],
        ],
        doors: [],
        salvagers: [{ x: 1, y: 1, dir: 0 }],
        entryPoints: [],
        extractionTiles: [{ x: 1, y: 1 }],
        startBlips: [],
        maxTurns: 10,
      },
    };
    const sampleSegmentRecord = {
      id: 'seg-1',
      name: 'Tronçon Test',
      description: 'couloir',
      data: {
        id: 'seg-1',
        name: 'Tronçon Test',
        kind: 'corridor',
        tiles: Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => 1)),
        doors: [],
      },
    };

    const listDevRecordsMock = vi.fn(async (col: string) =>
      col === 'dev_maps' ? [sampleMapRecord] : [sampleSegmentRecord],
    );

    vi.doMock('../../net/devTools', () => ({
      listDevRecords: listDevRecordsMock,
      saveDevRecord: vi.fn(),
      deleteDevRecord: deleteDevRecordMock,
      describeDevError: (e: unknown) => String(e),
    }));
    vi.doMock('../../hooks/useSimulationRunner', () => ({
      useSimulationRunner: () => ({
        run: { running: false, done: 0, total: 0, results: [] },
        start: vi.fn(),
        cancel: vi.fn(),
      }),
    }));

    const states: unknown[] = [];
    let stateCursor = 0;
    const effects: Array<() => void> = [];

    vi.doMock('react', async () => {
      const actual = await vi.importActual<typeof import('react')>('react');
      return {
        ...actual,
        useState: <T,>(init: T | (() => T)) => {
          const idx = stateCursor++;
          if (!(idx in states)) {
            states[idx] = typeof init === 'function' ? (init as () => T)() : init;
          }
          const setter = (next: T | ((prev: T) => T)) => {
            states[idx] =
              typeof next === 'function' ? (next as (prev: T) => T)(states[idx] as T) : next;
          };
          return [states[idx] as T, setter] as const;
        },
        useMemo: <T,>(fn: () => T) => fn(),
        useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
        useRef: <T,>(init: T) => ({ current: init }),
        useEffect: (fn: () => void) => {
          effects.push(fn);
        },
      };
    });

    const { MapEditorPage } = await import('../../pages/admin/MapEditorPage');

    const expandTree = (node: unknown): unknown => {
      if (!node || typeof node !== 'object') return node;
      if (Array.isArray(node)) return node.map(expandTree);
      const el = node as { type?: unknown; props?: Record<string, unknown> };
      const fnName = typeof el.type === 'function' ? el.type.name : '';
      if (typeof el.type === 'function' && fnName !== 'ConfirmDialog') {
        return expandTree((el.type as (p: Record<string, unknown>) => unknown)(el.props ?? {}));
      }
      if (el.props?.children) {
        return { ...el, props: { ...el.props, children: expandTree(el.props.children) } };
      }
      return el;
    };

    const renderPage = () => {
      stateCursor = 0;
      effects.length = 0;
      return expandTree(MapEditorPage());
    };

    // Premier rendu + effet listDevRecords('dev_maps')
    renderPage();
    for (const eff of effects) eff();
    await Promise.resolve();
    await Promise.resolve();

    let tree = renderPage();
    const deleteMapBtn = findElement(
      tree,
      (e) => e.type === 'button' && e.props.children === 'Supprimer',
    );
    expect(deleteMapBtn).not.toBeNull();
    (deleteMapBtn!.props.onClick as () => void)();

    tree = renderPage();
    const mapDlg = findElement(
      tree,
      (e) => e.props.titleId === 'delete-dev-map-confirm-title',
    );
    expect(mapDlg).not.toBeNull();
    expect(mapDlg!.props.open).toBe(true);

    // Annuler : ne supprime rien
    (mapDlg!.props.onCancel as () => void)();
    expect(deleteDevRecordMock).not.toHaveBeenCalled();

    // Rouvrir puis confirmer : appelle deleteDevRecord('dev_maps', 'map-1')
    (deleteMapBtn!.props.onClick as () => void)();
    tree = renderPage();
    const mapDlgConfirm = findElement(
      tree,
      (e) => e.props.titleId === 'delete-dev-map-confirm-title',
    );
    await (mapDlgConfirm!.props.onConfirm as () => Promise<void>)();
    expect(deleteDevRecordMock).toHaveBeenCalledWith('dev_maps', 'map-1');

    // Basculer en mode Tronçon et tester la suppression de tronçon
    deleteDevRecordMock.mockClear();
    const segTab = findElement(
      tree,
      (e) => e.props.children === '🧱 Tronçon' && typeof e.props.onClick === 'function',
    );
    expect(segTab).not.toBeNull();
    (segTab!.props.onClick as () => void)();

    // Isoler les slots useState pour SegmentEditor en réinitialisant les états après le slot mode='segment'
    states.splice(4);
    renderPage();
    for (const eff of effects) eff();
    await Promise.resolve();
    await Promise.resolve();

    tree = renderPage();
    const deleteSegBtn = findElement(
      tree,
      (e) => e.type === 'button' && e.props.children === 'Supprimer',
    );
    expect(deleteSegBtn).not.toBeNull();
    (deleteSegBtn!.props.onClick as () => void)();

    tree = renderPage();
    const segDlg = findElement(
      tree,
      (e) => e.props.titleId === 'delete-dev-segment-confirm-title',
    );
    expect(segDlg).not.toBeNull();
    expect(segDlg!.props.open).toBe(true);

    (segDlg!.props.onCancel as () => void)();
    expect(deleteDevRecordMock).not.toHaveBeenCalled();

    (deleteSegBtn!.props.onClick as () => void)();
    tree = renderPage();
    const segDlgConfirm = findElement(
      tree,
      (e) => e.props.titleId === 'delete-dev-segment-confirm-title',
    );
    (segDlgConfirm!.props.onConfirm as () => void)();
    expect(deleteDevRecordMock).toHaveBeenCalledWith('dev_segments', 'seg-1');
  });
});
