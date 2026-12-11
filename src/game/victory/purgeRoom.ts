import type { EndRule } from './types';

/** Case de la Baie des Réacteurs à purger. */
const REACTOR_BAY_TILE = 3;

/** Victoire (Purge) : un jet de Chalumeau atteint la Baie des Réacteurs. */
export const purgeRoom: EndRule = {
  id: 'PURGE_ROOM',
  on: ['TORCH'],
  applies: (mission) => mission.winType === 'PURGE_ROOM' && mission.isExtractionAtEntry !== false,
  evaluate: (state, event) =>
    event.type === 'TORCH' && event.tiles.some((t) => state.grid[t.y][t.x] === REACTOR_BAY_TILE)
      ? {
          victory: true,
          message: `La Baie des Réacteurs a été entièrement incinérée par le Chalumeau de ${event.salvager.name} !`,
        }
      : null,
};
