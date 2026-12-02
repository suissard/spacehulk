/**
 * Planification tactique de l'IA Genestealer (fonctions pures, sans effet de bord).
 *
 * L'IA repose sur trois briques :
 *  1. un **champ de distance** (coût en PA jusqu'au Terminator le plus proche, portes
 *     fermées comprises, figurines ignorées) qui donne une direction globale fiable même
 *     quand un couloir est momentanément encombré ;
 *  2. une **portée d'activation** (programmation dynamique sur `(case, orientation, PA
 *     dépensés)`) qui respecte la matrice des coûts : avancer ou pas de côté 1 PA, reculer
 *     2 PA, pivot de 90° gratuit après un pas, pivot sur place 1 PA, porte devant 1 PA ;
 *  3. une **évaluation** de chaque destination : attaque (probabilités exactes de mêlée),
 *     approche, embuscade hors ligne de vue.
 *
 * Le moteur (`ai.ts`) replanifie à chaque pas : l'IA réagit donc aux portes ouvertes,
 * aux enrayages et aux pertes subies pendant l'activation.
 */
import {
  DIR_DX,
  DIR_DY,
  chebyshev,
  getDirBetween,
  getEdgeKey,
  getLadderPartner,
  inBounds,
  isDoorGroupAdjacentToFire,
  isDoorClosedBetween,
  isOccupied,
  isWalkableTile,
} from './board';
import { getMeleeOdds, getRangedWeapon } from './combat';
import { getStepNeighbors, hasLineOfSight, isDirectlyInFront } from './pathfinding';
import { RULES } from './rules';
import type { Direction, GameState, Marine, Point } from './types';

export const UNREACHABLE = Number.POSITIVE_INFINITY;

/** Nombre de tours d'attente au-delà duquel une unité xenos passe en mode « assaut ». */
export const AI_PATIENCE_TURNS = 2;

/** Poids de l'évaluation tactique (voir `docs/ai-strategies.md`). */
export const AI_WEIGHTS = {
  /** Valeur d'un Terminator tué (pondérée par la probabilité exacte de victoire). */
  kill: 1000,
  /** Coût de la perte du Genestealer (pondéré par sa probabilité de mourir). */
  death: 300,
  /** Coût d'un PA de distance restant jusqu'aux Terminators. */
  distance: 12,
  /** Coût d'un tir d'Alerte encaissé pendant le trajet (mode prudent / mode assaut). */
  exposureCautious: 30,
  exposureAggressive: 6,
  /** Coût de finir son tour dans la ligne de vue d'un Terminator (prudent / assaut). */
  endWatchedCautious: 18,
  endWatchedAggressive: 4,
  /** Bonus d'embuscade : hors de vue et à portée de charge au tour suivant. */
  ambush: 20,
  /** Légère préférence pour conserver la destination choisie au pas précédent. */
  keepTarget: 3,
} as const;

type BoardState = Pick<
  GameState,
  'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'marines' | 'stealers' | 'blips'
> &
  Partial<Pick<GameState, 'barrierTiles' | 'ladders'>>;

export interface DistanceField {
  cols: number;
  rows: number;
  /** Coût en PA pour atteindre la case d'un Terminator vivant (`UNREACHABLE` sinon). */
  cost: Float64Array;
}

export function fieldAt(field: DistanceField, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= field.cols || y >= field.rows) return UNREACHABLE;
  return field.cost[y * field.cols + x];
}

/**
 * Dijkstra multi-sources depuis tous les Terminators vivants (8 directions et échelles).
 * Les figurines sont ignorées (elles bougent), flammes et barrières bloquent, une porte
 * fermée coûte 1 PA supplémentaire.
 */
export function computeMarineDistanceField(state: BoardState): DistanceField {
  const { cols, rows } = state;
  const cost = new Float64Array(cols * rows).fill(UNREACHABLE);
  const maxCost = cols * rows * 2 + 2;
  const buckets: number[][] = [];
  const push = (idx: number, c: number) => {
    (buckets[c] ??= []).push(idx);
  };

  for (const m of state.marines) {
    if (!m.alive || !inBounds(state, m.x, m.y)) continue;
    const idx = m.y * cols + m.x;
    cost[idx] = 0;
    push(idx, 0);
  }

  for (let c = 0; c <= maxCost && c < buckets.length; c++) {
    const bucket = buckets[c];
    if (!bucket) continue;
    for (let i = 0; i < bucket.length; i++) {
      const idx = bucket[i];
      if (cost[idx] < c) continue;
      const x = idx % cols;
      const y = (idx - x) / cols;
      for (const n of getStepNeighbors(state, x, y, true)) {
        const nc = c + RULES.stealerCosts.step + (n.door ? RULES.stealerCosts.door : 0);
        const nIdx = n.y * cols + n.x;
        if (nc < cost[nIdx]) {
          cost[nIdx] = nc;
          push(nIdx, nc);
        }
      }
    }
  }

  return { cols, rows, cost };
}

/** Terminators vivants ayant la case en ligne de vue (Alerte : portée 12, arme prête). */
export function countWatchers(
  state: BoardState,
  x: number,
  y: number,
  overwatchOnly: boolean,
): number {
  let n = 0;
  for (const m of state.marines) {
    if (!m.alive) continue;
    if (overwatchOnly && (!m.overwatch || m.jammed)) continue;
    const range = overwatchOnly ? RULES.overwatchRange : RULES.bolterRange;
    if (hasLineOfSight(state, m.x, m.y, m.dir, x, y, range)) n++;
  }
  return n;
}

/** Une case est adjacente (diagonales comprises, ou par échelle) à un Terminator vivant. */
export function isAdjacentToMarine(state: BoardState, x: number, y: number): boolean {
  const ladder = getLadderPartner(state, x, y);
  return state.marines.some(
    (m) =>
      m.alive &&
      (chebyshev(m.x, m.y, x, y) <= 1 || (ladder !== null && ladder.x === m.x && ladder.y === m.y)),
  );
}

/** Première action concrète d'un plan d'activation. */
export type AiStep =
  | { kind: 'MOVE'; x: number; y: number; dir: Direction; cost: number }
  | { kind: 'TURN'; dir: Direction; cost: number }
  | { kind: 'DOOR'; tx: number; ty: number; dir: Direction; cost: number };

export interface ReachNode {
  x: number;
  y: number;
  /** Orientation à l'arrivée (sans objet pour un Blip). */
  dir: Direction;
  /** PA dépensés pour atteindre la case (ouvertures de portes et pivots compris). */
  ap: number;
  /** Nombre cumulé de tirs d'Alerte encaissés sur le trajet. */
  exposure: number;
  /** Nombre de cases en flammes traversées sur le trajet (risque 2+ par case hors Alpha). */
  fireSteps?: number;
  /** Première action du trajet (null pour la position de départ). */
  firstStep: AiStep | null;
}

/** Coût d'un pas de `(dx, dy)` pour une figurine orientée `dir` : avant/côté 1 PA, arrière 2 PA. */
export function stealerStepCost(dir: Direction, dx: number, dy: number): number {
  const dot = DIR_DX[dir] * dx + DIR_DY[dir] * dy;
  return dot < 0 ? RULES.stealerCosts.back : RULES.stealerCosts.step;
}

function exposureCounter(state: BoardState, enabled: boolean) {
  const memo = new Map<number, number>();
  return (x: number, y: number): number => {
    if (!enabled) return 0;
    const idx = y * state.cols + x;
    let v = memo.get(idx);
    if (v === undefined) {
      v = countWatchers(state, x, y, true);
      memo.set(idx, v);
    }
    return v;
  };
}

/**
 * Énumère toutes les positions `(case, orientation)` atteignables par un Genestealer avec
 * `apBudget` PA, en conservant pour chacune le chemin le moins exposé aux tirs d'Alerte.
 */
export function computeStealerReach(
  state: BoardState,
  start: Point & { dir: Direction },
  apBudget: number,
  trackExposure = true,
): ReachNode[] {
  const { cols } = state;
  const exposureAt = exposureCounter(state, trackExposure);
  const best: Map<number, ReachNode>[] = Array.from({ length: apBudget + 1 }, () => new Map());
  const keyOf = (x: number, y: number, d: Direction) => (y * cols + x) * 4 + d;
  best[0].set(keyOf(start.x, start.y, start.dir), {
    x: start.x,
    y: start.y,
    dir: start.dir,
    ap: 0,
    exposure: 0,
    fireSteps: 0,
    firstStep: null,
  });

  const hazardCost = (n: ReachNode) => n.exposure + (n.fireSteps ?? 0) * 5;
  const offer = (node: ReachNode) => {
    if (node.ap > apBudget) return;
    const k = keyOf(node.x, node.y, node.dir);
    const prev = best[node.ap].get(k);
    if (!prev || hazardCost(node) < hazardCost(prev)) best[node.ap].set(k, node);
  };

  for (let a = 0; a <= apBudget; a++) {
    for (const node of [...best[a].values()]) {
      // Pivots sur place (90° ou 180°) : 1 PA, déclenche l'Alerte comme toute action.
      for (const delta of [1, 2, 3] as const) {
        const nd = ((node.dir + delta) % 4) as Direction;
        const cost = RULES.stealerCosts.turn;
        offer({
          x: node.x,
          y: node.y,
          dir: nd,
          ap: a + cost,
          exposure: node.exposure + exposureAt(node.x, node.y),
          fireSteps: node.fireSteps ?? 0,
          firstStep: node.firstStep ?? { kind: 'TURN', dir: nd, cost },
        });
      }

      for (const n of getStepNeighbors(state, node.x, node.y, true)) {
        if (n.x === start.x && n.y === start.y) continue;
        if (isOccupied(state, n.x, n.y)) continue;
        const dx = n.x - node.x;
        const dy = n.y - node.y;
        const ladder = Math.abs(dx) > 1 || Math.abs(dy) > 1;
        let cost = ladder ? RULES.stealerCosts.step : stealerStepCost(node.dir, dx, dy);
        let exposure = node.exposure + exposureAt(n.x, n.y);
        const fireSteps = (node.fireSteps ?? 0) + (state.fireTiles[`${n.x},${n.y}`] ? 1 : 0);
        let first: AiStep | null = node.firstStep;
        if (n.door) {
          // Une porte s'ouvre seulement si elle est devant le Genestealer.
          if (getDirBetween(node.x, node.y, n.x, n.y) !== node.dir) continue;
          cost = RULES.stealerCosts.door + RULES.stealerCosts.step;
          exposure += exposureAt(node.x, node.y);
          first ??= { kind: 'DOOR', tx: n.x, ty: n.y, dir: node.dir, cost: RULES.stealerCosts.door };
        }
        // Pivot gratuit de 90° pendant le déplacement.
        for (const delta of [0, 1, 3] as const) {
          const nd = ((node.dir + delta) % 4) as Direction;
          offer({
            x: n.x,
            y: n.y,
            dir: nd,
            ap: a + cost,
            exposure,
            fireSteps,
            firstStep: first ?? { kind: 'MOVE', x: n.x, y: n.y, dir: nd, cost },
          });
        }
      }
    }
  }

  const out: ReachNode[] = [];
  for (const level of best) out.push(...level.values());
  return out;
}

/**
 * Portée d'un Blip : déplacement omnidirectionnel à 1 PA par case (porte 1 PA), sans jamais
 * entrer dans la ligne de vue d'un Terminator ni sur une case qui lui est adjacente.
 */
export function computeBlipReach(state: BoardState, start: Point, apBudget: number): ReachNode[] {
  const { cols } = state;
  const visibleMemo = new Map<number, boolean>();
  const forbidden = (x: number, y: number): boolean => {
    const idx = y * cols + x;
    let v = visibleMemo.get(idx);
    if (v === undefined) {
      v =
        Boolean(state.fireTiles[`${x},${y}`]) ||
        isAdjacentToMarine(state, x, y) ||
        countWatchers(state, x, y, false) > 0;
      visibleMemo.set(idx, v);
    }
    return v;
  };

  const dist = new Map<number, ReachNode>();
  const startNode: ReachNode = { x: start.x, y: start.y, dir: 0, ap: 0, exposure: 0, firstStep: null };
  dist.set(start.y * cols + start.x, startNode);
  const buckets: ReachNode[][] = Array.from({ length: apBudget + 1 }, () => []);
  buckets[0].push(startNode);

  for (let a = 0; a <= apBudget; a++) {
    for (const node of buckets[a]) {
      if (dist.get(node.y * cols + node.x) !== node) continue;
      for (const n of getStepNeighbors(state, node.x, node.y, true)) {
        if (isOccupied(state, n.x, n.y) || forbidden(n.x, n.y)) continue;
        const cost = RULES.stealerCosts.step + (n.door ? RULES.stealerCosts.door : 0);
        const na = a + cost;
        if (na > apBudget) continue;
        const idx = n.y * cols + n.x;
        const prev = dist.get(idx);
        if (prev && prev.ap <= na) continue;
        const dir = getDirBetween(node.x, node.y, n.x, n.y);
        const first: AiStep =
          node.firstStep ??
          (n.door
            ? { kind: 'DOOR', tx: n.x, ty: n.y, dir, cost: RULES.stealerCosts.door }
            : { kind: 'MOVE', x: n.x, y: n.y, dir, cost: RULES.stealerCosts.step });
        const next: ReachNode = { x: n.x, y: n.y, dir, ap: na, exposure: 0, firstStep: first };
        dist.set(idx, next);
        buckets[na].push(next);
      }
    }
  }
  return [...dist.values()];
}

export type StealerPlan =
  | { kind: 'ATTACK'; marineId: string; node: ReachNode; score: number }
  | { kind: 'MOVE'; node: ReachNode; score: number }
  | { kind: 'WAIT'; score: number };

export interface PlanContext {
  field: DistanceField;
  /** Destination retenue au pas précédent (stabilise la trajectoire). */
  previousTarget?: Point | null;
  /** Mode assaut : l'unité accepte de traverser les lignes de tir. */
  aggressive?: boolean;
  /** L'unité est le Genestealer Alpha. */
  broodlord?: boolean;
}

/**
 * Valeur espérée d'une suite de `attacks` assauts contre `marine` depuis `from` (orientation
 * `dir`, le Terminator directement devant) : chaque assaut peut tuer, échouer ou coûter la vie.
 */
export function attackValue(
  state: BoardState,
  from: Point & { dir: Direction },
  marine: Marine,
  attacks: number,
  broodlord: boolean,
): number {
  const odds = getMeleeOdds({
    marine,
    marineAttacks: false,
    marineFront: isDirectlyInFront(state, marine.x, marine.y, marine.dir, from.x, from.y),
    stealerFront: true,
    broodlord,
  });
  const pKill = odds.lose / 100;
  const pDie = odds.win / 100;
  let alive = 1;
  let kill = 0;
  let death = 0;
  for (let i = 0; i < attacks; i++) {
    kill += alive * pKill;
    death += alive * pDie;
    alive *= 1 - pKill - pDie;
  }
  return AI_WEIGHTS.kill * kill - AI_WEIGHTS.death * death;
}

/** Attaque possible depuis le nœud : Terminator directement devant, coût (porte comprise). */
function attackFromNode(
  state: BoardState,
  node: ReachNode,
): { marine: Marine; cost: number } | null {
  const tiles: Point[] = [{ x: node.x + DIR_DX[node.dir], y: node.y + DIR_DY[node.dir] }];
  const ladder = getLadderPartner(state, node.x, node.y);
  if (ladder) tiles.push(ladder);
  for (const t of tiles) {
    const marine = state.marines.find((m) => m.alive && m.x === t.x && m.y === t.y);
    if (!marine) continue;
    const door = isDoorClosedBetween(state, node.x, node.y, t.x, t.y);
    if (door) {
      const doorKey = getEdgeKey(node.x, node.y, t.x, t.y);
      if (state.doors[doorKey] && isDoorGroupAdjacentToFire(state, doorKey)) continue;
    }
    return { marine, cost: RULES.stealerCosts.attack + (door ? RULES.stealerCosts.door : 0) };
  }
  return null;
}

/**
 * Choisit la meilleure action d'un Genestealer disposant de `ap` PA depuis `from`.
 * Retourne l'attaque à mener (éventuellement après déplacement), le déplacement
 * d'approche/embuscade, ou l'attente sur place.
 */
export function planStealer(
  state: BoardState,
  from: Point & { dir?: Direction },
  ap: number,
  ctx: PlanContext,
): StealerPlan {
  const aggressive = Boolean(ctx.aggressive);
  const expW = aggressive ? AI_WEIGHTS.exposureAggressive : AI_WEIGHTS.exposureCautious;
  const endW = aggressive ? AI_WEIGHTS.endWatchedAggressive : AI_WEIGHTS.endWatchedCautious;
  const startDir = from.dir ?? facingTowardMarines(state, from, ctx.field) ?? 2;
  const nodes = computeStealerReach(state, { x: from.x, y: from.y, dir: startDir }, ap);

  let bestAttack: Extract<StealerPlan, { kind: 'ATTACK' }> | null = null;
  let bestMove: { node: ReachNode; score: number } | null = null;
  const prev = ctx.previousTarget;
  const watchersMemo = new Map<number, number>();
  const watchersAt = (x: number, y: number): number => {
    const idx = y * state.cols + x;
    let v = watchersMemo.get(idx);
    if (v === undefined) {
      v = countWatchers(state, x, y, false);
      watchersMemo.set(idx, v);
    }
    return v;
  };

  for (const node of nodes) {
    const remaining = ap - node.ap;
    const keep = prev && prev.x === node.x && prev.y === node.y ? AI_WEIGHTS.keepTarget : 0;
    const fireSteps = ctx.broodlord ? 0 : (node.fireSteps ?? 0);
    const fireSurvival = fireSteps > 0 ? (1 / 6) ** fireSteps : 1;
    const firePenalty = fireSteps > 0 ? AI_WEIGHTS.death * (1 - fireSurvival) : 0;

    const atk = attackFromNode(state, node);
    if (atk && remaining >= atk.cost) {
      const attacks = 1 + Math.floor((remaining - atk.cost) / RULES.stealerCosts.attack);
      const score =
        attackValue(state, node, atk.marine, attacks, Boolean(ctx.broodlord)) * fireSurvival -
        firePenalty -
        node.exposure * expW -
        node.ap * 0.5 +
        keep;
      if (!bestAttack || score > bestAttack.score) {
        bestAttack = { kind: 'ATTACK', marineId: atk.marine.id, node, score };
      }
    }

    const dist = fieldAt(ctx.field, node.x, node.y);
    if (dist === UNREACHABLE) continue;
    const watchers = watchersAt(node.x, node.y);
    const ambush = watchers === 0 && dist <= RULES.stealerAp + 1 ? AI_WEIGHTS.ambush : 0;
    const score =
      -AI_WEIGHTS.distance * dist -
      firePenalty -
      node.exposure * expW -
      watchers * endW +
      ambush -
      node.ap * 0.1 +
      keep;
    if (!bestMove || score > bestMove.score) bestMove = { node, score };
  }

  if (bestAttack && (!bestMove || bestAttack.score >= bestMove.score)) return bestAttack;
  if (!bestMove || !bestMove.node.firstStep) return { kind: 'WAIT', score: bestMove?.score ?? 0 };
  return { kind: 'MOVE', node: bestMove.node, score: bestMove.score };
}

export type BlipPlan = { kind: 'MOVE'; node: ReachNode } | { kind: 'WAIT' };

/**
 * Déplacement d'un Blip : il progresse vers les Terminators sans jamais entrer dans leur
 * ligne de vue ni sur une case adjacente, et s'arrête au plus près (embuscade) quand la
 * route est surveillée.
 */
export function planBlipMove(
  state: BoardState,
  from: Point,
  ap: number,
  ctx: PlanContext,
): BlipPlan {
  const nodes = computeBlipReach(state, from, ap);
  let best: { node: ReachNode; score: number } | null = null;
  const prev = ctx.previousTarget;
  for (const node of nodes) {
    const dist = fieldAt(ctx.field, node.x, node.y);
    if (dist === UNREACHABLE) continue;
    const keep = prev && prev.x === node.x && prev.y === node.y ? AI_WEIGHTS.keepTarget : 0;
    const score = -AI_WEIGHTS.distance * dist - node.ap * 0.1 + keep;
    if (!best || score > best.score) best = { node, score };
  }
  if (!best || !best.node.firstStep) return { kind: 'WAIT' };
  return { kind: 'MOVE', node: best.node };
}

/** Une case est interdite à un Blip (feu, ligne de vue ou contact d'un Terminator). */
export function isBlipForbiddenTile(state: BoardState, x: number, y: number): boolean {
  return (
    Boolean(state.fireTiles[`${x},${y}`]) ||
    isAdjacentToMarine(state, x, y) ||
    countWatchers(state, x, y, false) > 0
  );
}

/**
 * Orientation d'une unité xenos « vers l'ennemi » : direction du pas qui fait le plus
 * baisser le champ de distance, à défaut direction géométrique du Terminator le plus proche.
 */
export function facingTowardMarines(
  state: BoardState,
  from: Point,
  field?: DistanceField,
): Direction | null {
  const f = field ?? computeMarineDistanceField(state);
  let bestDir: Direction | null = null;
  let bestCost = fieldAt(f, from.x, from.y);
  for (let d = 0; d < 4; d++) {
    const nx = from.x + DIR_DX[d];
    const ny = from.y + DIR_DY[d];
    if (!isWalkableTile(state, nx, ny)) continue;
    const c =
      fieldAt(f, nx, ny) +
      (isDoorClosedBetween(state, from.x, from.y, nx, ny) ? RULES.stealerCosts.door : 0);
    if (c < bestCost) {
      bestCost = c;
      bestDir = d as Direction;
    }
  }
  // Un Terminator au contact : lui faire face directement.
  for (const m of state.marines) {
    if (m.alive && Math.abs(m.x - from.x) + Math.abs(m.y - from.y) === 1) {
      return getDirBetween(from.x, from.y, m.x, m.y);
    }
  }
  if (bestDir !== null) return bestDir;

  let nearest: Marine | null = null;
  let nd = Infinity;
  for (const m of state.marines) {
    if (!m.alive) continue;
    const dd = Math.abs(m.x - from.x) + Math.abs(m.y - from.y);
    if (dd < nd) {
      nd = dd;
      nearest = m;
    }
  }
  return nearest ? getDirBetween(from.x, from.y, nearest.x, nearest.y) : null;
}

/** Le Terminator a une arme capable de tirer en Alerte (pour l'IA et l'UI). */
export function canOverwatchShoot(m: Marine): boolean {
  const w = getRangedWeapon(m);
  return (w === 'STORM_BOLTER' || (w === 'ASSAULT_CANNON' && m.ammo > 0)) && m.overwatch && !m.jammed;
}
