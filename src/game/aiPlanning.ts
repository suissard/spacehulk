/**
 * Planification tactique de l'IA Genestealer (fonctions pures, sans effet de bord).
 *
 * L'IA repose sur trois briques :
 *  1. un **champ de distance** (coût en PA jusqu'au Terminator le plus proche, portes
 *     fermées comprises, figurines ignorées) qui donne une direction globale fiable même
 *     quand un couloir est momentanément encombré ;
 *  2. une **portée d'activation** (programmation dynamique sur `(case, PA dépensés)`) qui
 *     énumère toutes les cases atteignables ce tour-ci, avec l'exposition cumulée aux tirs
 *     d'Alerte le long du meilleur chemin ;
 *  3. une **évaluation** de chaque destination (attaque de flanc, attaque frontale,
 *     approche, embuscade hors ligne de vue) qui choisit le premier pas à jouer.
 *
 * Le moteur (`ai.ts`) replanifie à chaque pas : l'IA réagit donc aux portes ouvertes,
 * aux enrayages et aux pertes subies pendant l'activation.
 */
import {
  DIR_DX,
  DIR_DY,
  getDirBetween,
  inBounds,
  isDoorClosedBetween,
  isOccupied,
  isWalkableTile,
} from './board';
import { hasLineOfSight } from './pathfinding';
import { RULES } from './rules';
import type { Direction, GameState, Marine, Point } from './types';

export const UNREACHABLE = Number.POSITIVE_INFINITY;

/** Nombre de tours d'attente au-delà duquel une unité xenos passe en mode « assaut ». */
export const AI_PATIENCE_TURNS = 2;

/** Poids de l'évaluation tactique (voir `docs/ai-strategies.md`). */
export const AI_WEIGHTS = {
  /** Attaque de flanc/dos sur un Terminator sans Garde : mise à mort automatique. */
  flankAttack: 1000,
  /** Attaque frontale (ou sur Terminator en Garde) : jet 3 dés contre 1. */
  frontAttack: 300,
  /** Bonus par attaque supplémentaire possible avec les PA restants (attaque frontale). */
  extraAttack: 20,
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
>;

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
 * Dijkstra multi-sources depuis tous les Terminators vivants. Les figurines sont ignorées
 * (elles bougent), les flammes bloquent, une porte fermée coûte 1 PA supplémentaire.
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
      for (let d = 0; d < 4; d++) {
        const nx = x + DIR_DX[d];
        const ny = y + DIR_DY[d];
        if (!isWalkableTile(state, nx, ny)) continue;
        const nc =
          c +
          RULES.stealerCosts.step +
          (isDoorClosedBetween(state, x, y, nx, ny) ? RULES.stealerCosts.door : 0);
        const nIdx = ny * cols + nx;
        if (nc < cost[nIdx]) {
          cost[nIdx] = nc;
          push(nIdx, nc);
        }
      }
    }
  }

  return { cols, rows, cost };
}

/** Terminators vivants ayant la case en ligne de vue (portée du Fulgurant). */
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
    if (hasLineOfSight(state, m.x, m.y, m.dir, x, y, RULES.bolterRange)) n++;
  }
  return n;
}

export interface ReachNode {
  x: number;
  y: number;
  /** PA dépensés pour atteindre la case (ouvertures de portes comprises). */
  ap: number;
  /** Nombre cumulé de tirs d'Alerte encaissés sur le trajet. */
  exposure: number;
  /** Première case du trajet (null pour la case de départ). */
  firstStep: Point | null;
}

export interface ReachOptions {
  /** Les Blips ne peuvent pas entrer dans la ligne de vue d'un Terminator. */
  forbidWatched: boolean;
  /** Compter l'exposition aux tirs d'Alerte (Genestealers révélés uniquement). */
  trackExposure: boolean;
}

/**
 * Énumère toutes les destinations atteignables avec `apBudget` PA. Pour chaque couple
 * `(case, PA dépensés)`, conserve le chemin le moins exposé aux tirs d'Alerte.
 */
export function computeActivationReach(
  state: BoardState,
  start: Point,
  apBudget: number,
  opts: ReachOptions,
): ReachNode[] {
  const { cols } = state;
  const watchMemo = new Map<number, number>();
  const exposureAt = (x: number, y: number): number => {
    if (!opts.trackExposure) return 0;
    const idx = y * cols + x;
    let v = watchMemo.get(idx);
    if (v === undefined) {
      v = countWatchers(state, x, y, true);
      watchMemo.set(idx, v);
    }
    return v;
  };
  const visibleMemo = new Map<number, boolean>();
  const isVisible = (x: number, y: number): boolean => {
    const idx = y * cols + x;
    let v = visibleMemo.get(idx);
    if (v === undefined) {
      v = countWatchers(state, x, y, false) > 0;
      visibleMemo.set(idx, v);
    }
    return v;
  };

  // best[ap] : Map<idxCase, ReachNode>
  const best: Map<number, ReachNode>[] = Array.from({ length: apBudget + 1 }, () => new Map());
  best[0].set(start.y * cols + start.x, {
    x: start.x,
    y: start.y,
    ap: 0,
    exposure: 0,
    firstStep: null,
  });

  for (let a = 0; a <= apBudget; a++) {
    for (const node of best[a].values()) {
      for (let d = 0; d < 4; d++) {
        const nx = node.x + DIR_DX[d];
        const ny = node.y + DIR_DY[d];
        if (!isWalkableTile(state, nx, ny)) continue;
        if (nx === start.x && ny === start.y) continue;
        if (isOccupied(state, nx, ny)) continue;
        if (opts.forbidWatched && isVisible(nx, ny)) continue;

        const doorClosed = isDoorClosedBetween(state, node.x, node.y, nx, ny);
        const na = a + RULES.stealerCosts.step + (doorClosed ? RULES.stealerCosts.door : 0);
        if (na > apBudget) continue;
        // Ouvrir une porte déclenche aussi les tirs d'Alerte sur la case courante.
        const ne =
          node.exposure + exposureAt(nx, ny) + (doorClosed ? exposureAt(node.x, node.y) : 0);
        const nIdx = ny * cols + nx;
        const prev = best[na].get(nIdx);
        if (!prev || ne < prev.exposure) {
          best[na].set(nIdx, {
            x: nx,
            y: ny,
            ap: na,
            exposure: ne,
            firstStep: node.firstStep ?? { x: nx, y: ny },
          });
        }
      }
    }
  }

  const out: ReachNode[] = [];
  for (const level of best) out.push(...level.values());
  return out;
}

export type StealerPlan =
  | { kind: 'ATTACK'; marineId: string; node: ReachNode; flank: boolean; score: number }
  | { kind: 'MOVE'; node: ReachNode; score: number }
  | { kind: 'WAIT'; score: number };

export interface PlanContext {
  field: DistanceField;
  /** Destination retenue au pas précédent (stabilise la trajectoire). */
  previousTarget?: Point | null;
  /** Mode assaut : l'unité accepte de traverser les lignes de tir. */
  aggressive?: boolean;
}

/** Attaque possible depuis `tile` sur `marine` : coût (porte comprise) et caractère de flanc. */
function attackFrom(
  state: BoardState,
  tile: Point,
  marine: Marine,
): { cost: number; flank: boolean } | null {
  if (Math.abs(marine.x - tile.x) + Math.abs(marine.y - tile.y) !== 1) return null;
  const cost =
    RULES.stealerCosts.attack +
    (isDoorClosedBetween(state, tile.x, tile.y, marine.x, marine.y) ? RULES.stealerCosts.door : 0);
  const attackDir = getDirBetween(marine.x, marine.y, tile.x, tile.y);
  return { cost, flank: attackDir !== marine.dir && !marine.guard };
}

/**
 * Choisit la meilleure action d'un Genestealer disposant de `ap` PA depuis `from`.
 * Retourne l'attaque à mener (éventuellement après déplacement), le déplacement
 * d'approche/embuscade, ou l'attente sur place.
 */
export function planStealer(
  state: BoardState,
  from: Point,
  ap: number,
  ctx: PlanContext,
): StealerPlan {
  const aggressive = Boolean(ctx.aggressive);
  const expW = aggressive ? AI_WEIGHTS.exposureAggressive : AI_WEIGHTS.exposureCautious;
  const endW = aggressive ? AI_WEIGHTS.endWatchedAggressive : AI_WEIGHTS.endWatchedCautious;
  const nodes = computeActivationReach(state, from, ap, {
    forbidWatched: false,
    trackExposure: true,
  });
  const marines = state.marines.filter((m) => m.alive);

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

    for (const m of marines) {
      const atk = attackFrom(state, node, m);
      if (!atk || remaining < atk.cost) continue;
      const attacks = 1 + Math.floor((remaining - atk.cost) / RULES.stealerCosts.attack);
      const base = atk.flank
        ? AI_WEIGHTS.flankAttack
        : AI_WEIGHTS.frontAttack + AI_WEIGHTS.extraAttack * (attacks - 1);
      const score = base - node.exposure * expW - node.ap * 0.5 + keep;
      if (!bestAttack || score > bestAttack.score) {
        bestAttack = { kind: 'ATTACK', marineId: m.id, node, flank: atk.flank, score };
      }
    }

    const dist = fieldAt(ctx.field, node.x, node.y);
    if (dist === UNREACHABLE) continue;
    const watchers = watchersAt(node.x, node.y);
    const ambush = watchers === 0 && dist <= RULES.stealerAp + 1 ? AI_WEIGHTS.ambush : 0;
    const score =
      -AI_WEIGHTS.distance * dist -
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
 * Déplacement d'un Blip : il progresse vers les Terminators sans jamais entrer dans
 * leur ligne de vue, et s'arrête au plus près (embuscade) quand la route est surveillée.
 */
export function planBlipMove(
  state: BoardState,
  from: Point,
  ap: number,
  ctx: PlanContext,
): BlipPlan {
  const nodes = computeActivationReach(state, from, ap, {
    forbidWatched: true,
    trackExposure: false,
  });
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
