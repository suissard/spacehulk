import { canMarineAct } from '../game/actions';
import {
  DIR_DX,
  DIR_DY,
  chebyshev,
  getActionableDoorsForMarine,
  groupDoorsForRender,
  getSectionTiles,
  getSelectedMarine,
  inBounds,
  isDoorClosedBetween,
  isOccupied,
  isWalkableTile,
  sameSection,
} from '../game/board';
import {
  memoByRefs,
  selectFlamerTargetTiles,
  selectOverwatchTiles,
  selectSelectedMoveOptions,
  selectSquadVisibleTiles,
} from '../game/derived';
import { getFlamerBlastTiles } from '../game/combat';
import { computeEnemyReach, hasLineOfSight } from '../game/pathfinding';
import { RULES } from '../game/rules';
import type { AllEnemyThreats, Door, GameState, Point, Stealer } from '../game/types';
import { getCatRetrievalFocus, getFiringArcTiles } from '../utils/uxHelpers';
import { drawBoardDecal, generateBoardDecals, type BoardDecal } from './boardDecals';
import {
  drawEntryInfestationAround,
  drawEntryTileVisual,
  generateEntryInfestation,
  type EntryInfestationData,
} from './entryInfestation';
import type { RenderAnimState, RenderUiOverlay } from './effects';

const decalsCache = new Map<string, BoardDecal[]>();

/** Arc de tir du Terminator sélectionné, recalculé seulement quand le plateau change. */
const selectFiringArcTiles = memoByRefs(
  (s: GameState) => [s.grid, s.doors, s.fireTiles, s.marines, s.stealers, s.blips, s.selectedMarineId],
  (s: GameState) => getFiringArcTiles(s, getSelectedMarine(s)),
);
const infestationCache = new Map<string, EntryInfestationData>();

// ---------------------------------------------------------------------------
// M5 : Caches de rendu (plateau statique, coordonnées numériques, portée survol)
// ---------------------------------------------------------------------------

/** Convertit un ensemble de clés `"x,y"` en tableau de points numériques `{x, y}`. */
export function parseTileKeyPoints(keys: Iterable<string>): Point[] {
  const points: Point[] = [];
  for (const key of keys) {
    const comma = key.indexOf(',');
    if (comma <= 0) continue;
    const x = Number(key.slice(0, comma));
    const y = Number(key.slice(comma + 1));
    if (Number.isFinite(x) && Number.isFinite(y)) {
      points.push({ x, y });
    }
  }
  return points;
}

const threatPointsCache = new WeakMap<
  AllEnemyThreats,
  { blipPoints: Point[]; stealerPoints: Point[] }
>();

function getThreatPoints(threats: AllEnemyThreats): {
  blipPoints: Point[];
  stealerPoints: Point[];
} {
  const cached = threatPointsCache.get(threats);
  if (cached) return cached;
  const blipOnly: Point[] = [];
  for (const key of threats.blipTiles) {
    if (threats.stealerTiles.has(key)) continue;
    const comma = key.indexOf(',');
    if (comma <= 0) continue;
    blipOnly.push({ x: Number(key.slice(0, comma)), y: Number(key.slice(comma + 1)) });
  }
  const entry = {
    blipPoints: blipOnly,
    stealerPoints: parseTileKeyPoints(threats.stealerTiles),
  };
  threatPointsCache.set(threats, entry);
  return entry;
}

const barrierPointsCache = new WeakMap<Record<string, boolean>, Point[]>();

function getBarrierPoints(barrierTiles: Record<string, boolean> | undefined): Point[] {
  if (!barrierTiles) return [];
  const cached = barrierPointsCache.get(barrierTiles);
  if (cached) return cached;
  const pts = parseTileKeyPoints(Object.keys(barrierTiles));
  barrierPointsCache.set(barrierTiles, pts);
  return pts;
}

export interface MemoizedHoverReach {
  tiles: Point[];
  threatenedMarineIds: Set<string>;
}

let lastHoverCache: {
  stealerId: string;
  x: number;
  y: number;
  grid: GameState['grid'];
  doors: GameState['doors'];
  fireTiles: GameState['fireTiles'];
  barrierTiles: GameState['barrierTiles'];
  marines: GameState['marines'];
  stealers: GameState['stealers'];
  result: MemoizedHoverReach;
} | null = null;

/** Mémoïse le parcours de graphe `computeEnemyReach` au survol d'un Genestealer. */
export function getMemoizedHoverReach(
  state: GameState,
  stealer: Pick<Stealer, 'id' | 'x' | 'y'>,
): MemoizedHoverReach {
  if (
    lastHoverCache &&
    lastHoverCache.stealerId === stealer.id &&
    lastHoverCache.x === stealer.x &&
    lastHoverCache.y === stealer.y &&
    lastHoverCache.grid === state.grid &&
    lastHoverCache.doors === state.doors &&
    lastHoverCache.fireTiles === state.fireTiles &&
    lastHoverCache.barrierTiles === state.barrierTiles &&
    lastHoverCache.marines === state.marines &&
    lastHoverCache.stealers === state.stealers
  ) {
    return lastHoverCache.result;
  }
  const reach = computeEnemyReach(state, stealer.x, stealer.y, RULES.stealerAp, true);
  const result: MemoizedHoverReach = {
    tiles: parseTileKeyPoints(reach.reachableTiles),
    threatenedMarineIds: reach.threatenedMarineIds,
  };
  lastHoverCache = {
    stealerId: stealer.id,
    x: stealer.x,
    y: stealer.y,
    grid: state.grid,
    doors: state.doors,
    fireTiles: state.fireTiles,
    barrierTiles: state.barrierTiles,
    marines: state.marines,
    stealers: state.stealers,
    result,
  };
  return result;
}

type StaticBoardSurface = OffscreenCanvas | HTMLCanvasElement;

interface StaticBoardCacheEntry {
  grid: GameState['grid'];
  missionId: string;
  cols: number;
  rows: number;
  tileSize: number;
  dpr: number;
  canvasWidth: number;
  canvasHeight: number;
  surface: StaticBoardSurface;
}

let staticBoardCache: StaticBoardCacheEntry | null = null;

export function clearStaticBoardCache(): void {
  staticBoardCache = null;
  lastHoverCache = null;
}

function createStaticSurface(width: number, height: number): StaticBoardSurface | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  }
  return null;
}

function drawStaticBoardTiles(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  state: GameState,
  tileSize: number,
): void {
  ctx.fillStyle = '#05080f';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  const wallT = Math.max(2, Math.floor(tileSize * 0.1));
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      const t = state.grid[y][x];
      if (t === 0) continue;

      const px = x * tileSize;
      const py = y * tileSize;

      if (t === 3) {
        ctx.fillStyle = '#2c1810'; // Salle de contrôle (cible)
      } else if (t === 4) {
        ctx.fillStyle = '#112233'; // Déploiement / Extraction
      } else if (t === 5) {
        ctx.fillStyle = '#1f122b'; // Entrée Genestealer
      } else {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#172030' : '#131b29';
      }
      ctx.fillRect(px, py, tileSize, tileSize);

      // Grille industrielle
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, tileSize - 1, tileSize - 1);

      // Bordures de murs épais
      ctx.fillStyle = '#334155';
      if (!inBounds(state, x, y - 1) || state.grid[y - 1][x] === 0) {
        ctx.fillRect(px, py, tileSize, wallT);
      }
      if (!inBounds(state, x, y + 1) || state.grid[y + 1][x] === 0) {
        ctx.fillRect(px, py + tileSize - wallT, tileSize, wallT);
      }
      if (!inBounds(state, x - 1, y) || state.grid[y][x - 1] === 0) {
        ctx.fillRect(px, py, wallT, tileSize);
      }
      if (!inBounds(state, x + 1, y) || state.grid[y][x + 1] === 0) {
        ctx.fillRect(px + tileSize - wallT, py, wallT, tileSize);
      }

      // Marqueurs spéciaux (Salle de contrôle)
      if (t === 3) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.52)';
        ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
      }
    }
  }
}

function getCachedStaticBoard(
  canvasWidth: number,
  canvasHeight: number,
  state: GameState,
  tileSize: number,
  dpr: number,
): StaticBoardSurface | null {
  if (
    staticBoardCache &&
    staticBoardCache.grid === state.grid &&
    staticBoardCache.missionId === state.mission.id &&
    staticBoardCache.cols === state.cols &&
    staticBoardCache.rows === state.rows &&
    staticBoardCache.tileSize === tileSize &&
    staticBoardCache.dpr === dpr &&
    staticBoardCache.canvasWidth === canvasWidth &&
    staticBoardCache.canvasHeight === canvasHeight
  ) {
    return staticBoardCache.surface;
  }

  const backingW = Math.max(1, Math.round(canvasWidth * dpr));
  const backingH = Math.max(1, Math.round(canvasHeight * dpr));
  const surface = createStaticSurface(backingW, backingH);
  if (!surface) return null;
  const offCtx = surface.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!offCtx) return null;

  offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawStaticBoardTiles(offCtx, canvasWidth, canvasHeight, state, tileSize);

  staticBoardCache = {
    grid: state.grid,
    missionId: state.mission.id,
    cols: state.cols,
    rows: state.rows,
    tileSize,
    dpr,
    canvasWidth,
    canvasHeight,
    surface,
  };
  return surface;
}

function getCachedEntryInfestation(state: GameState): EntryInfestationData {
  const key = `${state.mission.id}:${state.missionIndex}:${state.cols}x${state.rows}:${Object.keys(state.doors).length}:${state.entryPoints.length}`;
  const cached = infestationCache.get(key);
  if (cached) return cached;
  const generated = generateEntryInfestation({
    mission: state.mission,
    missionIndex: state.missionIndex,
    grid: state.grid,
    doors: state.doors,
  });
  if (infestationCache.size > 32) {
    infestationCache.clear();
  }
  infestationCache.set(key, generated);
  return generated;
}

function getCachedBoardDecals(state: GameState): BoardDecal[] {
  const key = `${state.mission.id}:${state.missionIndex}:${state.cols}x${state.rows}:${Object.keys(state.doors).length}`;
  const cached = decalsCache.get(key);
  if (cached) return cached;
  const generated = generateBoardDecals({
    mission: state.mission,
    missionIndex: state.missionIndex,
    grid: state.grid,
    doors: state.doors,
    catPos: state.mission.catPos,
  });
  if (decalsCache.size > 32) {
    decalsCache.clear();
  }
  decalsCache.set(key, generated);
  return generated;
}

/**
 * Dessine une porte sur l'arête entre deux cases. `span` = largeur en cases : un sas de 2 cases
 * (`groupDoorsForRender`) est dessiné comme un seul vantail large à partir de son battant principal.
 */
export function drawEdgeDoor(
  ctx: CanvasRenderingContext2D,
  door: Door,
  openProgress: number,
  tileSize: number,
  highlighted = false,
  span: 1 | 2 = 1,
): void {
  const { x1, y1, x2, y2 } = door;
  const prog = openProgress;
  const isVertical = x1 !== x2;
  const thick = Math.max(5, Math.floor(tileSize * 0.18));
  const len = tileSize * span;
  const closedLen = (len - 4) * (1 - prog * 0.72);
  const halfLeaf = Math.max(2, closedLen / 2);

  ctx.save();
  if (highlighted) {
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 10;
  }

  if (isVertical) {
    const bx = Math.max(x1, x2) * tileSize;
    const by = Math.min(y1, y2) * tileSize;
    if (prog > 0.6) {
      ctx.strokeStyle = highlighted ? 'rgba(34, 211, 238, 0.9)' : 'rgba(34, 197, 94, 0.5)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(bx, by + len * 0.22);
      ctx.lineTo(bx, by + len * 0.78);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = prog > 0.7 ? '#475569' : '#22d3ee';
    ctx.strokeStyle = highlighted ? '#fde047' : prog > 0.7 ? '#94a3b8' : '#f59e0b';
    ctx.lineWidth = highlighted ? 2 : 1.2;
    ctx.fillRect(bx - thick / 2, by + 2, thick, halfLeaf);
    ctx.strokeRect(bx - thick / 2, by + 2, thick, halfLeaf);
    ctx.fillRect(bx - thick / 2, by + len - 2 - halfLeaf, thick, halfLeaf);
    ctx.strokeRect(bx - thick / 2, by + len - 2 - halfLeaf, thick, halfLeaf);
  } else {
    const bx = Math.min(x1, x2) * tileSize;
    const by = Math.max(y1, y2) * tileSize;
    if (prog > 0.6) {
      ctx.strokeStyle = highlighted ? 'rgba(34, 211, 238, 0.9)' : 'rgba(34, 197, 94, 0.5)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(bx + len * 0.22, by);
      ctx.lineTo(bx + len * 0.78, by);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = prog > 0.7 ? '#475569' : '#22d3ee';
    ctx.strokeStyle = highlighted ? '#fde047' : prog > 0.7 ? '#94a3b8' : '#f59e0b';
    ctx.lineWidth = highlighted ? 2 : 1.2;
    ctx.fillRect(bx + 2, by - thick / 2, halfLeaf, thick);
    ctx.strokeRect(bx + 2, by - thick / 2, halfLeaf, thick);
    ctx.fillRect(bx + len - 2 - halfLeaf, by - thick / 2, halfLeaf, thick);
    ctx.strokeRect(bx + len - 2 - halfLeaf, by - thick / 2, halfLeaf, thick);
  }
  ctx.restore();
}

export function drawBoardLayers(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  state: GameState,
  anim: RenderAnimState,
  threats: AllEnemyThreats,
  tileSize: number,
  now: number,
  overlay?: RenderUiOverlay,
): void {
  const reducedMotion = overlay?.reducedMotion ?? false;
  const cleanMode = overlay?.cleanMode ?? false;
  const dpr = overlay?.dpr ?? 1;

  // 1. Plateau statique (fond, tuiles, grille, murs épais) mis en cache OffscreenCanvas
  const cachedBoard = getCachedStaticBoard(canvasWidth, canvasHeight, state, tileSize, dpr);
  if (cachedBoard) {
    ctx.drawImage(cachedBoard, 0, 0, canvasWidth, canvasHeight);
  } else {
    drawStaticBoardTiles(ctx, canvasWidth, canvasHeight, state, tileSize);
  }

  const selMarine = getSelectedMarine(state);
  const isMarineActive = selMarine !== null && canMarineAct(state);
  const moveOpts = isMarineActive ? selectSelectedMoveOptions(state) : [];
  const actionableDoors = isMarineActive ? getActionableDoorsForMarine(state, selMarine) : [];
  const actionableDoorKeys = new Set(actionableDoors.map((d) => d.key));

  const flamerTargets =
    state.targetMode === 'FLAMER' && selMarine ? selectFlamerTargetTiles(state) : null;

  // Flammes actives (uniquement sur les cases en feu)
  const fireKeys = Object.keys(state.fireTiles);
  if (fireKeys.length > 0) {
    for (const pt of parseTileKeyPoints(fireKeys)) {
      const px = pt.x * tileSize;
      const py = pt.y * tileSize;
      const fPulse = reducedMotion ? 0.7 : 0.55 + 0.25 * Math.sin(now / 110 + pt.x + pt.y);
      ctx.fillStyle = `rgba(249, 115, 22, ${fPulse})`;
      ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.8)';
      ctx.fillRect(
        px + tileSize * 0.26,
        py + tileSize * 0.26,
        tileSize * 0.48,
        tileSize * 0.48,
      );
    }
  }

  // Surbrillance ciblage Lance-Flammes
  if (flamerTargets && flamerTargets.size > 0) {
    ctx.fillStyle = 'rgba(249, 115, 22, 0.24)';
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.8)';
    ctx.lineWidth = 1;
    for (const pt of parseTileKeyPoints(flamerTargets)) {
      const px = pt.x * tileSize;
      const py = pt.y * tileSize;
      ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
      ctx.strokeRect(px + 2.5, py + 2.5, tileSize - 5, tileSize - 5);
    }
  }

  // 1a-0. Habillage esthétique procédural (infestation Xenos autour des entrées + griffures/impacts/sang)
  // Dessiné sous les marqueurs tactiques et jamais sur une case occupée par une unité ou en flammes.
  const visibleTiles =
    state.started && state.marines.some((m) => m.alive)
      ? selectSquadVisibleTiles(state)
      : null;
  const activeEntryKeys = new Set(state.entryPoints.map((ep) => `${ep.x},${ep.y}`));

  const entryInfestation = getCachedEntryInfestation(state);
  drawEntryInfestationAround(ctx, entryInfestation, tileSize, state.fireTiles, state.catPos);
  const disabledEntries: { entry: (typeof entryInfestation.entries)[number]; marineOnEntry: boolean }[] = [];
  for (const entry of entryInfestation.entries) {
    const key = `${entry.x},${entry.y}`;
    if (state.fireTiles[key]) continue;
    const isDisabled =
      !activeEntryKeys.has(key) || (visibleTiles !== null && visibleTiles.has(key));
    if (isDisabled) {
      const marineOnEntry = state.marines.some((m) => m.alive && m.x === entry.x && m.y === entry.y);
      disabledEntries.push({ entry, marineOnEntry });
    } else {
      drawEntryTileVisual(ctx, entry, tileSize, now, reducedMotion, false);
    }
  }

  const decals = getCachedBoardDecals(state);
  for (const decal of decals) {
    if (isOccupied(state, decal.x, decal.y)) continue;
    if (state.fireTiles[`${decal.x},${decal.y}`]) continue;
    if (state.catPos && state.catPos.x === decal.x && state.catPos.y === decal.y) continue;
    drawBoardDecal(ctx, decal, tileSize);
  }

  // 1a-1. Brouillard tactique : assombrir fortement les cases hors champ de vision des Terminators
  // afin de mettre nettement en évidence les cases vues par au moins un Marine.
  if (visibleTiles) {
    ctx.save();
    for (let y = 0; y < state.rows; y++) {
      for (let x = 0; x < state.cols; x++) {
        if (state.grid[y][x] === 0) continue;
        const key = `${x},${y}`;
        if (state.fireTiles[key]) continue;
        const px = x * tileSize;
        const py = y * tileSize;
        if (!visibleTiles.has(key)) {
          ctx.fillStyle = 'rgba(2, 5, 14, 0.76)';
          ctx.fillRect(px, py, tileSize, tileSize);
        } else {
          ctx.fillStyle = 'rgba(241, 245, 249, 0.08)';
          ctx.fillRect(px, py, tileSize, tileSize);
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, tileSize - 1, tileSize - 1);
        }
      }
    }
    ctx.restore();
  }

  // Dessiner les yeux brillants dans le noir par-dessus l'assombrissement pour les spawns désactivés
  for (const { entry, marineOnEntry } of disabledEntries) {
    if (!marineOnEntry) {
      drawEntryTileVisual(ctx, entry, tileSize, now, reducedMotion, true);
    }
  }

  // 1a. Aperçu discret de l'arc de tir frontal 90° du Marine sélectionné (masqué en mode épuré)
  if (!cleanMode && isMarineActive && !state.targetMode && !selMarine.jammed && !selMarine.overwatch) {
    const arcTiles = selectFiringArcTiles(state);
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 1;
    for (const pt of arcTiles) {
      const px = pt.x * tileSize;
      const py = pt.y * tileSize;
      ctx.fillRect(px + 1.5, py + 1.5, tileSize - 3, tileSize - 3);
      ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
    }
    ctx.restore();
  }

  // 1b. Mise en valeur des lignes de feu en État d'Alerte (Overwatch)
  const owPulse = reducedMotion ? 0.18 : 0.14 + 0.08 * Math.sin(now / 260);
  const overwatchTiles = selectOverwatchTiles(state);
  for (const m of state.marines) {
    const owTiles = overwatchTiles.get(m.id);
    if (!owTiles) continue;
    for (const t of owTiles) {
      const px = t.x * tileSize;
      const py = t.y * tileSize;
      ctx.fillStyle = `rgba(245, 158, 11, ${owPulse})`;
      ctx.fillRect(px + 1, py + 1, tileSize - 2, tileSize - 2);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
    }

    let rayDist = 0;
    for (let step = 1; step <= RULES.overwatchRange; step++) {
      const rx = m.x + DIR_DX[m.dir] * step;
      const ry = m.y + DIR_DY[m.dir] * step;
      if (!inBounds(state, rx, ry) || state.grid[ry][rx] === 0) break;
      if (isDoorClosedBetween(state, rx - DIR_DX[m.dir], ry - DIR_DY[m.dir], rx, ry)) break;
      rayDist = step;
      if (state.fireTiles[`${rx},${ry}`] || isOccupied(state, rx, ry)) break;
    }
    if (rayDist > 0) {
      const pos = anim.positions[m.id] ?? { x: m.x, y: m.y };
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = reducedMotion ? 0 : -(now / 35);
      ctx.beginPath();
      ctx.moveTo((pos.x + 0.5) * tileSize, (pos.y + 0.5) * tileSize);
      ctx.lineTo(
        (m.x + DIR_DX[m.dir] * rayDist + 0.5) * tileSize,
        (m.y + DIR_DY[m.dir] * rayDist + 0.5) * tileSize,
      );
      ctx.stroke();
      ctx.restore();
    }
  }

  // 1c. Portées d'action des Blips et des Genestealers (mise en valeur violette + survol dédié)
  const hoveredStealer =
    state.started && overlay?.hoverTile
      ? state.stealers.find(
          (s) => s.alive && s.x === overlay.hoverTile!.x && s.y === overlay.hoverTile!.y,
        ) ?? null
      : null;

  if (state.showEnemyRange && state.started && !cleanMode) {
    const { blipPoints, stealerPoints } = getThreatPoints(threats);
    ctx.save();
    for (const pt of blipPoints) {
      const px = pt.x * tileSize;
      const py = pt.y * tileSize;
      ctx.fillStyle = 'rgba(34, 197, 94, 0.08)';
      ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.30)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(px + 2.5, py + 2.5, tileSize - 5, tileSize - 5);
      ctx.setLineDash([]);
    }

    const baseFillAlpha = hoveredStealer ? 0.11 : 0.22;
    const baseStrokeAlpha = hoveredStealer ? 0.3 : 0.56;
    for (const pt of stealerPoints) {
      const px = pt.x * tileSize;
      const py = pt.y * tileSize;
      ctx.fillStyle = `rgba(168, 85, 247, ${baseFillAlpha})`;
      ctx.fillRect(px + 1.5, py + 1.5, tileSize - 3, tileSize - 3);
      ctx.strokeStyle = `rgba(192, 132, 252, ${baseStrokeAlpha})`;
      ctx.lineWidth = hoveredStealer ? 1 : 1.3;
      ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
    }
    ctx.restore();
  }

  // Mise en valeur dédiée de la zone d'action du Genestealer survolé (mémoïsée)
  if (hoveredStealer) {
    const hoverReach = getMemoizedHoverReach(state, hoveredStealer);
    const hoverPulse = reducedMotion ? 0.36 : 0.31 + 0.09 * Math.sin(now / 180);

    ctx.save();
    for (const pt of hoverReach.tiles) {
      const px = pt.x * tileSize;
      const py = pt.y * tileSize;
      ctx.fillStyle = `rgba(168, 85, 247, ${hoverPulse})`;
      ctx.fillRect(px + 1.5, py + 1.5, tileSize - 3, tileSize - 3);
      ctx.strokeStyle = 'rgba(216, 180, 254, 0.92)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
    }

    // Surbrillance de la case du Genestealer survolé
    const hx = hoveredStealer.x * tileSize;
    const hy = hoveredStealer.y * tileSize;
    ctx.fillStyle = 'rgba(192, 132, 252, 0.24)';
    ctx.fillRect(hx + 1.5, hy + 1.5, tileSize - 3, tileSize - 3);
    ctx.strokeStyle = '#e9d5ff';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(hx + 2, hy + 2, tileSize - 4, tileSize - 4);

    // Mise en évidence des Terminators menacés par ce Genestealer
    for (const mId of hoverReach.threatenedMarineIds) {
      const m = state.marines.find((u) => u.alive && u.id === mId);
      if (!m) continue;
      const mx = m.x * tileSize;
      const my = m.y * tileSize;
      ctx.strokeStyle = '#d946ef';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(mx + 2, my + 2, tileSize - 4, tileSize - 4);
    }
    ctx.restore();
  }

  // 1d. Prévisualisation de la section embrasée par le Lance-Flammes au survol
  if (
    state.targetMode === 'FLAMER' &&
    selMarine &&
    overlay?.hoverTile &&
    inBounds(state, overlay.hoverTile.x, overlay.hoverTile.y) &&
    state.grid[overlay.hoverTile.y][overlay.hoverTile.x] !== 0 &&
    !sameSection(state, selMarine.x, selMarine.y, overlay.hoverTile.x, overlay.hoverTile.y) &&
    hasLineOfSight(
      state,
      selMarine.x,
      selMarine.y,
      selMarine.dir,
      overlay.hoverTile.x,
      overlay.hoverTile.y,
      RULES.flamerRange,
    )
  ) {
    const blastTiles = getFlamerBlastTiles(state, overlay.hoverTile.x, overlay.hoverTile.y);
    ctx.save();
    for (const bt of blastTiles) {
      const px = bt.x * tileSize;
      const py = bt.y * tileSize;
      ctx.fillStyle = 'rgba(251, 146, 60, 0.46)';
      ctx.fillRect(px + 1.5, py + 1.5, tileSize - 3, tileSize - 3);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
    }
    ctx.restore();
  }

  // 2. Portes blindées sur les bordures entre deux cases (un sas de 2 cases = un seul vantail,
  // animé sur sa clé principale)
  for (const { key, door, span } of groupDoorsForRender(state.doors)) {
    const prog = anim.doorProgress[key] ?? (door.open ? 1 : 0);
    const isActionableDoor = actionableDoorKeys.has(key);
    drawEdgeDoor(ctx, door, prog, tileSize, isActionableDoor, span);
  }

  // 2b. Repères numérotés sur les portes lorsque le choix explicite de porte est ouvert
  if (overlay?.doorPickerOpen && actionableDoors.length > 1) {
    ctx.save();
    const badgeR = Math.max(8, tileSize * 0.24);
    ctx.font = `bold ${Math.max(9, Math.floor(badgeR * 1.25))}px Orbitron`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    actionableDoors.forEach((d, idx) => {
      const cx = d.edgeCenter.x * tileSize;
      const cy = d.edgeCenter.y * tileSize;
      ctx.fillStyle = '#083344';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, badgeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.fillText(String(idx + 1), cx, cy + 0.5);
    });
    ctx.restore();
  }

  drawTacticalMarkers(ctx, state, tileSize, now, reducedMotion, overlay);

  // 3. Étiquette Salle de Contrôle / Objectif (PURGE_ROOM & REACH_EXIT)
  if (state.mission.winType === 'PURGE_ROOM' || state.mission.winType === 'REACH_EXIT') {
    let labelX = 15;
    let labelY = 1;
    if (state.mission.purgeRoomCenter) {
      labelX = state.mission.purgeRoomCenter.x;
      labelY = state.mission.purgeRoomCenter.y;
    } else {
      let sumX = 0;
      let sumY = 0;
      let count = 0;
      for (let y = 0; y < state.rows; y++) {
        for (let x = 0; x < state.cols; x++) {
          if (state.grid[y][x] === 3) {
            sumX += x;
            sumY += y;
            count++;
          }
        }
      }
      if (count > 0) {
        labelX = sumX / count;
        labelY = sumY / count;
      }
    }
    ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
    ctx.font = `bold ${Math.max(8, Math.floor(tileSize * 0.3))}px Orbitron`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const roomLabel = state.mission.winType === 'REACH_EXIT' ? 'OBJECTIF' : 'PURGE';
    ctx.fillText(roomLabel, (labelX + 0.5) * tileSize, (labelY + 0.5) * tileSize);
  }

  // 4. Objectif C.A.T. : zone d'extraction + colis au sol (Mission III & procédurales CAT_RETRIEVAL)
  const catFocus = getCatRetrievalFocus(state);
  if (catFocus.kind !== 'NONE' && catFocus.extractionZone.length > 0) {
    drawExtractionZone(
      ctx,
      catFocus.extractionZone,
      canvasWidth,
      canvasHeight,
      tileSize,
      now,
      reducedMotion,
      catFocus.kind === 'DELIVER_CAT',
    );
  }

  if (state.catPos) {
    const cx = (state.catPos.x + 0.5) * tileSize;
    const cy = (state.catPos.y + 0.5) * tileSize;
    ctx.save();
    if (catFocus.kind === 'PICKUP_CAT') {
      const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(now / 260);
      const ringRadius = tileSize * (0.38 + (reducedMotion ? 0.04 : pulse * 0.1));
      ctx.strokeStyle = `rgba(34, 211, 238, ${0.45 + pulse * 0.45})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#06b6d4';
    ctx.strokeStyle = '#cffafe';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, tileSize * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#083344';
    ctx.font = `bold ${Math.max(8, Math.floor(tileSize * 0.26))}px Orbitron`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CAT', cx, cy);
    ctx.restore();
  }

  // 5. Surbrillance explicite des cases atteignables + coût en PA
  if (!state.targetMode) {
    ctx.save();
    for (const opt of moveOpts) {
      const px = opt.x * tileSize;
      const py = opt.y * tileSize;
      const isBack = opt.cost > 1;
      const onFire = Boolean(state.fireTiles[`${opt.x},${opt.y}`]);
      const isHovered =
        overlay?.hoverTile !== null &&
        overlay?.hoverTile !== undefined &&
        overlay.hoverTile.x === opt.x &&
        overlay.hoverTile.y === opt.y;

      ctx.fillStyle = onFire
        ? isHovered
          ? 'rgba(234, 88, 12, 0.50)'
          : 'rgba(234, 88, 12, 0.32)'
        : isBack
          ? isHovered
            ? 'rgba(245, 158, 11, 0.42)'
            : 'rgba(245, 158, 11, 0.26)'
          : isHovered
            ? 'rgba(34, 197, 94, 0.42)'
            : 'rgba(34, 197, 94, 0.28)';
      ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);

      ctx.strokeStyle = onFire ? '#fb923c' : isBack ? '#fbbf24' : '#4ade80';
      ctx.lineWidth = isHovered ? 2.5 : 1.8;
      ctx.strokeRect(px + 2.5, py + 2.5, tileSize - 5, tileSize - 5);

      if (!cleanMode && tileSize >= 20) {
        const fontSize = Math.max(9, Math.floor(tileSize * 0.3));
        ctx.font = `bold ${fontSize}px Orbitron`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = onFire ? '#fed7aa' : isBack ? '#fef3c7' : '#dcfce7';
        ctx.fillText(
          onFire ? `${opt.cost}!` : `${opt.cost}`,
          px + tileSize / 2,
          py + tileSize / 2 + 0.5,
        );
      }
    }
    ctx.restore();
  }

  // 5b. Surbrillance discrète de la case survolée (desktop)
  if (
    overlay?.hoverTile &&
    inBounds(state, overlay.hoverTile.x, overlay.hoverTile.y) &&
    state.grid[overlay.hoverTile.y][overlay.hoverTile.x] !== 0 &&
    !state.targetMode
  ) {
    const px = overlay.hoverTile.x * tileSize;
    const py = overlay.hoverTile.y * tileSize;
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 1.5, py + 1.5, tileSize - 3, tileSize - 3);
    ctx.restore();
  }
}

/**
 * Met en valeur la zone d'extraction / dépôt d'une mission `CAT_RETRIEVAL` :
 * remplissage discret, contour extérieur animé (respectant `reducedMotion`)
 * et libellé ancré hors des cases pour ne jamais masquer les unités.
 */
function drawExtractionZone(
  ctx: CanvasRenderingContext2D,
  zone: readonly Point[],
  canvasWidth: number,
  canvasHeight: number,
  tileSize: number,
  now: number,
  reducedMotion: boolean,
  active: boolean,
): void {
  const zoneSet = new Set(zone.map((p) => `${p.x},${p.y}`));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(now / 260);
  const fillAlpha = active ? 0.14 + pulse * 0.12 : 0.08;

  ctx.save();
  // Remplissage discret des cases de la zone
  ctx.fillStyle = `rgba(34, 211, 238, ${fillAlpha.toFixed(3)})`;
  for (const p of zone) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    ctx.fillRect(p.x * tileSize + 1.5, p.y * tileSize + 1.5, tileSize - 3, tileSize - 3);
  }

  // Contour extérieur uniquement (arêtes dont le voisin n'appartient pas à la zone)
  const inset = 2;
  ctx.beginPath();
  for (const p of zone) {
    const x0 = p.x * tileSize;
    const y0 = p.y * tileSize;
    const x1 = x0 + tileSize;
    const y1 = y0 + tileSize;
    if (!zoneSet.has(`${p.x},${p.y - 1}`)) {
      ctx.moveTo(x0 + inset, y0 + inset);
      ctx.lineTo(x1 - inset, y0 + inset);
    }
    if (!zoneSet.has(`${p.x},${p.y + 1}`)) {
      ctx.moveTo(x0 + inset, y1 - inset);
      ctx.lineTo(x1 - inset, y1 - inset);
    }
    if (!zoneSet.has(`${p.x - 1},${p.y}`)) {
      ctx.moveTo(x0 + inset, y0 + inset);
      ctx.lineTo(x0 + inset, y1 - inset);
    }
    if (!zoneSet.has(`${p.x + 1},${p.y}`)) {
      ctx.moveTo(x1 - inset, y0 + inset);
      ctx.lineTo(x1 - inset, y1 - inset);
    }
  }

  if (active) {
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = reducedMotion ? 6 : 8 + pulse * 6;
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = reducedMotion ? 0 : -(now / 38);
  } else {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;

  // Libellé compact placé au-dessus (ou au-dessous si près du bord haut) pour ne pas masquer les cases
  const label = active ? 'DÉPOSER LE C.A.T.' : "ZONE D'EXTRACTION";
  const fontSize = Math.max(8, Math.min(12, Math.floor(tileSize * 0.28)));
  ctx.font = `bold ${fontSize}px Orbitron`;
  const textWidth = ctx.measureText(label).width;
  const padX = 6;
  const pillW = textWidth + padX * 2;
  const pillH = fontSize + 6;
  const centerX = ((minX + maxX + 1) / 2) * tileSize;
  const pillX = Math.max(4, Math.min(canvasWidth - pillW - 4, centerX - pillW / 2));
  const aboveY = minY * tileSize - pillH - 4;
  const belowY = (maxY + 1) * tileSize + 4;
  const pillY =
    aboveY >= 4
      ? aboveY
      : belowY + pillH <= canvasHeight - 4
        ? belowY
        : Math.max(4, minY * tileSize + 4);

  ctx.fillStyle = active ? 'rgba(8, 47, 73, 0.92)' : 'rgba(15, 23, 42, 0.82)';
  ctx.strokeStyle = active ? '#22d3ee' : 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = active ? 1.5 : 1;
  ctx.fillRect(pillX, pillY, pillW, pillH);
  ctx.strokeRect(pillX, pillY, pillW, pillH);

  ctx.fillStyle = active ? '#a5f3fc' : '#bae6fd';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
  ctx.restore();
}

/** Contour pointillé d'une case (utilitaire des marqueurs tactiques). */
function outlineTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tileSize: number,
  fill: string,
  stroke: string,
): void {
  ctx.fillStyle = fill;
  ctx.fillRect(x * tileSize + 2, y * tileSize + 2, tileSize - 4, tileSize - 4);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.strokeRect(x * tileSize + 2.5, y * tileSize + 2.5, tileSize - 5, tileSize - 5);
}

/**
 * Marqueurs des mécaniques du cahier des charges : Barrières de Force, échelles,
 * Blips en réserve aux entrées, placement des Genestealers révélés et ciblage psychique.
 */
function drawTacticalMarkers(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tileSize: number,
  now: number,
  reducedMotion: boolean,
  overlay?: RenderUiOverlay,
): void {
  const pulse = reducedMotion ? 0.5 : 0.4 + 0.2 * Math.sin(now / 200);
  const font = (k: number) => `bold ${Math.max(8, Math.floor(tileSize * k))}px Orbitron`;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Barrières de Force : champ violet hachuré, infranchissable et opaque.
  for (const pt of getBarrierPoints(state.barrierTiles)) {
    const bx = pt.x;
    const by = pt.y;
    outlineTile(ctx, bx, by, tileSize, `rgba(167, 139, 250, ${pulse})`, '#ddd6fe');
    ctx.strokeStyle = 'rgba(237, 233, 254, 0.7)';
    ctx.lineWidth = 1;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(bx * tileSize + tileSize * (0.5 + i * 0.3) - tileSize * 0.3, by * tileSize + 3);
      ctx.lineTo(bx * tileSize + tileSize * (0.5 + i * 0.3) + tileSize * 0.3, (by + 1) * tileSize - 3);
      ctx.stroke();
    }
  }

  // Échelles : deux cases reliées, adjacentes et de face.
  for (const l of state.ladders ?? []) {
    for (const p of [l.a, l.b]) {
      outlineTile(ctx, p.x, p.y, tileSize, 'rgba(148, 163, 184, 0.18)', 'rgba(226, 232, 240, 0.6)');
      ctx.fillStyle = '#e2e8f0';
      ctx.font = font(0.42);
      ctx.fillText(p === l.a ? '⇅' : '⇵', (p.x + 0.5) * tileSize, (p.y + 0.5) * tileSize);
    }
  }

  // Blips en réserve devant les points d'entrée (valeur cachée, nombre visible).
  state.entryPoints.forEach((ep, i) => {
    const waiting = (state.blipReserve ?? []).filter((r) => r.entryIndex === i);
    if (waiting.length === 0) return;
    const locked = waiting.every((r) => r.availableTurn > state.turn);
    const cx = (ep.x + 0.82) * tileSize;
    const cy = (ep.y + 0.18) * tileSize;
    ctx.beginPath();
    ctx.arc(cx, cy, tileSize * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = locked ? '#475569' : '#16a34a';
    ctx.fill();
    ctx.strokeStyle = '#dcfce7';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#f0fdf4';
    ctx.font = font(0.26);
    ctx.fillText(`${waiting.length}`, cx, cy + 0.5);
  });

  // Placement des Genestealers révélés (choix du joueur Marine).
  const placement = state.placement;
  if (placement) {
    for (const c of placement.candidates) {
      outlineTile(ctx, c.x, c.y, tileSize, `rgba(192, 132, 252, ${pulse * 0.7})`, '#f5d0fe');
    }
    outlineTile(ctx, placement.origin.x, placement.origin.y, tileSize, 'rgba(0,0,0,0)', '#e879f9');
  }

  // Ciblage psychique : portée, puis case ou section visée au survol.
  const mode = state.targetMode;
  const lib = state.marines.find((m) => m.alive && m.role === 'LIBRARIAN');
  if (lib && (mode === 'PSI_BARRIER' || mode === 'PSI_STORM' || mode === 'PSI_STORM_SECTION')) {
    const range = mode === 'PSI_BARRIER' ? RULES.psi.barrierRange : RULES.psi.stormRange;
    for (let y = 0; y < state.rows; y++) {
      for (let x = 0; x < state.cols; x++) {
        if (state.grid[y][x] === 0 || chebyshev(lib.x, lib.y, x, y) > range) continue;
        const valid =
          mode === 'PSI_BARRIER'
            ? isWalkableTile(state, x, y) && !isOccupied(state, x, y)
            : mode === 'PSI_STORM'
              ? state.stealers.some((s) => s.alive && s.x === x && s.y === y) ||
                state.blips.some((b) => b.alive && b.x === x && b.y === y)
              : true;
        if (!valid) continue;
        ctx.fillStyle = 'rgba(139, 92, 246, 0.16)';
        ctx.fillRect(x * tileSize + 2, y * tileSize + 2, tileSize - 4, tileSize - 4);
      }
    }
    const h = overlay?.hoverTile;
    if (h && inBounds(state, h.x, h.y) && chebyshev(lib.x, lib.y, h.x, h.y) <= range) {
      const tiles = mode === 'PSI_STORM_SECTION' ? getSectionTiles(state, h.x, h.y) : [h];
      for (const t of tiles) outlineTile(ctx, t.x, t.y, tileSize, 'rgba(167, 139, 250, 0.4)', '#ede9fe');
    }
  }
  ctx.restore();
}
