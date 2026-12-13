import { getActionCost } from '../actions';
import {
  buildBoardFromMission,
  DIR_DX,
  DIR_DY,
  getDoorGroupPrimaryKey,
  getEdgeKey,
  getWideDoorTwinEdge,
  setDoorState,
} from '../board';
import { computeOptimalApToTargets, type OptimalApPathResult } from '../movePreview';
import { hasLineOfSight } from '../pathfinding';
import { RULES } from '../rules';
import { getEffectiveInfestedSectors } from '../victory/purgeRoom';
import type { Door, GameState, MissionDef, Point } from '../types';
import { GameLevelAdapter } from './adapter';
import {
  computeCriticalPathDetours,
  makeBlueprintDoorEdge,
  REWARD_DETOUR_BOUNDS,
  type BlueprintReward,
  type LevelBlueprint,
} from './blueprint';
import {
  computeDifficultyProfile,
  CORRIDOR_BOUNDS,
  MAP_BOUNDS,
  SEGMENT_MAP_BOUNDS,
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

/** Part maximale du budget de PA d'un coureur consommée par le trajet optimal (`<= 65 %`). */
export const PA_OPT_MAX_RATIO = 0.65;

/** Nombre maximal de réparations locales déterministes avant rejet d'un blueprint. */
export const MAX_LOCAL_REPAIRS = 3;

export interface MissionValidationOptions {
  /** Bornes de taille (défaut `MAP_BOUNDS`, plafond des contrats de campagne). */
  mapBounds?: { MIN_COLS: number; MAX_COLS: number; MIN_ROWS: number; MAX_ROWS: number };
  /** Récompenses du blueprint à contrôler contre le détour `[4..12]` cases. */
  rewards?: readonly BlueprintReward[];
  /** Exige au moins une récompense en détour valide (activé sur la validation de blueprint). */
  requireRewards?: boolean;
}

function makeProbeGameState(mission: MissionDef): GameState {
  const board = buildBoardFromMission(mission);
  return {
    started: true,
    missionIndex: 0,
    mission,
    phase: 'SALVAGERS',
    turn: 1,
    cp: 0,
    timerEnabled: false,
    turnTimeLimit: 90,
    timeLeft: 90,
    kills: 0,
    isAnimating: false,
    targetMode: null,
    selectedSalvagerId: 'probe',
    cols: board.cols,
    rows: board.rows,
    grid: board.grid,
    doors: board.doors,
    entryPoints: board.entryPoints,
    sections: board.sections,
    ladders: board.ladders,
    fireTiles: {},
    barrierTiles: {},
    blackBoxPos: board.blackBoxPos,
    salvagers: [],
    spored: [],
    blips: [],
    blipDeck: [],
    blipReserve: [],
    noise: 0,
    creaturePool: { total: 0, remaining: 0, counts: {} },
    commandPhase: false,
    cpRerollAvailable: false,
    cpDrawn: 0,
    cpSpent: 0,
    cemUsed: false,
    motherDeployed: false,
    reactionsEnabled: false,
    reaction: null,
    placement: null,
    showEnemyRange: false,
    fx: [],
    logs: [],
    nextEntityId: 1,
    nextLogId: 1,
    rngState: 1,
    gameOver: null,
    ai: null,
  };
}

/**
 * Calcule `PA_opt` avec les coûts réels du moteur (`movePreview.ts` / `actions.ts` :
 * déplacements, rotations, ouvertures de sas et action d'objectif) et le compare à
 * `PA_max_mission` (budget d'un coureur standard sur la durée du contrat).
 */
export function computeMissionOptimalAp(mission: MissionDef): {
  paOpt: number;
  paMaxMission: number;
  ratio: number;
  reachable: boolean;
} {
  const effectiveMaxTurns =
    mission.maxTurns ??
    (mission.winType === 'SURVIVE_TURNS'
      ? mission.isExtractionAtEntry === false
        ? Math.max(20, mission.winTarget + 14)
        : Math.max(1, mission.winTarget)
      : mission.winType === 'DEFEND'
        ? Math.max(20, mission.winTarget + 12)
        : 20);
  const paMaxMission = RULES.salvagerAp * effectiveMaxTurns;

  if (mission.salvagers.length === 0) {
    return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
  }

  const probeState = makeProbeGameState(mission);
  const isDistantExt = mission.isExtractionAtEntry === false;
  const requiresReturnExtraction = !mission.isTutorial && mission.winType !== 'REACH_EXIT';
  const extTargets: Point[] =
    mission.extractionZone && mission.extractionZone.length > 0
      ? mission.extractionZone
      : (() => {
          const pts: Point[] = [];
          for (let y = 0; y < probeState.rows; y++) {
            for (let x = 0; x < probeState.cols; x++) {
              if (probeState.grid[y][x] === 4) pts.push({ x, y });
            }
          }
          return pts;
        })();

  const bestFromSquad = (targets: readonly Point[]) => {
    let best = computeOptimalApToTargets(probeState, mission.salvagers[0], targets);
    for (let i = 1; i < mission.salvagers.length; i++) {
      const r = computeOptimalApToTargets(probeState, mission.salvagers[i], targets);
      if (r && (!best || r.ap < best.ap)) best = r;
    }
    return best;
  };

  if (mission.winType === 'BOX_RETRIEVAL') {
    if (!mission.blackBoxPos || extTargets.length === 0) {
      return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
    }
    const leg1 = bestFromSquad([mission.blackBoxPos]);
    if (!leg1) return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
    let nextDoors = probeState.doors;
    for (const dk of leg1.openedDoorKeys) nextDoors = setDoorState(nextDoors, dk, { open: true });
    const leg2 = computeOptimalApToTargets(
      { ...probeState, doors: nextDoors },
      { ...leg1.endPos, dir: leg1.endDir },
      extTargets,
    );
    if (!leg2) return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
    const paOpt = leg1.ap + leg2.ap;
    return { paOpt, paMaxMission, ratio: paOpt / paMaxMission, reachable: true };
  }

  if (mission.winType === 'PURGE_ROOM') {
    const sectors = getEffectiveInfestedSectors(probeState);
    if (sectors.length === 0) {
      return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
    }
    // Emplacement Zora (index 1 si présent) ou meilleur coureur, visite gloutonne des 1..3 secteurs.
    const torchSpawn = mission.salvagers[1] ?? mission.salvagers[0];
    const remaining = [...sectors];
    let curDoors = probeState.doors;
    let curPos: { x: number; y: number; dir: 0 | 1 | 2 | 3 } = {
      x: torchSpawn.x,
      y: torchSpawn.y,
      dir: torchSpawn.dir,
    };
    let paOpt = 0;

    while (remaining.length > 0) {
      let bestLeg: OptimalApPathResult | null = null;
      let bestIdx = -1;
      const stateSnap = { ...probeState, doors: curDoors };
      for (let i = 0; i < remaining.length; i++) {
        const leg = computeOptimalApToTargets(stateSnap, curPos, remaining[i].tiles);
        if (leg && (!bestLeg || leg.ap < bestLeg.ap)) {
          bestLeg = leg;
          bestIdx = i;
        }
      }
      if (!bestLeg || bestIdx < 0) {
        return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
      }
      paOpt += bestLeg.ap + getActionCost('TORCH');
      for (const dk of bestLeg.openedDoorKeys) curDoors = setDoorState(curDoors, dk, { open: true });
      curPos = { ...bestLeg.endPos, dir: bestLeg.endDir };
      remaining.splice(bestIdx, 1);
    }

    if (requiresReturnExtraction) {
      if (extTargets.length === 0) {
        return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
      }
      const leg2 = computeOptimalApToTargets({ ...probeState, doors: curDoors }, curPos, extTargets);
      if (!leg2) return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
      paOpt += leg2.ap;
    }
    return { paOpt, paMaxMission, ratio: paOpt / paMaxMission, reachable: true };
  }

  if (mission.winType === 'DEFEND') {
    const holdTiles = mission.holdZoneTiles ?? [];
    if (holdTiles.length === 0 || extTargets.length === 0) {
      return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
    }
    const leg1 = bestFromSquad(holdTiles);
    if (!leg1) return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
    let nextDoors = probeState.doors;
    for (const dk of leg1.openedDoorKeys) nextDoors = setDoorState(nextDoors, dk, { open: true });
    const leg2 = computeOptimalApToTargets(
      { ...probeState, doors: nextDoors },
      { ...leg1.endPos, dir: leg1.endDir },
      extTargets,
    );
    if (!leg2) return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
    const paOpt = leg1.ap + leg2.ap;
    return { paOpt, paMaxMission, ratio: paOpt / paMaxMission, reachable: true };
  }

  if (mission.winType === 'ASSASSINATION') {
    const bossTargets = mission.boss
      ? [{ x: mission.boss.x, y: mission.boss.y }]
      : (mission.bossRoomTiles ?? []);
    if (bossTargets.length === 0) {
      return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
    }
    const leg1 = bestFromSquad(bossTargets);
    if (!leg1) return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
    let paOpt = leg1.ap;
    if (requiresReturnExtraction) {
      if (extTargets.length === 0) {
        return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
      }
      let nextDoors = probeState.doors;
      for (const dk of leg1.openedDoorKeys) nextDoors = setDoorState(nextDoors, dk, { open: true });
      const leg2 = computeOptimalApToTargets(
        { ...probeState, doors: nextDoors },
        { ...leg1.endPos, dir: leg1.endDir },
        extTargets,
      );
      if (!leg2) return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
      paOpt += leg2.ap;
    }
    return { paOpt, paMaxMission, ratio: paOpt / paMaxMission, reachable: true };
  }

  if (mission.winType === 'SECURE') {
    const breaches = probeState.entryPoints;
    const needed = Math.max(1, Math.min(breaches.length, mission.winTarget));
    if (breaches.length === 0) {
      return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
    }
    const remaining = [...breaches];
    let curDoors = probeState.doors;
    let curPos: { x: number; y: number; dir: 0 | 1 | 2 | 3 } | null = null;
    let totalAp = 0;

    for (let step = 0; step < needed; step++) {
      let bestLeg: ReturnType<typeof computeOptimalApToTargets> = null;
      let bestIdx = -1;
      for (let i = 0; i < remaining.length; i++) {
        const ep = remaining[i];
        const stateSnap = { ...probeState, doors: curDoors };
        const leg: OptimalApPathResult | null = curPos
          ? computeOptimalApToTargets(stateSnap, curPos, [ep])
          : bestFromSquad([ep]);
        if (leg && (!bestLeg || leg.ap < bestLeg.ap)) {
          bestLeg = leg;
          bestIdx = i;
        }
      }
      if (!bestLeg || bestIdx < 0) {
        return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
      }
      totalAp += bestLeg.ap + getActionCost('SEAL_SPAWN');
      for (const dk of bestLeg.openedDoorKeys) curDoors = setDoorState(curDoors, dk, { open: true });
      curPos = { ...bestLeg.endPos, dir: bestLeg.endDir };
      remaining.splice(bestIdx, 1);
    }

    if (requiresReturnExtraction) {
      if (extTargets.length === 0 || !curPos) {
        return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
      }
      const legExt = computeOptimalApToTargets(
        { ...probeState, doors: curDoors },
        curPos,
        extTargets,
      );
      if (!legExt) return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
      totalAp += legExt.ap;
    }
    return { paOpt: totalAp, paMaxMission, ratio: totalAp / paMaxMission, reachable: true };
  }

  if (isDistantExt) {
    if (extTargets.length === 0) {
      return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
    }
    const leg1 = bestFromSquad(extTargets);
    if (!leg1) return { paOpt: Infinity, paMaxMission, ratio: Infinity, reachable: false };
    return { paOpt: leg1.ap, paMaxMission, ratio: leg1.ap / paMaxMission, reachable: true };
  }

  return { paOpt: 0, paMaxMission, ratio: 0, reachable: true };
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
  if (mission.salvagers.length !== RULES.maxSquad) {
    violations.push(
      `équipe invalide (${mission.salvagers.length} ferrailleurs au lieu de ${RULES.maxSquad})`,
    );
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
    const isProceduralOrSegment =
      mission.isProcedural === true || mission.generator === 'segments';
    const minSectors = profile.tier >= 2 && isProceduralOrSegment ? 2 : 1;
    if (mission.infestedSectors && mission.infestedSectors.length > 0) {
      const sectors = mission.infestedSectors;
      if (sectors.length < minSectors || sectors.length > 3) {
        violations.push(
          `nombre de secteurs infestés hors bornes [${minSectors}..3] (${sectors.length})`,
        );
      }
      if (mission.winTarget !== sectors.length) {
        violations.push(`winTarget=${mission.winTarget} incohérent avec ${sectors.length} secteurs`);
      }
      const seenSectorTiles = new Set<string>();
      for (const sec of sectors) {
        if (sec.tiles.length < 4) {
          violations.push(`secteur ${sec.id} trop petit (${sec.tiles.length} < 4 cases)`);
        }
        for (const p of sec.tiles) {
          const k = `${p.x},${p.y}`;
          if (seenSectorTiles.has(k)) {
            violations.push(`case de secteur en double (${p.x},${p.y})`);
          }
          seenSectorTiles.add(k);
          if (p.y < 0 || p.y >= rows || p.x < 0 || p.x >= cols || grid[p.y][p.x] !== 3) {
            violations.push(`secteur ${sec.id} hors tuile 3 en (${p.x},${p.y})`);
          } else if (!bfs.has(k)) {
            violations.push(`secteur ${sec.id} inaccessible en (${p.x},${p.y})`);
          }
        }
      }
      if (sectors.length >= 2) {
        for (let i = 0; i < sectors.length; i++) {
          const secBfs = computeBfsDistances(grid, sectors[i].tiles);
          for (let j = i + 1; j < sectors.length; j++) {
            const minPairBfs = Math.min(
              ...sectors[j].tiles.map((p) => secBfs.get(`${p.x},${p.y}`) ?? Infinity),
            );
            if (!Number.isFinite(minPairBfs) || minPairBfs < 5) {
              violations.push(
                `secteurs ${sectors[i].id} et ${sectors[j].id} trop proches ou adjacents (BFS=${minPairBfs})`,
              );
            }
          }
        }
      }
    } else {
      if (minSectors > 1) {
        violations.push(
          `plancher PURGE_ROOM hors palier 1 non respecté (infestedSectors absent, min=${minSectors})`,
        );
      } else if (controlRoomTiles.length < 4) {
        violations.push('Baie des Réacteurs (tuiles 3) absente ou trop petite');
      } else if (!controlRoomTiles.every((p) => bfs.has(`${p.x},${p.y}`))) {
        violations.push('Baie des Réacteurs inaccessible');
      }
    }
  }
  if (mission.winType === 'DEFEND') {
    const holdTiles = mission.holdZoneTiles ?? [];
    if (holdTiles.length < 9 || holdTiles.length > 16) {
      violations.push(`HOLD_ZONE hors bornes [9..16] (${holdTiles.length} cases)`);
    } else {
      const xs = holdTiles.map((p) => p.x);
      const ys = holdTiles.map((p) => p.y);
      const w = Math.max(...xs) - Math.min(...xs) + 1;
      const h = Math.max(...ys) - Math.min(...ys) + 1;
      if (w < 3 || w > 4 || h < 3 || h > 4) {
        violations.push(`dimensions HOLD_ZONE hors bornes [3..4]×[3..4] (${w}×${h})`);
      }
      const holdSet = new Set<string>();
      for (const p of holdTiles) {
        const k = `${p.x},${p.y}`;
        holdSet.add(k);
        if (p.y < 0 || p.y >= rows || p.x < 0 || p.x >= cols || grid[p.y][p.x] === 0) {
          violations.push(`HOLD_ZONE sur mur en (${p.x},${p.y})`);
        } else if (grid[p.y][p.x] === 4 || grid[p.y][p.x] === 5) {
          violations.push(`HOLD_ZONE superposée à ENTRY/SPAWN en (${p.x},${p.y})`);
        } else if (!bfs.has(k)) {
          violations.push(`HOLD_ZONE inaccessible en (${p.x},${p.y})`);
        }
      }
      const boundaryGroups = new Set<string>();
      for (const p of holdTiles) {
        for (let d = 0; d < 4; d++) {
          const nx = p.x + DIR_DX[d];
          const ny = p.y + DIR_DY[d];
          if (nx < 0 || nx >= cols || ny < 0 || ny >= rows || grid[ny][nx] === 0) continue;
          if (holdSet.has(`${nx},${ny}`)) continue;
          const ek = getEdgeKey(p.x, p.y, nx, ny);
          if (!doorSet.has(ek)) {
            violations.push(`accès HOLD_ZONE sans porte (${p.x},${p.y})-(${nx},${ny})`);
          } else {
            boundaryGroups.add(getDoorGroupPrimaryKey(doorMap, ek));
          }
        }
      }
      if (boundaryGroups.size < 2 || boundaryGroups.size > 4) {
        violations.push(
          `nombre d'accès à porte de HOLD_ZONE hors bornes [2..4] (${boundaryGroups.size})`,
        );
      }
      const holdBfs = computeBfsDistances(grid, holdTiles);
      const minEntryHold = Math.min(
        ...entryPoints.map((ep) => holdBfs.get(`${ep.x},${ep.y}`) ?? Infinity),
      );
      if (!Number.isFinite(minEntryHold) || minEntryHold > 22) {
        violations.push(`brèches trop éloignées de HOLD_ZONE (BFS=${minEntryHold})`);
      }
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
  if (mission.winType === 'ASSASSINATION') {
    if (!mission.boss) {
      violations.push('spécification Boss manquante pour ASSASSINATION');
    } else {
      const b = mission.boss;
      if (b.presetId !== 'mycelium_mother' && b.presetId !== 'spored_brute') {
        violations.push(`archétype Boss invalide (${b.presetId})`);
      }
      if (b.y < 0 || b.y >= rows || b.x < 0 || b.x >= cols || grid[b.y][b.x] === 0) {
        violations.push(`Boss hors zone praticable en (${b.x},${b.y})`);
      } else {
        const bd = bfs.get(`${b.x},${b.y}`);
        if (bd === undefined || bd < profile.minSpawnDistance) {
          violations.push(
            `Boss inaccessible ou trop proche du déploiement (BFS=${bd ?? '∞'} < ${profile.minSpawnDistance})`,
          );
        }
        const spotted = losState.salvagers.some((m) =>
          hasLineOfSight(losState, m.x, m.y, m.dir, b.x, b.y, RULES.riveterRange),
        );
        if (spotted) {
          violations.push(`Boss visible dès le tour 1 en (${b.x},${b.y})`);
        }
      }
      const occupied = new Set<string>([`${b.x},${b.y}`]);
      for (const s of mission.salvagers) occupied.add(`${s.x},${s.y}`);
      for (const esc of b.escort ?? []) {
        const ek = `${esc.x},${esc.y}`;
        if (esc.y < 0 || esc.y >= rows || esc.x < 0 || esc.x >= cols || grid[esc.y][esc.x] === 0) {
          violations.push(`escorte Boss hors zone praticable en (${esc.x},${esc.y})`);
        } else if (!bfs.has(ek)) {
          violations.push(`escorte Boss inaccessible en (${esc.x},${esc.y})`);
        } else if (occupied.has(ek)) {
          violations.push(`superposition sur escorte Boss en (${esc.x},${esc.y})`);
        }
        occupied.add(ek);
      }
    }
    const bossTiles = mission.bossRoomTiles ?? [];
    if (bossTiles.length < 16) {
      violations.push(`salle BOSS_ROOM absente ou trop petite (${bossTiles.length} < 16 cases)`);
    } else if (!bossTiles.every((p) => p.y >= 0 && p.y < rows && p.x >= 0 && p.x < cols && grid[p.y][p.x] !== 0 && bfs.has(`${p.x},${p.y}`))) {
      violations.push('salle BOSS_ROOM partiellement inaccessible ou sur mur');
    }
  }
  if (mission.winType === 'SECURE') {
    if (entryPoints.length < 3) {
      violations.push(`trop peu de brèches pour SECURE (${entryPoints.length} < 3)`);
    }
    if (mission.winTarget < 1 || mission.winTarget > entryPoints.length) {
      violations.push(`objectif M_seal=${mission.winTarget} incohérent avec ${entryPoints.length} brèches`);
    }
    for (const ep of entryPoints) {
      if (getWalkableNeighbors(grid, ep.x, ep.y).length === 0) {
        violations.push(`brèche (${ep.x},${ep.y}) isolée sans case adjacente accessible`);
      }
    }
  }

  // 8. Zone d'extraction (toujours présente hors tutoriel : confondue avec ENTRY ou distante)
  if (!mission.isTutorial && mission.winType !== 'REACH_EXIT') {
    if (!mission.extractionZone || mission.extractionZone.length === 0) {
      violations.push(
        mission.isExtractionAtEntry === false
          ? "zone d'extraction distante manquante"
          : "zone d'extraction manquante",
      );
    } else {
      for (const p of mission.extractionZone) {
        if (p.y < 0 || p.y >= rows || p.x < 0 || p.x >= cols || grid[p.y][p.x] === 0) {
          violations.push(`case d'extraction invalide en (${p.x},${p.y})`);
        } else if (mission.isExtractionAtEntry === false && grid[p.y][p.x] === 4) {
          violations.push(`zone d'extraction distante confondue avec ENTRY en (${p.x},${p.y})`);
        } else if (mission.isExtractionAtEntry !== false && grid[p.y][p.x] !== 4) {
          violations.push(`zone d'extraction à l'entrée hors tuile ENTRY en (${p.x},${p.y})`);
        } else if (!bfs.has(`${p.x},${p.y}`)) {
          violations.push(`zone d'extraction inaccessible en (${p.x},${p.y})`);
        }
      }
    }
  }

  // 9. Budget PA_opt <= 0.65 × PA_max_mission (avec coûts réels movePreview / actions)
  let paOpt: number | undefined;
  let paMaxMission: number | undefined;
  if (mission.salvagers.length > 0 && walkableTiles > 0) {
    const budget = computeMissionOptimalAp(mission);
    paOpt = Number.isFinite(budget.paOpt) ? budget.paOpt : undefined;
    paMaxMission = budget.paMaxMission;
    if (!budget.reachable) {
      violations.push('trajet optimal PA_opt impossible vers objectif ou extraction');
    } else if (budget.paOpt > PA_OPT_MAX_RATIO * budget.paMaxMission) {
      violations.push(
        `budget PA_opt=${budget.paOpt} > ${(PA_OPT_MAX_RATIO * budget.paMaxMission).toFixed(1)} (0.65 × ${budget.paMaxMission})`,
      );
    }
  }

  // 10. Détour des récompenses optionnelles (`REWARD` : 4..12 cases)
  if (options.rewards !== undefined) {
    const rewards = options.rewards;
    if (options.requireRewards && rewards.length < REWARD_DETOUR_BOUNDS.MIN_COUNT) {
      violations.push('aucune récompense optionnelle (REWARD) en détour valide');
    }
    const detours = computeCriticalPathDetours({
      tiles: grid,
      entry: { tiles: deployTiles, salvagers: mission.salvagers },
      extraction: {
        isExtractionAtEntry: mission.isExtractionAtEntry !== false,
        tiles: mission.extractionZone ?? deployTiles,
      },
      spawns: entryPoints,
      objective: {
        winType: mission.winType as Exclude<typeof mission.winType, 'REACH_EXIT'>,
        blackBoxPos: mission.blackBoxPos,
        purgeRoomCenter: mission.purgeRoomCenter ?? null,
        controlRoomTiles,
        ...(mission.boss ? { boss: mission.boss } : {}),
        ...(mission.bossRoomTiles ? { bossRoomTiles: mission.bossRoomTiles } : {}),
        ...(mission.holdZoneTiles ? { holdZoneTiles: mission.holdZoneTiles } : {}),
        ...(mission.infestedSectors ? { infestedSectors: mission.infestedSectors } : {}),
      },
    });
    for (const rw of rewards) {
      if (
        rw.y < 0 ||
        rw.y >= rows ||
        rw.x < 0 ||
        rw.x >= cols ||
        grid[rw.y][rw.x] === 0 ||
        !bfs.has(`${rw.x},${rw.y}`)
      ) {
        violations.push(`récompense ${rw.id} inaccessible en (${rw.x},${rw.y})`);
        continue;
      }
      const detour = detours.get(`${rw.x},${rw.y}`);
      if (
        detour === undefined ||
        detour < REWARD_DETOUR_BOUNDS.MIN_TILES ||
        detour > REWARD_DETOUR_BOUNDS.MAX_TILES
      ) {
        violations.push(
          `détour récompense ${rw.id} (${rw.x},${rw.y}) hors bornes [${REWARD_DETOUR_BOUNDS.MIN_TILES}..${REWARD_DETOUR_BOUNDS.MAX_TILES}] (mesuré=${detour ?? '∞'})`,
        );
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
      paOpt,
      paMaxMission,
    },
  };
}

/** Valide directement un `LevelBlueprint` (invariants grille/arêtes, `PA_opt`, détours `REWARD`). */
export function validateBlueprint(
  blueprint: LevelBlueprint,
  profile: DifficultyProfile = {
    ...computeDifficultyProfile(blueprint.level),
    colsRange: [blueprint.cols, blueprint.cols],
    rowsRange: [blueprint.rows, blueprint.rows],
  },
  options: Omit<MissionValidationOptions, 'rewards'> = {},
): MissionValidationResult {
  const mission = GameLevelAdapter.toMissionDef(blueprint);
  return validateGeneratedMission(mission, profile, {
    mapBounds: SEGMENT_MAP_BOUNDS,
    ...options,
    rewards: blueprint.rewards,
    requireRewards: true,
  });
}

export interface BlueprintRepairResult {
  blueprint: LevelBlueprint;
  valid: boolean;
  repairs: string[];
  violations: string[];
}

function cloneBlueprint(bp: LevelBlueprint): LevelBlueprint {
  return {
    ...bp,
    tiles: bp.tiles.map((r) => [...r]),
    doorEdges: bp.doorEdges.map((d) => ({
      ...d,
      edge: [...d.edge] as [number, number, number, number],
      ...(d.twinEdge ? { twinEdge: [...d.twinEdge] as [number, number, number, number] } : {}),
    })),
    entry: {
      tiles: bp.entry.tiles.map((p) => ({ ...p })),
      salvagers: bp.entry.salvagers.map((s) => ({ ...s })),
    },
    extraction: {
      isExtractionAtEntry: bp.extraction.isExtractionAtEntry,
      tiles: bp.extraction.tiles.map((p) => ({ ...p })),
    },
    spawns: bp.spawns.map((p) => ({ ...p })),
    initialBlips: bp.initialBlips.map((p) => ({ ...p })),
    rewards: bp.rewards.map((r) => ({ ...r })),
    objective: {
      ...bp.objective,
      blackBoxPos: bp.objective.blackBoxPos ? { ...bp.objective.blackBoxPos } : null,
      purgeRoomCenter: bp.objective.purgeRoomCenter ? { ...bp.objective.purgeRoomCenter } : null,
      controlRoomTiles: bp.objective.controlRoomTiles.map((p) => ({ ...p })),
      ...(bp.objective.boss
        ? {
            boss: {
              ...bp.objective.boss,
              ...(bp.objective.boss.escort
                ? { escort: bp.objective.boss.escort.map((e) => ({ ...e })) }
                : {}),
            },
          }
        : {}),
      ...(bp.objective.bossRoomTiles
        ? { bossRoomTiles: bp.objective.bossRoomTiles.map((p) => ({ ...p })) }
        : {}),
      ...(bp.objective.holdZoneTiles
        ? { holdZoneTiles: bp.objective.holdZoneTiles.map((p) => ({ ...p })) }
        : {}),
      ...(bp.objective.infestedSectors
        ? {
            infestedSectors: bp.objective.infestedSectors.map((sec) => ({
              id: sec.id,
              label: sec.label,
              center: { ...sec.center },
              tiles: sec.tiles.map((p) => ({ ...p })),
            })),
          }
        : {}),
    },
    balance: { ...bp.balance },
    layout: bp.layout.map((c) => ({ ...c })),
  };
}

function doorSetFromBlueprint(bp: LevelBlueprint): Set<string> {
  const set = new Set<string>();
  for (const d of bp.doorEdges) {
    set.add(d.key);
    if (d.twinKey) set.add(d.twinKey);
  }
  return set;
}

function applySingleLocalRepair(
  bp: LevelBlueprint,
  profile: DifficultyProfile,
): string | null {
  const rows = bp.rows;
  const cols = bp.cols;
  const sources = bp.entry.salvagers.map((s) => ({ x: s.x, y: s.y }));
  const bfs = computeBfsDistances(bp.tiles, sources);
  const doorSet = doorSetFromBlueprint(bp);
  const excluded = new Set<string>();
  for (const p of bp.entry.tiles) excluded.add(`${p.x},${p.y}`);
  for (const p of bp.extraction.tiles) excluded.add(`${p.x},${p.y}`);
  if (bp.objective.blackBoxPos) {
    excluded.add(`${bp.objective.blackBoxPos.x},${bp.objective.blackBoxPos.y}`);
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

  const isAdjacentToDeploy = (x: number, y: number): boolean => {
    for (let d = 0; d < 4; d++) {
      const nx = x + DIR_DX[d];
      const ny = y + DIR_DY[d];
      if (ny >= 0 && ny < rows && nx >= 0 && nx < cols && bp.tiles[ny][nx] === 4) return true;
    }
    return false;
  };

  // 1. Sortie de déploiement sans sas -> ajouter un sas sur la frontière (4 -> non-4)
  for (const dt of bp.entry.tiles) {
    for (let d = 0; d < 4; d++) {
      const nx = dt.x + DIR_DX[d];
      const ny = dt.y + DIR_DY[d];
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nt = bp.tiles[ny][nx];
      if (nt !== 0 && nt !== 4) {
        const edge: [number, number, number, number] = [dt.x, dt.y, nx, ny];
        const key = getEdgeKey(...edge);
        if (!doorSet.has(key)) {
          bp.doorEdges.push(makeBlueprintDoorEdge('SINGLE', edge));
          return `ajout sas sur sortie déploiement (${dt.x},${dt.y})-(${nx},${ny})`;
        }
      }
    }
  }

  // 2. Couloir droit sans porte trop long -> ajouter un sas au milieu du segment
  const longestRun = findLongestUnbrokenRun(bp.tiles, doorSet);
  if (longestRun.length > CORRIDOR_BOUNDS.MAX_UNBROKEN_STRAIGHT && longestRun.cells.length >= 2) {
    const mid = Math.floor(longestRun.cells.length / 2);
    const a = longestRun.cells[mid - 1];
    const b = longestRun.cells[mid];
    const edge: [number, number, number, number] = [a.x, a.y, b.x, b.y];
    const key = getEdgeKey(...edge);
    if (!doorSet.has(key)) {
      bp.doorEdges.push(makeBlueprintDoorEdge('SINGLE', edge));
      return `ajout sas coupe-ligne (${a.x},${a.y})-(${b.x},${b.y})`;
    }
  }

  // 3. Brèche (SPAWN = 5) trop proche de ENTRY ou adjacente au déploiement
  const badSpawn = bp.spawns.find((sp) => {
    const d = bfs.get(`${sp.x},${sp.y}`);
    return isAdjacentToDeploy(sp.x, sp.y) || d === undefined || d < profile.minSpawnDistance;
  });
  if (badSpawn) {
    let bestCandidate: { x: number; y: number; dist: number; carveFromWall: boolean } | null = null;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (excluded.has(`${x},${y}`) || isAdjacentToDeploy(x, y)) continue;
        const t = bp.tiles[y][x];
        if (t === 1) {
          const d = bfs.get(`${x},${y}`);
          if (d === undefined || d < profile.minSpawnDistance) continue;
          const nbs = getWalkableNeighbors(bp.tiles, x, y);
          // Préférer les impasses (nbs.length === 1) pour éviter de couper un passage
          if (nbs.length !== 1) continue;
          if (!bestCandidate || d > bestCandidate.dist) {
            bestCandidate = { x, y, dist: d, carveFromWall: false };
          }
        } else if (t === 0) {
          const nbs = getWalkableNeighbors(bp.tiles, x, y);
          if (nbs.length !== 1) continue;
          const nb = nbs[0];
          if (bp.tiles[nb.y][nb.x] !== 1) continue;
          const d = bfs.get(`${nb.x},${nb.y}`);
          if (d === undefined || d + 1 < profile.minSpawnDistance) continue;
          if (!bestCandidate || d + 1 > bestCandidate.dist) {
            bestCandidate = { x, y, dist: d + 1, carveFromWall: true };
          }
        }
      }
    }
    if (bestCandidate) {
      const oldNbs = getWalkableNeighbors(bp.tiles, badSpawn.x, badSpawn.y);
      // Si l'ancienne brèche était une impasse terminale, la refermer en cloison évite un moignon de 1 case
      bp.tiles[badSpawn.y][badSpawn.x] = oldNbs.length <= 1 ? 0 : 1;
      bp.tiles[bestCandidate.y][bestCandidate.x] = 5;
      bp.spawns = [];
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (bp.tiles[y][x] === 5) bp.spawns.push({ x, y });
        }
      }
      bp.initialBlips = bp.initialBlips.map((b) =>
        b.x === badSpawn.x && b.y === badSpawn.y
          ? { x: bestCandidate!.x, y: bestCandidate!.y }
          : b,
      );
      return `déplacement brèche (${badSpawn.x},${badSpawn.y}) → (${bestCandidate.x},${bestCandidate.y})`;
    }
  }

  // 4. Écho initial trop proche ou visible au tour 1 -> relocalisation déterministe
  const doorMap: Record<string, Door> = {};
  for (const d of bp.doorEdges) {
    if (d.kind === 'WIDE' && d.twinEdge && d.twinKey) {
      doorMap[d.key] = {
        x1: d.edge[0],
        y1: d.edge[1],
        x2: d.edge[2],
        y2: d.edge[3],
        open: false,
        pair: d.twinKey,
      };
      doorMap[d.twinKey] = {
        x1: d.twinEdge[0],
        y1: d.twinEdge[1],
        x2: d.twinEdge[2],
        y2: d.twinEdge[3],
        open: false,
        pair: d.key,
      };
    } else {
      doorMap[d.key] = {
        x1: d.edge[0],
        y1: d.edge[1],
        x2: d.edge[2],
        y2: d.edge[3],
        open: false,
      };
    }
  }
  const losState = {
    cols,
    rows,
    grid: bp.tiles,
    fireTiles: {},
    doors: doorMap,
    salvagers: bp.entry.salvagers.map((m, idx) => ({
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

  const badBlipIdx = bp.initialBlips.findIndex((b) => {
    const d = bfs.get(`${b.x},${b.y}`);
    if (d === undefined || d < profile.minSpawnDistance) return true;
    return losState.salvagers.some((m) =>
      hasLineOfSight(losState, m.x, m.y, m.dir, b.x, b.y, RULES.riveterRange),
    );
  });
  if (badBlipIdx >= 0) {
    const occupiedBlips = new Set(
      bp.initialBlips.filter((_, i) => i !== badBlipIdx).map((b) => `${b.x},${b.y}`),
    );
    let bestBlip: { x: number; y: number; score: number } | null = null;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const t = bp.tiles[y][x];
        if (t !== 1 && t !== 5) continue;
        if (occupiedBlips.has(`${x},${y}`)) continue;
        if (
          bp.objective.blackBoxPos &&
          bp.objective.blackBoxPos.x === x &&
          bp.objective.blackBoxPos.y === y
        ) {
          continue;
        }
        if (
          bp.objective.boss &&
          ((bp.objective.boss.x === x && bp.objective.boss.y === y) ||
            bp.objective.boss.escort?.some((esc) => esc.x === x && esc.y === y))
        ) {
          continue;
        }
        const d = bfs.get(`${x},${y}`);
        if (d === undefined || d < profile.minSpawnDistance) continue;
        const spotted = losState.salvagers.some((m) =>
          hasLineOfSight(losState, m.x, m.y, m.dir, x, y, RULES.riveterRange),
        );
        if (spotted) continue;
        const score = (t === 5 ? 1000 : 0) + d;
        if (!bestBlip || score > bestBlip.score) {
          bestBlip = { x, y, score };
        }
      }
    }
    if (bestBlip) {
      const old = bp.initialBlips[badBlipIdx];
      bp.initialBlips[badBlipIdx] = { x: bestBlip.x, y: bestBlip.y };
      return `relocalisation Écho (${old.x},${old.y}) → (${bestBlip.x},${bestBlip.y})`;
    }
  }

  // 5. Récompense (REWARD) hors détour [4..12] -> replacer sur la meilleure case en détour valide
  const detours = computeCriticalPathDetours(bp);
  const badRewardIdx = bp.rewards.findIndex((rw) => {
    const d = detours.get(`${rw.x},${rw.y}`);
    return (
      !bfs.has(`${rw.x},${rw.y}`) ||
      d === undefined ||
      d < REWARD_DETOUR_BOUNDS.MIN_TILES ||
      d > REWARD_DETOUR_BOUNDS.MAX_TILES
    );
  });
  if (badRewardIdx >= 0 || bp.rewards.length === 0) {
    const usedRewards = new Set(
      bp.rewards
        .filter((_, i) => i !== badRewardIdx)
        .map((r) => `${r.x},${r.y}`),
    );
    let bestRw: { x: number; y: number; detour: number } | null = null;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (bp.tiles[y][x] !== 1) continue;
        const k = `${x},${y}`;
        if (excluded.has(k) || usedRewards.has(k)) continue;
        if (bp.initialBlips.some((b) => b.x === x && b.y === y)) continue;
        const distEntry = bfs.get(k);
        if (distEntry === undefined || distEntry < 3) continue;
        const det = detours.get(k);
        if (
          det !== undefined &&
          det >= REWARD_DETOUR_BOUNDS.MIN_TILES &&
          det <= REWARD_DETOUR_BOUNDS.MAX_TILES
        ) {
          if (!bestRw || det > bestRw.detour) {
            bestRw = { x, y, detour: det };
          }
        }
      }
    }
    if (bestRw) {
      if (badRewardIdx >= 0) {
        const old = bp.rewards[badRewardIdx];
        bp.rewards[badRewardIdx] = {
          ...old,
          x: bestRw.x,
          y: bestRw.y,
          detourTiles: bestRw.detour,
        };
        return `relocalisation récompense ${old.id} → (${bestRw.x},${bestRw.y}) [détour=${bestRw.detour}]`;
      }
      bp.rewards.push({
        id: `reward-${bp.rewards.length + 1}`,
        kind: 'SAMPLE',
        x: bestRw.x,
        y: bestRw.y,
        detourTiles: bestRw.detour,
      });
      return `ajout récompense (${bestRw.x},${bestRw.y}) [détour=${bestRw.detour}]`;
    }
  }

  return null;
}

/**
 * Tente jusqu'à `MAX_LOCAL_REPAIRS` (3) corrections locales déterministes sur un
 * `LevelBlueprint` (sas manquant, spawn trop proche, Écho visible/proche, détour `REWARD`)
 * avant de conclure au rejet.
 */
export function repairBlueprint(
  blueprint: LevelBlueprint,
  profile: DifficultyProfile = {
    ...computeDifficultyProfile(blueprint.level),
    colsRange: [blueprint.cols, blueprint.cols],
    rowsRange: [blueprint.rows, blueprint.rows],
  },
  options: Omit<MissionValidationOptions, 'rewards'> = {},
  maxRepairs: number = MAX_LOCAL_REPAIRS,
): BlueprintRepairResult {
  const effectiveOptions: Omit<MissionValidationOptions, 'rewards'> = {
    mapBounds: SEGMENT_MAP_BOUNDS,
    ...options,
  };
  const current = cloneBlueprint(blueprint);
  const repairs: string[] = [];

  for (let step = 0; step <= maxRepairs; step++) {
    const check = validateBlueprint(current, profile, effectiveOptions);
    if (check.valid) {
      return { blueprint: current, valid: true, repairs, violations: [] };
    }
    if (step === maxRepairs) {
      return { blueprint: current, valid: false, repairs, violations: check.violations };
    }
    const repairMsg = applySingleLocalRepair(current, profile);
    if (!repairMsg) {
      return { blueprint: current, valid: false, repairs, violations: check.violations };
    }
    repairs.push(repairMsg);
  }

  const finalCheck = validateBlueprint(current, profile, effectiveOptions);
  return {
    blueprint: current,
    valid: finalCheck.valid,
    repairs,
    violations: finalCheck.violations,
  };
}
