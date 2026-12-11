import { RULES } from './rules';
import type {
  Direction,
  Door,
  GameState,
  LadderLink,
  MissionDef,
  Point,
  Salvager,
  TileType,
  UnitRef,
} from './types';

// Directions : 0 = Nord, 1 = Est, 2 = Sud, 3 = Ouest
export const DIR_DX: readonly [number, number, number, number] = [0, 1, 0, -1];
export const DIR_DY: readonly [number, number, number, number] = [-1, 0, 1, 0];

export function dirToAngle(dir: Direction): number {
  return (dir - 1) * (Math.PI / 2);
}

export function getEdgeKey(x1: number, y1: number, x2: number, y2: number): string {
  if (x1 < x2 || (x1 === x2 && y1 < y2)) return `${x1},${y1}|${x2},${y2}`;
  return `${x2},${y2}|${x1},${y1}`;
}

export function inBounds(state: Pick<GameState, 'cols' | 'rows'>, x: number, y: number): boolean {
  return x >= 0 && x < state.cols && y >= 0 && y < state.rows;
}

export function getUnitAt(
  state: Pick<GameState, 'salvagers' | 'spored' | 'blips'>,
  x: number,
  y: number,
): UnitRef | null {
  const m = state.salvagers.find((u) => u.alive && u.x === x && u.y === y);
  if (m) return { type: 'SALVAGER', unit: m };
  const s = state.spored.find((u) => u.alive && u.x === x && u.y === y);
  if (s) return { type: 'SPORED', unit: s };
  const b = state.blips.find((u) => u.alive && u.x === x && u.y === y);
  if (b) return { type: 'BLIP', unit: b };
  return null;
}

export function isOccupied(
  state: Pick<GameState, 'salvagers' | 'spored' | 'blips'>,
  x: number,
  y: number,
): boolean {
  return getUnitAt(state, x, y) !== null;
}

export function isFireTile(
  state: Pick<GameState, 'fireTiles'>,
  x: number,
  y: number,
): boolean {
  return Boolean(state.fireTiles[`${x},${y}`]);
}

export function isDoorAdjacentToFire(
  state: Pick<GameState, 'fireTiles'>,
  door: Pick<Door, 'x1' | 'y1' | 'x2' | 'y2'>,
): boolean {
  return Boolean(
    state.fireTiles[`${door.x1},${door.y1}`] || state.fireTiles[`${door.x2},${door.y2}`],
  );
}

/**
 * Arête jumelle d'un sas de 2 cases (voir `MissionDef.wideDoors`) : le second battant est
 * décalé d'une case le long de l'arête. Cases côte à côte (arête verticale) → une case plus
 * bas ; cases l'une au-dessus de l'autre (arête horizontale) → une case à droite.
 */
export function getWideDoorTwinEdge(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): [number, number, number, number] {
  const ax = Math.min(x1, x2);
  const ay = Math.min(y1, y2);
  const bx = Math.max(x1, x2);
  const by = Math.max(y1, y2);
  if (ay === by) return [ax, ay + 1, bx, by + 1];
  return [ax + 1, ay, bx + 1, by];
}

/**
 * Clés des battants formant la même porte : `[key]` pour une porte simple, les deux arêtes
 * pour un sas de 2 cases, le battant principal (en haut / à gauche) en premier.
 * Tableau vide si la clé ne désigne aucune porte.
 */
export function getDoorGroupKeys(doors: Record<string, Door>, key: string): string[] {
  const door = doors[key];
  if (!door) return [];
  const twinKey = door.pair;
  const twin = twinKey ? doors[twinKey] : undefined;
  if (!twinKey || !twin || twinKey === key) return [key];
  const rank = (d: Door) => Math.min(d.x1, d.x2) + Math.min(d.y1, d.y2);
  return rank(door) <= rank(twin) ? [key, twinKey] : [twinKey, key];
}

/** Clé du battant principal de la porte `key` (elle-même pour une porte simple). */
export function getDoorGroupPrimaryKey(doors: Record<string, Door>, key: string): string {
  return getDoorGroupKeys(doors, key)[0] ?? key;
}

/**
 * Seule écriture autorisée de l'état d'une porte : applique `patch` à la porte `key` et à son
 * battant jumeau éventuel. Renvoie une nouvelle table (immuable) ; inchangée si la clé est inconnue.
 */
export function setDoorState(
  doors: Record<string, Door>,
  key: string,
  patch: Partial<Pick<Door, 'open' | 'destroyed' | 'welded' | 'hp' | 'maxHp'>>,
): Record<string, Door> {
  const keys = getDoorGroupKeys(doors, key);
  if (keys.length === 0) return doors;
  const next = { ...doors };
  for (const k of keys) next[k] = { ...doors[k], ...patch };
  return next;
}

/** Retourne les points de structure courants et maximaux d'une porte (gère les anciennes sauvegardes). */
export function getDoorStructure(
  door: Pick<Door, 'destroyed' | 'welded' | 'hp' | 'maxHp'>,
): { hp: number; maxHp: number } {
  const defaultMax = door.welded
    ? RULES.door.baseHp + RULES.door.weldBonusHp
    : RULES.door.baseHp;
  const maxHp = door.maxHp ?? defaultMax;
  if (door.destroyed) return { hp: 0, maxHp };
  const hp = door.hp ?? maxHp;
  return { hp: Math.max(0, Math.min(maxHp, hp)), maxHp };
}

/** Un des battants de la porte `key` borde une case en feu (ouverture interdite). */
export function isDoorGroupAdjacentToFire(
  state: Pick<GameState, 'fireTiles' | 'doors'>,
  key: string,
): boolean {
  return getDoorGroupKeys(state.doors, key).some((k) => isDoorAdjacentToFire(state, state.doors[k]));
}

/** Porte (simple ou sas de 2 cases) telle qu'elle est dessinée : un seul vantail par groupe. */
export interface DoorRenderGroup {
  /** Clé du battant principal (animation, surbrillance). */
  key: string;
  /** Toutes les clés du groupe, principal en premier. */
  keys: string[];
  /** Battant principal (en haut / à gauche). */
  door: Door;
  /** Largeur du vantail en cases. */
  span: 1 | 2;
}

/** Regroupe les portes pour le rendu : un sas de 2 cases ne donne qu'une entrée. */
export function groupDoorsForRender(doors: Record<string, Door>): DoorRenderGroup[] {
  const out: DoorRenderGroup[] = [];
  const seen = new Set<string>();
  for (const key of Object.keys(doors)) {
    const keys = getDoorGroupKeys(doors, key);
    const primary = keys[0];
    if (seen.has(primary)) continue;
    seen.add(primary);
    out.push({ key: primary, keys, door: doors[primary], span: keys.length === 2 ? 2 : 1 });
  }
  return out;
}

export function isWalkableTile(
  state: Pick<GameState, 'cols' | 'rows' | 'grid'> &
    Partial<Pick<GameState, 'barrierTiles'>>,
  x: number,
  y: number,
): boolean {
  if (!inBounds(state, x, y)) return false;
  const t = state.grid[y][x];
  if (t === 0) return false;
  const key = `${x},${y}`;
  if (state.barrierTiles?.[key]) return false;
  return true;
}

/** Case liée par une échelle à (x, y), sinon null. */
export function getLadderPartner(
  state: Partial<Pick<GameState, 'ladders'>>,
  x: number,
  y: number,
): Point | null {
  for (const l of state.ladders ?? []) {
    if (l.a.x === x && l.a.y === y) return l.b;
    if (l.b.x === x && l.b.y === y) return l.a;
  }
  return null;
}

/** Les deux cases sont reliées par une échelle (adjacentes et de face). */
export function areLadderLinked(
  state: Partial<Pick<GameState, 'ladders'>>,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean {
  const p = getLadderPartner(state, x1, y1);
  return p !== null && p.x === x2 && p.y === y2;
}

/** Distance en cases (diagonales comprises), utilisée pour les portées sans ligne de vue. */
export function chebyshev(x1: number, y1: number, x2: number, y2: number): number {
  return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2));
}

/** Longueur maximale d'une section de couloir droit (au-delà, la coursive est découpée). */
export const MAX_CORRIDOR_SECTION = 6;

/**
 * Découpe la carte en Sections (baies, coursives, carrefours, coudes), comme les modules
 * d'une épave. Un sas sépare toujours deux sections.
 */
export function computeSections(
  grid: TileType[][],
  doors: Record<string, Door>,
): number[][] {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const floor = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < cols && y < rows && grid[y][x] !== 0;
  const doorBetween = (x1: number, y1: number, x2: number, y2: number) =>
    Boolean(doors[getEdgeKey(x1, y1, x2, y2)]);
  const linked = (x1: number, y1: number, x2: number, y2: number) =>
    floor(x2, y2) && !doorBetween(x1, y1, x2, y2);

  const room: boolean[][] = grid.map((row) => row.map(() => false));
  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < cols - 1; x++) {
      if (!floor(x, y) || !floor(x + 1, y) || !floor(x, y + 1) || !floor(x + 1, y + 1)) continue;
      if (
        doorBetween(x, y, x + 1, y) ||
        doorBetween(x, y, x, y + 1) ||
        doorBetween(x + 1, y, x + 1, y + 1) ||
        doorBetween(x, y + 1, x + 1, y + 1)
      ) {
        continue;
      }
      room[y][x] = room[y][x + 1] = room[y + 1][x] = room[y + 1][x + 1] = true;
    }
  }

  const section: number[][] = grid.map((row) => row.map(() => -1));
  let next = 0;
  const flood = (sx: number, sy: number, accept: (x: number, y: number, px: number, py: number) => boolean) => {
    const id = next++;
    const stack: Point[] = [{ x: sx, y: sy }];
    const tiles: Point[] = [];
    section[sy][sx] = id;
    while (stack.length) {
      const c = stack.pop()!;
      tiles.push(c);
      for (let d = 0; d < 4; d++) {
        const nx = c.x + DIR_DX[d];
        const ny = c.y + DIR_DY[d];
        if (!linked(c.x, c.y, nx, ny) || section[ny][nx] !== -1) continue;
        if (!accept(nx, ny, c.x, c.y)) continue;
        section[ny][nx] = id;
        stack.push({ x: nx, y: ny });
      }
    }
    return { id, tiles };
  };

  // 1. Baies
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (room[y][x] && section[y][x] === -1) flood(x, y, (nx, ny) => room[ny][nx]);
    }
  }

  // 2. Coursives : carrefours et coudes isolés, alignements droits regroupés
  const shape = (x: number, y: number): 'JUNCTION' | 'CORNER' | 'H' | 'V' => {
    const n = floor(x, y - 1);
    const sDir = floor(x, y + 1);
    const e = floor(x + 1, y);
    const w = floor(x - 1, y);
    const deg = Number(n) + Number(sDir) + Number(e) + Number(w);
    if (deg >= 3) return 'JUNCTION';
    if (deg === 2 && (n || sDir) && (e || w)) return 'CORNER';
    if (e || w) return 'H';
    return 'V';
  };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!floor(x, y) || section[y][x] !== -1) continue;
      const sh = shape(x, y);
      if (sh === 'JUNCTION' || sh === 'CORNER') {
        section[y][x] = next++;
        continue;
      }
      const { tiles } = flood(x, y, (nx, ny, px, py) => {
        if (room[ny][nx]) return false;
        const nsh = shape(nx, ny);
        if (nsh !== sh) return false;
        return sh === 'H' ? ny === py : nx === px;
      });
      if (tiles.length > MAX_CORRIDOR_SECTION) {
        tiles.sort((a, b) => a.x - b.x || a.y - b.y);
        const chunks = Math.ceil(tiles.length / MAX_CORRIDOR_SECTION);
        const size = Math.ceil(tiles.length / chunks);
        for (let c = 1; c < chunks; c++) {
          const id = next++;
          for (let i = c * size; i < Math.min(tiles.length, (c + 1) * size); i++) {
            section[tiles[i].y][tiles[i].x] = id;
          }
        }
      }
    }
  }
  return section;
}

/** Cases de la section contenant (x, y). */
export function getSectionTiles(
  state: Pick<GameState, 'sections' | 'cols' | 'rows'>,
  x: number,
  y: number,
): Point[] {
  if (!inBounds(state, x, y)) return [];
  const id = state.sections[y]?.[x] ?? -1;
  if (id < 0) return [];
  const tiles: Point[] = [];
  for (let yy = 0; yy < state.rows; yy++) {
    for (let xx = 0; xx < state.cols; xx++) {
      if (state.sections[yy][xx] === id) tiles.push({ x: xx, y: yy });
    }
  }
  return tiles;
}

export function sameSection(
  state: Pick<GameState, 'sections'>,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean {
  const a = state.sections[y1]?.[x1] ?? -1;
  return a >= 0 && a === (state.sections[y2]?.[x2] ?? -2);
}

export function getDoorBetween(
  state: Pick<GameState, 'doors'>,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Door | null {
  return state.doors[getEdgeKey(x1, y1, x2, y2)] ?? null;
}

export function isDoorClosedBetween(
  state: Pick<GameState, 'doors'>,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean {
  const door = getDoorBetween(state, x1, y1, x2, y2);
  return door ? !door.open && !door.destroyed : false;
}

export interface ActionableDoor {
  /** Clé du battant principal (un sas de 2 cases n'est proposé qu'une fois). */
  key: string;
  door: Door;
  /** Tous les battants du sas (absent ou un seul pour un sas simple). */
  members?: Door[];
  /** Libellé directionnel lisible (ex. « Sas au nord », « Sas à l'est »). */
  label: string;
  /** Action qui sera appliquée à ce sas. */
  actionLabel: 'Ouvrir' | 'Fermer';
  /** Centre géométrique de l'arête du sas (milieu d'un sas large) en unités de case. */
  edgeCenter: { x: number; y: number };
  /** Centres des arêtes de chaque battant (hit-test le long d'un sas large). */
  edgeCenters?: { x: number; y: number }[];
}

/** La porte proposée borde la case `(x, y)` (par l'un quelconque de ses battants). */
export function actionableDoorTouchesTile(
  choice: Pick<ActionableDoor, 'door' | 'members'>,
  x: number,
  y: number,
): boolean {
  return (choice.members ?? [choice.door]).some((d) => (d.x1 === x && d.y1 === y) || (d.x2 === x && d.y2 === y));
}

/** Calcule le centre géométrique d'un sas (en unités de case, là où il est dessiné). */
export function getDoorEdgeCenter(door: Pick<Door, 'x1' | 'y1' | 'x2' | 'y2'>): {
  x: number;
  y: number;
} {
  return {
    x: (door.x1 + door.x2 + 1) / 2,
    y: (door.y1 + door.y2 + 1) / 2,
  };
}

/** Retourne un libellé directionnel français pour un sas par rapport au centre du Ferrailleur. */
export function formatDoorDirectionLabel(
  salvager: Pick<Salvager, 'x' | 'y'>,
  door: Pick<Door, 'x1' | 'y1' | 'x2' | 'y2'>,
): string {
  return formatDirectionLabelFromCenter(salvager, getDoorEdgeCenter(door));
}

function formatDirectionLabelFromCenter(
  salvager: Pick<Salvager, 'x' | 'y'>,
  center: { x: number; y: number },
): string {
  const dx = center.x - (salvager.x + 0.5);
  const dy = center.y - (salvager.y + 0.5);
  const angle = Math.atan2(dy, dx); // 0 = Est, -PI/2 = Nord, PI/2 = Sud, ±PI = Ouest
  const octant = Math.round(angle / (Math.PI / 4));
  const normalized = ((octant % 8) + 8) % 8;
  switch (normalized) {
    case 0:
      return "Sas à l'est";
    case 1:
      return 'Sas au sud-est';
    case 2:
      return 'Sas au sud';
    case 3:
      return 'Sas au sud-ouest';
    case 4:
      return "Sas à l'ouest";
    case 5:
      return 'Sas au nord-ouest';
    case 6:
      return 'Sas au nord';
    case 7:
      return 'Sas au nord-est';
    default:
      return 'Sas étanche';
  }
}

/**
 * Retourne les 5 arêtes de l'arc frontal d'un Ferrailleur.
 */
export function getFrontDoorEdgesForSalvager(
  s: Pick<Salvager, 'x' | 'y' | 'dir'>,
): [number, number, number, number][] {
  const fdx = DIR_DX[s.dir];
  const fdy = DIR_DY[s.dir];
  const ldx = DIR_DX[(s.dir + 3) % 4];
  const ldy = DIR_DY[(s.dir + 3) % 4];
  const rdx = DIR_DX[(s.dir + 1) % 4];
  const rdy = DIR_DY[(s.dir + 1) % 4];
  const frontX = s.x + fdx;
  const frontY = s.y + fdy;

  return [
    [s.x, s.y, frontX, frontY],
    [frontX, frontY, frontX + ldx, frontY + ldy],
    [frontX, frontY, frontX + rdx, frontY + rdy],
    [s.x + ldx, s.y + ldy, frontX + ldx, frontY + ldy],
    [s.x + rdx, s.y + rdy, frontX + rdx, frontY + rdy],
  ];
}

/** Clés d'arête (normalisées) des 5 sas potentiels dans l'arc frontal d'un Ferrailleur. */
export function getFrontDoorEdgeKeysForSalvager(
  s: Pick<Salvager, 'x' | 'y' | 'dir'>,
): Set<string> {
  return new Set(
    getFrontDoorEdgesForSalvager(s).map(([x1, y1, x2, y2]) => getEdgeKey(x1, y1, x2, y2)),
  );
}

/** Vrai si le sas `doorKey` est fermé, intact, non soudé et non bloqué par le feu (ouvrable à 1 PA). */
export function isDoorOpenableByAction(
  state: Pick<GameState, 'doors' | 'fireTiles'>,
  doorKey: string,
): boolean {
  const door = state.doors[doorKey];
  if (!door || door.open || door.destroyed || door.welded) return false;
  return !isDoorGroupAdjacentToFire(state, doorKey);
}

export function getFrontDoorForSalvager(
  state: Pick<GameState, 'doors'>,
  s: Salvager | null,
): { key: string; door: Door } | null {
  if (!s || !s.alive) return null;
  for (const [x1, y1, x2, y2] of getFrontDoorEdgesForSalvager(s)) {
    const key = getEdgeKey(x1, y1, x2, y2);
    const door = state.doors[key];
    if (door) return { key, door };
  }
  return null;
}

/**
 * Renvoie la liste exhaustive des sas effectivement actionnables par `salvager`
 * (position, orientation, PA/PC suffisants, sas non cisaillé et non bloqué par les flammes),
 * enrichie de leurs libellés directionnels lisibles.
 */
export function getActionableDoorsForSalvager(
  state: Pick<GameState, 'doors' | 'fireTiles' | 'cp'> & Partial<Pick<GameState, 'reaction'>>,
  salvager: Salvager | null,
): ActionableDoor[] {
  if (!salvager || !salvager.alive) return [];
  if (getSpendableAp(state, salvager) < RULES.salvagerCosts.door) return [];

  const seen = new Set<string>();
  const result: ActionableDoor[] = [];

  for (const [x1, y1, x2, y2] of getFrontDoorEdgesForSalvager(salvager)) {
    const edgeKey = getEdgeKey(x1, y1, x2, y2);
    if (!state.doors[edgeKey]) continue;
    const keys = getDoorGroupKeys(state.doors, edgeKey);
    const key = keys[0];
    if (seen.has(key)) continue;
    seen.add(key);

    const door = state.doors[key];
    if (door.destroyed || door.welded) continue;
    if (!door.open && isDoorGroupAdjacentToFire(state, key)) continue;

    const members = keys.map((k) => state.doors[k]);
    const edgeCenters = members.map(getDoorEdgeCenter);
    const edgeCenter = {
      x: edgeCenters.reduce((a, c) => a + c.x, 0) / edgeCenters.length,
      y: edgeCenters.reduce((a, c) => a + c.y, 0) / edgeCenters.length,
    };
    result.push({
      key,
      door,
      members,
      label: formatDirectionLabelFromCenter(salvager, edgeCenter),
      actionLabel: door.open ? 'Fermer' : 'Ouvrir',
      edgeCenter,
      edgeCenters,
    });
  }

  return result;
}

/**
 * Retourne les sas actionnables qui bordent directement la case `(x, y)`.
 */
export function getActionableDoorsTouchingTile(
  state: Pick<GameState, 'doors' | 'fireTiles' | 'cp'> & Partial<Pick<GameState, 'reaction'>>,
  salvager: Salvager | null,
  x: number,
  y: number,
): ActionableDoor[] {
  return getActionableDoorsForSalvager(state, salvager).filter((d) => actionableDoorTouchesTile(d, x, y));
}

/** Vérifie si `salvager` est adjacent à la porte `doorKey` (arc frontal ou case bordant directement l'arête). */
export function isDoorAdjacentToSalvager(
  state: Pick<GameState, 'doors'>,
  salvager: Pick<Salvager, 'x' | 'y' | 'dir' | 'alive'>,
  doorKey: string,
): boolean {
  if (!salvager.alive) return false;
  const keys = getDoorGroupKeys(state.doors, doorKey);
  if (keys.length === 0) return false;
  const touchesTile = keys.some((k) => {
    const d = state.doors[k];
    return (
      (d.x1 === salvager.x && d.y1 === salvager.y) ||
      (d.x2 === salvager.x && d.y2 === salvager.y)
    );
  });
  if (touchesTile) return true;
  const frontSet = new Set(
    getFrontDoorEdgesForSalvager(salvager).map(([x1, y1, x2, y2]) => getEdgeKey(x1, y1, x2, y2)),
  );
  return keys.some((k) => frontSet.has(k));
}

/** Retourne la meilleure porte soudable adjacente au Ferrailleur (priorité à l'arête directement devant). */
export function getBestWeldDoorForSalvager(
  state: Pick<GameState, 'doors'>,
  salvager: Salvager | null,
): { key: string; door: Door } | null {
  if (!salvager || !salvager.alive) return null;
  for (const [x1, y1, x2, y2] of getFrontDoorEdgesForSalvager(salvager)) {
    const edgeKey = getEdgeKey(x1, y1, x2, y2);
    const d = state.doors[edgeKey];
    if (d && !d.destroyed && !d.welded) {
      const primary = getDoorGroupPrimaryKey(state.doors, edgeKey);
      return { key: primary, door: state.doors[primary] };
    }
  }
  for (let dIdx = 0; dIdx < 4; dIdx++) {
    const nx = salvager.x + DIR_DX[dIdx];
    const ny = salvager.y + DIR_DY[dIdx];
    const edgeKey = getEdgeKey(salvager.x, salvager.y, nx, ny);
    const d = state.doors[edgeKey];
    if (d && !d.destroyed && !d.welded) {
      const primary = getDoorGroupPrimaryKey(state.doors, edgeKey);
      return { key: primary, door: state.doors[primary] };
    }
  }
  return null;
}

/** Hit-test sur toutes les portes du plateau (pour infobulle au survol et tirs sur sas). */
export function findHitDoors(
  tileFloatX: number,
  tileFloatY: number,
  doors: Record<string, Door>,
  hitRadiusTiles = 0.34,
): DoorRenderGroup[] {
  const groups = groupDoorsForRender(doors);
  const hits: { group: DoorRenderGroup; dist: number }[] = [];
  for (const g of groups) {
    const centers = g.keys.map((k) => getDoorEdgeCenter(doors[k]));
    const dist = distanceToSegment(tileFloatX, tileFloatY, centers[0], centers[centers.length - 1]);
    if (dist <= hitRadiusTiles) {
      hits.push({ group: g, dist });
    }
  }
  hits.sort((a, b) => a.dist - b.dist);
  return hits.map((h) => h.group);
}

/**
 * Hit-test précis sur l'arête dessinée des sas actionnables (coordonnées flottantes en unités de case).
 * Renvoie les sas dont le centre d'arête est à distance <= `hitRadiusTiles`, triés par proximité.
 */
export function findHitActionableDoors(
  tileFloatX: number,
  tileFloatY: number,
  doors: readonly ActionableDoor[],
  hitRadiusTiles = 0.34,
): ActionableDoor[] {
  const hits: { door: ActionableDoor; dist: number }[] = [];
  for (const d of doors) {
    const centers = d.edgeCenters?.length ? d.edgeCenters : [d.edgeCenter];
    const dist = distanceToSegment(tileFloatX, tileFloatY, centers[0], centers[centers.length - 1]);
    if (dist <= hitRadiusTiles) {
      hits.push({ door: d, dist });
    }
  }
  hits.sort((a, b) => a.dist - b.dist);
  return hits.map((h) => h.door);
}

/** Distance d'un point au segment [a, b] (point unique si a = b). */
function distanceToSegment(
  px: number,
  py: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / len2));
  return Math.hypot(px - (a.x + t * vx), py - (a.y + t * vy));
}

/**
 * PA utilisables par `salvager` pour sa prochaine action : ses propres PA pendant le tour
 * de l'équipe, les Points de Commandement pendant une fenêtre de réaction de la phase Sporulée.
 */
export function getSpendableAp(
  state: Pick<GameState, 'cp'> & Partial<Pick<GameState, 'reaction'>>,
  salvager: Pick<Salvager, 'ap'>,
): number {
  return state.reaction ? state.cp : salvager.ap;
}

/** Les 8 voisins atteignables d'une case (pas diagonal possible si un côté est libre) et l'échelle. */
export const NEIGHBOR_OFFSETS: readonly [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

/** Vrai si la brèche `(x, y)` figure dans `state.sealedEntries`. */
export function isEntrySealed(
  state: Partial<Pick<GameState, 'sealedEntries'>>,
  x: number,
  y: number,
): boolean {
  return Boolean(state.sealedEntries?.some((p) => p.x === x && p.y === y));
}

/** Ensemble des clés `"x,y"` des brèches scellées. */
export function getSealedEntryKeySet(
  state: Partial<Pick<GameState, 'sealedEntries'>>,
): Set<string> {
  const out = new Set<string>();
  for (const p of state.sealedEntries ?? []) {
    out.add(`${p.x},${p.y}`);
  }
  return out;
}

/** Retourne la brèche d'entrée à `(x, y)` si elle existe dans `state.entryPoints`. */
export function getEntryPointAt(
  state: Pick<GameState, 'entryPoints'>,
  x: number,
  y: number,
): Point | null {
  return state.entryPoints.find((ep) => ep.x === x && ep.y === y) ?? null;
}

/** Vrai si `salvager` peut atteindre la brèche `ep` (sur la case ou orthogonalement/diagonalement adjacent sans cloison ni sas fermé). */
export function isEntryInSealRange(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'doors'>,
  salvager: Pick<Salvager, 'x' | 'y' | 'alive'>,
  ep: Point,
): boolean {
  if (!salvager.alive) return false;
  if (salvager.x === ep.x && salvager.y === ep.y) return true;
  if (chebyshev(salvager.x, salvager.y, ep.x, ep.y) > 1) return false;
  if (Math.abs(salvager.x - ep.x) + Math.abs(salvager.y - ep.y) === 1) {
    const d = state.doors[getEdgeKey(salvager.x, salvager.y, ep.x, ep.y)];
    return !d || d.open || Boolean(d.destroyed);
  }
  // Diagonale : au moins un côté orthogonal praticable sans cloison ni sas fermé.
  const c1Open =
    inBounds(state, ep.x, salvager.y) &&
    state.grid[salvager.y][ep.x] !== 0 &&
    (() => {
      const d1 = state.doors[getEdgeKey(salvager.x, salvager.y, ep.x, salvager.y)];
      const d2 = state.doors[getEdgeKey(ep.x, salvager.y, ep.x, ep.y)];
      return (!d1 || d1.open || Boolean(d1.destroyed)) && (!d2 || d2.open || Boolean(d2.destroyed));
    })();
  const c2Open =
    inBounds(state, salvager.x, ep.y) &&
    state.grid[ep.y][salvager.x] !== 0 &&
    (() => {
      const d1 = state.doors[getEdgeKey(salvager.x, salvager.y, salvager.x, ep.y)];
      const d2 = state.doors[getEdgeKey(salvager.x, ep.y, ep.x, ep.y)];
      return (!d1 || d1.open || Boolean(d1.destroyed)) && (!d2 || d2.open || Boolean(d2.destroyed));
    })();
  return c1Open || c2Open;
}

/** Brèches actives à portée et non occupées par un ennemi, triées par proximité de `salvager`. */
export function getSealableEntriesForSalvager(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'doors' | 'entryPoints' | 'cp' | 'spored' | 'blips'> &
    Partial<Pick<GameState, 'sealedEntries' | 'reaction'>>,
  salvager: Salvager | null,
): Point[] {
  if (!salvager || !salvager.alive) return [];
  if (getSpendableAp(state, salvager) < RULES.salvagerCosts.sealSpawn) return [];
  return state.entryPoints
    .filter((ep) => {
      if (isEntrySealed(state, ep.x, ep.y)) return false;
      if (!isEntryInSealRange(state, salvager, ep)) return false;
      const enemyOnTile =
        state.spored.some((s) => s.alive && s.x === ep.x && s.y === ep.y) ||
        state.blips.some((b) => b.alive && b.x === ep.x && b.y === ep.y);
      return !enemyOnTile;
    })
    .sort((a, b) => {
      const da = Math.abs(a.x - salvager.x) + Math.abs(a.y - salvager.y);
      const db = Math.abs(b.x - salvager.x) + Math.abs(b.y - salvager.y);
      return da - db || a.y - b.y || a.x - b.x;
    });
}

/** Position (en unités de case) de la pastille cliquable « Sceller » sur une brèche. */
export function getEntryPillPosition(
  state: Pick<GameState, 'salvagers' | 'spored' | 'blips'>,
  ep: Point,
): Point {
  const occupied = getUnitAt(state, ep.x, ep.y) !== null;
  return {
    x: ep.x + 0.5,
    y: occupied ? ep.y + 0.84 : ep.y + 0.2,
  };
}

/** Hit-test sur les pastilles « Sceller » des brèches à portée (coordonnées flottantes en cases). */
export function findHitActionableEntries(
  tileFloatX: number,
  tileFloatY: number,
  state: Pick<GameState, 'salvagers' | 'spored' | 'blips'>,
  entries: readonly Point[],
  hitRadiusTiles = 0.3,
): Point[] {
  const hits: { entry: Point; dist: number }[] = [];
  for (const entry of entries) {
    const pos = getEntryPillPosition(state, entry);
    const dist = Math.hypot(tileFloatX - pos.x, tileFloatY - pos.y);
    if (dist <= hitRadiusTiles) hits.push({ entry, dist });
  }
  hits.sort((a, b) => a.dist - b.dist);
  return hits.map((h) => h.entry);
}

export function getSelectedSalvager(
  state: Pick<GameState, 'salvagers' | 'selectedSalvagerId'>,
): Salvager | null {
  const m = state.salvagers.find((u) => u.id === state.selectedSalvagerId && u.alive);
  if (m) return m;
  return state.salvagers.find((u) => u.alive) ?? null;
}

export function getDirBetween(x1: number, y1: number, x2: number, y2: number): Direction {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 1 : 3;
  return dy >= 0 ? 2 : 0;
}

/**
 * Calcule l'orientation cardinale (0=N, 1=E, 2=S, 3=O) associée à un pas
 * de `(x1, y1)` vers `(x2, y2)`. Conserve `fallbackDir` si aucun déplacement
 * effectif n'a lieu (`dx === 0 && dy === 0`).
 */
export function getStepDirection(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  fallbackDir: Direction,
): Direction {
  if (x1 === x2 && y1 === y2) return fallbackDir;
  return getDirBetween(x1, y1, x2, y2);
}

export function buildBoardFromMission(mission: MissionDef): {
  grid: TileType[][];
  rows: number;
  cols: number;
  doors: Record<string, Door>;
  entryPoints: Point[];
  blackBoxPos: Point | null;
  sections: number[][];
  ladders: LadderLink[];
} {
  const grid: TileType[][] = mission.map.map((row) => [...row]);
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const doors: Record<string, Door> = {};
  const entryPoints: Point[] = [];

  for (const [x1, y1, x2, y2] of mission.doors) {
    doors[getEdgeKey(x1, y1, x2, y2)] = {
      x1,
      y1,
      x2,
      y2,
      open: false,
      hp: RULES.door.baseHp,
      maxHp: RULES.door.baseHp,
    };
  }
  for (const [x1, y1, x2, y2] of mission.wideDoors ?? []) {
    const [tx1, ty1, tx2, ty2] = getWideDoorTwinEdge(x1, y1, x2, y2);
    const key = getEdgeKey(x1, y1, x2, y2);
    const twinKey = getEdgeKey(tx1, ty1, tx2, ty2);
    doors[key] = {
      x1,
      y1,
      x2,
      y2,
      open: false,
      hp: RULES.door.baseHp,
      maxHp: RULES.door.baseHp,
      pair: twinKey,
    };
    doors[twinKey] = {
      x1: tx1,
      y1: ty1,
      x2: tx2,
      y2: ty2,
      open: false,
      hp: RULES.door.baseHp,
      maxHp: RULES.door.baseHp,
      pair: key,
    };
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (grid[y][x] === 5) entryPoints.push({ x, y });
    }
  }

  const ladders: LadderLink[] = (mission.ladders ?? []).map(([x1, y1, x2, y2]) => ({
    a: { x: x1, y: y1 },
    b: { x: x2, y: y2 },
  }));

  return {
    grid,
    rows,
    cols,
    doors,
    entryPoints,
    blackBoxPos: mission.blackBoxPos ? { ...mission.blackBoxPos } : null,
    sections: computeSections(grid, doors),
    ladders,
  };
}
