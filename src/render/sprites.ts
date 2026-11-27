import type { Direction } from '../game/types';

export type SpriteKind = 'terminator' | 'genestealer';

/** Index d'orientation discret (aligné sur `Direction` : 0=Nord, 1=Est, 2=Sud, 3=Ouest). */
export type SpriteAngleIndex = Direction;

export const SPRITE_ANGLE_COUNT = 4;

export const SPRITE_FILES: Readonly<Record<SpriteKind, string>> = {
  terminator: 'sprites/terminator.svg',
  genestealer: 'sprites/genestealer.svg',
};

export const DEFAULT_SPRITE_RASTER_SIZE = 128;
export const MIN_SPRITE_RASTER_SIZE = 64;
export const MAX_SPRITE_RASTER_SIZE = 256;

/**
 * Facteur de taille du cadre pré-rasterisé dans la case (desktop vs petites cases mobiles).
 * Le cadre pré-rasterisé intégrant déjà une marge périphérique (`1 - SPRITE_SILHOUETTE_FRAME_FILL`)
 * pour l'ombre portée (`feDropShadow`), ce facteur évite une double marge excessive tout en
 * maintenant la destination strictement dans la case (`< 1`, sans débordement).
 */
export const SPRITE_TILE_SCALE = 0.96;
export const MOBILE_TILE_THRESHOLD = 24;
export const MOBILE_SPRITE_TILE_SCALE = 0.97;

/**
 * Bounding box réelle du contenu SVG visible (en unités du viewBox 400×400,
 * contours inclus, hors marges vides et hors halo de `feDropShadow`).
 */
export interface SpriteContentBounds {
  viewBoxSize: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface SpriteFraming {
  /** Facteur d'échelle appliqué au viewBox complet lors de la pré-rasterisation. */
  fitScale: number;
  /** Décalage horizontal normalisé (en fraction de drawDim) centrant la bbox sur le pivot. */
  offsetXRatio: number;
  /** Décalage vertical normalisé (en fraction de drawDim) centrant la bbox sur le pivot. */
  offsetYRatio: number;
  /** Ratio largeur de la silhouette / taille du cadre pré-rasterisé. */
  silhouetteWidthRatio: number;
  /** Ratio hauteur de la silhouette / taille du cadre pré-rasterisé. */
  silhouetteHeightRatio: number;
}

/**
 * Emprises mesurées sur les géométries réelles des SVG sources (viewBox 400×400).
 * - terminator.svg : chargeur bolter x=77 → gantelet x=319.6 (w=242.6), évent dorsal y=106.7 → canons y=337.8 (h=231.1).
 * - genestealer.svg : éperons coudes x=67.1 → x=332.9 (w=265.8), carapace y=101 → griffes centrales y=343 (h=242).
 * Normaliser chaque sprite sur sa propre bbox garantit une taille perçue cohérente entre les deux factions.
 */
export const SPRITE_CONTENT_BOUNDS: Readonly<Record<SpriteKind, SpriteContentBounds>> = {
  terminator: { viewBoxSize: 400, minX: 77, minY: 106.7, maxX: 319.6, maxY: 337.8 },
  genestealer: { viewBoxSize: 400, minX: 67.1, minY: 101, maxX: 332.9, maxY: 343 },
};

/**
 * Part du cadre pré-rasterisé occupée par la plus grande dimension de la silhouette.
 * 0.92 laisse 4 % de marge périphérique dans le cadre pour préserver l'ombre portée
 * (`feDropShadow`) et les lueurs (`power-glow`) sans découpe, tout en maintenant
 * les deux axes visibles dans [80 %, 90 %] de la case (desktop 0.96 × 0.92 = 88,3 %
 * max / 84,1 % Terminator & 80,4 % Genestealer sur l'axe avant/arrière ; mobile
 * 0.97 × 0.92 = 89,2 % max / 85,0 % Terminator & 81,2 % Genestealer).
 */
export const SPRITE_SILHOUETTE_FRAME_FILL = 0.92;

/**
 * Calcule l'échelle et le décalage de centrage à partir de la bounding box réelle
 * du contenu SVG pour qu'elle remplisse `fillRatio` du cadre raster et pivote
 * autour de son centre géométrique.
 */
export function computeSpriteFraming(
  bounds: SpriteContentBounds,
  fillRatio: number = SPRITE_SILHOUETTE_FRAME_FILL,
): SpriteFraming {
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const maxDim = Math.max(width, height);
  if (
    !Number.isFinite(bounds.viewBoxSize) ||
    bounds.viewBoxSize <= 0 ||
    !Number.isFinite(maxDim) ||
    maxDim <= 0 ||
    !Number.isFinite(fillRatio) ||
    fillRatio <= 0
  ) {
    return {
      fitScale: 1,
      offsetXRatio: 0,
      offsetYRatio: 0,
      silhouetteWidthRatio: 1,
      silhouetteHeightRatio: 1,
    };
  }

  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  const fitScale = (bounds.viewBoxSize / maxDim) * fillRatio;
  const rawOffsetX = (bounds.viewBoxSize / 2 - centerX) / bounds.viewBoxSize;
  const rawOffsetY = (bounds.viewBoxSize / 2 - centerY) / bounds.viewBoxSize;

  return {
    fitScale,
    offsetXRatio: rawOffsetX === 0 ? 0 : rawOffsetX,
    offsetYRatio: rawOffsetY === 0 ? 0 : rawOffsetY,
    silhouetteWidthRatio: (width / maxDim) * fillRatio,
    silhouetteHeightRatio: (height / maxDim) * fillRatio,
  };
}

export type RasterizedSpriteFrame = OffscreenCanvas | HTMLCanvasElement;
export type SpriteStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface SpriteDrawRect {
  x: number;
  y: number;
  size: number;
  centerX: number;
  centerY: number;
  margin: number;
}

export interface UnitSpriteStore {
  getFrame(kind: SpriteKind, dir: number): RasterizedSpriteFrame | null;
  getStatus(kind: SpriteKind): SpriteStatus;
}

/**
 * Construit l'URL d'un asset statique en respectant `import.meta.env.BASE_URL`
 * (`/spacehulk/` en production derrière le funnel, `/` en dev).
 */
export function buildSpriteUrl(
  relativePath: string,
  baseUrl: string = import.meta.env?.BASE_URL ?? '/',
): string {
  const safeBase = baseUrl || '/';
  const normalizedBase = safeBase.endsWith('/') ? safeBase : `${safeBase}/`;
  const normalizedPath = relativePath.replace(/^\/+/, '');
  return `${normalizedBase}${normalizedPath}`;
}

/**
 * Convertit une orientation quelconque en index d'angle [0..3] (0=N, 1=E, 2=S, 3=O).
 * Gère les valeurs négatives, hors bornes et non finies sans jamais produire `-0`.
 */
export function orientationToAngleIndex(dir: number): SpriteAngleIndex {
  if (!Number.isFinite(dir)) return 0;
  const truncated = Math.trunc(dir);
  const idx = ((truncated % SPRITE_ANGLE_COUNT) + SPRITE_ANGLE_COUNT) % SPRITE_ANGLE_COUNT;
  return (idx === 0 ? 0 : idx) as SpriteAngleIndex;
}

/**
 * Angle de rotation canvas (radians, sens horaire) pour passer d'un SVG
 * nativement orienté vers le Sud (`dir = 2`) vers l'orientation cible.
 */
export function angleIndexToSvgRotationRad(index: SpriteAngleIndex): number {
  const rad = (index - 2) * (Math.PI / 2);
  return rad === 0 ? 0 : rad;
}

/** Ramène un écart d'angle en radians dans l'intervalle (-π, π]. */
export function normalizeAngleDelta(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  let delta = rad;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta <= -Math.PI) delta += Math.PI * 2;
  return delta === 0 ? 0 : delta;
}

/**
 * Calcule la résolution de pré-rasterisation (en pixels, par paliers de 32px)
 * adaptée à la taille de case et à la densité d'écran.
 */
export function computeRasterSize(tileSize: number, devicePixelRatio = 1): number {
  if (!Number.isFinite(tileSize) || tileSize <= 0) {
    return DEFAULT_SPRITE_RASTER_SIZE;
  }
  const safeDpr =
    Number.isFinite(devicePixelRatio) && devicePixelRatio > 0
      ? Math.min(3, Math.max(1, devicePixelRatio))
      : 1;
  // Suréchantillonnage ×1.5 minimum pour préserver la netteté des contours et filtres
  const raw = Math.ceil(tileSize * Math.max(1.5, safeDpr));
  const bucketed = Math.ceil(raw / 32) * 32;
  return Math.max(MIN_SPRITE_RASTER_SIZE, Math.min(MAX_SPRITE_RASTER_SIZE, bucketed));
}

/**
 * Calcule le rectangle carré centré dans la case `(tileX, tileY)` avec marge.
 * Sur petites cases (mobile ≤ 24px), augmente légèrement le facteur d'échelle
 * pour conserver la lisibilité du pion tout en restant strictement dans la case.
 */
export function computeSpriteDrawRect(
  tileX: number,
  tileY: number,
  tileSize: number,
): SpriteDrawRect {
  if (!Number.isFinite(tileSize) || tileSize <= 0) {
    return { x: 0, y: 0, size: 0, centerX: 0, centerY: 0, margin: 0 };
  }
  const scale = tileSize <= MOBILE_TILE_THRESHOLD ? MOBILE_SPRITE_TILE_SCALE : SPRITE_TILE_SCALE;
  const size = tileSize * scale;
  const centerX = (tileX + 0.5) * tileSize;
  const centerY = (tileY + 0.5) * tileSize;
  const margin = (tileSize - size) / 2;

  return {
    x: centerX - size / 2,
    y: centerY - size / 2,
    size,
    centerX,
    centerY,
    margin,
  };
}

interface InternalSpriteEntry {
  status: SpriteStatus;
  image: HTMLImageElement | null;
  rasterSize: number;
  frames: (RasterizedSpriteFrame | null)[];
}

function createEmptyEntry(): InternalSpriteEntry {
  return {
    status: 'idle',
    image: null,
    rasterSize: 0,
    frames: [null, null, null, null],
  };
}

function createOffscreenSurface(size: number): RasterizedSpriteFrame | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const canvas = new OffscreenCanvas(size, size);
      if (canvas.getContext('2d')) return canvas;
    } catch {
      // Fallback vers <canvas> détaché si OffscreenCanvas 2D est indisponible
    }
  }
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    return canvas;
  }
  return null;
}

/**
 * Pré-rasterise une image SVG une seule fois par orientation du jeu (4 angles :
 * Nord, Est, Sud, Ouest) afin d'éviter l'évaluation des filtres SVG (`feDropShadow`,
 * `feGaussianBlur`) dans la boucle `requestAnimationFrame`.
 */
export function rasterizeSpriteAngles(
  source: CanvasImageSource,
  rasterSize: number,
  bounds: SpriteContentBounds = SPRITE_CONTENT_BOUNDS.terminator,
): (RasterizedSpriteFrame | null)[] | null {
  const frames: (RasterizedSpriteFrame | null)[] = new Array(SPRITE_ANGLE_COUNT).fill(null);
  const framing = computeSpriteFraming(bounds);
  const drawDim = rasterSize * framing.fitScale;
  const halfDraw = drawDim / 2;
  const offsetX = drawDim * framing.offsetXRatio;
  const offsetY = drawDim * framing.offsetYRatio;

  for (let i = 0; i < SPRITE_ANGLE_COUNT; i++) {
    const surface = createOffscreenSurface(rasterSize);
    if (!surface) return null;
    const ctx = surface.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) return null;

    ctx.clearRect(0, 0, rasterSize, rasterSize);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) {
      ctx.imageSmoothingQuality = 'high';
    }
    ctx.translate(rasterSize / 2, rasterSize / 2);
    ctx.rotate(angleIndexToSvgRotationRad(i as SpriteAngleIndex));
    ctx.drawImage(source, -halfDraw + offsetX, -halfDraw + offsetY, drawDim, drawDim);
    ctx.restore();

    frames[i] = surface;
  }

  return frames;
}

const entries: Record<SpriteKind, InternalSpriteEntry> = {
  terminator: createEmptyEntry(),
  genestealer: createEmptyEntry(),
};

let desiredRasterSize = DEFAULT_SPRITE_RASTER_SIZE;

function rasterizeLoadedEntry(kind: SpriteKind, rasterSize: number): void {
  const entry = entries[kind];
  if (!entry.image) return;
  try {
    const frames = rasterizeSpriteAngles(entry.image, rasterSize, SPRITE_CONTENT_BOUNDS[kind]);
    if (!frames) {
      entry.status = 'error';
      entry.frames = [null, null, null, null];
      return;
    }
    entry.frames = frames;
    entry.rasterSize = rasterSize;
    entry.status = 'ready';
  } catch {
    entry.status = 'error';
    entry.frames = [null, null, null, null];
  }
}

/**
 * Déclenche le préchargement asynchrone et la pré-rasterisation des sprites SVG.
 * À appeler en dehors de la boucle rAF (montage et redimensionnement du plateau).
 * Sans effet dans les environnements sans `Image` (tests Node / SSR).
 */
export function preloadUnitSprites(tileSize?: number, devicePixelRatio = 1): void {
  if (typeof Image === 'undefined') return;

  if (tileSize !== undefined) {
    desiredRasterSize = computeRasterSize(tileSize, devicePixelRatio);
  }

  const kinds: SpriteKind[] = ['terminator', 'genestealer'];
  for (const kind of kinds) {
    const entry = entries[kind];

    if (entry.status === 'ready') {
      if (entry.image && entry.rasterSize !== desiredRasterSize) {
        rasterizeLoadedEntry(kind, desiredRasterSize);
      }
      continue;
    }

    if (entry.status === 'loading' || entry.status === 'error') {
      continue;
    }

    entry.status = 'loading';
    const img = new Image();
    img.decoding = 'async';

    img.onload = () => {
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        entry.status = 'error';
        return;
      }
      entry.image = img;
      rasterizeLoadedEntry(kind, desiredRasterSize);
    };

    img.onerror = () => {
      entry.status = 'error';
      entry.image = null;
      entry.frames = [null, null, null, null];
    };

    img.src = buildSpriteUrl(SPRITE_FILES[kind]);
  }
}

export function getUnitSpriteFrame(kind: SpriteKind, dir: number): RasterizedSpriteFrame | null {
  const entry = entries[kind];
  if (entry.status !== 'ready') return null;
  return entry.frames[orientationToAngleIndex(dir)] ?? null;
}

export function getUnitSpriteStatus(kind: SpriteKind): SpriteStatus {
  return entries[kind].status;
}

const defaultSpriteStore: UnitSpriteStore = {
  getFrame: getUnitSpriteFrame,
  getStatus: getUnitSpriteStatus,
};

export function getUnitSpriteStore(): UnitSpriteStore {
  return defaultSpriteStore;
}
