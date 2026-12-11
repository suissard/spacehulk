import { getEnemyProfile } from '../enemyProfile';
import type { GameState } from '../types';
import type { EndRule } from './types';

/** Vrai si le Boss désigné du contrat (`state.bossId`) existe et a été éliminé. */
export function isBossDefeated(state: Pick<GameState, 'bossId' | 'spored'>): boolean {
  if (!state.bossId) return false;
  return !state.spored.some((s) => s.id === state.bossId && s.alive);
}

/**
 * Victoire (Assassinat) : le Boss désigné de la `BOSS_ROOM` est abattu
 * (hors mode à extraction distante, géré par `extractAfterObjective`).
 */
export const assassination: EndRule = {
  id: 'ASSASSINATION',
  on: ['KILL', 'MOVE', 'TORCH'],
  applies: (mission) => mission.winType === 'ASSASSINATION' && mission.isExtractionAtEntry !== false,
  evaluate: (state) => {
    if (!isBossDefeated(state)) return null;
    const boss = state.spored.find((s) => s.id === state.bossId);
    const label = boss ? getEnemyProfile(boss).name : 'La cible Alpha';
    return {
      victory: true,
      message: `Cible éliminée ! ${label} a été abattu(e).`,
    };
  },
};
