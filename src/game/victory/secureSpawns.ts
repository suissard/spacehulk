import { requiresPostObjectiveExtraction } from './extractAfterObjective';
import type { EndRule } from './types';

/**
 * Victoire immédiate (Sécurisation, hors cycle d'extraction pour tutoriels éventuels) :
 * le nombre cible `M_seal` de brèches fongiques est scellé.
 */
export const secureSpawns: EndRule = {
  id: 'SECURE',
  on: ['SEAL_SPAWN'],
  applies: (mission) =>
    mission.winType === 'SECURE' && !requiresPostObjectiveExtraction(mission),
  evaluate: (state) => {
    const sealedCount = state.sealedEntries?.length ?? 0;
    if (sealedCount < state.mission.winTarget) return null;
    return {
      victory: true,
      outcome: 'VICTORY',
      message: `Secteur sécurisé ! ${sealedCount}/${state.mission.winTarget} brèches scellées.`,
    };
  },
};
