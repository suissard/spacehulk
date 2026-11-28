import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { applyAiStep, applyGameAction, createInitialState } from '../game/engine';
import { getProceduralMission } from '../game/missions';
import type { GameAction, GameState, MissionDef, SoundId } from '../game/types';
import {
  buildTerminatorPaletteHashes,
  getTerminatorNamesByCode,
  loadSquadPaintConfig,
  saveSquadPaintConfig,
  type SquadPaintConfig,
} from '../paint/storage';
import { createVisualTimeline, pushFxEvents, type VisualTimeline } from '../render/effects';
import { makeSpriteVariantKey, preloadTerminatorVariants } from '../render/sprites';
import {
  getMissionProgressKey,
  loadProgression,
  recordMissionVictory,
  saveProgression,
  type ProgressionData,
} from '../utils/progression';
import { useAudio } from './useAudio';
import { useReducedMotion } from './useReducedMotion';

export type ToastTone = 'info' | 'warning' | 'error' | 'success';

export interface ToastMessage {
  id: number;
  text: string;
  tone: ToastTone;
}

export interface TurnBannerInfo {
  id: number;
  title: string;
  subtitle: string;
  tone: 'marines' | 'stealers';
}

const ONBOARDING_STORAGE_KEY = 'spacehulk_onboarding_seen_v1';

function readOnboardingSeen(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeOnboardingSeen(): void {
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

interface ReducerState {
  game: GameState;
  /** Effets visuels horodatés (tirs, flammes, textes flottants, secousse). */
  visuals: VisualTimeline;
  lastSounds: SoundId[];
  lastToast: string | null;
  eventSeq: number;
  aiDelayMs: number;
}

// `now` (et la graine de START_MISSION) sont capturés AVANT le dispatch :
// le reducer reste pur et peut être rejoué sans effet (StrictMode, undo, replay).
type InternalAction =
  | { kind: 'GAME'; action: GameAction; now: number }
  | { kind: 'STEP_AI'; now: number };

function newGameSeed(): number {
  try {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  } catch {
    return Math.floor(Math.random() * 0x100000000) >>> 0;
  }
}

function reducer(prev: ReducerState, act: InternalAction): ReducerState {
  if (act.kind === 'STEP_AI') {
    const res = applyAiStep(prev.game);
    return {
      ...prev,
      game: res.state,
      visuals: pushFxEvents(prev.visuals, res.fx, act.now),
      lastSounds: res.sounds,
      lastToast: null,
      eventSeq: prev.eventSeq + 1,
      aiDelayMs: res.delayMs,
    };
  }

  const res = applyGameAction(prev.game, act.action);
  return {
    ...prev,
    game: res.state,
    visuals: pushFxEvents(prev.visuals, res.fx, act.now),
    lastSounds: res.sounds,
    lastToast: res.toast,
    eventSeq: prev.eventSeq + 1,
    aiDelayMs: act.action.type === 'END_MARINE_TURN' ? 50 : 0,
  };
}

interface GameContextValue {
  state: GameState;
  /** Effets visuels horodatés (tirs, flammes, textes flottants, secousse). */
  visuals: VisualTimeline;
  progression: ProgressionData;
  paintConfig: SquadPaintConfig;
  terminatorVariantKeys: Readonly<Record<string, string | null>>;
  toast: ToastMessage | null;
  turnBanner: TurnBannerInfo | null;
  audioEnabled: boolean;
  showOnboarding: boolean;
  showMissions: boolean;
  showPaint: boolean;
  showRules: boolean;
  showLog: boolean;
  showEndModal: boolean;
  canReopenEndModal: boolean;
  dispatch: (action: GameAction) => void;
  notify: (text: string, tone?: ToastTone) => void;
  toggleAudio: () => void;
  openOnboarding: () => void;
  completeOnboarding: (openMissionPicker?: boolean) => void;
  openMissions: () => void;
  closeMissions: () => void;
  openPaint: (returnTo?: 'missions' | 'onboarding' | null) => void;
  closePaint: () => void;
  applyPaintConfig: (next: SquadPaintConfig) => void;
  openRules: () => void;
  closeRules: () => void;
  openLog: () => void;
  closeLog: () => void;
  dismissEndModal: () => void;
  reopenEndModal: () => void;
  startSelectedMission: (
    missionIndex: number,
    timerEnabled: boolean,
    mission?: MissionDef,
  ) => void;
  replayMission: () => void;
  startNextProceduralMission: () => void;
  openMissionsFromEnd: () => void;
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const [store, rawDispatch] = useReducer(reducer, undefined, () => ({
    game: createInitialState(0),
    visuals: createVisualTimeline(),
    lastSounds: [],
    lastToast: null,
    eventSeq: 0,
    aiDelayMs: 0,
  }));

  const { audioEnabled, initAudio, playSounds, toggleAudio, updateAmbientTension } = useAudio();
  const reducedMotion = useReducedMotion();
  const [progression, setProgression] = useState<ProgressionData>(() => loadProgression());
  const [paintConfig, setPaintConfig] = useState<SquadPaintConfig>(() => loadSquadPaintConfig());
  const victoryRecordedRef = useRef(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);

  const [turnBanner, setTurnBanner] = useState<TurnBannerInfo | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const bannerSeqRef = useRef(0);
  const prevPhaseRef = useRef<string>(store.game.phase);
  const prevTurnRef = useRef<number>(store.game.turn);

  const initialSeen = readOnboardingSeen();
  const [showOnboarding, setShowOnboarding] = useState(!initialSeen);
  const [showMissions, setShowMissions] = useState(initialSeen);
  const [showPaint, setShowPaint] = useState(false);
  const paintReturnToRef = useRef<'missions' | 'onboarding' | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [endDismissed, setEndDismissed] = useState(false);

  // Clés de cache précalculées (hors boucle rAF) et préchargement des variantes peintes
  const terminatorVariantKeys = useMemo<Readonly<Record<string, string | null>>>(() => {
    const hashes = buildTerminatorPaletteHashes(paintConfig);
    const keys: Record<string, string | null> = {};
    for (const [code, hash] of Object.entries(hashes)) {
      keys[code] = hash ? makeSpriteVariantKey('terminator', hash) : null;
    }
    return keys;
  }, [paintConfig]);

  useEffect(() => {
    preloadTerminatorVariants(
      Object.values(paintConfig.terminators).map((t) => t.palette),
    );
  }, [paintConfig]);

  const notify = useCallback((text: string, tone: ToastTone = 'info') => {
    toastSeqRef.current += 1;
    setToast({ id: toastSeqRef.current, text, tone });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  const flashBanner = useCallback(
    (title: string, subtitle: string, tone: 'marines' | 'stealers') => {
      bannerSeqRef.current += 1;
      setTurnBanner({ id: bannerSeqRef.current, title, subtitle, tone });
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      bannerTimerRef.current = window.setTimeout(() => {
        setTurnBanner(null);
        bannerTimerRef.current = null;
      }, 2100);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  // Déclencher les sons et toasts après chaque transition d'état
  useEffect(() => {
    if (store.eventSeq === 0) return;
    if (store.lastSounds.length > 0) {
      playSounds(store.lastSounds);
    }
    if (store.lastToast) {
      const lower = store.lastToast.toLowerCase();
      const tone: ToastTone =
        lower.includes('requis') ||
        lower.includes('bloqué') ||
        lower.includes('aucun') ||
        lower.includes('impossible') ||
        lower.includes('enrayée') ||
        lower.includes('plus de') ||
        lower.includes('ne peut pas') ||
        lower.includes('hors')
          ? 'warning'
          : lower.includes('récupéré')
            ? 'success'
            : 'info';
      notify(store.lastToast, tone);
    }
  }, [store.eventSeq, store.lastSounds, store.lastToast, playSounds, notify]);

  // Bannière explicite lors des transitions de phase / tour
  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    const prevTurn = prevTurnRef.current;
    const { phase, turn, cp, started } = store.game;
    prevPhaseRef.current = phase;
    prevTurnRef.current = turn;

    if (!started) return;

    if (phase === 'MARINES' && (prevPhase !== 'MARINES' || prevTurn !== turn)) {
      flashBanner(
        `TOUR ${turn} — BLOOD ANGELS`,
        `4 PA par Terminator · +${cp} PC de Commandement`,
        'marines',
      );
    } else if (phase === 'STEALERS' && prevPhase !== 'STEALERS') {
      flashBanner('PHASE GENESTEALER', 'Les Xenos progressent dans les coursives…', 'stealers');
    }
  }, [store.game, flashBanner]);

  // Synchronisation de la musique d'ambiance 8-bit avec le nombre de Genestealers actifs
  const visibleStealers =
    store.game.started && store.game.phase !== 'GAMEOVER'
      ? store.game.stealers.filter((s) => s.alive).length
      : 0;
  useEffect(() => {
    updateAmbientTension(visibleStealers, reducedMotion);
  }, [visibleStealers, reducedMotion, updateAmbientTension]);

  // Enregistrement robuste de la progression en localStorage à chaque victoire
  useEffect(() => {
    if (store.game.phase !== 'GAMEOVER') {
      victoryRecordedRef.current = false;
      return;
    }
    if (!store.game.gameOver?.victory || victoryRecordedRef.current) return;
    victoryRecordedRef.current = true;

    const mission = store.game.mission;
    const missionKey = getMissionProgressKey(mission);
    const marinesAlive = store.game.marines.filter((m) => m.alive).length;
    setProgression((prev) => {
      const next = recordMissionVictory(prev, {
        missionKey,
        missionNumber: mission.isProcedural ? mission.missionNumber : undefined,
        turns: store.game.turn,
        kills: store.game.kills,
        marinesAlive,
      });
      saveProgression(next);
      return next;
    });
  }, [store.game]);

  // Sablier du tour Marine (3 min)
  useEffect(() => {
    if (store.game.phase !== 'MARINES' || !store.game.timerEnabled) return;
    const id = window.setInterval(() => {
      rawDispatch({ kind: 'GAME', action: { type: 'TICK_TIMER' }, now: Date.now() });
    }, 1000);
    return () => window.clearInterval(id);
  }, [store.game.phase, store.game.timerEnabled]);

  // Boucle pas-à-pas de la phase IA Genestealer
  useEffect(() => {
    if (store.game.phase !== 'STEALERS' || !store.game.ai) return;
    const delay = Math.max(0, store.aiDelayMs);
    const id = window.setTimeout(() => {
      rawDispatch({ kind: 'STEP_AI', now: Date.now() });
    }, delay);
    return () => window.clearTimeout(id);
  }, [store.game.phase, store.game.ai, store.eventSeq, store.aiDelayMs]);

  const dispatch = useCallback(
    (action: GameAction) => {
      initAudio();
      rawDispatch({ kind: 'GAME', action, now: Date.now() });
    },
    [initAudio],
  );

  const completeOnboarding = useCallback((openMissionPicker = false) => {
    writeOnboardingSeen();
    setShowOnboarding(false);
    if (openMissionPicker) {
      setShowMissions(true);
    }
  }, []);

  const openPaint = useCallback((returnTo: 'missions' | 'onboarding' | null = null) => {
    paintReturnToRef.current = returnTo;
    if (returnTo === 'missions') setShowMissions(false);
    if (returnTo === 'onboarding') setShowOnboarding(false);
    setShowPaint(true);
  }, []);

  const closePaint = useCallback(() => {
    setShowPaint(false);
    const target = paintReturnToRef.current;
    paintReturnToRef.current = null;
    if (target === 'missions') setShowMissions(true);
    if (target === 'onboarding') setShowOnboarding(true);
  }, []);

  const applyPaintConfig = useCallback(
    (next: SquadPaintConfig) => {
      setPaintConfig(next);
      saveSquadPaintConfig(next);
      preloadTerminatorVariants(Object.values(next.terminators).map((t) => t.palette));
      rawDispatch({
        kind: 'GAME',
        action: {
          type: 'APPLY_TERMINATOR_NAMES',
          namesByCode: getTerminatorNamesByCode(next),
        },
        now: Date.now(),
      });
      notify('🎨 Personnalisation de l’escouade appliquée.', 'success');
    },
    [notify],
  );

  const startSelectedMission = useCallback(
    (missionIndex: number, timerEnabled: boolean, mission?: MissionDef) => {
      initAudio();
      writeOnboardingSeen();
      victoryRecordedRef.current = false;
      setEndDismissed(false);
      setShowOnboarding(false);
      setShowMissions(false);
      setShowPaint(false);
      paintReturnToRef.current = null;
      rawDispatch({
        kind: 'GAME',
        action: {
          type: 'START_MISSION',
          missionIndex,
          timerEnabled,
          mission,
          customNames: getTerminatorNamesByCode(paintConfig),
          seed: newGameSeed(),
        },
        now: Date.now(),
      });
    },
    [initAudio, paintConfig],
  );

  const replayMission = useCallback(() => {
    startSelectedMission(
      store.game.missionIndex,
      store.game.timerEnabled,
      store.game.mission.isProcedural ? store.game.mission : undefined,
    );
  }, [startSelectedMission, store.game.missionIndex, store.game.timerEnabled, store.game.mission]);

  const startNextProceduralMission = useCallback(() => {
    const nextNumber =
      store.game.mission.isProcedural && typeof store.game.mission.missionNumber === 'number'
        ? store.game.mission.missionNumber + 1
        : 1;
    const nextMission = getProceduralMission(nextNumber);
    startSelectedMission(nextNumber - 1, store.game.timerEnabled, nextMission);
  }, [startSelectedMission, store.game.mission, store.game.timerEnabled]);

  const openMissionsFromEnd = useCallback(() => {
    setEndDismissed(true);
    setShowMissions(true);
  }, []);

  const isGameOver = store.game.phase === 'GAMEOVER' && store.game.gameOver !== null;
  const showEndModal = isGameOver && !endDismissed;
  const canReopenEndModal = isGameOver && endDismissed;

  return createElement(
    GameContext.Provider,
    {
      value: {
        state: store.game,
        visuals: store.visuals,
        progression,
        paintConfig,
        terminatorVariantKeys,
        toast,
        turnBanner,
        audioEnabled,
        showOnboarding,
        showMissions,
        showPaint,
        showRules,
        showLog,
        showEndModal,
        canReopenEndModal,
        dispatch,
        notify,
        toggleAudio,
        openOnboarding: () => setShowOnboarding(true),
        completeOnboarding,
        openMissions: () => setShowMissions(true),
        closeMissions: () => setShowMissions(false),
        openPaint,
        closePaint,
        applyPaintConfig,
        openRules: () => setShowRules(true),
        closeRules: () => setShowRules(false),
        openLog: () => setShowLog(true),
        closeLog: () => setShowLog(false),
        dismissEndModal: () => setEndDismissed(true),
        reopenEndModal: () => setEndDismissed(false),
        startSelectedMission,
        replayMission,
        startNextProceduralMission,
        openMissionsFromEnd,
      },
    },
    children,
  );
}

export function useGame(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) {
    throw new Error('useGame must be used inside <GameProvider>');
  }
  return ctx;
}
