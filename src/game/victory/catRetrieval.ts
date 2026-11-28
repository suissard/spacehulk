import type { EndRule } from './types';

/** Case de déploiement / extraction. */
const EXTRACTION_TILE = 4;

/** Victoire (C.A.T.) : un Terminator porteur du C.A.T. atteint la zone d'extraction. */
export const catRetrieval: EndRule = {
  id: 'CAT_RETRIEVAL',
  on: ['KILL', 'MOVE', 'FLAME'],
  applies: (mission) => mission.winType === 'CAT_RETRIEVAL',
  evaluate: (state) => {
    const carrier = state.marines.find(
      (u) => u.alive && u.hasCat && state.grid[u.y][u.x] === EXTRACTION_TILE,
    );
    return carrier
      ? {
          victory: true,
          message: `${carrier.name} a ramené le C.A.T. en sécurité dans la zone d'extraction !`,
        }
      : null;
  },
};
