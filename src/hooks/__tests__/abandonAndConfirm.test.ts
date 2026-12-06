import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultIndividualsState } from '../../game/individuals';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { createEmptyEconomy } from '../../game/shop';
import type { LoadoutId, MissionDef } from '../../game/types';
import { createDefaultSquadPaintConfig } from '../../paint/storage';

const MISSION = REFERENCE_MISSIONS[0] as MissionDef;

const SRC_FILES = import.meta.glob('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('A26 — absence totale de window.confirm natif et confirmation non bloquante', () => {
  afterEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('aucun fichier source hors tests ne contient window.confirm', () => {
    const offenders: string[] = [];
    for (const [filePath, content] of Object.entries(SRC_FILES)) {
      if (filePath.includes('/__tests__/')) continue;
      if (/\bwindow\.confirm\s*\(/.test(content) || /(^|[^.\w])confirm\s*\(/.test(content)) {
        offenders.push(filePath.replace(/^\//, ''));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('abandonMission ouvre une confirmation sans window.confirm : Annuler préserve la partie, Confirmer abandonne', async () => {
    vi.resetModules();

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
          G: 'HEAVY_RIVETER',
          D: 'HEAVY_RIVETER',
          N: 'HEAVY_RIVETER',
        } as Record<string, LoadoutId>,
        squadArmors: {},
        individualsState: createDefaultIndividualsState(42),
        registerSessionBridge: vi.fn(),
      }),
    }));
    vi.doMock('../useEconomyContext', () => ({
      useEconomy: () => ({
        economyRef: { current: createEmptyEconomy() },
        roleProgressionRef: { current: { version: 1 as const, completed: {} } },
        serverEconomyRef: { current: { startMission: vi.fn(), inspectResumedRun: () => ({ status: 'none' }) } },
        resetVictoryState: vi.fn(),
        recordVictory: vi.fn(),
        recordDefeat: vi.fn(),
        kitStockRef: { current: {} },
        armorStockRef: { current: {} },
        reserveLocalArmors: vi.fn(),
      }),
    }));

    const nativeConfirmSpy = vi.fn(() => true);
    vi.stubGlobal('window', {
      confirm: nativeConfirmSpy,
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      addEventListener: () => {},
      removeEventListener: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {},
    });

    const { GameSessionProvider, useGameDispatch, useGameState } = await import('../useGameSession');

    let latestDispatch: ReturnType<typeof useGameDispatch> | null = null;
    let latestState: ReturnType<typeof useGameState> | null = null;
    const render = () => {
      stateCursor = 0;
      refCursor = 0;
      effects.length = 0;
      const walk = (node: unknown): void => {
        if (!node || typeof node !== 'object') return;
        const el = node as { type?: unknown; props?: Record<string, unknown> };
        if (typeof el.type === 'function') {
          walk((el.type as (p: Record<string, unknown>) => unknown)(el.props ?? {}));
        } else if (el.props?.children) {
          walk(el.props.children);
        }
      };
      const Probe = () => {
        latestDispatch = useGameDispatch();
        latestState = useGameState();
        return null;
      };
      walk({ type: GameSessionProvider, props: { initialSave: null, children: { type: Probe, props: {} } } });
      for (const eff of effects) eff();
    };

    render();
    latestDispatch!.startSelectedMission(0, false, MISSION);
    render();
    expect(latestState!.state.phase).toBe('SALVAGERS');

    latestDispatch!.abandonMission();
    render();

    expect(nativeConfirmSpy).not.toHaveBeenCalled();
    expect((latestState as unknown as { abandonConfirmOpen?: boolean }).abandonConfirmOpen).toBe(true);
    expect(latestState!.state.phase).toBe('SALVAGERS');

    (latestDispatch as unknown as { cancelAbandonMission: () => void }).cancelAbandonMission();
    render();
    expect((latestState as unknown as { abandonConfirmOpen?: boolean }).abandonConfirmOpen).toBe(false);
    expect(latestState!.state.phase).toBe('SALVAGERS');

    latestDispatch!.abandonMission();
    render();
    (latestDispatch as unknown as { confirmAbandonMission: () => void }).confirmAbandonMission();
    render();
    expect(latestState!.state.phase).toBe('GAMEOVER');
  });
});
