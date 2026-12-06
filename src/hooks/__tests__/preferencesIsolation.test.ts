import { act, createElement, Profiler } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SquadBar } from '../../components/SquadBar';
import { TimelinePage } from '../../pages/TimelinePage';
import { PwaProvider } from '../../pwa/usePwa';
import { GameProvider, useEconomy, usePlayerProfile, useUiOverlay, useUiPreferences } from '../useGame';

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

describe('A2 — isolation Préférences UI/Audio vs Profil joueur', () => {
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

  it('changer le volume audio ne re-rende pas un composant qui ne consomme que la progression', async () => {
    let profileRenders = 0;
    let economyRenders = 0;
    let uiPrefsRenders = 0;
    let overlayRenders = 0;
    let uiPrefsApi: ReturnType<typeof useUiPreferences> | null = null;
    let profileApi: ReturnType<typeof usePlayerProfile> | null = null;
    let overlayApi: ReturnType<typeof useUiOverlay> | null = null;

    function ControlProbe() {
      uiPrefsRenders += 1;
      uiPrefsApi = useUiPreferences();
      return null;
    }

    function ProgressionOnlyProbe() {
      profileRenders += 1;
      profileApi = usePlayerProfile();
      return createElement('span', null, Object.keys(profileApi.progression.completed).length);
    }

    function EconomyOnlyProbe() {
      economyRenders += 1;
      const { economy } = useEconomy();
      return createElement('span', null, economy.balance);
    }

    function OverlayOnlyProbe() {
      overlayRenders += 1;
      overlayApi = useUiOverlay();
      return createElement('span', null, overlayApi.toast?.text ?? '');
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/'] },
          createElement(
            PwaProvider,
            null,
            createElement(
              GameProvider,
              null,
              createElement(ProgressionOnlyProbe),
              createElement(EconomyOnlyProbe),
              createElement(OverlayOnlyProbe),
              createElement(
                Profiler,
                {
                  id: 'timeline-progression',
                  onRender: () => {
                    // kept to verify Profiler compiles
                  },
                },
                createElement(TimelinePage, { inModal: false }),
              ),
              createElement(SquadBar),
              createElement(ControlProbe),
            ),
          ),
        ),
      );
    });

    expect(uiPrefsRenders).toBe(1);
    expect(profileRenders).toBe(1);
    expect(economyRenders).toBe(1);
    expect(overlayRenders).toBe(1);

    const profileBeforeAudio = profileRenders;
    const economyBeforeAudio = economyRenders;
    const overlayBeforeAudio = overlayRenders;
    const uiBeforeAudio = uiPrefsRenders;

    // 1) Modifier audio / vitesse IA / mode épuré : seul le consommateur UI/Audio re-rende
    await act(async () => {
      uiPrefsApi!.toggleAudio();
      uiPrefsApi!.cycleAiSpeed();
      uiPrefsApi!.setCleanModePref('on');
    });

    expect(uiPrefsRenders).toBeGreaterThan(uiBeforeAudio);
    expect(profileRenders).toBe(profileBeforeAudio);
    expect(economyRenders).toBe(economyBeforeAudio);
    expect(overlayRenders).toBe(overlayBeforeAudio);

    // 2) Émettre une notification toast : seul OverlayOnlyProbe re-rende (pas Profile, ni UI/Audio)
    const profileBeforeToast = profileRenders;
    const uiBeforeToast = uiPrefsRenders;
    await act(async () => {
      overlayApi!.notify('Test isolation', 'info');
    });
    expect(overlayRenders).toBeGreaterThan(overlayBeforeAudio);
    expect(profileRenders).toBe(profileBeforeToast);
    expect(uiPrefsRenders).toBe(uiBeforeToast);

    // 3) Modifier la progression : met à jour le profil mais pas UI/Audio ni Overlay
    const uiBeforeProfile = uiPrefsRenders;
    const overlayBeforeProfile = overlayRenders;
    await act(async () => {
      profileApi!.setProgression({
        ...profileApi!.progression,
        completed: {
          'proc:1': {
            missionKey: 'proc:1',
            missionNumber: 1,
            bestTurns: 5,
            bestKills: 3,
            bestSalvagersAlive: 5,
            completions: 1,
            lastCompletedAt: new Date().toISOString(),
          },
        },
      });
    });

    expect(profileRenders).toBeGreaterThan(profileBeforeAudio);
    expect(uiPrefsRenders).toBe(uiBeforeProfile);
    expect(overlayRenders).toBe(overlayBeforeProfile);

    await act(async () => {
      root.unmount();
    });
  });
});
