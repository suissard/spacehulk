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
        outcome: 'VICTORY',
        message: "Objectif accompli — extraction d'urgence validée !",
      };
    }
    const extracted = state.salvagers.find(
      (u) => u.alive && isInExtractionZone(state, u.x, u.y),
    );
    return extracted
      ? {
          victory: true,
          outcome: 'VICTORY',
          message: `Objectif accompli et ${extracted.name} a rejoint la zone d'extraction !`,
        }
      : null;
  },
};

/**
 * Échec avec extraction de secours : lorsque l'objectif est devenu impossible
 * (`state.objectiveImpossible`), rejoindre la zone d'extraction termine la mission
 * en échec explicite (`FAILED_EXTRACTED`) tout en sauvant les survivants.
 */
export const extractOnImpossible: EndRule = {
  id: 'FAILED_EXTRACTED',
  on: ['MOVE', 'KILL', 'TORCH', 'TURN_END', 'SEAL_SPAWN'],
  applies: (mission) => !mission.isTutorial && mission.winType !== 'REACH_EXIT',
  evaluate: (state) => {
    if (!state.objectiveImpossible || state.objectiveComplete) return null;
    const aliveCount = state.salvagers.filter((u) => u.alive).length;
    if (aliveCount === 0) return null;
    const zone = getEffectiveExtractionZone(state);
    if (zone.length === 0) {
      return {
        victory: false,
        outcome: 'FAILED_EXTRACTED',
        ...(state.objectiveImpossibleReason ? { reason: state.objectiveImpossibleReason } : {}),
        message: `Contrat échoué (objectif impossible) — extraction d'urgence (${aliveCount} survivant${aliveCount > 1 ? 's' : ''}).`,
      };
    }
    const extracted = state.salvagers.find(
      (u) => u.alive && isInExtractionZone(state, u.x, u.y),
    );
    return extracted
      ? {
          victory: false,
          outcome: 'FAILED_EXTRACTED',
          ...(state.objectiveImpossibleReason ? { reason: state.objectiveImpossibleReason } : {}),
          message: `Contrat échoué (objectif impossible) — ${extracted.name} a rejoint la zone d'extraction (${aliveCount} survivant${aliveCount > 1 ? 's' : ''}).`,
        }
      : null;
  },
};
