import type { EndRule } from './types';

/** Case de la Salle de Contrôle à purger. */
const CONTROL_ROOM_TILE = 3;

/** Victoire (Purge) : une flamme atteint la Salle de Contrôle. */
export const purgeRoom: EndRule = {
  id: 'PURGE_ROOM',
  on: ['FLAME'],
  applies: (mission) => mission.winType === 'PURGE_ROOM',
  evaluate: (state, event) =>
    event.type === 'FLAME' && event.tiles.some((t) => state.grid[t.y][t.x] === CONTROL_ROOM_TILE)
      ? {
          victory: true,
          message: `La Salle de Contrôle a été entièrement purifiée par le prométhium sacré de ${event.marine.name} !`,
        }
      : null,
};
