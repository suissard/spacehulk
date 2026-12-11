import type { GameState, Point } from '../types';
import type { EndRule } from './types';

/** Case historique de déploiement / extraction confondues. */
const EXTRACTION_TILE = 4;

/**
 * Retourne la liste effective des cases d'extraction du contrat :
 * - si `isExtractionAtEntry === false`, uniquement `mission.extractionZone` (jamais les tuiles `4`) ;
 * - sinon `mission.extractionZone` si renseignée, ou les tuiles `4` en repli (anciennes sauvegardes).
 */
export function getEffectiveExtractionZone(
  state: Pick<GameState, 'grid' | 'rows' | 'cols' | 'mission'>,
): Point[] {
  const zone = state.mission.extractionZone;
  if (state.mission.isExtractionAtEntry === false) {
    return zone ? [...zone] : [];
  }
  if (zone && zone.length > 0) {
    return [...zone];
  }
  const out: Point[] = [];
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      if (state.grid[y]?.[x] === EXTRACTION_TILE) out.push({ x, y });
    }
  }
  return out;
}

/** Vrai si `(x, y)` appartient à la zone d'extraction effective de la mission. */
export function isInExtractionZone(
  state: Pick<GameState, 'grid' | 'rows' | 'cols' | 'mission'>,
  x: number,
  y: number,
): boolean {
  if (state.mission.isExtractionAtEntry === false) {
    return Boolean(state.mission.extractionZone?.some((p) => p.x === x && p.y === y));
  }
  if (state.mission.extractionZone && state.mission.extractionZone.length > 0) {
    return state.mission.extractionZone.some((p) => p.x === x && p.y === y);
  }
  return state.grid[y]?.[x] === EXTRACTION_TILE;
}

/** Victoire (Boîte Noire) : un Ferrailleur porteur de la Boîte Noire atteint la zone d'extraction. */
export const boxRetrieval: EndRule = {
  id: 'BOX_RETRIEVAL',
  on: ['KILL', 'MOVE', 'TORCH'],
  applies: (mission) => mission.winType === 'BOX_RETRIEVAL',
  evaluate: (state) => {
    const carrier = state.salvagers.find(
      (u) => u.alive && u.hasBlackBox && isInExtractionZone(state, u.x, u.y),
    );
    return carrier
      ? {
          victory: true,
          outcome: 'VICTORY',
          message:
            state.mission.isExtractionAtEntry === false
              ? `${carrier.name} a extrait la Boîte Noire B-09 vers la zone d'extraction !`
              : `${carrier.name} a ramené la Boîte Noire B-09 en sécurité dans le sas d'extraction !`,
        }
      : null;
  },
};
