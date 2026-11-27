import type { Direction, Door, GameState, Marine, MissionDef, Point, TileType, UnitRef } from './types';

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
  state: Pick<GameState, 'marines' | 'stealers' | 'blips'>,
  x: number,
  y: number,
): UnitRef | null {
  const m = state.marines.find((u) => u.alive && u.x === x && u.y === y);
  if (m) return { type: 'MARINE', unit: m };
  const s = state.stealers.find((u) => u.alive && u.x === x && u.y === y);
  if (s) return { type: 'STEALER', unit: s };
  const b = state.blips.find((u) => u.alive && u.x === x && u.y === y);
  if (b) return { type: 'BLIP', unit: b };
  return null;
}

export function isOccupied(
  state: Pick<GameState, 'marines' | 'stealers' | 'blips'>,
  x: number,
  y: number,
): boolean {
  return getUnitAt(state, x, y) !== null;
}

export function isWalkableTile(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'fireTiles'>,
  x: number,
  y: number,
): boolean {
  if (!inBounds(state, x, y)) return false;
  const t = state.grid[y][x];
  if (t === 0) return false;
  if (state.fireTiles[`${x},${y}`]) return false;
  return true;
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
  return door ? !door.open : false;
}

export function getFrontDoorForMarine(
  state: Pick<GameState, 'doors'>,
  m: Marine | null,
): { key: string; door: Door } | null {
  if (!m || !m.alive) return null;
  const fdx = DIR_DX[m.dir];
  const fdy = DIR_DY[m.dir];
  const ldx = DIR_DX[(m.dir + 3) % 4];
  const ldy = DIR_DY[(m.dir + 3) % 4];
  const rdx = DIR_DX[(m.dir + 1) % 4];
  const rdy = DIR_DY[(m.dir + 1) % 4];
  const frontX = m.x + fdx;
  const frontY = m.y + fdy;

  const edges: [number, number, number, number][] = [
    [m.x, m.y, frontX, frontY],
    [frontX, frontY, frontX + ldx, frontY + ldy],
    [frontX, frontY, frontX + rdx, frontY + rdy],
    [m.x + ldx, m.y + ldy, frontX + ldx, frontY + ldy],
    [m.x + rdx, m.y + rdy, frontX + rdx, frontY + rdy],
  ];

  for (const [x1, y1, x2, y2] of edges) {
    const key = getEdgeKey(x1, y1, x2, y2);
    const door = state.doors[key];
    if (door) return { key, door };
  }
  return null;
}

export function getSelectedMarine(state: Pick<GameState, 'marines' | 'selectedMarineId'>): Marine | null {
  const m = state.marines.find((u) => u.id === state.selectedMarineId && u.alive);
  if (m) return m;
  return state.marines.find((u) => u.alive) ?? null;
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
  catPos: Point | null;
} {
  const grid: TileType[][] = mission.map.map((row) => [...row]);
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const doors: Record<string, Door> = {};
  const entryPoints: Point[] = [];

  for (const [x1, y1, x2, y2] of mission.doors) {
    doors[getEdgeKey(x1, y1, x2, y2)] = { x1, y1, x2, y2, open: false };
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (grid[y][x] === 5) entryPoints.push({ x, y });
    }
  }

  return {
    grid,
    rows,
    cols,
    doors,
    entryPoints,
    catPos: mission.catPos ? { ...mission.catPos } : null,
  };
}
