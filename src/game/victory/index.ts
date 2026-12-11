/**
 * Conditions de fin de partie : une règle par fichier, évaluées dans l'ordre de `END_RULES`.
 *
 * Ajouter un objectif : créer `monObjectif.ts` exportant une `EndRule` (voir `types.ts`),
 * puis l'ajouter à `END_RULES` ci-dessous. La première règle qui conclut gagne :
 * les défaites universelles (équipe anéantie) passent avant les règles de contrat.
 */
import type { GameState } from '../types';
import { assassination, isBossDefeated } from './assassination';
import { boxRetrieval, getEffectiveExtractionZone, isInExtractionZone } from './boxRetrieval';
import { getEffectiveHoldZone, isHoldZoneOccupied, isInHoldZone, updateDefendHoldState } from './defendZone';
import { extractAfterObjective } from './extractAfterObjective';
import { killCount } from './killCount';
import {
  areAllSectorsPurged,
  getEffectiveInfestedSectors,
  getRemainingInfestedSectors,
  purgeRoom,
  updatePurgeSectorsState,
} from './purgeRoom';
import { reachZone } from './reachZone';
import { secureSpawns } from './secureSpawns';
import { squadWiped } from './squadWiped';
import { surviveTurns } from './surviveTurns';
import { torchLost } from './torchLost';
import { turnLimit } from './turnLimit';
import type { EndEvent, EndRule } from './types';

export type { EndEvent, EndEventType, EndRule } from './types';
export {
  areAllSectorsPurged,
  getEffectiveExtractionZone,
  getEffectiveHoldZone,
  getEffectiveInfestedSectors,
  getRemainingInfestedSectors,
  isBossDefeated,
  isHoldZoneOccupied,
  isInExtractionZone,
  isInHoldZone,
};

export const END_RULES: readonly EndRule[] = [
  squadWiped,
  torchLost,
  purgeRoom,
  reachZone,
  killCount,
  boxRetrieval,
  surviveTurns,
  assassination,
  secureSpawns,
  extractAfterObjective,
  turnLimit,
];

function markObjectiveComplete(state: GameState, event: EndEvent): GameState {
  const requiresExtraction =
    state.mission.winType === 'DEFEND' || state.mission.isExtractionAtEntry === false;
  if (
    !requiresExtraction ||
    state.objectiveComplete ||
    state.mission.winType === 'BOX_RETRIEVAL'
  ) {
    return state;
  }
  const winType = state.mission.winType;
  let completed = false;
  if (winType === 'PURGE_ROOM') {
    completed = event.type === 'TORCH' && areAllSectorsPurged(state);
  } else if (winType === 'KILL_COUNT') {
    completed = state.kills >= state.mission.winTarget;
  } else if (winType === 'SURVIVE_TURNS') {
    completed = event.type === 'TURN_END' && state.turn > state.mission.winTarget;
  } else if (winType === 'DEFEND') {
    completed =
      event.type === 'TURN_END' && (state.holdTurns ?? 0) >= Math.max(1, state.mission.winTarget);
  } else if (winType === 'ASSASSINATION') {
    completed = isBossDefeated(state);
  } else if (winType === 'SECURE') {
    completed = (state.sealedEntries?.length ?? 0) >= state.mission.winTarget;
  }
  if (!completed) return state;
  const entry = {
    id: state.nextLogId,
    msg: "🎯 Objectif accompli ! Repliez l'escouade vers la zone d'extraction.",
    tone: 'objective' as const,
  };
  return {
    ...state,
    objectiveComplete: true,
    logs: [entry, ...state.logs].slice(0, 50),
    nextLogId: state.nextLogId + 1,
  };
}

/** Termine la partie (victoire ou défaite) et fige la phase de jeu. */
export function triggerGameOver(state: GameState, victory: boolean, message: string): GameState {
  return {
    ...state,
    phase: 'GAMEOVER',
    isAnimating: false,
    targetMode: null,
    ai: null,
    gameOver: { victory, message },
  };
}

/**
 * Évalue les règles concernées par `event` pour le contrat en cours et termine la partie
 * à la première qui conclut. Renvoie `state` inchangé sinon.
 */
export function evaluateEndConditions(
  state: GameState,
  event: EndEvent,
  rules: readonly EndRule[] = END_RULES,
): GameState {
  if (state.phase === 'GAMEOVER') return state;
  let progressed = state;
  if (event.type === 'TURN_END') {
    progressed = updateDefendHoldState(progressed);
  } else if (event.type === 'TORCH') {
    progressed = updatePurgeSectorsState(progressed, event);
  }
  const next = markObjectiveComplete(progressed, event);
  for (const rule of rules) {
    if (!rule.on.includes(event.type) || !rule.applies(next.mission)) continue;
    const outcome = rule.evaluate(next, event);
    if (outcome) return triggerGameOver(next, outcome.victory, outcome.message);
  }
  return next;
}
