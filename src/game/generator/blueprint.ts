import { getEdgeKey, getWideDoorTwinEdge } from '../board';
import { LOOT_CATALOG, LOOT_KINDS } from '../lootCatalog';
import { hashString, type SeededRng } from '../rng';
import type {
  InfestedSectorSpec,
  LootKind,
  MissionBalanceConfig,
  MissionBossSpec,
  MissionSalvagerSpawn,
  Point,
  TileType,
  WinType,
} from '../types';
import { computeBfsDistances, getWalkableNeighbors } from './gridAnalysis';
import type { SegmentLayoutCell } from './segments/assemble';

/** Nature d'une arête de sas dans le modèle intermédiaire. */
export type BlueprintDoorKind = 'SINGLE' | 'WIDE';

/**
 * Sas étanche positionné sur une **arête** entre deux cases orthogonales praticables.
 * Capture la dualité réelle du moteur : les cloisons sont portées par les tuiles (`0`),
 * tandis que les portes vivent sur les arêtes indexées par `getEdgeKey`.
 */
export interface BlueprintDoorEdge {
  /** Clé canonique de l'arête (`getEdgeKey(x1, y1, x2, y2)`). */
  key: string;
  kind: BlueprintDoorKind;
  /** Coordonnées `[x1, y1, x2, y2]` de l'arête (ou du premier battant si `WIDE`). */
  edge: [number, number, number, number];
  /** Clé canonique du second battant lorsque `kind === 'WIDE'`. */
  twinKey?: string;
  /** Coordonnées `[x1, y1, x2, y2]` du second battant lorsque `kind === 'WIDE'`. */
  twinEdge?: [number, number, number, number];
}

/** Emplacement de butin optionnel (`REWARD`) hors du chemin critique principal. */
export interface BlueprintReward {
  id: string;
  kind: LootKind;
  x: number;
  y: number;
  /** Détour (en cases) ajouté au trajet optimal (`4..12` visé). */
  detourTiles: number;
}

/** Bornes cibles du détour imposé aux récompenses optionnelles. */
export const REWARD_DETOUR_BOUNDS = {
  MIN_TILES: 4,
  MAX_TILES: 12,
  MIN_COUNT: 1,
  MAX_COUNT: 3,
} as const;

/**
 * Modèle intermédiaire sérialisable et déterministe d'un niveau généré.
 *
 * Modélise explicitement la dualité topologique de Terra Nullius :
 * - grille de tuiles `tiles` (`0` = cloison/vide, `1` = coursive/salle, `3` = baie spéciale,
 *   `4` = zone `ENTRY`, `5` = brèche `SPAWN`) ;
 * - arêtes de sas `doorEdges` indexées par `getEdgeKey` (simples et larges 2 cases) ;
 * - `entry` (baie de déploiement dimensionnée pour 5 Ferrailleurs) ;
 * - `extraction` (confondue avec `entry` si `isExtractionAtEntry === true`, ou distante) ;
 * - `spawns` (brèches d'accès ennemis) et `initialBlips` ;
 * - `rewards` (butin optionnel en détour du chemin critique) ;
 * - métadonnées d'objectif, de palier et d'équilibrage.
 */
export interface LevelBlueprint {
  version: 1;
  seed: number;
  level: number;
  cols: number;
  rows: number;
  tiles: TileType[][];
  doorEdges: BlueprintDoorEdge[];
  entry: {
    tiles: Point[];
    salvagers: MissionSalvagerSpawn[];
  };
  extraction: {
    isExtractionAtEntry: boolean;
    tiles: Point[];
  };
  spawns: Point[];
  initialBlips: Point[];
  rewards: BlueprintReward[];
  objective: {
    winType: Exclude<WinType, 'REACH_EXIT'>;
    winTarget: number;
    maxTurns: number | null;
    blackBoxPos: Point | null;
    purgeRoomCenter: Point | null;
    controlRoomTiles: Point[];
    boss?: MissionBossSpec | null;
    bossRoomTiles?: Point[];
    holdZoneTiles?: Point[];
    infestedSectors?: InfestedSectorSpec[];
  };
  tier: number;
  difficultyBudget: number;
  balance: MissionBalanceConfig;
  title: string;
  shortObj: string;
  desc: string;
  myceliumMother: boolean;
  layout: SegmentLayoutCell[];
}

/**
 * Empreinte hexadécimale déterministe 64 bits d'un `LevelBlueprint`.
 * Deux générations d'une même `(seed, missionType, options)` produisent la même empreinte.
 */
export function hashBlueprint(bp: LevelBlueprint): string {
  const payload = JSON.stringify(bp);
  const h1 = hashString(payload).toString(16).padStart(8, '0');
  const h2 = hashString(`bp:${payload.length}:${payload}`).toString(16).padStart(8, '0');
  return `${h1}${h2}`;
}

/** Construit un `BlueprintDoorEdge` canonique à partir d'une arête simple ou large. */
export function makeBlueprintDoorEdge(
  kind: BlueprintDoorKind,
  edge: [number, number, number, number],
): BlueprintDoorEdge {
  const key = getEdgeKey(...edge);
  if (kind === 'WIDE') {
    const twinEdge = getWideDoorTwinEdge(...edge);
    const twinKey = getEdgeKey(...twinEdge);
    return { key, kind, edge: [...edge], twinKey, twinEdge };
  }
  return { key, kind, edge: [...edge] };
}

function pickLootKindForReward(roll: number): LootKind {
  const totalWeight = LOOT_KINDS.reduce((sum, k) => sum + LOOT_CATALOG[k].weight, 0);
  let cursor = roll * totalWeight;
  for (const kind of LOOT_KINDS) {
    const w = LOOT_CATALOG[kind].weight;
    if (cursor < w) return kind;
    cursor -= w;
  }
  return 'SAMPLE';
}

function resolveCriticalAnchors(bp: {
  tiles: TileType[][];
  entry: { tiles: Point[]; salvagers: MissionSalvagerSpawn[] };
  extraction: { isExtractionAtEntry: boolean; tiles: Point[] };
  spawns?: Point[];
  objective: {
    winType: Exclude<WinType, 'REACH_EXIT'>;
    blackBoxPos: Point | null;
    purgeRoomCenter: Point | null;
    controlRoomTiles: Point[];
    boss?: MissionBossSpec | null;
    bossRoomTiles?: Point[];
    holdZoneTiles?: Point[];
    infestedSectors?: InfestedSectorSpec[];
  };
}): { entrySources: Point[]; primaryTarget: Point | null; extractionTargets: Point[] } {
  const entrySources =
    bp.entry.salvagers.length > 0
      ? bp.entry.salvagers.map((s) => ({ x: s.x, y: s.y }))
      : bp.entry.tiles;
  const extractionTargets =
    !bp.extraction.isExtractionAtEntry && bp.extraction.tiles.length > 0
      ? bp.extraction.tiles
      : entrySources;

  let primaryTarget: Point | null = null;
  if (bp.objective.winType === 'BOX_RETRIEVAL' && bp.objective.blackBoxPos) {
    primaryTarget = bp.objective.blackBoxPos;
  } else if (bp.objective.winType === 'PURGE_ROOM') {
    if (bp.objective.infestedSectors && bp.objective.infestedSectors.length > 1) {
      const dEntry = computeBfsDistances(bp.tiles, entrySources);
      let farCenter = bp.objective.infestedSectors[0].center;
      let bestDist = -1;
      for (const sec of bp.objective.infestedSectors) {
        const d = dEntry.get(`${sec.center.x},${sec.center.y}`);
        if (d !== undefined && d > bestDist) {
          bestDist = d;
          farCenter = sec.center;
        }
      }
      primaryTarget = farCenter;
    } else {
      primaryTarget = bp.objective.purgeRoomCenter ?? bp.objective.controlRoomTiles[0] ?? null;
    }
  } else if (bp.objective.winType === 'DEFEND' && bp.objective.holdZoneTiles?.length) {
    const hz = bp.objective.holdZoneTiles;
    const cx = Math.round(hz.reduce((s, p) => s + p.x, 0) / hz.length);
    const cy = Math.round(hz.reduce((s, p) => s + p.y, 0) / hz.length);
    primaryTarget = hz.find((p) => p.x === cx && p.y === cy) ?? hz[0];
  } else if (bp.objective.winType === 'ASSASSINATION') {
    primaryTarget = bp.objective.boss
      ? { x: bp.objective.boss.x, y: bp.objective.boss.y }
      : (bp.objective.bossRoomTiles?.[0] ?? null);
  } else if (bp.objective.winType === 'SECURE' && bp.spawns && bp.spawns.length > 0) {
    const dEntry = computeBfsDistances(bp.tiles, entrySources);
    let bestSpawn: Point | null = null;
    let bestDist = -1;
    for (const sp of bp.spawns) {
      const d = dEntry.get(`${sp.x},${sp.y}`);
      if (d !== undefined && d > bestDist) {
        bestDist = d;
        bestSpawn = sp;
      }
    }
    primaryTarget = bestSpawn;
  } else if (!bp.extraction.isExtractionAtEntry && bp.extraction.tiles.length > 0) {
    primaryTarget = bp.extraction.tiles[0];
  } else {
    // Pour KILL_COUNT / SURVIVE_TURNS à extraction à l'entrée : la case de passage (degré >= 2)
    // la plus lointaine sert de colonne vertébrale de référence.
    const dEntry = computeBfsDistances(bp.tiles, entrySources);
    let bestPt: Point | null = null;
    let bestDist = -1;
    const rows = bp.tiles.length;
    const cols = bp.tiles[0]?.length ?? 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (bp.tiles[y][x] !== 1) continue;
        const d = dEntry.get(`${x},${y}`);
        if (d === undefined) continue;
        const deg = getWalkableNeighbors(bp.tiles, x, y).length;
        if (deg < 2) continue;
        if (d > bestDist) {
          bestDist = d;
          bestPt = { x, y };
        }
      }
    }
    primaryTarget = bestPt;
  }

  return { entrySources, primaryTarget, extractionTargets };
}

/**
 * Calcule le détour en cases (BFS sur la grille) qu'ajoute la visite de chaque case
 * praticable par rapport au trajet critique optimal `ENTRY -> Objectif (-> EXTRACTION)`.
 */
export function computeCriticalPathDetours(bp: {
  tiles: TileType[][];
  entry: { tiles: Point[]; salvagers: MissionSalvagerSpawn[] };
  extraction: { isExtractionAtEntry: boolean; tiles: Point[] };
  spawns?: Point[];
  objective: {
    winType: Exclude<WinType, 'REACH_EXIT'>;
    blackBoxPos: Point | null;
    purgeRoomCenter: Point | null;
    controlRoomTiles: Point[];
    boss?: MissionBossSpec | null;
    bossRoomTiles?: Point[];
    holdZoneTiles?: Point[];
    infestedSectors?: InfestedSectorSpec[];
  };
}): Map<string, number> {
  const detours = new Map<string, number>();
  const { entrySources, primaryTarget, extractionTargets } = resolveCriticalAnchors(bp);
  if (entrySources.length === 0 || !primaryTarget) return detours;

  const dEntry = computeBfsDistances(bp.tiles, entrySources);
  const dObj = computeBfsDistances(bp.tiles, [primaryTarget]);
  const dExt =
    !bp.extraction.isExtractionAtEntry && extractionTargets.length > 0
      ? computeBfsDistances(bp.tiles, extractionTargets)
      : dEntry;

  const optLeg1 = dEntry.get(`${primaryTarget.x},${primaryTarget.y}`);
  if (optLeg1 === undefined) return detours;

  let optLeg2 = optLeg1;
  if (!bp.extraction.isExtractionAtEntry && extractionTargets.length > 0) {
    let best = Infinity;
    for (const ext of extractionTargets) {
      const d = dObj.get(`${ext.x},${ext.y}`);
      if (d !== undefined && d < best) best = d;
    }
    if (Number.isFinite(best)) optLeg2 = best;
  }

  const rows = bp.tiles.length;
  const cols = bp.tiles[0]?.length ?? 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (bp.tiles[y][x] === 0) continue;
      const k = `${x},${y}`;
      const de = dEntry.get(k);
      const dobj = dObj.get(k);
      if (de === undefined || dobj === undefined) continue;
      const detour1 = Math.max(0, de + dobj - optLeg1);
      if (!bp.extraction.isExtractionAtEntry && extractionTargets.length > 0) {
        const dext = dExt.get(k);
        if (dext === undefined) {
          detours.set(k, detour1);
          continue;
        }
        const detour2 = Math.max(0, dobj + dext - optLeg2);
        detours.set(k, Math.min(detour1, detour2));
      } else {
        detours.set(k, detour1);
      }
    }
  }
  return detours;
}

/**
 * Sélectionne de manière déterministe 1 à 3 emplacements `REWARD` placés en détour
 * (`4..12` cases) du chemin critique principal.
 */
export function selectBlueprintRewards(
  bp: Pick<
    LevelBlueprint,
    'tiles' | 'entry' | 'extraction' | 'spawns' | 'initialBlips' | 'objective'
  >,
  rng: SeededRng,
): BlueprintReward[] {
  const detours = computeCriticalPathDetours(bp);
  const dEntry = computeBfsDistances(
    bp.tiles,
    bp.entry.salvagers.length > 0
      ? bp.entry.salvagers.map((s) => ({ x: s.x, y: s.y }))
      : bp.entry.tiles,
  );
  const excluded = new Set<string>();
  for (const p of bp.entry.tiles) excluded.add(`${p.x},${p.y}`);
  for (const s of bp.entry.salvagers) excluded.add(`${s.x},${s.y}`);
  for (const p of bp.extraction.tiles) excluded.add(`${p.x},${p.y}`);
  for (const p of bp.spawns) excluded.add(`${p.x},${p.y}`);
  for (const p of bp.initialBlips) excluded.add(`${p.x},${p.y}`);
  if (bp.objective.blackBoxPos) {
    excluded.add(`${bp.objective.blackBoxPos.x},${bp.objective.blackBoxPos.y}`);
  }
  if (bp.objective.purgeRoomCenter) {
    excluded.add(`${bp.objective.purgeRoomCenter.x},${bp.objective.purgeRoomCenter.y}`);
  }
  for (const p of bp.objective.controlRoomTiles) excluded.add(`${p.x},${p.y}`);
  if (bp.objective.boss) {
    excluded.add(`${bp.objective.boss.x},${bp.objective.boss.y}`);
    for (const esc of bp.objective.boss.escort ?? []) excluded.add(`${esc.x},${esc.y}`);
  }
  for (const p of bp.objective.bossRoomTiles ?? []) excluded.add(`${p.x},${p.y}`);
  for (const p of bp.objective.holdZoneTiles ?? []) excluded.add(`${p.x},${p.y}`);
  for (const sec of bp.objective.infestedSectors ?? []) {
    for (const p of sec.tiles) excluded.add(`${p.x},${p.y}`);
  }

  const rows = bp.tiles.length;
  const cols = bp.tiles[0]?.length ?? 0;
  const inRange: { x: number; y: number; detourTiles: number }[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (bp.tiles[y][x] !== 1) continue;
      const k = `${x},${y}`;
      if (excluded.has(k)) continue;
      const d = dEntry.get(k);
      if (d === undefined || d < 3) continue;
      const detour = detours.get(k);
      if (
        detour !== undefined &&
        detour >= REWARD_DETOUR_BOUNDS.MIN_TILES &&
        detour <= REWARD_DETOUR_BOUNDS.MAX_TILES
      ) {
        inRange.push({ x, y, detourTiles: detour });
      }
    }
  }
  if (inRange.length === 0) return [];

  const targetCount = Math.min(
    REWARD_DETOUR_BOUNDS.MAX_COUNT,
    Math.max(REWARD_DETOUR_BOUNDS.MIN_COUNT, Math.floor(inRange.length / 10) + 1),
  );
  const shuffled = rng.shuffle(inRange);
  const picked: { x: number; y: number; detourTiles: number }[] = [];
  for (const spacing of [3, 1]) {
    for (const c of shuffled) {
      if (picked.length >= targetCount) break;
      if (picked.some((p) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) < spacing)) continue;
      picked.push(c);
    }
  }

  return picked.map((c, idx) => ({
    id: `reward-${idx + 1}`,
    kind: pickLootKindForReward(rng.next()),
    x: c.x,
    y: c.y,
    detourTiles: c.detourTiles,
  }));
}
