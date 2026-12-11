import { requiresPostObjectiveExtraction } from './extractAfterObjective';
import type { EndRule } from './types';

/** Victoire immédiate (Survie, tutoriels uniquement) : l'équipe a tenu le nombre de tours requis. */
export const surviveTurns: EndRule = {
  id: 'SURVIVE_TURNS',
  on: ['TURN_END'],
  applies: (mission) =>
    mission.winType === 'SURVIVE_TURNS' && !requiresPostObjectiveExtraction(mission),
  evaluate: (state) =>
    state.turn > state.mission.winTarget
      ? {
          victory: true,
          outcome: 'VICTORY',
          message: `Votre équipe a tenu ${state.mission.winTarget} tours complets ! Extraction par treuil réussie.`,
        }
      : null,
};
