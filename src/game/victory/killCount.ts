import type { EndRule } from './types';

/** Victoire (Extermination) : nombre de Xenos éliminés atteint. */
export const killCount: EndRule = {
  id: 'KILL_COUNT',
  on: ['KILL', 'MOVE', 'FLAME'],
  applies: (mission) => mission.winType === 'KILL_COUNT',
  evaluate: (state) =>
    state.kills >= state.mission.winTarget
      ? {
          victory: true,
          message: `Objectif d'extermination atteint ! ${state.kills} Genestealers éliminés.`,
        }
      : null,
};
