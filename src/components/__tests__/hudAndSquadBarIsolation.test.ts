import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getProceduralMission } from '../../game/missions';
import { GameProvider, useGameDispatch, useGameState, usePreferences, useUiOverlay } from '../../hooks/useGame';
import { cloneSquadPaintConfig } from '../../paint/storage';
import { PwaProvider } from '../../pwa/usePwa';
import * as hudLayout from '../../utils/hudLayout';
import * as uxHelpers from '../../utils/uxHelpers';
import { Hud } from '../Hud';
import { SquadBar } from '../SquadBar';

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

  return { doc, win, localStorageMock };
}

describe('A1 — isolation et réactivité de Hud et SquadBar', () => {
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
    vi.restoreAllMocks();
    vi.useRealTimers();
    delete (globalThis as Record<string, unknown>).document;
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).localStorage;
    delete (globalThis as Record<string, unknown>).Element;
    delete (globalThis as Record<string, unknown>).HTMLElement;
    delete (globalThis as Record<string, unknown>).HTMLIFrameElement;
    delete (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
  });

  it('ne re-rende ni Hud ni SquadBar sur les tics du sablier, tout en conservant toutes leurs réactions UI et tactiques', async () => {
    const hudLayoutSpy = vi.spyOn(hudLayout, 'resolveHudLayoutMode');
    const squadStatusSpy = vi.spyOn(uxHelpers, 'getSalvagerStatusInfo');

    let dispatchApi: ReturnType<typeof useGameDispatch> | null = null;
    let prefsApi: ReturnType<typeof usePreferences> | null = null;
    let uiApi: ReturnType<typeof useUiOverlay> | null = null;
    let latestState: ReturnType<typeof useGameState>['state'] | null = null;

    function ControlProbe() {
      dispatchApi = useGameDispatch();
      prefsApi = usePreferences();
      uiApi = useUiOverlay();
      latestState = useGameState().state;
      return null;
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
              createElement(ControlProbe),
              createElement(Hud),
              createElement(SquadBar),
            ),
          ),
        ),
      );
    });

    await act(async () => {
      dispatchApi!.startSelectedMission(0, true, getProceduralMission(1), 60);
    });
    await act(async () => {
      vi.advanceTimersByTime(2500);
    });

    expect(container.textContent).toContain('00:58');
    expect(container.textContent).toContain('VOTRE TOUR');

    const baselineHudCalls = hudLayoutSpy.mock.calls.length;
    const baselineSquadCalls = squadStatusSpy.mock.calls.length;

    // 1) 5 tics du sablier : 0 re-rendu pour Hud et SquadBar, seul TurnTimerBadge avance
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
    }

    expect(hudLayoutSpy.mock.calls.length - baselineHudCalls).toBe(0);
    expect(squadStatusSpy.mock.calls.length - baselineSquadCalls).toBe(0);
    expect(container.textContent).toContain('00:53');

    // 2) Réaction tactique : 1er quart de tour gratuit (0 PA), 2e pivot dépense 1 PA -> SquadBar se met à jour
    const secondId = latestState!.salvagers[1].id;
    const secondName = latestState!.salvagers[1].name;
    const initialAp = latestState!.salvagers[0].ap;
    await act(async () => {
      dispatchApi!.dispatch({ type: 'TURN_SALVAGER', deltaDir: 1 });
    });
    expect(latestState!.salvagers[0].ap).toBe(initialAp);
    await act(async () => {
      dispatchApi!.dispatch({ type: 'TURN_SALVAGER', deltaDir: 1 });
    });
    expect(latestState!.salvagers[0].ap).toBe(initialAp - 1);
    expect(squadStatusSpy.mock.calls.length).toBeGreaterThan(baselineSquadCalls);
    expect(container.textContent).toContain(`${initialAp - 1} PA`);

    // 3) Réaction de sélection : changement de Ferrailleur actif -> SquadBar affiche la fiche de m2
    await act(async () => {
      dispatchApi!.dispatch({ type: 'SELECT_SALVAGER', salvagerId: secondId });
    });
    expect(container.textContent).toContain(secondName);

    // 4) Réaction préférences : audio et peinture -> Hud et SquadBar se mettent à jour
    const beforeAudioHud = hudLayoutSpy.mock.calls.length;
    await act(async () => {
      prefsApi!.toggleAudio();
    });
    expect(hudLayoutSpy.mock.calls.length).toBeGreaterThan(beforeAudioHud);
    expect(container.textContent).toContain('🔇');

    const nextPaint = cloneSquadPaintConfig(prefsApi!.paintConfig);
    nextPaint.salvagers[latestState!.salvagers[1].code] = {
      ...nextPaint.salvagers[latestState!.salvagers[1].code],
      name: 'Valkyr-Test',
    };
    await act(async () => {
      prefsApi!.applyPaintConfig(nextPaint);
    });
    expect(container.textContent).toContain('Valkyr-Test');

    // 5) Réaction UI : mise en pause -> Hud met à jour le bouton pause, et le sablier s'arrête
    const beforePauseHud = hudLayoutSpy.mock.calls.length;
    await act(async () => {
      uiApi!.togglePause();
    });
    expect(hudLayoutSpy.mock.calls.length).toBeGreaterThan(beforePauseHud);
    expect(container.textContent).toContain('▶️');
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(container.textContent).toContain('00:53');

    // 6) Reprise et changement de tour -> Hud met à jour le bandeau de phase
    await act(async () => {
      uiApi!.togglePause();
    });
    await act(async () => {
      dispatchApi!.dispatch({ type: 'END_SALVAGER_TURN' });
    });
    expect(container.textContent).toContain('PHASE SPORULÉE');

    await act(async () => {
      root.unmount();
    });
  });
});
