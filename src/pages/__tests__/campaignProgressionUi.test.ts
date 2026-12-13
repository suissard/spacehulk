import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DIR_DX, DIR_DY } from '../../game/board';
import { computeBalanceHash } from '../../game/balanceHash';
import { buildCampaignSequenceForContext } from '../../game/campaign';
import { applyGameAction, createInitialState } from '../../game/engine';
import { GENERATOR_VERSION } from '../../game/generator';
import { getProceduralMission } from '../../game/missions';
import type { SeedCatalog } from '../../game/seedCatalog';
import type { Direction, GameState, MissionDef } from '../../game/types';
import { getEffectiveExtractionZone } from '../../game/victory/boxRetrieval';
import { GameProvider, useGameDispatch, useGameState, useUiPreferences } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { CAMPAIGN_INDEX_KEY, USE_SEED_CATALOG_KEY } from '../../utils/preferences';
import { getProceduralProgressKey, saveProgression, createEmptyProgression, recordMissionVictory } from '../../utils/progression';
import { saveGame } from '../../utils/savegame';
import { resetSeedCatalogCacheForTests } from '../../utils/seedCatalogClient';
import { HomePage } from '../HomePage';
import { MissionsPage } from '../MissionsPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface NodeProcessLike {
  cwd(): string;
  getBuiltinModule(name: string): unknown;
}
interface NodeFs {
  readFileSync(path: string, encoding: string): string;
}
interface NodePath {
  join(...paths: string[]): string;
}

const nodeProcess = (globalThis as unknown as { process: NodeProcessLike }).process;
const fs = nodeProcess.getBuiltinModule('node:fs') as NodeFs;
const path = nodeProcess.getBuiltinModule('node:path') as NodePath;

function loadRawDiskCatalog(): SeedCatalog {
  const raw = fs.readFileSync(path.join(nodeProcess.cwd(), 'public', 'seed_catalog.json'), 'utf8');
  return JSON.parse(raw) as SeedCatalog;
}

function loadValidCatalog(): SeedCatalog {
  return {
    ...loadRawDiskCatalog(),
    generatorVersion: GENERATOR_VERSION,
    balanceHash: computeBalanceHash(),
  };
}

function installTestDom() {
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
      return this.attributes.get('data-timeline-track') === 'true' ? 900 : 200;
    }
    get scrollWidth() {
      return this.attributes.get('data-timeline-track') === 'true' ? 1520 : 200;
    }
    getBoundingClientRect() {
      if (this.attributes.get('data-timeline-track') === 'true') {
        return { left: 0, width: 900, top: 0, right: 900, bottom: 160, height: 160, x: 0, y: 0 };
      }
      const cardNum = Number(this.attributes.get('data-timeline-card'));
      const contentLeft = Number.isFinite(cardNum) ? cardNum * 180 : 120;
      const parentScroll = this.parentNode?.scrollLeft ?? 0;
      const rectLeft = contentLeft - parentScroll;
      return {
        left: rectLeft,
        width: 200,
        top: 0,
        right: rectLeft + 200,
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
      this.listeners.set(type, list.filter((f) => f !== fn));
    }
    dispatchEvent(e: { type?: string } = {}) {
      for (const fn of this.listeners.get(e.type ?? '') ?? []) fn(e);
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
          for (const fn of cursor.listeners.get('click') ?? []) fn(event);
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
    clear: () => storage.clear(),
  };

  const win: Record<string, unknown> = {
    HTMLIFrameElement: class {},
    HTMLElement: MiniNode,
    Element: MiniNode,
    localStorage: localStorageMock,
    innerWidth: 900,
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
      docListeners.set(type, list.filter((f) => f !== fn));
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
  return { doc, findNode, storage };
}

/**
 * Construit un état de partie actif à 1 pas FWD de l'extraction victorieuse
 * pour la mission donnée (`objectiveComplete: true` et `carryingBlackBox: true`).
 */
function makeOneStepToVictoryState(mission: MissionDef): GameState {
  const base = applyGameAction(createInitialState(0, mission), {
    type: 'START_MISSION',
    missionIndex: Math.max(0, (mission.campaignCardNumber ?? mission.missionNumber ?? 1) - 1),
    mission,
    timerEnabled: false,
    seed: 77,
  }).state;

  const zone = getEffectiveExtractionZone(base);
  const target = zone[0]!;
  // Trouver une case praticable adjacente vers `target`
  let entryDir: Direction = 0;
  let fromX = target.x;
  let fromY = target.y;
  for (const d of [0, 1, 2, 3] as const) {
    const candX = target.x - DIR_DX[d];
    const candY = target.y - DIR_DY[d];
    if (
      candY >= 0 &&
      candY < base.rows &&
      candX >= 0 &&
      candX < base.cols &&
      base.grid[candY][candX] !== 0
    ) {
      entryDir = d;
      fromX = candX;
      fromY = candY;
      break;
    }
  }

  return {
    ...base,
    objectiveComplete: true,
    spored: [],
    blips: [],
    salvagers: base.salvagers.map((s, idx) =>
      idx === 0
        ? {
            ...s,
            x: fromX,
            y: fromY,
            dir: entryDir,
            ap: 6,
            alive: true,
            carryingBlackBox: true,
          }
        : { ...s, x: 0, y: 0, alive: false },
    ),
    selectedSalvagerId: base.salvagers[0].id,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetSeedCatalogCacheForTests();
});

describe('UI Progression de campagne — Contrats & Accueil', () => {
  it('7a. Après victoire (catalogue périmé), la page Contrats ouverte au préalable se recentre sur la carte suivante (« En cours ») et le bouton la lance en 1 clic', async () => {
    resetSeedCatalogCacheForTests();
    const staleCatalog = loadRawDiskCatalog();
    const { doc, findNode } = installTestDom();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, text: async () => JSON.stringify(staleCatalog) })),
    );

    // Le joueur est à la Carte 5 (index 4) avec les cartes 1..4 complétées
    let prog = createEmptyProgression();
    for (let n = 1; n <= 4; n += 1) {
      prog = recordMissionVictory(prog, {
        missionKey: getProceduralProgressKey(n),
        missionNumber: n,
        turns: 5,
        kills: 4,
        salvagersAlive: 3,
      });
    }
    saveProgression(prog);
    window.localStorage.setItem(CAMPAIGN_INDEX_KEY, '4');
    window.localStorage.setItem(USE_SEED_CATALOG_KEY, '1');

    const mission5 = getProceduralMission(5, { cardNumber: 5 });
    saveGame(makeOneStepToVictoryState(mission5));

    let dispatchApi: ReturnType<typeof useGameDispatch> | null = null;
    let gameStateApi: ReturnType<typeof useGameState> | null = null;
    let prefsApi: ReturnType<typeof useUiPreferences> | null = null;

    function Harness() {
      dispatchApi = useGameDispatch();
      gameStateApi = useGameState();
      prefsApi = useUiPreferences();
      return createElement(MissionsPage, { initialCatalog: staleCatalog });
    }

    const host = doc.createElement('div');
    doc.body.appendChild(host);
    const root = createRoot(host as unknown as Element);

    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/missions'] },
          createElement(PwaProvider, null, createElement(GameProvider, null, createElement(Harness))),
        ),
      );
      await Promise.resolve();
    });

    // Avant victoire : Carte 5 est En cours ; on décale la vue dans l'historique pour tester le recentrage
    expect(
      findNode(host, (n) => n.getAttribute('data-timeline-state') === 'current')?.getAttribute(
        'data-timeline-card',
      ),
    ).toBe('5');

    const historyBtn = findNode(
      host,
      (n) => n.getAttribute('aria-label') === "Remonter dans l'historique",
    );
    expect(historyBtn).not.toBeNull();
    act(() => {
      historyBtn!.click();
    });
    expect(
      findNode(host, (n) => (n.getAttribute('aria-label') ?? '').includes('Revenir à la carte en cours')),
    ).not.toBeNull();

    // Victoire réelle sur Carte 5 (pas de rechargement manuel)
    await act(async () => {
      dispatchApi!.dispatch({ type: 'MOVE_SALVAGER', moveType: 'FWD' });
      await Promise.resolve();
    });

    expect(gameStateApi!.state.phase).toBe('GAMEOVER');
    expect(gameStateApi!.state.gameOver?.victory).toBe(true);
    expect(prefsApi!.campaignIndex).toBe(5);

    // Sans rechargement : la page Contrats affiche immédiatement Carte 6 comme « En cours » et recentrée
    const currentCard = findNode(
      host,
      (n) => n.getAttribute('data-timeline-state') === 'current',
    );
    expect(currentCard).not.toBeNull();
    expect(currentCard!.getAttribute('data-timeline-card')).toBe('6');
    expect(currentCard!.textContent).toContain('★ Carte 6');

    const hero = findNode(host, (n) => n.getAttribute('data-current-mission-hero') === 'true');
    expect(hero?.textContent).toContain('★ Carte 6 · En cours');

    // Le bouton « Revenir à la carte en cours » a disparu car la chronologie s'est recentrée sur Carte 6
    expect(
      findNode(host, (n) => (n.getAttribute('aria-label') ?? '').includes('Revenir à la carte en cours')),
    ).toBeNull();

    // Premier clic sur le bouton de lancement déploie immédiatement Carte 6
    const playBtn = findNode(host, (n) => n.getAttribute('data-primary-play') === 'true');
    expect(playBtn).not.toBeNull();
    expect(playBtn!.getAttribute('data-deploy-card')).toBe('6');
    expect(playBtn!.textContent).toContain('▶ Jouer Carte 6');

    act(() => {
      playBtn!.click();
    });
    expect(gameStateApi!.state.phase).toBe('SALVAGERS');
    expect(gameStateApi!.state.mission.campaignCardNumber).toBe(6);
    expect(gameStateApi!.state.mission.code).toBe('Carte 6');

    act(() => {
      root.unmount();
    });
  });

  it('7b. Accueil et Contrats proposent strictement la même prochaine carte (sans catalogue, catalogue périmé, et catalogue valide)', () => {
    const validCatalog = loadValidCatalog();
    const staleCatalog = loadRawDiskCatalog();
    const { sequence } = buildCampaignSequenceForContext({
      catalog: validCatalog,
      useSeedCatalog: true,
      campaignIndex: 5,
    });

    // Cas 1 : Catalogue périmé + campaignIndex = 5 (progression issue d'anciennes seeds catalogue)
    const progFromCatalogSeeds = progressionFromKeysHelper(
      sequence.cards.slice(0, 5).map((c) => c.seed),
    );
    const stubEnv = (entries: Record<string, string>) => {
      vi.stubGlobal('window', {
        localStorage: {
          getItem: (k: string) => (k in entries ? entries[k] : null),
          setItem: (k: string, v: string) => {
            entries[k] = v;
          },
          removeItem: (k: string) => {
            delete entries[k];
          },
        },
      });
    };

    for (const catalogCase of [null, staleCatalog, validCatalog] as const) {
      stubEnv({
        [CAMPAIGN_INDEX_KEY]: '5',
        [USE_SEED_CATALOG_KEY]: '1',
        terranullius_progression_v1: JSON.stringify(progFromCatalogSeeds),
      });

      const homeHtml = renderToStaticMarkup(
        createElement(
          MemoryRouter,
          { initialEntries: ['/'] },
          createElement(
            PwaProvider,
            null,
            createElement(GameProvider, null, createElement(HomePage, { initialCatalog: catalogCase })),
          ),
        ),
      );
      const missionsHtml = renderToStaticMarkup(
        createElement(
          MemoryRouter,
          { initialEntries: ['/missions'] },
          createElement(
            PwaProvider,
            null,
            createElement(
              GameProvider,
              null,
              createElement(MissionsPage, { initialCatalog: catalogCase }),
            ),
          ),
        ),
      );

      expect(homeHtml).toContain('Prochain contrat · Carte 6');
      expect(homeHtml).toContain('Carte 6 —');
      expect(missionsHtml).toContain('★ Carte 6 · En cours');
      expect(missionsHtml).toContain('▶ Jouer Carte 6');
    }
  });
});

function progressionFromKeysHelper(seeds: number[]) {
  let prog = createEmptyProgression();
  for (const s of seeds) {
    prog = recordMissionVictory(prog, {
      missionKey: getProceduralProgressKey(s),
      missionNumber: s,
      turns: 5,
      kills: 4,
      salvagersAlive: 3,
    });
  }
  return prog;
}
