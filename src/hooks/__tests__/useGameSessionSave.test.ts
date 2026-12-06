import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultIndividualsState } from '../../game/individuals';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { createEmptyEconomy } from '../../game/shop';
import type { ArmorId, LoadoutId, MissionDef } from '../../game/types';
import { createDefaultSquadPaintConfig } from '../../paint/storage';
import { SAVE_KEY } from '../../utils/savegame';

const PURGE_MISSION = REFERENCE_MISSIONS.find((m) => m.winType === 'PURGE_ROOM') as MissionDef;

function createMemoryStorage() {
  const map = new Map<string, string>();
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

/**
 * Pilote minimaliste de composants/hooks React en environnement Node :
 * exécute les `useEffect` (y compris flush `visibilitychange` / `pagehide` et
 * règlement `GAMEOVER`) sans dépendance DOM externe.
 */
async function mountSessionHarness(opts: {
  recordVictoryMock: ReturnType<typeof vi.fn>;
  recordDefeatMock: ReturnType<typeof vi.fn>;
  notifyMock: ReturnType<typeof vi.fn>;
}) {
  vi.resetModules();

  const states: unknown[] = [];
  const refs: Array<{ current: unknown }> = [];
  const effects: Array<() => void | (() => void)> = [];
  const cleanups: Array<() => void> = [];
  let stateCursor = 0;
  let refCursor = 0;
  let rerenderRequested = false;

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
          rerenderRequested = true;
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
          rerenderRequested = true;
        };
        return [states[idx] as S, dispatch] as const;
      },
      useRef: <T,>(init: T) => {
        const idx = refCursor++;
        if (!(idx in refs)) {
          refs[idx] = { current: init };
        }
        return refs[idx] as { current: T };
      },
      useMemo: <T,>(fn: () => T) => fn(),
      useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
      useEffect: (fn: () => void | (() => void)) => {
        effects.push(fn);
      },
    };
  });

  vi.doMock('react-router-dom', () => ({
    useNavigate: () => vi.fn(),
  }));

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
      notify: opts.notifyMock,
      flashBanner: vi.fn(),
      pingSalvagerLocator: vi.fn(),
    }),
  }));

  const unlockedProgression = {
    version: 1 as const,
    completed: Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [
        `proc:${i + 1}`,
        {
          missionKey: `proc:${i + 1}`,
          bestTurns: 5,
          bestKills: 5,
          bestSalvagersAlive: 5,
          completions: 1,
          lastCompletedAt: '2026-12-05T10:00:00Z',
        },
      ]),
    ),
  };

  const economy = {
    ...createEmptyEconomy(),
    purchasedIds: [
      'role:TORCH_PURGER',
      'role:BREACH_SAW',
      'role:ROTARY_AUTOCANNON',
      'role:CEM_OPERATOR',
      'role:SWARM_MISSILES',
    ],
  };

  vi.doMock('../useUiPreferencesContext', () => ({
    useUiPreferences: () => ({
      initAudio: vi.fn(),
      playSounds: vi.fn(),
      updateAmbientTension: vi.fn(),
      reducedMotion: true,
      docVisible: true,
      aiSpeed: 1,
      timerEnabled: false,
      timerSeconds: 180,
    }),
  }));

  vi.doMock('../usePlayerProfileContext', () => ({
    usePlayerProfile: () => ({
      paintConfig: createDefaultSquadPaintConfig(),
      squadLoadouts: {
        L: 'FOREMAN_CUTTER',
        Z: 'HEAVY_RIVETER',
        G: 'TORCH_PURGER',
        D: 'HEAVY_RIVETER',
        N: 'BREACH_SAW',
      } as Record<string, LoadoutId>,
      squadArmors: { G: 'HEAVY', N: 'LIGHT' } as Partial<Record<string, ArmorId>>,
      individualsState: createDefaultIndividualsState(42),
      registerSessionBridge: vi.fn(),
    }),
  }));

  vi.doMock('../useEconomyContext', () => ({
    useEconomy: () => ({
      economyRef: { current: economy },
      roleProgressionRef: { current: unlockedProgression },
      serverEconomyRef: {
        current: {
          startMission: vi.fn(),
          inspectResumedRun: () => ({ status: 'none' }),
        },
      },
      resetVictoryState: vi.fn(),
      recordVictory: opts.recordVictoryMock,
      recordDefeat: opts.recordDefeatMock,
      kitStockRef: { current: { BREACH_SAW: 1 } },
      armorStockRef: { current: { LIGHT: 1 } },
      reserveLocalArmors: vi.fn(),
    }),
  }));

  const { GameSessionProvider, useGameDispatch, useGameState } = await import('../useGameSession');
  const savegameMod = await import('../../utils/savegame');

  let latestDispatch: ReturnType<typeof useGameDispatch> | null = null;
  let latestState: ReturnType<typeof useGameState> | null = null;

  function renderTree(props: Record<string, unknown>) {
    function Probe() {
      latestDispatch = useGameDispatch();
      latestState = useGameState();
      return null;
    }
    function walk(node: unknown): void {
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
    }

    for (let pass = 0; pass < 6; pass++) {
      stateCursor = 0;
      refCursor = 0;
      effects.length = 0;
      rerenderRequested = false;
      walk({ type: GameSessionProvider, props: { ...props, children: { type: Probe, props: {} } } });
      while (cleanups.length > 0) cleanups.pop()!();
      for (const eff of effects) {
        const cleanup = eff();
        if (typeof cleanup === 'function') cleanups.push(cleanup);
      }
      if (!rerenderRequested) break;
    }
  }

  return {
    savegameMod,
    renderTree,
    getDispatch: () => latestDispatch!,
    getState: () => latestState!,
    unmount: () => {
      while (cleanups.length > 0) cleanups.pop()!();
    },
  };
}

describe('useGameSession — persistance des prêts, visibilitychange et QuotaExceededError (A24/A25)', () => {
  afterEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('conserve lentCodes et lentArmorCodes après sauvegarde et rechargement pour restituer uniquement le matériel personnel', async () => {
    const storage = createMemoryStorage();
    const winListeners = new Map<string, Set<() => void>>();
    const docListeners = new Map<string, Set<() => void>>();

    const docStub = {
      visibilityState: 'visible',
      addEventListener: (evt: string, cb: () => void) => {
        if (!docListeners.has(evt)) docListeners.set(evt, new Set());
        docListeners.get(evt)!.add(cb);
      },
      removeEventListener: (evt: string, cb: () => void) => {
        docListeners.get(evt)?.delete(cb);
      },
    };

    vi.stubGlobal('window', {
      localStorage: storage.localStorage,
      setTimeout: () => 1,
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {},
      confirm: () => true,
      addEventListener: (evt: string, cb: () => void) => {
        if (!winListeners.has(evt)) winListeners.set(evt, new Set());
        winListeners.get(evt)!.add(cb);
      },
      removeEventListener: (evt: string, cb: () => void) => {
        winListeners.get(evt)?.delete(cb);
      },
    });
    vi.stubGlobal('document', docStub);

    // 1) Session initiale : Purge avec prêt gratuit (G: TORCH_PURGER + HEAVY) et matériel perso (N: BREACH_SAW + LIGHT)
    const session1 = await mountSessionHarness({
      recordVictoryMock: vi.fn(),
      recordDefeatMock: vi.fn(),
      notifyMock: vi.fn(),
    });
    session1.renderTree({ initialSave: null });
    session1.getDispatch().startSelectedMission(0, false, PURGE_MISSION);
    session1.renderTree({ initialSave: null });

    // Sauvegarde via pagehide (existant avant correctif) puis rechargement
    for (const cb of winListeners.get('pagehide') ?? []) cb();
    expect(storage.map.has(SAVE_KEY)).toBe(true);
    session1.unmount();

    // 2) Rechargement complet : on relit uniquement depuis localStorage
    const recordVictory2 = vi.fn();
    const recordDefeat2 = vi.fn();
    const session2 = await mountSessionHarness({
      recordVictoryMock: recordVictory2,
      recordDefeatMock: recordDefeat2,
      notifyMock: vi.fn(),
    });
    const loadSessionFn = (session2.savegameMod as Record<string, unknown>).loadSavedSession as
      | (() => { game: ReturnType<typeof session2.getState>['state']; lentCodes: string[]; lentArmorCodes: string[] } | null)
      | undefined;
    const reloaded = loadSessionFn ? loadSessionFn() : { game: session2.savegameMod.loadSavedGame()!, lentCodes: [], lentArmorCodes: [] };
    expect(reloaded).not.toBeNull();

    const props2 = {
      initialSave: reloaded!.game,
      initialLentCodes: reloaded!.lentCodes,
      initialLentArmorCodes: reloaded!.lentArmorCodes,
    };
    session2.renderTree(props2);
    // Fin de partie avec tous les Ferrailleurs vivants : seul le matériel personnel (N) est restitué.
    session2.getDispatch().abandonMission();
    session2.renderTree(props2);
    session2.getDispatch().confirmAbandonMission();
    session2.renderTree(props2);

    expect(recordDefeat2).toHaveBeenCalledTimes(1);
    const params = recordDefeat2.mock.calls[0][0] as {
      survivingKits: LoadoutId[];
      survivingArmors: ArmorId[];
    };
    expect(params.survivingKits).toEqual(['BREACH_SAW']);
    expect(params.survivingArmors).toEqual(['LIGHT']);
    expect(reloaded!.lentCodes).toEqual(['G']);
    expect(reloaded!.lentArmorCodes).toEqual(['G']);
    session2.unmount();
  });

  it('sauvegarde immédiatement lorsque visibilitychange passe à hidden (mobile)', async () => {
    const storage = createMemoryStorage();
    const docListeners = new Map<string, Set<() => void>>();
    const docStub = {
      visibilityState: 'visible',
      addEventListener: (evt: string, cb: () => void) => {
        if (!docListeners.has(evt)) docListeners.set(evt, new Set());
        docListeners.get(evt)!.add(cb);
      },
      removeEventListener: (evt: string, cb: () => void) => {
        docListeners.get(evt)?.delete(cb);
      },
    };
    vi.stubGlobal('window', {
      localStorage: storage.localStorage,
      setTimeout: () => 1,
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal('document', docStub);

    const session = await mountSessionHarness({
      recordVictoryMock: vi.fn(),
      recordDefeatMock: vi.fn(),
      notifyMock: vi.fn(),
    });
    session.renderTree({ initialSave: null });
    session.getDispatch().startSelectedMission(0, false, PURGE_MISSION);
    session.renderTree({ initialSave: null });

    docStub.visibilityState = 'hidden';
    for (const cb of docListeners.get('visibilitychange') ?? []) cb();

    expect(storage.map.has(SAVE_KEY)).toBe(true);
    session.unmount();
  });

  it('avertit le joueur en cas de QuotaExceededError lors de la sauvegarde', async () => {
    const notifyMock = vi.fn();
    const winListeners = new Map<string, Set<() => void>>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => null,
        setItem: () => {
          const err = new Error('Storage full');
          err.name = 'QuotaExceededError';
          throw err;
        },
        removeItem: () => {},
      },
      setTimeout: () => 1,
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {},
      addEventListener: (evt: string, cb: () => void) => {
        if (!winListeners.has(evt)) winListeners.set(evt, new Set());
        winListeners.get(evt)!.add(cb);
      },
      removeEventListener: (evt: string, cb: () => void) => {
        winListeners.get(evt)?.delete(cb);
      },
    });
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: () => {},
      removeEventListener: () => {},
    });

    const session = await mountSessionHarness({
      recordVictoryMock: vi.fn(),
      recordDefeatMock: vi.fn(),
      notifyMock,
    });
    session.renderTree({ initialSave: null });
    session.getDispatch().startSelectedMission(0, false, PURGE_MISSION);
    session.renderTree({ initialSave: null });

    for (const cb of winListeners.get('pagehide') ?? []) cb();
    for (const cb of winListeners.get('pagehide') ?? []) cb();

    const warnings = notifyMock.mock.calls.filter(
      ([text, tone]) =>
        tone === 'warning' && typeof text === 'string' && /stockage|quota/i.test(text),
    );
    expect(warnings.length).toBe(1);
    session.unmount();
  });
});
