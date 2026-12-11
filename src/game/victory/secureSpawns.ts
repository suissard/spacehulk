import type { EndRule } from './types';

/**
 * Victoire (Sécurisation) : le nombre cible `M_seal` de brèches fongiques est scellé
 * (hors mode à extraction distante, géré par `extractAfterObjective`).
 */
export const secureSpawns: EndRule = {
  id: 'SECURE',
  on: ['SEAL_SPAWN'],
  applies: (mission) => mission.winType === 'SECURE' && mission.isExtractionAtEntry !== false,
  evaluate: (state) => {
    const sealedCount = state.sealedEntries?.length ?? 0;
    if (sealedCount < state.mission.winTarget) return null;
    return {
      victory: true,
      message: `Secteur sécurisé ! ${sealedCount}/${state.mission.winTarget} brèches scellées.`,
    };
  },
};
