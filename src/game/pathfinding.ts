import {
  DIR_DX,
  DIR_DY,
  getUnitAt,
  inBounds,
  isDoorClosedBetween,
  isOccupied,
  isWalkableTile,
} from './board';
import { RULES } from './rules';
import type {
  AllEnemyThreats,
  Direction,
  EnemyReach,
  GameState,
  Marine,
  MoveOption,
  Point,
  Stealer,
} from './types';

export function canPassBetween(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors'>,
  x: number,
  y: number,
  nx: number,
  ny: number,
): boolean {
  const dx = nx - x;
  const dy = ny - y;
  if (Math.abs(dx) + Math.abs(dy) === 1) {
    return !isDoorClosedBetween(state, x, y, nx, ny);
  }
  if (Math.abs(dx) === 1 && Math.abs(dy) === 1) {
    const pathA =
      isWalkableTile(state, x + dx, y) &&
      !isDoorClosedBetween(state, x, y, x + dx, y) &&
      !isDoorClosedBetween(state, x + dx, y, nx, ny);
    const pathB =
      isWalkableTile(state, x, y + dy) &&
      !isDoorClosedBetween(state, x, y, x, y + dy) &&
      !isDoorClosedBetween(state, x, y + dy, nx, ny);
    return pathA || pathB;
  }
  return false;
}

export function canStepTo(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'marines' | 'stealers' | 'blips'>,
  x: number,
  y: number,
  nx: number,
  ny: number,
): boolean {
  if (!isWalkableTile(state, nx, ny) || isOccupied(state, nx, ny)) return false;
  return canPassBetween(state, x, y, nx, ny);
}

export function isInFrontArc(
  ux: number,
  uy: number,
  dir: Direction,
  tx: number,
  ty: number,
): boolean {
  const dx = tx - ux;
  const dy = ty - uy;
  if (dx === 0 && dy === 0) return false;
  if (dir === 0) return dy < 0 && Math.abs(dx) <= Math.abs(dy);
  if (dir === 1) return dx > 0 && Math.abs(dy) <= Math.abs(dx);
  if (dir === 2) return dy > 0 && Math.abs(dx) <= Math.abs(dy);
  if (dir === 3) return dx < 0 && Math.abs(dy) <= Math.abs(dx);
  return false;
}

export function hasLineOfSight(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'marines' | 'stealers' | 'blips'>,
  ux: number,
  uy: number,
  dir: Direction,
  tx: number,
  ty: number,
  maxRange = 20,
): boolean {
  if (!isInFrontArc(ux, uy, dir, tx, ty)) return false;
  const dx = tx - ux;
  const dy = ty - uy;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const dist = Math.max(adx, ady);
  if (dist > maxRange) return false;
  if (!inBounds(state, tx, ty) || state.grid[ty][tx] === 0) return false;

  // Règle d'angle rentrant (intersection en L ou T) :
  // deux figurines collées de part et d'autre d'un coin (diagonale à distance 1)
  // se voient si au moins un côté orthogonal est dégagé (sans mur, feu ni porte fermée).
  if (adx === 1 && ady === 1) {
    return canPassBetween(state, ux, uy, tx, ty);
  }

  // Traversée exacte de grille (DDA rationnelle sans dérive flottante) depuis le centre (ux+0.5, uy+0.5)
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  let cx = ux;
  let cy = uy;
  let k = 1;
  let m = 1;

  const isCellOpaque = (x: number, y: number): boolean =>
    !inBounds(state, x, y) ||
    state.grid[y][x] === 0 ||
    Boolean(state.fireTiles[`${x},${y}`]) ||
    isOccupied(state, x, y);

  const isCornerBlocked = (x: number, y: number): boolean =>
    !inBounds(state, x, y) ||
    state.grid[y][x] === 0 ||
    Boolean(state.fireTiles[`${x},${y}`]);

  while (cx !== tx || cy !== ty) {
    const canStepX = k <= adx;
    const canStepY = m <= ady;
    const lhs = canStepX ? (2 * k - 1) * ady : Number.POSITIVE_INFINITY;
    const rhs = canStepY ? (2 * m - 1) * adx : Number.POSITIVE_INFINITY;

    if (lhs < rhs) {
      const nx = cx + sx;
      if (isDoorClosedBetween(state, cx, cy, nx, cy)) return false;
      cx = nx;
      k++;
      if (cx === tx && cy === ty) return true;
      if (isCellOpaque(cx, cy)) return false;
    } else if (rhs < lhs) {
      const ny = cy + sy;
      if (isDoorClosedBetween(state, cx, cy, cx, ny)) return false;
      cy = ny;
      m++;
      if (cx === tx && cy === ty) return true;
      if (isCellOpaque(cx, cy)) return false;
    } else {
      // Le rayon passe exactement par un coin de grille :
      // si le coin touche un mur, du feu ou une porte fermée sur l'un des deux côtés,
      // ou si les deux côtés sont occupés par des figurines, la vue est bloquée.
      const s1x = cx + sx;
      const s1y = cy;
      const s2x = cx;
      const s2y = cy + sy;
      const nx = cx + sx;
      const ny = cy + sy;

      if (isCornerBlocked(s1x, s1y) || isCornerBlocked(s2x, s2y)) return false;
      if (
        isDoorClosedBetween(state, cx, cy, s1x, s1y) ||
        isDoorClosedBetween(state, s1x, s1y, nx, ny) ||
        isDoorClosedBetween(state, cx, cy, s2x, s2y) ||
        isDoorClosedBetween(state, s2x, s2y, nx, ny)
      ) {
        return false;
      }
      if (isOccupied(state, s1x, s1y) && isOccupied(state, s2x, s2y)) {
        return false;
      }

      cx = nx;
      cy = ny;
      k++;
      m++;
      if (cx === tx && cy === ty) return true;
      if (isCellOpaque(cx, cy)) return false;
    }
  }
  return true;
}

/**
 * Retourne l'ensemble des clés `"x,y"` visibles par au moins un Terminator vivant
 * (case occupée par le Terminator incluse).
 */
export function getSquadVisibleTileKeys(state: GameState, maxRange = 18): Set<string> {
  const visible = new Set<string>();
  const aliveMarines = state.marines.filter((m) => m.alive);
  if (aliveMarines.length === 0) return visible;

  for (const m of aliveMarines) {
    visible.add(`${m.x},${m.y}`);
  }

  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      if (state.grid[y][x] === 0) continue;
      const key = `${x},${y}`;
      if (visible.has(key)) continue;
      if (aliveMarines.some((m) => hasLineOfSight(state, m.x, m.y, m.dir, x, y, maxRange))) {
        visible.add(key);
      }
    }
  }

  return visible;
}

export function getMarineMoveOptions(state: GameState, m: Marine | null): MoveOption[] {
  if (!m || !m.alive) return [];
  const fdx = DIR_DX[m.dir];
  const fdy = DIR_DY[m.dir];
  const ldx = DIR_DX[(m.dir + 3) % 4];
  const ldy = DIR_DY[(m.dir + 3) % 4];
  const rdx = DIR_DX[(m.dir + 1) % 4];
  const rdy = DIR_DY[(m.dir + 1) % 4];
  const opts: MoveOption[] = [];

  if (m.ap >= 1) {
    if (canStepTo(state, m.x, m.y, m.x + fdx, m.y + fdy)) {
      opts.push({ type: 'FWD', x: m.x + fdx, y: m.y + fdy, cost: 1 });
    }
    if (canStepTo(state, m.x, m.y, m.x + fdx + ldx, m.y + fdy + ldy)) {
      opts.push({ type: 'DIAG_L', x: m.x + fdx + ldx, y: m.y + fdy + ldy, cost: 1 });
    }
    if (canStepTo(state, m.x, m.y, m.x + fdx + rdx, m.y + fdy + rdy)) {
      opts.push({ type: 'DIAG_R', x: m.x + fdx + rdx, y: m.y + fdy + rdy, cost: 1 });
    }
  }
  if (m.ap >= 2) {
    if (canStepTo(state, m.x, m.y, m.x - fdx, m.y - fdy)) {
      opts.push({ type: 'BACK', x: m.x - fdx, y: m.y - fdy, cost: 2 });
    }
  }
  return opts;
}

export function getMeleeTargetForMarine(state: GameState, m: Marine | null): Stealer | null {
  if (!m || !m.alive) return null;
  const fx = m.x + DIR_DX[m.dir];
  const fy = m.y + DIR_DY[m.dir];
  if (isDoorClosedBetween(state, m.x, m.y, fx, fy)) return null;
  return state.stealers.find((s) => s.alive && s.x === fx && s.y === fy) ?? null;
}

export function getVisibleStealersForMarine(state: GameState, m: Marine | null): Stealer[] {
  if (!m || !m.alive) return [];
  return state.stealers
    .filter((s) => s.alive && hasLineOfSight(state, m.x, m.y, m.dir, s.x, s.y, RULES.bolterRange))
    .sort(
      (a, b) =>
        Math.abs(a.x - m.x) + Math.abs(a.y - m.y) - (Math.abs(b.x - m.x) + Math.abs(b.y - m.y)),
    );
}

export function getOverwatchTiles(state: GameState, m: Marine): Point[] {
  const tiles: Point[] = [];
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      if (state.grid[y][x] === 0) continue;
      if (x === m.x && y === m.y) continue;
      if (hasLineOfSight(state, m.x, m.y, m.dir, x, y, RULES.bolterRange)) {
        tiles.push({ x, y });
      }
    }
  }
  return tiles;
}

export function findNearestMarine(
  state: Pick<GameState, 'marines'>,
  x: number,
  y: number,
): Marine | null {
  let best: Marine | null = null;
  let bestDist = Infinity;
  for (const m of state.marines) {
    if (!m.alive) continue;
    const d = Math.abs(m.x - x) + Math.abs(m.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = m;
    }
  }
  return best;
}

export function bfsPath(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'marines' | 'stealers' | 'blips'>,
  sx: number,
  sy: number,
  gx: number,
  gy: number,
  canOpenDoors = true,
): Point[] | null {
  // File FIFO par index de tête (évite le `shift()` en O(n)).
  const queue: Point[] = [{ x: sx, y: sy }];
  let head = 0;
  const cameFrom: Record<string, Point | null> = {};
  cameFrom[`${sx},${sy}`] = null;

  while (head < queue.length) {
    const curr = queue[head++];
    if (curr.x === gx && curr.y === gy) {
      const path: Point[] = [];
      let node: Point | null = curr;
      while (node) {
        path.push(node);
        node = cameFrom[`${node.x},${node.y}`] ?? null;
      }
      return path.reverse();
    }

    for (let d = 0; d < 4; d++) {
      const nx = curr.x + DIR_DX[d];
      const ny = curr.y + DIR_DY[d];
      const key = `${nx},${ny}`;
      if (!inBounds(state, nx, ny) || cameFrom[key] !== undefined) continue;
      if (state.grid[ny][nx] === 0) continue;
      if (isDoorClosedBetween(state, curr.x, curr.y, nx, ny) && !canOpenDoors) continue;
      if (state.fireTiles[key]) continue;
      if ((nx !== gx || ny !== gy) && isOccupied(state, nx, ny)) continue;

      cameFrom[key] = curr;
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

/**
 * Calcule la portée d'action (6 PA) d'un Genestealer ou d'un Blip
 * en tenant compte des portes fermées (+1 PA d'ouverture) et des Terminators à portée d'attaque.
 */
export function computeEnemyReach(
  state: GameState,
  sx: number,
  sy: number,
  maxAP = 6,
  isStealer = true,
): EnemyReach {
  const dist: Record<string, number> = {};
  const startKey = `${sx},${sy}`;
  dist[startKey] = 0;
  // File à seaux : les coûts sont des entiers bornés par `maxAP` (pas de tri à chaque itération).
  const buckets: { x: number; y: number; cost: number }[][] = Array.from(
    { length: maxAP + 1 },
    () => [],
  );
  buckets[0].push({ x: sx, y: sy, cost: 0 });
  const reachableTiles = new Set<string>();
  const threatenedMarineIds = new Set<string>();

  for (let c = 0; c <= maxAP; c++) {
    const bucket = buckets[c];
    for (let i = 0; i < bucket.length; i++) {
      const curr = bucket[i];
      const cKey = `${curr.x},${curr.y}`;
      if (curr.cost > dist[cKey]) continue;

      if (curr.cost > 0) reachableTiles.add(cKey);
      if (curr.cost >= maxAP) continue;

      for (let d = 0; d < 4; d++) {
        const nx = curr.x + DIR_DX[d];
        const ny = curr.y + DIR_DY[d];
        if (!inBounds(state, nx, ny)) continue;
        if (state.grid[ny][nx] === 0) continue;
        const nKey = `${nx},${ny}`;
        if (state.fireTiles[nKey]) continue;

        const doorClosed = isDoorClosedBetween(state, curr.x, curr.y, nx, ny);
        const stepCost = 1 + (doorClosed ? 1 : 0);
        const newCost = curr.cost + stepCost;
        if (newCost > maxAP) continue;

        const occ = getUnitAt(state, nx, ny);
        if (occ) {
          if (isStealer && occ.type === 'MARINE') {
            threatenedMarineIds.add(occ.unit.id);
          }
          continue;
        }

        if (dist[nKey] === undefined || newCost < dist[nKey]) {
          dist[nKey] = newCost;
          buckets[newCost].push({ x: nx, y: ny, cost: newCost });
        }
      }
    }
  }

  return { reachableTiles, threatenedMarineIds };
}

export function computeAllEnemyThreats(state: GameState): AllEnemyThreats {
  const stealerTiles = new Set<string>();
  const blipTiles = new Set<string>();
  const threatenedMarineIds = new Set<string>();

  for (const s of state.stealers) {
    if (!s.alive) continue;
    const res = computeEnemyReach(state, s.x, s.y, 6, true);
    res.reachableTiles.forEach((k) => stealerTiles.add(k));
    res.threatenedMarineIds.forEach((id) => threatenedMarineIds.add(id));
  }

  for (const b of state.blips) {
    if (!b.alive) continue;
    const res = computeEnemyReach(state, b.x, b.y, 6, false);
    res.reachableTiles.forEach((k) => blipTiles.add(k));
  }

  return { stealerTiles, blipTiles, threatenedMarineIds };
}
