/**
 * Construction des tronçons : lecture ASCII, orientations (rotations / miroirs), déduction
 * des prises et creusement paramétrique (couloirs, salles, alcôves, déploiement).
 * Fonctions pures, sans hasard : le choix des variantes est fait par l'assembleur.
 */
import type { Direction, TileType } from '../../types';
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

const N = SEGMENT_SIZE;
const LAST = N - 1;
export const SIDES: readonly Side[] = [0, 1, 2, 3];

export function emptyBlock(): TileType[][] {
  return Array.from({ length: N }, () => Array.from({ length: N }, (): TileType => 0));
}

export function oppositeSide(side: Side): Side {
  return ((side + 2) % 4) as Side;
}

/** Case du bord `side` à l'offset `o` le long de ce bord. */
export function borderCell(side: Side, o: number): { x: number; y: number } {
  switch (side) {
    case 0:
      return { x: o, y: 0 };
    case 1:
      return { x: LAST, y: o };
    case 2:
      return { x: o, y: LAST };
    default:
      return { x: 0, y: o };
  }
}

/** Case à la profondeur `depth` (0 = bord) depuis le côté `side`, à l'offset `o`. */
function cellAtDepth(side: Side, o: number, depth: number): { x: number; y: number } {
  switch (side) {
    case 0:
      return { x: o, y: depth };
    case 1:
      return { x: LAST - depth, y: o };
    case 2:
      return { x: o, y: LAST - depth };
    default:
      return { x: depth, y: o };
  }
}

// ---------------------------------------------------------------------------
// Orientations : 4 rotations × miroir horizontal optionnel (8 au total)
// ---------------------------------------------------------------------------

/** Orientation : `rot` quarts de tour horaires, puis miroir gauche-droite si `mirror`. */
export interface Orientation {
  rot: 0 | 1 | 2 | 3;
  mirror: boolean;
}

export const ORIENTATIONS: readonly Orientation[] = [0, 1, 2, 3].flatMap((rot) =>
  [false, true].map((mirror) => ({ rot: rot as Orientation['rot'], mirror })),
);

export function orientPoint(
  x: number,
  y: number,
  o: Orientation,
  size = N,
): { x: number; y: number } {
  let px = x;
  let py = y;
  for (let i = 0; i < o.rot; i++) {
    const nx = size - 1 - py;
    py = px;
    px = nx;
  }
  if (o.mirror) px = size - 1 - px;
  return { x: px, y: py };
}

export function orientDir(dir: Direction, o: Orientation): Direction {
  let d = ((dir + o.rot) % 4) as Direction;
  if (o.mirror && (d === 1 || d === 3)) d = d === 1 ? 3 : 1;
  return d;
}

export function orientTiles(tiles: TileType[][], o: Orientation): TileType[][] {
  const out = emptyBlock();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const p = orientPoint(x, y, o);
      out[p.y][p.x] = tiles[y][x];
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Prises
// ---------------------------------------------------------------------------

/** Prises valides : une seule séquence contiguë de 1 ou 2 cases par côté, couvrant le centre. */
export function isValidLanes(lanes: SocketLanes): boolean {
  if (lanes.length === 1) return lanes[0] === NARROW_LANE;
  if (lanes.length === 2) {
    return lanes[1] === lanes[0] + 1 && (lanes[0] === NARROW_LANE - 1 || lanes[0] === NARROW_LANE);
  }
  return false;
}

/**
 * Déduit les prises d'une grille de tronçon. Renvoie `null` si un côté a une ouverture
 * invalide (plusieurs séquences, largeur > 2, hors centre) ou un coin praticable.
 */
export function deriveSockets(tiles: TileType[][]): SegmentSockets | null {
  const sockets: SegmentSockets = {};
  for (const side of SIDES) {
    const open: number[] = [];
    for (let o = 0; o < N; o++) {
      const c = borderCell(side, o);
      if (tiles[c.y][c.x] !== 0) open.push(o);
    }
    if (open.length === 0) continue;
    if (!isValidLanes(open)) return null;
    sockets[side] = open;
  }
  return sockets;
}

export function socketsEqual(a: SocketLanes | undefined, b: SocketLanes | undefined): boolean {
  if (!a || !b) return !a && !b;
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Les prises `actual` correspondent exactement aux prises demandées. */
export function socketsMatch(actual: SegmentSockets, wanted: SegmentSockets): boolean {
  return SIDES.every((s) => socketsEqual(actual[s], wanted[s]));
}

export function socketDegree(sockets: SegmentSockets): number {
  return SIDES.filter((s) => sockets[s]).length;
}

/** Famille géométrique déduite des prises (couloir droit, coude, T, carrefour, impasse). */
export function classifyJunction(sockets: SegmentSockets): SegmentKind {
  const open = SIDES.filter((s) => sockets[s]);
  if (open.length <= 1) return 'impasse';
  if (open.length === 2) return (open[0] + 2) % 4 === open[1] ? 'couloir' : 'coude';
  return open.length === 3 ? 'te' : 'carrefour';
}

// ---------------------------------------------------------------------------
// Lecture ASCII
// ---------------------------------------------------------------------------

const CHAR_TILES: Readonly<Record<string, TileType>> = {
  '#': 0,
  '.': 1,
  X: 1,
  R: 3,
  D: 4,
  B: 5,
};

export interface ParsedSegment {
  tiles: TileType[][];
  blackBox?: { x: number; y: number };
}

/** Lit un tronçon ASCII ; lève une erreur si la grille n'est pas un carré `SEGMENT_SIZE`. */
export function parseSegmentRows(rows: readonly string[]): ParsedSegment {
  if (rows.length !== N || rows.some((r) => [...r].length !== N)) {
    throw new Error(`Tronçon invalide : ${N} lignes de ${N} caractères attendues.`);
  }
  const tiles = emptyBlock();
  let blackBox: { x: number; y: number } | undefined;
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const t = CHAR_TILES[ch];
      if (t === undefined) throw new Error(`Caractère inconnu « ${ch} » dans un tronçon.`);
      tiles[y][x] = t;
      if (ch === 'X') blackBox = { x, y };
    });
  });
  return { tiles, blackBox };
}

/** Sérialise une grille de tronçon en ASCII (éditeur). */
export function tilesToRows(tiles: TileType[][], blackBox?: { x: number; y: number }): string[] {
  const chars: Record<number, string> = { 0: '#', 1: '.', 3: 'R', 4: 'D', 5: 'B' };
  return tiles.map((row, y) =>
    row
      .map((t, x) => (blackBox && blackBox.x === x && blackBox.y === y ? 'X' : (chars[t] ?? '#')))
      .join(''),
  );
}

/** Erreurs de structure d'un tronçon personnalisé (vide = utilisable par le générateur). */
export function validateSegmentDef(def: Pick<SegmentDef, 'rows' | 'kind'>): string[] {
  const errors: string[] = [];
  let parsed: ParsedSegment;
  try {
    parsed = parseSegmentRows(def.rows);
  } catch (err) {
    return [(err as Error).message];
  }
  const sockets = deriveSockets(parsed.tiles);
  if (!sockets) {
    errors.push('Prises invalides : une ouverture centrée de 1 ou 2 cases au plus par côté.');
    return errors;
  }
  if (socketDegree(sockets) === 0) errors.push('Aucune prise : le tronçon serait isolé.');
  // Toutes les cases praticables doivent être reliées.
  const cells: { x: number; y: number }[] = [];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) if (parsed.tiles[y][x] !== 0) cells.push({ x, y });
  if (cells.length > 0) {
    const seen = new Set<string>([`${cells[0].x},${cells[0].y}`]);
    const queue = [cells[0]];
    while (queue.length) {
      const c = queue.shift()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = c.x + dx;
        const ny = c.y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N || parsed.tiles[ny][nx] === 0) continue;
        const k = `${nx},${ny}`;
        if (!seen.has(k)) {
          seen.add(k);
          queue.push({ x: nx, y: ny });
        }
      }
    }
    if (seen.size !== cells.length) errors.push('Cases praticables non reliées entre elles.');
  }
  if (cells.some((c) => parsed.tiles[c.y][c.x] === 4)) {
    errors.push('Le déploiement (D) est réservé au tronçon de déploiement intégré.');
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Creusement paramétrique
// ---------------------------------------------------------------------------

function setTile(tiles: TileType[][], x: number, y: number, t: TileType): void {
  if (x >= 0 && y >= 0 && x < N && y < N) tiles[y][x] = t;
}

/** Creuse chaque voie du côté `side`, du bord vers l'intérieur, jusqu'à une case praticable. */
function carveLanesToFloor(tiles: TileType[][], side: Side, lanes: SocketLanes): void {
  for (const o of lanes) {
    for (let depth = 0; depth <= NARROW_LANE; depth++) {
      const c = cellAtDepth(side, o, depth);
      if (depth > 0 && tiles[c.y][c.x] !== 0) break;
      if (tiles[c.y][c.x] === 0) tiles[c.y][c.x] = 1;
    }
  }
}

/** Couloir paramétrique : moyeu central couvrant les voies, puis voies jusqu'aux bords. */
export function buildCorridor(sockets: SegmentSockets): PlacedSegment {
  const tiles = emptyBlock();
  const vertical = [...(sockets[0] ?? []), ...(sockets[2] ?? [])];
  const horizontal = [...(sockets[1] ?? []), ...(sockets[3] ?? [])];
  const x0 = vertical.length ? Math.min(...vertical) : NARROW_LANE;
  const x1 = vertical.length ? Math.max(...vertical) : NARROW_LANE;
  const y0 = horizontal.length ? Math.min(...horizontal) : NARROW_LANE;
  const y1 = horizontal.length ? Math.max(...horizontal) : NARROW_LANE;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) setTile(tiles, x, y, 1);
  for (const side of SIDES) {
    const lanes = sockets[side];
    if (lanes) carveLanesToFloor(tiles, side, lanes);
  }
  return { kind: classifyJunction(sockets), sourceId: 'couloir-parametrique', tiles, sockets };
}

/** Pose un motif de salle centré dans le bloc. */
function stampPattern(
  tiles: TileType[][],
  pattern: readonly string[],
): { x: number; y: number } | undefined {
  const h = pattern.length;
  const w = Math.max(...pattern.map((r) => [...r].length));
  const ox = Math.floor((N - w) / 2);
  const oy = Math.floor((N - h) / 2);
  let blackBox: { x: number; y: number } | undefined;
  pattern.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const t = CHAR_TILES[ch] ?? 0;
      if (t !== 0) setTile(tiles, ox + x, oy + y, t);
      if (ch === 'X') blackBox = { x: ox + x, y: oy + y };
    }),
  );
  return blackBox;
}

/** Salle : motif centré + accès creusés vers chaque prise demandée. */
export function buildRoom(
  template: RoomTemplate,
  sockets: SegmentSockets,
  kind: SegmentKind = 'baie',
): PlacedSegment {
  const tiles = emptyBlock();
  const blackBox = stampPattern(tiles, template.pattern);
  for (const side of SIDES) {
    const lanes = sockets[side];
    if (lanes) carveLanesToFloor(tiles, side, lanes);
  }
  let purgeCenter: { x: number; y: number } | undefined;
  const reactor: { x: number; y: number }[] = [];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) if (tiles[y][x] === 3) reactor.push({ x, y });
  if (reactor.length) {
    const cx = Math.round(reactor.reduce((a, p) => a + p.x, 0) / reactor.length);
    const cy = Math.round(reactor.reduce((a, p) => a + p.y, 0) / reactor.length);
    purgeCenter = { x: cx, y: cy };
  }
  return { kind, sourceId: template.id, tiles, sockets, blackBox, purgeCenter };
}

/**
 * Alcôve de brèche (une seule prise) : voie jusqu'au centre, brèche au bout. Variante coudée
 * (`bend` = ±1) : la voie tourne au centre et la brèche est posée deux cases plus loin.
 */
export function buildBreach(sockets: SegmentSockets, bend: -1 | 0 | 1 = 0): PlacedSegment {
  const side = SIDES.find((s) => sockets[s]);
  if (side === undefined) throw new Error('Alcôve de brèche sans prise.');
  const tiles = emptyBlock();
  const lanes = sockets[side]!;
  for (const o of lanes) {
    for (let depth = 0; depth < NARROW_LANE; depth++) {
      const c = cellAtDepth(side, o, depth);
      setTile(tiles, c.x, c.y, 1);
    }
  }
  const center = { x: NARROW_LANE, y: NARROW_LANE };
  if (bend === 0) {
    setTile(tiles, center.x, center.y, 5);
  } else {
    // Perpendiculaire à l'axe d'entrée.
    const along = side === 0 || side === 2 ? { dx: bend, dy: 0 } : { dx: 0, dy: bend };
    setTile(tiles, center.x, center.y, 1);
    setTile(tiles, center.x + along.dx, center.y + along.dy, 1);
    setTile(tiles, center.x + 2 * along.dx, center.y + 2 * along.dy, 5);
  }
  return {
    kind: 'breche',
    sourceId: bend === 0 ? 'breche-droite' : 'breche-coudee',
    tiles,
    sockets,
  };
}

const SECURE_BREACH_CORNERS: readonly { x: number; y: number }[] = [
  { x: 1, y: 1 },
  { x: 5, y: 1 },
  { x: 1, y: 5 },
  { x: 5, y: 5 },
];

/**
 * Baie traversante portant une brèche fongique accessible sur un coin intérieur (`5×5`),
 * utilisée par `SECURE` lorsque la cellule possède 2 prises ou plus (non-impasse).
 */
export function buildSecureBreachRoom(
  sockets: SegmentSockets,
  cornerIndex = 0,
): PlacedSegment {
  const tiles = emptyBlock();
  for (let y = 1; y <= 5; y++) {
    for (let x = 1; x <= 5; x++) {
      setTile(tiles, x, y, 1);
    }
  }
  for (const side of SIDES) {
    const lanes = sockets[side];
    if (lanes) carveLanesToFloor(tiles, side, lanes);
  }
  const corner = SECURE_BREACH_CORNERS[Math.abs(cornerIndex) % SECURE_BREACH_CORNERS.length];
  setTile(tiles, corner.x, corner.y, 5);
  return {
    kind: 'breche',
    sourceId: 'breche-traversante',
    tiles,
    sockets,
  };
}

/**
 * Baie de déploiement (bloc 2 × 3 de cases D contre la cloison opposée à la sortie), sortie
 * étroite ou large protégée par un sas. Construite sortie à l'Est puis orientée vers `side`.
 */
export function buildDeploy(side: Side, lanes: SocketLanes): PlacedSegment {
  // Construction canonique : sortie Est (côté 1).
  const tiles = emptyBlock();
  for (let y = 2; y <= 4; y++) {
    setTile(tiles, 1, y, 4);
    setTile(tiles, 2, y, 4);
  }
  const doors: [number, number, number, number][] = [];
  const wideDoors: [number, number, number, number][] = [];
  for (const o of lanes) for (let x = 3; x < N; x++) setTile(tiles, x, o, 1);
  if (lanes.length === 2) wideDoors.push([2, lanes[0], 3, lanes[0]]);
  else doors.push([2, lanes[0], 3, lanes[0]]);
  const spawns: { x: number; y: number; dir: Direction }[] = [
    { x: 2, y: 3, dir: 1 },
    { x: 2, y: 2, dir: 1 },
    { x: 2, y: 4, dir: 1 },
    { x: 1, y: 3, dir: 1 },
    { x: 1, y: 2, dir: 1 },
  ];
  const canonical: PlacedSegment = {
    kind: 'deploiement',
    sourceId: lanes.length === 2 ? 'deploiement-large' : 'deploiement',
    tiles,
    sockets: { 1: lanes },
    spawns,
    doors,
    wideDoors,
  };
  return orientSegment(canonical, orientationFor(1, side, lanes));
}

/** Orientation qui amène le côté `from` sur `to` en conservant les offsets de voie demandés. */
function orientationFor(from: Side, to: Side, lanes: SocketLanes): Orientation {
  for (const o of ORIENTATIONS) {
    const probe = orientSockets({ [from]: lanes }, o);
    if (socketsEqual(probe[to], lanes)) return o;
  }
  return { rot: 0, mirror: false };
}

/** Prises après orientation. */
export function orientSockets(sockets: SegmentSockets, o: Orientation): SegmentSockets {
  const out: SegmentSockets = {};
  for (const side of SIDES) {
    const lanes = sockets[side];
    if (!lanes) continue;
    const pts = lanes.map((l) => {
      const c = borderCell(side, l);
      return orientPoint(c.x, c.y, o);
    });
    const newSide = orientDir(side, o);
    const offsets = pts
      .map((p) => (newSide === 0 || newSide === 2 ? p.x : p.y))
      .sort((a, b) => a - b);
    out[newSide] = offsets;
  }
  return out;
}

function orientEdges(
  edges: [number, number, number, number][] | undefined,
  o: Orientation,
): [number, number, number, number][] | undefined {
  return edges?.map(([x1, y1, x2, y2]) => {
    const a = orientPoint(x1, y1, o);
    const b = orientPoint(x2, y2, o);
    return [a.x, a.y, b.x, b.y];
  });
}

/**
 * Oriente un tronçon instancié. Les sas larges sont renormalisés : le premier battant est
 * celui en haut / à gauche (convention de `MissionDef.wideDoors`).
 */
export function orientSegment(seg: PlacedSegment, o: Orientation): PlacedSegment {
  if (o.rot === 0 && !o.mirror) return seg;
  const pt = (p: { x: number; y: number } | undefined) =>
    p ? orientPoint(p.x, p.y, o) : undefined;
  const wideDoors = seg.wideDoors?.map(([x1, y1, x2, y2]) => {
    // Les deux battants du sas, orientés, puis on garde celui en haut / à gauche.
    const horizontalNeighbors = y1 === y2;
    const twin: [number, number, number, number] = horizontalNeighbors
      ? [x1, y1 + 1, x2, y2 + 1]
      : [x1 + 1, y1, x2 + 1, y2];
    const [a, b] = orientEdges([[x1, y1, x2, y2], twin], o)!;
    const rank = (e: number[]) => Math.min(e[0], e[2]) + Math.min(e[1], e[3]);
    return rank(a) <= rank(b) ? a : b;
  });
  return {
    ...seg,
    tiles: orientTiles(seg.tiles, o),
    sockets: orientSockets(seg.sockets, o),
    blackBox: pt(seg.blackBox),
    purgeCenter: pt(seg.purgeCenter),
    spawns: seg.spawns?.map((s) => ({ ...orientPoint(s.x, s.y, o), dir: orientDir(s.dir, o) })),
    doors: orientEdges(seg.doors, o),
    wideDoors,
  };
}

/** Instancie un tronçon ASCII dans l'orientation qui donne exactement les prises voulues. */
export function fitSegmentDef(def: SegmentDef, wanted: SegmentSockets): PlacedSegment | null {
  let parsed: ParsedSegment;
  try {
    parsed = parseSegmentRows(def.rows);
  } catch {
    return null;
  }
  const sockets = deriveSockets(parsed.tiles);
  if (!sockets) return null;
  const base: PlacedSegment = {
    kind: def.kind,
    sourceId: def.id,
    tiles: parsed.tiles,
    sockets,
    blackBox: parsed.blackBox,
  };
  for (const o of ORIENTATIONS) {
    if (socketsMatch(orientSockets(sockets, o), wanted)) return orientSegment(base, o);
  }
  return null;
}
