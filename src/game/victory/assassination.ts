import { getEnemyProfile } from '../enemyProfile';
import type { GameState } from '../types';
import { requiresPostObjectiveExtraction } from './extractAfterObjective';
import type { EndRule } from './types';

/** Vrai si le Boss désigné du contrat (`state.bossId`) existe et a été éliminé. */
export function isBossDefeated(state: Pick<GameState, 'bossId' | 'spored'>): boolean {
  if (!state.bossId) return false;
  return !state.spored.some((s) => s.id === state.bossId && s.alive);
}

/**
 * Victoire immédiate (Assassinat, hors cycle d'extraction pour tutoriels éventuels) :
 * le Boss désigné de la `BOSS_ROOM` est abattu.
 */
export const assassination: EndRule = {
  id: 'ASSASSINATION',
  on: ['KILL', 'MOVE', 'TORCH'],
  applies: (mission) =>
    mission.winType === 'ASSASSINATION' && !requiresPostObjectiveExtraction(mission),
  evaluate: (state) => {
    if (!isBossDefeated(state)) return null;
    const boss = state.spored.find((s) => s.id === state.bossId);
    const label = boss ? getEnemyProfile(boss).name : 'La cible Alpha';
    return {
      victory: true,
      outcome: 'VICTORY',
      message: `Cible éliminée ! ${label} a été abattu(e).`,
    };
  },
};
