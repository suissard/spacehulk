import type { EndRule } from './types';

/** Victoire (Nettoyage) : nombre de Sporulés abattus atteint. */
export const killCount: EndRule = {
  id: 'KILL_COUNT',
  on: ['KILL', 'MOVE', 'TORCH'],
  applies: (mission) => mission.winType === 'KILL_COUNT' && mission.isExtractionAtEntry !== false,
  evaluate: (state) =>
    state.kills >= state.mission.winTarget
      ? {
          victory: true,
          message: `Objectif de nettoyage atteint ! ${state.kills} Sporulés abattus.`,
        }
      : null,
};
