import { requiresPostObjectiveExtraction } from './extractAfterObjective';
import type { EndRule } from './types';

/** Victoire immédiate (Nettoyage, tutoriels uniquement) : nombre de Sporulés abattus atteint. */
export const killCount: EndRule = {
  id: 'KILL_COUNT',
  on: ['KILL', 'MOVE', 'TORCH'],
  applies: (mission) =>
    mission.winType === 'KILL_COUNT' && !requiresPostObjectiveExtraction(mission),
  evaluate: (state) =>
    state.kills >= state.mission.winTarget
      ? {
          victory: true,
          outcome: 'VICTORY',
          message: `Objectif de nettoyage atteint ! ${state.kills} Sporulés abattus.`,
        }
      : null,
};
