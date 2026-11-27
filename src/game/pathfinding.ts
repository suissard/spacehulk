import {
  DIR_DX,
  DIR_DY,
  getUnitAt,
  inBounds,
  isDoorClosedBetween,
  isOccupied,
  isWalkableTile,
} from './board';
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
  const dist = Math.max(Math.abs(tx - ux), Math.abs(ty - uy));
  if (dist > maxRange) return false;

  const steps = dist * 8;
  let prevX = ux;
  let prevY = uy;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const cx = Math.floor(ux + 0.5 + (tx - ux) * t);
    const cy = Math.floor(uy + 0.5 + (ty - uy) * t);

    if (cx === prevX && cy === prevY) continue;
    if (!canPassBetween(state, prevX, prevY, cx, cy)) return false;
    if (cx === tx && cy === ty) return true;

    if (!inBounds(state, cx, cy)) return false;
    if (state.grid[cy][cx] === 0) return false;
    if (state.fireTiles[`${cx},${cy}`]) return false;
    if (isOccupied(state, cx, cy)) return false;

    prevX = cx;
    prevY = cy;
  }
  return true;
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
    .filter((s) => s.alive && hasLineOfSight(state, m.x, m.y, m.dir, s.x, s.y, 18))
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
      if (hasLineOfSight(state, m.x, m.y, m.dir, x, y, 18)) {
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
  const queue: Point[] = [{ x: sx, y: sy }];
  const cameFrom: Record<string, Point | null> = {};
  cameFrom[`${sx},${sy}`] = null;

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.x === gx && curr.y === gy) {
      const path: Point[] = [];
      let node: Point | null = curr;
      while (node) {
        path.unshift(node);
        node = cameFrom[`${node.x},${node.y}`] ?? null;
      }
      return path;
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
  const pq: { x: number; y: number; cost: number }[] = [{ x: sx, y: sy, cost: 0 }];
  const reachableTiles = new Set<string>();
  const threatenedMarineIds = new Set<string>();

  while (pq.length > 0) {
    pq.sort((a, b) => a.cost - b.cost);
    const curr = pq.shift()!;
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
        pq.push({ x: nx, y: ny, cost: newCost });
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
