import { canSalvagerAct } from '../game/actions';
import { getRangedWeapon, weaponRange } from '../game/weapons';
import {
  DIR_DX,
  DIR_DY,
  chebyshev,
  getActionableDoorsForSalvager,
  getEntryPillPosition,
  getSealableEntriesForSalvager,
  getSealedEntryKeySet,
  groupDoorsForRender,
  getSectionTiles,
  getSelectedSalvager,
  inBounds,
  isDoorClosedBetween,
  isOccupied,
  isWalkableTile,
  sameSection,
} from '../game/board';
import {
  memoByRefs,
  selectTorchTargetTiles,
  selectOverwatchTiles,
  selectSelectedReachableTiles,
  selectSquadVisibleTiles,
} from '../game/derived';
import { getTorchBlastTiles } from '../game/combat';
import { getActionableLootForSalvager, getLootPillPosition } from '../game/loot';
import { LOOT_CATALOG } from '../game/lootCatalog';
import { RARITY_DEFS, getLootRarity } from '../game/resources';
import { computeEnemyReach, hasLineOfSight } from '../game/pathfinding';
import { RULES } from '../game/rules';
import { getEnemyProfile } from '../game/enemyProfile';
import { getEffectiveExtractionZone } from '../game/victory/boxRetrieval';
import { getEffectiveHoldZone, isHoldZoneOccupied } from '../game/victory/defendZone';
import { getEffectiveInfestedSectors } from '../game/victory/purgeRoom';
import type { AllEnemyThreats, Door, GameState, Point, Spored } from '../game/types';
import { getBoxRetrievalFocus, getFiringArcTiles } from '../utils/uxHelpers';
import { drawBoardDecal, generateBoardDecals, type BoardDecal } from './boardDecals';
import {
  clearKillDecalsLayerCache,
  drawPersistentKillDecalsLayer,
} from './killDecals';
import {
  drawEntryInfestationAround,
  drawEntryTileVisual,
  drawSealedEntryVisual,
  generateEntryInfestation,
  type EntryInfestationData,
} from './entryInfestation';
import type { RenderAnimState, RenderMovePreview, RenderUiOverlay } from './effects';

const decalsCache = new Map<string, BoardDecal[]>();

/** Arc de tir du Ferrailleur sélectionné, recalculé seulement quand le plateau change. */
const selectFiringArcTiles = memoByRefs(
  (s: GameState) => [s.grid, s.doors, s.fireTiles, s.salvagers, s.spored, s.blips, s.selectedSalvagerId],
  (s: GameState) => getFiringArcTiles(s, getSelectedSalvager(s)),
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
  { blipPoints: Point[]; sporedPoints: Point[] }
>();

function getThreatPoints(threats: AllEnemyThreats): {
  blipPoints: Point[];
  sporedPoints: Point[];
} {
  const cached = threatPointsCache.get(threats);
  if (cached) return cached;
  const blipOnly: Point[] = [];
  for (const key of threats.blipTiles) {
    if (threats.sporedTiles.has(key)) continue;
    const comma = key.indexOf(',');
    if (comma <= 0) continue;
    blipOnly.push({ x: Number(key.slice(0, comma)), y: Number(key.slice(comma + 1)) });
  }
  const entry = {
    blipPoints: blipOnly,
    sporedPoints: parseTileKeyPoints(threats.sporedTiles),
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
  threatenedSalvagerIds: Set<string>;
}

let lastHoverCache: {
  sporedId: string;
  x: number;
  y: number;
  grid: GameState['grid'];
  doors: GameState['doors'];
  fireTiles: GameState['fireTiles'];
  barrierTiles: GameState['barrierTiles'];
  salvagers: GameState['salvagers'];
  spored: GameState['spored'];
  result: MemoizedHoverReach;
} | null = null;

/** Mémoïse le parcours de graphe `computeEnemyReach` au survol d'un Sporulé. */
export function getMemoizedHoverReach(
  state: GameState,
  spored: Pick<Spored, 'id' | 'x' | 'y' | 'composition'>,
): MemoizedHoverReach {
  if (
    lastHoverCache &&
    lastHoverCache.sporedId === spored.id &&
    lastHoverCache.x === spored.x &&
    lastHoverCache.y === spored.y &&
    lastHoverCache.grid === state.grid &&
    lastHoverCache.doors === state.doors &&
    lastHoverCache.fireTiles === state.fireTiles &&
    lastHoverCache.barrierTiles === state.barrierTiles &&
    lastHoverCache.salvagers === state.salvagers &&
    lastHoverCache.spored === state.spored
  ) {
    return lastHoverCache.result;
  }
  const reach = computeEnemyReach(state, spored.x, spored.y, getEnemyProfile(spored).ap, true);
  const result: MemoizedHoverReach = {
    tiles: parseTileKeyPoints(reach.reachableTiles),
    threatenedSalvagerIds: reach.threatenedSalvagerIds,
  };
  lastHoverCache = {
    sporedId: spored.id,
    x: spored.x,
    y: spored.y,
    grid: state.grid,
    doors: state.doors,
    fireTiles: state.fireTiles,
    barrierTiles: state.barrierTiles,
    salvagers: state.salvagers,
    spored: state.spored,
    result,
  };
  return result;
}

type StaticBoardSurface = OffscreenCanvas | HTMLCanvasElement;

interface StaticBoardCacheEntry {
  grid: GameState['grid'];
  missionId: string;
  isExtractionAtEntry: boolean;
  extractionCount: number;
  bossRoomCount: number;
  holdZoneCount: number;
  infestedSectorCount: number;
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
  clearKillDecalsLayerCache();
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

/** Palette dédiée au contraste hors-carte / périmètre du plateau (P1). */
export const BOARD_VOID_BG = '#030507';
export const BOARD_VOID_HATCH = 'rgba(148, 163, 184, 0.09)';
export const BOARD_PERIMETER_COLOR = '#94a3b8';
export const BOARD_WALL_COLOR = '#334155';
export const BOARD_FOG_OVERLAY = 'rgba(2, 5, 14, 0.76)';

function drawStaticBoardTiles(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  state: GameState,
  tileSize: number,
): void {
  ctx.fillStyle = BOARD_VOID_BG;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // Hachures diagonales discrètes sur les zones hors carte (recouvertes ensuite par les tuiles jouables)
  const hatchStep = Math.max(8, Math.round(tileSize * 0.4));
  ctx.save();
  ctx.strokeStyle = BOARD_VOID_HATCH;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let d = -canvasHeight; d < canvasWidth + canvasHeight; d += hatchStep) {
    ctx.moveTo(d, 0);
    ctx.lineTo(d + canvasHeight, canvasHeight);
  }
  ctx.stroke();
  ctx.restore();

  const distantExtractionSet =
    state.mission.isExtractionAtEntry === false && state.mission.extractionZone?.length
      ? new Set(state.mission.extractionZone.map((p) => `${p.x},${p.y}`))
      : null;
  const bossRoomSet =
    state.mission.winType === 'ASSASSINATION' && state.mission.bossRoomTiles?.length
      ? new Set(state.mission.bossRoomTiles.map((p) => `${p.x},${p.y}`))
      : null;
  const holdZoneSet =
    state.mission.winType === 'DEFEND' && state.mission.holdZoneTiles?.length
      ? new Set(state.mission.holdZoneTiles.map((p) => `${p.x},${p.y}`))
      : null;

  const wallT = Math.max(2, Math.floor(tileSize * 0.1));
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      const t = state.grid[y][x];
      if (t === 0) continue;

      const px = x * tileSize;
      const py = y * tileSize;
      const tileKey = `${x},${y}`;
      const isDistantExt = distantExtractionSet?.has(tileKey) ?? false;
      const isBossRoom = bossRoomSet?.has(tileKey) ?? false;
      const isHoldZone = holdZoneSet?.has(tileKey) ?? false;

      if (t === 3) {
        ctx.fillStyle = '#2b1c10'; // Compartiment objectif / purge
      } else if (t === 4) {
        ctx.fillStyle = '#0f1f26'; // Sas de déploiement
      } else if (isDistantExt) {
        // Zone d'extraction distante : doit se lire comme un SOL, pas comme du vide.
        // La teinte précédente (#0b2c2a) était plus sombre que le sol ordinaire et
        // se confondait avec le fond noir du plateau.
        ctx.fillStyle = '#1c5a48'; // Zone d'extraction distante distincte
      } else if (t === 5) {
        ctx.fillStyle = '#14210c'; // Brèche fongique
      } else if (isBossRoom) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#241118' : '#1d0d13'; // Antre de la cible
      } else if (isHoldZone) {
        // Bastion à tenir : teinte ambre franche. L'ancienne (#172536) différait de
        // deux points du sol ordinaire (#14181e) — à l'écran, la zone à tenir était
        // invisible, alors que c'est l'objectif de la mission.
        ctx.fillStyle = (x + y) % 2 === 0 ? '#3a2c0f' : '#33260d'; // Bastion HOLD_ZONE
      } else {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#14181e' : '#101419';
      }
      ctx.fillRect(px, py, tileSize, tileSize);

      // Grille industrielle
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, tileSize - 1, tileSize - 1);

      // Bordures de murs épais
      ctx.fillStyle = BOARD_WALL_COLOR;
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

      // Marqueurs spéciaux (Salle de contrôle / Antre cible / Bastion / Zone d'extraction distante)
      if (t === 3) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.52)';
        ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
      } else if (isBossRoom && t !== 4 && t !== 5) {
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.34)';
        ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
      } else if (isHoldZone && t !== 4 && t !== 5) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
        ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
      } else if (isDistantExt) {
        const cx = px + tileSize / 2;
        const cy = py + tileSize / 2;
        const r = Math.max(3, tileSize * 0.16);
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r, cy);
        ctx.lineTo(cx, cy + r);
        ctx.lineTo(cx - r, cy);
        ctx.closePath();
        ctx.stroke();
      }
    }
  }
}

/**
 * Trace une bordure périmétrique franche et contrastée le long de toutes les arêtes
 * séparant une case jouable du hors-carte (`grid[y][x] === 0` ou hors limites).
 * Dessinée après le brouillard tactique et avant les portes/unités pour rester lisible
 * sans jamais masquer les unités ni les libellés de porte.
 */
export function drawBoardPerimeter(
  ctx: CanvasRenderingContext2D,
  state: Pick<GameState, 'cols' | 'rows' | 'grid'>,
  tileSize: number,
): void {
  const lineWidth = Math.max(2.5, Math.min(5, Math.round(tileSize * 0.12)));
  ctx.save();
  ctx.strokeStyle = BOARD_PERIMETER_COLOR;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'square';
  ctx.beginPath();

  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      if (state.grid[y][x] === 0) continue;
      const px = x * tileSize;
      const py = y * tileSize;

      if (!inBounds(state, x, y - 1) || state.grid[y - 1][x] === 0) {
        ctx.moveTo(px, py);
        ctx.lineTo(px + tileSize, py);
      }
      if (!inBounds(state, x, y + 1) || state.grid[y + 1][x] === 0) {
        ctx.moveTo(px, py + tileSize);
        ctx.lineTo(px + tileSize, py + tileSize);
      }
      if (!inBounds(state, x - 1, y) || state.grid[y][x - 1] === 0) {
        ctx.moveTo(px, py);
        ctx.lineTo(px, py + tileSize);
      }
      if (!inBounds(state, x + 1, y) || state.grid[y][x + 1] === 0) {
        ctx.moveTo(px + tileSize, py);
        ctx.lineTo(px + tileSize, py + tileSize);
      }
    }
  }

  ctx.stroke();
  ctx.restore();
}

function getCachedStaticBoard(
  canvasWidth: number,
  canvasHeight: number,
  state: GameState,
  tileSize: number,
  dpr: number,
): StaticBoardSurface | null {
  const isExtractionAtEntry = state.mission.isExtractionAtEntry !== false;
  const extractionCount = state.mission.extractionZone?.length ?? 0;
  const bossRoomCount = state.mission.bossRoomTiles?.length ?? 0;
  const holdZoneCount = state.mission.holdZoneTiles?.length ?? 0;
  const infestedSectorCount = state.mission.infestedSectors?.length ?? 0;
  if (
    staticBoardCache &&
    staticBoardCache.grid === state.grid &&
    staticBoardCache.missionId === state.mission.id &&
    staticBoardCache.isExtractionAtEntry === isExtractionAtEntry &&
    staticBoardCache.extractionCount === extractionCount &&
    staticBoardCache.bossRoomCount === bossRoomCount &&
    staticBoardCache.holdZoneCount === holdZoneCount &&
    staticBoardCache.infestedSectorCount === infestedSectorCount &&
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
    isExtractionAtEntry,
    extractionCount,
    bossRoomCount,
    holdZoneCount,
    infestedSectorCount,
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
    blackBoxPos: state.mission.blackBoxPos,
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
  const isVertical = x1 !== x2;
  const thick = Math.max(5, Math.floor(tileSize * 0.18));
  const len = tileSize * span;

  ctx.save();

  if (door.destroyed) {
    // Passage détruit : moignons de chambranle calcinés aux deux bords, ouverture libre au centre.
    const stub = Math.max(3, Math.floor(tileSize * 0.14));
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1;
    if (isVertical) {
      const bx = Math.max(x1, x2) * tileSize;
      const by = Math.min(y1, y2) * tileSize;
      ctx.fillRect(bx - thick / 2, by + 2, thick, stub);
      ctx.strokeRect(bx - thick / 2, by + 2, thick, stub);
      ctx.fillRect(bx - thick / 2, by + len - 2 - stub, thick, stub);
      ctx.strokeRect(bx - thick / 2, by + len - 2 - stub, thick, stub);
    } else {
      const bx = Math.min(x1, x2) * tileSize;
      const by = Math.max(y1, y2) * tileSize;
      ctx.fillRect(bx + 2, by - thick / 2, stub, thick);
      ctx.strokeRect(bx + 2, by - thick / 2, stub, thick);
      ctx.fillRect(bx + len - 2 - stub, by - thick / 2, stub, thick);
      ctx.strokeRect(bx + len - 2 - stub, by - thick / 2, stub, thick);
    }
    ctx.restore();
    return;
  }

  const welded = Boolean(door.welded);
  const prog = welded ? 0 : openProgress;
  const closedLen = (len - 4) * (1 - prog * 0.72);
  const halfLeaf = Math.max(2, closedLen / 2);

  if (highlighted) {
    ctx.shadowColor = welded ? '#f97316' : '#22d3ee';
    ctx.shadowBlur = 10;
  }

  const fillColor = welded ? '#9a3412' : prog > 0.7 ? '#475569' : '#22d3ee';
  const strokeColor = welded
    ? '#fdba74'
    : highlighted
      ? '#fde047'
      : prog > 0.7
        ? '#94a3b8'
        : '#f59e0b';

  if (isVertical) {
    const bx = Math.max(x1, x2) * tileSize;
    const by = Math.min(y1, y2) * tileSize;
    if (prog > 0.6) {
      ctx.strokeStyle = highlighted ? 'rgba(34, 211, 238, 0.9)' : 'rgba(56, 189, 248, 0.5)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(bx, by + len * 0.22);
      ctx.lineTo(bx, by + len * 0.78);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = fillColor;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = highlighted || welded ? 1.8 : 1.2;
    ctx.fillRect(bx - thick / 2, by + 2, thick, halfLeaf);
    ctx.strokeRect(bx - thick / 2, by + 2, thick, halfLeaf);
    ctx.fillRect(bx - thick / 2, by + len - 2 - halfLeaf, thick, halfLeaf);
    ctx.strokeRect(bx - thick / 2, by + len - 2 - halfLeaf, thick, halfLeaf);

    if (welded) {
      // Barres et points de soudure orange vif en travers du joint
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2;
      const midY = by + len / 2;
      ctx.beginPath();
      ctx.moveTo(bx - thick * 0.9, midY - 6);
      ctx.lineTo(bx + thick * 0.9, midY + 6);
      ctx.moveTo(bx + thick * 0.9, midY - 6);
      ctx.lineTo(bx - thick * 0.9, midY + 6);
      ctx.stroke();
    }
  } else {
    const bx = Math.min(x1, x2) * tileSize;
    const by = Math.max(y1, y2) * tileSize;
    if (prog > 0.6) {
      ctx.strokeStyle = highlighted ? 'rgba(34, 211, 238, 0.9)' : 'rgba(56, 189, 248, 0.5)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(bx + len * 0.22, by);
      ctx.lineTo(bx + len * 0.78, by);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = fillColor;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = highlighted || welded ? 1.8 : 1.2;
    ctx.fillRect(bx + 2, by - thick / 2, halfLeaf, thick);
    ctx.strokeRect(bx + 2, by - thick / 2, halfLeaf, thick);
    ctx.fillRect(bx + len - 2 - halfLeaf, by - thick / 2, halfLeaf, thick);
    ctx.strokeRect(bx + len - 2 - halfLeaf, by - thick / 2, halfLeaf, thick);

    if (welded) {
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2;
      const midX = bx + len / 2;
      ctx.beginPath();
      ctx.moveTo(midX - 6, by - thick * 0.9);
      ctx.lineTo(midX + 6, by + thick * 0.9);
      ctx.moveTo(midX - 6, by + thick * 0.9);
      ctx.lineTo(midX + 6, by - thick * 0.9);
      ctx.stroke();
    }
  }

  // Jauge compacte de structure quand le sas est endommagé
  if (!door.open && door.hp !== undefined && door.maxHp !== undefined && door.hp < door.maxHp) {
    const ratio = Math.max(0, Math.min(1, door.hp / Math.max(1, door.maxHp)));
    const barW = Math.max(14, Math.floor(tileSize * 0.5));
    const barH = 3.5;
    const cx = isVertical
      ? Math.max(x1, x2) * tileSize
      : Math.min(x1, x2) * tileSize + len / 2;
    const cy = isVertical
      ? Math.min(y1, y2) * tileSize + len / 2
      : Math.max(y1, y2) * tileSize;
    const bxBar = cx - barW / 2;
    const byBar = isVertical ? cy - barH / 2 : cy - thick / 2 - barH - 2;
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(bxBar - 1, byBar - 1, barW + 2, barH + 2);
    ctx.fillStyle = ratio > 0.5 ? '#fbbf24' : '#ef4444';
    ctx.fillRect(bxBar, byBar, Math.round(barW * ratio), barH);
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

  const selSalvager = getSelectedSalvager(state);
  const isSalvagerActive = selSalvager !== null && canSalvagerAct(state);
  const reachableTiles = isSalvagerActive ? selectSelectedReachableTiles(state) : [];
  const actionableDoors = isSalvagerActive ? getActionableDoorsForSalvager(state, selSalvager) : [];
  const actionableDoorKeys = new Set(actionableDoors.map((d) => d.key));

  const torchTargets =
    state.targetMode === 'TORCH' && selSalvager ? selectTorchTargetTiles(state) : null;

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

  // Surbrillance ciblage Chalumeau Purgeur
  if (torchTargets && torchTargets.size > 0) {
    ctx.fillStyle = 'rgba(249, 115, 22, 0.24)';
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.8)';
    ctx.lineWidth = 1;
    for (const pt of parseTileKeyPoints(torchTargets)) {
      const px = pt.x * tileSize;
      const py = pt.y * tileSize;
      ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
      ctx.strokeRect(px + 2.5, py + 2.5, tileSize - 5, tileSize - 5);
    }
  }

  // 1a-0. Habillage esthétique procédural (mycélium autour des brèches + griffures/impacts/spores)
  // Dessiné sous les marqueurs tactiques et jamais sur une case occupée par une unité ou en flammes.
  const visibleTiles =
    state.started && state.salvagers.some((m) => m.alive)
      ? selectSquadVisibleTiles(state)
      : null;
  const activeEntryKeys = new Set(state.entryPoints.map((ep) => `${ep.x},${ep.y}`));
  const sealedEntryKeys = getSealedEntryKeySet(state);

  const entryInfestation = getCachedEntryInfestation(state);
  drawEntryInfestationAround(ctx, entryInfestation, tileSize, state.fireTiles, state.blackBoxPos);
  const disabledEntries: { entry: (typeof entryInfestation.entries)[number]; salvagerOnEntry: boolean }[] = [];
  const sealedEntries: { entry: (typeof entryInfestation.entries)[number]; salvagerOnEntry: boolean }[] = [];
  for (const entry of entryInfestation.entries) {
    const key = `${entry.x},${entry.y}`;
    if (state.fireTiles[key]) continue;
    const salvagerOnEntry = state.salvagers.some((m) => m.alive && m.x === entry.x && m.y === entry.y);
    if (sealedEntryKeys.has(key)) {
      drawSealedEntryVisual(ctx, entry, tileSize, cleanMode);
      sealedEntries.push({ entry, salvagerOnEntry });
      continue;
    }
    const isDisabled =
      !activeEntryKeys.has(key) || (visibleTiles !== null && visibleTiles.has(key));
    if (isDisabled) {
      disabledEntries.push({ entry, salvagerOnEntry });
    } else {
      drawEntryTileVisual(ctx, entry, tileSize, now, reducedMotion, false);
    }
  }

  const decals = getCachedBoardDecals(state);
  for (const decal of decals) {
    if (isOccupied(state, decal.x, decal.y)) continue;
    if (state.fireTiles[`${decal.x},${decal.y}`]) continue;
    if (state.blackBoxPos && state.blackBoxPos.x === decal.x && state.blackBoxPos.y === decal.y) continue;
    if (state.loot?.some((item) => item.x === decal.x && item.y === decal.y)) continue;
    drawBoardDecal(ctx, decal, tileSize);
  }

  // 1a-0b. Décals persistants de combat (éclaboussures, rebonds, explosions murales, corps)
  // Dessinés via un calque persistant hors-écran avant le brouillard, les marqueurs et les unités.
  const rawKillDecals = overlay?.visuals?.killDecals;
  if (rawKillDecals && rawKillDecals.length > 0) {
    const visibleKillDecals = reducedMotion
      ? rawKillDecals
      : rawKillDecals.filter((d) => d.appearAt === undefined || d.appearAt <= now);
    drawPersistentKillDecalsLayer(
      ctx,
      canvasWidth,
      canvasHeight,
      state,
      visibleKillDecals,
      tileSize,
      dpr,
    );
  }

  // 1a-1. Brouillard tactique : assombrir fortement les cases hors champ de vision des Ferrailleurs
  // afin de mettre nettement en évidence les cases vues par au moins un membre de l'équipe.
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
          ctx.fillStyle = BOARD_FOG_OVERLAY;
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

  // 1a-2. Bordure périmétrique franche et contrastée (au-dessus du brouillard, sous portes et unités)
  drawBoardPerimeter(ctx, state, tileSize);

  // Dessiner les yeux brillants dans le noir par-dessus l'assombrissement pour les brèches désactivées,
  // et ré-afficher les barricades des brèches scellées pour les garder lisibles même hors LoS ou en mode épuré
  for (const { entry, salvagerOnEntry } of disabledEntries) {
    if (!salvagerOnEntry) {
      drawEntryTileVisual(ctx, entry, tileSize, now, reducedMotion, true);
    }
  }
  for (const { entry, salvagerOnEntry } of sealedEntries) {
    if (!salvagerOnEntry) {
      drawSealedEntryVisual(ctx, entry, tileSize, cleanMode);
    }
  }

  // 1a. Aperçu discret de l'arc de tir frontal 90° du Ferrailleur sélectionné (masqué en mode épuré)
  if (!cleanMode && isSalvagerActive && !state.targetMode && !selSalvager.jammed && !selSalvager.overwatch) {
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
  for (const m of state.salvagers) {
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

  // 1c. Portées d'action des Blips et des Sporulés (vert fongique + survol dédié)
  const hoveredSpored =
    state.started && overlay?.hoverTile
      ? state.spored.find(
          (s) => s.alive && s.x === overlay.hoverTile!.x && s.y === overlay.hoverTile!.y,
        ) ?? null
      : null;

  if (state.showEnemyRange && state.started && !cleanMode) {
    const { blipPoints, sporedPoints } = getThreatPoints(threats);
    ctx.save();
    for (const pt of blipPoints) {
      const px = pt.x * tileSize;
      const py = pt.y * tileSize;
      ctx.fillStyle = 'rgba(101, 163, 13, 0.09)';
      ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
      ctx.strokeStyle = 'rgba(132, 204, 22, 0.30)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(px + 2.5, py + 2.5, tileSize - 5, tileSize - 5);
      ctx.setLineDash([]);
    }

    const baseFillAlpha = hoveredSpored ? 0.11 : 0.22;
    const baseStrokeAlpha = hoveredSpored ? 0.3 : 0.56;
    for (const pt of sporedPoints) {
      const px = pt.x * tileSize;
      const py = pt.y * tileSize;
      ctx.fillStyle = `rgba(132, 204, 22, ${baseFillAlpha})`;
      ctx.fillRect(px + 1.5, py + 1.5, tileSize - 3, tileSize - 3);
      ctx.strokeStyle = `rgba(163, 230, 53, ${baseStrokeAlpha})`;
      ctx.lineWidth = hoveredSpored ? 1 : 1.3;
      ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
    }
    ctx.restore();
  }

  // Mise en valeur dédiée de la zone d'action du Sporulé survolé (mémoïsée)
  if (hoveredSpored) {
    const hoverReach = getMemoizedHoverReach(state, hoveredSpored);
    const hoverPulse = reducedMotion ? 0.36 : 0.31 + 0.09 * Math.sin(now / 180);

    ctx.save();
    for (const pt of hoverReach.tiles) {
      const px = pt.x * tileSize;
      const py = pt.y * tileSize;
      ctx.fillStyle = `rgba(132, 204, 22, ${hoverPulse})`;
      ctx.fillRect(px + 1.5, py + 1.5, tileSize - 3, tileSize - 3);
      ctx.strokeStyle = 'rgba(190, 242, 100, 0.92)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
    }

    // Surbrillance de la case du Sporulé survolé
    const hx = hoveredSpored.x * tileSize;
    const hy = hoveredSpored.y * tileSize;
    ctx.fillStyle = 'rgba(163, 230, 53, 0.24)';
    ctx.fillRect(hx + 1.5, hy + 1.5, tileSize - 3, tileSize - 3);
    ctx.strokeStyle = '#bef264';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(hx + 2, hy + 2, tileSize - 4, tileSize - 4);

    // Mise en évidence des Ferrailleurs menacés par ce Sporulé
    for (const mId of hoverReach.threatenedSalvagerIds) {
      const m = state.salvagers.find((u) => u.alive && u.id === mId);
      if (!m) continue;
      const mx = m.x * tileSize;
      const my = m.y * tileSize;
      ctx.strokeStyle = '#84cc16';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(mx + 2, my + 2, tileSize - 4, tileSize - 4);
    }
    ctx.restore();
  }

  // 1d. Prévisualisation de la section embrasée par le Chalumeau Purgeur au survol
  if (
    state.targetMode === 'TORCH' &&
    selSalvager &&
    overlay?.hoverTile &&
    inBounds(state, overlay.hoverTile.x, overlay.hoverTile.y) &&
    state.grid[overlay.hoverTile.y][overlay.hoverTile.x] !== 0 &&
    !sameSection(state, selSalvager.x, selSalvager.y, overlay.hoverTile.x, overlay.hoverTile.y) &&
    hasLineOfSight(
      state,
      selSalvager.x,
      selSalvager.y,
      selSalvager.dir,
      overlay.hoverTile.x,
      overlay.hoverTile.y,
      weaponRange(getRangedWeapon(selSalvager)),
    )
  ) {
    const blastTiles = getTorchBlastTiles(state, overlay.hoverTile.x, overlay.hoverTile.y);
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

  // 3. Étiquette / contour permanent des objectifs (PURGE multi-secteurs, DEFEND HOLD_ZONE, REACH_EXIT, ASSASSINATION)
  if (state.mission.winType === 'PURGE_ROOM') {
    drawInfestedSectorsOverlay(ctx, state, tileSize, now, reducedMotion);
  } else if (state.mission.winType === 'REACH_EXIT') {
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
    ctx.fillText('OBJECTIF', (labelX + 0.5) * tileSize, (labelY + 0.5) * tileSize);
  } else if (state.mission.winType === 'DEFEND') {
    drawHoldZoneOverlay(ctx, state, canvasWidth, canvasHeight, tileSize, now, reducedMotion);
  } else if (state.mission.winType === 'ASSASSINATION' && state.mission.bossRoomTiles?.length) {
    let sumX = 0;
    let sumY = 0;
    for (const pt of state.mission.bossRoomTiles) {
      sumX += pt.x;
      sumY += pt.y;
    }
    const cx = (sumX / state.mission.bossRoomTiles.length + 0.5) * tileSize;
    const cy = (sumY / state.mission.bossRoomTiles.length + 0.5) * tileSize;
    ctx.fillStyle = 'rgba(248, 113, 113, 0.72)';
    ctx.font = `bold ${Math.max(8, Math.floor(tileSize * 0.26))}px Orbitron`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ANTRE ALPHA', cx, cy);
  }

  // 4. Zone d'extraction (toujours visible hors tutoriel) + balise au sol
  const boxFocus = getBoxRetrievalFocus(state);
  const alwaysExtractionZone =
    !state.mission.isTutorial && state.mission.winType !== 'REACH_EXIT'
      ? getEffectiveExtractionZone(state)
      : [];
  const extractionZoneToDraw =
    boxFocus.kind !== 'NONE' && boxFocus.extractionZone.length > 0
      ? boxFocus.extractionZone
      : alwaysExtractionZone;
  if (extractionZoneToDraw.length > 0) {
    const extractionActive =
      boxFocus.kind === 'DELIVER_BOX' ||
      Boolean(state.objectiveComplete) ||
      Boolean(state.objectiveImpossible);
    const extractionLabel =
      state.mission.winType === 'BOX_RETRIEVAL'
        ? extractionActive
          ? 'DÉPOSER LA BALISE'
          : "ZONE D'EXTRACTION"
        : state.objectiveImpossible
          ? 'REPLI DE SECOURS'
          : extractionActive
            ? 'REPLI EXTRACTION'
            : "ZONE D'EXTRACTION";
    drawExtractionZone(
      ctx,
      extractionZoneToDraw,
      canvasWidth,
      canvasHeight,
      tileSize,
      now,
      reducedMotion,
      extractionActive,
      extractionLabel,
    );
  }
  if (state.mission.isExtractionAtEntry === false) {
    let sx = 0;
    let sy = 0;
    let cnt = 0;
    for (let y = 0; y < state.rows; y++) {
      for (let x = 0; x < state.cols; x++) {
        if (state.grid[y][x] === 4) {
          sx += x;
          sy += y;
          cnt++;
        }
      }
    }
    if (cnt > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.font = `bold ${Math.max(7, Math.floor(tileSize * 0.22))}px Orbitron`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('DÉPLOIEMENT', (sx / cnt + 0.5) * tileSize, (sy / cnt + 0.5) * tileSize);
      ctx.restore();
    }
  }

  if (state.blackBoxPos) {
    const cx = (state.blackBoxPos.x + 0.5) * tileSize;
    const cy = (state.blackBoxPos.y + 0.5) * tileSize;
    ctx.save();
    if (boxFocus.kind === 'PICKUP_BOX') {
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
    ctx.font = `bold ${Math.max(8, Math.floor(tileSize * 0.24))}px Orbitron`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('B-09', cx, cy);
    ctx.restore();
  }

  // 4b. Objets de butin récupérables au sol (caisses métalliques entassées)
  if (state.loot && state.loot.length > 0) {
    for (const item of state.loot) {
      drawLootCrates(ctx, item, tileSize, now, reducedMotion);
    }
  }

  // 5. Surbrillance verte de toutes les cases atteignables avec les PA disponibles (portes incluses)
  if (!state.targetMode) {
    ctx.save();
    for (const opt of reachableTiles) {
      const px = opt.x * tileSize;
      const py = opt.y * tileSize;
      const onFire = opt.crossesFire || Boolean(state.fireTiles[`${opt.x},${opt.y}`]);
      const isHovered =
        overlay?.hoverTile !== null &&
        overlay?.hoverTile !== undefined &&
        overlay.hoverTile.x === opt.x &&
        overlay.hoverTile.y === opt.y;

      ctx.fillStyle = onFire
        ? isHovered
          ? 'rgba(234, 88, 12, 0.44)'
          : 'rgba(234, 88, 12, 0.25)'
        : isHovered
          ? 'rgba(34, 197, 94, 0.34)'
          : 'rgba(34, 197, 94, 0.17)';
      ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);

      ctx.strokeStyle = onFire
        ? isHovered
          ? '#fdba74'
          : '#fb923c'
        : isHovered
          ? '#86efac'
          : 'rgba(74, 222, 128, 0.65)';
      ctx.lineWidth = isHovered ? 2.2 : 1.3;
      ctx.strokeRect(px + 2.5, py + 2.5, tileSize - 5, tileSize - 5);

      if (!cleanMode && tileSize >= 20) {
        const fontSize = Math.max(8, Math.floor(tileSize * 0.24));
        ctx.font = `bold ${fontSize}px Orbitron`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = onFire ? '#fed7aa' : 'rgba(187, 247, 208, 0.9)';
        ctx.fillText(
          onFire ? `${opt.cost}!` : `${opt.cost}`,
          px + tileSize - 4,
          py + tileSize - 3.5,
        );
      }

      if (opt.triggersAutoShot && tileSize >= 18) {
        const mx = px + Math.max(7, tileSize * 0.22);
        const my = py + Math.max(7, tileSize * 0.22);
        const r = Math.max(3, tileSize * 0.11);
        ctx.strokeStyle = '#fbbf24';
        ctx.fillStyle = 'rgba(120, 53, 15, 0.9)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(mx - r * 0.55, my);
        ctx.lineTo(mx + r * 0.55, my);
        ctx.moveTo(mx, my - r * 0.55);
        ctx.lineTo(mx, my + r * 0.55);
        ctx.stroke();
        if ((opt.autoShotCount ?? 1) > 1 && tileSize >= 22) {
          const countFont = Math.max(7, Math.floor(tileSize * 0.2));
          ctx.font = `bold ${countFont}px Orbitron`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#fde68a';
          ctx.fillText(`×${opt.autoShotCount}`, mx + r + 2, my + 0.5);
        }
      }
    }
    ctx.restore();
  }

  // 5b. Prévisualisation du chemin de déplacement (survol ou destination armée)
  if (!state.targetMode && selSalvager && overlay?.movePreview) {
    drawMovePreviewPath(ctx, state, selSalvager, overlay.movePreview, tileSize, now, reducedMotion, cleanMode);
  }

  // 5c. Surbrillance discrète de la case survolée (desktop)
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

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function drawSingleMetalCrate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  topH: number,
  stripeColor: string,
  bright = false,
): void {
  // Face supérieure (couvercle métallique incliné)
  ctx.fillStyle = bright ? '#94a3b8' : '#64748b';
  ctx.beginPath();
  ctx.moveTo(x + 1, y);
  ctx.lineTo(x + w - 1, y);
  ctx.lineTo(x + w, y + topH);
  ctx.lineTo(x, y + topH);
  ctx.closePath();
  ctx.fill();

  // Face avant (acier brossé sombre)
  ctx.fillStyle = bright ? '#475569' : '#334155';
  ctx.fillRect(x, y + topH, w, h - topH);

  // Reflet haut et contour sombre
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x + 1, y + 0.5);
  ctx.lineTo(x + w - 1, y + 0.5);
  ctx.stroke();

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y + topH, w, h - topH);

  // Nervures métalliques / croisillon industriel
  const frontY = y + topH;
  const frontH = h - topH;
  if (frontH >= 5) {
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 2, frontY + 2);
    ctx.lineTo(x + w - 2, frontY + frontH - 2);
    ctx.moveTo(x + w - 2, frontY + 2);
    ctx.lineTo(x + 2, frontY + frontH - 2);
    ctx.stroke();
  }

  // Bande de marquage couleur du contenu (ÉCH / REL / CAP)
  const stripeH = Math.max(1.5, Math.min(3, frontH * 0.25));
  ctx.fillStyle = stripeColor;
  ctx.fillRect(x + 2, frontY + frontH * 0.5 - stripeH / 2, Math.max(2, w - 4), stripeH);

  // Rivets d'angle
  if (w >= 8 && frontH >= 5) {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(x + 1.5, frontY + 1.5, 1.2, 1.2);
    ctx.fillRect(x + w - 2.7, frontY + 1.5, 1.2, 1.2);
  }
}

/**
 * Dessine un tas de caisses métalliques industrielles pour représenter un butin au sol,
 * avec bande couleur de catégorie et halo discret de rareté.
 */
function drawLootCrates(
  ctx: CanvasRenderingContext2D,
  item: NonNullable<GameState['loot']>[number],
  tileSize: number,
  now: number,
  reducedMotion: boolean,
): void {
  const def = LOOT_CATALOG[item.kind];
  const rarity = getLootRarity(item);
  const cx = (item.x + 0.5) * tileSize;
  const cy = (item.y + 0.55) * tileSize;
  const cw = Math.max(7, tileSize * 0.34);
  const ch = Math.max(6, tileSize * 0.28);
  const topH = Math.max(2, ch * 0.26);

  ctx.save();

  // Halo discret de rareté sous l'empilement
  if (rarity !== 'BASIC') {
    const pulse = reducedMotion ? 0.55 : 0.4 + 0.25 * Math.sin(now / 360);
    ctx.strokeStyle = RARITY_DEFS[rarity].color;
    ctx.globalAlpha = pulse;
    ctx.lineWidth = rarity === 'LEGENDARY' ? 2.2 : 1.5;
    ctx.beginPath();
    roundRectPath(ctx, cx - tileSize * 0.38, cy - tileSize * 0.34, tileSize * 0.76, tileSize * 0.66, 4);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Ombre portée au sol
  ctx.fillStyle = 'rgba(2, 6, 23, 0.58)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + ch * 0.85, tileSize * 0.34, tileSize * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Caisse arrière gauche (base)
  drawSingleMetalCrate(ctx, cx - cw * 0.92, cy - ch * 0.18, cw, ch, topH, def.color, false);
  // Caisse avant droite (base)
  drawSingleMetalCrate(ctx, cx + cw * 0.02, cy - ch * 0.04, cw, ch, topH, def.color, false);
  // Caisse supérieure empilée par-dessus
  drawSingleMetalCrate(ctx, cx - cw * 0.46, cy - ch * 0.96, cw * 0.96, ch * 0.95, topH, def.accentColor, true);

  ctx.restore();
}

/**
 * Dessine les petites pastilles cliquables au-dessus des portes à portée et des caisses de butin
 * ramassables, en surcouche finale pour rester lisibles et cliquables à tout moment.
 */
export function drawActionPills(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tileSize: number,
  now: number,
  reducedMotion: boolean,
  overlay?: RenderUiOverlay,
): void {
  const selSalvager = getSelectedSalvager(state);
  if (!selSalvager || !canSalvagerAct(state) || state.targetMode || state.placement) return;

  const pulse = reducedMotion ? 0.85 : 0.7 + 0.3 * Math.sin(now / 260);
  const actionableDoors = getActionableDoorsForSalvager(state, selSalvager);
  const hideDoorPills = Boolean(overlay?.doorPickerOpen && actionableDoors.length > 1);

  if (!hideDoorPills) {
    for (const d of actionableDoors) {
      const cx = d.edgeCenter.x * tileSize;
      const cy = d.edgeCenter.y * tileSize;
      const isClosed = !d.door.open;
      const isHovered = overlay?.hoveredDoorKey === d.key;
      const r = isClosed
        ? Math.max(7.5, Math.min(13, tileSize * 0.24))
        : Math.max(6, Math.min(10.5, tileSize * 0.19));

      ctx.save();
      if (isClosed) {
        ctx.shadowColor = isHovered ? '#fde047' : '#22d3ee';
        ctx.shadowBlur = isHovered ? 10 : 6 * pulse;
      }
      ctx.fillStyle = isClosed
        ? isHovered
          ? '#0e7490'
          : '#083344'
        : isHovered
          ? '#1e293b'
          : 'rgba(15, 23, 42, 0.9)';
      ctx.strokeStyle = isHovered ? '#fde047' : isClosed ? '#22d3ee' : '#64748b';
      ctx.lineWidth = isHovered ? 2.2 : isClosed ? 1.8 : 1.3;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Glyphe porte : deux vantaux qui s'ouvrent (<|>) si fermée, qui se referment (>|<) si ouverte
      ctx.strokeStyle = isHovered ? '#fef08a' : isClosed ? '#ecfeff' : '#cbd5e1';
      ctx.lineWidth = Math.max(1.3, r * 0.17);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const aw = r * 0.42;
      const ah = r * 0.32;
      if (isClosed) {
        ctx.beginPath();
        // Flèche gauche <-
        ctx.moveTo(cx - aw * 0.25, cy);
        ctx.lineTo(cx - aw, cy);
        ctx.moveTo(cx - aw * 0.55, cy - ah);
        ctx.lineTo(cx - aw, cy);
        ctx.lineTo(cx - aw * 0.55, cy + ah);
        // Flèche droite ->
        ctx.moveTo(cx + aw * 0.25, cy);
        ctx.lineTo(cx + aw, cy);
        ctx.moveTo(cx + aw * 0.55, cy - ah);
        ctx.lineTo(cx + aw, cy);
        ctx.lineTo(cx + aw * 0.55, cy + ah);
        ctx.stroke();
      } else {
        ctx.beginPath();
        // Flèche gauche ->|
        ctx.moveTo(cx - aw, cy);
        ctx.lineTo(cx - aw * 0.25, cy);
        ctx.moveTo(cx - aw * 0.6, cy - ah);
        ctx.lineTo(cx - aw * 0.25, cy);
        ctx.lineTo(cx - aw * 0.6, cy + ah);
        // Flèche droite |<-
        ctx.moveTo(cx + aw, cy);
        ctx.lineTo(cx + aw * 0.25, cy);
        ctx.moveTo(cx + aw * 0.6, cy - ah);
        ctx.lineTo(cx + aw * 0.25, cy);
        ctx.lineTo(cx + aw * 0.6, cy + ah);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Pastilles cliquables sur les caisses de butin à portée
  const actionableLoot = getActionableLootForSalvager(state, selSalvager);
  for (const item of actionableLoot) {
    const def = LOOT_CATALOG[item.kind];
    const pos = getLootPillPosition(state, item);
    const cx = pos.x * tileSize;
    const cy = pos.y * tileSize;
    const isHovered = overlay?.hoveredLootId === item.id;
    const fontSize = Math.max(7, Math.floor(tileSize * 0.22));
    const showCost = tileSize >= 26;
    const label = showCost ? '↑ 1 PA' : '↑';

    ctx.save();
    ctx.font = `bold ${fontSize}px Orbitron`;
    const pillW = showCost ? Math.max(24, ctx.measureText(label).width + 9) : Math.max(14, tileSize * 0.34);
    const pillH = Math.max(12, fontSize + 5);
    ctx.shadowColor = isHovered ? '#fde047' : def.color;
    ctx.shadowBlur = isHovered ? 10 : 5 * pulse;
    ctx.fillStyle = isHovered ? '#065f46' : 'rgba(5, 46, 22, 0.94)';
    ctx.strokeStyle = isHovered ? '#fde047' : def.color;
    ctx.lineWidth = isHovered ? 2 : 1.5;
    ctx.beginPath();
    roundRectPath(ctx, cx - pillW / 2, cy - pillH / 2, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.fillStyle = isHovered ? '#fef08a' : '#ecfdf5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 0.5);
    ctx.restore();
  }

  // Pastilles cliquables sur les brèches scellables à portée (mission SECURE ou toute brèche à portée)
  const sealableEntries = getSealableEntriesForSalvager(state, selSalvager);
  for (const ep of sealableEntries) {
    const pos = getEntryPillPosition(state, ep);
    const cx = pos.x * tileSize;
    const cy = pos.y * tileSize;
    const key = `${ep.x},${ep.y}`;
    const isHovered = overlay?.hoveredEntryKey === key;
    const fontSize = Math.max(7, Math.floor(tileSize * 0.21));
    const showCost = tileSize >= 26;
    const label = showCost ? `🔒 ${RULES.salvagerCosts.sealSpawn} PA` : '🔒';

    ctx.save();
    ctx.font = `bold ${fontSize}px Orbitron`;
    const pillW = showCost ? Math.max(28, ctx.measureText(label).width + 9) : Math.max(14, tileSize * 0.34);
    const pillH = Math.max(12, fontSize + 5);
    ctx.shadowColor = isHovered ? '#fde047' : '#38bdf8';
    ctx.shadowBlur = isHovered ? 10 : 5 * pulse;
    ctx.fillStyle = isHovered ? '#0369a1' : 'rgba(7, 89, 133, 0.94)';
    ctx.strokeStyle = isHovered ? '#fde047' : '#38bdf8';
    ctx.lineWidth = isHovered ? 2 : 1.5;
    ctx.beginPath();
    roundRectPath(ctx, cx - pillW / 2, cy - pillH / 2, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.fillStyle = isHovered ? '#fef08a' : '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 0.5);
    ctx.restore();
  }
}

function drawMovePreviewPath(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  salvager: { x: number; y: number },
  movePreview: RenderMovePreview,
  tileSize: number,
  now: number,
  reducedMotion: boolean,
  cleanMode: boolean,
): void {
  const { preview, armed } = movePreview;
  const tiles = preview.tiles.length > 0 ? preview.tiles : [preview.target];
  const valid = preview.possible;
  const pulse = reducedMotion ? 0.85 : 0.68 + 0.32 * Math.sin(now / 170);

  ctx.save();

  // Tracé continu du chemin case par case
  if (preview.tiles.length > 0) {
    ctx.beginPath();
    ctx.moveTo((salvager.x + 0.5) * tileSize, (salvager.y + 0.5) * tileSize);
    for (const pt of preview.tiles) {
      ctx.lineTo((pt.x + 0.5) * tileSize, (pt.y + 0.5) * tileSize);
    }
    ctx.strokeStyle = valid
      ? armed
        ? `rgba(74, 222, 128, ${0.85 * pulse})`
        : 'rgba(74, 222, 128, 0.78)'
      : 'rgba(248, 113, 113, 0.78)';
    ctx.lineWidth = armed ? 3 : 2.2;
    ctx.setLineDash([5, 4]);
    ctx.lineDashOffset = reducedMotion ? 0 : -(now / 45);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Surbrillance de chaque case traversée
  for (let i = 0; i < tiles.length; i++) {
    const pt = tiles[i];
    if (!inBounds(state, pt.x, pt.y)) continue;
    const isDest = pt.x === preview.target.x && pt.y === preview.target.y;
    const onFire = Boolean(state.fireTiles[`${pt.x},${pt.y}`]);
    const px = pt.x * tileSize;
    const py = pt.y * tileSize;

    if (valid) {
      ctx.fillStyle = onFire
        ? 'rgba(249, 115, 22, 0.34)'
        : isDest && armed
          ? `rgba(34, 197, 94, ${0.36 * pulse})`
          : isDest
            ? 'rgba(74, 222, 128, 0.30)'
            : 'rgba(74, 222, 128, 0.16)';
      ctx.strokeStyle = onFire ? '#fb923c' : isDest && armed ? '#bbf7d0' : '#4ade80';
    } else {
      ctx.fillStyle = isDest ? 'rgba(239, 68, 68, 0.32)' : 'rgba(239, 68, 68, 0.16)';
      ctx.strokeStyle = '#ef4444';
    }

    ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
    ctx.lineWidth = isDest ? (armed ? 2.8 : 2.2) : 1.4;
    ctx.strokeRect(px + 2.5, py + 2.5, tileSize - 5, tileSize - 5);
  }

  // Annonce des tirs automatiques : lignes de visée depuis chaque pas déclencheur + réticule sur la cible
  if (valid && preview.autoShots.length > 0) {
    const first = preview.autoShots[0];
    for (const shot of preview.autoShots) {
      const fx = (shot.from.x + 0.5) * tileSize;
      const fy = (shot.from.y + 0.5) * tileSize;
      const tx = (shot.targetPos.x + 0.5) * tileSize;
      const ty = (shot.targetPos.y + 0.5) * tileSize;

      // Ligne de tir ambrée entre le pas de déclenchement et la cible
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(tx, ty);
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.85 * pulse})`;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = reducedMotion ? 0 : -(now / 35);
      ctx.stroke();
      ctx.setLineDash([]);

      // Marqueur sur chaque case de déclenchement du tir si distincte de la destination
      if (shot.from.x !== preview.target.x || shot.from.y !== preview.target.y) {
        const fr = Math.max(4, tileSize * 0.16);
        ctx.fillStyle = 'rgba(120, 53, 15, 0.94)';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(fx, fy, fr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    const tx = (first.targetPos.x + 0.5) * tileSize;
    const ty = (first.targetPos.y + 0.5) * tileSize;

    // Réticule de visée sur l'ennemi ciblé
    const rr = Math.max(8, tileSize * 0.34);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tx - rr * 1.25, ty);
    ctx.lineTo(tx - rr * 0.5, ty);
    ctx.moveTo(tx + rr * 0.5, ty);
    ctx.lineTo(tx + rr * 1.25, ty);
    ctx.moveTo(tx, ty - rr * 1.25);
    ctx.lineTo(tx, ty - rr * 0.5);
    ctx.moveTo(tx, ty + rr * 0.5);
    ctx.lineTo(tx, ty + rr * 1.25);
    ctx.stroke();

    if (tileSize >= 20) {
      const tag =
        preview.autoShotCount > 1
          ? `🎯×${preview.autoShotCount} (${first.hitThreshold}%)`
          : `🎯 ${first.hitThreshold}%`;
      const fSize = Math.max(8, Math.floor(tileSize * 0.24));
      ctx.font = `bold ${fSize}px Orbitron`;
      const tagW = ctx.measureText(tag).width + 8;
      const tagH = fSize + 5;
      const tagY = Math.max(tagH / 2 + 2, ty - rr - tagH * 0.6);
      ctx.fillStyle = 'rgba(69, 26, 3, 0.94)';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      roundRectPath(ctx, tx - tagW / 2, tagY - tagH / 2, tagW, tagH, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, tx, tagY + 0.5);
    }
  }

  // Pastille coût en PA ou refus sur la case de destination
  if (!cleanMode && tileSize >= 18 && inBounds(state, preview.target.x, preview.target.y)) {
    const cx = (preview.target.x + 0.5) * tileSize;
    const cy = (preview.target.y + 0.5) * tileSize;
    const baseLabel = valid
      ? preview.crossesFire
        ? `${preview.cost}!`
        : `${preview.cost} PA`
      : preview.cost !== null
        ? `${preview.cost} PA`
        : '✕';
    const label =
      valid && preview.autoShotCount > 0
        ? `${baseLabel} · 🎯×${preview.autoShotCount}`
        : baseLabel;
    const fontSize = Math.max(8, Math.floor(tileSize * 0.28));
    ctx.font = `bold ${fontSize}px Orbitron`;
    const tw = ctx.measureText(label).width + 8;
    const th = fontSize + 5;
    ctx.fillStyle = valid ? 'rgba(5, 46, 22, 0.92)' : 'rgba(69, 10, 10, 0.92)';
    ctx.strokeStyle = valid ? (preview.autoShot ? '#fbbf24' : '#4ade80') : '#f87171';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2, cy - th / 2, tw, th, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = valid ? '#dcfce7' : '#fee2e2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 0.5);
  }

  ctx.restore();
}

/**
 * Met en valeur la zone d'extraction / dépôt d'un contrat `BOX_RETRIEVAL` :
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
  customLabel?: string,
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
  const label = customLabel ?? (active ? 'DÉPOSER LA BALISE' : "ZONE D'EXTRACTION");
  const fontSize = Math.max(8, Math.min(12, Math.floor(tileSize * 0.28)));
  ctx.font = `bold ${fontSize}px Orbitron`;
  const textWidth =
    typeof ctx.measureText === 'function'
      ? ctx.measureText(label).width
      : label.length * fontSize * 0.62;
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

/**
 * Trace le contour extérieur d'un ensemble de cases sans encombrer l'intérieur.
 */
function traceZonePerimeter(
  ctx: CanvasRenderingContext2D,
  zone: readonly Point[],
  tileSize: number,
  inset = 2,
): { minX: number; maxX: number; minY: number; maxY: number } {
  const zoneSet = new Set(zone.map((p) => `${p.x},${p.y}`));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  ctx.beginPath();
  for (const p of zone) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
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
  return { minX, maxX, minY, maxY };
}

/**
 * Rendu permanent (visible hors LoS et en mode épuré) des 1 à 3 secteurs infestés de `PURGE_ROOM`
 * avec distinction nette purgé / non purgé.
 */
function drawInfestedSectorsOverlay(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tileSize: number,
  now: number,
  reducedMotion: boolean,
): void {
  const sectors = getEffectiveInfestedSectors(state);
  if (sectors.length === 0) return;
  const purgedSet = new Set(state.purgedSectors ?? []);
  const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(now / 280);
  const multiNamed = Boolean(state.mission.infestedSectors && state.mission.infestedSectors.length > 0);

  ctx.save();
  for (let i = 0; i < sectors.length; i++) {
    const sec = sectors[i];
    const isPurged = purgedSet.has(sec.id);

    ctx.fillStyle = isPurged
      ? 'rgba(16, 185, 129, 0.11)'
      : `rgba(245, 158, 11, ${(0.08 + pulse * 0.08).toFixed(3)})`;
    for (const p of sec.tiles) {
      ctx.fillRect(p.x * tileSize + 1.5, p.y * tileSize + 1.5, tileSize - 3, tileSize - 3);
    }

    traceZonePerimeter(ctx, sec.tiles, tileSize, 2);
    if (isPurged) {
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.82)';
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
    } else {
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = reducedMotion ? 4 : 5 + pulse * 4;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = reducedMotion ? 0 : -(now / 42);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;

    const cx = (sec.center.x + 0.5) * tileSize;
    const cy = (sec.center.y + 0.5) * tileSize;
    const shortTag = !multiNamed
      ? isPurged
        ? 'PURGÉ ✓'
        : 'PURGE'
      : sectors.length === 1
        ? isPurged
          ? 'PURGÉ ✓'
          : 'PURGE'
        : isPurged
          ? `S${i + 1} ✓`
          : `S${i + 1}`;

    const fontSize = Math.max(8, Math.min(11, Math.floor(tileSize * 0.28)));
    ctx.font = `bold ${fontSize}px Orbitron`;
    const padX = 5;
    const textWidth =
      typeof ctx.measureText === 'function'
        ? ctx.measureText(shortTag).width
        : shortTag.length * fontSize * 0.62;
    const pillW = textWidth + padX * 2;
    const pillH = fontSize + 5;

    ctx.fillStyle = isPurged ? 'rgba(6, 78, 59, 0.9)' : 'rgba(69, 26, 3, 0.9)';
    ctx.strokeStyle = isPurged ? '#34d399' : '#fbbf24';
    ctx.lineWidth = 1.3;
    ctx.fillRect(cx - pillW / 2, cy - pillH / 2, pillW, pillH);
    ctx.strokeRect(cx - pillW / 2, cy - pillH / 2, pillW, pillH);

    ctx.fillStyle = isPurged ? '#a7f3d0' : '#fde68a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shortTag, cx, cy + 0.5);
  }
  ctx.restore();
}

/**
 * Rendu permanent (visible hors LoS et en mode épuré) de la `HOLD_ZONE` (`DEFEND`) :
 * indique en temps réel si la zone est tenue, vide avec risque de RAZ, ou déjà accomplie.
 */
function drawHoldZoneOverlay(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  canvasWidth: number,
  canvasHeight: number,
  tileSize: number,
  now: number,
  reducedMotion: boolean,
): void {
  const zone = getEffectiveHoldZone(state);
  if (zone.length === 0) return;

  const complete = Boolean(state.objectiveComplete);
  const occupied = isHoldZoneOccupied(state);
  const held = state.holdTurns ?? 0;
  const target = Math.max(1, state.mission.winTarget);
  const dangerEmpty = !complete && held > 0 && !occupied;
  const holding = !complete && occupied;
  const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(now / 220);

  let fillStyle: string;
  let strokeStyle: string;
  let shadowColor: string;
  let pillBg: string;
  let pillText: string;
  let label: string;

  if (complete) {
    fillStyle = 'rgba(16, 185, 129, 0.12)';
    strokeStyle = '#34d399';
    shadowColor = '#10b981';
    pillBg = 'rgba(6, 78, 59, 0.92)';
    pillText = '#a7f3d0';
    label = '✓ ZONE TENUE — EXTRACTION';
  } else if (dangerEmpty) {
    fillStyle = `rgba(239, 68, 68, ${(0.14 + pulse * 0.14).toFixed(3)})`;
    strokeStyle = '#f87171';
    shadowColor = '#ef4444';
    pillBg = 'rgba(127, 29, 29, 0.95)';
    pillText = '#fecaca';
    label = `⚠ ZONE VIDE · RAZ ${held}/${target}`;
  } else if (holding) {
    fillStyle = `rgba(56, 189, 248, ${(0.12 + pulse * 0.08).toFixed(3)})`;
    strokeStyle = '#38bdf8';
    shadowColor = '#0ea5e9';
    pillBg = 'rgba(8, 47, 73, 0.92)';
    pillText = '#bae6fd';
    label = `🛡 TENUE · ${held}/${target}`;
  } else {
    fillStyle = 'rgba(245, 158, 11, 0.10)';
    strokeStyle = '#fbbf24';
    shadowColor = '#f59e0b';
    pillBg = 'rgba(69, 26, 3, 0.9)';
    pillText = '#fde68a';
    label = `🏰 TENIR ZONE · 0/${target}`;
  }

  ctx.save();
  ctx.fillStyle = fillStyle;
  for (const p of zone) {
    ctx.fillRect(p.x * tileSize + 1.5, p.y * tileSize + 1.5, tileSize - 3, tileSize - 3);
  }

  const { minX, maxX, minY, maxY } = traceZonePerimeter(ctx, zone, tileSize, 2);
  ctx.shadowColor = shadowColor;
  ctx.shadowBlur = reducedMotion ? 4 : complete ? 5 : 6 + pulse * 5;
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = dangerEmpty || holding ? 2.6 : 2.1;
  ctx.setLineDash(complete ? [] : [7, 4]);
  if (!complete && !reducedMotion) {
    ctx.lineDashOffset = -(now / (dangerEmpty ? 28 : 40));
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;

  const fontSize = Math.max(8, Math.min(12, Math.floor(tileSize * 0.27)));
  ctx.font = `bold ${fontSize}px Orbitron`;
  const padX = 6;
  const labelWidth =
    typeof ctx.measureText === 'function'
      ? ctx.measureText(label).width
      : label.length * fontSize * 0.62;
  const pillW = labelWidth + padX * 2;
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

  ctx.fillStyle = pillBg;
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 1.4;
  ctx.fillRect(pillX, pillY, pillW, pillH);
  ctx.strokeRect(pillX, pillY, pillW, pillH);

  ctx.fillStyle = pillText;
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
 * Marqueurs tactiques : Barrières CEM, échelles,
 * Échos en réserve aux brèches, placement des Sporulés révélés et ciblage CEM.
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

  // Barrières CEM : champ cyan hachuré, infranchissable et opaque.
  for (const pt of getBarrierPoints(state.barrierTiles)) {
    const bx = pt.x;
    const by = pt.y;
    outlineTile(ctx, bx, by, tileSize, `rgba(34, 211, 238, ${pulse})`, '#a5f3fc');
    ctx.strokeStyle = 'rgba(207, 250, 254, 0.7)';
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
    ctx.fillStyle = locked ? '#475569' : '#65a30d';
    ctx.fill();
    ctx.strokeStyle = '#ecfccb';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#f7fee7';
    ctx.font = font(0.26);
    ctx.fillText(`${waiting.length}`, cx, cy + 0.5);
  });

  // Placement des Sporulés révélés (choix du joueur Ferrailleur).
  const placement = state.placement;
  if (placement) {
    for (const c of placement.candidates) {
      outlineTile(ctx, c.x, c.y, tileSize, `rgba(132, 204, 22, ${pulse * 0.7})`, '#bef264');
    }
    outlineTile(ctx, placement.origin.x, placement.origin.y, tileSize, 'rgba(0,0,0,0)', '#84cc16');
  }

  // Ciblage CEM : portée, puis case ou section visée au survol.
  const mode = state.targetMode;
  const cemOp = state.salvagers.find((m) => m.alive && m.role === 'CEM_OP');
  if (cemOp && (mode === 'CEM_BARRIER' || mode === 'CEM_SURGE' || mode === 'CEM_SURGE_SECTION')) {
    const range = mode === 'CEM_BARRIER' ? RULES.cem.barrierRange : RULES.cem.surgeRange;
    for (let y = 0; y < state.rows; y++) {
      for (let x = 0; x < state.cols; x++) {
        if (state.grid[y][x] === 0 || chebyshev(cemOp.x, cemOp.y, x, y) > range) continue;
        const valid =
          mode === 'CEM_BARRIER'
            ? isWalkableTile(state, x, y) && !isOccupied(state, x, y)
            : mode === 'CEM_SURGE'
              ? state.spored.some((s) => s.alive && s.x === x && s.y === y) ||
                state.blips.some((b) => b.alive && b.x === x && b.y === y)
              : true;
        if (!valid) continue;
        ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
        ctx.fillRect(x * tileSize + 2, y * tileSize + 2, tileSize - 4, tileSize - 4);
      }
    }
    const h = overlay?.hoverTile;
    if (h && inBounds(state, h.x, h.y) && chebyshev(cemOp.x, cemOp.y, h.x, h.y) <= range) {
      const tiles = mode === 'CEM_SURGE_SECTION' ? getSectionTiles(state, h.x, h.y) : [h];
      for (const t of tiles) outlineTile(ctx, t.x, t.y, tileSize, 'rgba(34, 211, 238, 0.4)', '#cffafe');
    }
  }
  ctx.restore();
}
