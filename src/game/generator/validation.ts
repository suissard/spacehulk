import { DIR_DX, DIR_DY, getEdgeKey, getWideDoorTwinEdge } from '../board';
import { hasLineOfSight } from '../pathfinding';
import { RULES } from '../rules';
import type { Door, MissionDef, Point } from '../types';
import {
  computeDifficultyProfile,
  CORRIDOR_BOUNDS,
  MAP_BOUNDS,
  type DifficultyProfile,
  type MissionValidationResult,
} from './difficulty';
import {
  computeBfsDistances,
  findLongestUnbrokenRun,
  getDoorBounds,
  getWalkableNeighbors,
  isRoomTile,
} from './gridAnalysis';

/**
 * Valide rigoureusement toutes les invariants post-génération d'une mission :
 * bornes de taille, zone de déploiement sûre, connectivité BFS totale, distance
 * minimale BFS des spawns/blips initiaux, géométrie des couloirs et portes, objectif.
 */
export interface MissionValidationOptions {
  /** Bornes de taille (défaut `MAP_BOUNDS`, plafond des contrats de campagne). */
  mapBounds?: { MIN_COLS: number; MAX_COLS: number; MIN_ROWS: number; MAX_ROWS: number };
}

export function validateGeneratedMission(
  mission: MissionDef,
  profile: DifficultyProfile = computeDifficultyProfile(mission.missionNumber ?? 1),
  options: MissionValidationOptions = {},
): MissionValidationResult {
  const violations: string[] = [];
  const grid = mission.map;
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const bounds = options.mapBounds ?? MAP_BOUNDS;

  // 1. Bornes de dimensions
  if (cols < bounds.MIN_COLS || cols > bounds.MAX_COLS) {
    violations.push(`cols=${cols} hors bornes [${bounds.MIN_COLS}..${bounds.MAX_COLS}]`);
  }
  if (rows < bounds.MIN_ROWS || rows > bounds.MAX_ROWS) {
    violations.push(`rows=${rows} hors bornes [${bounds.MIN_ROWS}..${bounds.MAX_ROWS}]`);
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
  /** Nombre de portes au sens du joueur : un sas de 2 cases compte pour une. */
  let doorGroupCount = 0;
  const checkDoorEdge = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    label: string,
    rejectDuplicate = true,
  ): boolean => {
    if (Math.abs(x1 - x2) + Math.abs(y1 - y2) !== 1) {
      violations.push(`${label} non adjacente (${x1},${y1})-(${x2},${y2})`);
      return false;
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
      violations.push(`${label} sur mur ou hors-grille (${x1},${y1})-(${x2},${y2})`);
      return false;
    }
    const key = getEdgeKey(x1, y1, x2, y2);
    if (rejectDuplicate && doorSet.has(key)) {
      violations.push(`${label} en double (${x1},${y1})-(${x2},${y2})`);
      return false;
    }
    return true;
  };
  for (const [x1, y1, x2, y2] of mission.doors) {
    // Doublons tolérés dans `doors` (fusionnés, comme dans `buildBoardFromMission`).
    if (!checkDoorEdge(x1, y1, x2, y2, 'porte', false)) continue;
    const key = getEdgeKey(x1, y1, x2, y2);
    if (doorSet.has(key)) continue;
    doorSet.add(key);
    doorMap[key] = { x1, y1, x2, y2, open: false };
    doorGroupCount++;
  }
  // Sas de 2 cases : les deux battants doivent être des arêtes valides, sur cases praticables.
  for (const [x1, y1, x2, y2] of mission.wideDoors ?? []) {
    if (!checkDoorEdge(x1, y1, x2, y2, 'sas large')) continue;
    const [tx1, ty1, tx2, ty2] = getWideDoorTwinEdge(x1, y1, x2, y2);
    if (!checkDoorEdge(tx1, ty1, tx2, ty2, 'second battant de sas large')) continue;
    const key = getEdgeKey(x1, y1, x2, y2);
    const twinKey = getEdgeKey(tx1, ty1, tx2, ty2);
    doorSet.add(key);
    doorSet.add(twinKey);
    doorMap[key] = { x1, y1, x2, y2, open: false, pair: twinKey };
    doorMap[twinKey] = { x1: tx1, y1: ty1, x2: tx2, y2: ty2, open: false, pair: key };
    doorGroupCount++;
  }

  // 2. Ferrailleurs et zone de déploiement sûre
  if (mission.salvagers.length !== 5) {
    violations.push(`équipe invalide (${mission.salvagers.length} ferrailleurs au lieu de 5)`);
  }
  const salvagerKeySet = new Set<string>();
  for (const m of mission.salvagers) {
    const key = `${m.x},${m.y}`;
    if (salvagerKeySet.has(key)) {
      violations.push(`superposition de Ferrailleurs en (${m.x},${m.y})`);
    }
    salvagerKeySet.add(key);
    if (m.y < 0 || m.y >= rows || m.x < 0 || m.x >= cols || grid[m.y][m.x] !== 4) {
      violations.push(`Ferrailleur hors zone de déploiement en (${m.x},${m.y})`);
      continue;
    }
    // Vérifier qu'aucun sas ne donne sur une coursive ouverte dans le dos d'un Ferrailleur
    const bx = m.x - DIR_DX[m.dir];
    const by = m.y - DIR_DY[m.dir];
    if (bx >= 0 && bx < cols && by >= 0 && by < rows) {
      const backTile = grid[by][bx];
      if (backTile !== 0 && backTile !== 4) {
        violations.push(`accès ouvert ou sas dans le dos du Ferrailleur en (${m.x},${m.y})`);
      }
    }
  }

  // Vérifier que toute sortie de la zone de déploiement (4 -> non-4) est protégée par un sas
  // et qu'aucune brèche Sporulée (5) n'est adjacente à la zone de déploiement.
  for (const dt of deployTiles) {
    for (let d = 0; d < 4; d++) {
      const nx = dt.x + DIR_DX[d];
      const ny = dt.y + DIR_DY[d];
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nt = grid[ny][nx];
      if (nt === 5) {
        violations.push(`brèche Sporulée adjacente au déploiement en (${nx},${ny})`);
      }
      if (nt !== 0 && nt !== 4 && !doorSet.has(getEdgeKey(dt.x, dt.y, nx, ny))) {
        violations.push(`sortie de déploiement sans sas blindé (${dt.x},${dt.y})-(${nx},${ny})`);
      }
    }
  }

  // 3. Connectivité BFS complète depuis les Ferrailleurs
  const salvagerSources = mission.salvagers.map((m) => ({ x: m.x, y: m.y }));
  const bfs = computeBfsDistances(grid, salvagerSources);
  if (bfs.size !== walkableTiles) {
    violations.push(
      `zones inaccessibles détectées (${bfs.size}/${walkableTiles} cases atteignables)`,
    );
  }

  // 4. Distance BFS minimale des brèches Sporulées (tuile 5) et Échos initiaux
  if (entryPoints.length < 2) {
    violations.push(`trop peu de brèches Sporulées (${entryPoints.length})`);
  }
  let minEntryBfsDist = Infinity;
  for (const ep of entryPoints) {
    const d = bfs.get(`${ep.x},${ep.y}`);
    if (d === undefined) {
      violations.push(`brèche Sporulée (${ep.x},${ep.y}) inaccessible`);
    } else {
      minEntryBfsDist = Math.min(minEntryBfsDist, d);
      if (d < profile.minSpawnDistance) {
        violations.push(
          `brèche Sporulée (${ep.x},${ep.y}) trop proche (BFS=${d} < min=${profile.minSpawnDistance})`,
        );
      }
    }
  }

  if (mission.initialBlips.length < 1) {
    violations.push('aucun Écho initial');
  }
  let minBlipBfsDist = Infinity;
  const losState = {
    cols,
    rows,
    grid,
    fireTiles: {},
    doors: doorMap,
    salvagers: mission.salvagers.map((m, idx) => ({
      id: `m${idx + 1}`,
      code: 'M',
      name: 'M',
      role: 'SALVAGER' as const,
      weapon: 'Rivetier Lourd',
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

  for (const bp of mission.initialBlips) {
    const d = bfs.get(`${bp.x},${bp.y}`);
    if (d === undefined) {
      violations.push(`écho initial (${bp.x},${bp.y}) inaccessible`);
    } else {
      minBlipBfsDist = Math.min(minBlipBfsDist, d);
      if (d < profile.minSpawnDistance) {
        violations.push(
          `écho initial (${bp.x},${bp.y}) trop proche (BFS=${d} < min=${profile.minSpawnDistance})`,
        );
      }
    }
    const spotted = losState.salvagers.some((m) =>
      hasLineOfSight(losState, m.x, m.y, m.dir, bp.x, bp.y, RULES.riveterRange),
    );
    if (spotted) {
      violations.push(`écho initial (${bp.x},${bp.y}) visible au tour 1`);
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
  if (doorGroupCount < minDoors || doorGroupCount > maxDoors) {
    violations.push(`nombre de portes ${doorGroupCount} hors bornes [${minDoors}..${maxDoors}]`);
  }

  // 7. Cohérence de l'objectif
  if (mission.winType === 'PURGE_ROOM') {
    if (controlRoomTiles.length < 4) {
      violations.push('Baie des Réacteurs (tuiles 3) absente ou trop petite');
    } else if (!controlRoomTiles.every((p) => bfs.has(`${p.x},${p.y}`))) {
      violations.push('Baie des Réacteurs inaccessible');
    }
  }
  if (mission.winType === 'BOX_RETRIEVAL') {
    if (!mission.blackBoxPos) {
      violations.push('position Boîte Noire manquante');
    } else {
      const boxDist = bfs.get(`${mission.blackBoxPos.x},${mission.blackBoxPos.y}`);
      if (boxDist === undefined || boxDist < 7) {
        violations.push(`Boîte Noire inaccessible ou trop proche (BFS=${boxDist ?? '∞'})`);
      }
    }
    if (!mission.extractionZone || mission.extractionZone.length === 0) {
      violations.push("zone d'extraction Boîte Noire manquante");
    }
  }

  return {
    valid: violations.length === 0,
    violations,
    metrics: {
      cols,
      rows,
      walkableTiles,
      doorCount: doorGroupCount,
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
