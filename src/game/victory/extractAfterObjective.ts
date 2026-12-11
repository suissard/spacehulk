import type { MissionDef } from '../types';
import { getEffectiveExtractionZone, isInExtractionZone } from './boxRetrieval';
import type { EndRule } from './types';

/**
 * Vrai pour les contrats soumis au cycle générique « objectif accompli -> extraction » :
 * toutes les missions hors tutoriels (`isTutorial`), hors `BOX_RETRIEVAL` (portage de balise
 * géré par `boxRetrieval`) et hors `REACH_EXIT` (objectif de zone tutoriel).
 */
export function requiresPostObjectiveExtraction(mission: MissionDef): boolean {
  return (
    !mission.isTutorial &&
    mission.winType !== 'BOX_RETRIEVAL' &&
    mission.winType !== 'REACH_EXIT'
  );
}

/**
 * Victoire par extraction après complétion de l'objectif principal :
 * une fois `state.objectiveComplete` validé, un Ferrailleur vivant atteignant
 * la zone d'extraction remporte la mission (repli sur victoire immédiate si une
 * ancienne sauvegarde ne dispose d'aucune case d'extraction ni tuile `4`).
 */
export const extractAfterObjective: EndRule = {
  id: 'EXTRACT_AFTER_OBJECTIVE',
  on: ['MOVE', 'KILL', 'TORCH', 'TURN_END', 'SEAL_SPAWN'],
  applies: (mission) => requiresPostObjectiveExtraction(mission),
  evaluate: (state) => {
    if (!state.objectiveComplete) return null;
    const zone = getEffectiveExtractionZone(state);
    if (zone.length === 0) {
      return {
        victory: true,
        message: "Objectif accompli — extraction d'urgence validée !",
      };
    }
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
