import { appendLog } from '../game/combat';
import { applyAiStep, applyGameAction, createInitialState } from '../game/engine';
import type { GameAction, GameState, SoundId, ToastTone } from '../game/types';
import { createVisualTimeline, pushFxEvents, type VisualTimeline } from '../render/effects';
import type { KillDecal } from '../render/killDecals';

/** Nombre maximal d'actions annulables conservées. */
export const UNDO_LIMIT = 30;

/**
 * État complet du store React. Tout ce qui est ici est produit par un reducer pur :
 * `now` (horloge) et `seed` (dés) arrivent dans les actions, jamais lus dans le reducer.
 */
export interface StoreState {
  game: GameState;
  /** Effets visuels horodatés et secousse en cours (purement cosmétique). */
  visuals: VisualTimeline;
  /** Instantanés annulables du tour Ferrailleur en cours (le plus récent en dernier). */
  history: GameState[];
  lastSounds: SoundId[];
  lastToast: string | null;
  lastToastTone: ToastTone;
  eventSeq: number;
  aiDelayMs: number;
  /** Compteur monotone incrémenté uniquement quand le moteur fixe/réinitialise `timeLeft`. */
  timerResetSeq: number;
}

export type StoreAction =
  | { kind: 'GAME'; action: GameAction; now: number }
  | { kind: 'STEP_AI'; now: number }
  | { kind: 'UNDO' }
  | { kind: 'RESTORE'; game: GameState; killDecals?: readonly KillDecal[] };

export function createStore(
  game: GameState = createInitialState(0),
  initialKillDecals: readonly KillDecal[] = [],
): StoreState {
  return {
    game,
    visuals: createVisualTimeline(initialKillDecals),
    history: [],
    lastSounds: [],
    lastToast: null,
    lastToastTone: 'info',
    eventSeq: 0,
    aiDelayMs: 0,
    timerResetSeq: 0,
  };
}

/**
 * Une action est irréversible si elle a lancé des dés, révélé ou modifié des Sporulés,
 * ou changé de phase : l'annuler permettrait de relancer un jet ou d'oublier une information.
 */
function isIrreversible(prev: GameState, next: GameState): boolean {
  return (
    next.rngState !== prev.rngState ||
    next.phase !== prev.phase ||
    next.spored !== prev.spored ||
    next.blips !== prev.blips ||
    next.gameOver !== prev.gameOver
  );
}

/** Changement de plateau qui mérite un point d'annulation (pas la sélection ni le ciblage). */
function isUndoableChange(prev: GameState, next: GameState): boolean {
  return (
    next.salvagers !== prev.salvagers ||
    next.doors !== prev.doors ||
    next.cp !== prev.cp ||
    next.blackBoxPos !== prev.blackBoxPos ||
    next.loot !== prev.loot
  );
}

function nextHistory(prev: StoreState, action: GameAction, next: GameState): GameState[] {
  if (
    action.type === 'START_MISSION' ||
    action.type === 'PREVIEW_MISSION' ||
    action.type === 'ABANDON_MISSION'
  ) {
    return [];
  }
  if (prev.game.phase !== 'SALVAGERS') return [];
  if (next === prev.game) return prev.history;
  if (isIrreversible(prev.game, next)) return [];
  if (isUndoableChange(prev.game, next)) {
    return [...prev.history, prev.game].slice(-UNDO_LIMIT);
  }
  return prev.history;
}

/**
 * Le sélecteur de portes doit se refermer quand le contexte du choix change
 * (déplacement, porte ouverte/fermée, autre Ferrailleur, phase…), mais PAS sur un
 * simple tick du sablier (`timeLeft`) ou un changement purement cosmétique.
 */
export function isDoorPickerInvalidated(prev: GameState, next: GameState): boolean {
  return (
    prev.salvagers !== next.salvagers ||
    prev.doors !== next.doors ||
    prev.selectedSalvagerId !== next.selectedSalvagerId ||
    prev.phase !== next.phase ||
    prev.placement !== next.placement ||
    prev.reaction !== next.reaction ||
    prev.gameOver !== next.gameOver ||
    prev.mission !== next.mission
  );
}

/**
 * Vrai lorsque deux instantanés de partie ne diffèrent que par `timeLeft` (tic du sablier).
 * Sert à ignorer les mises à jour purement liées au chrono dans l'autosave localStorage.
 */
export function isOnlyTimeLeftChanged(prev: GameState, next: GameState): boolean {
  if (prev === next) return false;
  for (const key of Object.keys(next) as Array<keyof GameState>) {
    if (key === 'timeLeft') continue;
    if (next[key] !== prev[key]) return false;
  }
  for (const key of Object.keys(prev) as Array<keyof GameState>) {
    if (key !== 'timeLeft' && !(key in next)) return false;
  }
  return next.timeLeft !== prev.timeLeft;
}

export function canUndo(store: StoreState): boolean {
  return store.game.phase === 'SALVAGERS' && !store.game.isAnimating && store.history.length > 0;
}

export function storeReducer(prev: StoreState, act: StoreAction): StoreState {
  switch (act.kind) {
    case 'STEP_AI': {
      const res = applyAiStep(prev.game);
      const timerReset = prev.game.phase !== 'SALVAGERS' && res.state.phase === 'SALVAGERS';
      return {
        ...prev,
        game: res.state,
        visuals: pushFxEvents(prev.visuals, res.fx, act.now, res.state),
        history: [],
        lastSounds: res.sounds,
        lastToast: null,
        eventSeq: prev.eventSeq + 1,
        aiDelayMs: res.delayMs,
        timerResetSeq: timerReset ? prev.timerResetSeq + 1 : prev.timerResetSeq,
      };
    }

    case 'GAME': {
      const res = applyGameAction(prev.game, act.action);
      const resetVisuals =
        act.action.type === 'START_MISSION' ||
        act.action.type === 'PREVIEW_MISSION' ||
        act.action.type === 'ABANDON_MISSION';
      const baseVisuals = resetVisuals ? createVisualTimeline() : prev.visuals;
      const timerReset =
        act.action.type === 'START_MISSION' ||
        (act.action.type === 'CONFIRM_CP' && prev.game.commandPhase && !res.state.commandPhase);
      return {
        ...prev,
        game: res.state,
        visuals: pushFxEvents(baseVisuals, res.fx, act.now, res.state),
        history: nextHistory(prev, act.action, res.state),
        lastSounds: res.sounds,
        lastToast: res.toast,
        lastToastTone: res.toastTone ?? 'warning',
        eventSeq: prev.eventSeq + 1,
        aiDelayMs: act.action.type === 'END_SALVAGER_TURN' ? 50 : 0,
        timerResetSeq: timerReset ? prev.timerResetSeq + 1 : prev.timerResetSeq,
      };
    }

    case 'UNDO': {
      if (!canUndo(prev)) {
        return {
          ...prev,
          lastSounds: [],
          lastToast: 'Rien à annuler (les jets de dés et révélations sont définitifs).',
          lastToastTone: 'info',
          eventSeq: prev.eventSeq + 1,
        };
      }
      const snapshot = prev.history[prev.history.length - 1];
      // On garde ce qui n'est pas une action de jeu : temps écoulé, préférences d'affichage
      // et numérotation du journal (clés React stables).
      const restored = appendLog(
        {
          ...snapshot,
          timeLeft: prev.game.timeLeft,
          timerEnabled: prev.game.timerEnabled,
          showEnemyRange: prev.game.showEnemyRange,
          nextLogId: prev.game.nextLogId,
        },
        '↶ Dernière action annulée.',
        'muted',
      );
      return {
        ...prev,
        game: restored,
        history: prev.history.slice(0, -1),
        lastSounds: [],
        lastToast: null,
        eventSeq: prev.eventSeq + 1,
        aiDelayMs: 0,
      };
    }

    case 'RESTORE':
      return {
        ...createStore({ ...act.game, fx: [] }, act.killDecals),
        eventSeq: prev.eventSeq + 1,
        timerResetSeq: prev.timerResetSeq + 1,
      };
  }
}
