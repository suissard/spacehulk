import {
  composeUnitSpec,
  UNIT_PRESET_LIST,
  type ResolvedUnitComposition,
  type UnitSpec,
} from '../game/catalog';
import type { ArmorId, Direction, LoadoutId } from '../game/types';
import { hashPalette, isDefaultPalette, type PaintPalette } from '../paint/palette';
import { recolorSalvagerSvg } from '../paint/svgRecolor';
import { composeSalvagerSvg } from '../paint/salvagerSvg';
import { composeUnitSvg, makeUnitCompositionAngleKeys } from './unitComposer';

export type EnemySpriteKind =
  | 'spored'
  | 'spored_creeper'
  | 'spored_brute'
  | 'mycelium_mother';

export type SpriteKind = 'salvager' | EnemySpriteKind;

/** Index d'orientation discret (aligné sur `Direction` : 0=Nord, 1=Est, 2=Sud, 3=Ouest). */
export type SpriteAngleIndex = Direction;

export const SPRITE_ANGLE_COUNT = 4;

/**
 * Taille maximale du cache LRU de variantes de sprites recolorés (`(kind, hashPalette)`).
 * Chaque entrée détient 4 surfaces `OffscreenCanvas` (jusqu'à 256×256 px chacune).
 * Une borne fixe de 12 entrées couvre largement une équipe de 5 Ferrailleurs + les
 * essais en cours dans l'Atelier de peinture tout en plafonnant la mémoire GPU.
 */
export const MAX_SPRITE_VARIANT_CACHE_ENTRIES = 12;

/**
 * Taille maximale du cache LRU de frames composées par clé `(bodyId, armes, palette, angle)`.
 * 48 entrées couvrent 12 compositions distinctes × 4 orientations discrètes (N/E/S/O)
 * avec éviction LRU bornée et lecture O(1) sans allocation par frame.
 */
export const MAX_COMPOSED_FRAME_CACHE_ENTRIES = 48;

export const SPRITE_FILES: Readonly<Record<SpriteKind, string>> = {
  salvager: 'sprites/salvager.svg',
  spored: 'sprites/spored.svg',
  spored_creeper: 'sprites/spored-creeper.svg',
  spored_brute: 'sprites/spored-brute.svg',
  mycelium_mother: 'sprites/mycelium-mother.svg',
};

/**
 * Associe un identifiant de corps ennemi (`bodyId`) à son `SpriteKind` statique,
 * avec repli systématique vers le sprite de base `'spored'` pour les créatures génériques.
 */
export function resolveEnemySpriteKind(bodyId?: string | null): EnemySpriteKind {
  switch (bodyId) {
    case 'spored_creeper':
      return 'spored_creeper';
    case 'spored_brute':
      return 'spored_brute';
    case 'mycelium_mother':
      return 'mycelium_mother';
    default:
      return 'spored';
  }
}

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
 * - salvager.svg : exosquelette blindé x=77 → pince x=319.6 (w=242.6), propulseur dorsal y=106.7 → canons y=337.8 (h=231.1).
 * - spored.svg : chapeaux fongiques sur épaules x=74 → x=326 (w=252), filaments nuque y=108 → main/filament y=342 (h=234).
 * - spored-creeper.svg : mains posées au sol x=78 → x=322 (w=244), filaments arrière y=82 → filaments avant y=332 (h=250).
 * - spored-brute.svg : bras massifs noueux x=64 → x=336 (w=272), filaments y=86 → filament poing y=344 (h=258).
 * - mycelium-mother.svg : bras étirés x=66 → x=334 (w=268), jambes pendantes y=84 → filaments y=346 (h=262).
 * Normaliser chaque sprite sur sa propre bbox garantit une taille perçue cohérente entre les deux factions.
 */
export const SPRITE_CONTENT_BOUNDS: Readonly<Record<SpriteKind, SpriteContentBounds>> = {
  salvager: { viewBoxSize: 400, minX: 77, minY: 106.7, maxX: 319.6, maxY: 337.8 },
  spored: { viewBoxSize: 400, minX: 74, minY: 108, maxX: 326, maxY: 342 },
  spored_creeper: { viewBoxSize: 400, minX: 78, minY: 82, maxX: 322, maxY: 332 },
  spored_brute: { viewBoxSize: 400, minX: 64, minY: 86, maxX: 336, maxY: 344 },
  mycelium_mother: { viewBoxSize: 400, minX: 66, minY: 84, maxX: 334, maxY: 346 },
};

/**
 * Part du cadre pré-rasterisé occupée par la plus grande dimension de la silhouette.
 * 0.92 laisse 4 % de marge périphérique dans le cadre pour préserver l'ombre portée
 * (`feDropShadow`) et les lueurs (`power-glow`) sans découpe, tout en maintenant
 * les deux axes visibles dans [80 %, 90 %] de la case (desktop 0.96 × 0.92 = 88,3 %
 * max / 84,1 % Ferrailleur & 80,4 % Sporulé sur l'axe avant/arrière ; mobile
 * 0.97 × 0.92 = 89,2 % max / 85,0 % Ferrailleur & 81,2 % Sporulé).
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
  getFrame(
    kind: SpriteKind,
    dir: number,
    variantKey?: string | null,
  ): RasterizedSpriteFrame | null;
  getComposedFrame?(angleKey: string): RasterizedSpriteFrame | null;
  getStatus(kind: SpriteKind): SpriteStatus;
}

/** Construit la clé de cache `(kind, paletteHash)` utilisée par le cache LRU. */
export function makeSpriteVariantKey(kind: SpriteKind, paletteHash: string): string {
  return `${kind}:${paletteHash}`;
}

/** Construit la clé de cache dédiée à un équipement, une armure et une palette de Consortium donnés. */
export function makeSalvagerLoadoutVariantKey(
  loadoutId: LoadoutId,
  palette: PaintPalette,
  armorId?: ArmorId | null,
): string {
  const suffix = armorId ? `${armorId}:${loadoutId}:${hashPalette(palette)}` : `${loadoutId}:${hashPalette(palette)}`;
  return makeSpriteVariantKey('salvager', suffix);
}

/**
 * Cache LRU borné basé sur l'ordre d'insertion de `Map`.
 * - `get` promeut l'entrée consultée en tête (plus récemment utilisée) sans allouer d'objet.
 * - `set` évince l'entrée la moins récemment utilisée lorsque la capacité est dépassée.
 */
export class SpriteVariantLruCache<T> {
  private readonly map = new Map<string, T>();
  readonly maxEntries: number;
  private readonly onEvict?: (key: string, value: T) => void;

  constructor(
    maxEntries: number = MAX_SPRITE_VARIANT_CACHE_ENTRIES,
    onEvict?: (key: string, value: T) => void,
  ) {
    this.maxEntries = Math.max(1, Math.floor(maxEntries));
    this.onEvict = onEvict;
  }

  get size(): number {
    return this.map.size;
  }

  has(key: string): boolean {
    return this.map.has(key);
  }

  peek(key: string): T | undefined {
    return this.map.get(key);
  }

  get(key: string): T | undefined {
    const value = this.map.get(key);
    if (value === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key: string, value: T): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    }
    this.map.set(key, value);
    while (this.map.size > this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey === undefined) break;
      const oldestVal = this.map.get(oldestKey);
      this.map.delete(oldestKey);
      if (oldestVal !== undefined && this.onEvict) {
        this.onEvict(oldestKey, oldestVal);
      }
    }
  }

  delete(key: string): boolean {
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  keys(): string[] {
    return Array.from(this.map.keys());
  }

  values(): IterableIterator<T> {
    return this.map.values();
  }
}

/**
 * Construit l'URL d'un asset statique en respectant `import.meta.env.BASE_URL`
 * (`/terra-nullius/` en production derrière le funnel, `/` en dev).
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
 * Vérifie qu'une surface pré-rasterisée contient au moins un pixel non transparent.
 * Permet d'éviter de mettre en cache un canvas vide lorsqu'un SVG échoue silencieusement
 * à la rastérisation, garantissant ainsi le déclenchement du repli procédural.
 */
export function hasVisibleRasterPixels(surface: RasterizedSpriteFrame): boolean {
  const ctx = surface.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!ctx || typeof ctx.getImageData !== 'function') {
    return true;
  }
  const width = surface.width;
  const height = surface.height;
  if (width <= 0 || height <= 0) return false;
  try {
    const data = ctx.getImageData(0, 0, width, height).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) return true;
    }
    return false;
  } catch {
    return true;
  }
}

/**
 * Pré-rasterise une image SVG une seule fois par orientation du jeu (4 angles :
 * Nord, Est, Sud, Ouest) afin d'éviter l'évaluation des filtres SVG (`feDropShadow`,
 * `feGaussianBlur`) dans la boucle `requestAnimationFrame`.
 */
export function rasterizeSpriteAngles(
  source: CanvasImageSource,
  rasterSize: number,
  bounds: SpriteContentBounds = SPRITE_CONTENT_BOUNDS.salvager,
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

    if (i === 0 && !hasVisibleRasterPixels(surface)) {
      return null;
    }

    frames[i] = surface;
  }

  return frames;
}

interface InternalVariantEntry extends InternalSpriteEntry {
  kind: SpriteKind;
  palette: PaintPalette;
}

interface InternalComposedEntry {
  status: SpriteStatus;
  image: HTMLImageElement | null;
  rasterSize: number;
  bounds: SpriteContentBounds;
  angleKeys: readonly [string, string, string, string];
}

const entries: Record<SpriteKind, InternalSpriteEntry> = {
  salvager: createEmptyEntry(),
  spored: createEmptyEntry(),
  spored_creeper: createEmptyEntry(),
  spored_brute: createEmptyEntry(),
  mycelium_mother: createEmptyEntry(),
};

const SPRITE_KINDS: readonly SpriteKind[] = Object.keys(SPRITE_FILES) as SpriteKind[];

const variantCache = new SpriteVariantLruCache<InternalVariantEntry>(
  MAX_SPRITE_VARIANT_CACHE_ENTRIES,
  (_evictedKey, evicted) => {
    evicted.frames = [null, null, null, null];
    evicted.image = null;
  },
);

const composedFrameCache = new SpriteVariantLruCache<RasterizedSpriteFrame>(
  MAX_COMPOSED_FRAME_CACHE_ENTRIES,
);

const composedUnitSources = new SpriteVariantLruCache<InternalComposedEntry>(
  MAX_SPRITE_VARIANT_CACHE_ENTRIES,
  (_evictedKey, evicted) => {
    for (const k of evicted.angleKeys) {
      composedFrameCache.delete(k);
    }
    evicted.image = null;
  },
);

let desiredRasterSize = DEFAULT_SPRITE_RASTER_SIZE;
let salvagerSvgSourceCache: string | null = null;
let salvagerSvgSourcePromise: Promise<string | null> | null = null;
const spriteListeners = new Set<() => void>();

function notifySpriteListeners(): void {
  for (const listener of spriteListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

export function subscribeUnitSprites(listener: () => void): () => void {
  spriteListeners.add(listener);
  return () => {
    spriteListeners.delete(listener);
  };
}

/**
 * Charge le texte source de `sprites/salvager.svg` **une seule fois** et le garde
 * en mémoire pour générer les variantes recolorées sans requêtes réseau répétées.
 * Retourne `null` sans lever d'exception si `fetch` est indisponible ou échoue.
 */
export function loadSalvagerSvgSource(): Promise<string | null> {
  if (salvagerSvgSourceCache !== null) {
    return Promise.resolve(salvagerSvgSourceCache);
  }
  if (salvagerSvgSourcePromise) {
    return salvagerSvgSourcePromise;
  }
  if (typeof fetch !== 'function') {
    return Promise.resolve(null);
  }

  const url = buildSpriteUrl(SPRITE_FILES.salvager);
  salvagerSvgSourcePromise = fetch(url)
    .then((res) => {
      if (!res.ok) return null;
      return res.text();
    })
    .then((text) => {
      if (text && text.includes('<svg')) {
        salvagerSvgSourceCache = text;
        return text;
      }
      return null;
    })
    .catch(() => null);

  return salvagerSvgSourcePromise;
}

export function getCachedSalvagerSvgSource(): string | null {
  return salvagerSvgSourceCache;
}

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
    notifySpriteListeners();
  } catch {
    entry.status = 'error';
    entry.frames = [null, null, null, null];
  }
}

function rasterizeVariantEntry(entry: InternalVariantEntry, rasterSize: number): boolean {
  if (!entry.image) return false;
  try {
    const frames = rasterizeSpriteAngles(
      entry.image,
      rasterSize,
      SPRITE_CONTENT_BOUNDS[entry.kind],
    );
    if (!frames) {
      entry.status = 'error';
      entry.frames = [null, null, null, null];
      return false;
    }
    entry.frames = frames;
    entry.rasterSize = rasterSize;
    entry.status = 'ready';
    notifySpriteListeners();
    return true;
  } catch {
    entry.status = 'error';
    entry.frames = [null, null, null, null];
    return false;
  }
}

function rasterizeComposedEntry(entry: InternalComposedEntry, rasterSize: number): boolean {
  if (!entry.image) return false;
  try {
    const frames = rasterizeSpriteAngles(entry.image, rasterSize, entry.bounds);
    if (!frames) {
      entry.status = 'error';
      return false;
    }
    for (let i = 0; i < SPRITE_ANGLE_COUNT; i++) {
      const frame = frames[i];
      if (frame) {
        composedFrameCache.set(entry.angleKeys[i], frame);
      }
    }
    entry.rasterSize = rasterSize;
    entry.status = 'ready';
    notifySpriteListeners();
    return true;
  } catch {
    entry.status = 'error';
    return false;
  }
}

/**
 * Précharge et pré-rasterise une variante recolorée du Ferrailleur via
 * `Blob` + `URL.createObjectURL`, puis libère immédiatement l'objectURL après rastérisation.
 * Si le fetch ou le chargement échoue, le jeu conserve le sprite par défaut / repli procédural.
 */
export function preloadSalvagerVariant(
  palette: PaintPalette,
  tileSize?: number,
  devicePixelRatio = 1,
): string | null {
  if (isDefaultPalette(palette)) return null;

  const paletteHash = hashPalette(palette);
  const key = makeSpriteVariantKey('salvager', paletteHash);

  if (tileSize !== undefined) {
    desiredRasterSize = computeRasterSize(tileSize, devicePixelRatio);
  }

  if (
    typeof Image === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return key;
  }

  const existing = variantCache.get(key);
  if (existing) {
    if (existing.status === 'ready') {
      if (existing.rasterSize !== desiredRasterSize) {
        rasterizeVariantEntry(existing, desiredRasterSize);
      }
      return key;
    }
    if (existing.status === 'loading') {
      return key;
    }
  }

  const entry: InternalVariantEntry = {
    kind: 'salvager',
    palette: { ...palette },
    status: 'loading',
    image: null,
    rasterSize: 0,
    frames: [null, null, null, null],
  };
  variantCache.set(key, entry);

  void loadSalvagerSvgSource().then((svgSource) => {
    // Si l'entrée a été évincée entre-temps, ne pas gaspiller de travail
    if (variantCache.peek(key) !== entry) return;
    if (!svgSource) {
      entry.status = 'error';
      return;
    }

    let objectUrl: string | null = null;
    try {
      const recoloredSvg = recolorSalvagerSvg(svgSource, entry.palette);
      const blob = new Blob([recoloredSvg], { type: 'image/svg+xml;charset=utf-8' });
      objectUrl = URL.createObjectURL(blob);
    } catch {
      entry.status = 'error';
      return;
    }

    const urlToRevoke = objectUrl;
    const img = new Image();
    img.decoding = 'async';

    img.onload = () => {
      try {
        if (variantCache.peek(key) !== entry) return;
        if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
          entry.status = 'error';
          return;
        }
        entry.image = img;
        rasterizeVariantEntry(entry, desiredRasterSize);
      } finally {
        URL.revokeObjectURL(urlToRevoke);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(urlToRevoke);
      if (variantCache.peek(key) !== entry) return;
      entry.status = 'error';
      entry.image = null;
      entry.frames = [null, null, null, null];
    };

    img.src = urlToRevoke;
  });

  return key;
}

export function preloadSalvagerVariants(
  palettes: readonly PaintPalette[],
  tileSize?: number,
  devicePixelRatio = 1,
): void {
  if (tileSize !== undefined) {
    desiredRasterSize = computeRasterSize(tileSize, devicePixelRatio);
  }
  for (const palette of palettes) {
    preloadSalvagerVariant(palette);
  }
}

/**
 * Précharge et pré-rasterise un sprite Ferrailleur assemblé pour un couple
 * `(loadoutId, palette)` à partir des SVG découpés, sans requête réseau.
 */
export function preloadSalvagerLoadoutVariant(
  loadoutId: LoadoutId,
  palette: PaintPalette,
  tileSize?: number,
  devicePixelRatio = 1,
  armorId?: ArmorId | null,
): string {
  const key = makeSalvagerLoadoutVariantKey(loadoutId, palette, armorId);

  if (tileSize !== undefined) {
    desiredRasterSize = computeRasterSize(tileSize, devicePixelRatio);
  }

  if (
    typeof Image === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return key;
  }

  const existing = variantCache.get(key);
  if (existing) {
    if (existing.status === 'ready') {
      if (existing.rasterSize !== desiredRasterSize) {
        rasterizeVariantEntry(existing, desiredRasterSize);
      }
      return key;
    }
    if (existing.status === 'loading') {
      return key;
    }
  }

  const entry: InternalVariantEntry = {
    kind: 'salvager',
    palette: { ...palette },
    status: 'loading',
    image: null,
    rasterSize: 0,
    frames: [null, null, null, null],
  };
  variantCache.set(key, entry);

  let objectUrl: string | null = null;
  try {
    const composedSvg = composeSalvagerSvg(loadoutId, entry.palette, armorId);
    const blob = new Blob([composedSvg], { type: 'image/svg+xml;charset=utf-8' });
    objectUrl = URL.createObjectURL(blob);
  } catch {
    entry.status = 'error';
    return key;
  }

  const urlToRevoke = objectUrl;
  const img = new Image();
  img.decoding = 'async';

  img.onload = () => {
    try {
      if (variantCache.peek(key) !== entry) return;
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        entry.status = 'error';
        return;
      }
      entry.image = img;
      rasterizeVariantEntry(entry, desiredRasterSize);
    } finally {
      URL.revokeObjectURL(urlToRevoke);
    }
  };

  img.onerror = () => {
    URL.revokeObjectURL(urlToRevoke);
    if (variantCache.peek(key) !== entry) return;
    entry.status = 'error';
    entry.image = null;
    entry.frames = [null, null, null, null];
  };

  img.src = urlToRevoke;
  return key;
}

export function preloadSquadSalvagerVariants(
  items: ReadonlyArray<{ loadout: LoadoutId; palette: PaintPalette; armor?: ArmorId | null }>,
  tileSize?: number,
  devicePixelRatio = 1,
): void {
  if (tileSize !== undefined) {
    desiredRasterSize = computeRasterSize(tileSize, devicePixelRatio);
  }
  // Pipeline unique (variantCache) dédupliqué par clé (armor, loadout, palette) — supprime la
  // double rastérisation vers composedFrameCache jamais lue par drawSalvager (M4).
  const seen = new Set<string>();
  for (const item of items) {
    const key = makeSalvagerLoadoutVariantKey(item.loadout, item.palette, item.armor);
    if (seen.has(key)) continue;
    seen.add(key);
    preloadSalvagerLoadoutVariant(item.loadout, item.palette, undefined, 1, item.armor);
  }
}

/**
 * Précharge et pré-rasterise une composition d'unité déclarative (`UnitSpec`)
 * pour les 4 angles et stocke chaque frame dans le cache LRU borné par clé
 * `(bodyId, armes, palette, angle)`. Retourne les 4 clés précalculées.
 */
export function preloadUnitComposition(
  spec: UnitSpec,
  palette?: PaintPalette | null,
  tileSize?: number,
  devicePixelRatio = 1,
): readonly [string, string, string, string] {
  const angleKeys = makeUnitCompositionAngleKeys(spec, palette);

  if (tileSize !== undefined) {
    desiredRasterSize = computeRasterSize(tileSize, devicePixelRatio);
  }

  if (
    typeof Image === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return angleKeys;
  }

  const groupKey = angleKeys[0];
  const existing = composedUnitSources.get(groupKey);
  if (existing) {
    if (existing.status === 'ready') {
      if (existing.rasterSize !== desiredRasterSize) {
        rasterizeComposedEntry(existing, desiredRasterSize);
      }
      return existing.angleKeys;
    }
    if (existing.status === 'loading') {
      return existing.angleKeys;
    }
  }

  const composition: ResolvedUnitComposition = composeUnitSpec(spec);
  if (!composition.ok) {
    return angleKeys;
  }

  const entry: InternalComposedEntry = {
    status: 'loading',
    image: null,
    rasterSize: 0,
    bounds: composition.body.contentBounds,
    angleKeys,
  };
  composedUnitSources.set(groupKey, entry);

  let objectUrl: string | null = null;
  try {
    const svg = composeUnitSvg(composition, palette);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    objectUrl = URL.createObjectURL(blob);
  } catch {
    entry.status = 'error';
    return angleKeys;
  }

  const urlToRevoke = objectUrl;
  const img = new Image();
  img.decoding = 'async';

  img.onload = () => {
    try {
      if (composedUnitSources.peek(groupKey) !== entry) return;
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        entry.status = 'error';
        for (const k of entry.angleKeys) composedFrameCache.delete(k);
        return;
      }
      entry.image = img;
      rasterizeComposedEntry(entry, desiredRasterSize);
    } finally {
      URL.revokeObjectURL(urlToRevoke);
    }
  };

  img.onerror = () => {
    URL.revokeObjectURL(urlToRevoke);
    if (composedUnitSources.peek(groupKey) !== entry) return;
    entry.status = 'error';
    entry.image = null;
    for (const k of entry.angleKeys) composedFrameCache.delete(k);
  };

  img.src = urlToRevoke;
  return angleKeys;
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

  for (const kind of SPRITE_KINDS) {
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

  // Re-rasteriser les variantes personnalisées en cache si la résolution cible a changé
  for (const variant of variantCache.values()) {
    if (variant.status === 'ready' && variant.image && variant.rasterSize !== desiredRasterSize) {
      rasterizeVariantEntry(variant, desiredRasterSize);
    }
  }

  // Précharger également toutes les compositions ennemies du catalogue (Sporulé, Rampant, Souche, Mycète-Mère…)
  for (const preset of UNIT_PRESET_LIST) {
    if (preset.faction === 'fungal') preloadUnitComposition(preset, null);
  }
  for (const composed of composedUnitSources.values()) {
    if (composed.status === 'ready' && composed.image && composed.rasterSize !== desiredRasterSize) {
      rasterizeComposedEntry(composed, desiredRasterSize);
    }
  }
}

export function getComposedUnitFrame(angleKey: string): RasterizedSpriteFrame | null {
  return composedFrameCache.get(angleKey) ?? null;
}

export function getUnitSpriteFrame(
  kind: SpriteKind,
  dir: number,
  variantKey?: string | null,
): RasterizedSpriteFrame | null {
  const angleIndex = orientationToAngleIndex(dir);
  if (variantKey) {
    const variant = variantCache.get(variantKey);
    if (variant && variant.status === 'ready') {
      const frame = variant.frames[angleIndex];
      if (frame) return frame;
    }
  }
  const entry = entries[kind];
  if (entry.status === 'ready') {
    const frame = entry.frames[angleIndex];
    if (frame) return frame;
  }
  // Repli sur le sprite de base 'spored' si un archétype hostile manque ou a échoué au chargement
  if (kind !== 'salvager' && kind !== 'spored') {
    const baseEntry = entries.spored;
    if (baseEntry.status === 'ready') {
      return baseEntry.frames[angleIndex] ?? null;
    }
  }
  return null;
}

/**
 * Réinitialise les entrées statiques en mémoire (utile uniquement pour les tests unitaires
 * simulant des échecs de chargement par archétype).
 */
export function resetStaticUnitSpritesForTests(): void {
  for (const kind of SPRITE_KINDS) {
    entries[kind] = createEmptyEntry();
  }
}

export function getUnitSpriteStatus(kind: SpriteKind): SpriteStatus {
  return entries[kind].status;
}

const defaultSpriteStore: UnitSpriteStore = {
  getFrame: getUnitSpriteFrame,
  getComposedFrame: getComposedUnitFrame,
  getStatus: getUnitSpriteStatus,
};

export function getUnitSpriteStore(): UnitSpriteStore {
  return defaultSpriteStore;
}
