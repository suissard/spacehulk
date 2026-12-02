/**
 * Conditions de fin de partie : une règle par fichier, évaluées dans l'ordre de `END_RULES`.
 *
 * Ajouter un objectif : créer `monObjectif.ts` exportant une `EndRule` (voir `types.ts`),
 * puis l'ajouter à `END_RULES` ci-dessous. La première règle qui conclut gagne :
 * les défaites universelles (équipe anéantie) passent avant les règles de contrat.
 */
import type { GameState } from '../types';
import { boxRetrieval } from './boxRetrieval';
import { killCount } from './killCount';
import { purgeRoom } from './purgeRoom';
import { reachZone } from './reachZone';
import { squadWiped } from './squadWiped';
import { surviveTurns } from './surviveTurns';
import { torchLost } from './torchLost';
import { turnLimit } from './turnLimit';
import type { EndEvent, EndRule } from './types';

export type { EndEvent, EndEventType, EndRule } from './types';

export const END_RULES: readonly EndRule[] = [
  squadWiped,
  torchLost,
  purgeRoom,
  reachZone,
  killCount,
  boxRetrieval,
  surviveTurns,
  turnLimit,
];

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
  for (const rule of rules) {
    if (!rule.on.includes(event.type) || !rule.applies(state.mission)) continue;
    const outcome = rule.evaluate(state, event);
    if (outcome) return triggerGameOver(state, outcome.victory, outcome.message);
  }
  return state;
}
