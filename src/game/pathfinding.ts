import { getRangedWeapon, weaponOverwatchRange, weaponRange } from './weapons';
import {
  DIR_DX,
  DIR_DY,
  areLadderLinked,
  NEIGHBOR_OFFSETS,
  chebyshev,
  getDoorGroupKeys,
  getEdgeKey,
  getLadderPartner,
  getSpendableAp,
  getUnitAt,
  groupDoorsForRender,
  inBounds,
  isDoorGroupAdjacentToFire,
  isDoorClosedBetween,
  isOccupied,
  isWalkableTile,
  type DoorRenderGroup,
} from './board';
import { RULES } from './rules';
import { getEnemyProfile, targetRangeAgainst } from './enemyProfile';
import type {
  AllEnemyThreats,
  Direction,
  EnemyReach,
  GameState,
  MoveOption,
  Point,
  Salvager,
  Spored,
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
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'salvagers' | 'spored' | 'blips'>,
  x: number,
  y: number,
  nx: number,
  ny: number,
): boolean {
  if (!isWalkableTile(state, nx, ny) || isOccupied(state, nx, ny)) return false;
  return canPassBetween(state, x, y, nx, ny);
}

/**
 * Vrai si `mover` peut traverser (sans s'y arrêter) la case (x, y) occupée par un allié :
 * seuls les châssis listés dans `RULES.passThroughArmors` (armure standard ou plus légère)
 * se laissent traverser, et peuvent traverser. Aucun Sporulé ni Écho ne doit s'y trouver.
 */
export function canSalvagerCrossAlly(
  state: Pick<GameState, 'salvagers' | 'spored' | 'blips'>,
  mover: Pick<Salvager, 'id' | 'armor'>,
  x: number,
  y: number,
): boolean {
  const allowed = RULES.passThroughArmors;
  if (!allowed.includes(mover.armor ?? 'MEDIUM')) return false;
  const ally = state.salvagers.find((u) => u.alive && u.id !== mover.id && u.x === x && u.y === y);
  if (!ally || !allowed.includes(ally.armor ?? 'MEDIUM')) return false;
  if (state.spored.some((u) => u.alive && u.x === x && u.y === y)) return false;
  return !state.blips.some((u) => u.alive && u.x === x && u.y === y);
}

/**
 * Pas d'un Ferrailleur en transit : comme `canStepTo`, mais la case d'arrivée peut être
 * celle d'un allié traversable (le Ferrailleur ne doit pas s'y arrêter).
 */
export function canSalvagerTransitTo(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'salvagers' | 'spored' | 'blips'>,
  mover: Pick<Salvager, 'id' | 'armor'>,
  x: number,
  y: number,
  nx: number,
  ny: number,
): boolean {
  if (canStepTo(state, x, y, nx, ny)) return true;
  return (
    isWalkableTile(state, nx, ny) &&
    canSalvagerCrossAlly(state, mover, nx, ny) &&
    canPassBetween(state, x, y, nx, ny)
  );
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
  'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'salvagers' | 'spored' | 'blips'
> &
  Partial<Pick<GameState, 'barrierTiles' | 'ladders'>>;

/** Score de masquage infini : la case coupe la vue à elle seule (cloison, feu, barrière…). */
const OPAQUE = Number.POSITIVE_INFINITY;

/**
 * Score de masquage de ligne de vue de l'unité (ou de l'Écho) en (x, y), 0 si la case est libre.
 * Table de réglage : `RULES.lineOfSight`.
 */
export function getUnitLosOcclusion(
  state: Pick<GameState, 'salvagers' | 'spored' | 'blips'>,
  x: number,
  y: number,
): number {
  const los = RULES.lineOfSight;
  const occ = getUnitAt(state, x, y);
  if (!occ) return 0;
  if (occ.type === 'SALVAGER') {
    return los.salvagerArmor[occ.unit.armor ?? 'MEDIUM'] ?? los.unit;
  }
  if (occ.type === 'SPORED') {
    return los.sporedBody[getEnemyProfile(occ.unit).bodyId] ?? los.unit;
  }
  return los.unit;
}

/**
 * Ligne de vue d'une unité en (ux, uy) orientée `dir` vers la case (tx, ty).
 *
 * Rayon tracé de centre à centre dans l'arc frontal (3, 5, 7… cases par rang). Cloisons,
 * sas fermés, cases en feu et Barrières CEM coupent la vue. Les unités et Échos traversés
 * cumulent leur score de masquage (`RULES.lineOfSight`) : la vue est coupée dès que le total
 * atteint le seuil — il faut donc deux unités ordinaires, ou une seule grosse armure.
 * Règle des coins : un rayon passant exactement par l'intersection de deux cases diagonales
 * ne subit que le plus faible masquage des deux cases latérales. Deux cases reliées par une
 * échelle sont adjacentes et de face : elles se voient toujours.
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

  const threshold = RULES.lineOfSight.threshold;
  let occlusion = 0;

  const cellOcclusion = (x: number, y: number): number =>
    !inBounds(state, x, y) ||
    state.grid[y][x] === 0 ||
    state.fireTiles[`${x},${y}`] ||
    state.barrierTiles?.[`${x},${y}`]
      ? OPAQUE
      : getUnitLosOcclusion(state, x, y);

  /** Masquage du passage par le coin entre (cx, cy) et (nx, ny) via la case latérale (sx, sy). */
  const sideOcclusion = (cx: number, cy: number, sx: number, sy: number, nx: number, ny: number) =>
    isDoorClosedBetween(state, cx, cy, sx, sy) || isDoorClosedBetween(state, sx, sy, nx, ny)
      ? OPAQUE
      : cellOcclusion(sx, sy);

  /** Ajoute le masquage d'une case intermédiaire ; vrai si la vue est coupée. */
  const blocks = (amount: number): boolean => {
    occlusion += amount;
    return occlusion >= threshold;
  };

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
    } else if (rhs < lhs) {
      const ny = cy + sy;
      if (isDoorClosedBetween(state, cx, cy, cx, ny)) return false;
      cy = ny;
      m++;
    } else {
      // Le rayon passe exactement par un coin de grille : seul le plus faible masquage des
      // deux cases latérales compte (deux cloisons coupent la vue, une seule non).
      const nx = cx + sx;
      const ny = cy + sy;
      const corner = Math.min(
        sideOcclusion(cx, cy, cx + sx, cy, nx, ny),
        sideOcclusion(cx, cy, cx, cy + sy, nx, ny),
      );
      if (corner === OPAQUE || blocks(corner)) return false;
      cx = nx;
      cy = ny;
      k++;
      m++;
    }
    if (cx === tx && cy === ty) return true;
    if (blocks(cellOcclusion(cx, cy))) return false;
  }
  return true;
}

/**
 * Retourne l'ensemble des clés `"x,y"` visibles par au moins un Ferrailleur vivant
 * (case occupée par le Ferrailleur incluse).
 */
export function getSquadVisibleTileKeys(state: GameState, maxRange: number = RULES.riveterRange): Set<string> {
  const visible = new Set<string>();
  const aliveSalvagers = state.salvagers.filter((m) => m.alive);
  if (aliveSalvagers.length === 0) return visible;

  for (const m of aliveSalvagers) {
    visible.add(`${m.x},${m.y}`);
  }

  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      if (state.grid[y][x] === 0) continue;
      const key = `${x},${y}`;
      if (visible.has(key)) continue;
      if (aliveSalvagers.some((m) => hasLineOfSight(state, m.x, m.y, m.dir, x, y, maxRange))) {
        visible.add(key);
      }
    }
  }

  return visible;
}

export function getSalvagerMoveOptions(state: GameState, m: Salvager | null): MoveOption[] {
  if (!m || !m.alive) return [];
  const fdx = DIR_DX[m.dir];
  const fdy = DIR_DY[m.dir];
  const ldx = DIR_DX[(m.dir + 3) % 4];
  const ldy = DIR_DY[(m.dir + 3) % 4];
  const rdx = DIR_DX[(m.dir + 1) % 4];
  const rdy = DIR_DY[(m.dir + 1) % 4];
  const c = RULES.salvagerCosts;
  const candidates: MoveOption[] = [
    { type: 'FWD', x: m.x + fdx, y: m.y + fdy, cost: c.forward },
    { type: 'DIAG_L', x: m.x + fdx + ldx, y: m.y + fdy + ldy, cost: c.diagonal },
    { type: 'DIAG_R', x: m.x + fdx + rdx, y: m.y + fdy + rdy, cost: c.diagonal },
    { type: 'BACK', x: m.x - fdx, y: m.y - fdy, cost: c.back },
    { type: 'BACK_L', x: m.x - fdx + ldx, y: m.y - fdy + ldy, cost: c.back },
    { type: 'BACK_R', x: m.x - fdx + rdx, y: m.y - fdy + rdy, cost: c.back },
  ];
  const budget = getSpendableAp(state, m);
  const grappled = getGrapplingSpored(state, m) !== null;
  const options = candidates.filter(
    (o) =>
      budget >= o.cost &&
      !(grappled && o.type.startsWith('BACK')) &&
      canStepTo(state, m.x, m.y, o.x, o.y),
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

/** Case « directement devant » l'unité (l'échelle compte comme devant). */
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

/** La case (tx, ty) est directement devant une unité en (x, y) orientée `dir`. */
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

/**
 * Unité à saisie (Vrilles Agrippantes) qui agrippe `m` : adjacente, tournée vers lui, sans sas
 * fermé entre eux. Un Ferrailleur agrippé ne peut plus reculer.
 */
export function getGrapplingSpored(
  state: Pick<GameState, 'spored' | 'ladders' | 'doors'>,
  m: Pick<Salvager, 'x' | 'y' | 'alive'>,
): Spored | null {
  if (!m.alive) return null;
  for (const st of state.spored) {
    if (!st.alive || !getEnemyProfile(st).grapple) continue;
    if (!isDirectlyInFront(state, st.x, st.y, st.dir, m.x, m.y)) continue;
    if (isDoorClosedBetween(state, st.x, st.y, m.x, m.y)) continue;
    return st;
  }
  return null;
}

export function getMeleeTargetForSalvager(state: GameState, m: Salvager | null): Spored | null {
  if (!m || !m.alive) return null;
  for (const f of getFrontTiles(state, m.x, m.y, m.dir)) {
    if (isDoorClosedBetween(state, m.x, m.y, f.x, f.y)) continue;
    const st = state.spored.find((s) => s.alive && s.x === f.x && s.y === f.y);
    if (st) return st;
  }
  return null;
}

export function getVisibleSporedForSalvager(state: GameState, m: Salvager | null): Spored[] {
  if (!m || !m.alive) return [];
  return state.spored
    .filter(
      (s) =>
        s.alive &&
        hasLineOfSight(state, m.x, m.y, m.dir, s.x, s.y, targetRangeAgainst(s, weaponRange(getRangedWeapon(m)))),
    )
    .sort(
      (a, b) =>
        Math.abs(a.x - m.x) + Math.abs(a.y - m.y) - (Math.abs(b.x - m.x) + Math.abs(b.y - m.y)),
    );
}

/**
 * Cible d'« Avancer et tirer » : Sporulé visible le plus proche depuis la case située
 * directement devant le Ferrailleur (après son pas en avant), ou `null`.
 */
export function getMoveAndShootTarget(state: GameState, m: Salvager | null): Spored | null {
  if (!m || !m.alive) return null;
  const fwd = getSalvagerMoveOptions(state, m).find((o) => o.type === 'FWD');
  if (!fwd) return null;
  const moved: Salvager = { ...m, x: fwd.x, y: fwd.y };
  const movedState: GameState = {
    ...state,
    salvagers: state.salvagers.map((u) => (u.id === m.id ? moved : u)),
  };
  return getVisibleSporedForSalvager(movedState, moved)[0] ?? null;
}

export function getOverwatchTiles(state: GameState, m: Salvager): Point[] {
  const tiles: Point[] = [];
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      if (state.grid[y][x] === 0) continue;
      if (x === m.x && y === m.y) continue;
      if (hasLineOfSight(state, m.x, m.y, m.dir, x, y, weaponOverwatchRange(getRangedWeapon(m)))) {
        tiles.push({ x, y });
      }
    }
  }
  return tiles;
}

export function findNearestSalvager(
  state: Pick<GameState, 'salvagers'>,
  x: number,
  y: number,
): Salvager | null {
  let best: Salvager | null = null;
  let bestDist = Infinity;
  for (const m of state.salvagers) {
    if (!m.alive) continue;
    const d = Math.abs(m.x - x) + Math.abs(m.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = m;
    }
  }
  return best;
}

export interface StepNeighborOptions {
  /** Autoriser la traversée des sas soudés (utilisé par l'IA des briseurs de sas comme la Souche). */
  includeWeldedDoors?: boolean;
}

/**
 * Voisins atteignables en un pas depuis (x, y) : 8 directions (diagonale autorisée si l'un
 * des deux côtés est libre, sans sas fermé), plus la case liée par une échelle.
 * `withDoors` : les sas fermés sont franchissables (coût d'ouverture signalé ; les sas soudés
 * restent bloquants sauf si `opts.includeWeldedDoors` est vrai).
 */
export function getStepNeighbors(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors'> &
    Partial<Pick<GameState, 'barrierTiles' | 'ladders'>>,
  x: number,
  y: number,
  withDoors: boolean,
  opts?: StepNeighborOptions,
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
      const door = state.doors[key];
      if (door?.welded && !opts?.includeWeldedDoors) continue;
      if (door && isDoorGroupAdjacentToFire(state, key)) continue;
    }
    out.push({ x: nx, y: ny, door: closed });
  }
  const ladder = getLadderPartner(state, x, y);
  if (ladder && isWalkableTile(state, ladder.x, ladder.y)) {
    out.push({ x: ladder.x, y: ladder.y, door: false });
  }
  return out;
}

/**
 * Indique si `salvager` voit la porte `doorKey` à portée `maxRange` dans son arc frontal
 * (au moins un côté d'un battant est visible ou occupé par `salvager` face à l'arête).
 */
export function canSeeDoor(
  state: LosState,
  salvager: Pick<Salvager, 'x' | 'y' | 'dir' | 'alive'>,
  doorKey: string,
  maxRange: number,
): boolean {
  if (!salvager.alive) return false;
  const keys = getDoorGroupKeys(state.doors, doorKey);
  for (const k of keys) {
    const d = state.doors[k];
    if (!d) continue;
    const d1 = chebyshev(salvager.x, salvager.y, d.x1, d.y1);
    const d2 = chebyshev(salvager.x, salvager.y, d.x2, d.y2);
    const pairs: [Point, Point, number][] =
      d1 <= d2
        ? [
            [{ x: d.x1, y: d.y1 }, { x: d.x2, y: d.y2 }, d1],
            [{ x: d.x2, y: d.y2 }, { x: d.x1, y: d.y1 }, d2],
          ]
        : [
            [{ x: d.x2, y: d.y2 }, { x: d.x1, y: d.y1 }, d2],
            [{ x: d.x1, y: d.y1 }, { x: d.x2, y: d.y2 }, d1],
          ];
    for (const [near, far, nearDist] of pairs) {
      const distToDoor = Math.max(1, Math.min(nearDist + 1, chebyshev(salvager.x, salvager.y, far.x, far.y)));
      if (distToDoor > maxRange) continue;
      if (near.x === salvager.x && near.y === salvager.y) {
        if (isInFrontArc(salvager.x, salvager.y, salvager.dir, far.x, far.y)) return true;
        continue;
      }
      if (!isInFrontArc(salvager.x, salvager.y, salvager.dir, far.x, far.y)) continue;
      if (hasLineOfSight(state, salvager.x, salvager.y, salvager.dir, near.x, near.y, maxRange)) {
        return true;
      }
    }
  }
  return false;
}

/** Sas fermés ou soudés (intacts) visables par `salvager` avec son arme directe. */
export function getShootableDoorsForSalvager(
  state: LosState,
  salvager: Salvager | null,
): DoorRenderGroup[] {
  if (!salvager || !salvager.alive) return [];
  const weapon = getRangedWeapon(salvager);
  if (weapon === null) return [];
  const maxRange = weaponRange(weapon);
  return groupDoorsForRender(state.doors).filter(
    (g) => !g.door.open && !g.door.destroyed && canSeeDoor(state, salvager, g.key, maxRange),
  );
}

/**
 * Calcule la portée d'action (PA du profil, 6 par défaut) d'un Sporulé ou d'un Écho
 * en tenant compte des sas fermés (+1 PA d'ouverture) et des Ferrailleurs à portée d'attaque.
 */
export function computeEnemyReach(
  state: GameState,
  sx: number,
  sy: number,
  maxAP: number = RULES.sporedAp,
  isSpored = true,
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
  const threatenedSalvagerIds = new Set<string>();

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
        const stepCost = RULES.sporedCosts.step + (doorClosed ? RULES.sporedCosts.door : 0);
        const newCost = curr.cost + stepCost;
        if (newCost > maxAP) continue;

        const occ = getUnitAt(state, nx, ny);
        if (occ) {
          if (isSpored && occ.type === 'SALVAGER') {
            threatenedSalvagerIds.add(occ.unit.id);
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

  return { reachableTiles, threatenedSalvagerIds };
}

export function computeAllEnemyThreats(state: GameState): AllEnemyThreats {
  const sporedTiles = new Set<string>();
  const blipTiles = new Set<string>();
  const threatenedSalvagerIds = new Set<string>();

  for (const s of state.spored) {
    if (!s.alive) continue;
    const res = computeEnemyReach(state, s.x, s.y, getEnemyProfile(s).ap, true);
    res.reachableTiles.forEach((k) => sporedTiles.add(k));
    res.threatenedSalvagerIds.forEach((id) => threatenedSalvagerIds.add(id));
  }

  for (const b of state.blips) {
    if (!b.alive) continue;
    const res = computeEnemyReach(state, b.x, b.y, RULES.sporedAp, false);
    res.reachableTiles.forEach((k) => blipTiles.add(k));
  }

  return { sporedTiles, blipTiles, threatenedSalvagerIds };
}
