import { isInExtractionZone } from './boxRetrieval';
import type { EndRule } from './types';

/**
 * Victoire par extraction distante (`isExtractionAtEntry === false`) pour les contrats
 * hors `BOX_RETRIEVAL` : une fois `state.objectiveComplete` validé, un Ferrailleur vivant
 * atteignant la zone d'extraction remporte la mission.
 */
export const extractAfterObjective: EndRule = {
  id: 'EXTRACT_AFTER_OBJECTIVE',
  on: ['MOVE', 'KILL', 'TORCH', 'TURN_END', 'SEAL_SPAWN'],
  applies: (mission) =>
    (mission.isExtractionAtEntry === false && mission.winType !== 'BOX_RETRIEVAL') ||
    mission.winType === 'DEFEND',
  evaluate: (state) => {
    if (!state.objectiveComplete) return null;
    const extracted = state.salvagers.find(
      (u) => u.alive && isInExtractionZone(state, u.x, u.y),
    );
    return extracted
      ? {
          victory: true,
          message: `Objectif accompli et ${extracted.name} a rejoint la zone d'extraction !`,
        }
      : null;
  },
};
