import type { EndRule } from './types';

/** Victoire (Survie) : l'équipe a tenu le nombre de tours requis. */
export const surviveTurns: EndRule = {
  id: 'SURVIVE_TURNS',
  on: ['TURN_END'],
  applies: (mission) => mission.winType === 'SURVIVE_TURNS' && mission.isExtractionAtEntry !== false,
  evaluate: (state) =>
    state.turn > state.mission.winTarget
      ? {
          victory: true,
          message: `Votre équipe a tenu ${state.mission.winTarget} tours complets ! Extraction par treuil réussie.`,
        }
      : null,
};
