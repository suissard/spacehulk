import type { EndRule } from './types';

/** Case de la zone d'objectif à rejoindre. */
const OBJECTIVE_ROOM_TILE = 3;

/** Victoire (Objectif de zone) : suffisamment de Ferrailleurs atteignent la zone cible. */
export const reachZone: EndRule = {
  id: 'REACH_EXIT',
  on: ['MOVE'],
  applies: (mission) => mission.winType === 'REACH_EXIT',
  evaluate: (state) => {
    const required = Math.max(1, state.mission.winTarget);
    const reached = state.salvagers.filter(
      (m) => m.alive && state.grid[m.y]?.[m.x] === OBJECTIVE_ROOM_TILE,
    );
    if (reached.length >= required) {
      const names = reached.map((m) => m.name).join(', ');
      return {
        victory: true,
        outcome: 'VICTORY',
        message: `Objectif sécurisé ! ${names} ${reached.length > 1 ? 'ont rejoint' : 'a rejoint'} la Baie d'Objectif.`,
      };
    }
    return null;
  },
};
