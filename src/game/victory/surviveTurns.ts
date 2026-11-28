import type { EndRule } from './types';

/** Victoire (Survie) : l'escouade a tenu le nombre de tours requis. */
export const surviveTurns: EndRule = {
  id: 'SURVIVE_TURNS',
  on: ['TURN_END'],
  applies: (mission) => mission.winType === 'SURVIVE_TURNS',
  evaluate: (state) =>
    state.turn > state.mission.winTarget
      ? {
          victory: true,
          message: `Votre escouade a tenu ${state.mission.winTarget} tours complets ! Téléportation d'extraction réussie.`,
        }
      : null,
};
