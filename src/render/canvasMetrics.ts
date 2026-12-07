import type { Point } from '../game/types';

/**
 * Plafond du ratio de pixels physiques (devicePixelRatio).
 * Limité à 2 pour garantir une netteté HiDPI/Retina tout en évitant
 * le coût mémoire et fill-rate d'un facteur 3 (×9 pixels au lieu de ×4) sur mobile.
 */
export const MAX_CANVAS_DPR = 2;

/** 3 crans de zoom de référence (vue complète, rapprochée, gros plan) sur carte étroite. */
export const ZOOM_SCALES = [1, 1.4, 1.85] as const;
export type ZoomLevel = 0 | 1 | 2;

/** Largeur visible cible (en nombre de cases) au chargement d'un contrat. */
export const DEFAULT_VISIBLE_COLS = 10;

export interface ZoomPresetConfig {
  /** Échelles multiplicatives croissantes (1 = carte entière). */
  scales: number[];
  /** Indice du cran par défaut dans `scales` (~10 cases de large, ou vue entière si carte <= 10). */
  defaultLevel: number;
}

export function clampZoomLevel(level: number): ZoomLevel {
  if (!Number.isFinite(level)) return 0;
  return Math.min(ZOOM_SCALES.length - 1, Math.max(0, Math.round(level))) as ZoomLevel;
}

export function clampZoomIndex(index: number, count: number): number {
  const max = Math.max(0, Math.trunc(count) - 1);
  if (!Number.isFinite(index)) return 0;
  return Math.min(max, Math.max(0, Math.round(index)));
}

/** Bornes du zoom libre : de la carte entière (1) jusqu'au gros plan, avec de la marge. */
export function freeZoomBounds(presets: ZoomPresetConfig): { min: number; max: number } {
  const top = presets.scales[presets.scales.length - 1] ?? 1;
  return { min: 1, max: Math.max(3, top * 1.6) };
}

/** Borne une échelle de zoom libre (valeur non finie = vue globale). */
export function clampFreeZoom(scale: number, bounds: { min: number; max: number }): number {
  if (!Number.isFinite(scale)) return bounds.min;
  return Math.min(bounds.max, Math.max(bounds.min, scale));
}

/**
 * Calcule l'échelle de zoom visant `targetVisibleCols` cases visibles en largeur
 * (par défaut 10), quel que soit le format de carte ou l'orientation de la vue.
 * Sur une carte de largeur <= `targetVisibleCols`, renvoie 1 (carte entière, sans zoom forcé).
 */
export function computeDefaultZoomScale(
  availWidth: number,
  availHeight: number,
  cols: number,
  rows: number,
  targetVisibleCols = DEFAULT_VISIBLE_COLS,
): number {
  const safeCols = Math.max(1, Math.trunc(cols));
  const safeRows = Math.max(1, Math.trunc(rows));
  const safeAvailW = Math.max(160, Number.isFinite(availWidth) ? availWidth : 160);
  const safeAvailH = Math.max(160, Number.isFinite(availHeight) ? availHeight : 160);
  const safeTarget = Math.max(1, targetVisibleCols);

  if (safeCols <= safeTarget) return 1;

  const baseTileSize = Math.max(
    12,
    Math.floor(Math.min(safeAvailW / safeCols, safeAvailH / safeRows)),
  );
  const desiredTileSize = safeAvailW / safeTarget;
  return Math.max(1, Math.round((desiredTileSize / baseTileSize) * 100) / 100);
}

/**
 * Construit des paliers de zoom cohérents autour du défaut (~10 cases de large),
 * permettant à la fois de dézoomer (voir plus large) et de zoomer (voir plus près).
 */
export function computeZoomPresets(
  availWidth: number,
  availHeight: number,
  cols: number,
  rows: number,
): ZoomPresetConfig {
  const safeCols = Math.max(1, Math.trunc(cols));
  if (safeCols <= DEFAULT_VISIBLE_COLS) {
    return { scales: [...ZOOM_SCALES], defaultLevel: 0 };
  }

  const defaultScale = computeDefaultZoomScale(
    availWidth,
    availHeight,
    safeCols,
    rows,
    DEFAULT_VISIBLE_COLS,
  );
  const scales: number[] = [1];

  if (safeCols > 15) {
    const wideScale = computeDefaultZoomScale(availWidth, availHeight, safeCols, rows, 15);
    if (wideScale > 1.08 && wideScale < defaultScale - 0.15) {
      scales.push(wideScale);
    }
  }

  const defaultLevel = scales.length;
  scales.push(Math.max(scales[scales.length - 1] + 0.1, defaultScale));

  const rawClose = computeDefaultZoomScale(availWidth, availHeight, safeCols, rows, 7);
  const closeScale = Math.max(
    Math.round(scales[defaultLevel] * 1.35 * 100) / 100,
    rawClose,
  );
  scales.push(closeScale);

  return { scales, defaultLevel };
}

export interface CanvasLayoutMetrics {
  tileSize: number;
  dpr: number;
  cssWidth: number;
  cssHeight: number;
  backingWidth: number;
  backingHeight: number;
}

export interface CanvasPointerRect {
  left: number;
  top: number;
  width: number;
  height: number;
  clientLeft?: number;
  clientTop?: number;
  clientWidth?: number;
  clientHeight?: number;
}

/**
 * Normalise et plafonne le `devicePixelRatio` dans `[1, MAX_CANVAS_DPR]`.
 */
export function clampCanvasDpr(devicePixelRatio: number): number {
  if (!Number.isFinite(devicePixelRatio) || devicePixelRatio <= 0) {
    return 1;
  }
  return Math.min(MAX_CANVAS_DPR, Math.max(1, devicePixelRatio));
}

/**
 * Calcule la taille de case, les dimensions CSS logiques et les dimensions
 * physiques du backing store du canvas pour un conteneur et un DPR donnés.
 */
export function computeCanvasLayout(
  availWidth: number,
  availHeight: number,
  cols: number,
  rows: number,
  rawDevicePixelRatio = 1,
  zoomScale = 1,
): CanvasLayoutMetrics {
  const safeCols = Math.max(1, Math.trunc(cols));
  const safeRows = Math.max(1, Math.trunc(rows));
  const safeAvailW = Math.max(160, Number.isFinite(availWidth) ? availWidth : 160);
  const safeAvailH = Math.max(160, Number.isFinite(availHeight) ? availHeight : 160);
  const safeScale = Number.isFinite(zoomScale) && zoomScale > 0 ? zoomScale : 1;

  const baseTileSize = Math.max(
    12,
    Math.floor(Math.min(safeAvailW / safeCols, safeAvailH / safeRows)),
  );
  const tileSize = Math.max(12, Math.floor(baseTileSize * safeScale));
  const dpr = clampCanvasDpr(rawDevicePixelRatio);
  const cssWidth = safeCols * tileSize;
  const cssHeight = safeRows * tileSize;
  const backingWidth = Math.round(cssWidth * dpr);
  const backingHeight = Math.round(cssHeight * dpr);

  return {
    tileSize,
    dpr,
    cssWidth,
    cssHeight,
    backingWidth,
    backingHeight,
  };
}

/**
 * Convertit une coordonnée pointeur (`clientX`, `clientY`) en coordonnées flottantes
 * en unités de case (permet le hit-testing précis sur les arêtes de portes).
 */
export function pointerToTileFloat(
  clientX: number,
  clientY: number,
  rect: CanvasPointerRect,
  cssWidth: number,
  cssHeight: number,
  tileSize: number,
): Point | null {
  if (
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY) ||
    !Number.isFinite(tileSize) ||
    tileSize <= 0 ||
    !Number.isFinite(cssWidth) ||
    cssWidth <= 0 ||
    !Number.isFinite(cssHeight) ||
    cssHeight <= 0
  ) {
    return null;
  }

  const borderLeft = rect.clientLeft ?? 0;
  const borderTop = rect.clientTop ?? 0;
  const contentWidth =
    rect.clientWidth !== undefined && rect.clientWidth > 0
      ? rect.clientWidth
      : Math.max(1, rect.width - borderLeft * 2);
  const contentHeight =
    rect.clientHeight !== undefined && rect.clientHeight > 0
      ? rect.clientHeight
      : Math.max(1, rect.height - borderTop * 2);

  const scaleX = cssWidth / Math.max(1, contentWidth);
  const scaleY = cssHeight / Math.max(1, contentHeight);
  const x = ((clientX - (rect.left + borderLeft)) * scaleX) / tileSize;
  const y = ((clientY - (rect.top + borderTop)) * scaleY) / tileSize;

  return { x, y };
}

/**
 * Convertit une coordonnée pointeur (`clientX`, `clientY`) en coordonnées de case
 * de la grille, indépendamment du DPR du backing store et d'un éventuel
 * redimensionnement CSS ou bordure du `<canvas>`.
 */
export function pointerToTile(
  clientX: number,
  clientY: number,
  rect: CanvasPointerRect,
  cssWidth: number,
  cssHeight: number,
  tileSize: number,
): Point | null {
  const flt = pointerToTileFloat(clientX, clientY, rect, cssWidth, cssHeight, tileSize);
  if (!flt) return null;
  const x = Math.floor(flt.x);
  const y = Math.floor(flt.y);
  return { x: x === 0 ? 0 : x, y: y === 0 ? 0 : y };
}
