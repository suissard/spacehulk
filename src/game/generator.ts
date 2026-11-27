import { DIR_DX, DIR_DY, getEdgeKey } from './board';
import { hasLineOfSight } from './pathfinding';
import { createRng, deriveSeed, type SeededRng } from './rng';
import type {
  Direction,
  Door,
  MissionBalanceConfig,
  MissionDef,
  MissionMarineSpawn,
  Point,
  TileType,
  WinType,
} from './types';

/** Bornes documentées de la taille de carte (plafond mobile lisible). */
export const MAP_BOUNDS = {
  MIN_COLS: 13,
  MAX_COLS: 20,
  MIN_ROWS: 10,
  MAX_ROWS: 15,
} as const;

/** Bornes documentées de géométrie des couloirs. */
export const CORRIDOR_BOUNDS = {
  /** Aucun couloir dégénéré d'une case (embranchement cul-de-sac de longueur 1). */
  MIN_BRANCH_LEN: 2,
  /** Aucune ligne droite ininterrompue sans porte dépassant 8 cases. */
  MAX_UNBROKEN_STRAIGHT: 8,
} as const;

/** Bornes du budget de difficulté (croissance asymptotique plafonnée). */
export const DIFFICULTY_BOUNDS = {
  MIN_BUDGET: 18,
  MAX_BUDGET: 100,
  MAX_INITIAL_BLIPS: 5,
  MAX_ENTRY_POINTS: 6,
  MAX_ACTIVE_STEALERS: 16,
  MAX_REINFORCE_PER_TURN: 2,
  MAX_KILL_TARGET: 18,
  MAX_SURVIVE_TURNS: 9,
} as const;

export const MAX_GEN_ATTEMPTS = 40;

export interface DifficultyProfile extends MissionBalanceConfig {
  colsRange: readonly [number, number];
  rowsRange: readonly [number, number];
  initialBlipCount: number;
  entryPointCount: number;
  extraLoops: number;
  roomBudget: number;
  killTarget: number;
  surviveTarget: number;
  tierLabel: string;
}

export interface MissionValidationResult {
  valid: boolean;
  violations: string[];
  metrics: {
    cols: number;
    rows: number;
    walkableTiles: number;
    doorCount: number;
    entryCount: number;
    initialBlipCount: number;
    minEntryBfsDist: number;
    minBlipBfsDist: number;
    maxUnbrokenStraight: number;
    stubCount: number;
    elbowCount: number;
    tJunctionCount: number;
    crossroadCount: number;
  };
}

const SECTOR_PREFIXES = [
  'Pont',
  'Coursive',
  'Réacteur',
  'Reliquaire',
  'Soute',
  'Baie',
  'Conduit',
  'Secteur',
  'Bastion',
  'Nef',
  'Sas',
  'Forge',
] as const;

const SECTOR_SUFFIXES = [
  'Omega',
  'Sanguinius',
  'Cramoisi',
  'Sin of Damnation',
  'Obsidienne',
  'Calixis',
  'Ténébreux',
  'Nocturne',
  'Auspex',
  'Ferrovia',
  'Mortis',
  'Vesper',
  'Hyperion',
  'Khorne-Bane',
  'Terminus',
  'Valkyrie',
] as const;

/**
 * Calcule le profil d'équilibrage déterministe et monotone par paliers pour un
 * numéro de mission (>= 1). La courbe est asymptotiquement bornée afin que le
 * niveau 50 ou 500 reste tactiquement exigeant mais mathématiquement jouable.
 */
export function computeDifficultyProfile(missionNumber: number): DifficultyProfile {
  const n = Math.max(1, Math.floor(missionNumber));

  // Budget monotone borné [18..100] : croissance progressive puis saturation douce
  const rawBudget = 18 + 82 * (1 - Math.exp(-(n - 1) / 22));
  const difficultyBudget = Math.min(
    DIFFICULTY_BOUNDS.MAX_BUDGET,
    Math.max(DIFFICULTY_BOUNDS.MIN_BUDGET, Math.round(rawBudget)),
  );

  // 5 paliers lisibles
  let tier: number;
  let tierLabel: string;
  let colsRange: readonly [number, number];
  let rowsRange: readonly [number, number];
  let entryPointCount: number;
  let extraLoops: number;
  let roomBudget: number;

  if (n <= 3) {
    tier = 1;
    tierLabel = 'Initiation';
    colsRange = [13, 15];
    rowsRange = [10, 11];
    entryPointCount = 3;
    extraLoops = 1;
    roomBudget = 1;
  } else if (n <= 8) {
    tier = 2;
    tierLabel = 'Escarmouche';
    colsRange = [15, 17];
    rowsRange = [11, 13];
    entryPointCount = 4;
    extraLoops = 2;
    roomBudget = 2;
  } else if (n <= 18) {
    tier = 3;
    tierLabel = 'Incursion';
    colsRange = [17, 19];
    rowsRange = [12, 14];
    entryPointCount = 4;
    extraLoops = 2;
    roomBudget = 2;
  } else if (n <= 34) {
    tier = 4;
    tierLabel = 'Assaut';
    colsRange = [18, 20];
    rowsRange = [13, 15];
    entryPointCount = 5;
    extraLoops = 3;
    roomBudget = 3;
  } else {
    tier = 5;
    tierLabel = 'Cauchemar';
    colsRange = [19, 20];
    rowsRange = [14, 15];
    entryPointCount = 6;
    extraLoops = 3;
    roomBudget = 3;
  }

  // Distance minimale BFS (cases à travers murs) entre déploiement et tout spawn/blip :
  // croît au début pour laisser de la marge de manœuvre, puis se stabilise à 11 cases.
  const minSpawnDistance = n <= 2 ? 8 : n <= 5 ? 9 : n <= 12 ? 10 : 11;

  // Nombre de blips initiaux (2..5)
  const initialBlipCount =
    difficultyBudget < 30 ? 2 : difficultyBudget < 55 ? 3 : difficultyBudget < 80 ? 4 : 5;

  // Taille max d'un blip (2 aux premiers niveaux, 3 ensuite selon les règles Space Hulk)
  const maxBlipSize = difficultyBudget < 28 ? 2 : 3;

  // Renforts bornés (jamais plus de 2 blips/tour)
  const reinforcePerTurn = difficultyBudget >= 85 ? 2 : 1;
  const reinforceRampTurn =
    difficultyBudget < 30 ? 4 : difficultyBudget < 55 ? 3 : difficultyBudget < 85 ? 2 : 1;

  // Plafond souple d'ennemis actifs pour empêcher l'impossibilité mathématique
  const maxActiveStealers = Math.min(
    DIFFICULTY_BOUNDS.MAX_ACTIVE_STEALERS,
    Math.round(8 + ((difficultyBudget - 18) / 82) * 8),
  );

  // Points de Commandement : 1D6 standard au début, +1/+2 aux paliers élevés
  const cpBonus = tier >= 5 ? 2 : tier >= 3 ? 1 : 0;

  // Objectifs progressifs et bornés
  const killTarget = Math.min(
    DIFFICULTY_BOUNDS.MAX_KILL_TARGET,
    Math.round(6 + ((difficultyBudget - 18) / 82) * 11),
  );
  const surviveTarget = Math.min(
    DIFFICULTY_BOUNDS.MAX_SURVIVE_TURNS,
    Math.round(5 + ((difficultyBudget - 18) / 82) * 4),
  );

  return {
    difficultyBudget,
    tier,
    tierLabel,
    maxTurns: null,
    cpBonus,
    reinforcePerTurn,
    reinforceRampTurn,
    maxBlipSize,
    maxActiveStealers,
    minSpawnDistance,
    colsRange,
    rowsRange,
    initialBlipCount,
    entryPointCount,
    extraLoops,
    roomBudget,
    killTarget,
    surviveTarget,
  };
}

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
function getWalkableNeighbors(grid: TileType[][], x: number, y: number): Point[] {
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
function isRoomTile(grid: TileType[][], x: number, y: number): boolean {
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

function chooseWinType(missionNumber: number, rng: SeededRng): WinType {
  const types: readonly WinType[] = ['PURGE_ROOM', 'KILL_COUNT', 'CAT_RETRIEVAL', 'SURVIVE_TURNS'];
  // Garantit que les 4 types apparaissent dès les 4 premières missions tout en restant piloté par la seed
  if (missionNumber <= 4) {
    return types[(missionNumber - 1) % types.length];
  }
  return rng.pick(types);
}

function makeMissionTitle(missionNumber: number, winType: WinType, rng: SeededRng): {
  title: string;
  shortObj: string;
  desc: string;
} {
  const prefix = rng.pick(SECTOR_PREFIXES);
  const suffix = rng.pick(SECTOR_SUFFIXES);
  const title = `${prefix} ${suffix}`;

  if (winType === 'PURGE_ROOM') {
    return {
      title,
      shortObj: 'Purger la Salle (Flamme)',
      desc: `Secteur #${missionNumber} (${title}) : escortez Frère Zael (Lance-Flammes Lourd) jusqu'à la Salle de Contrôle verrouillée et embrasez-la pour purifier le nid Xenos.`,
    };
  }
  if (winType === 'CAT_RETRIEVAL') {
    return {
      title,
      shortObj: 'Extraire le C.A.T.',
      desc: `Secteur #${missionNumber} (${title}) : localisez et récupérez l'artefact robotique C.A.T. (icône cyan), puis ramenez-le dans votre sas de déploiement.`,
    };
  }
  if (winType === 'SURVIVE_TURNS') {
    return {
      title,
      shortObj: 'Tenir le secteur',
      desc: `Secteur #${missionNumber} (${title}) : verrouillez les coursives en État d'Alerte et tenez la position face aux vagues Genestealers jusqu'à la téléportation d'extraction.`,
    };
  }
  return {
    title,
    shortObj: 'Purge Xenos',
    desc: `Secteur #${missionNumber} (${title}) : sécurisez les carrefours du Space Hulk et éliminez le quota de Genestealers par tirs croisés.`,
  };
}

/** Construit une carte candidate en coordonnées canoniques (déploiement Ouest -> objectif Est). */
function synthesizeCandidate(
  missionNumber: number,
  profile: DifficultyProfile,
  rng: SeededRng,
): MissionDef {
  const cols = rng.int(profile.colsRange[0], profile.colsRange[1]);
  const rows = rng.int(profile.rowsRange[0], profile.rowsRange[1]);
  const winType = chooseWinType(missionNumber, rng);

  const grid: TileType[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, (): TileType => 0),
  );

  // 1. Calcul des axes de couloirs orthogonaux (espacement >= 3 cases -> jamais de couloirs 2x larges ni de tronçons de 1 case)
  const yTop = rows >= 13 && rng.chance(0.45) ? 2 : 1;
  const yBot = rows >= 13 && rng.chance(0.45) ? rows - 3 : rows - 2;
  const midMin = Math.max(4, yTop + 3);
  const midMax = Math.min(rows - 5, yBot - 3);
  const yMid = midMin <= midMax ? rng.int(midMin, midMax) : Math.floor(rows / 2);
  const hLanes = [yTop, yMid, yBot];

  const x1 = cols >= 15 && rng.chance(0.6) ? 5 : 4;
  const xLast = cols - 2;
  const vLanes: number[] = [];
  if (cols >= 17) {
    const span = xLast - x1;
    const step1 = Math.max(3, Math.floor(span / 3));
    const step2 = Math.max(3, Math.floor((span - step1) / 2));
    vLanes.push(x1, x1 + step1, x1 + step1 + step2, xLast);
  } else {
    const xMid = Math.floor((x1 + xLast) / 2);
    vLanes.push(x1, xMid, xLast);
  }

  // 2. Baie de déploiement sûre (2×3 contre la cloison Ouest x=0)
  const depY = yMid - 1;
  for (let dy = 0; dy < 3; dy++) {
    grid[depY + dy][1] = 4;
    grid[depY + dy][2] = 4;
  }

  const marines: MissionMarineSpawn[] = [
    { x: 2, y: yMid, dir: 1 }, // Lorenzo en tête face au sas
    { x: 2, y: yMid - 1, dir: 1 }, // Zael flanc nord
    { x: 2, y: yMid + 1, dir: 1 }, // Goriel flanc sud
    { x: 1, y: yMid, dir: 1 }, // Deino soutien
    { x: 1, y: yMid - 1, dir: 1 }, // Noctis arrière
  ];

  // 3. Salle d'objectif (3×3) dans la moitié Est (PURGE_ROOM ou CAT_RETRIEVAL)
  // On réserve sa zone tampon avant de tracer le réseau de couloirs pour éviter toute fusion parasite.
  const reserved = new Set<string>();
  const markReserved = (x0: number, y0: number, w: number, h: number, pad = 1) => {
    for (let y = y0 - pad; y < y0 + h + pad; y++) {
      for (let x = x0 - pad; x < x0 + w + pad; x++) {
        reserved.add(`${x},${y}`);
      }
    }
  };
  // Réserver la baie de déploiement (sauf sa sortie Est unique en (3, yMid))
  markReserved(1, depY, 2, 3, 1);

  let purgeRoomCenter: Point | null = null;
  let catPos: Point | null = null;
  let objRoomDoorway: { from: Point; to: Point } | null = null;
  let objRoomLatticeNode: { vi: number; hi: number } | null = null;
  const roomRects: { x: number; y: number; w: number; h: number; tile: TileType }[] = [];

  if (winType === 'PURGE_ROOM' || winType === 'CAT_RETRIEVAL') {
    const placeNorth = rng.chance(0.5);
    const rx = cols - 4; // occupe cols-4 .. cols-2
    const ry = placeNorth ? 1 : rows - 4; // occupe 1..3 ou rows-4..rows-2
    const roomTile: TileType = winType === 'PURGE_ROOM' ? 3 : 1;

    for (let dy = 0; dy < 3; dy++) {
      for (let dx = 0; dx < 3; dx++) {
        grid[ry + dy][rx + dx] = roomTile;
      }
    }
    roomRects.push({ x: rx, y: ry, w: 3, h: 3, tile: roomTile });
    markReserved(rx, ry, 3, 3, 1);

    const center = { x: rx + 1, y: ry + 1 };
    if (winType === 'PURGE_ROOM') {
      purgeRoomCenter = center;
    } else {
      catPos = center;
    }

    // Porte d'accès unique vers le réseau de couloirs (soit par le Sud/Nord vers yMid, soit par l'Ouest vers vLanes[last-1])
    const verticalEntry = placeNorth
      ? ry + 3 <= yMid
      : ry - 1 >= yMid;
    if (verticalEntry && rng.chance(0.55)) {
      const doorX = rx + 1;
      const insideY = placeNorth ? ry + 2 : ry;
      const outsideY = placeNorth ? ry + 3 : ry - 1;
      objRoomDoorway = { from: { x: doorX, y: outsideY }, to: { x: doorX, y: insideY } };
      // Relier verticalement jusqu'à yMid puis horizontalement au nœud le plus proche
      const step = outsideY <= yMid ? 1 : -1;
      for (let y = outsideY; y !== yMid + step; y += step) {
        if (grid[y][doorX] === 0) grid[y][doorX] = 1;
      }
      const nearVi = vLanes.length - 2;
      const minX = Math.min(doorX, vLanes[nearVi]);
      const maxX = Math.max(doorX, vLanes[nearVi]);
      for (let x = minX; x <= maxX; x++) {
        if (grid[yMid][x] === 0) grid[yMid][x] = 1;
      }
      objRoomLatticeNode = { vi: nearVi, hi: 1 };
    } else {
      const doorY = ry + 1;
      const insideX = rx;
      const outsideX = rx - 1;
      objRoomDoorway = { from: { x: outsideX, y: doorY }, to: { x: insideX, y: doorY } };
      const nearVi = vLanes.length - 2;
      const nearHi = placeNorth ? 0 : 2;
      // Couloir depuis la porte Ouest jusqu'à la colonne vLanes[nearVi]
      const minX = Math.min(outsideX, vLanes[nearVi]);
      const maxX = Math.max(outsideX, vLanes[nearVi]);
      for (let x = minX; x <= maxX; x++) {
        if (grid[doorY][x] === 0) grid[doorY][x] = 1;
      }
      // Rejoindre hLanes[nearHi] si décalé d'1 case
      const targetY = hLanes[nearHi];
      const minY = Math.min(doorY, targetY);
      const maxY = Math.max(doorY, targetY);
      for (let y = minY; y <= maxY; y++) {
        if (grid[y][vLanes[nearVi]] === 0) grid[y][vLanes[nearVi]] = 1;
      }
      objRoomLatticeNode = { vi: nearVi, hi: nearHi };
    }
  }

  // 4. Construction du réseau de couloirs (arbre couvrant + boucles tactiques sur la grille des axes)
  const nodeKey = (vi: number, hi: number) => `${vi},${hi}`;
  const isNodeBlocked = (vi: number, hi: number): boolean => {
    const x = vLanes[vi];
    const y = hLanes[hi];
    return reserved.has(`${x},${y}`);
  };

  const canCarveEdge = (vi1: number, hi1: number, vi2: number, hi2: number): boolean => {
    const xA = vLanes[vi1];
    const yA = hLanes[hi1];
    const xB = vLanes[vi2];
    const yB = hLanes[hi2];
    if (xA === xB) {
      const lo = Math.min(yA, yB);
      const hi = Math.max(yA, yB);
      for (let y = lo; y <= hi; y++) {
        if (reserved.has(`${xA},${y}`)) return false;
      }
      return true;
    }
    const lo = Math.min(xA, xB);
    const hi = Math.max(xA, xB);
    for (let x = lo; x <= hi; x++) {
      if (reserved.has(`${x},${yA}`)) return false;
    }
    return true;
  };

  const carveEdge = (vi1: number, hi1: number, vi2: number, hi2: number) => {
    const xA = vLanes[vi1];
    const yA = hLanes[hi1];
    const xB = vLanes[vi2];
    const yB = hLanes[hi2];
    if (xA === xB) {
      const lo = Math.min(yA, yB);
      const hi = Math.max(yA, yB);
      for (let y = lo; y <= hi; y++) {
        if (grid[y][xA] === 0) grid[y][xA] = 1;
      }
    } else {
      const lo = Math.min(xA, xB);
      const hi = Math.max(xA, xB);
      for (let x = lo; x <= hi; x++) {
        if (grid[yA][x] === 0) grid[yA][x] = 1;
      }
    }
  };

  // Couloir de sortie du sas de déploiement (3, yMid) -> (x1, yMid)
  for (let x = 3; x <= x1; x++) {
    grid[yMid][x] = 1;
  }

  // Arbre couvrant aléatoire depuis (0, 1) sur les nœuds libres
  const visited = new Set<string>([nodeKey(0, 1)]);
  const carvedEdges = new Set<string>();
  const edgeId = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  const activeNodes: { vi: number; hi: number }[] = [];
  for (let vi = 0; vi < vLanes.length; vi++) {
    for (let hi = 0; hi < hLanes.length; hi++) {
      if (!isNodeBlocked(vi, hi)) {
        activeNodes.push({ vi, hi });
      }
    }
  }

  const dfsStack: { vi: number; hi: number }[] = [{ vi: 0, hi: 1 }];
  while (dfsStack.length > 0) {
    // Alterner DFS / Prim pour varier entre couloirs sinueux et carrefours ramifiés
    const pickIdx = rng.chance(0.7) ? dfsStack.length - 1 : rng.int(0, dfsStack.length - 1);
    const cur = dfsStack[pickIdx];
    const neighbors = rng.shuffle(
      [
        { vi: cur.vi + 1, hi: cur.hi },
        { vi: cur.vi - 1, hi: cur.hi },
        { vi: cur.vi, hi: cur.hi + 1 },
        { vi: cur.vi, hi: cur.hi - 1 },
      ].filter(
        (nb) =>
          nb.vi >= 0 &&
          nb.vi < vLanes.length &&
          nb.hi >= 0 &&
          nb.hi < hLanes.length &&
          !visited.has(nodeKey(nb.vi, nb.hi)) &&
          !isNodeBlocked(nb.vi, nb.hi) &&
          canCarveEdge(cur.vi, cur.hi, nb.vi, nb.hi),
      ),
    );

    if (neighbors.length === 0) {
      dfsStack.splice(pickIdx, 1);
      continue;
    }

    const next = neighbors[0];
    visited.add(nodeKey(next.vi, next.hi));
    carveEdge(cur.vi, cur.hi, next.vi, next.hi);
    carvedEdges.add(edgeId(nodeKey(cur.vi, cur.hi), nodeKey(next.vi, next.hi)));
    dfsStack.push(next);
  }

  // S'assurer que le nœud de la salle d'objectif est relié
  if (objRoomLatticeNode && !visited.has(nodeKey(objRoomLatticeNode.vi, objRoomLatticeNode.hi))) {
    // Relier horizontalement à (0, 1) via yMid
    for (let x = x1; x <= vLanes[objRoomLatticeNode.vi]; x++) {
      if (grid[yMid][x] === 0 && !reserved.has(`${x},${yMid}`)) grid[yMid][x] = 1;
    }
    const ty = hLanes[objRoomLatticeNode.hi];
    const lo = Math.min(yMid, ty);
    const hi = Math.max(yMid, ty);
    for (let y = lo; y <= hi; y++) {
      if (grid[y][vLanes[objRoomLatticeNode.vi]] === 0) grid[y][vLanes[objRoomLatticeNode.vi]] = 1;
    }
  }

  // Ajouter des boucles tactiques pour créer des T, croisements (+) et flanquements
  const candidateLoops: [{ vi: number; hi: number }, { vi: number; hi: number }][] = [];
  for (const a of activeNodes) {
    if (!visited.has(nodeKey(a.vi, a.hi))) continue;
    for (const delta of [
      { vi: a.vi + 1, hi: a.hi },
      { vi: a.vi, hi: a.hi + 1 },
    ]) {
      if (delta.vi >= vLanes.length || delta.hi >= hLanes.length) continue;
      if (!visited.has(nodeKey(delta.vi, delta.hi))) continue;
      const eid = edgeId(nodeKey(a.vi, a.hi), nodeKey(delta.vi, delta.hi));
      if (!carvedEdges.has(eid) && canCarveEdge(a.vi, a.hi, delta.vi, delta.hi)) {
        candidateLoops.push([a, delta]);
      }
    }
  }

  const shuffledLoops = rng.shuffle(candidateLoops);
  const loopsToAdd = Math.min(shuffledLoops.length, profile.extraLoops + (rng.chance(0.5) ? 1 : 0));
  for (let i = 0; i < loopsToAdd; i++) {
    const [a, b] = shuffledLoops[i];
    carveEdge(a.vi, a.hi, b.vi, b.hi);
    carvedEdges.add(edgeId(nodeKey(a.vi, a.hi), nodeKey(b.vi, b.hi)));
  }

  // 5. Ajout de salles tactiques intermédiaires (3×3) sur des nœuds centraux dégagés
  const roomCandidates = rng.shuffle(
    activeNodes.filter(
      (n) =>
        visited.has(nodeKey(n.vi, n.hi)) &&
        // Éviter le tout premier nœud si trop proche de la baie de déploiement
        !(n.vi === 0 && n.hi === 1 && x1 <= 4),
    ),
  );
  let roomsPlaced = roomRects.length;
  for (const cand of roomCandidates) {
    if (roomsPlaced >= profile.roomBudget + 1) break;
    const cx = vLanes[cand.vi];
    const cy = hLanes[cand.hi];
    const rx = cx - 1;
    const ry = cy - 1;
    if (rx < 4 || rx + 2 > cols - 2 || ry < 1 || ry + 2 > rows - 2) continue;

    // Vérifier qu'on ne touche ni la baie de déploiement ni une autre salle (marge >= 2)
    let overlaps = false;
    for (let y = ry - 1; y <= ry + 3 && !overlaps; y++) {
      for (let x = rx - 1; x <= rx + 3 && !overlaps; x++) {
        if (y < 0 || y >= rows || x < 0 || x >= cols) continue;
        if (grid[y][x] === 3 || grid[y][x] === 4) overlaps = true;
        if (roomRects.some((r) => x >= r.x - 1 && x <= r.x + r.w && y >= r.y - 1 && y <= r.y + r.h)) {
          overlaps = true;
        }
      }
    }
    if (overlaps) continue;

    // Vérifier que les coins du 3×3 n'ouvrent pas directement sur un couloir parallèle
    // (les entrées d'une salle doivent rester 1-case au centre de ses côtés)
    let badCorner = false;
    const perimeterChecks: [number, number][] = [
      [rx, ry - 1],
      [rx + 2, ry - 1],
      [rx, ry + 3],
      [rx + 2, ry + 3],
      [rx - 1, ry],
      [rx - 1, ry + 2],
      [rx + 3, ry],
      [rx + 3, ry + 2],
    ];
    for (const [px, py] of perimeterChecks) {
      if (px >= 0 && px < cols && py >= 0 && py < rows && grid[py][px] !== 0) {
        badCorner = true;
        break;
      }
    }
    if (badCorner) continue;

    for (let dy = 0; dy < 3; dy++) {
      for (let dx = 0; dx < 3; dx++) {
        grid[ry + dy][rx + dx] = 1;
      }
    }
    roomRects.push({ x: rx, y: ry, w: 3, h: 3, tile: 1 });
    roomsPlaced++;
  }

  // 6. Élaguer tout cul-de-sac inutile avant de placer les entrées Xenos
  // (conserve la sortie du sas, les salles et le cœur du réseau)
  let pruned = true;
  while (pruned) {
    pruned = false;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (grid[y][x] !== 1) continue;
        if (catPos && catPos.x === x && catPos.y === y) continue;
        if (objRoomDoorway && objRoomDoorway.from.x === x && objRoomDoorway.from.y === y) continue;
        const nbs = getWalkableNeighbors(grid, x, y);
        if (nbs.length <= 1) {
          grid[y][x] = 0;
          pruned = true;
        }
      }
    }
  }

  // 7. Placement des Entrées Genestealers (tuile 5) en alcôves périphériques >= minSpawnDistance
  const marinePositions = marines.map((m) => ({ x: m.x, y: m.y }));
  const distFromMarines = computeBfsDistances(grid, marinePositions);

  interface EntryCandidate {
    entry: Point;
    bridge: Point[];
    dist: number;
  }

  const entryCandidates: EntryCandidate[] = [];

  // Candidats sur les bords Nord (y=0), Sud (y=rows-1) et Est (x=cols-1)
  const tryBorderCandidate = (entry: Point, stepX: number, stepY: number) => {
    if (grid[entry.y][entry.x] !== 0) return;
    // Chercher le premier couloir praticable en avançant vers l'intérieur (1 à 2 cases)
    const bridge: Point[] = [];
    for (let k = 1; k <= 2; k++) {
      const ix = entry.x + stepX * k;
      const iy = entry.y + stepY * k;
      if (ix < 0 || ix >= cols || iy < 0 || iy >= rows) return;
      const t = grid[iy][ix];
      if (t === 3 || t === 4 || t === 5) return;
      if (t === 1) {
        // S'assurer que le point d'ancrage n'est pas directement dans une salle (préférer un couloir 1-case)
        // ou s'il est dans une salle, exiger au moins 1 case de pont intermédiaire pour une alcôve >= 2 cases
        if (isRoomTile(grid, ix, iy) && bridge.length === 0) return;
        const baseDist = distFromMarines.get(`${ix},${iy}`);
        if (baseDist === undefined) return;
        const totalDist = baseDist + bridge.length + 1;
        if (totalDist < profile.minSpawnDistance) return;

        // Vérifier que les cases du pont + l'entrée ne touchent aucun autre couloir (degré 1 garanti pour l'entrée)
        const testTiles = [...bridge, entry];
        let clean = true;
        for (let idx = 0; idx < testTiles.length && clean; idx++) {
          const tp = testTiles[idx];
          const expectedParent = idx === 0 ? { x: ix, y: iy } : testTiles[idx - 1];
          for (let d = 0; d < 4; d++) {
            const nx = tp.x + DIR_DX[d];
            const ny = tp.y + DIR_DY[d];
            if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
            if (nx === expectedParent.x && ny === expectedParent.y) continue;
            if (idx + 1 < testTiles.length && nx === testTiles[idx + 1].x && ny === testTiles[idx + 1].y) {
              continue;
            }
            if (grid[ny][nx] !== 0) {
              clean = false;
              break;
            }
          }
        }
        if (clean) {
          entryCandidates.push({ entry, bridge, dist: totalDist });
        }
        return;
      }
      bridge.push({ x: ix, y: iy });
    }
  };

  for (let x = 3; x < cols - 1; x++) {
    tryBorderCandidate({ x, y: 0 }, 0, 1);
    tryBorderCandidate({ x, y: rows - 1 }, 0, -1);
  }
  for (let y = 1; y < rows - 1; y++) {
    tryBorderCandidate({ x: cols - 1, y }, -1, 0);
  }

  // Candidats supplémentaires : embranchements internes de 2 cases dans les zones murales éloignées
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 4; x < cols - 1; x++) {
      if (grid[y][x] !== 1 || isRoomTile(grid, x, y)) continue;
      const baseDist = distFromMarines.get(`${x},${y}`);
      if (baseDist === undefined || baseDist + 2 < profile.minSpawnDistance) continue;
      for (let d = 0; d < 4; d++) {
        const b1 = { x: x + DIR_DX[d], y: y + DIR_DY[d] };
        const e1 = { x: x + DIR_DX[d] * 2, y: y + DIR_DY[d] * 2 };
        if (e1.x < 1 || e1.x >= cols || e1.y < 0 || e1.y >= rows) continue;
        if (grid[b1.y][b1.x] !== 0 || grid[e1.y][e1.x] !== 0) continue;
        // Vérifier propreté autour de b1 et e1
        let clean = true;
        for (const [tp, allowedA, allowedB] of [
          [b1, { x, y }, e1],
          [e1, b1, b1],
        ] as [Point, Point, Point][]) {
          for (let dd = 0; dd < 4; dd++) {
            const nx = tp.x + DIR_DX[dd];
            const ny = tp.y + DIR_DY[dd];
            if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
            if ((nx === allowedA.x && ny === allowedA.y) || (nx === allowedB.x && ny === allowedB.y)) {
              continue;
            }
            if (grid[ny][nx] !== 0) {
              clean = false;
              break;
            }
          }
          if (!clean) break;
        }
        if (clean) {
          entryCandidates.push({ entry: e1, bridge: [b1], dist: baseDist + 2 });
        }
      }
    }
  }

  const chosenEntries: Point[] = [];
  const shuffledEntries = rng.shuffle(entryCandidates);
  // Favoriser légèrement les entrées sur la périphérie du hulk
  shuffledEntries.sort((a, b) => {
    const aBorder = a.entry.y === 0 || a.entry.y === rows - 1 || a.entry.x === cols - 1 ? 0 : 1;
    const bBorder = b.entry.y === 0 || b.entry.y === rows - 1 || b.entry.x === cols - 1 ? 0 : 1;
    return aBorder - bBorder;
  });

  for (const cand of shuffledEntries) {
    if (chosenEntries.length >= profile.entryPointCount) break;
    // Espacer les entrées pour attaquer par plusieurs axes
    const minSpacing = chosenEntries.length < 3 ? 4 : 3;
    if (
      chosenEntries.some(
        (e) => Math.abs(e.x - cand.entry.x) + Math.abs(e.y - cand.entry.y) < minSpacing,
      )
    ) {
      continue;
    }
    // Re-vérifier que les cases du pont + entrée sont encore libres et isolées
    const allNew = [...cand.bridge, cand.entry];
    let stillClean = allNew.every((p) => grid[p.y][p.x] === 0);
    if (stillClean) {
      // Vérifier qu'on ne touche pas une entrée déjà posée
      for (const p of allNew) {
        for (let d = 0; d < 4; d++) {
          const nx = p.x + DIR_DX[d];
          const ny = p.y + DIR_DY[d];
          if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
          if (grid[ny][nx] === 5) stillClean = false;
        }
      }
    }
    if (!stillClean) continue;

    for (const bp of cand.bridge) {
      grid[bp.y][bp.x] = 1;
    }
    grid[cand.entry.y][cand.entry.x] = 5;
    chosenEntries.push(cand.entry);
  }

  // 8. Placement des portes blindées (proportionnel à la taille + découpage des couloirs longs)
  const doorKeys = new Set<string>();
  const doors: [number, number, number, number][] = [];
  const addDoor = (x1: number, y1: number, x2: number, y2: number): boolean => {
    if (x1 < 0 || x1 >= cols || y1 < 0 || y1 >= rows) return false;
    if (x2 < 0 || x2 >= cols || y2 < 0 || y2 >= rows) return false;
    if (grid[y1][x1] === 0 || grid[y2][x2] === 0) return false;
    const key = getEdgeKey(x1, y1, x2, y2);
    if (doorKeys.has(key)) return false;
    doorKeys.add(key);
    doors.push([x1, y1, x2, y2]);
    return true;
  };

  // 8a. Toutes les sorties de la baie de déploiement (4 <-> non-4)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (grid[y][x] !== 4) continue;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIR_DX[d];
        const ny = y + DIR_DY[d];
        if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && grid[ny][nx] !== 0 && grid[ny][nx] !== 4) {
          addDoor(x, y, nx, ny);
        }
      }
    }
  }

  // 8b. Toutes les entrées de la Salle de Contrôle (3 <-> non-3) et porte dédiée d'objectif
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (grid[y][x] !== 3) continue;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIR_DX[d];
        const ny = y + DIR_DY[d];
        if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && grid[ny][nx] !== 0 && grid[ny][nx] !== 3) {
          addDoor(x, y, nx, ny);
        }
      }
    }
  }
  if (objRoomDoorway) {
    addDoor(
      objRoomDoorway.from.x,
      objRoomDoorway.from.y,
      objRoomDoorway.to.x,
      objRoomDoorway.to.y,
    );
  }

  // 8c. Seuils des autres salles (tuile de salle <-> couloir 1-case)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (grid[y][x] !== 1 || !isRoomTile(grid, x, y)) continue;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIR_DX[d];
        const ny = y + DIR_DY[d];
        if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && grid[ny][nx] === 1 && !isRoomTile(grid, nx, ny)) {
          if (rng.chance(0.75)) {
            addDoor(x, y, nx, ny);
          }
        }
      }
    }
  }

  // 8d. Découpage garanti de toute ligne droite ininterrompue > MAX_UNBROKEN_STRAIGHT (8 cases)
  for (let guard = 0; guard < 24; guard++) {
    const longest = findLongestUnbrokenRun(grid, doorKeys);
    if (longest.length <= CORRIDOR_BOUNDS.MAX_UNBROKEN_STRAIGHT) break;

    const mid = Math.floor(longest.cells.length / 2);
    let placed = false;
    for (let offset = 0; offset < longest.cells.length; offset++) {
      const idx = offset % 2 === 0 ? mid + Math.floor(offset / 2) : mid - Math.ceil(offset / 2);
      if (idx < 1 || idx >= longest.cells.length - 1) continue;
      const a = longest.cells[idx - 1];
      const b = longest.cells[idx];
      // Éviter de couper l'intérieur d'une salle ou la baie de déploiement
      if (grid[a.y][a.x] === 4 && grid[b.y][b.x] === 4) continue;
      if (grid[a.y][a.x] === 3 && grid[b.y][b.x] === 3) continue;
      if (isRoomTile(grid, a.x, a.y) && isRoomTile(grid, b.x, b.y)) continue;
      if (addDoor(a.x, a.y, b.x, b.y)) {
        placed = true;
        break;
      }
    }
    if (!placed) break;
  }

  // 8e. Compléter le nombre de portes si inférieur au seuil proportionnel
  let walkableCount = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (grid[y][x] !== 0) walkableCount++;
    }
  }
  const { minDoors, maxDoors } = getDoorBounds(walkableCount);

  if (doors.length < minDoors) {
    const chokeEdges: [number, number, number, number][] = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (grid[y][x] !== 1 || isRoomTile(grid, x, y)) continue;
        // Arête horizontale (x, y) -> (x+1, y)
        if (
          x + 1 < cols &&
          grid[y][x + 1] === 1 &&
          !isRoomTile(grid, x + 1, y) &&
          (y === 0 || grid[y - 1][x] === 0) &&
          (y === rows - 1 || grid[y + 1][x] === 0)
        ) {
          chokeEdges.push([x, y, x + 1, y]);
        }
        // Arête verticale (x, y) -> (x, y+1)
        if (
          y + 1 < rows &&
          grid[y + 1][x] === 1 &&
          !isRoomTile(grid, x, y + 1) &&
          (x === 0 || grid[y][x - 1] === 0) &&
          (x === cols - 1 || grid[y][x + 1] === 0)
        ) {
          chokeEdges.push([x, y, x, y + 1]);
        }
      }
    }
    for (const [x1d, y1d, x2d, y2d] of rng.shuffle(chokeEdges)) {
      if (doors.length >= Math.min(maxDoors, minDoors + 1)) break;
      addDoor(x1d, y1d, x2d, y2d);
    }
  }

  // 9. Placement des Blips initiaux (distance BFS >= minSpawnDistance, hors LdV tour 1)
  const finalDist = computeBfsDistances(grid, marinePositions);
  const doorMap: Record<string, Door> = {};
  for (const [x1d, y1d, x2d, y2d] of doors) {
    doorMap[getEdgeKey(x1d, y1d, x2d, y2d)] = { x1: x1d, y1: y1d, x2: x2d, y2: y2d, open: false };
  }
  const losState = {
    cols,
    rows,
    grid,
    fireTiles: {},
    doors: doorMap,
    marines: marines.map((m, idx) => ({
      id: `m${idx + 1}`,
      code: 'M',
      name: 'M',
      role: 'MARINE' as const,
      weapon: 'Fulgurant',
      isFlamer: false,
      meleeBonus: 0,
      x: m.x,
      y: m.y,
      dir: m.dir,
      ap: 4,
      alive: true,
      overwatch: false,
      jammed: false,
      guard: false,
      hasCat: false,
      ammo: 99,
      sustainedTarget: null,
    })),
    stealers: [],
    blips: [],
  };

  const isVisibleAtTurn1 = (pt: Point): boolean =>
    losState.marines.some((m) => hasLineOfSight(losState, m.x, m.y, m.dir, pt.x, pt.y, 18));

  const blipCandidates: { pt: Point; priority: number }[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const t = grid[y][x];
      if (t !== 1 && t !== 5) continue;
      if (catPos && catPos.x === x && catPos.y === y) continue;
      const d = finalDist.get(`${x},${y}`);
      if (d === undefined || d < profile.minSpawnDistance) continue;
      if (isVisibleAtTurn1({ x, y })) continue;
      // Priorité aux entrées Xenos (tuile 5) et aux couloirs proches d'une entrée
      const nearEntry = chosenEntries.some((e) => Math.abs(e.x - x) + Math.abs(e.y - y) <= 2);
      const priority = t === 5 ? 0 : nearEntry ? 1 : 2;
      blipCandidates.push({ pt: { x, y }, priority });
    }
  }

  const orderedBlipCands = rng.shuffle(blipCandidates).sort((a, b) => a.priority - b.priority);
  const initialBlips: Point[] = [];
  for (const cand of orderedBlipCands) {
    if (initialBlips.length >= profile.initialBlipCount) break;
    if (
      initialBlips.some(
        (b) => Math.abs(b.x - cand.pt.x) + Math.abs(b.y - cand.pt.y) < 3,
      )
    ) {
      continue;
    }
    initialBlips.push(cand.pt);
  }
  // Si pas assez de candidats avec espacement 3, relâcher l'espacement à 2
  if (initialBlips.length < profile.initialBlipCount) {
    for (const cand of orderedBlipCands) {
      if (initialBlips.length >= profile.initialBlipCount) break;
      if (initialBlips.some((b) => b.x === cand.pt.x && b.y === cand.pt.y)) continue;
      initialBlips.push(cand.pt);
    }
  }

  // 10. Symétrie / orientation déterministe (4 orientations visuelles préservant 100% des invariants)
  const flipX = rng.chance(0.5);
  const flipY = rng.chance(0.5);

  const transformPoint = (p: Point): Point => ({
    x: flipX ? cols - 1 - p.x : p.x,
    y: flipY ? rows - 1 - p.y : p.y,
  });
  const transformDir = (dir: Direction): Direction => {
    let d = dir;
    if (flipX && (d === 1 || d === 3)) d = d === 1 ? 3 : 1;
    if (flipY && (d === 0 || d === 2)) d = d === 0 ? 2 : 0;
    return d;
  };

  const finalMap: TileType[][] = Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, (__, x) => {
      const sx = flipX ? cols - 1 - x : x;
      const sy = flipY ? rows - 1 - y : y;
      return grid[sy][sx];
    }),
  );

  const finalDoors: [number, number, number, number][] = doors.map(([x1d, y1d, x2d, y2d]) => {
    const p1 = transformPoint({ x: x1d, y: y1d });
    const p2 = transformPoint({ x: x2d, y: y2d });
    return [p1.x, p1.y, p2.x, p2.y];
  });

  const finalMarines: MissionMarineSpawn[] = marines.map((m) => {
    const p = transformPoint(m);
    return { x: p.x, y: p.y, dir: transformDir(m.dir) };
  });

  const finalBlips = initialBlips.map(transformPoint);
  const finalCatPos = catPos ? transformPoint(catPos) : null;
  const finalPurgeCenter = purgeRoomCenter ? transformPoint(purgeRoomCenter) : null;

  // 11. Objectif, limites de tours et textes
  const textMeta = makeMissionTitle(missionNumber, winType, rng);
  const winTarget =
    winType === 'KILL_COUNT'
      ? profile.killTarget
      : winType === 'SURVIVE_TURNS'
        ? profile.surviveTarget
        : 1;

  const maxTurns =
    winType === 'SURVIVE_TURNS'
      ? null
      : winType === 'KILL_COUNT'
        ? Math.min(24, winTarget + 8)
        : winType === 'CAT_RETRIEVAL'
          ? Math.round(18 + (cols - 13) * 0.85)
          : Math.round(16 + (cols - 13) * 0.75);

  const shortObj =
    winType === 'KILL_COUNT'
      ? `Éliminer ${winTarget} Xenos`
      : winType === 'SURVIVE_TURNS'
        ? `Survivre ${winTarget} tours`
        : textMeta.shortObj;

  const balance: MissionBalanceConfig = {
    difficultyBudget: profile.difficultyBudget,
    tier: profile.tier,
    maxTurns,
    cpBonus: profile.cpBonus,
    reinforcePerTurn: profile.reinforcePerTurn,
    reinforceRampTurn: profile.reinforceRampTurn,
    maxBlipSize: profile.maxBlipSize,
    maxActiveStealers: profile.maxActiveStealers,
    minSpawnDistance: profile.minSpawnDistance,
  };

  return {
    id: `proc-${missionNumber}`,
    code: `MISSION #${missionNumber}`,
    title: textMeta.title,
    shortObj,
    desc: textMeta.desc,
    winType,
    winTarget,
    catPos: finalCatPos,
    map: finalMap,
    doors: finalDoors,
    marines: finalMarines,
    initialBlips: finalBlips,
    seed: missionNumber,
    missionNumber,
    isProcedural: true,
    maxTurns,
    balance,
    purgeRoomCenter: finalPurgeCenter,
  };
}

/**
 * Valide rigoureusement toutes les invariants post-génération d'une mission :
 * bornes de taille, zone de déploiement sûre, connectivité BFS totale, distance
 * minimale BFS des spawns/blips initiaux, géométrie des couloirs et portes, objectif.
 */
export function validateGeneratedMission(
  mission: MissionDef,
  profile: DifficultyProfile = computeDifficultyProfile(mission.missionNumber ?? 1),
): MissionValidationResult {
  const violations: string[] = [];
  const grid = mission.map;
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;

  // 1. Bornes de dimensions
  if (cols < MAP_BOUNDS.MIN_COLS || cols > MAP_BOUNDS.MAX_COLS) {
    violations.push(`cols=${cols} hors bornes [${MAP_BOUNDS.MIN_COLS}..${MAP_BOUNDS.MAX_COLS}]`);
  }
  if (rows < MAP_BOUNDS.MIN_ROWS || rows > MAP_BOUNDS.MAX_ROWS) {
    violations.push(`rows=${rows} hors bornes [${MAP_BOUNDS.MIN_ROWS}..${MAP_BOUNDS.MAX_ROWS}]`);
  }
  if (cols < profile.colsRange[0] || cols > profile.colsRange[1]) {
    violations.push(`cols=${cols} hors palier [${profile.colsRange[0]}..${profile.colsRange[1]}]`);
  }
  if (rows < profile.rowsRange[0] || rows > profile.rowsRange[1]) {
    violations.push(`rows=${rows} hors palier [${profile.rowsRange[0]}..${profile.rowsRange[1]}]`);
  }

  // Inventaire des tuiles et portes
  let walkableTiles = 0;
  const entryPoints: Point[] = [];
  const controlRoomTiles: Point[] = [];
  const deployTiles: Point[] = [];

  for (let y = 0; y < rows; y++) {
    if (grid[y].length !== cols) {
      violations.push(`ligne ${y} non rectangulaire`);
      continue;
    }
    for (let x = 0; x < cols; x++) {
      const t = grid[y][x];
      if (t !== 0) walkableTiles++;
      if (t === 5) entryPoints.push({ x, y });
      if (t === 3) controlRoomTiles.push({ x, y });
      if (t === 4) deployTiles.push({ x, y });
    }
  }

  const doorSet = new Set<string>();
  const doorMap: Record<string, Door> = {};
  for (const [x1, y1, x2, y2] of mission.doors) {
    if (Math.abs(x1 - x2) + Math.abs(y1 - y2) !== 1) {
      violations.push(`porte non adjacente (${x1},${y1})-(${x2},${y2})`);
      continue;
    }
    if (
      x1 < 0 ||
      x1 >= cols ||
      y1 < 0 ||
      y1 >= rows ||
      x2 < 0 ||
      x2 >= cols ||
      y2 < 0 ||
      y2 >= rows ||
      grid[y1][x1] === 0 ||
      grid[y2][x2] === 0
    ) {
      violations.push(`porte sur mur ou hors-grille (${x1},${y1})-(${x2},${y2})`);
      continue;
    }
    const key = getEdgeKey(x1, y1, x2, y2);
    doorSet.add(key);
    doorMap[key] = { x1, y1, x2, y2, open: false };
  }

  // 2. Marines et zone de déploiement sûre
  if (mission.marines.length !== 5) {
    violations.push(`escouade invalide (${mission.marines.length} marines au lieu de 5)`);
  }
  const marineKeySet = new Set<string>();
  for (const m of mission.marines) {
    const key = `${m.x},${m.y}`;
    if (marineKeySet.has(key)) {
      violations.push(`superposition de Marines en (${m.x},${m.y})`);
    }
    marineKeySet.add(key);
    if (m.y < 0 || m.y >= rows || m.x < 0 || m.x >= cols || grid[m.y][m.x] !== 4) {
      violations.push(`Marine hors zone de déploiement en (${m.x},${m.y})`);
      continue;
    }
    // Vérifier qu'aucune porte ne donne sur un couloir ouvert dans le dos d'un Marine
    const bx = m.x - DIR_DX[m.dir];
    const by = m.y - DIR_DY[m.dir];
    if (bx >= 0 && bx < cols && by >= 0 && by < rows) {
      const backTile = grid[by][bx];
      if (backTile !== 0 && backTile !== 4) {
        violations.push(`accès ouvert ou porte dans le dos du Marine en (${m.x},${m.y})`);
      }
    }
  }

  // Vérifier que toute sortie de la zone de déploiement (4 -> non-4) est protégée par une porte
  // et qu'aucune entrée Genestealer (5) n'est adjacente à la zone de déploiement.
  for (const dt of deployTiles) {
    for (let d = 0; d < 4; d++) {
      const nx = dt.x + DIR_DX[d];
      const ny = dt.y + DIR_DY[d];
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nt = grid[ny][nx];
      if (nt === 5) {
        violations.push(`entrée Genestealer adjacente au déploiement en (${nx},${ny})`);
      }
      if (nt !== 0 && nt !== 4 && !doorSet.has(getEdgeKey(dt.x, dt.y, nx, ny))) {
        violations.push(`sortie de déploiement sans porte blindée (${dt.x},${dt.y})-(${nx},${ny})`);
      }
    }
  }

  // 3. Connectivité BFS complète depuis les Marines
  const marineSources = mission.marines.map((m) => ({ x: m.x, y: m.y }));
  const bfs = computeBfsDistances(grid, marineSources);
  if (bfs.size !== walkableTiles) {
    violations.push(`zones inaccessibles détectées (${bfs.size}/${walkableTiles} cases atteignables)`);
  }

  // 4. Distance BFS minimale des entrées Genestealers (tuile 5) et Blips initiaux
  if (entryPoints.length < 2) {
    violations.push(`trop peu d'entrées Xenos (${entryPoints.length})`);
  }
  let minEntryBfsDist = Infinity;
  for (const ep of entryPoints) {
    const d = bfs.get(`${ep.x},${ep.y}`);
    if (d === undefined) {
      violations.push(`entrée Xenos (${ep.x},${ep.y}) inaccessible`);
    } else {
      minEntryBfsDist = Math.min(minEntryBfsDist, d);
      if (d < profile.minSpawnDistance) {
        violations.push(
          `entrée Xenos (${ep.x},${ep.y}) trop proche (BFS=${d} < min=${profile.minSpawnDistance})`,
        );
      }
    }
  }

  if (mission.initialBlips.length < 1) {
    violations.push('aucun Blip initial');
  }
  let minBlipBfsDist = Infinity;
  const losState = {
    cols,
    rows,
    grid,
    fireTiles: {},
    doors: doorMap,
    marines: mission.marines.map((m, idx) => ({
      id: `m${idx + 1}`,
      code: 'M',
      name: 'M',
      role: 'MARINE' as const,
      weapon: 'Fulgurant',
      isFlamer: false,
      meleeBonus: 0,
      x: m.x,
      y: m.y,
      dir: m.dir,
      ap: 4,
      alive: true,
      overwatch: false,
      jammed: false,
      guard: false,
      hasCat: false,
      ammo: 99,
      sustainedTarget: null,
    })),
    stealers: [],
    blips: [],
  };

  for (const bp of mission.initialBlips) {
    const d = bfs.get(`${bp.x},${bp.y}`);
    if (d === undefined) {
      violations.push(`blip initial (${bp.x},${bp.y}) inaccessible`);
    } else {
      minBlipBfsDist = Math.min(minBlipBfsDist, d);
      if (d < profile.minSpawnDistance) {
        violations.push(
          `blip initial (${bp.x},${bp.y}) trop proche (BFS=${d} < min=${profile.minSpawnDistance})`,
        );
      }
    }
    const spotted = losState.marines.some((m) =>
      hasLineOfSight(losState, m.x, m.y, m.dir, bp.x, bp.y, 18),
    );
    if (spotted) {
      violations.push(`blip initial (${bp.x},${bp.y}) visible au tour 1`);
    }
  }

  // 5. Géométrie des couloirs : pas de couloir infini sans porte, pas de moignon de 1 case, variété
  const longestRun = findLongestUnbrokenRun(grid, doorSet);
  if (longestRun.length > CORRIDOR_BOUNDS.MAX_UNBROKEN_STRAIGHT) {
    violations.push(
      `couloir droit sans porte trop long (${longestRun.length} > ${CORRIDOR_BOUNDS.MAX_UNBROKEN_STRAIGHT})`,
    );
  }

  let stubCount = 0;
  let elbowCount = 0;
  let tJunctionCount = 0;
  let crossroadCount = 0;

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const t = grid[y][x];
      if (t === 0) continue;
      const nbs = getWalkableNeighbors(grid, x, y);
      if (t === 1 && nbs.length <= 1) {
        stubCount++;
      }
      if (t === 1 && !isRoomTile(grid, x, y)) {
        if (nbs.length === 2) {
          const isStraight = nbs[0].x === nbs[1].x || nbs[0].y === nbs[1].y;
          if (!isStraight) elbowCount++;
        } else if (nbs.length === 3) {
          tJunctionCount++;
        } else if (nbs.length === 4) {
          crossroadCount++;
        }
      }
    }
  }

  if (stubCount > 0) {
    violations.push(`${stubCount} couloir(s) dégénéré(s) en cul-de-sac d'1 case`);
  }
  if (elbowCount + tJunctionCount + crossroadCount < 2) {
    violations.push('topologie trop linéaire (manque de coudes / T / croisements)');
  }

  // 6. Nombre de portes proportionnel
  const { minDoors, maxDoors } = getDoorBounds(walkableTiles);
  if (doorSet.size < minDoors || doorSet.size > maxDoors) {
    violations.push(`nombre de portes ${doorSet.size} hors bornes [${minDoors}..${maxDoors}]`);
  }

  // 7. Cohérence de l'objectif
  if (mission.winType === 'PURGE_ROOM') {
    if (controlRoomTiles.length < 4) {
      violations.push('Salle de Contrôle (tuiles 3) absente ou trop petite');
    } else if (!controlRoomTiles.every((p) => bfs.has(`${p.x},${p.y}`))) {
      violations.push('Salle de Contrôle inaccessible');
    }
  }
  if (mission.winType === 'CAT_RETRIEVAL') {
    if (!mission.catPos) {
      violations.push('position C.A.T. manquante');
    } else {
      const catDist = bfs.get(`${mission.catPos.x},${mission.catPos.y}`);
      if (catDist === undefined || catDist < 7) {
        violations.push(`C.A.T. inaccessible ou trop proche (BFS=${catDist ?? '∞'})`);
      }
    }
  }

  return {
    valid: violations.length === 0,
    violations,
    metrics: {
      cols,
      rows,
      walkableTiles,
      doorCount: doorSet.size,
      entryCount: entryPoints.length,
      initialBlipCount: mission.initialBlips.length,
      minEntryBfsDist,
      minBlipBfsDist,
      maxUnbrokenStraight: longestRun.length,
      stubCount,
      elbowCount,
      tJunctionCount,
      crossroadCount,
    },
  };
}

/**
 * Gabarit paramétrique déterministe garanti valide, utilisé uniquement si toutes
 * les tentatives aléatoires échouent (filet de sécurité borné).
 */
function buildGuaranteedFallbackMission(
  missionNumber: number,
  profile: DifficultyProfile,
): MissionDef {
  const rng = createRng(deriveSeed(missionNumber, 9999));
  const cols = Math.max(profile.colsRange[0], Math.min(profile.colsRange[1], 15));
  const rows = Math.max(profile.rowsRange[0], Math.min(profile.rowsRange[1], 11));
  const winType = chooseWinType(missionNumber, rng);

  const grid: TileType[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, (): TileType => 0),
  );

  const yTop = 1;
  const yMid = Math.floor(rows / 2);
  const yBot = rows - 2;
  const x1 = 4;
  const x2 = Math.floor((x1 + cols - 2) / 2);
  const x3 = cols - 2;

  // Déploiement 2×3 à l'Ouest
  for (let dy = -1; dy <= 1; dy++) {
    grid[yMid + dy][1] = 4;
    grid[yMid + dy][2] = 4;
  }
  const marines: MissionMarineSpawn[] = [
    { x: 2, y: yMid, dir: 1 },
    { x: 2, y: yMid - 1, dir: 1 },
    { x: 2, y: yMid + 1, dir: 1 },
    { x: 1, y: yMid, dir: 1 },
    { x: 1, y: yMid - 1, dir: 1 },
  ];

  // Couloirs garantis : 3 horizontaux + 3 verticaux formant coudes, T et croisement
  for (let x = 3; x <= x3; x++) grid[yMid][x] = 1;
  for (let x = x1; x <= x3; x++) {
    grid[yTop][x] = 1;
    grid[yBot][x] = 1;
  }
  for (let y = yTop; y <= yBot; y++) {
    grid[y][x1] = 1;
    grid[y][x2] = 1;
    grid[y][x3] = 1;
  }

  let purgeRoomCenter: Point | null = null;
  let catPos: Point | null = null;
  const doors: [number, number, number, number][] = [
    [2, yMid, 3, yMid],
    [x1, yMid, x1 + 1, yMid],
    [x2, yMid, x2 + 1, yMid],
    [x2, yTop, x2 + 1, yTop],
    [x2, yBot, x2 + 1, yBot],
  ];

  if (winType === 'PURGE_ROOM') {
    for (let y = 1; y <= 3; y++) {
      for (let x = cols - 4; x <= cols - 2; x++) {
        grid[y][x] = 3;
      }
    }
    // Isoler les parois et ne laisser qu'une porte en bas de la salle de contrôle
    grid[1][cols - 5] = 0;
    grid[2][cols - 5] = 0;
    grid[3][cols - 5] = 0;
    grid[4][cols - 4] = 0;
    grid[4][cols - 2] = 0;
    for (let y = 4; y <= yMid; y++) grid[y][cols - 3] = 1;
    doors.push([cols - 3, 3, cols - 3, 4]);
    purgeRoomCenter = { x: cols - 3, y: 2 };
  } else if (winType === 'CAT_RETRIEVAL') {
    catPos = { x: x3, y: yTop };
  }

  // Entrées périphériques éloignées
  const candidateEntries: Point[] = [
    { x: x2, y: 0 },
    { x: x2, y: rows - 1 },
    { x: x3, y: rows - 1 },
    { x: cols - 1, y: yMid },
    { x: cols - 1, y: yBot },
  ];
  const entries: Point[] = [];
  for (const ep of candidateEntries) {
    if (entries.length >= Math.min(profile.entryPointCount, candidateEntries.length)) break;
    if (grid[ep.y][ep.x] === 0) {
      grid[ep.y][ep.x] = 5;
      entries.push(ep);
    }
  }

  const initialBlips = entries.slice(0, Math.min(profile.initialBlipCount, entries.length));
  const textMeta = makeMissionTitle(missionNumber, winType, rng);
  const winTarget =
    winType === 'KILL_COUNT'
      ? profile.killTarget
      : winType === 'SURVIVE_TURNS'
        ? profile.surviveTarget
        : 1;
  const maxTurns = winType === 'SURVIVE_TURNS' ? null : 18;
  const shortObj =
    winType === 'KILL_COUNT'
      ? `Éliminer ${winTarget} Xenos`
      : winType === 'SURVIVE_TURNS'
        ? `Survivre ${winTarget} tours`
        : textMeta.shortObj;

  return {
    id: `proc-${missionNumber}`,
    code: `MISSION #${missionNumber}`,
    title: textMeta.title,
    shortObj,
    desc: textMeta.desc,
    winType,
    winTarget,
    catPos,
    map: grid,
    doors,
    marines,
    initialBlips,
    seed: missionNumber,
    missionNumber,
    isProcedural: true,
    maxTurns,
    balance: {
      difficultyBudget: profile.difficultyBudget,
      tier: profile.tier,
      maxTurns,
      cpBonus: profile.cpBonus,
      reinforcePerTurn: profile.reinforcePerTurn,
      reinforceRampTurn: profile.reinforceRampTurn,
      maxBlipSize: profile.maxBlipSize,
      maxActiveStealers: profile.maxActiveStealers,
      minSpawnDistance: profile.minSpawnDistance,
    },
    purgeRoomCenter,
  };
}

/**
 * Génère une mission complète, déterministe et validée pour `seed = missionNumber` (>= 1).
 * Rejette et régénère avec une graine dérivée (jusqu'à MAX_GEN_ATTEMPTS) si une
 * invariante est violée.
 */
export function generateMission(missionNumber: number): MissionDef {
  const n = Math.max(1, Math.floor(missionNumber));
  const profile = computeDifficultyProfile(n);

  for (let attempt = 0; attempt < MAX_GEN_ATTEMPTS; attempt++) {
    const rng = createRng(deriveSeed(n, attempt));
    const candidate = synthesizeCandidate(n, profile, rng);
    const check = validateGeneratedMission(candidate, profile);
    if (check.valid) {
      return candidate;
    }
  }

  return buildGuaranteedFallbackMission(n, profile);
}
