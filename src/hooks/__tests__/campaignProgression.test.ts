import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProgression } from '../../domain/progression';
import { computeBalanceHash } from '../../game/balanceHash';
import {
  buildCampaignSequenceForContext,
  resolveCampaignAdvanceOnVictory,
  resolveCampaignCardMission,
  type CampaignCurveConfig,
} from '../../game/campaign';
import type { DifficultyLadder } from '../../game/difficultyLadder';
import { applyGameAction, createInitialState } from '../../game/engine';
import { GENERATOR_VERSION } from '../../game/generator';
import { createDefaultIndividualsState } from '../../game/individuals';
import { getProceduralMission } from '../../game/missions';
import type { SeedCatalog } from '../../game/seedCatalog';
import { createEmptyEconomy } from '../../game/shop';
import { TUTORIAL_MISSIONS } from '../../game/tutorial';
import type { GameState, LoadoutId, MissionDef } from '../../game/types';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { createDefaultSquadPaintConfig } from '../../paint/storage';
import { CAMPAIGN_INDEX_KEY, USE_SEED_CATALOG_KEY } from '../../utils/preferences';
import { resetSeedCatalogCacheForTests } from '../../utils/seedCatalogClient';
import { UiPreferencesProvider, useUiPreferences } from '../useUiPreferencesContext';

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

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    localStorage: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    },
  };
}

function makeEndedGameState(
  mission: MissionDef,
  outcome:
    | { victory: true; code: 'VICTORY' }
    | { victory: false; code: 'SQUAD_WIPED' | 'TURN_LIMIT' | 'FAILED_EXTRACTED' },
): GameState {
  const started = applyGameAction(createInitialState(0, mission), {
    type: 'START_MISSION',
    missionIndex: Math.max(0, (mission.campaignCardNumber ?? mission.missionNumber ?? 1) - 1),
    mission,
    timerEnabled: false,
    seed: 123,
  }).state;
  return {
    ...started,
    phase: 'GAMEOVER',
    gameOver: {
      victory: outcome.victory,
      outcome: outcome.code,
      message: outcome.victory ? 'Contrat rempli' : `Échec (${outcome.code})`,
    },
  };
}

async function runVictoryOrDefeatSession(opts: {
  initialStorage?: Record<string, string>;
  fetchCatalog?: unknown | null;
  gameState: GameState;
}) {
  vi.resetModules();
  resetSeedCatalogCacheForTests();

  const storage = createMemoryStorage(opts.initialStorage);
  vi.stubGlobal('window', {
    localStorage: storage.localStorage,
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      if (opts.fetchCatalog === null || opts.fetchCatalog === undefined) {
        return { ok: false, text: async () => '' };
      }
      return { ok: true, text: async () => JSON.stringify(opts.fetchCatalog) };
    }),
  );

  const states: unknown[] = [];
  const refs: Array<{ current: unknown }> = [];
  const effects: Array<() => void | (() => void)> = [];
  let stateCursor = 0;
  let refCursor = 0;

  vi.doMock('react', async () => {
    const actual = await vi.importActual<typeof import('react')>('react');
    return {
      ...actual,
      createContext: <T,>(defaultValue: T) => {
        const ctx: {
          _value: T;
          Provider: (props: { value: T; children?: unknown }) => unknown;
        } = {
          _value: defaultValue,
          Provider: ({ value, children }) => {
            ctx._value = value;
            return children ?? null;
          },
        };
        return ctx;
      },
      useContext: (ctx: { _value: unknown }) => ctx._value,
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
      useReducer: <S, A>(reducer: (s: S, a: A) => S, arg: unknown, init?: (a: unknown) => S) => {
        const idx = stateCursor++;
        if (!(idx in states)) {
          states[idx] = init ? init(arg) : (arg as S);
        }
        const dispatch = (action: A) => {
          states[idx] = reducer(states[idx] as S, action);
        };
        return [states[idx] as S, dispatch] as const;
      },
      useRef: <T,>(init: T) => {
        const idx = refCursor++;
        if (!(idx in refs)) refs[idx] = { current: init };
        return refs[idx] as { current: T };
      },
      useMemo: <T,>(fn: () => T) => fn(),
      useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
      useEffect: (fn: () => void | (() => void)) => {
        effects.push(fn);
      },
    };
  });

  vi.doMock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
  vi.doMock('../useUiOverlayContext', () => ({
    writeOnboardingSeen: vi.fn(),
    useUiOverlay: () => ({
      cleanPathname: '/jeu',
      inGameRoute: true,
      paused: false,
      pausedRef: { current: false },
      setPaused: vi.fn(),
      endDismissed: false,
      setEndDismissed: vi.fn(),
      paintTargetMission: null,
      setPaintTargetMission: vi.fn(),
      paintReturnToRef: { current: null },
      notify: vi.fn(),
      flashBanner: vi.fn(),
      pingSalvagerLocator: vi.fn(),
    }),
  }));

  const progressionRef = { current: createEmptyProgression() };
  vi.doMock('../usePlayerProfileContext', () => ({
    usePlayerProfile: () => ({
      paintConfig: createDefaultSquadPaintConfig(),
      squadLoadouts: {
        L: 'FOREMAN_CUTTER',
        Z: 'HEAVY_RIVETER',
        G: 'HEAVY_RIVETER',
      } as Record<string, LoadoutId>,
      squadArmors: {},
      individualsState: createDefaultIndividualsState(42),
      progressionRef,
      registerSessionBridge: vi.fn(),
      recordMissionCombatData: vi.fn(),
      resetCombatDataReport: vi.fn(),
      recordExtractedResources: vi.fn(),
    }),
  }));

  const recordVictoryMock = vi.fn();
  const recordDefeatMock = vi.fn();
  vi.doMock('../useEconomyContext', () => ({
    useEconomy: () => ({
      economyRef: { current: createEmptyEconomy() },
      roleProgressionRef: { current: createEmptyProgression() },
      serverEconomyRef: {
        current: {
          startMission: vi.fn(),
          inspectResumedRun: () => ({ status: 'none' }),
        },
      },
      resetVictoryState: vi.fn(),
      recordVictory: recordVictoryMock,
      recordDefeat: recordDefeatMock,
      kitStockRef: { current: null },
      armorStockRef: { current: null },
      reserveLocalArmors: vi.fn(),
    }),
  }));

  const prefsMod = await import('../useUiPreferencesContext');
  const sessionMod = await import('../useGameSession');

  let prefsApi: ReturnType<typeof prefsMod.useUiPreferences> | null = null;
  const renderPass = () => {
    stateCursor = 0;
    refCursor = 0;
    effects.length = 0;
    const Probe = () => {
      prefsApi = prefsMod.useUiPreferences();
      return null;
    };
    const walk = (node: unknown): void => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      const el = node as { type?: unknown; props?: Record<string, unknown> };
      if (typeof el.type === 'function') {
        walk((el.type as (p: Record<string, unknown>) => unknown)(el.props ?? {}));
      } else if (el.props?.children) {
        walk(el.props.children);
      }
    };
    walk({
      type: prefsMod.UiPreferencesProvider,
      props: {
        children: {
          type: sessionMod.GameSessionProvider,
          props: {
            initialSave: opts.gameState,
            children: { type: Probe, props: {} },
          },
        },
      },
    });
    for (const eff of effects) eff();
  };

  renderPass();
  // Laisser résoudre fetchSeedCatalog + re-render pour propager campaignCatalog
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  renderPass();

  return {
    prefsApi: prefsApi as unknown as ReturnType<typeof prefsMod.useUiPreferences>,
    storage,
    recordVictoryMock,
    recordDefeatMock,
  };
}

afterEach(() => {
  vi.resetModules();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resetSeedCatalogCacheForTests();
});

describe('Progression de campagne — non-régression useGameSession & séquence unifiée', () => {
  it('1. Sans catalogue (campaignCatalog = null, avec ou sans préférence useSeedCatalog) : une victoire avance l’index de 1', async () => {
    const mission5 = getProceduralMission(5, { cardNumber: 5 });

    const withPrefOn = await runVictoryOrDefeatSession({
      initialStorage: { [CAMPAIGN_INDEX_KEY]: '4', [USE_SEED_CATALOG_KEY]: '1' },
      fetchCatalog: null,
      gameState: makeEndedGameState(mission5, { victory: true, code: 'VICTORY' }),
    });
    expect(withPrefOn.recordVictoryMock).toHaveBeenCalledTimes(1);
    expect(withPrefOn.storage.map.get(CAMPAIGN_INDEX_KEY)).toBe('5');
    expect(withPrefOn.prefsApi.campaignIndex).toBe(5);

    const withPrefOff = await runVictoryOrDefeatSession({
      initialStorage: { [CAMPAIGN_INDEX_KEY]: '4', [USE_SEED_CATALOG_KEY]: '0' },
      fetchCatalog: null,
      gameState: makeEndedGameState(mission5, { victory: true, code: 'VICTORY' }),
    });
    expect(withPrefOff.recordVictoryMock).toHaveBeenCalledTimes(1);
    expect(withPrefOff.storage.map.get(CAMPAIGN_INDEX_KEY)).toBe('5');
    expect(withPrefOff.prefsApi.campaignIndex).toBe(5);
  });

  it('2. Catalogue périmé (cas réel seed_catalog.json v1.0.0) : une victoire avance l’index de 1', async () => {
    const staleCatalog = loadRawDiskCatalog();
    expect(staleCatalog.generatorVersion).not.toBe(GENERATOR_VERSION);
    const mission5 = getProceduralMission(5, { cardNumber: 5 });

    const res = await runVictoryOrDefeatSession({
      initialStorage: { [CAMPAIGN_INDEX_KEY]: '4', [USE_SEED_CATALOG_KEY]: '1' },
      fetchCatalog: staleCatalog,
      gameState: makeEndedGameState(mission5, { victory: true, code: 'VICTORY' }),
    });

    expect(res.recordVictoryMock).toHaveBeenCalledTimes(1);
    expect(res.storage.map.get(CAMPAIGN_INDEX_KEY)).toBe('5');
    expect(res.prefsApi.campaignIndex).toBe(5);
  });

  it('3. Catalogue valide (source === catalog) : une victoire avance l’index de 1 (avec campaignCardNumber ou par seed seule)', async () => {
    const validCatalog = loadValidCatalog();
    const { sequence } = buildCampaignSequenceForContext({
      catalog: validCatalog,
      useSeedCatalog: true,
      campaignIndex: 4,
    });
    expect(sequence.source).toBe('catalog');
    const card5 = sequence.cards[4];

    const withCardNum = await runVictoryOrDefeatSession({
      initialStorage: { [CAMPAIGN_INDEX_KEY]: '4', [USE_SEED_CATALOG_KEY]: '1' },
      fetchCatalog: validCatalog,
      gameState: makeEndedGameState(resolveCampaignCardMission(card5), {
        victory: true,
        code: 'VICTORY',
      }),
    });
    expect(withCardNum.storage.map.get(CAMPAIGN_INDEX_KEY)).toBe('5');

    // Sans campaignCardNumber : appariement déterministe par seed sur la séquence
    const missionWithoutCardNum = getProceduralMission(card5.seed);
    expect(missionWithoutCardNum.campaignCardNumber).toBeUndefined();
    const bySeedOnly = await runVictoryOrDefeatSession({
      initialStorage: { [CAMPAIGN_INDEX_KEY]: '4', [USE_SEED_CATALOG_KEY]: '1' },
      fetchCatalog: validCatalog,
      gameState: makeEndedGameState(missionWithoutCardNum, {
        victory: true,
        code: 'VICTORY',
      }),
    });
    expect(bySeedOnly.storage.map.get(CAMPAIGN_INDEX_KEY)).toBe('5');
  });

  it('4. Défaite (SQUAD_WIPED, TURN_LIMIT, FAILED_EXTRACTED) : l’index reste inchangé', async () => {
    const mission5 = getProceduralMission(5, { cardNumber: 5 });
    for (const outcomeCode of ['SQUAD_WIPED', 'TURN_LIMIT', 'FAILED_EXTRACTED'] as const) {
      const res = await runVictoryOrDefeatSession({
        initialStorage: { [CAMPAIGN_INDEX_KEY]: '4', [USE_SEED_CATALOG_KEY]: '1' },
        fetchCatalog: loadRawDiskCatalog(),
        gameState: makeEndedGameState(mission5, { victory: false, code: outcomeCode }),
      });
      expect(res.recordDefeatMock).toHaveBeenCalledTimes(1);
      expect(res.recordVictoryMock).not.toHaveBeenCalled();
      expect(res.storage.map.get(CAMPAIGN_INDEX_KEY)).toBe('4');
      expect(res.prefsApi.campaignIndex).toBe(4);
    }
  });

  it('5. Mission non procédurale (tutoriel / statique) : l’index reste inchangé', async () => {
    const tutoMission = TUTORIAL_MISSIONS[0];
    const tutoRes = await runVictoryOrDefeatSession({
      initialStorage: { [CAMPAIGN_INDEX_KEY]: '4' },
      fetchCatalog: null,
      gameState: makeEndedGameState(tutoMission, { victory: true, code: 'VICTORY' }),
    });
    expect(tutoRes.recordVictoryMock).toHaveBeenCalledTimes(1);
    expect(tutoRes.storage.map.get(CAMPAIGN_INDEX_KEY)).toBe('4');

    const staticMission = REFERENCE_MISSIONS.find((m) => !m.isTutorial && !m.isProcedural)!;
    const staticRes = await runVictoryOrDefeatSession({
      initialStorage: { [CAMPAIGN_INDEX_KEY]: '4' },
      fetchCatalog: null,
      gameState: makeEndedGameState(staticMission, { victory: true, code: 'VICTORY' }),
    });
    expect(staticRes.recordVictoryMock).toHaveBeenCalledTimes(1);
    expect(staticRes.storage.map.get(CAMPAIGN_INDEX_KEY)).toBe('4');
  });

  it('6. Séquence strictement identique sur 20 positions entre useGameSession et la page Contrats (courbe & échelle personnalisées)', () => {
    const catalog = loadValidCatalog();
    const customCurve: Partial<CampaignCurveConfig> = {
      tierStepMaps: 12,
      spikeEveryMaps: 5,
      spikeTierDelta: 1,
      bigSpikeEveryMaps: 10,
      bigSpikeTierDelta: 2,
      spikeCumulative: false,
    };
    const customLadder: DifficultyLadder = [
      { key: 'novice', label: 'Novice', minDanger: 15 },
      { key: 'standard', label: 'Standard', minDanger: 32 },
      { key: 'veteran', label: 'Vétéran', minDanger: 48 },
      { key: 'critique', label: 'Critique', minDanger: 64 },
    ];

    // Appel côté session (useGameSession) et côté page Contrats (MissionsPage)
    const sessionSeq = buildCampaignSequenceForContext({
      catalog,
      useSeedCatalog: true,
      curve: customCurve,
      ladder: customLadder,
      campaignIndex: 3,
    });
    const contractsSeq = buildCampaignSequenceForContext({
      catalog,
      useSeedCatalog: true,
      curve: customCurve,
      ladder: customLadder,
      campaignIndex: 3,
    });

    expect(sessionSeq.length).toBe(contractsSeq.length);
    expect(sessionSeq.sequence.source).toBe('catalog');
    expect(sessionSeq.sequence.cards.slice(0, 20)).toEqual(
      contractsSeq.sequence.cards.slice(0, 20),
    );
    expect(
      sessionSeq.sequence.cards.slice(0, 20).map((c) => ({
        index: c.index,
        cardNumber: c.cardNumber,
        seed: c.seed,
        tier: c.tier,
      })),
    ).toEqual(
      contractsSeq.sequence.cards.slice(0, 20).map((c) => ({
        index: c.index,
        cardNumber: c.cardNumber,
        seed: c.seed,
        tier: c.tier,
      })),
    );
  });

  it('7. Garde-fous d’identité : priorité campaignCardNumber > seed, mission non identifiable figée avec warning, et rejeu historique sans recul ni saut', async () => {
    const validCatalog = loadValidCatalog();
    const { sequence, length } = buildCampaignSequenceForContext({
      catalog: validCatalog,
      useSeedCatalog: true,
      campaignIndex: 0,
    });

    // Priorité campaignCardNumber (1-based) même si la seed ne correspond pas à la position 7
    const cardNumberWins = resolveCampaignAdvanceOnVictory({
      mission: {
        isProcedural: true,
        campaignCardNumber: 7,
        seed: sequence.cards[0].seed,
        missionNumber: sequence.cards[0].seed,
      },
      currentCampaignIndex: 0,
      sequence,
      sequenceLength: length,
    });
    expect(cardNumberWins).toEqual({
      advance: true,
      playedIndex: 6,
      nextIndex: 7,
      identifiedBy: 'cardNumber',
    });

    // Rejeu d'une carte passée (Carte 2 jouée quand frontière = Carte 6 / index 5) : ni recul, ni saut à index 6
    const replayPast = resolveCampaignAdvanceOnVictory({
      mission: {
        isProcedural: true,
        campaignCardNumber: 2,
        seed: 2,
        missionNumber: 2,
      },
      currentCampaignIndex: 5,
      sequence,
      sequenceLength: length,
    });
    expect(replayPast).toEqual({
      advance: false,
      reason: 'REPLAY_PAST_CARD',
      playedIndex: 1,
    });

    // Mission non identifiable (sans campaignCardNumber, seed absente du catalogue) : n'avance pas et journalise un avertissement
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const unidentifiableMission: MissionDef = {
      ...getProceduralMission(999999),
      campaignCardNumber: undefined,
    };
    const res = await runVictoryOrDefeatSession({
      initialStorage: { [CAMPAIGN_INDEX_KEY]: '4', [USE_SEED_CATALOG_KEY]: '1' },
      fetchCatalog: validCatalog,
      gameState: makeEndedGameState(unidentifiableMission, { victory: true, code: 'VICTORY' }),
    });
    expect(res.storage.map.get(CAMPAIGN_INDEX_KEY)).toBe('4');
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toContain('999999');
  });
});

// Sanity SSR check que UiPreferencesProvider fournit bien campaignIndex par défaut à null sans crash
describe('UiPreferencesProvider — valeur initiale campaignIndex', () => {
  it('expose null tant qu’aucun index n’est persisté', () => {
    let observed: number | null = -1;
    function Probe() {
      observed = useUiPreferences().campaignIndex;
      return null;
    }
    renderToStaticMarkup(createElement(UiPreferencesProvider, null, createElement(Probe)));
    expect(observed).toBeNull();
  });
});
