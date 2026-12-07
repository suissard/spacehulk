import { getActionCost } from './actions';
import {
  DIR_DX,
  DIR_DY,
  getDoorBetween,
  getLadderPartner,
  getSpendableAp,
  getUnitAt,
  inBounds,
  isFireTile,
  isWalkableTile,
} from './board';
import { getEnemyProfile } from './enemyProfile';
import {
  canSalvagerCrossAlly,
  canSalvagerTransitTo,
  getGrapplingSpored,
  getSalvagerMoveOptions,
} from './pathfinding';
import type { Direction, GameState, MoveType, Point, Salvager } from './types';

/** Plafond de coût en PA exploré pour estimer un chemin même au-delà du budget courant. */
const MAX_SEARCH_AP = 24;

export type PlannedMoveStep =
  | { kind: 'TURN'; deltaDir: -1 | 1; dir: Direction; x: number; y: number; cost: number }
  | {
      kind: 'MOVE';
      moveType: MoveType;
      dir: Direction;
      fromX: number;
      fromY: number;
      x: number;
      y: number;
      cost: number;
    };

export interface MovePreviewResult {
  /** Case visée. */
  target: Point;
  /** Vrai si le déplacement est autorisé avec le budget actuel. */
  possible: boolean;
  /** Coût exact en PA calculé avec la même table que le moteur (`null` si aucun chemin physique). */
  cost: number | null;
  /** Budget disponible (PA du Ferrailleur ou PC en réaction). */
  budget: number;
  /** Suite d'étapes (pivots + pas) à exécuter séquentiellement. */
  steps: PlannedMoveStep[];
  /** Cases traversées (départ exclu, destination incluse) pour l'affichage et l'animation. */
  tiles: Point[];
  /** Raison explicite du refus lorsque `possible === false`. */
  reason: string | null;
  /** Vrai si le trajet traverse au moins une case en feu. */
  crossesFire: boolean;
  /** Vrai si la destination est déjà un pas adjacent immédiat (`getSalvagerMoveOptions`). */
  isImmediateAdjacentStep: boolean;
  /** Vrai si la case visée est celle du Ferrailleur lui-même. */
  isSelf?: boolean;
}

const DIRECTIONAL_MOVES: readonly MoveType[] = ['FWD', 'DIAG_L', 'DIAG_R', 'BACK', 'BACK_L', 'BACK_R'];

function stepDeltaForMove(dir: Direction, moveType: MoveType): [number, number] {
  const fdx = DIR_DX[dir];
  const fdy = DIR_DY[dir];
  const ldx = DIR_DX[(dir + 3) % 4];
  const ldy = DIR_DY[(dir + 3) % 4];
  const rdx = DIR_DX[(dir + 1) % 4];
  const rdy = DIR_DY[(dir + 1) % 4];
  switch (moveType) {
    case 'FWD':
      return [fdx, fdy];
    case 'DIAG_L':
      return [fdx + ldx, fdy + ldy];
    case 'DIAG_R':
      return [fdx + rdx, fdy + rdy];
    case 'BACK':
      return [-fdx, -fdy];
    case 'BACK_L':
      return [-fdx + ldx, -fdy + ldy];
    case 'BACK_R':
      return [-fdx + rdx, -fdy + rdy];
    case 'LADDER':
      return [0, 0];
  }
}

interface SearchNode {
  ap: number;
  fire: number;
  actions: number;
  backCount: number;
  prevIdx: number;
  step: PlannedMoveStep | null;
}

function isBetterNode(
  ap: number,
  fire: number,
  actions: number,
  backCount: number,
  cur: SearchNode | undefined,
): boolean {
  if (!cur) return true;
  if (ap !== cur.ap) return ap < cur.ap;
  if (fire !== cur.fire) return fire < cur.fire;
  if (actions !== cur.actions) return actions < cur.actions;
  return backCount < cur.backCount;
}

function formatUnitOccupantReason(state: GameState, x: number, y: number): string {
  const occ = getUnitAt(state, x, y);
  if (!occ) return 'Case occupée.';
  if (occ.type === 'SALVAGER') return `Case occupée par ${occ.unit.name}.`;
  if (occ.type === 'SPORED') return `Case occupée par ${getEnemyProfile(occ.unit).indefinite}.`;
  return 'Case occupée par un Écho spore.';
}

function formatInsufficientApReason(
  state: Pick<GameState, 'reaction'>,
  salvager: Pick<Salvager, 'name'>,
  cost: number,
  budget: number,
): string {
  const unit = state.reaction ? 'PC' : 'PA';
  return `Pas assez de ${unit} (${cost} ${unit} requis, ${salvager.name} : ${budget} ${unit}).`;
}

/**
 * Diagnostique pourquoi `(tx, ty)` est physiquement inaccessible même sans limite de PA :
 * recherche un chemin en autorisant à traverser portes fermées/soudées et unités pour
 * identifier l'obstacle exact le long de l'itinéraire.
 */
function diagnoseUnreachableReason(
  state: GameState,
  salvager: Salvager,
  tx: number,
  ty: number,
): string {
  if (getGrapplingSpored(state, salvager)) {
    const backDx = -DIR_DX[salvager.dir];
    const backDy = -DIR_DY[salvager.dir];
    if (Math.sign(tx - salvager.x) === backDx && Math.sign(ty - salvager.y) === backDy) {
      const grappler = getGrapplingSpored(state, salvager)!;
      return `Agrippé par ${getEnemyProfile(grappler).definite} : impossible de reculer.`;
    }
  }

  const cols = state.cols;
  const rows = state.rows;
  const key = (x: number, y: number) => y * cols + x;
  const parent = new Int32Array(cols * rows).fill(-1);
  const startKey = key(salvager.x, salvager.y);
  const targetKey = key(tx, ty);
  parent[startKey] = startKey;
  const queue: number[] = [startKey];

  let found = false;
  for (let h = 0; h < queue.length; h++) {
    const cur = queue[h];
    if (cur === targetKey) {
      found = true;
      break;
    }
    const cx = cur % cols;
    const cy = (cur - cx) / cols;
    const neighbors: Point[] = [
      { x: cx + 1, y: cy },
      { x: cx - 1, y: cy },
      { x: cx, y: cy + 1 },
      { x: cx, y: cy - 1 },
    ];
    const ladder = getLadderPartner(state, cx, cy);
    if (ladder) neighbors.push(ladder);

    for (const n of neighbors) {
      if (!isWalkableTile(state, n.x, n.y)) continue;
      const nk = key(n.x, n.y);
      if (parent[nk] !== -1) continue;
      parent[nk] = cur;
      queue.push(nk);
    }
  }

  if (!found) {
    return 'Passage bloqué (cloison ou barrière infranchissable).';
  }

  // Remonter le chemin topologique pour trouver le premier blocage réel
  const chain: Point[] = [];
  let k = targetKey;
  while (k !== startKey) {
    const x = k % cols;
    const y = (k - x) / cols;
    chain.push({ x, y });
    k = parent[k];
  }
  chain.push({ x: salvager.x, y: salvager.y });
  chain.reverse();

  let sawClosedDoor = false;
  let sawWeldedDoor = false;
  let sawOccupied = false;
  for (let i = 0; i < chain.length - 1; i++) {
    const a = chain[i];
    const b = chain[i + 1];
    const door = getDoorBetween(state, a.x, a.y, b.x, b.y);
    if (door && !door.open && !door.destroyed) {
      if (door.welded) sawWeldedDoor = true;
      else sawClosedDoor = true;
    }
    if (getUnitAt(state, b.x, b.y)) sawOccupied = true;
  }

  if (sawWeldedDoor && !sawClosedDoor) {
    return 'Passage bloqué par un sas soudé.';
  }
  if (sawClosedDoor) {
    return `Passage bloqué par un sas fermé — ouvrez-le d’abord (${getActionCost('DOOR')} PA).`;
  }
  if (sawOccupied) {
    return 'Passage bloqué par une unité.';
  }
  return 'Chemin bloqué (cloison ou passage inaccessible).';
}

/**
 * Planifie le déplacement optimal d'un Ferrailleur vers `(tx, ty)` en réutilisant
 * exactement les coûts (`getActionCost`) et contraintes (`canSalvagerTransitTo`, agrippement,
 * échelles) du moteur. Un allié en armure standard ou plus légère peut être traversé, sans
 * s'arrêter sur sa case. Source unique de vérité pour la prévisualisation et `MOVE_TO_TILE`.
 */
export function planSalvagerMove(
  state: GameState,
  salvager: Salvager | null,
  tx: number,
  ty: number,
): MovePreviewResult {
  const target = { x: tx, y: ty };
  const budget = salvager ? getSpendableAp(state, salvager) : 0;
  const emptyFail = (reason: string | null, extras: Partial<MovePreviewResult> = {}): MovePreviewResult => ({
    target,
    possible: false,
    cost: null,
    budget,
    steps: [],
    tiles: [],
    reason,
    crossesFire: false,
    isImmediateAdjacentStep: false,
    ...extras,
  });

  if (!salvager || !salvager.alive) {
    return emptyFail('Aucun Ferrailleur actif.');
  }
  if (!inBounds(state, tx, ty)) {
    return emptyFail('Case hors carte.');
  }
  if (tx === salvager.x && ty === salvager.y) {
    return emptyFail(null, { isSelf: true });
  }
  if (state.grid[ty][tx] === 0) {
    return emptyFail('Cloison infranchissable.');
  }
  if (state.barrierTiles?.[`${tx},${ty}`]) {
    return emptyFail('Barrière CEM infranchissable.');
  }
  if (getUnitAt(state, tx, ty)) {
    return emptyFail(formatUnitOccupantReason(state, tx, ty), { tiles: [target] });
  }

  // Cas rapide : pas adjacent déjà validable dans `getSalvagerMoveOptions`
  const immediateOpt = getSalvagerMoveOptions(state, salvager).find(
    (o) => o.x === tx && o.y === ty,
  );
  if (immediateOpt) {
    const step: PlannedMoveStep = {
      kind: 'MOVE',
      moveType: immediateOpt.type,
      dir: salvager.dir,
      fromX: salvager.x,
      fromY: salvager.y,
      x: immediateOpt.x,
      y: immediateOpt.y,
      cost: immediateOpt.cost,
    };
    return {
      target,
      possible: true,
      cost: immediateOpt.cost,
      budget,
      steps: [step],
      tiles: [{ x: immediateOpt.x, y: immediateOpt.y }],
      reason: null,
      crossesFire: isFireTile(state, immediateOpt.x, immediateOpt.y),
      isImmediateAdjacentStep: true,
    };
  }

  const cols = state.cols;
  const rows = state.rows;
  const totalStates = cols * rows * 4;
  const idxOf = (x: number, y: number, d: Direction) => (y * cols + x) * 4 + d;
  const nodes: (SearchNode | undefined)[] = new Array(totalStates);
  const buckets: number[][] = Array.from({ length: MAX_SEARCH_AP + 1 }, () => []);

  const startIdx = idxOf(salvager.x, salvager.y, salvager.dir);
  nodes[startIdx] = { ap: 0, fire: 0, actions: 0, backCount: 0, prevIdx: -1, step: null };
  buckets[0].push(startIdx);

  const grappledAtStart = getGrapplingSpored(state, salvager) !== null;
  let bestTargetIdx = -1;

  for (let cost = 0; cost <= MAX_SEARCH_AP; cost++) {
    const bucket = buckets[cost];
    for (let i = 0; i < bucket.length; i++) {
      const curIdx = bucket[i];
      const curNode = nodes[curIdx]!;
      if (curNode.ap < cost) continue;

      const d = (curIdx % 4) as Direction;
      const cell = (curIdx - d) / 4;
      const cx = cell % cols;
      const cy = (cell - cx) / cols;

      if (cx === tx && cy === ty) {
        if (
          bestTargetIdx === -1 ||
          isBetterNode(
            curNode.ap,
            curNode.fire,
            curNode.actions,
            curNode.backCount,
            nodes[bestTargetIdx],
          )
        ) {
          bestTargetIdx = curIdx;
        }
        continue;
      }

      // Si on a déjà trouvé un chemin vers la cible à coût strictement inférieur, on peut couper
      if (bestTargetIdx !== -1 && cost > nodes[bestTargetIdx]!.ap) {
        break;
      }

      // Sur la case d'un allié traversé : on ne peut que poursuivre en ligne (ni pivot, ni échelle).
      const onAlly = !(cx === salvager.x && cy === salvager.y) && canSalvagerCrossAlly(state, salvager, cx, cy);

      // 1. Pivots sur place (-1 / +1)
      const turnCost = getActionCost('TURN');
      if (!onAlly && cost + turnCost <= MAX_SEARCH_AP) {
        for (const deltaDir of [-1, 1] as const) {
          const nd = ((d + deltaDir + 4) % 4) as Direction;
          const nIdx = idxOf(cx, cy, nd);
          const nextAp = cost + turnCost;
          const nextActions = curNode.actions + 1;
          if (isBetterNode(nextAp, curNode.fire, nextActions, curNode.backCount, nodes[nIdx])) {
            nodes[nIdx] = {
              ap: nextAp,
              fire: curNode.fire,
              actions: nextActions,
              backCount: curNode.backCount,
              prevIdx: curIdx,
              step: { kind: 'TURN', deltaDir, dir: nd, x: cx, y: cy, cost: turnCost },
            };
            buckets[nextAp].push(nIdx);
          }
        }
      }

      // 2. Déplacements directionnels
      const onStart = cx === salvager.x && cy === salvager.y;
      for (const moveType of DIRECTIONAL_MOVES) {
        if (onStart && grappledAtStart && moveType.startsWith('BACK')) continue;
        const stepCost = getActionCost(moveType);
        const nextAp = cost + stepCost;
        if (nextAp > MAX_SEARCH_AP) continue;
        const [dx, dy] = stepDeltaForMove(d, moveType);
        const nx = cx + dx;
        const ny = cy + dy;
        if (!canSalvagerTransitTo(state, salvager, cx, cy, nx, ny)) continue;
        const nIdx = idxOf(nx, ny, d);
        const nextFire = curNode.fire + (isFireTile(state, nx, ny) ? 1 : 0);
        const nextActions = curNode.actions + 1;
        const nextBack = curNode.backCount + (moveType.startsWith('BACK') ? 1 : 0);
        if (isBetterNode(nextAp, nextFire, nextActions, nextBack, nodes[nIdx])) {
          nodes[nIdx] = {
            ap: nextAp,
            fire: nextFire,
            actions: nextActions,
            backCount: nextBack,
            prevIdx: curIdx,
            step: { kind: 'MOVE', moveType, dir: d, fromX: cx, fromY: cy, x: nx, y: ny, cost: stepCost },
          };
          buckets[nextAp].push(nIdx);
        }
      }

      // 3. Échelle
      const ladder = getLadderPartner(state, cx, cy);
      if (!onAlly && ladder && isWalkableTile(state, ladder.x, ladder.y) && !getUnitAt(state, ladder.x, ladder.y)) {
        const ladderCost = getActionCost('LADDER');
        const nextAp = cost + ladderCost;
        if (nextAp <= MAX_SEARCH_AP) {
          const nIdx = idxOf(ladder.x, ladder.y, d);
          const nextFire = curNode.fire + (isFireTile(state, ladder.x, ladder.y) ? 1 : 0);
          const nextActions = curNode.actions + 1;
          if (isBetterNode(nextAp, nextFire, nextActions, curNode.backCount, nodes[nIdx])) {
            nodes[nIdx] = {
              ap: nextAp,
              fire: nextFire,
              actions: nextActions,
              backCount: curNode.backCount,
              prevIdx: curIdx,
              step: {
                kind: 'MOVE',
                moveType: 'LADDER',
                dir: d,
                fromX: cx,
                fromY: cy,
                x: ladder.x,
                y: ladder.y,
                cost: ladderCost,
              },
            };
            buckets[nextAp].push(nIdx);
          }
        }
      }
    }
    if (bestTargetIdx !== -1 && cost >= nodes[bestTargetIdx]!.ap) {
      break;
    }
  }

  if (bestTargetIdx === -1) {
    return emptyFail(diagnoseUnreachableReason(state, salvager, tx, ty), { tiles: [target] });
  }

  const steps: PlannedMoveStep[] = [];
  const tiles: Point[] = [];
  let cursor = bestTargetIdx;
  while (cursor !== -1 && cursor !== startIdx) {
    const node = nodes[cursor]!;
    if (node.step) {
      steps.push(node.step);
      if (node.step.kind === 'MOVE') {
        tiles.push({ x: node.step.x, y: node.step.y });
      }
    }
    cursor = node.prevIdx;
  }
  steps.reverse();
  tiles.reverse();

  const totalCost = nodes[bestTargetIdx]!.ap;
  const crossesFire = nodes[bestTargetIdx]!.fire > 0;
  const possible = totalCost <= budget;

  return {
    target,
    possible,
    cost: totalCost,
    budget,
    steps,
    tiles,
    reason: possible ? null : formatInsufficientApReason(state, salvager, totalCost, budget),
    crossesFire,
    isImmediateAdjacentStep: false,
  };
}

/** Exporte le coût maximal exploré (utile pour les tests de bornes). */
export const MOVE_PREVIEW_MAX_SEARCH_AP = MAX_SEARCH_AP;
