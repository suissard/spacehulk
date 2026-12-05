import { inBounds, isDoorClosedBetween } from '../board';
import type { GameState, Point } from '../types';

export type CoverLevel = 'NONE' | 'PARTIAL' | 'FULL';

export const COVER_PENALTIES: Readonly<Record<CoverLevel, number>> = {
  NONE: 0,
  PARTIAL: 5,
  FULL: 12,
};

export interface CoverInfo {
  readonly level: CoverLevel;
  readonly penalty: number;
  readonly reason: string | null;
}

export type CoverBoardState = Pick<GameState, 'cols' | 'rows' | 'grid' | 'doors'> &
  Partial<Pick<GameState, 'barrierTiles'>>;

export interface CoverOptions {
  readonly isArea?: boolean;
}

const NO_COVER: CoverInfo = {
  level: 'NONE',
  penalty: COVER_PENALTIES.NONE,
  reason: null,
};

function isObstacleCell(board: CoverBoardState, x: number, y: number): boolean {
  return (
    !inBounds(board, x, y) ||
    board.grid[y][x] === 0 ||
    Boolean(board.barrierTiles?.[`${x},${y}`])
  );
}

/**
 * Calcule le couvert géométrique d'une cible `to` visée depuis `from` sur le plateau.
 * Source unique de vérité partagée par l'aperçu UI (`getHitPreview`) et la résolution.
 *
 * - Les tirs de zone (`isArea: true`) et les tirs au contact (`distance <= 1`) ignorent le couvert.
 * - Un couloir rectiligne d'1 case de large (parois symétriques) reste dégagé (`NONE`).
 * - Un angle, un pilier asymétrique ou une porte fermée latérale donnent `PARTIAL` (-10).
 * - Deux obstacles distincts, une chicane ou une obstruction directe donnent `FULL` (-20).
 */
export function computeCover(
  board: CoverBoardState,
  from: Point,
  to: Point,
  options?: CoverOptions,
): CoverInfo {
  if (options?.isArea) return NO_COVER;

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (Math.max(adx, ady) <= 1) return NO_COVER;

  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const cornerObstacles = new Map<string, boolean>();
  const rayTiles: Point[] = [];

  const checkCornerSide = (
    cx: number,
    cy: number,
    sideX: number,
    sideY: number,
    nx: number,
    ny: number,
  ): { blocked: boolean; hasDoor: boolean } => {
    const doorBlocked =
      isDoorClosedBetween(board, cx, cy, sideX, sideY) ||
      isDoorClosedBetween(board, sideX, sideY, nx, ny);
    const cellBlocked = isObstacleCell(board, sideX, sideY);
    return { blocked: cellBlocked || doorBlocked, hasDoor: doorBlocked };
  };

  // Traversée DDA rationnelle exacte identique à `hasLineOfSight`
  let cx = from.x;
  let cy = from.y;
  let k = 1;
  let m = 1;

  while (cx !== to.x || cy !== to.y) {
    const canStepX = k <= adx;
    const canStepY = m <= ady;
    const lhs = canStepX ? (2 * k - 1) * ady : Number.POSITIVE_INFINITY;
    const rhs = canStepY ? (2 * m - 1) * adx : Number.POSITIVE_INFINITY;

    if (lhs < rhs) {
      const nx = cx + sx;
      if (isDoorClosedBetween(board, cx, cy, nx, cy)) {
        return { level: 'FULL', penalty: COVER_PENALTIES.FULL, reason: 'Porte fermée' };
      }
      cx = nx;
      k++;
      const isTarget = cx === to.x && cy === to.y;
      if (!isTarget && isObstacleCell(board, cx, cy)) {
        return { level: 'FULL', penalty: COVER_PENALTIES.FULL, reason: 'Cloison' };
      }
      rayTiles.push({ x: cx, y: cy });
    } else if (rhs < lhs) {
      const ny = cy + sy;
      if (isDoorClosedBetween(board, cx, cy, cx, ny)) {
        return { level: 'FULL', penalty: COVER_PENALTIES.FULL, reason: 'Porte fermée' };
      }
      cy = ny;
      m++;
      const isTarget = cx === to.x && cy === to.y;
      if (!isTarget && isObstacleCell(board, cx, cy)) {
        return { level: 'FULL', penalty: COVER_PENALTIES.FULL, reason: 'Cloison' };
      }
      rayTiles.push({ x: cx, y: cy });
    } else {
      const nx = cx + sx;
      const ny = cy + sy;
      const s1 = checkCornerSide(cx, cy, cx + sx, cy, nx, ny);
      const s2 = checkCornerSide(cx, cy, cx, cy + sy, nx, ny);
      if (s1.blocked && s2.blocked) {
        return {
          level: 'FULL',
          penalty: COVER_PENALTIES.FULL,
          reason: s1.hasDoor || s2.hasDoor ? 'Porte fermée' : 'Cloison',
        };
      }
      if (s1.blocked) {
        cornerObstacles.set(`${cx + sx},${cy}`, s1.hasDoor);
      }
      if (s2.blocked) {
        cornerObstacles.set(`${cx},${cy + sy}`, s2.hasDoor);
      }
      cx = nx;
      cy = ny;
      k++;
      m++;
      const isTarget = cx === to.x && cy === to.y;
      if (!isTarget && isObstacleCell(board, cx, cy)) {
        return { level: 'FULL', penalty: COVER_PENALTIES.FULL, reason: 'Cloison' };
      }
      rayTiles.push({ x: cx, y: cy });
    }
  }

  // Tir oblique : angles rasés le long du rayon + faces de la cible orientées vers le tireur
  if (adx > 0 && ady > 0) {
    const facingSides: readonly Point[] = [
      { x: to.x - sx, y: to.y },
      { x: to.x, y: to.y - sy },
    ];
    for (const side of facingSides) {
      const doorBlocked = isDoorClosedBetween(board, to.x, to.y, side.x, side.y);
      const cellBlocked = isObstacleCell(board, side.x, side.y);
      if (cellBlocked || doorBlocked) {
        const key = `${side.x},${side.y}`;
        cornerObstacles.set(key, Boolean(cornerObstacles.get(key) || doorBlocked));
      }
    }

    if (cornerObstacles.size === 0) return NO_COVER;
    if (cornerObstacles.size === 1) {
      const hasDoor = [...cornerObstacles.values()].some(Boolean);
      return {
        level: 'PARTIAL',
        penalty: COVER_PENALTIES.PARTIAL,
        reason: hasDoor ? 'Porte fermée' : 'Angle',
      };
    }
    return {
      level: 'FULL',
      penalty: COVER_PENALTIES.FULL,
      reason: 'Couvert lourd',
    };
  }

  // Tir axial : parois ou portes asymétriques le long de la ligne de tir
  const px = dx === 0 ? 1 : 0;
  const py = dy === 0 ? 1 : 0;
  let leftBlocked = false;
  let rightBlocked = false;
  let anyDoor = false;

  for (const tile of rayTiles) {
    const prevX = tile.x - sx;
    const prevY = tile.y - sy;
    const doorA = isDoorClosedBetween(board, tile.x, tile.y, tile.x + px, tile.y + py);
    const cellA = isObstacleCell(board, tile.x + px, tile.y + py);
    const rawA = cellA || doorA;
    const doorB = isDoorClosedBetween(board, tile.x, tile.y, tile.x - px, tile.y - py);
    const cellB = isObstacleCell(board, tile.x - px, tile.y - py);
    const rawB = cellB || doorB;

    if (rawA && rawB) continue; // Couloir droit symétrique d'1 case : pas de couvert

    // Une cloison latérale asymétrique ne donne couvert que si le côté était dégagé
    // juste avant (angle / pilier saillant), évitant les faux positifs aux carrefours en T.
    const sideA = doorA || (cellA && !isObstacleCell(board, prevX + px, prevY + py));
    const sideB = doorB || (cellB && !isObstacleCell(board, prevX - px, prevY - py));

    if (sideA) {
      leftBlocked = true;
      if (doorA) anyDoor = true;
    }
    if (sideB) {
      rightBlocked = true;
      if (doorB) anyDoor = true;
    }
  }

  if (!leftBlocked && !rightBlocked) return NO_COVER;
  if (leftBlocked && rightBlocked) {
    return {
      level: 'FULL',
      penalty: COVER_PENALTIES.FULL,
      reason: 'Couvert lourd',
    };
  }
  return {
    level: 'PARTIAL',
    penalty: COVER_PENALTIES.PARTIAL,
    reason: anyDoor ? 'Porte fermée' : 'Paroi adjacente',
  };
}
