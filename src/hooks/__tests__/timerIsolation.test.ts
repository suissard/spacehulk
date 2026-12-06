import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TurnTimerBadge } from '../../components/TurnTimerBadge';
import { getProceduralMission } from '../../game/missions';
import { GameProvider, useGame, useGameDispatch, useGameState } from '../useGame';
import { useTurnTimer } from '../useTurnTimer';
import { PwaProvider } from '../../pwa/usePwa';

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

  const docListeners = new Map<string, Set<() => void>>();
  const winListeners = new Map<string, Set<() => void>>();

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
    addEventListener: (type: string, fn: () => void) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: () => void) => {
      winListeners.get(type)?.delete(fn);
    },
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
    addEventListener: (type: string, fn: () => void) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: () => void) => {
      docListeners.get(type)?.delete(fn);
    },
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

describe('A1 — isolation du sablier', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const { doc, win, localStorageMock } = installMinimalDom();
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

  it('ne re-rende pas un consommateur de useGame()/useGameState() qui ne lit pas timeLeft pendant 5 tics du sablier, seul le chrono se re-rende', async () => {
    let facadeRenders = 0;
    let stateOnlyRenders = 0;
    let timerProbeRenders = 0;
    let latestPhase = '';
    let latestTimerEnabled = false;
    let latestTimeLeft = -1;
    let startMissionFn:
      | ((
          idx: number,
          useTimer?: boolean,
          m?: ReturnType<typeof getProceduralMission>,
          sec?: number,
        ) => void)
      | null = null;
    let dispatchFn: ReturnType<typeof useGameDispatch>['dispatch'] | null = null;
    let undoFn: ReturnType<typeof useGameDispatch>['undo'] | null = null;

    function FacadeNonTimerConsumer() {
      facadeRenders += 1;
      const { state } = useGame();
      latestPhase = state.phase;
      latestTimerEnabled = state.timerEnabled;
      return createElement('span', null, `${state.phase}:${state.turn}`);
    }

    function GranularStateNonTimerConsumer() {
      stateOnlyRenders += 1;
      const { state } = useGameState();
      const api = useGameDispatch();
      startMissionFn = api.startSelectedMission;
      dispatchFn = api.dispatch;
      undoFn = api.undo;
      return createElement('span', null, state.mission.code);
    }

    function TimerProbe() {
      timerProbeRenders += 1;
      const snap = useTurnTimer();
      latestTimeLeft = snap.timeLeft;
      return createElement(TurnTimerBadge);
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
          createElement(
            PwaProvider,
            null,
            createElement(
              GameProvider,
              null,
              createElement(FacadeNonTimerConsumer),
              createElement(GranularStateNonTimerConsumer),
              createElement(TimerProbe),
            ),
          ),
        ),
      );
    });

    await act(async () => {
      startMissionFn!(0, true, getProceduralMission(1), 60);
    });

    // Laisser la bannière de début de tour (2100 ms) et le debounce initial se stabiliser
    await act(async () => {
      vi.advanceTimersByTime(2500);
    });

    expect(latestPhase).toBe('SALVAGERS');
    expect(latestTimerEnabled).toBe(true);
    expect(latestTimeLeft).toBe(58);

    const baselineFacadeRenders = facadeRenders;
    const baselineStateRenders = stateOnlyRenders;
    const baselineTimerRenders = timerProbeRenders;

    for (let i = 0; i < 5; i++) {
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
    }

    expect(facadeRenders - baselineFacadeRenders).toBe(0);
    expect(stateOnlyRenders - baselineStateRenders).toBe(0);
    expect(timerProbeRenders - baselineTimerRenders).toBe(5);
    expect(latestTimeLeft).toBe(53);
    expect(container.textContent).toContain('00:53');

    // Une action en cours de tour puis UNDO ne doit pas réinitialiser le chrono à 60 s
    await act(async () => {
      dispatchFn!({ type: 'TURN_SALVAGER', deltaDir: 1 });
    });
    expect(latestTimeLeft).toBe(53);
    await act(async () => {
      undoFn!();
    });
    expect(latestTimeLeft).toBe(53);

    await act(async () => {
      root.unmount();
    });
  });

  it('déclenche bien la fin de tour automatique lorsque le sablier isolé atteint 0', async () => {
    let latestPhase = '';
    let latestTimeLeft = -1;
    let startMissionFn:
      | ((
          idx: number,
          useTimer?: boolean,
          m?: ReturnType<typeof getProceduralMission>,
          sec?: number,
        ) => void)
      | null = null;

    function Probe() {
      const { state } = useGameState();
      const { startSelectedMission } = useGameDispatch();
      const timer = useTurnTimer();
      latestPhase = state.phase;
      latestTimeLeft = timer.timeLeft;
      startMissionFn = startSelectedMission;
      return createElement(TurnTimerBadge);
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
      startMissionFn!(0, true, getProceduralMission(1), 30);
    });
    expect(latestPhase).toBe('SALVAGERS');
    expect(latestTimeLeft).toBe(30);

    for (let i = 0; i < 29; i++) {
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
    }
    expect(latestTimeLeft).toBe(1);
    expect(latestPhase).toBe('SALVAGERS');

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(latestTimeLeft).toBe(0);
    expect(latestPhase).toBe('SPORED');

    await act(async () => {
      root.unmount();
    });
  });
});
