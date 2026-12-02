import {
  DIR_DX,
  DIR_DY,
  areLadderLinked,
  NEIGHBOR_OFFSETS,
  getEdgeKey,
  getLadderPartner,
  getSpendableAp,
  getUnitAt,
  inBounds,
  isDoorGroupAdjacentToFire,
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

/** État minimal nécessaire au calcul de ligne de vue (barrières et échelles optionnelles). */
export type LosState = Pick<
  GameState,
  'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'marines' | 'stealers' | 'blips'
> &
  Partial<Pick<GameState, 'barrierTiles' | 'ladders'>>;

/**
 * Ligne de vue d'une figurine en (ux, uy) orientée `dir` vers la case (tx, ty).
 *
 * Rayon tracé de centre à centre dans l'arc frontal (3, 5, 7… cases par rang). Bloquent :
 * murs, portes fermées, cases en feu, Barrières de Force et toute figurine ou Blip.
 * Règle des coins : un rayon passant exactement par l'intersection de deux cases diagonales
 * n'est bloqué que si **les deux** cases sont obstruées. Deux cases reliées par une échelle
 * sont adjacentes et de face : elles se voient toujours.
 */
export function hasLineOfSight(
  state: LosState,
  ux: number,
  uy: number,
  dir: Direction,
  tx: number,
  ty: number,
  maxRange = 20,
): boolean {
  if (areLadderLinked(state, ux, uy, tx, ty)) return true;
  if (!isInFrontArc(ux, uy, dir, tx, ty)) return false;
  const dx = tx - ux;
  const dy = ty - uy;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const dist = Math.max(adx, ady);
  if (dist > maxRange) return false;
  if (!inBounds(state, tx, ty) || state.grid[ty][tx] === 0) return false;

  const isCellOpaque = (x: number, y: number): boolean =>
    !inBounds(state, x, y) ||
    state.grid[y][x] === 0 ||
    Boolean(state.fireTiles[`${x},${y}`]) ||
    Boolean(state.barrierTiles?.[`${x},${y}`]) ||
    isOccupied(state, x, y);

  /** Passage par le coin entre (cx, cy) et (nx, ny) via la case latérale (sx, sy). */
  const sideObstructed = (cx: number, cy: number, sx: number, sy: number, nx: number, ny: number) =>
    isCellOpaque(sx, sy) ||
    isDoorClosedBetween(state, cx, cy, sx, sy) ||
    isDoorClosedBetween(state, sx, sy, nx, ny);

  // Traversée exacte de grille (DDA rationnelle sans dérive flottante) depuis le centre (ux+0.5, uy+0.5)
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  let cx = ux;
  let cy = uy;
  let k = 1;
  let m = 1;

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
      // Le rayon passe exactement par un coin de grille : bloqué seulement si les deux
      // cases latérales sont obstruées (mur, feu, barrière, figurine ou porte fermée).
      const nx = cx + sx;
      const ny = cy + sy;
      if (
        sideObstructed(cx, cy, cx + sx, cy, nx, ny) &&
        sideObstructed(cx, cy, cx, cy + sy, nx, ny)
      ) {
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
export function getSquadVisibleTileKeys(state: GameState, maxRange: number = RULES.bolterRange): Set<string> {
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
  const c = RULES.marineCosts;
  const candidates: MoveOption[] = [
    { type: 'FWD', x: m.x + fdx, y: m.y + fdy, cost: c.forward },
    { type: 'DIAG_L', x: m.x + fdx + ldx, y: m.y + fdy + ldy, cost: c.diagonal },
    { type: 'DIAG_R', x: m.x + fdx + rdx, y: m.y + fdy + rdy, cost: c.diagonal },
    { type: 'BACK', x: m.x - fdx, y: m.y - fdy, cost: c.back },
    { type: 'BACK_L', x: m.x - fdx + ldx, y: m.y - fdy + ldy, cost: c.back },
    { type: 'BACK_R', x: m.x - fdx + rdx, y: m.y - fdy + rdy, cost: c.back },
  ];
  const budget = getSpendableAp(state, m);
  const options = candidates.filter(
    (o) => budget >= o.cost && canStepTo(state, m.x, m.y, o.x, o.y),
  );
  const ladder = getLadderPartner(state, m.x, m.y);
  if (
    ladder &&
    budget >= c.ladder &&
    isWalkableTile(state, ladder.x, ladder.y) &&
    !isOccupied(state, ladder.x, ladder.y)
  ) {
    options.push({ type: 'LADDER', x: ladder.x, y: ladder.y, cost: c.ladder });
  }
  return options;
}

/** Case « directement devant » la figurine (l'échelle compte comme devant). */
export function getFrontTiles(
  state: Partial<Pick<GameState, 'ladders'>>,
  x: number,
  y: number,
  dir: Direction,
): Point[] {
  const tiles: Point[] = [{ x: x + DIR_DX[dir], y: y + DIR_DY[dir] }];
  const ladder = getLadderPartner(state, x, y);
  if (ladder) tiles.push(ladder);
  return tiles;
}

/** La case (tx, ty) est directement devant une figurine en (x, y) orientée `dir`. */
export function isDirectlyInFront(
  state: Partial<Pick<GameState, 'ladders'>>,
  x: number,
  y: number,
  dir: Direction,
  tx: number,
  ty: number,
): boolean {
  return getFrontTiles(state, x, y, dir).some((p) => p.x === tx && p.y === ty);
}

export function getMeleeTargetForMarine(state: GameState, m: Marine | null): Stealer | null {
  if (!m || !m.alive) return null;
  for (const f of getFrontTiles(state, m.x, m.y, m.dir)) {
    if (isDoorClosedBetween(state, m.x, m.y, f.x, f.y)) continue;
    const st = state.stealers.find((s) => s.alive && s.x === f.x && s.y === f.y);
    if (st) return st;
  }
  return null;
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
      if (hasLineOfSight(state, m.x, m.y, m.dir, x, y, RULES.overwatchRange)) {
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

/**
 * Voisins atteignables en un pas depuis (x, y) : 8 directions (diagonale autorisée si l'un
 * des deux côtés est libre, sans porte fermée), plus la case liée par une échelle.
 * `withDoors` : les portes fermées sont franchissables (coût d'ouverture signalé).
 */
export function getStepNeighbors(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors'> &
    Partial<Pick<GameState, 'barrierTiles' | 'ladders'>>,
  x: number,
  y: number,
  withDoors: boolean,
): { x: number; y: number; door: boolean }[] {
  const out: { x: number; y: number; door: boolean }[] = [];
  for (const [dx, dy] of NEIGHBOR_OFFSETS) {
    const nx = x + dx;
    const ny = y + dy;
    if (!isWalkableTile(state, nx, ny)) continue;
    if (dx !== 0 && dy !== 0) {
      if (canPassBetween(state, x, y, nx, ny)) out.push({ x: nx, y: ny, door: false });
      continue;
    }
    const closed = isDoorClosedBetween(state, x, y, nx, ny);
    if (closed) {
      if (!withDoors) continue;
      const key = getEdgeKey(x, y, nx, ny);
      if (state.doors[key] && isDoorGroupAdjacentToFire(state, key)) continue;
    }
    out.push({ x: nx, y: ny, door: closed });
  }
  const ladder = getLadderPartner(state, x, y);
  if (ladder && isWalkableTile(state, ladder.x, ladder.y)) {
    out.push({ x: ladder.x, y: ladder.y, door: false });
  }
  return out;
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

    for (const { x: nx, y: ny } of getStepNeighbors(state, curr.x, curr.y, canOpenDoors)) {
      const key = `${nx},${ny}`;
      if (cameFrom[key] !== undefined) continue;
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
  maxAP: number = RULES.stealerAp,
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

      for (const { x: nx, y: ny, door: doorClosed } of getStepNeighbors(
        state,
        curr.x,
        curr.y,
        true,
      )) {
        const nKey = `${nx},${ny}`;
        const stepCost = RULES.stealerCosts.step + (doorClosed ? RULES.stealerCosts.door : 0);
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
    const res = computeEnemyReach(state, s.x, s.y, RULES.stealerAp, true);
    res.reachableTiles.forEach((k) => stealerTiles.add(k));
    res.threatenedMarineIds.forEach((id) => threatenedMarineIds.add(id));
  }

  for (const b of state.blips) {
    if (!b.alive) continue;
    const res = computeEnemyReach(state, b.x, b.y, RULES.stealerAp, false);
    res.reachableTiles.forEach((k) => blipTiles.add(k));
  }

  return { stealerTiles, blipTiles, threatenedMarineIds };
}
