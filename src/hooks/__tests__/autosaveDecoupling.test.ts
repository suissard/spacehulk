import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getProceduralMission } from '../../game/missions';
import { PwaProvider } from '../../pwa/usePwa';
import { SAVE_KEY, SAVE_VERSION, parseSavedSession } from '../../utils/savegame';
import { GameProvider, useGameDispatch, useGameState } from '../useGame';

function installMinimalDom() {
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

  const storage = new Map<string, string>();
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
    location: { pathname: '/jeu' },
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

  return { doc, win, localStorageMock, storage };
}

describe('A1 — autosave découplé du tic du sablier', () => {
  let setItemSpy: ReturnType<typeof vi.spyOn>;
  let storageMap: Map<string, string>;

  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const { doc, win, localStorageMock, storage } = installMinimalDom();
    storageMap = storage;
    setItemSpy = vi.spyOn(localStorageMock, 'setItem');
    (globalThis as Record<string, unknown>).document = doc;
    (globalThis as Record<string, unknown>).window = win;
    (globalThis as Record<string, unknown>).localStorage = localStorageMock;
    (globalThis as Record<string, unknown>).Element = win.Element;
    (globalThis as Record<string, unknown>).HTMLElement = win.HTMLElement;
    (globalThis as Record<string, unknown>).HTMLIFrameElement = win.HTMLIFrameElement;
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as Record<string, unknown>).document;
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).localStorage;
    delete (globalThis as Record<string, unknown>).Element;
    delete (globalThis as Record<string, unknown>).HTMLElement;
    delete (globalThis as Record<string, unknown>).HTMLIFrameElement;
    delete (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
  });

  it("n'écrit jamais SAVE_KEY pendant 15 tics ni sur TICK_TIMER isolé, mais écrit sur action réelle et changement de tour", async () => {
    let dispatchApi: ReturnType<typeof useGameDispatch> | null = null;
    let latestState: ReturnType<typeof useGameState>['state'] | null = null;

    function Probe() {
      dispatchApi = useGameDispatch();
      latestState = useGameState().state;
      return createElement('div', null, latestState.phase);
    }

    const container = (
      globalThis.document as unknown as { createElement: (t: string) => HTMLElement }
    ).createElement('div');
    (globalThis.document as unknown as { body: HTMLElement }).body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/jeu'] },
          createElement(PwaProvider, null, createElement(GameProvider, null, createElement(Probe))),
        ),
      );
    });

    await act(async () => {
      dispatchApi!.startSelectedMission(0, true, getProceduralMission(1), 60);
    });

    // Laisser le debounce initial (400 ms) écrire la sauvegarde de démarrage
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(storageMap.has(SAVE_KEY)).toBe(true);

    setItemSpy.mockClear();

    // 1) 15 tics du sablier sans autre action : 0 écriture localStorage
    for (let i = 0; i < 15; i++) {
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
    }
    const saveWritesDuringTicks = setItemSpy.mock.calls.filter(([key]) => key === SAVE_KEY);
    expect(saveWritesDuringTicks).toHaveLength(0);

    // 2) Une vraie action de jeu (pivot / déplacement) déclenche bien l'autosave avec le timeLeft courant (45 s)
    setItemSpy.mockClear();
    const initialDir = latestState!.salvagers[0].dir;
    await act(async () => {
      dispatchApi!.dispatch({ type: 'TURN_SALVAGER', deltaDir: 1 });
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    const saveWritesAfterMove = setItemSpy.mock.calls.filter(([key]) => key === SAVE_KEY);
    expect(saveWritesAfterMove).toHaveLength(1);

    const parsedAfterMove = parseSavedSession(storageMap.get(SAVE_KEY) ?? null);
    expect(parsedAfterMove).not.toBeNull();
    expect(JSON.parse(storageMap.get(SAVE_KEY)!).version).toBe(SAVE_VERSION);
    expect(parsedAfterMove!.game.salvagers[0].dir).toBe((initialDir + 1) % 4);
    expect(parsedAfterMove!.game.timeLeft).toBe(45);

    // 3) Même en dispatchant TICK_TIMER directement, aucune écriture de sauvegarde (garde isOnlyTimeLeftChanged)
    setItemSpy.mockClear();
    await act(async () => {
      dispatchApi!.dispatch({ type: 'TICK_TIMER' });
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(setItemSpy.mock.calls.filter(([key]) => key === SAVE_KEY)).toHaveLength(0);

    // 4) Un changement de tour écrit bien en localStorage
    setItemSpy.mockClear();
    await act(async () => {
      dispatchApi!.dispatch({ type: 'END_SALVAGER_TURN' });
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    const saveWritesAfterTurn = setItemSpy.mock.calls.filter(([key]) => key === SAVE_KEY);
    expect(saveWritesAfterTurn.length).toBeGreaterThanOrEqual(1);
    const parsedAfterTurn = parseSavedSession(storageMap.get(SAVE_KEY) ?? null);
    expect(parsedAfterTurn!.game.phase).toBe('SPORED');

    await act(async () => {
      root.unmount();
    });
  });
});
