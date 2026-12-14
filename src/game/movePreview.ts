import { canSalvagerUseFreeTurn, getActionCost } from './actions';
import {
  DIR_DX,
  DIR_DY,
  getDoorBetween,
  getDoorGroupPrimaryKey,
  getEdgeKey,
  getFrontDoorEdgeKeysForSalvager,
  getLadderPartner,
  getSpendableAp,
  getUnitAt,
  inBounds,
  isDoorOpenableByAction,
  isFireTile,
  isWalkableTile,
  setDoorState,
} from './board';
import { canSalvagerAutoFireOnMove, getRangedWeapon, selectAutoMoveTarget } from './combat';
import { getEnemyProfile } from './enemyProfile';
import { getWeaponDef } from './weapons';
import {
  canSalvagerCrossAlly,
  getGrapplingSpored,
  getSalvagerMoveOptions,
} from './pathfinding';
import type { Direction, GameState, MoveType, Point, Salvager } from './types';

/** Plafond de coût en PA exploré pour estimer un chemin même au-delà du budget courant. */
const MAX_SEARCH_AP = 24;

export type PlannedMoveStep =
  | { kind: 'TURN'; deltaDir: -1 | 1; dir: Direction; x: number; y: number; cost: number }
  | { kind: 'OPEN_DOOR'; doorKey: string; x: number; y: number; dir: Direction; cost: number }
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

export interface ReachableMoveTile {
  x: number;
  y: number;
  cost: number;
  crossesFire: boolean;
  usesDoor: boolean;
  triggersAutoShot?: boolean;
  /** Nombre de tirs automatiques annoncés sur ce trajet (1..N quand > 0). */
  autoShotCount?: number;
}

export interface MovePreviewAutoShot {
  /** Case depuis laquelle le tir automatique part (pas avant/diag. avec ennemi en vue). */
  from: Point;
  /** Identifiant de la cible qui sera engagée. */
  targetId: string;
  /** Position de la cible engagée. */
  targetPos: Point;
  /** Nom lisible de la cible. */
  targetName: string;
  /** Probabilité de touche (%) avec `RULES.moveAndShoot.accuracyMultiplier`. */
  hitThreshold: number;
  /** Nom court de l'arme qui tire automatiquement. */
  weaponShortName: string;
}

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
  /** Premier tir automatique annoncé (compatibilité descendante). */
  autoShot: MovePreviewAutoShot | null;
  /** Liste complète des tirs automatiques annoncés (un par case avant/diagonale avec cible visible). */
  autoShots: MovePreviewAutoShot[];
  /** Nombre de tirs automatiques qui partiront sur ce trajet (0, 1, 2, 3…). */
  autoShotCount: number;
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
  openDoors: readonly string[];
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

function isTraversableTileForSalvager(
  state: GameState,
  salvager: Salvager,
  x: number,
  y: number,
): boolean {
  if (!isWalkableTile(state, x, y)) return false;
  if (!getUnitAt(state, x, y)) return true;
  return canSalvagerCrossAlly(state, salvager, x, y);
}

/**
 * Calcule les sas fermés devant être ouverts pour transiter de `(cx, cy)` (orienté `d`)
 * vers `(nx, ny)`. Retourne `null` si le passage est impossible (mur, sas soudé, feu,
 * ou sas hors arc frontal).
 */
function resolveTransitDoors(
  state: GameState,
  cx: number,
  cy: number,
  nx: number,
  ny: number,
  allowOpenDoors: boolean,
  frontKeys: ReadonlySet<string>,
): string[] | null {
  const dx = nx - cx;
  const dy = ny - cy;
  const doorForEdge = (x1: number, y1: number, x2: number, y2: number): string | null | 'BLOCKED' => {
    const door = getDoorBetween(state, x1, y1, x2, y2);
    if (!door || door.open || door.destroyed) return null;
    if (!allowOpenDoors) return 'BLOCKED';
    const edgeKey = getEdgeKey(x1, y1, x2, y2);
    const primaryKey = getDoorGroupPrimaryKey(state.doors, edgeKey);
    if (!frontKeys.has(edgeKey) || !isDoorOpenableByAction(state, primaryKey)) {
      return 'BLOCKED';
    }
    return primaryKey;
  };

  if (Math.abs(dx) + Math.abs(dy) === 1) {
    const res = doorForEdge(cx, cy, nx, ny);
    if (res === 'BLOCKED') return null;
    return res ? [res] : [];
  }

  if (Math.abs(dx) === 1 && Math.abs(dy) === 1) {
    let best: string[] | null = null;
    const corners: [number, number][] = [
      [cx + dx, cy],
      [cx, cy + dy],
    ];
    for (const [mx, my] of corners) {
      if (!isWalkableTile(state, mx, my)) continue;
      const d1 = doorForEdge(cx, cy, mx, my);
      if (d1 === 'BLOCKED') continue;
      const d2 = doorForEdge(mx, my, nx, ny);
      if (d2 === 'BLOCKED') continue;
      const needed: string[] = [];
      if (d1) needed.push(d1);
      if (d2 && d2 !== d1) needed.push(d2);
      if (!best || needed.length < best.length) {
        best = needed;
      }
    }
    return best;
  }

  return null;
}

interface ExploreResult {
  nodes: (SearchNode | undefined)[];
  startIdx: number;
  bestTargetIdx: number;
  cols: number;
  rows: number;
}

function exploreSalvagerGraph(
  state: GameState,
  salvager: Salvager,
  maxCost: number,
  target?: Point | ReadonlySet<string>,
): ExploreResult {
  const targetSet: ReadonlySet<string> | null = target
    ? 'x' in target
      ? new Set([`${target.x},${target.y}`])
      : target
    : null;
  const cols = state.cols;
  const rows = state.rows;
  const totalStates = cols * rows * 8;
  const idxOf = (x: number, y: number, d: Direction, freeUsed: 0 | 1) =>
    ((y * cols + x) * 4 + d) * 2 + freeUsed;
  const nodes: (SearchNode | undefined)[] = new Array(totalStates);
  const buckets: number[][] = Array.from({ length: maxCost + 1 }, () => []);

  const initialFreeUsed: 0 | 1 = canSalvagerUseFreeTurn(state, salvager) ? 0 : 1;
  const startIdx = idxOf(salvager.x, salvager.y, salvager.dir, initialFreeUsed);
  nodes[startIdx] = {
    ap: 0,
    fire: 0,
    actions: 0,
    backCount: 0,
    prevIdx: -1,
    openDoors: [],
    step: null,
  };
  buckets[0].push(startIdx);

  const grappledAtStart = getGrapplingSpored(state, salvager) !== null;
  const turnCost = getActionCost('TURN');
  const doorCost = getActionCost('DOOR');
  const ladderCost = getActionCost('LADDER');
  let bestTargetIdx = -1;

  for (let cost = 0; cost <= maxCost; cost++) {
    const bucket = buckets[cost];
    for (let i = 0; i < bucket.length; i++) {
      const curIdx = bucket[i];
      const curNode = nodes[curIdx]!;
      if (curNode.ap < cost) continue;

      const freeUsed = (curIdx & 1) as 0 | 1;
      const dirCell = Math.floor(curIdx / 2);
      const d = (dirCell % 4) as Direction;
      const cell = (dirCell - d) / 4;
      const cx = cell % cols;
      const cy = (cell - cx) / cols;

      if (targetSet && targetSet.has(`${cx},${cy}`)) {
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

      if (bestTargetIdx !== -1 && cost > nodes[bestTargetIdx]!.ap) {
        break;
      }

      // Sur la case d'un allié traversé : on ne peut que poursuivre en ligne (ni pivot, ni porte, ni échelle).
      const onAlly =
        !(cx === salvager.x && cy === salvager.y) && canSalvagerCrossAlly(state, salvager, cx, cy);

      // 1. Pivots sur place (-1 / +1)
      const stepTurnCost = freeUsed === 0 ? 0 : turnCost;
      if (!onAlly && cost + stepTurnCost <= maxCost) {
        for (const deltaDir of [-1, 1] as const) {
          const nd = ((d + deltaDir + 4) % 4) as Direction;
          const nIdx = idxOf(cx, cy, nd, 1);
          const nextAp = cost + stepTurnCost;
          const nextActions = curNode.actions + 1;
          if (isBetterNode(nextAp, curNode.fire, nextActions, curNode.backCount, nodes[nIdx])) {
            nodes[nIdx] = {
              ap: nextAp,
              fire: curNode.fire,
              actions: nextActions,
              backCount: curNode.backCount,
              prevIdx: curIdx,
              openDoors: [],
              step: { kind: 'TURN', deltaDir, dir: nd, x: cx, y: cy, cost: stepTurnCost },
            };
            buckets[nextAp].push(nIdx);
          }
        }
      }

      // 2. Déplacements directionnels (y compris ouverture de sas en chemin)
      const onStart = cx === salvager.x && cy === salvager.y;
      const frontKeys = onAlly ? new Set<string>() : getFrontDoorEdgeKeysForSalvager({ x: cx, y: cy, dir: d });

      for (const moveType of DIRECTIONAL_MOVES) {
        if (onStart && grappledAtStart && moveType.startsWith('BACK')) continue;
        const stepCost = getActionCost(moveType);
        if (cost + stepCost > maxCost) continue;
        const [dx, dy] = stepDeltaForMove(d, moveType);
        const nx = cx + dx;
        const ny = cy + dy;
        if (!isTraversableTileForSalvager(state, salvager, nx, ny)) continue;

        const doorsToOpen = resolveTransitDoors(
          state,
          cx,
          cy,
          nx,
          ny,
          !onAlly,
          frontKeys,
        );
        if (!doorsToOpen) continue;

        const nextAp = cost + stepCost + doorsToOpen.length * doorCost;
        if (nextAp > maxCost) continue;

        const nIdx = idxOf(nx, ny, d, freeUsed);
        const nextFire = curNode.fire + (isFireTile(state, nx, ny) ? 1 : 0);
        const nextActions = curNode.actions + 1 + doorsToOpen.length;
        const nextBack = curNode.backCount + (moveType.startsWith('BACK') ? 1 : 0);
        if (isBetterNode(nextAp, nextFire, nextActions, nextBack, nodes[nIdx])) {
          nodes[nIdx] = {
            ap: nextAp,
            fire: nextFire,
            actions: nextActions,
            backCount: nextBack,
            prevIdx: curIdx,
            openDoors: doorsToOpen,
            step: { kind: 'MOVE', moveType, dir: d, fromX: cx, fromY: cy, x: nx, y: ny, cost: stepCost },
          };
          buckets[nextAp].push(nIdx);
        }
      }

      // 3. Échelle
      const ladder = getLadderPartner(state, cx, cy);
      if (
        !onAlly &&
        ladder &&
        isWalkableTile(state, ladder.x, ladder.y) &&
        !getUnitAt(state, ladder.x, ladder.y)
      ) {
        const nextAp = cost + ladderCost;
        if (nextAp <= maxCost) {
          const nIdx = idxOf(ladder.x, ladder.y, d, freeUsed);
          const nextFire = curNode.fire + (isFireTile(state, ladder.x, ladder.y) ? 1 : 0);
          const nextActions = curNode.actions + 1;
          if (isBetterNode(nextAp, nextFire, nextActions, curNode.backCount, nodes[nIdx])) {
            nodes[nIdx] = {
              ap: nextAp,
              fire: nextFire,
              actions: nextActions,
              backCount: curNode.backCount,
              prevIdx: curIdx,
              openDoors: [],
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

  return { nodes, startIdx, bestTargetIdx, cols, rows };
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
    return 'Passage bloqué par un sas fermé (impossible à ouvrir depuis cet angle ou bloqué par le feu).';
  }
  if (sawOccupied) {
    return 'Passage bloqué par une unité.';
  }
  return 'Chemin bloqué (cloison ou passage inaccessible).';
}

const AUTO_FIRE_MOVES: ReadonlySet<MoveType> = new Set(['FWD', 'DIAG_L', 'DIAG_R']);

function reconstructStepsFromGraph(
  nodes: (SearchNode | undefined)[],
  startIdx: number,
  targetIdx: number,
  doorCost: number,
): { steps: PlannedMoveStep[]; tiles: Point[] } {
  const steps: PlannedMoveStep[] = [];
  const tiles: Point[] = [];
  let cursor = targetIdx;
  while (cursor !== -1 && cursor !== startIdx) {
    const node = nodes[cursor]!;
    if (node.step) {
      steps.push(node.step);
      if (node.step.kind === 'MOVE') {
        tiles.push({ x: node.step.x, y: node.step.y });
      }
    }
    if (node.openDoors.length > 0 && node.step && node.step.kind === 'MOVE') {
      for (let i = node.openDoors.length - 1; i >= 0; i--) {
        steps.push({
          kind: 'OPEN_DOOR',
          doorKey: node.openDoors[i],
          x: node.step.fromX,
          y: node.step.fromY,
          dir: node.step.dir,
          cost: doorCost,
        });
      }
    }
    cursor = node.prevIdx;
  }
  steps.reverse();
  tiles.reverse();
  return { steps, tiles };
}

/**
 * Simule le trajet planifié pour lister tous les tirs automatiques qui partiront
 * (jusqu'à un par case avancée/diagonale avec ennemi visible, borné par les munitions restantes,
 * sans consommer le PRNG).
 */
export function predictAutoMoveShotsOnSteps(
  state: GameState,
  salvager: Salvager,
  steps: readonly PlannedMoveStep[],
): MovePreviewAutoShot[] {
  if (!canSalvagerAutoFireOnMove(salvager)) return [];
  if (!state.spored.some((s) => s.alive)) return [];

  let simDoors = state.doors;
  let simDir = salvager.dir;
  let remainingAmmo = salvager.ammo;
  const weaponDef = getWeaponDef(getRangedWeapon(salvager));
  const shots: MovePreviewAutoShot[] = [];

  for (const step of steps) {
    if (step.kind === 'TURN') {
      simDir = ((simDir + step.deltaDir + 4) % 4) as Direction;
      continue;
    }
    if (step.kind === 'OPEN_DOOR') {
      simDoors = setDoorState(simDoors, step.doorKey, { open: true });
      continue;
    }
    if (!AUTO_FIRE_MOVES.has(step.moveType) || remainingAmmo <= 0) continue;
    const simSalvager: Salvager = {
      ...salvager,
      x: step.x,
      y: step.y,
      dir: simDir,
      ammo: remainingAmmo,
      sustainedTarget: null,
    };
    const simState: GameState = {
      ...state,
      doors: simDoors,
      salvagers: state.salvagers.map((u) => (u.id === salvager.id ? simSalvager : u)),
    };
    if (canSalvagerCrossAlly(simState, simSalvager, step.x, step.y)) continue;
    const chosen = selectAutoMoveTarget(simState, simSalvager);
    if (chosen) {
      shots.push({
        from: { x: step.x, y: step.y },
        targetId: chosen.target.id,
        targetPos: { x: chosen.target.x, y: chosen.target.y },
        targetName: getEnemyProfile(chosen.target).name,
        hitThreshold: Math.round(chosen.hitThreshold),
        weaponShortName: weaponDef?.shortName ?? 'Arme lourde',
      });
      remainingAmmo -= 1;
    }
  }
  return shots;
}

/** Retourne le premier tir automatique prévu (compatibilité). */
export function predictAutoMoveShotOnSteps(
  state: GameState,
  salvager: Salvager,
  steps: readonly PlannedMoveStep[],
): MovePreviewAutoShot | null {
  return predictAutoMoveShotsOnSteps(state, salvager, steps)[0] ?? null;
}

/**
 * Formate l'annonce lisible du nombre de tirs automatiques dans le bandeau d'aperçu
 * de déplacement (0, 1, 2, 3… tirs) pour toute arme sujette au tir automatique.
 */
export function formatMovePreviewAutoShotLabel(
  preview: Pick<MovePreviewResult, 'autoShot' | 'autoShotCount'>,
  isAutoWeapon: boolean,
): string | null {
  const count = preview.autoShotCount;
  if (!isAutoWeapon && count === 0) return null;
  if (count <= 0 || !preview.autoShot) {
    return ' · 🎯 0 tir auto';
  }
  if (count === 1) {
    return ` · 🎯 1 tir auto (${preview.autoShot.weaponShortName} → ${preview.autoShot.targetName}, ${preview.autoShot.hitThreshold} %, -1 mun.)`;
  }
  return ` · 🎯 ${count} tirs auto (${preview.autoShot.weaponShortName}, -${count} mun., ${preview.autoShot.hitThreshold} % au 1er pas)`;
}

/**
 * Retourne toutes les cases atteignables par `salvager` avec son budget actuel de PA/PC,
 * en incluant l'ouverture des sas fermés (non soudés, non bloqués par le feu) le long du trajet.
 */
export function computeSalvagerReachableTiles(
  state: GameState,
  salvager: Salvager | null,
): ReachableMoveTile[] {
  if (!salvager || !salvager.alive) return [];
  const budget = Math.min(MAX_SEARCH_AP, Math.max(0, getSpendableAp(state, salvager)));
  if (budget <= 0) return [];

  const { nodes, startIdx, cols, rows } = exploreSalvagerGraph(state, salvager, budget);
  const doorFlags = new Uint8Array(nodes.length);
  const out: ReachableMoveTile[] = [];
  const checkAutoShot =
    canSalvagerAutoFireOnMove(salvager) && state.spored.some((s) => s.alive);
  const doorCost = getActionCost('DOOR');

  // Calcul rapide de l'indicateur `usesDoor` par case/état visité
  for (let i = 0; i < nodes.length; i++) {
    if (!nodes[i]) continue;
    let cur = i;
    let used = false;
    while (cur !== -1) {
      const n = nodes[cur];
      if (!n) break;
      if (n.openDoors.length > 0) {
        used = true;
        break;
      }
      cur = n.prevIdx;
    }
    if (used) doorFlags[i] = 1;
  }

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (x === salvager.x && y === salvager.y) continue;
      if (!isWalkableTile(state, x, y)) continue;
      if (getUnitAt(state, x, y)) continue;

      let bestIdx = -1;
      const base = (y * cols + x) * 8;
      for (let s = 0; s < 8; s++) {
        const idx = base + s;
        const n = nodes[idx];
        if (!n) continue;
        if (bestIdx === -1 || isBetterNode(n.ap, n.fire, n.actions, n.backCount, nodes[bestIdx])) {
          bestIdx = idx;
        }
      }
      if (bestIdx !== -1) {
        const best = nodes[bestIdx]!;
        if (best.ap > 0 && best.ap <= budget) {
          let autoShotCount = 0;
          if (checkAutoShot) {
            const { steps } = reconstructStepsFromGraph(nodes, startIdx, bestIdx, doorCost);
            autoShotCount = predictAutoMoveShotsOnSteps(state, salvager, steps).length;
          }
          out.push({
            x,
            y,
            cost: best.ap,
            crossesFire: best.fire > 0,
            usesDoor: doorFlags[bestIdx] === 1,
            ...(autoShotCount > 0 ? { triggersAutoShot: true, autoShotCount } : {}),
          });
        }
      }
    }
  }

  return out;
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
    autoShot: null,
    autoShots: [],
    autoShotCount: 0,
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
    const autoShots = predictAutoMoveShotsOnSteps(state, salvager, [step]);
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
      autoShot: autoShots[0] ?? null,
      autoShots,
      autoShotCount: autoShots.length,
    };
  }

  const { nodes, startIdx, bestTargetIdx } = exploreSalvagerGraph(state, salvager, MAX_SEARCH_AP, target);

  if (bestTargetIdx === -1) {
    return emptyFail(diagnoseUnreachableReason(state, salvager, tx, ty), { tiles: [target] });
  }

  const doorCost = getActionCost('DOOR');
  const { steps, tiles } = reconstructStepsFromGraph(nodes, startIdx, bestTargetIdx, doorCost);

  const totalCost = nodes[bestTargetIdx]!.ap;
  const crossesFire = nodes[bestTargetIdx]!.fire > 0;
  const possible = totalCost <= budget;
  const autoShots = possible ? predictAutoMoveShotsOnSteps(state, salvager, steps) : [];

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
    autoShot: autoShots[0] ?? null,
    autoShots,
    autoShotCount: autoShots.length,
  };
}

export interface OptimalApPathResult {
  ap: number;
  endPos: Point;
  endDir: Direction;
  openedDoorKeys: string[];
}

/**
 * Calcule le coût minimal exact en PA (déplacements, rotations et ouvertures de sas)
 * pour amener un Ferrailleur depuis `(start.x, start.y, start.dir)` sur l'une des cases
 * de `targets`, en réutilisant le graphe exact `exploreSalvagerGraph`.
 */
export function computeOptimalApToTargets(
  state: GameState,
  start: { x: number; y: number; dir: Direction },
  targets: readonly Point[],
  maxCost = 200,
): OptimalApPathResult | null {
  if (targets.length === 0) return null;
  const targetSet = new Set(targets.map((p) => `${p.x},${p.y}`));
  const probe: Salvager = {
    id: '__probe__',
    code: 'P',
    name: 'Probe',
    role: 'SALVAGER',
    weapon: 'Rivetier Lourd',
    isTorch: false,
    meleeBonus: 0,
    armor: 'MEDIUM',
    x: start.x,
    y: start.y,
    dir: start.dir,
    ap: maxCost,
    alive: true,
    overwatch: false,
    jammed: false,
    guard: false,
    hasBlackBox: false,
    ammo: 99,
    sustainedTarget: null,
    // Sonde géométrique neutre : conserve le coût nominal de pivot pour la validation procédurale.
    freeTurnUsed: true,
  };
  const { nodes, startIdx, bestTargetIdx, cols } = exploreSalvagerGraph(
    state,
    probe,
    maxCost,
    targetSet,
  );
  if (bestTargetIdx === -1) return null;
  const bestNode = nodes[bestTargetIdx]!;
  const dirCell = Math.floor(bestTargetIdx / 2);
  const d = (dirCell % 4) as Direction;
  const cell = (dirCell - d) / 4;
  const x = cell % cols;
  const y = (cell - x) / cols;

  const openedDoorKeys: string[] = [];
  let cursor = bestTargetIdx;
  while (cursor !== -1 && cursor !== startIdx) {
    const node = nodes[cursor];
    if (!node) break;
    if (node.openDoors.length > 0) {
      openedDoorKeys.push(...node.openDoors);
    }
    cursor = node.prevIdx;
  }
  return {
    ap: bestNode.ap,
    endPos: { x, y },
    endDir: d,
    openedDoorKeys,
  };
}

/** Exporte le coût maximal exploré (utile pour les tests de bornes). */
export const MOVE_PREVIEW_MAX_SEARCH_AP = MAX_SEARCH_AP;
