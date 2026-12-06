import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INDIVIDUAL_ROSTER_STORAGE_KEY,
  assignPoolIndividualToSlot,
  createDefaultIndividualsState,
  deriveAccountIndividualsState,
  rotateIndividualPool,
} from '../../game/individuals';
import { createDefaultSquadPaintConfig } from '../../paint/storage';
import type { SyncKind } from '../../net/syncMerge';
import type { PlayerProfileContextValue } from '../usePlayerProfileContext';

function installMinimalDom(storage: Map<string, string>) {
  class MiniNode {
    nodeType: number;
    nodeName: string;
    tagName?: string;
    childNodes: MiniNode[] = [];
    parentNode: MiniNode | null = null;
    attributes = new Map<string, string>();
    style: Record<string, string> = {};
    _textContent = '';

    constructor(nodeType: number, nodeName: string) {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
    }
    get firstChild() {
      return this.childNodes[0] ?? null;
    }
    get lastChild() {
      return this.childNodes[this.childNodes.length - 1] ?? null;
    }
    get nextSibling(): MiniNode | null {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }
    get ownerDocument() {
      return doc;
    }
    get textContent(): string {
      if (this.nodeType === 3 || this.nodeType === 8) return this._textContent;
      return this.childNodes.map((c) => c.textContent).join('');
    }
    set textContent(v: string) {
      if (this.nodeType === 3 || this.nodeType === 8) {
        this._textContent = String(v);
        return;
      }
      this.childNodes = [];
      if (v !== '' && v != null) this.appendChild(doc.createTextNode(String(v)));
    }
    get nodeValue() {
      return this._textContent;
    }
    set nodeValue(v: string) {
      this._textContent = String(v);
    }
    appendChild(child: MiniNode) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child: MiniNode, ref: MiniNode | null) {
      if (!ref) return this.appendChild(child);
      if (child.parentNode) child.parentNode.removeChild(child);
      const idx = this.childNodes.indexOf(ref);
      child.parentNode = this;
      if (idx === -1) this.childNodes.push(child);
      else this.childNodes.splice(idx, 0, child);
      return child;
    }
    removeChild(child: MiniNode) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) {
        this.childNodes.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }
    setAttribute(k: string, v: string) {
      this.attributes.set(k, String(v));
    }
    getAttribute(k: string) {
      return this.attributes.get(k) ?? null;
    }
    removeAttribute(k: string) {
      this.attributes.delete(k);
    }
    addEventListener() {}
    removeEventListener() {}
    dispatchEvent() {
      return true;
    }
    contains(other: unknown): boolean {
      if (other === this) return true;
      return this.childNodes.some((c) => c.contains(other));
    }
    getElementsByTagName() {
      return [];
    }
    querySelectorAll() {
      return [];
    }
    querySelector() {
      return null;
    }
  }

  const localStorageMock = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storage.set(k, v);
    },
    removeItem: (k: string) => {
      storage.delete(k);
    },
    clear: () => {
      storage.clear();
    },
  };

  const win: Record<string, unknown> = {
    HTMLIFrameElement: class {},
    HTMLElement: class {},
    Element: class {},
    localStorage: localStorageMock,
    innerWidth: 1280,
    location: { pathname: '/' },
    navigator: { onLine: true },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
  };

  const doc: Record<string, unknown> & {
    createElement: (tag: string) => MiniNode;
    createTextNode: (t: string) => MiniNode;
    body: MiniNode;
    documentElement: MiniNode;
    head: MiniNode;
  } = {
    nodeType: 9,
    defaultView: win,
    documentElement: null as unknown as MiniNode,
    head: null as unknown as MiniNode,
    body: null as unknown as MiniNode,
    activeElement: null,
    visibilityState: 'visible',
    createElement: (tag: string) => {
      const el = new MiniNode(1, tag.toUpperCase());
      el.tagName = el.nodeName;
      return el;
    },
    createElementNS: (_ns: string, tag: string) => {
      const el = new MiniNode(1, tag.toUpperCase());
      el.tagName = el.nodeName;
      return el;
    },
    createTextNode: (t: string) => {
      const n = new MiniNode(3, '#text');
      n._textContent = String(t);
      return n;
    },
    createComment: (t: string) => {
      const n = new MiniNode(8, '#comment');
      n._textContent = String(t);
      return n;
    },
    createDocumentFragment: () => new MiniNode(11, '#document-fragment'),
    addEventListener: () => {},
    removeEventListener: () => {},
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  win.document = doc;
  doc.documentElement = doc.createElement('html');
  doc.head = doc.createElement('head');
  doc.body = doc.createElement('body');
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);

  return { doc, win, localStorageMock };
}

function attachDomGlobals(storage: Map<string, string>) {
  const { doc, win, localStorageMock } = installMinimalDom(storage);
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as Record<string, unknown>).document = doc;
  (globalThis as Record<string, unknown>).window = win;
  (globalThis as Record<string, unknown>).localStorage = localStorageMock;
  (globalThis as Record<string, unknown>).Element = win.Element;
  (globalThis as Record<string, unknown>).HTMLElement = win.HTMLElement;
  (globalThis as Record<string, unknown>).HTMLIFrameElement = win.HTMLIFrameElement;
  return { doc };
}

describe('A4 — migration locale et reprise multi-appareils du vivier d’individus', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    delete (globalThis as Record<string, unknown>).document;
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).localStorage;
    delete (globalThis as Record<string, unknown>).Element;
    delete (globalThis as Record<string, unknown>).HTMLElement;
    delete (globalThis as Record<string, unknown>).HTMLIFrameElement;
    delete (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
  });

  it('migre un vivier localStorage avec noms personnalisés + palette, pousse vers PocketBase puis le restaure sur un second appareil après purge locale', async () => {
    const remoteRecords = new Map<string, { recordId: string; data: unknown }>();
    const authUser = { id: 'user-multi-1', email: 'chef@terranullius.local' };

    const mockPocketBaseAndCloud = () => {
      const authStore = {
        isValid: true,
        record: authUser,
        clear() {
          this.isValid = false;
        },
        onChange: () => () => {},
      };
      vi.doMock('../../net/pocketbase', () => ({
        pb: {
          authStore,
          collection: () => ({
            authRefresh: async () => ({}),
          }),
        },
      }));
      vi.doMock('../../net/cloudSync', async (importOriginal) => {
        const actual = await importOriginal<typeof import('../../net/cloudSync')>();
        const { parseEnvelope } = await import('../../net/syncMerge');
        return {
          ...actual,
          fetchRemoteDoc: vi.fn(async (_client: unknown, kind: SyncKind, userId: string) => {
            const found = remoteRecords.get(`${userId}:${kind}`);
            if (!found) return null;
            return {
              recordId: found.recordId,
              envelope: parseEnvelope(kind, found.data),
            };
          }),
          pushRemoteDoc: vi.fn(
            async (
              _client: unknown,
              kind: SyncKind,
              userId: string,
              envelope: unknown,
              recordId?: string,
            ) => {
              const id = recordId ?? `rec-${kind}-1`;
              remoteRecords.set(`${userId}:${kind}`, {
                recordId: id,
                data: structuredClone(envelope),
              });
              return id;
            },
          ),
        };
      });
    };

    // === Appareil 1 : sauvegarde existante locale avec palette héritée, affectation et noms custom ===
    const storageDevice1 = new Map<string, string>();
    const base = rotateIndividualPool(rotateIndividualPool(createDefaultIndividualsState(5150)));
    const promoted = assignPoolIndividualToSlot(base, 'Z', base.pool[0].id);
    const legacyLocalRoster = {
      ...promoted,
      assignedByCode: {
        ...promoted.assignedByCode,
        L: {
          ...promoted.assignedByCode.L,
          name: 'Sergent Kael',
          palette: { armor: '#112233' },
        },
        Z: {
          ...promoted.assignedByCode.Z,
          name: 'Brann Perso',
          palette: { armor: '#445566' },
        },
      },
    };
    storageDevice1.set(INDIVIDUAL_ROSTER_STORAGE_KEY, JSON.stringify(legacyLocalRoster));

    const { doc: doc1 } = attachDomGlobals(storageDevice1);
    mockPocketBaseAndCloud();

    const { UiOverlayProvider } = await import('../useUiOverlayContext');
    const { PlayerProfileProvider, usePlayerProfile } = await import('../usePlayerProfileContext');

    const holder1: { api: PlayerProfileContextValue | null } = { api: null };
    function Probe1() {
      holder1.api = usePlayerProfile();
      return null;
    }

    const container1 = doc1.createElement('div');
    doc1.body.appendChild(container1);
    const root1 = createRoot(container1 as unknown as HTMLElement);

    await act(async () => {
      root1.render(
        createElement(
          MemoryRouter,
          null,
          createElement(
            UiOverlayProvider,
            null,
            createElement(PlayerProfileProvider, null, createElement(Probe1)),
          ),
        ),
      );
    });

    await act(async () => {
      await holder1.api?.cloud.syncNow();
    });

    const api1 = holder1.api!;
    expect(api1.individualsState.assignedByCode.L.name).toBe('Sergent Kael');
    expect(api1.individualsState.assignedByCode.Z.name).toBe('Brann Perso');
    expect(api1.individualsState.assignedByCode.Z.id).toBe(promoted.assignedByCode.Z.id);
    expect(api1.individualsState.rotationEpoch).toBe(2);
    expect('palette' in api1.individualsState.assignedByCode.L).toBe(false);

    // Renommage depuis l'éditeur d'escouade → synchronisé sur individualsState et poussé au cloud
    const editedPaint = createDefaultSquadPaintConfig();
    editedPaint.salvagers.L = { ...editedPaint.salvagers.L, name: 'Major Kael' };
    editedPaint.salvagers.Z = { ...editedPaint.salvagers.Z, name: 'Brann Perso' };

    await act(async () => {
      api1.applySquadEditorConfig(editedPaint, null, null);
    });
    await act(async () => {
      await holder1.api?.cloud.syncNow();
    });

    const syncedApi1 = holder1.api!;
    expect(syncedApi1.individualsState.assignedByCode.L.name).toBe('Major Kael');
    expect(remoteRecords.has(`${authUser.id}:individuals`)).toBe(true);

    const expectedZId = syncedApi1.individualsState.assignedByCode.Z.id;
    const expectedPoolIds = syncedApi1.individualsState.pool.map((p) => p.id);

    await act(async () => {
      root1.unmount();
    });

    // === Appareil 2 : localStorage totalement vide, reconnexion au même compte ===
    vi.resetModules();
    const storageDevice2 = new Map<string, string>();
    expect(storageDevice2.get(INDIVIDUAL_ROSTER_STORAGE_KEY)).toBeUndefined();

    const { doc: doc2 } = attachDomGlobals(storageDevice2);
    mockPocketBaseAndCloud();

    const overlayMod2 = await import('../useUiOverlayContext');
    const profileMod2 = await import('../usePlayerProfileContext');

    const holder2: { api: PlayerProfileContextValue | null } = { api: null };
    function Probe2() {
      holder2.api = profileMod2.usePlayerProfile();
      return null;
    }

    const container2 = doc2.createElement('div');
    doc2.body.appendChild(container2);
    const root2 = createRoot(container2 as unknown as HTMLElement);

    await act(async () => {
      root2.render(
        createElement(
          MemoryRouter,
          null,
          createElement(
            overlayMod2.UiOverlayProvider,
            null,
            createElement(profileMod2.PlayerProfileProvider, null, createElement(Probe2)),
          ),
        ),
      );
    });

    await act(async () => {
      await holder2.api?.cloud.syncNow();
    });

    const api2 = holder2.api!;
    expect(api2.individualsState.assignedByCode.L.name).toBe('Major Kael');
    expect(api2.individualsState.assignedByCode.Z.name).toBe('Brann Perso');
    expect(api2.individualsState.assignedByCode.Z.id).toBe(expectedZId);
    expect(api2.individualsState.rotationEpoch).toBe(2);
    expect(api2.individualsState.pool.map((p) => p.id)).toEqual(expectedPoolIds);

    const persistedOnDevice2 = storageDevice2.get(INDIVIDUAL_ROSTER_STORAGE_KEY) ?? '';
    expect(persistedOnDevice2).toContain('Major Kael');
    expect(persistedOnDevice2).not.toContain('palette');

    await act(async () => {
      root2.unmount();
    });
  });

  it('reconstruit le même vivier initial à partir de la graine du compte si le localStorage et le cloud sont neufs', () => {
    const firstBoot = deriveAccountIndividualsState('pb-account-77', 5, {
      L: 'Lask Ancien',
    });
    const secondDeviceBoot = deriveAccountIndividualsState('pb-account-77', 5, {
      L: 'Lask Ancien',
    });

    expect(secondDeviceBoot).toEqual(firstBoot);
    expect(secondDeviceBoot.assignedByCode.L.name).toBe('Lask Ancien');
  });
});
