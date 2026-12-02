import type { EndRule } from './types';

/** Case de déploiement / extraction. */
const EXTRACTION_TILE = 4;

/** Victoire (Boîte Noire) : un Ferrailleur porteur de la Boîte Noire atteint le sas d'extraction. */
export const boxRetrieval: EndRule = {
  id: 'BOX_RETRIEVAL',
  on: ['KILL', 'MOVE', 'TORCH'],
  applies: (mission) => mission.winType === 'BOX_RETRIEVAL',
  evaluate: (state) => {
    const carrier = state.salvagers.find(
      (u) => u.alive && u.hasBlackBox && state.grid[u.y][u.x] === EXTRACTION_TILE,
    );
    return carrier
      ? {
          victory: true,
          message: `${carrier.name} a ramené la Boîte Noire B-09 en sécurité dans le sas d'extraction !`,
        }
      : null;
  },
};
