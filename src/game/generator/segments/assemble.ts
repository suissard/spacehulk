/**
 * Générateur de cartes par tronçons, piloté par une graine (même graine ⇒ même carte).
 *
 * 1. Grille de macro-cellules ; baie de déploiement à l'Ouest, reliée vers l'Est.
 * 2. Arbre couvrant aléatoire (Prim) + boucles tactiques.
 * 3. Chaque raccord reçoit sa prise (1 case, ou 2 cases aux offsets 2-3 / 3-4) AVANT le
 *    creusement : les deux tronçons voisins s'alignent donc par construction.
 * 4. Rôle de chaque cellule : objectif au plus loin, brèches dans les impasses éloignées,
 *    salles / couloirs / tronçons dessinés ailleurs.
 * 5. Sas aux raccords (sas de 2 cases sur les prises larges), découpage des lignes droites,
 *    Échos initiaux hors de vue, orientation finale (miroirs), validation et nouvelles
 *    tentatives sur graine dérivée.
 */
import { buildBoardFromMission, getEdgeKey, getWideDoorTwinEdge } from '../../board';
import { hasLineOfSight } from '../../pathfinding';
import { createRng, mixSeed, type SeededRng } from '../../rng';
import { RULES } from '../../rules';
import type {
  Direction,
  InfestedSectorSpec,
  MissionBalanceConfig,
  MissionBossSpec,
  MissionDef,
  Point,
  TileType,
  WinType,
} from '../../types';
import { GameLevelAdapter } from '../adapter';
import {
  makeBlueprintDoorEdge,
  selectBlueprintRewards,
  type BlueprintDoorEdge,
  type LevelBlueprint,
} from '../blueprint';
import {
  applyGenerationOverrides,
  computeDifficultyProfile,
  CORRIDOR_BOUNDS,
  MAX_GEN_ATTEMPTS,
  resolveMissionReinforceBalance,
  SEGMENT_MAP_BOUNDS,
  type DifficultyProfile,
  type GenerationOverrides,
} from '../difficulty';
import { buildGuaranteedFallbackMission } from '../fallback';
import { computeBfsDistances, findLongestUnbrokenRun, getDoorBounds } from '../gridAnalysis';
import { chooseWinTypeByTier, makeMissionTitle } from '../naming';
import { repairBlueprint } from '../validation';
import {
  buildBreach,
  buildCorridor,
  buildDeploy,
  buildRoom,
  buildSecureBreachRoom,
  fitSegmentDef,
  oppositeSide,
} from './carve';
import {
  BLACK_BOX_ROOM_TEMPLATES,
  BOSS_ROOM_TEMPLATES,
  HOLD_ZONE_TEMPLATES,
  PURGE_ROOM_TEMPLATES,
  ROOM_TEMPLATES,
  SEGMENT_LIBRARY,
} from './library';
import {
  NARROW_LANE,
  SEGMENT_SIZE,
  type PlacedSegment,
  type RoomTemplate,
  type SegmentDef,
  type SegmentKind,
  type SegmentSockets,
  type Side,
  type SocketLanes,
} from './types';

export { SEGMENT_MAP_BOUNDS };

/** Bornes de la grille de macro-cellules. */
export const SEGMENT_GRID_BOUNDS = { MIN_COLS: 2, MAX_COLS: 6, MIN_ROWS: 2, MAX_ROWS: 5 } as const;

export interface SegmentMapOptions {
  /** Graine (entier 32 bits) : même graine et mêmes options ⇒ même carte. */
  seed: number;
  /** Niveau de difficulté, équivalent au numéro de contrat de campagne (défaut 6). */
  level?: number;
  /** Type de contrat imposé (sinon tiré par la graine). */
  winType?: Exclude<WinType, 'REACH_EXIT'>;
  /** Taille de la grille en tronçons (défaut selon le palier). */
  cells?: { cols: number; rows: number };
  /** Probabilité qu'un raccord soit large (2 cases), défaut 0,35. */
  wideChance?: number;
  /** Probabilité qu'une cellule traversante soit une salle, défaut 0,3. */
  roomChance?: number;
  /** Probabilité d'essayer un tronçon dessiné (bibliothèque + éditeur), défaut 0,45. */
  customChance?: number;
  /** Tronçons supplémentaires (éditeur), ajoutés à la bibliothèque intégrée. */
  customSegments?: readonly SegmentDef[];
  /** Surcharges du profil de difficulté (distance d'apparition, Échos, brèches). */
  profileOverrides?: GenerationOverrides;
  /**
   * Extraction confondue avec la zone de déploiement (`true`, défaut pour rétrocompatibilité)
   * ou placée dans une salle distante distincte (`false`).
   */
  isExtractionAtEntry?: boolean;
}

export interface SegmentLayoutCell {
  cx: number;
  cy: number;
  kind: SegmentKind;
  sourceId: string;
}

export interface SegmentMapResult {
  mission: MissionDef;
  /** Modèle intermédiaire `LevelBlueprint` ayant produit `mission` via `GameLevelAdapter`. */
  blueprint: LevelBlueprint;
  /** Tronçon retenu par cellule (avant l'orientation finale de la carte). */
  layout: SegmentLayoutCell[];
  /** Tentatives effectuées (1 = carte valide du premier coup). */
  attempts: number;
  /** Vrai si aucune tentative n'a passé la validation (contrat de secours). */
  fallback: boolean;
  /** Violations de la dernière tentative rejetée (diagnostic). */
  lastViolations: string[];
}

/** Taille de grille par défaut selon le palier de difficulté. */
export function defaultSegmentGrid(tier: number): { cols: number; rows: number } {
  if (tier <= 1) return { cols: 3, rows: 2 };
  if (tier === 2) return { cols: 4, rows: 2 };
  if (tier === 3) return { cols: 3, rows: 3 };
  return { cols: 4, rows: 3 };
}

interface MacroEdge {
  a: number;
  b: number;
  /** Côté de `a` vers `b`. */
  side: Side;
  lanes: SocketLanes;
}

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

function clampInt(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

const EXTRACTION_ROOM_TEMPLATE: RoomTemplate = {
  id: 'sas-extraction',
  name: 'Zone d’extraction distante',
  pattern: ['...', '...', '...'],
};

/** Génère une carte à tronçons (blueprint validé + adaptateur `MissionDef`, ou contrat de secours). */
export function generateSegmentMap(options: SegmentMapOptions): SegmentMapResult {
  const seed = Math.trunc(options.seed) >>> 0;
  const level = Math.max(1, Math.floor(options.level ?? 6));
  const profile = applyGenerationOverrides(
    computeDifficultyProfile(level),
    options.profileOverrides,
  );
  const grid = options.cells ?? defaultSegmentGrid(profile.tier);
  const cells = {
    cols: clampInt(grid.cols, SEGMENT_GRID_BOUNDS.MIN_COLS, SEGMENT_GRID_BOUNDS.MAX_COLS),
    rows: clampInt(grid.rows, SEGMENT_GRID_BOUNDS.MIN_ROWS, SEGMENT_GRID_BOUNDS.MAX_ROWS),
  };
  const winType =
    options.winType ??
    chooseWinTypeByTier(profile.tier, createRng(mixSeed(seed, 0x77a1)));
  let lastViolations: string[] = [];

  for (let attempt = 0; attempt < MAX_GEN_ATTEMPTS; attempt++) {
    const rng = createRng(mixSeed(seed, attempt * 0x9e37 + 1));
    const blueprint = buildCandidate(seed, level, profile, cells, winType, options, rng, attempt);
    if (!blueprint) {
      lastViolations = ['topologie sans assez d’impasses pour les brèches'];
      continue;
    }
    const W = blueprint.cols;
    const H = blueprint.rows;
    const repaired = repairBlueprint(
      blueprint,
      { ...profile, colsRange: [W, W], rowsRange: [H, H] },
      { mapBounds: SEGMENT_MAP_BOUNDS },
    );
    if (repaired.valid) {
      const mission = GameLevelAdapter.toMissionDef(repaired.blueprint);
      return {
        mission,
        blueprint: repaired.blueprint,
        layout: repaired.blueprint.layout,
        attempts: attempt + 1,
        fallback: false,
        lastViolations,
      };
    }
    lastViolations = repaired.violations;
  }

  const fallback = buildGuaranteedFallbackMission(level, profile);
  const fallbackMission: MissionDef = { ...fallback, id: `seg-${seed}-${level}`, seed, generator: 'segments' };
  const fallbackBlueprint = buildFallbackBlueprint(fallbackMission, seed, level, profile);
  return {
    mission: fallbackMission,
    blueprint: fallbackBlueprint,
    layout: [],
    attempts: MAX_GEN_ATTEMPTS,
    fallback: true,
    lastViolations,
  };
}

function buildFallbackBlueprint(
  mission: MissionDef,
  seed: number,
  level: number,
  profile: DifficultyProfile,
): LevelBlueprint {
  const rows = mission.map.length;
  const cols = mission.map[0]?.length ?? 0;
  const entryTiles: Point[] = [];
  const spawns: Point[] = [];
  const controlRoomTiles: Point[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const t = mission.map[y][x];
      if (t === 4) entryTiles.push({ x, y });
      else if (t === 5) spawns.push({ x, y });
      else if (t === 3) controlRoomTiles.push({ x, y });
    }
  }
  const doorEdges: BlueprintDoorEdge[] = [
    ...mission.doors.map((e) => makeBlueprintDoorEdge('SINGLE', e)),
    ...(mission.wideDoors ?? []).map((e) => makeBlueprintDoorEdge('WIDE', e)),
  ];
  return {
    version: 1,
    seed,
    level,
    cols,
    rows,
    tiles: mission.map.map((r) => [...r]),
    doorEdges,
    entry: { tiles: entryTiles, salvagers: mission.salvagers.map((s) => ({ ...s })) },
    extraction: {
      isExtractionAtEntry: mission.isExtractionAtEntry !== false,
      tiles: mission.extractionZone ? mission.extractionZone.map((p) => ({ ...p })) : entryTiles,
    },
    spawns,
    initialBlips: mission.initialBlips.map((p) => ({ ...p })),
    rewards: [],
    objective: {
      winType: mission.winType as Exclude<WinType, 'REACH_EXIT'>,
      winTarget: mission.winTarget,
      maxTurns: mission.maxTurns ?? null,
      blackBoxPos: mission.blackBoxPos ? { ...mission.blackBoxPos } : null,
      purgeRoomCenter: mission.purgeRoomCenter ? { ...mission.purgeRoomCenter } : null,
      controlRoomTiles,
      ...(mission.boss ? { boss: mission.boss } : {}),
      ...(mission.bossRoomTiles ? { bossRoomTiles: mission.bossRoomTiles } : {}),
      ...(mission.holdZoneTiles ? { holdZoneTiles: mission.holdZoneTiles } : {}),
      ...(mission.infestedSectors ? { infestedSectors: mission.infestedSectors } : {}),
    },
    tier: profile.tier,
    difficultyBudget: profile.difficultyBudget,
    balance: mission.balance!,
    title: mission.title,
    shortObj: mission.shortObj,
    desc: mission.desc,
    myceliumMother: Boolean(mission.myceliumMother),
    layout: [],
  };
}

/** Raccourci : la mission seule. */
export function generateSegmentMission(options: SegmentMapOptions): MissionDef {
  return generateSegmentMap(options).mission;
}

function buildCandidate(
  seed: number,
  level: number,
  profile: DifficultyProfile,
  cells: { cols: number; rows: number },
  winType: Exclude<WinType, 'REACH_EXIT'>,
  options: SegmentMapOptions,
  rng: SeededRng,
  attempt = 0,
): LevelBlueprint | null {
  const { cols: CW, rows: CH } = cells;
  const total = CW * CH;
  const idx = (cx: number, cy: number) => cy * CW + cx;
  const cxOf = (i: number) => i % CW;
  const cyOf = (i: number) => Math.floor(i / CW);
  const wideChance = options.wideChance ?? 0.35;
  const roomChance = options.roomChance ?? 0.3;
  const customChance = options.customChance ?? 0.45;
  const isExtractionAtEntry =
    options.isExtractionAtEntry ?? createRng(mixSeed(seed, 0x3e71)).chance(0.5);

  // 1. Déploiement à l'Ouest.
  const deployRow = rng.int(0, CH - 1);
  const deploy = idx(0, deployRow);
  const start = idx(1, deployRow);

  // 2. Arbre couvrant (Prim aléatoire) sur toutes les cellules hors déploiement.
  const edges = new Map<string, MacroEdge>();
  const edgeKey = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const neighbors = (i: number): { j: number; side: Side }[] => {
    const out: { j: number; side: Side }[] = [];
    for (let s = 0; s < 4; s++) {
      const nx = cxOf(i) + DX[s];
      const ny = cyOf(i) + DY[s];
      if (nx < 0 || ny < 0 || nx >= CW || ny >= CH) continue;
      out.push({ j: idx(nx, ny), side: s as Side });
    }
    return out;
  };
  const pickLanes = (): SocketLanes =>
    rng.chance(wideChance)
      ? rng.chance(0.5)
        ? [NARROW_LANE - 1, NARROW_LANE]
        : [NARROW_LANE, NARROW_LANE + 1]
      : [NARROW_LANE];
  const addEdge = (a: number, b: number, side: Side) => {
    edges.set(edgeKey(a, b), { a, b, side, lanes: pickLanes() });
  };

  addEdge(deploy, start, 1);
  const inTree = new Set<number>([deploy, start]);
  const frontier: { a: number; b: number; side: Side }[] = [];
  const pushFrontier = (i: number) => {
    for (const { j, side } of neighbors(i)) if (!inTree.has(j)) frontier.push({ a: i, b: j, side });
  };
  pushFrontier(start);
  while (inTree.size < total && frontier.length) {
    const k = rng.int(0, frontier.length - 1);
    const e = frontier.splice(k, 1)[0];
    if (inTree.has(e.b)) continue;
    addEdge(e.a, e.b, e.side);
    inTree.add(e.b);
    pushFrontier(e.b);
  }
  if (inTree.size < total) return null;

  // Boucles tactiques (jamais vers le déploiement, de préférence entre cellules non-impasses).
  const degree = (i: number) => [...edges.values()].filter((e) => e.a === i || e.b === i).length;
  const loopCandidates: { a: number; b: number; side: Side }[] = [];
  for (let i = 0; i < total; i++) {
    if (i === deploy) continue;
    for (const { j, side } of neighbors(i)) {
      if (j === deploy || j < i || edges.has(edgeKey(i, j))) continue;
      loopCandidates.push({ a: i, b: j, side });
    }
  }
  let loops = 0;
  for (const c of rng.shuffle(loopCandidates)) {
    if (loops >= profile.extraLoops) break;
    if (degree(c.a) < 2 || degree(c.b) < 2) continue;
    addEdge(c.a, c.b, c.side);
    loops++;
  }

  // Prises par cellule.
  const socketsOf = (i: number): SegmentSockets => {
    const s: SegmentSockets = {};
    for (const e of edges.values()) {
      if (e.a === i) s[e.side] = e.lanes;
      else if (e.b === i) s[oppositeSide(e.side)] = e.lanes;
    }
    return s;
  };

  // 3. Rôles : objectif au plus loin, brèches dans les impasses éloignées.
  const macroDist = new Map<number, number>([[deploy, 0]]);
  const queue = [deploy];
  while (queue.length) {
    const i = queue.shift()!;
    for (const e of edges.values()) {
      const j = e.a === i ? e.b : e.b === i ? e.a : -1;
      if (j >= 0 && !macroDist.has(j)) {
        macroDist.set(j, macroDist.get(i)! + 1);
        queue.push(j);
      }
    }
  }
  const leaves = [...Array(total).keys()].filter((i) => i !== deploy && degree(i) === 1);
  const macroBfsFrom = (src: number): Map<number, number> => {
    const d = new Map<number, number>([[src, 0]]);
    const q = [src];
    while (q.length) {
      const cur = q.shift()!;
      for (const e of edges.values()) {
        const j = e.a === cur ? e.b : e.b === cur ? e.a : -1;
        if (j >= 0 && !d.has(j)) {
          d.set(j, d.get(cur)! + 1);
          q.push(j);
        }
      }
    }
    return d;
  };
  const hasMacroEdge = (a: number, b: number): boolean => edges.has(edgeKey(a, b));

  // Arbre des branches depuis le premier carrefour (pour répartir PURGE sur des branches distinctes)
  const treeChildren = new Map<number, number[]>();
  const bfsVisited = new Set<number>([deploy]);
  const bq = [deploy];
  while (bq.length) {
    const cur = bq.shift()!;
    for (const e of edges.values()) {
      const j = e.a === cur ? e.b : e.b === cur ? e.a : -1;
      if (j >= 0 && !bfsVisited.has(j)) {
        bfsVisited.add(j);
        const list = treeChildren.get(cur) ?? [];
        list.push(j);
        treeChildren.set(cur, list);
        bq.push(j);
      }
    }
  }
  let hub = start;
  while ((treeChildren.get(hub)?.length ?? 0) === 1) {
    hub = treeChildren.get(hub)![0];
  }
  const branchOf = new Map<number, number>();
  for (const rootChild of treeChildren.get(hub) ?? []) {
    const subQ = [rootChild];
    branchOf.set(rootChild, rootChild);
    while (subQ.length) {
      const cur = subQ.shift()!;
      for (const ch of treeChildren.get(cur) ?? []) {
        branchOf.set(ch, rootChild);
        subQ.push(ch);
      }
    }
  }

  let breaches: Set<number> = new Set();
  let objective = -1;
  const sectorCells: number[] = [];

  if (winType === 'SECURE') {
    const desiredBreaches = Math.max(3, Math.min(5, profile.entryPointCount));
    const leafCandidates = rng.shuffle(leaves.filter((i) => (macroDist.get(i) ?? 0) >= 2));
    const branchCandidates = rng.shuffle(
      [...Array(total).keys()].filter(
        (i) => i !== deploy && i !== start && degree(i) >= 2 && (macroDist.get(i) ?? 0) >= 2,
      ),
    );
    const orderedPool = [...leafCandidates, ...branchCandidates].sort(
      (x, y) => (macroDist.get(y) ?? 0) - (macroDist.get(x) ?? 0),
    );
    const maxAllowed = isExtractionAtEntry ? orderedPool.length : Math.max(0, orderedPool.length - 1);
    const secureCount = Math.min(desiredBreaches, maxAllowed);
    if (secureCount < 3) return null;
    breaches = new Set(orderedPool.slice(0, secureCount));
  } else if (winType === 'DEFEND') {
    // HOLD_ZONE : carrefour central (2 à 4 accès), jamais sur deploy, brèches proches.
    const centerCx = (CW - 1) / 2;
    const centerCy = (CH - 1) / 2;
    const holdCandidates = [...Array(total).keys()].filter(
      (i) => i !== deploy && degree(i) >= 2 && degree(i) <= 4,
    );
    if (holdCandidates.length === 0) return null;
    const scoreHold = (i: number): number => {
      const centerDist = Math.abs(cxOf(i) - centerCx) + Math.abs(cyOf(i) - centerCy);
      return (i !== start ? 100 : 0) + degree(i) * 5 - centerDist * 2;
    };
    const bestHoldScore = Math.max(...holdCandidates.map(scoreHold));
    objective = rng.pick(holdCandidates.filter((i) => scoreHold(i) === bestHoldScore));

    const holdMacroDist = macroBfsFrom(objective);
    const breachPool = rng.shuffle(
      leaves.filter((i) => i !== objective && (macroDist.get(i) ?? 0) >= 2),
    );
    const breachCount = Math.min(profile.entryPointCount, breachPool.length);
    if (breachCount < 2) return null;
    breaches = new Set(
      breachPool
        .sort((x, y) => (holdMacroDist.get(x) ?? 99) - (holdMacroDist.get(y) ?? 99))
        .slice(0, breachCount),
    );
  } else if (winType === 'PURGE_ROOM') {
    const desiredSectors =
      profile.tier <= 1 ? 1 : profile.tier === 2 ? 2 : rng.chance(0.45) ? 2 : 3;
    const farLeaves = rng.shuffle(leaves.filter((i) => (macroDist.get(i) ?? 0) >= 2));
    if (farLeaves.length < 2) return null;

    if (desiredSectors === 1) {
      const breachCount = Math.min(profile.entryPointCount, farLeaves.length);
      breaches = new Set(
        farLeaves
          .sort((x, y) => (macroDist.get(y) ?? 0) - (macroDist.get(x) ?? 0))
          .slice(0, breachCount),
      );
      const candidates = [...Array(total).keys()].filter(
        (i) => i !== deploy && !breaches.has(i) && i !== start,
      );
      if (candidates.length === 0) return null;
      const far = Math.max(...candidates.map((i) => macroDist.get(i) ?? 0));
      objective = rng.pick(candidates.filter((i) => (macroDist.get(i) ?? 0) === far));
      sectorCells.push(objective);
    } else {
      const candidates = [...Array(total).keys()].filter((i) => i !== deploy && i !== start);
      const distMap = new Map<number, Map<number, number>>();
      for (const c of candidates) distMap.set(c, macroBfsFrom(c));
      const farLeafSet = new Set(farLeaves);

      const pickTuples = (k: number): number[][] => {
        const out: number[][] = [];
        const walk = (startIdx: number, cur: number[]) => {
          if (cur.length === k) {
            const usedLeaves = cur.filter((c) => farLeafSet.has(c)).length;
            if (farLeaves.length - usedLeaves < 2) return;
            if (!isExtractionAtEntry) {
              const remainingFree = total - 1 - k - 2;
              if (remainingFree < 1) return;
            }
            out.push([...cur]);
            return;
          }
          for (let idx = startIdx; idx < candidates.length; idx++) {
            const c = candidates[idx];
            if (cur.some((prev) => hasMacroEdge(prev, c))) continue;
            cur.push(c);
            walk(idx + 1, cur);
            cur.pop();
          }
        };
        walk(0, []);
        return out;
      };

      let tuples = pickTuples(desiredSectors);
      if (tuples.length === 0 && desiredSectors === 3 && attempt >= Math.floor(MAX_GEN_ATTEMPTS / 2)) {
        tuples = pickTuples(2);
      }
      if (tuples.length === 0) return null;

      const scoreTuple = (t: number[]): number => {
        const branches = new Set(t.map((c) => branchOf.get(c) ?? -1).filter((b) => b >= 0));
        let minPairMacro = Infinity;
        let minMan = Infinity;
        for (let a = 0; a < t.length; a++) {
          for (let b = a + 1; b < t.length; b++) {
            const md = distMap.get(t[a])?.get(t[b]) ?? 0;
            if (md < minPairMacro) minPairMacro = md;
            const man = Math.abs(cxOf(t[a]) - cxOf(t[b])) + Math.abs(cyOf(t[a]) - cyOf(t[b]));
            if (man < minMan) minMan = man;
          }
        }
        const avgDist = t.reduce((s, c) => s + (macroDist.get(c) ?? 0), 0) / t.length;
        return branches.size * 1000 + minPairMacro * 100 + minMan * 20 + avgDist * 5;
      };
      const scored = tuples.map((t) => ({ t, score: scoreTuple(t) }));
      const maxScore = Math.max(...scored.map((s) => s.score));
      const best = scored.filter((s) => s.score >= maxScore - 10).map((s) => s.t);
      const chosenTuple = rng.pick(best);
      sectorCells.push(...chosenTuple);
      objective = sectorCells[0];

      const sectorSet = new Set(sectorCells);
      const availLeaves = farLeaves.filter((i) => !sectorSet.has(i));
      const reserveForExt = isExtractionAtEntry ? 0 : 1;
      const nonSectorNonDeploy = [...Array(total).keys()].filter(
        (i) => i !== deploy && !sectorSet.has(i),
      ).length;
      const maxBreachesAllowed = Math.max(2, nonSectorNonDeploy - reserveForExt);
      const breachCount = Math.min(profile.entryPointCount, availLeaves.length, maxBreachesAllowed);
      if (breachCount < 2) return null;
      breaches = new Set(
        availLeaves
          .sort((x, y) => (macroDist.get(y) ?? 0) - (macroDist.get(x) ?? 0))
          .slice(0, breachCount),
      );
    }
  } else {
    const breachPool = rng.shuffle(leaves.filter((i) => (macroDist.get(i) ?? 0) >= 2));
    // On réserve d'abord les brèches (au moins 2), l'objectif prend la cellule la plus lointaine restante.
    const breachCount = Math.min(profile.entryPointCount, breachPool.length);
    if (breachCount < 2) return null;
    breaches = new Set(
      breachPool
        .sort((x, y) => (macroDist.get(y) ?? 0) - (macroDist.get(x) ?? 0))
        .slice(0, breachCount),
    );
    const needsObjectiveRoom = winType === 'BOX_RETRIEVAL' || winType === 'ASSASSINATION';
    if (needsObjectiveRoom) {
      const candidates = [...Array(total).keys()].filter(
        (i) => i !== deploy && !breaches.has(i) && i !== start,
      );
      if (candidates.length === 0) return null;
      const far = Math.max(...candidates.map((i) => macroDist.get(i) ?? 0));
      objective = rng.pick(candidates.filter((i) => (macroDist.get(i) ?? 0) === far));
    }
  }
  const sectorSet = new Set(sectorCells);

  let extractionCell = -1;
  if (!isExtractionAtEntry) {
    let extCandidates = [...Array(total).keys()].filter(
      (i) => i !== deploy && !breaches.has(i) && i !== objective && !sectorSet.has(i),
    );
    if (extCandidates.length === 0 && breaches.size > 2) {
      const removable = [...breaches].sort(
        (a, b) => (macroDist.get(a) ?? 0) - (macroDist.get(b) ?? 0),
      )[0];
      if (removable !== undefined) {
        breaches.delete(removable);
        extCandidates = [removable];
      }
    }
    if (extCandidates.length === 0) return null;
    const farCandidates = extCandidates.filter(
      (i) => i !== start && (macroDist.get(i) ?? 0) >= 2,
    );
    const pool = farCandidates.length > 0 ? farCandidates : extCandidates;
    if (objective >= 0) {
      const objDist = new Map<number, number>([[objective, 0]]);
      const q = [objective];
      while (q.length) {
        const cur = q.shift()!;
        for (const e of edges.values()) {
          const j = e.a === cur ? e.b : e.b === cur ? e.a : -1;
          if (j >= 0 && !objDist.has(j)) {
            objDist.set(j, objDist.get(cur)! + 1);
            q.push(j);
          }
        }
      }
      const bestScore = Math.max(
        ...pool.map((i) => Math.min(macroDist.get(i) ?? 0, objDist.get(i) ?? 0)),
      );
      extractionCell = rng.pick(
        pool.filter((i) => Math.min(macroDist.get(i) ?? 0, objDist.get(i) ?? 0) === bestScore),
      );
    } else {
      const far = Math.max(...pool.map((i) => macroDist.get(i) ?? 0));
      extractionCell = rng.pick(pool.filter((i) => (macroDist.get(i) ?? 0) === far));
    }
  }

  // 4. Instanciation des tronçons.
  const library = [...SEGMENT_LIBRARY, ...(options.customSegments ?? [])];
  const placed: PlacedSegment[] = [];
  let holdTemplate: RoomTemplate | null = null;
  for (let i = 0; i < total; i++) {
    const sockets = socketsOf(i);
    let seg: PlacedSegment;
    if (i === deploy) {
      seg = buildDeploy(1, sockets[1] ?? [NARROW_LANE]);
    } else if (winType === 'PURGE_ROOM' && sectorSet.has(i)) {
      const tpl = rng.pick(PURGE_ROOM_TEMPLATES);
      seg = buildRoom(tpl, sockets, 'objectif');
    } else if (i === objective) {
      if (winType === 'DEFEND') {
        holdTemplate = rng.pick(HOLD_ZONE_TEMPLATES);
        seg = buildRoom(holdTemplate, sockets, 'objectif');
      } else {
        const tpl = rng.pick(
          winType === 'ASSASSINATION' ? BOSS_ROOM_TEMPLATES : BLACK_BOX_ROOM_TEMPLATES,
        );
        seg = buildRoom(tpl, sockets, 'objectif');
      }
    } else if (i === extractionCell) {
      seg = buildRoom(EXTRACTION_ROOM_TEMPLATE, sockets, 'baie');
    } else if (breaches.has(i)) {
      if (winType === 'SECURE' && degree(i) >= 2) {
        seg = buildSecureBreachRoom(sockets, rng.int(0, 3));
      } else {
        const drawn = rng.chance(customChance)
          ? fitFromLibrary(library, ['breche'], sockets, rng)
          : null;
        seg = drawn ?? buildBreach(sockets, rng.pick([0, 0, -1, 1] as const));
      }
    } else if (degree(i) === 1) {
      const tpl = rng.pick(ROOM_TEMPLATES);
      seg = buildRoom(tpl, sockets, 'impasse');
    } else {
      const drawn = rng.chance(customChance)
        ? fitFromLibrary(library, ['couloir', 'coude', 'te', 'carrefour', 'baie'], sockets, rng)
        : null;
      if (drawn) seg = drawn;
      else if (rng.chance(roomChance))
        seg = buildRoom(rng.pick(ROOM_TEMPLATES.filter((t) => !t.deadEnd)), sockets);
      else seg = buildCorridor(sockets);
    }
    placed.push(seg);
  }

  // 5. Assemblage de la grille.
  const S = SEGMENT_SIZE;
  const W = CW * S;
  const H = CH * S;
  const map: TileType[][] = Array.from({ length: H }, () =>
    Array.from({ length: W }, (): TileType => 0),
  );
  const doorList: [number, number, number, number][] = [];
  const wideList: [number, number, number, number][] = [];
  let spawns: { x: number; y: number; dir: Direction }[] = [];
  let blackBoxPos: Point | null = null;
  let purgeRoomCenter: Point | null = null;
  let bossLocal: MissionBossSpec | null = null;
  const bossRoomLocalTiles: Point[] = [];
  const holdZoneLocalTiles: Point[] = [];
  const sectorLocalTiles: Point[][] = [];
  const extractionLocalTiles: Point[] = [];
  placed.forEach((seg, i) => {
    const ox = cxOf(i) * S;
    const oy = cyOf(i) * S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) map[oy + y][ox + x] = seg.tiles[y][x];
    for (const [x1, y1, x2, y2] of seg.doors ?? [])
      doorList.push([ox + x1, oy + y1, ox + x2, oy + y2]);
    for (const [x1, y1, x2, y2] of seg.wideDoors ?? [])
      wideList.push([ox + x1, oy + y1, ox + x2, oy + y2]);
    if (seg.spawns) spawns = seg.spawns.map((p) => ({ x: ox + p.x, y: oy + p.y, dir: p.dir }));
    if (i === objective && seg.blackBox)
      blackBoxPos = { x: ox + seg.blackBox.x, y: oy + seg.blackBox.y };
    if (i === objective && seg.purgeCenter)
      purgeRoomCenter = { x: ox + seg.purgeCenter.x, y: oy + seg.purgeCenter.y };
    if (winType === 'PURGE_ROOM' && sectorSet.has(i)) {
      const tilesInSec: Point[] = [];
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          if (seg.tiles[y][x] === 3) tilesInSec.push({ x: ox + x, y: oy + y });
        }
      }
      if (tilesInSec.length > 0) sectorLocalTiles.push(tilesInSec);
    }
    if (i === objective && winType === 'DEFEND' && holdTemplate) {
      const h = holdTemplate.pattern.length;
      const w = holdTemplate.pattern[0].length;
      const lx0 = Math.floor((S - w) / 2);
      const ly0 = Math.floor((S - h) / 2);
      const lx1 = lx0 + w - 1;
      const ly1 = ly0 + h - 1;
      for (let y = ly0; y <= ly1; y++) {
        for (let x = lx0; x <= lx1; x++) {
          if (seg.tiles[y][x] !== 0) holdZoneLocalTiles.push({ x: ox + x, y: oy + y });
        }
      }
      // Portes obligatoires sur chaque accès (2 à 4) à la frontière exacte de HOLD_ZONE
      const sockets = socketsOf(i);
      for (const side of [0, 1, 2, 3] as const) {
        const lanes = sockets[side];
        if (!lanes || lanes.length === 0) continue;
        let doorEdge: [number, number, number, number];
        if (side === 0) doorEdge = [ox + lanes[0], oy + ly0 - 1, ox + lanes[0], oy + ly0];
        else if (side === 1) doorEdge = [ox + lx1, oy + lanes[0], ox + lx1 + 1, oy + lanes[0]];
        else if (side === 2) doorEdge = [ox + lanes[0], oy + ly1, ox + lanes[0], oy + ly1 + 1];
        else doorEdge = [ox + lx0 - 1, oy + lanes[0], ox + lx0, oy + lanes[0]];
        if (lanes.length === 2) wideList.push(doorEdge);
        else doorList.push(doorEdge);
      }
    }
    if (i === objective && winType === 'ASSASSINATION') {
      for (let y = 1; y <= S - 2; y++) {
        for (let x = 1; x <= S - 2; x++) {
          if (seg.tiles[y][x] !== 0) bossRoomLocalTiles.push({ x: ox + x, y: oy + y });
        }
      }
      if (bossRoomLocalTiles.length > 0) {
        const centerX = ox + 3;
        const centerY = oy + 3;
        const sortedByCenter = [...bossRoomLocalTiles].sort(
          (a, b) =>
            Math.abs(a.x - centerX) +
              Math.abs(a.y - centerY) -
              (Math.abs(b.x - centerX) + Math.abs(b.y - centerY)) ||
            a.y - b.y ||
            a.x - b.x,
        );
        const bossTile = sortedByCenter[0];
        const bossPreset: MissionBossSpec['presetId'] =
          profile.tier >= 3
            ? rng.chance(0.65)
              ? 'mycelium_mother'
              : 'spored_brute'
            : rng.chance(0.35)
              ? 'mycelium_mother'
              : 'spored_brute';
        const escortTarget = profile.tier <= 1 ? 0 : profile.tier <= 3 ? 1 : 2;
        const escortTiles = bossRoomLocalTiles
          .filter((p) => p.x !== bossTile.x || p.y !== bossTile.y)
          .sort(
            (a, b) =>
              Math.abs(a.x - bossTile.x) +
                Math.abs(a.y - bossTile.y) -
                (Math.abs(b.x - bossTile.x) + Math.abs(b.y - bossTile.y)) ||
              a.y - b.y ||
              a.x - b.x,
          )
          .slice(0, escortTarget);
        bossLocal = {
          presetId: bossPreset,
          x: bossTile.x,
          y: bossTile.y,
          dir: 3,
          ...(escortTiles.length > 0
            ? {
                escort: escortTiles.map((ep, idx) => ({
                  presetId: idx % 2 === 1 && profile.tier >= 2 ? 'spored_creeper' : 'spored',
                  x: ep.x,
                  y: ep.y,
                  dir: 3 as Direction,
                })),
              }
            : {}),
        };
      }
    }
    if (i === extractionCell) {
      for (let y = 2; y <= 4; y++) {
        for (let x = 2; x <= 4; x++) {
          if (seg.tiles[y][x] !== 0) extractionLocalTiles.push({ x: ox + x, y: oy + y });
        }
      }
    }
  });
  if (spawns.length !== RULES.maxSquad) return null;

  // 6. Sas aux raccords.
  interface Joint {
    edge: MacroEdge;
    first: [number, number, number, number];
    wide: boolean;
    cells: Point[];
  }
  // Le raccord du déploiement n'a pas de sas par défaut (le sas est à la sortie de la baie),
  // mais il peut en recevoir un pour couper une ligne droite trop longue.
  const joints: Joint[] = [...edges.values()].map((e) => {
    // Orienter : `lo` = cellule à gauche / en haut.
    const horizontal = e.side === 1 || e.side === 3;
    const lo = e.side === 1 || e.side === 2 ? e.a : e.b;
    const lx = cxOf(lo) * S;
    const ly = cyOf(lo) * S;
    const o = e.lanes[0];
    const first: [number, number, number, number] = horizontal
      ? [lx + S - 1, ly + o, lx + S, ly + o]
      : [lx + o, ly + S - 1, lx + o, ly + S];
    const cellsTouched = e.lanes.flatMap((l) =>
      horizontal
        ? [
            { x: lx + S - 1, y: ly + l },
            { x: lx + S, y: ly + l },
          ]
        : [
            { x: lx + l, y: ly + S - 1 },
            { x: lx + l, y: ly + S },
          ],
    );
    return { edge: e, first, wide: e.lanes.length === 2, cells: cellsTouched };
  });
  const chosen = new Set<number>();
  joints.forEach((j, k) => {
    if (j.edge.a === deploy || j.edge.b === deploy) return;
    const isHoldJoint =
      winType === 'DEFEND' && (j.edge.a === objective || j.edge.b === objective);
    if (isHoldJoint) return;
    const touchesObjective =
      j.edge.a === objective ||
      j.edge.b === objective ||
      sectorSet.has(j.edge.a) ||
      sectorSet.has(j.edge.b);
    const touchesExtraction =
      extractionCell >= 0 && (j.edge.a === extractionCell || j.edge.b === extractionCell);
    if (touchesObjective || touchesExtraction || rng.chance(0.55)) chosen.add(k);
  });

  const doorSetFor = (): Set<string> => {
    const set = new Set<string>();
    const add = (e: [number, number, number, number]) => set.add(getEdgeKey(...e));
    for (const d of doorList) add(d);
    for (const d of wideList) {
      add(d);
      add(getWideDoorTwinEdge(...d));
    }
    for (const k of chosen) {
      add(joints[k].first);
      if (joints[k].wide) add(getWideDoorTwinEdge(...joints[k].first));
    }
    return set;
  };

  // Découpe des lignes droites trop longues : sas au raccord traversé par la ligne.
  for (let guard = 0; guard < joints.length; guard++) {
    const run = findLongestUnbrokenRun(map, doorSetFor());
    if (run.length <= CORRIDOR_BOUNDS.MAX_UNBROKEN_STRAIGHT) break;
    const runKeys = new Set(run.cells.map((c) => `${c.x},${c.y}`));
    const k = joints.findIndex(
      (j, jk) => !chosen.has(jk) && j.cells.filter((c) => runKeys.has(`${c.x},${c.y}`)).length >= 2,
    );
    if (k < 0) break;
    chosen.add(k);
  }
  // Nombre minimal de sas.
  let walkable = 0;
  for (const row of map) for (const t of row) if (t !== 0) walkable++;
  const { minDoors, maxDoors } = getDoorBounds(walkable);
  const doorGroups = () => doorList.length + wideList.length + chosen.size;
  for (const k of rng.shuffle([...joints.keys()])) {
    if (doorGroups() >= minDoors) break;
    chosen.add(k);
  }
  if (doorGroups() > maxDoors) return null;
  for (const k of chosen) (joints[k].wide ? wideList : doorList).push(joints[k].first);

  // 7. Échos initiaux : loin du déploiement, hors de vue au tour 1.
  const proto: MissionDef = {
    id: 'proto',
    code: '',
    title: '',
    shortObj: '',
    desc: '',
    winType,
    winTarget: 1,
    blackBoxPos,
    map,
    doors: doorList,
    wideDoors: wideList,
    salvagers: spawns,
    initialBlips: [],
  };
  const board = buildBoardFromMission(proto);
  const losState = {
    cols: W,
    rows: H,
    grid: map,
    fireTiles: {},
    doors: board.doors,
    salvagers: spawns.map((m, k) => ({
      id: `m${k + 1}`,
      code: 'M',
      name: 'M',
      role: 'SALVAGER' as const,
      weapon: '',
      isTorch: false,
      meleeBonus: 0,
      x: m.x,
      y: m.y,
      dir: m.dir,
      ap: RULES.salvagerAp,
      alive: true,
      overwatch: false,
      jammed: false,
      guard: false,
      hasBlackBox: false,
      ammo: 99,
      sustainedTarget: null,
    })),
    spored: [],
    blips: [],
  };
  // Tirages isolés : le placement des Échos (distance d'apparition, nombre d'Échos) et
  // l'orientation finale ne décalent pas le flux principal. Modifier ces réglages du profil
  // garde donc la même carte, au placement des Échos près (banc d'équilibrage).
  const blipRng = rng.fork(0xb11b);
  const finishRng = rng.fork(0xf1a5);
  const rewardRng = rng.fork(0x52455744);
  const dist = computeBfsDistances(map, spawns);
  const entries = board.entryPoints;
  const blipCandidates: { pt: Point; priority: number }[] = [];
  const holdZoneLocalSet = new Set(holdZoneLocalTiles.map((p) => `${p.x},${p.y}`));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = map[y][x];
      if (t !== 1 && t !== 5) continue;
      if (holdZoneLocalSet.has(`${x},${y}`)) continue;
      const bb = blackBoxPos as Point | null;
      if (bb && bb.x === x && bb.y === y) continue;
      const bossSpec = bossLocal as MissionBossSpec | null;
      if (
        bossSpec &&
        ((bossSpec.x === x && bossSpec.y === y) ||
          bossSpec.escort?.some((esc) => esc.x === x && esc.y === y))
      ) {
        continue;
      }
      const d = dist.get(`${x},${y}`);
      if (d === undefined || d < profile.minSpawnDistance) continue;
      if (
        losState.salvagers.some((m) =>
          hasLineOfSight(losState, m.x, m.y, m.dir, x, y, RULES.riveterRange),
        )
      )
        continue;
      const nearEntry = entries.some((e) => Math.abs(e.x - x) + Math.abs(e.y - y) <= 2);
      blipCandidates.push({ pt: { x, y }, priority: t === 5 ? 0 : nearEntry ? 1 : 2 });
    }
  }
  const ordered = blipRng.shuffle(blipCandidates).sort((a, b) => a.priority - b.priority);
  const initialBlips: Point[] = [];
  for (const spacing of [3, 1]) {
    for (const c of ordered) {
      if (initialBlips.length >= profile.initialBlipCount) break;
      if (initialBlips.some((b) => Math.abs(b.x - c.pt.x) + Math.abs(b.y - c.pt.y) < spacing))
        continue;
      initialBlips.push(c.pt);
    }
  }

  // 8. Orientation finale (miroirs), objectif et textes.
  const flipX = finishRng.chance(0.5);
  const flipY = finishRng.chance(0.5);
  const tp = (p: Point): Point => ({ x: flipX ? W - 1 - p.x : p.x, y: flipY ? H - 1 - p.y : p.y });
  const td = (d: Direction): Direction => {
    let r = d;
    if (flipX && (r === 1 || r === 3)) r = r === 1 ? 3 : 1;
    if (flipY && (r === 0 || r === 2)) r = r === 0 ? 2 : 0;
    return r;
  };
  const te = ([x1, y1, x2, y2]: [number, number, number, number]): [
    number,
    number,
    number,
    number,
  ] => {
    const a = tp({ x: x1, y: y1 });
    const b = tp({ x: x2, y: y2 });
    return [a.x, a.y, b.x, b.y];
  };
  const finalMap: TileType[][] = Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (__, x) => map[flipY ? H - 1 - y : y][flipX ? W - 1 - x : x]),
  );
  const finalWide = wideList.map((d) => {
    const a = te(d);
    const b = te(getWideDoorTwinEdge(...d));
    const rank = (e: number[]) => Math.min(e[0], e[2]) + Math.min(e[1], e[3]);
    return rank(a) <= rank(b) ? a : b;
  });
  const entryTiles: Point[] = [];
  const spawnTiles: Point[] = [];
  const controlRoomTiles: Point[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = finalMap[y][x];
      if (t === 4) entryTiles.push({ x, y });
      else if (t === 5) spawnTiles.push({ x, y });
      else if (t === 3) controlRoomTiles.push({ x, y });
    }
  }
  const extractionTiles: Point[] = isExtractionAtEntry
    ? entryTiles.map((p) => ({ ...p }))
    : extractionLocalTiles.map(tp);

  const orientedSalvagers = spawns.map((s) => ({ ...tp(s), dir: td(s.dir) }));
  const orientedBlips = initialBlips.map(tp);
  const orientedBlackBox = blackBoxPos ? tp(blackBoxPos) : null;
  const orientedPurgeCenter = purgeRoomCenter ? tp(purgeRoomCenter) : null;
  const orientedHoldZoneTiles = holdZoneLocalTiles.map(tp);

  // Secteurs infestés orientés et triés du plus proche au plus lointain du déploiement
  let infestedSectors: InfestedSectorSpec[] | undefined;
  if (winType === 'PURGE_ROOM' && sectorLocalTiles.length > 0) {
    const finalBfs = computeBfsDistances(finalMap, orientedSalvagers);
    const groups = sectorLocalTiles
      .map((grp) => {
        const tiles = grp.map(tp);
        const cx = Math.round(tiles.reduce((acc, p) => acc + p.x, 0) / tiles.length);
        const cy = Math.round(tiles.reduce((acc, p) => acc + p.y, 0) / tiles.length);
        const center = tiles.find((p) => p.x === cx && p.y === cy) ?? tiles[0];
        const minDist = Math.min(
          ...tiles.map((t) => finalBfs.get(`${t.x},${t.y}`) ?? Number.MAX_SAFE_INTEGER),
        );
        return { tiles, center, minDist };
      })
      .sort((a, b) => a.minDist - b.minDist || a.center.y - b.center.y || a.center.x - b.center.x);
    infestedSectors = groups.map((g, k) => ({
      id: `sector-${k + 1}`,
      label: groups.length === 1 ? 'Baie des Réacteurs' : `Secteur S${k + 1}`,
      center: g.center,
      tiles: g.tiles,
    }));
  }

  const meta = makeMissionTitle(level, winType, finishRng);
  const sectorCount = infestedSectors?.length ?? 1;
  const winTarget =
    winType === 'KILL_COUNT'
      ? profile.killTarget
      : winType === 'SURVIVE_TURNS'
        ? profile.surviveTarget
        : winType === 'DEFEND'
          ? profile.defendTarget
          : winType === 'PURGE_ROOM'
            ? sectorCount
            : winType === 'SECURE'
              ? spawnTiles.length >= 4
                ? spawnTiles.length - 1
                : spawnTiles.length
              : 1;
  const maxTurns =
    winType === 'SURVIVE_TURNS'
      ? null
      : winType === 'KILL_COUNT'
        ? Math.min(28, winTarget + 10)
        : winType === 'DEFEND'
          ? Math.max(winTarget + 12, Math.round(16 + total * 1.5))
          : winType === 'BOX_RETRIEVAL'
            ? Math.round(16 + total * 1.8)
            : winType === 'SECURE'
              ? Math.round(18 + total * 1.8 + Math.max(0, winTarget - 1) * 3)
              : winType === 'ASSASSINATION'
              ? Math.round(16 + total * 1.6)
              : Math.round(14 + total * 1.5 + Math.max(0, sectorCount - 1) * 3);
  const reinforce = resolveMissionReinforceBalance(profile, winType, sectorCount);
  const balance: MissionBalanceConfig = {
    difficultyBudget: profile.difficultyBudget,
    tier: profile.tier,
    maxTurns,
    cpBonus: profile.cpBonus,
    reinforcePerTurn: reinforce.reinforcePerTurn,
    reinforceRampTurn: reinforce.reinforceRampTurn,
    maxBlipSize: profile.maxBlipSize,
    maxActiveSpored: reinforce.maxActiveSpored,
    minSpawnDistance: profile.minSpawnDistance,
  };
  const bossSpecRaw = bossLocal as MissionBossSpec | null;
  const orientedBoss: MissionBossSpec | null = bossSpecRaw
    ? {
        presetId: bossSpecRaw.presetId,
        ...tp(bossSpecRaw),
        dir: td(bossSpecRaw.dir),
        ...(bossSpecRaw.escort
          ? {
              escort: bossSpecRaw.escort.map((esc) => ({
                presetId: esc.presetId,
                ...tp(esc),
                dir: td(esc.dir),
              })),
            }
          : {}),
      }
    : null;
  const orientedBossRoomTiles = bossRoomLocalTiles.map(tp);
  const shortObj =
    winType === 'KILL_COUNT'
      ? `Abattre ${winTarget} Sporulés`
      : winType === 'SURVIVE_TURNS'
        ? `Survivre ${winTarget} tours`
        : winType === 'DEFEND'
          ? `Tenir la zone ${winTarget} tours`
          : winType === 'PURGE_ROOM' && sectorCount > 1
            ? `Purger ${sectorCount} secteurs`
            : winType === 'SECURE'
              ? `Sceller ${winTarget}/${spawnTiles.length} brèches`
              : winType === 'ASSASSINATION' && orientedBoss
                ? `Éliminer ${orientedBoss.presetId === 'mycelium_mother' ? 'le Mycète-Mère' : 'la Souche Alpha'}`
                : meta.shortObj;
  const baseDesc =
    winType === 'PURGE_ROOM' && sectorCount > 1
      ? `Secteur #${level} (${meta.title}) : escortez Zora (Chalumeau Purgeur) sur ${sectorCount} branches distinctes pour incinérer les ${sectorCount} secteurs infestés (${infestedSectors!.map((s) => s.label).join(', ')}).`
      : meta.desc;
  const desc =
    !isExtractionAtEntry && winType === 'BOX_RETRIEVAL'
      ? `Secteur #${level} (${meta.title}) : récupérez la Boîte Noire B-09 (icône cyan), puis repliez-la vers la zone d'extraction distante.`
      : !isExtractionAtEntry
        ? `${baseDesc} Une fois l'objectif rempli, repliez l'escouade dans la zone d'extraction distante.`
        : winType === 'BOX_RETRIEVAL' || winType === 'DEFEND'
          ? baseDesc
          : `${baseDesc} Une fois l'objectif rempli, repliez l'escouade vers la zone d'extraction.`;

  const orientedDoors = doorList.map(te);
  const doorEdges: BlueprintDoorEdge[] = [
    ...orientedDoors.map((e) => makeBlueprintDoorEdge('SINGLE', e)),
    ...finalWide.map((e) => makeBlueprintDoorEdge('WIDE', e)),
  ];
  const resolvedPurgeCenter = infestedSectors?.[0]?.center ?? orientedPurgeCenter;
  const layout = placed.map((seg, i) => ({
    cx: cxOf(i),
    cy: cyOf(i),
    kind: seg.kind,
    sourceId: seg.sourceId,
  }));

  const blueprintBase = {
    version: 1 as const,
    seed,
    level,
    cols: W,
    rows: H,
    tiles: finalMap,
    doorEdges,
    entry: {
      tiles: entryTiles,
      salvagers: orientedSalvagers,
    },
    extraction: {
      isExtractionAtEntry,
      tiles: extractionTiles,
    },
    spawns: spawnTiles,
    initialBlips: orientedBlips,
    objective: {
      winType,
      winTarget,
      maxTurns,
      blackBoxPos: orientedBlackBox,
      purgeRoomCenter: resolvedPurgeCenter,
      controlRoomTiles,
      ...(orientedBoss ? { boss: orientedBoss } : {}),
      ...(orientedBossRoomTiles.length > 0 ? { bossRoomTiles: orientedBossRoomTiles } : {}),
      ...(orientedHoldZoneTiles.length > 0 ? { holdZoneTiles: orientedHoldZoneTiles } : {}),
      ...(infestedSectors && infestedSectors.length > 0 ? { infestedSectors } : {}),
    },
    tier: profile.tier,
    difficultyBudget: profile.difficultyBudget,
    balance,
    title: meta.title,
    shortObj,
    desc,
    myceliumMother: profile.tier >= 3,
    layout,
  };

  return {
    ...blueprintBase,
    rewards: selectBlueprintRewards(blueprintBase, rewardRng),
  };
}

function fitFromLibrary(
  library: readonly SegmentDef[],
  kinds: readonly SegmentKind[],
  sockets: SegmentSockets,
  rng: SeededRng,
): PlacedSegment | null {
  for (const def of rng.shuffle(library.filter((d) => kinds.includes(d.kind)))) {
    const fit = fitSegmentDef(def, sockets);
    if (fit) return fit;
  }
  return null;
}
