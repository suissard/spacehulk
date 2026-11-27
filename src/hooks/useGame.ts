import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { stepAiTurn } from '../game/ai';
import { createInitialState, dispatchGameAction } from '../game/engine';
import type { GameAction, GameState, SoundId } from '../game/types';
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
  lastSounds: SoundId[];
  lastToast: string | null;
  eventSeq: number;
  aiDelayMs: number;
}

type InternalAction =
  | { kind: 'GAME'; action: GameAction }
  | { kind: 'STEP_AI' };

function reducer(prev: ReducerState, act: InternalAction): ReducerState {
  if (act.kind === 'STEP_AI') {
    const res = stepAiTurn(prev.game);
    return {
      game: res.state,
      lastSounds: res.sounds,
      lastToast: null,
      eventSeq: prev.eventSeq + 1,
      aiDelayMs: res.delayMs,
    };
  }

  const res = dispatchGameAction(prev.game, act.action);
  return {
    game: res.state,
    lastSounds: res.sounds,
    lastToast: res.toast,
    eventSeq: prev.eventSeq + 1,
    aiDelayMs: act.action.type === 'END_MARINE_TURN' ? 50 : 0,
  };
}

interface GameContextValue {
  state: GameState;
  toast: ToastMessage | null;
  turnBanner: TurnBannerInfo | null;
  audioEnabled: boolean;
  showOnboarding: boolean;
  showMissions: boolean;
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
  openRules: () => void;
  closeRules: () => void;
  openLog: () => void;
  closeLog: () => void;
  dismissEndModal: () => void;
  reopenEndModal: () => void;
  startSelectedMission: (missionIndex: number, timerEnabled: boolean) => void;
  replayMission: () => void;
  openMissionsFromEnd: () => void;
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const [store, rawDispatch] = useReducer(reducer, undefined, () => ({
    game: createInitialState(0),
    lastSounds: [],
    lastToast: null,
    eventSeq: 0,
    aiDelayMs: 0,
  }));

  const { audioEnabled, initAudio, playSounds, toggleAudio, updateAmbientTension } = useAudio();
  const reducedMotion = useReducedMotion();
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
  const [showRules, setShowRules] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [endDismissed, setEndDismissed] = useState(false);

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

  // Sablier du tour Marine (3 min)
  useEffect(() => {
    if (store.game.phase !== 'MARINES' || !store.game.timerEnabled) return;
    const id = window.setInterval(() => {
      rawDispatch({ kind: 'GAME', action: { type: 'TICK_TIMER' } });
    }, 1000);
    return () => window.clearInterval(id);
  }, [store.game.phase, store.game.timerEnabled]);

  // Boucle pas-à-pas de la phase IA Genestealer
  useEffect(() => {
    if (store.game.phase !== 'STEALERS' || !store.game.ai) return;
    const delay = Math.max(0, store.aiDelayMs);
    const id = window.setTimeout(() => {
      rawDispatch({ kind: 'STEP_AI' });
    }, delay);
    return () => window.clearTimeout(id);
  }, [store.game.phase, store.game.ai, store.eventSeq, store.aiDelayMs]);

  const dispatch = useCallback(
    (action: GameAction) => {
      initAudio();
      rawDispatch({ kind: 'GAME', action });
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

  const startSelectedMission = useCallback(
    (missionIndex: number, timerEnabled: boolean) => {
      initAudio();
      writeOnboardingSeen();
      setEndDismissed(false);
      setShowOnboarding(false);
      setShowMissions(false);
      rawDispatch({
        kind: 'GAME',
        action: { type: 'START_MISSION', missionIndex, timerEnabled },
      });
    },
    [initAudio],
  );

  const replayMission = useCallback(() => {
    startSelectedMission(store.game.missionIndex, store.game.timerEnabled);
  }, [startSelectedMission, store.game.missionIndex, store.game.timerEnabled]);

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
        toast,
        turnBanner,
        audioEnabled,
        showOnboarding,
        showMissions,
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
        openRules: () => setShowRules(true),
        closeRules: () => setShowRules(false),
        openLog: () => setShowLog(true),
        closeLog: () => setShowLog(false),
        dismissEndModal: () => setEndDismissed(true),
        reopenEndModal: () => setEndDismissed(false),
        startSelectedMission,
        replayMission,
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
