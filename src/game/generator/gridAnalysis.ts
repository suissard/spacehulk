import { DIR_DX, DIR_DY, getEdgeKey } from '../board';
import type { Point, TileType } from '../types';

/** Calcule la distance BFS exacte (en cases, à travers murs) depuis un ensemble de sources. */
export function computeBfsDistances(grid: TileType[][], sources: Point[]): Map<string, number> {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const dist = new Map<string, number>();
  const queue: Point[] = [];

  for (const s of sources) {
    if (s.y < 0 || s.y >= rows || s.x < 0 || s.x >= cols) continue;
    if (grid[s.y][s.x] === 0) continue;
    const key = `${s.x},${s.y}`;
    if (!dist.has(key)) {
      dist.set(key, 0);
      queue.push({ x: s.x, y: s.y });
    }
  }

  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++];
    const curDist = dist.get(`${curr.x},${curr.y}`)!;
    for (let d = 0; d < 4; d++) {
      const nx = curr.x + DIR_DX[d];
      const ny = curr.y + DIR_DY[d];
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      if (grid[ny][nx] === 0) continue;
      const nKey = `${nx},${ny}`;
      if (!dist.has(nKey)) {
        dist.set(nKey, curDist + 1);
        queue.push({ x: nx, y: ny });
      }
    }
  }

  return dist;
}

/** Compte les voisins orthogonaux praticables d'une case. */
export function getWalkableNeighbors(grid: TileType[][], x: number, y: number): Point[] {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const out: Point[] = [];
  for (let d = 0; d < 4; d++) {
    const nx = x + DIR_DX[d];
    const ny = y + DIR_DY[d];
    if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && grid[ny][nx] !== 0) {
      out.push({ x: nx, y: ny });
    }
  }
  return out;
}

/** Retourne vrai si la case appartient à un bloc 2×2 praticable (salle). */
export function isRoomTile(grid: TileType[][], x: number, y: number): boolean {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  if (grid[y]?.[x] === 0) return false;
  const offsets: readonly [number, number][] = [
    [-1, -1],
    [0, -1],
    [-1, 0],
    [0, 0],
  ];
  for (const [ox, oy] of offsets) {
    const bx = x + ox;
    const by = y + oy;
    if (bx < 0 || by < 0 || bx + 1 >= cols || by + 1 >= rows) continue;
    if (
      grid[by][bx] !== 0 &&
      grid[by][bx + 1] !== 0 &&
      grid[by + 1][bx] !== 0 &&
      grid[by + 1][bx + 1] !== 0
    ) {
      return true;
    }
  }
  return false;
}

/** Calcule la plus longue ligne droite praticable sans porte (horizontale ou verticale). */
export function findLongestUnbrokenRun(
  grid: TileType[][],
  doorSet: Set<string>,
): { length: number; cells: Point[] } {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  let bestLen = 0;
  let bestCells: Point[] = [];

  // Scans horizontaux
  for (let y = 0; y < rows; y++) {
    let run: Point[] = [];
    for (let x = 0; x < cols; x++) {
      if (grid[y][x] === 0) {
        if (run.length > bestLen) {
          bestLen = run.length;
          bestCells = run;
        }
        run = [];
        continue;
      }
      if (run.length > 0 && doorSet.has(getEdgeKey(x - 1, y, x, y))) {
        if (run.length > bestLen) {
          bestLen = run.length;
          bestCells = run;
        }
        run = [{ x, y }];
      } else {
        run.push({ x, y });
      }
    }
    if (run.length > bestLen) {
      bestLen = run.length;
      bestCells = run;
    }
  }

  // Scans verticaux
  for (let x = 0; x < cols; x++) {
    let run: Point[] = [];
    for (let y = 0; y < rows; y++) {
      if (grid[y][x] === 0) {
        if (run.length > bestLen) {
          bestLen = run.length;
          bestCells = run;
        }
        run = [];
        continue;
      }
      if (run.length > 0 && doorSet.has(getEdgeKey(x, y - 1, x, y))) {
        if (run.length > bestLen) {
          bestLen = run.length;
          bestCells = run;
        }
        run = [{ x, y }];
      } else {
        run.push({ x, y });
      }
    }
    if (run.length > bestLen) {
      bestLen = run.length;
      bestCells = run;
    }
  }

  return { length: bestLen, cells: bestCells };
}

/** Bornes proportionnelles du nombre de portes selon la surface praticable. */
export function getDoorBounds(walkableTiles: number): { minDoors: number; maxDoors: number } {
  const minDoors = Math.max(3, Math.floor(walkableTiles / 22));
  const maxDoors = Math.max(minDoors + 5, Math.ceil(walkableTiles / 6));
  return { minDoors, maxDoors };
}
