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
  toast: string | null;
  audioEnabled: boolean;
  showMissions: boolean;
  showRules: boolean;
  showLog: boolean;
  showEndModal: boolean;
  dispatch: (action: GameAction) => void;
  toggleAudio: () => void;
  openMissions: () => void;
  closeMissions: () => void;
  openRules: () => void;
  closeRules: () => void;
  openLog: () => void;
  closeLog: () => void;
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

  const { audioEnabled, initAudio, playSounds, toggleAudio } = useAudio();
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [showMissions, setShowMissions] = useState(true);
  const [showRules, setShowRules] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [endDismissed, setEndDismissed] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2300);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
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
      showToast(store.lastToast);
    }
  }, [store.eventSeq, store.lastSounds, store.lastToast, playSounds, showToast]);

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

  const startSelectedMission = useCallback(
    (missionIndex: number, timerEnabled: boolean) => {
      initAudio();
      setEndDismissed(false);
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

  const showEndModal = store.game.phase === 'GAMEOVER' && store.game.gameOver !== null && !endDismissed;

  return createElement(
    GameContext.Provider,
    {
      value: {
        state: store.game,
        toast,
        audioEnabled,
        showMissions,
        showRules,
        showLog,
        showEndModal,
        dispatch,
        toggleAudio,
        openMissions: () => setShowMissions(true),
        closeMissions: () => setShowMissions(false),
        openRules: () => setShowRules(true),
        closeRules: () => setShowRules(false),
        openLog: () => setShowLog(true),
        closeLog: () => setShowLog(false),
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
