import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { progressionFromKeys } from '../../economy/rules';
import type { SeedCatalog } from '../../game/seedCatalog';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { CAMPAIGN_INDEX_KEY } from '../../utils/preferences';
import { saveProgression } from '../../utils/progression';
import { MissionsPage } from '../MissionsPage';
import {
  buildMissionTimelineWindow,
  computeCenteredTimelineScrollLeft,
  resolveTimelineKeyboardAction,
} from '../missionsTimeline';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function buildSyntheticCatalog(count: number): SeedCatalog {
  return {
    version: 1,
    balanceHash: 'test-hash',
    generatorVersion: '2.0.0',
    generatedAt: '2026-12-15T00:00:00.000Z',
    cards: Array.from({ length: count }, (_, idx) => ({
      index: idx,
      cardNumber: idx + 1,
      seed: 1000 + idx,
      tier: Math.min(5, Math.floor(idx / 30) + 1) as 1 | 2 | 3 | 4 | 5,
      winType: 'KILL_COUNT' as const,
      dangerScore: 30,
      spikeKind: 'none' as const,
      spikeLabel: '',
      salvagerCount: 3,
    })),
    ladder: [],
  };
}

function installTimelineDom(viewportWidth: number) {
  class MiniNode {
    nodeType: number;
    nodeName: string;
    tagName?: string;
    childNodes: MiniNode[] = [];
    parentNode: MiniNode | null = null;
    attributes = new Map<string, string>();
    style: Record<string, string> = {};
    listeners = new Map<string, ((e?: unknown) => void)[]>();
    scrollLeft = 0;
    offsetLeft = 0;
    offsetWidth = 200;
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
    get clientWidth() {
      return this.attributes.get('data-timeline-track') === 'true' ? viewportWidth : 200;
    }
    get scrollWidth() {
      return this.attributes.get('data-timeline-track') === 'true' ? 1520 : 200;
    }
    getBoundingClientRect() {
      if (this.attributes.get('data-timeline-track') === 'true') {
        return {
          left: 0,
          width: viewportWidth,
          top: 0,
          right: viewportWidth,
          bottom: 160,
          height: 160,
          x: 0,
          y: 0,
        };
      }
      const cardNum = Number(this.attributes.get('data-timeline-card'));
      // Carte courante à 580px dans le contenu défilable (pos = 3 sur 9 cartes)
      const contentLeft = cardNum === 150 ? 580 : 120;
      const width = cardNum === 150 ? (viewportWidth < 640 ? 184 : 200) : 160;
      const parentScroll = this.parentNode?.scrollLeft ?? 0;
      const rectLeft = contentLeft - parentScroll;
      return {
        left: rectLeft,
        width,
        top: 0,
        right: rectLeft + width,
        bottom: 140,
        height: 140,
        x: rectLeft,
        y: 0,
      };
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
    addEventListener(type: string, fn: (e?: unknown) => void) {
      const list = this.listeners.get(type) ?? [];
      list.push(fn);
      this.listeners.set(type, list);
    }
    removeEventListener(type: string, fn: (e?: unknown) => void) {
      const list = this.listeners.get(type);
      if (!list) return;
      this.listeners.set(
        type,
        list.filter((f) => f !== fn),
      );
    }
    dispatchEvent(e: { type?: string } = {}) {
      const list = this.listeners.get(e.type ?? '') ?? [];
      for (const fn of list) fn(e);
      return true;
    }
    click() {
      const dispatchChain = (origin: MiniNode) => {
        const event = {
          type: 'click',
          bubbles: true,
          target: origin,
          currentTarget: origin,
          preventDefault: () => {},
          stopPropagation: () => {},
          nativeEvent: { type: 'click', target: origin },
        };
        let cursor: MiniNode | null = origin;
        while (cursor) {
          event.currentTarget = cursor;
          for (const fn of cursor.listeners.get('click') ?? []) {
            fn(event);
          }
          cursor = cursor.parentNode;
        }
        for (const fn of docListeners.get('click') ?? []) {
          event.currentTarget = doc as unknown as MiniNode;
          fn(event);
        }
      };
      dispatchChain(this);
    }
    contains(other: unknown): boolean {
      if (other === this) return true;
      return this.childNodes.some((c) => c.contains(other));
    }
    focus() {}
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

  const findNode = (root: MiniNode, pred: (n: MiniNode) => boolean): MiniNode | null => {
    if (pred(root)) return root;
    for (const c of root.childNodes) {
      const hit = findNode(c, pred);
      if (hit) return hit;
    }
    return null;
  };

  const docListeners = new Map<string, ((e?: unknown) => void)[]>();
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
    HTMLElement: MiniNode,
    Element: MiniNode,
    localStorage: localStorageMock,
    innerWidth: viewportWidth,
    location: { pathname: '/missions' },
    navigator: { onLine: true },
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
    addEventListener: () => {},
    removeEventListener: () => {},
    requestAnimationFrame: (cb: () => void) => {
      cb();
      return 1;
    },
    cancelAnimationFrame: () => {},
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
    addEventListener: (type: string, fn: (e?: unknown) => void) => {
      const list = docListeners.get(type) ?? [];
      list.push(fn);
      docListeners.set(type, list);
    },
    removeEventListener: (type: string, fn: (e?: unknown) => void) => {
      const list = docListeners.get(type);
      if (!list) return;
      docListeners.set(
        type,
        list.filter((f) => f !== fn),
      );
    },
    getElementById: () => null,
    querySelectorAll: () => [],
    querySelector: () => null,
  };
  doc.documentElement = doc.createElement('html');
  doc.head = doc.createElement('head');
  doc.body = doc.createElement('body');
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);

  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('localStorage', localStorageMock);
  return { doc, findNode };
}

describe('Chronologie des missions centrée sur la carte en cours', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('calcule exactement scrollLeft pour centrer début, milieu, 150e carte et mobile', () => {
    expect(
      computeCenteredTimelineScrollLeft({
        cardLeft: 0,
        cardWidth: 200,
        viewportWidth: 900,
        scrollWidth: 1100,
      }),
    ).toBe(0);

    expect(
      computeCenteredTimelineScrollLeft({
        cardLeft: 280,
        cardWidth: 184,
        viewportWidth: 360,
        scrollWidth: 1300,
      }),
    ).toBe(192);

    expect(
      computeCenteredTimelineScrollLeft({
        cardLeft: 580,
        cardWidth: 200,
        viewportWidth: 900,
        scrollWidth: 1520,
      }),
    ).toBe(230);

    expect(
      computeCenteredTimelineScrollLeft({
        cardLeft: 600,
        cardWidth: 184,
        viewportWidth: 360,
        scrollWidth: 1520,
      }),
    ).toBe(512);

    expect(
      computeCenteredTimelineScrollLeft({
        cardLeft: 300,
        cardWidth: 200,
        viewportWidth: 1200,
        scrollWidth: 1000,
      }),
    ).toBe(0);
  });

  it('monte MissionsPage centrée à la position courante (desktop & mobile, 150e carte), conserve clavier et retour historique', () => {
    const keys = Array.from({ length: 149 }, (_, i) => `proc:${1000 + i}`);
    const catalog = buildSyntheticCatalog(200);

    // Desktop (viewport 900px, carte 150 à left=580, w=200 => scrollLeft=230)
    const { doc, findNode } = installTimelineDom(900);
    saveProgression(progressionFromKeys(keys));
    window.localStorage.setItem(CAMPAIGN_INDEX_KEY, '149');

    const host = doc.createElement('div');
    doc.body.appendChild(host);
    const root = createRoot(host as unknown as Element);

    act(() => {
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/missions'] },
          createElement(
            PwaProvider,
            null,
            createElement(
              GameProvider,
              null,
              createElement(MissionsPage, { initialCatalog: catalog }),
            ),
          ),
        ),
      );
    });

    const track = findNode(host, (n) => n.getAttribute('data-timeline-track') === 'true');
    const currentCard = findNode(host, (n) => n.getAttribute('data-timeline-state') === 'current');
    expect(track).not.toBeNull();
    expect(currentCard?.getAttribute('data-timeline-card')).toBe('150');
    // 580 + 200/2 - 900/2 = 230
    expect(track!.scrollLeft).toBe(230);

    // Remonter dans l'historique puis revenir sur ★ Carte 150 re-centre la chronologie
    const historyBtn = findNode(
      host,
      (n) => n.getAttribute('aria-label') === "Remonter dans l'historique",
    );
    expect(historyBtn).not.toBeNull();
    act(() => {
      historyBtn!.click();
    });
    const backCurrentBtn = findNode(
      host,
      (n) => (n.getAttribute('aria-label') ?? '').includes('Revenir à la carte en cours'),
    );
    expect(backCurrentBtn).not.toBeNull();

    track!.scrollLeft = 0;
    act(() => {
      backCurrentBtn!.click();
    });
    expect(track!.scrollLeft).toBe(230);

    act(() => {
      root.unmount();
    });

    // Mobile (viewport 360px, carte 150 à left=580, w=184 => 580 + 92 - 180 = 492)
    const mobileDom = installTimelineDom(360);
    saveProgression(progressionFromKeys(keys));
    window.localStorage.setItem(CAMPAIGN_INDEX_KEY, '149');
    const mHost = mobileDom.doc.createElement('div');
    mobileDom.doc.body.appendChild(mHost);
    const mRoot = createRoot(mHost as unknown as Element);

    act(() => {
      mRoot.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/missions'] },
          createElement(
            PwaProvider,
            null,
            createElement(
              GameProvider,
              null,
              createElement(MissionsPage, { initialCatalog: catalog }),
            ),
          ),
        ),
      );
    });
    const mTrack = mobileDom.findNode(mHost, (n) => n.getAttribute('data-timeline-track') === 'true');
    expect(mTrack!.scrollLeft).toBe(492);
    act(() => {
      mRoot.unmount();
    });

    // Navigation clavier préservée autour de la 150e carte
    const win = buildMissionTimelineWindow({
      campaignCards: buildSyntheticCatalog(200).cards,
      totalCards: 200,
      currentIndex: 149,
      progression: progressionFromKeys(keys),
      difficultyLadder: [],
    });
    expect(
      resolveTimelineKeyboardAction({
        key: 'ArrowLeft',
        isFormField: false,
        isInteractiveControl: false,
        focusedIndex: 149,
        currentIndex: 149,
        visibleNodes: win.nodes,
      }),
    ).toEqual({ type: 'focus_index', index: 148 });
    expect(
      resolveTimelineKeyboardAction({
        key: 'End',
        isFormField: false,
        isInteractiveControl: false,
        focusedIndex: 146,
        currentIndex: 149,
        visibleNodes: win.nodes,
      }),
    ).toEqual({ type: 'focus_index', index: 149, shiftWindowCenter: 149 });
  });
});
