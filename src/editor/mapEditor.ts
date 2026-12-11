/**
 * Logique pure de l'éditeur de cartes et de tronçons (outils admin) : édition immuable,
 * outils, sélection d'arête, historique, conversion en `MissionDef` et validation.
 */
import { getEdgeKey, getWideDoorTwinEdge } from '../game/board';
import { computeMissionCreaturePoolSpec } from '../game/noise';
import {
  computeDifficultyProfile,
  SEGMENT_SIZE,
  tilesToRows,
  validateGeneratedMission,
  validateSegmentDef,
  parseSegmentRows,
  type SegmentDef,
  type SegmentKind,
} from '../game/generator';
import type { Direction, MissionDef, Point, TileType, WinType } from '../game/types';

export type EditorWinType = Exclude<WinType, 'REACH_EXIT'>;

/** Carte en cours d'édition (sous-ensemble éditable d'une `MissionDef`). */
export interface EditorMap {
  title: string;
  winType: EditorWinType;
  winTarget: number;
  maxTurns: number | null;
  /** Niveau de difficulté (profil d'équilibrage), équivalent au n° de contrat. */
  level: number;
  map: TileType[][];
  doors: [number, number, number, number][];
  wideDoors: [number, number, number, number][];
  salvagers: { x: number; y: number; dir: Direction }[];
  initialBlips: Point[];
  blackBoxPos: Point | null;
}

export type EditorTool =
  | { kind: 'tile'; tile: TileType }
  | { kind: 'door' }
  | { kind: 'wideDoor' }
  | { kind: 'spawn'; dir: Direction }
  | { kind: 'blip' }
  | { kind: 'blackBox' };

export const EDITOR_BOUNDS = { MIN: 7, MAX: 42 } as const;

/** Bornes de validation des cartes de l'éditeur (plus larges que la campagne). */
export const EDITOR_MAP_BOUNDS = {
  MIN_COLS: EDITOR_BOUNDS.MIN,
  MAX_COLS: EDITOR_BOUNDS.MAX,
  MIN_ROWS: EDITOR_BOUNDS.MIN,
  MAX_ROWS: EDITOR_BOUNDS.MAX,
} as const;

export const TILE_LABELS: Readonly<Record<TileType, string>> = {
  0: 'Cloison',
  1: 'Coursive',
  3: 'Baie des Réacteurs',
  4: 'Déploiement / extraction',
  5: 'Brèche Sporulée',
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));

export function createBlankMap(cols = 20, rows = 14): EditorMap {
  const c = clamp(cols, EDITOR_BOUNDS.MIN, EDITOR_BOUNDS.MAX);
  const r = clamp(rows, EDITOR_BOUNDS.MIN, EDITOR_BOUNDS.MAX);
  return {
    title: 'Nouvelle épave',
    winType: 'KILL_COUNT',
    winTarget: 8,
    maxTurns: 20,
    level: 6,
    map: Array.from({ length: r }, () => Array.from({ length: c }, (): TileType => 0)),
    doors: [],
    wideDoors: [],
    salvagers: [],
    initialBlips: [],
    blackBoxPos: null,
  };
}

const inside = (m: EditorMap, x: number, y: number) =>
  y >= 0 && y < m.map.length && x >= 0 && x < (m.map[0]?.length ?? 0);
const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const edgeKeyOf = (e: readonly number[]) => getEdgeKey(e[0], e[1], e[2], e[3]);

/** Retire portes, positions et marqueurs devenus invalides (cases murées, hors carte). */
export function sanitizeMap(m: EditorMap): EditorMap {
  const walk = (x: number, y: number) => inside(m, x, y) && m.map[y][x] !== 0;
  const edgeOk = (e: readonly number[]) => walk(e[0], e[1]) && walk(e[2], e[3]);
  return {
    ...m,
    doors: m.doors.filter(edgeOk),
    wideDoors: m.wideDoors.filter(
      (e) => edgeOk(e) && edgeOk(getWideDoorTwinEdge(e[0], e[1], e[2], e[3])),
    ),
    salvagers: m.salvagers.filter((s) => walk(s.x, s.y)),
    initialBlips: m.initialBlips.filter((b) => walk(b.x, b.y)),
    blackBoxPos: m.blackBoxPos && walk(m.blackBoxPos.x, m.blackBoxPos.y) ? m.blackBoxPos : null,
  };
}

/** Redimensionne la carte (ancrée en haut à gauche). */
export function resizeMap(m: EditorMap, cols: number, rows: number): EditorMap {
  const c = clamp(cols, EDITOR_BOUNDS.MIN, EDITOR_BOUNDS.MAX);
  const r = clamp(rows, EDITOR_BOUNDS.MIN, EDITOR_BOUNDS.MAX);
  const map = Array.from({ length: r }, (_, y) =>
    Array.from({ length: c }, (__, x): TileType => m.map[y]?.[x] ?? 0),
  );
  return sanitizeMap({ ...m, map });
}

/** Arête la plus proche d'un point du plateau (coordonnées en cases, flottantes). */
export function pickEdge(fx: number, fy: number): [number, number, number, number] {
  const x = Math.floor(fx);
  const y = Math.floor(fy);
  const lx = fx - x;
  const ly = fy - y;
  const d = [ly, 1 - lx, 1 - ly, lx]; // distances aux bords N, E, S, O
  const side = d.indexOf(Math.min(...d));
  if (side === 0) return [x, y - 1, x, y];
  if (side === 1) return [x, y, x + 1, y];
  if (side === 2) return [x, y, x, y + 1];
  return [x - 1, y, x, y];
}

function toggleEdge(
  list: [number, number, number, number][],
  edge: [number, number, number, number],
): [number, number, number, number][] {
  const k = edgeKeyOf(edge);
  return list.some((e) => edgeKeyOf(e) === k)
    ? list.filter((e) => edgeKeyOf(e) !== k)
    : [...list, edge];
}

/** Toutes les arêtes de porte occupées (portes simples et deux battants des sas larges). */
export function occupiedDoorEdges(m: EditorMap): Set<string> {
  const set = new Set(m.doors.map(edgeKeyOf));
  for (const w of m.wideDoors) {
    set.add(edgeKeyOf(w));
    set.add(edgeKeyOf(getWideDoorTwinEdge(w[0], w[1], w[2], w[3])));
  }
  return set;
}

/**
 * Applique un outil. Les cases désignent `(x, y)` ; les outils de porte prennent l'arête
 * la plus proche de `(fx, fy)`. Renvoie la même référence si rien ne change.
 */
export function applyTool(m: EditorMap, tool: EditorTool, fx: number, fy: number): EditorMap {
  const x = Math.floor(fx);
  const y = Math.floor(fy);
  switch (tool.kind) {
    case 'tile': {
      if (!inside(m, x, y) || m.map[y][x] === tool.tile) return m;
      const map = m.map.map((row, ry) =>
        ry === y ? row.map((t, rx) => (rx === x ? tool.tile : t)) : row,
      );
      return sanitizeMap({ ...m, map });
    }
    case 'door':
    case 'wideDoor': {
      const edge = pickEdge(fx, fy);
      const walk = (px: number, py: number) => inside(m, px, py) && m.map[py][px] !== 0;
      if (!walk(edge[0], edge[1]) || !walk(edge[2], edge[3])) return m;
      const norm: [number, number, number, number] = [
        Math.min(edge[0], edge[2]),
        Math.min(edge[1], edge[3]),
        Math.max(edge[0], edge[2]),
        Math.max(edge[1], edge[3]),
      ];
      if (tool.kind === 'door') {
        // Cliquer sur un battant de sas large le supprime ; sinon bascule la porte simple.
        const k = edgeKeyOf(norm);
        const wide = m.wideDoors.find(
          (w) => edgeKeyOf(w) === k || edgeKeyOf(getWideDoorTwinEdge(w[0], w[1], w[2], w[3])) === k,
        );
        if (wide) return { ...m, wideDoors: m.wideDoors.filter((w) => w !== wide) };
        return { ...m, doors: toggleEdge(m.doors, norm) };
      }
      const twin = getWideDoorTwinEdge(...norm);
      if (!walk(twin[0], twin[1]) || !walk(twin[2], twin[3])) return m;
      const normKey = edgeKeyOf(norm);
      const twinKey = edgeKeyOf(twin);
      const existing = m.wideDoors.find((w) => edgeKeyOf(w) === normKey);
      if (existing) return { ...m, wideDoors: m.wideDoors.filter((w) => w !== existing) };
      // Refuse un sas large qui chevaucherait un autre sas large.
      const overlaps = m.wideDoors.some((w) =>
        [edgeKeyOf(w), edgeKeyOf(getWideDoorTwinEdge(w[0], w[1], w[2], w[3]))].some(
          (k) => k === normKey || k === twinKey,
        ),
      );
      if (overlaps) return m;
      // Un sas large remplace les portes simples sur ses deux battants.
      const doors = m.doors.filter((d) => edgeKeyOf(d) !== normKey && edgeKeyOf(d) !== twinKey);
      return { ...m, doors, wideDoors: [...m.wideDoors, norm] };
    }
    case 'spawn': {
      if (!inside(m, x, y) || m.map[y][x] !== 4) return m;
      const idx = m.salvagers.findIndex((s) => s.x === x && s.y === y);
      if (idx >= 0) {
        const cur = m.salvagers[idx];
        // Même orientation : retire ; sinon réoriente.
        if (cur.dir === tool.dir)
          return { ...m, salvagers: m.salvagers.filter((_, i) => i !== idx) };
        return {
          ...m,
          salvagers: m.salvagers.map((s, i) => (i === idx ? { ...s, dir: tool.dir } : s)),
        };
      }
      if (m.salvagers.length >= 5) return m;
      return { ...m, salvagers: [...m.salvagers, { x, y, dir: tool.dir }] };
    }
    case 'blip': {
      if (!inside(m, x, y) || m.map[y][x] === 0) return m;
      const p = { x, y };
      return m.initialBlips.some((b) => samePoint(b, p))
        ? { ...m, initialBlips: m.initialBlips.filter((b) => !samePoint(b, p)) }
        : { ...m, initialBlips: [...m.initialBlips, p] };
    }
    case 'blackBox': {
      if (!inside(m, x, y) || m.map[y][x] === 0) return m;
      const p = { x, y };
      return { ...m, blackBoxPos: m.blackBoxPos && samePoint(m.blackBoxPos, p) ? null : p };
    }
  }
}

/** Centre de la Baie des Réacteurs (moyenne des tuiles 3), null si absente. */
function reactorCenter(map: TileType[][]): Point | null {
  const pts: Point[] = [];
  map.forEach((row, y) => row.forEach((t, x) => t === 3 && pts.push({ x, y })));
  if (!pts.length) return null;
  const cx = Math.round(pts.reduce((a, p) => a + p.x, 0) / pts.length);
  const cy = Math.round(pts.reduce((a, p) => a + p.y, 0) / pts.length);
  return pts.find((p) => p.x === cx && p.y === cy) ?? pts[0];
}

/** Convertit la carte éditée en contrat jouable par le moteur (jamais récompensé). */
export function toMission(m: EditorMap, id = 'editeur'): MissionDef {
  const profile = computeDifficultyProfile(m.level);
  const extractionZone: Point[] = [];
  m.map.forEach((row, y) => row.forEach((t, x) => t === 4 && extractionZone.push({ x, y })));
  const base: MissionDef = {
    id: `edit-${id}`,
    code: 'ÉDITEUR',
    title: m.title || 'Épave sans nom',
    shortObj: m.winType,
    desc: 'Carte créée dans l’éditeur d’épaves (outils admin).',
    winType: m.winType,
    winTarget: Math.max(1, Math.round(m.winTarget)),
    blackBoxPos: m.winType === 'BOX_RETRIEVAL' ? m.blackBoxPos : null,
    ...(m.winType === 'BOX_RETRIEVAL' || m.winType === 'DEFEND' ? { extractionZone } : {}),
    map: m.map.map((row) => [...row]),
    doors: m.doors.map((d) => [...d] as [number, number, number, number]),
    wideDoors: m.wideDoors.map((d) => [...d] as [number, number, number, number]),
    salvagers: m.salvagers.map((s) => ({ ...s })),
    initialBlips: m.initialBlips.map((b) => ({ ...b })),
    generator: 'editor',
    maxTurns: m.winType === 'SURVIVE_TURNS' ? null : m.maxTurns,
    purgeRoomCenter: m.winType === 'PURGE_ROOM' ? reactorCenter(m.map) : null,
    balance: {
      difficultyBudget: profile.difficultyBudget,
      tier: profile.tier,
      maxTurns: m.winType === 'SURVIVE_TURNS' ? null : m.maxTurns,
      cpBonus: profile.cpBonus,
      reinforcePerTurn: profile.reinforcePerTurn,
      reinforceRampTurn: profile.reinforceRampTurn,
      maxBlipSize: profile.maxBlipSize,
      maxActiveSpored: profile.maxActiveSpored,
      minSpawnDistance: profile.minSpawnDistance,
    },
    myceliumMother: profile.tier >= 3,
  };
  return {
    ...base,
    creaturePool: computeMissionCreaturePoolSpec(base),
  };
}

/** Reprend un contrat existant (classique, campagne, tronçons, carte enregistrée) pour l'éditer. */
export function fromMission(mission: MissionDef, level = 6): EditorMap {
  const winType: EditorWinType = mission.winType === 'REACH_EXIT' ? 'KILL_COUNT' : mission.winType;
  return sanitizeMap({
    title: mission.title,
    winType,
    winTarget: mission.winTarget,
    maxTurns: mission.maxTurns ?? mission.balance?.maxTurns ?? null,
    level: mission.missionNumber ?? level,
    map: mission.map.map((row) => [...row]),
    doors: mission.doors.map((d) => [...d] as [number, number, number, number]),
    wideDoors: (mission.wideDoors ?? []).map((d) => [...d] as [number, number, number, number]),
    salvagers: mission.salvagers.slice(0, 5).map((s) => ({ ...s })),
    initialBlips: mission.initialBlips.map((b) => ({ ...b })),
    blackBoxPos: mission.blackBoxPos ? { ...mission.blackBoxPos } : null,
  });
}

/** Violations de jouabilité (mêmes invariants que le générateur, bornes de taille élargies). */
export function validateEditorMap(m: EditorMap): string[] {
  const mission = toMission(m);
  const cols = m.map[0]?.length ?? 0;
  const rows = m.map.length;
  const profile = {
    ...computeDifficultyProfile(m.level),
    colsRange: [cols, cols] as const,
    rowsRange: [rows, rows] as const,
  };
  try {
    return validateGeneratedMission(mission, profile, { mapBounds: EDITOR_MAP_BOUNDS }).violations;
  } catch (err) {
    return [`carte illisible : ${(err as Error).message}`];
  }
}

// ---------------------------------------------------------------------------
// Historique (annuler / rétablir)
// ---------------------------------------------------------------------------

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export const HISTORY_LIMIT = 100;

export function initHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

export function commit<T>(h: History<T>, next: T): History<T> {
  if (next === h.present) return h;
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [] };
}

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return {
    past: h.past.slice(0, -1),
    present: h.past[h.past.length - 1],
    future: [h.present, ...h.future],
  };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) };
}

// ---------------------------------------------------------------------------
// Mode tronçon
// ---------------------------------------------------------------------------

/** Tronçon en cours d'édition : grille `SEGMENT_SIZE` et éventuelle Boîte Noire (X). */
export interface EditorSegment {
  name: string;
  kind: SegmentKind;
  tiles: TileType[][];
  blackBox: Point | null;
}

export function createBlankSegment(): EditorSegment {
  return {
    name: 'Nouveau tronçon',
    kind: 'couloir',
    tiles: Array.from({ length: SEGMENT_SIZE }, () =>
      Array.from({ length: SEGMENT_SIZE }, (): TileType => 0),
    ),
    blackBox: null,
  };
}

export function segmentToDef(seg: EditorSegment, id = 'perso'): SegmentDef {
  return {
    id,
    name: seg.name,
    kind: seg.kind,
    rows: tilesToRows(seg.tiles, seg.blackBox ?? undefined),
  };
}

export function segmentFromDef(def: SegmentDef): EditorSegment {
  const parsed = parseSegmentRows(def.rows);
  return { name: def.name, kind: def.kind, tiles: parsed.tiles, blackBox: parsed.blackBox ?? null };
}

/** Peinture d'une case d'un tronçon (le déploiement est réservé au générateur). */
export function paintSegment(
  seg: EditorSegment,
  x: number,
  y: number,
  tile: TileType | 'X',
): EditorSegment {
  if (x < 0 || y < 0 || x >= SEGMENT_SIZE || y >= SEGMENT_SIZE) return seg;
  if (tile === 'X') {
    if (seg.tiles[y][x] === 0) return seg;
    return {
      ...seg,
      blackBox: seg.blackBox && seg.blackBox.x === x && seg.blackBox.y === y ? null : { x, y },
    };
  }
  if (tile === 4 || seg.tiles[y][x] === tile) return seg;
  const tiles = seg.tiles.map((row, ry) =>
    ry === y ? row.map((t, rx) => (rx === x ? tile : t)) : row,
  );
  const blackBox =
    seg.blackBox && tiles[seg.blackBox.y][seg.blackBox.x] === 0 ? null : seg.blackBox;
  return { ...seg, tiles, blackBox };
}

export function validateEditorSegment(seg: EditorSegment): string[] {
  return validateSegmentDef(segmentToDef(seg));
}
