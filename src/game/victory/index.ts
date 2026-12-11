/**
 * Conditions de fin de partie : une règle par fichier, évaluées dans l'ordre de `END_RULES`.
 *
 * Ajouter un objectif : créer `monObjectif.ts` exportant une `EndRule` (voir `types.ts`),
 * puis l'ajouter à `END_RULES` ci-dessous. La première règle qui conclut gagne :
 * les défaites universelles (équipe anéantie) passent avant les règles de contrat.
 */
import type { GameOverOutcome, GameState, ObjectiveImpossibleReason } from '../types';
import { assassination, isBossDefeated } from './assassination';
import { boxRetrieval, getEffectiveExtractionZone, isInExtractionZone } from './boxRetrieval';
import { getEffectiveHoldZone, isHoldZoneOccupied, isInHoldZone, updateDefendHoldState } from './defendZone';
import {
  extractAfterObjective,
  extractOnImpossible,
  requiresPostObjectiveExtraction,
} from './extractAfterObjective';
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
import { hasLivingTorchOperator, torchLost } from './torchLost';
import { turnLimit } from './turnLimit';
import type { EndEvent, EndRule } from './types';

export type { EndEvent, EndEventType, EndRule } from './types';
export {
  areAllSectorsPurged,
  getEffectiveExtractionZone,
  getEffectiveHoldZone,
  getEffectiveInfestedSectors,
  getRemainingInfestedSectors,
  hasLivingTorchOperator,
  isBossDefeated,
  isHoldZoneOccupied,
  isInExtractionZone,
  isInHoldZone,
  requiresPostObjectiveExtraction,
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
  extractOnImpossible,
  turnLimit,
];

function markObjectiveComplete(state: GameState, event: EndEvent): GameState {
  if (
    !requiresPostObjectiveExtraction(state.mission) ||
    state.objectiveComplete ||
    state.objectiveImpossible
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

function markObjectiveImpossible(state: GameState, event: EndEvent): GameState {
  if (
    state.objectiveComplete ||
    state.objectiveImpossible ||
    state.mission.isTutorial ||
    !state.salvagers.some((m) => m.alive)
  ) {
    return state;
  }
  if (
    event.type === 'SALVAGER_DEATH' &&
    state.mission.winType === 'PURGE_ROOM' &&
    !hasLivingTorchOperator(state)
  ) {
    const entry = {
      id: state.nextLogId,
      msg: `⚠️ ${event.salvager.name} est hors combat ! Sans Chalumeau Purgeur, l'objectif est impossible — repliez l'escouade vers la zone d'extraction.`,
      tone: 'alert' as const,
    };
    return {
      ...state,
      objectiveImpossible: true,
      objectiveImpossibleReason: 'TORCH_LOST',
      logs: [entry, ...state.logs].slice(0, 50),
      nextLogId: state.nextLogId + 1,
    };
  }
  return state;
}

/** Termine la partie (victoire ou défaite) et fige la phase de jeu. */
export function triggerGameOver(
  state: GameState,
  victory: boolean,
  message: string,
  meta?: { outcome?: GameOverOutcome; reason?: ObjectiveImpossibleReason },
): GameState {
  return {
    ...state,
    phase: 'GAMEOVER',
    isAnimating: false,
    targetMode: null,
    ai: null,
    gameOver: {
      victory,
      message,
      ...(meta?.outcome !== undefined ? { outcome: meta.outcome } : {}),
      ...(meta?.reason !== undefined ? { reason: meta.reason } : {}),
    },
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
  const next = markObjectiveImpossible(markObjectiveComplete(progressed, event), event);
  for (const rule of rules) {
    if (!rule.on.includes(event.type) || !rule.applies(next.mission)) continue;
    const outcome = rule.evaluate(next, event);
    if (outcome) {
      return triggerGameOver(next, outcome.victory, outcome.message, {
        outcome: outcome.outcome,
        reason: outcome.reason,
      });
    }
  }
  return next;
}
