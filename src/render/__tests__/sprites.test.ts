import { describe, expect, it, vi } from 'vitest';
import { DIR_DX, DIR_DY, dirToAngle } from '../../game/board';
import type { Direction, Marine } from '../../game/types';
import { drawGenestealer, drawTerminator } from '../drawUnits';
import {
  angleIndexToSvgRotationRad,
  buildSpriteUrl,
  computeRasterSize,
  computeSpriteDrawRect,
  computeSpriteFraming,
  DEFAULT_SPRITE_RASTER_SIZE,
  getComposedUnitFrame,
  getUnitSpriteFrame,
  hasVisibleRasterPixels,
  makeSpriteVariantKey,
  MAX_SPRITE_RASTER_SIZE,
  MAX_SPRITE_VARIANT_CACHE_ENTRIES,
  MIN_SPRITE_RASTER_SIZE,
  MOBILE_SPRITE_TILE_SCALE,
  normalizeAngleDelta,
  orientationToAngleIndex,
  preloadSquadTerminatorVariants,
  preloadTerminatorLoadoutVariant,
  preloadUnitComposition,
  rasterizeSpriteAngles,
  SPRITE_ANGLE_COUNT,
  SPRITE_CONTENT_BOUNDS,
  SPRITE_SILHOUETTE_FRAME_FILL,
  SPRITE_TILE_SCALE,
  SpriteVariantLruCache,
  type RasterizedSpriteFrame,
  type UnitSpriteStore,
} from '../sprites';

function makeMockCtx() {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    drawImage: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    shadowColor: '',
    shadowBlur: 0,
  };
}

function makeMarine(overrides: Partial<Marine> = {}): Marine {
  return {
    id: 'm1',
    code: 'L',
    name: 'Sgt. Lorenzo',
    role: 'SERGEANT',
    weapon: 'Storm Bolter',
    isFlamer: false,
    meleeBonus: 1,
    x: 2,
    y: 3,
    dir: 1,
    ap: 4,
    alive: true,
    overwatch: false,
    jammed: false,
    guard: false,
    hasCat: false,
    ammo: 0,
    sustainedTarget: null,
    ...overrides,
  };
}

describe('sprite orientation mapping and URL resolution', () => {
  it('maps nominal Direction bounds [0..3] to identical angle indices', () => {
    expect(SPRITE_ANGLE_COUNT).toBe(4);
    expect(orientationToAngleIndex(0)).toBe(0);
    expect(orientationToAngleIndex(1)).toBe(1);
    expect(orientationToAngleIndex(2)).toBe(2);
    expect(orientationToAngleIndex(3)).toBe(3);
  });

  it('wraps out-of-bounds positive, negative, fractional and non-finite orientations safely', () => {
    expect(orientationToAngleIndex(4)).toBe(0);
    expect(orientationToAngleIndex(5)).toBe(1);
    expect(orientationToAngleIndex(7)).toBe(3);
    expect(orientationToAngleIndex(10)).toBe(2);

    expect(orientationToAngleIndex(-1)).toBe(3);
    expect(orientationToAngleIndex(-2)).toBe(2);
    expect(orientationToAngleIndex(-3)).toBe(1);
    expect(Object.is(orientationToAngleIndex(-4), 0)).toBe(true);
    expect(orientationToAngleIndex(-5)).toBe(3);

    expect(orientationToAngleIndex(1.9)).toBe(1);
    expect(orientationToAngleIndex(-1.7)).toBe(3);
    expect(orientationToAngleIndex(Number.NaN)).toBe(0);
    expect(orientationToAngleIndex(Number.POSITIVE_INFINITY)).toBe(0);
    expect(orientationToAngleIndex(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it('converts each discrete orientation to the exact SVG rotation from a South-facing source', () => {
    expect(angleIndexToSvgRotationRad(2)).toBe(0); // Sud -> 0°
    expect(angleIndexToSvgRotationRad(3)).toBeCloseTo(Math.PI / 2); // Ouest -> +90°
    expect(angleIndexToSvgRotationRad(0)).toBeCloseTo(-Math.PI); // Nord -> 180°
    expect(angleIndexToSvgRotationRad(1)).toBeCloseTo(-Math.PI / 2); // Est -> -90°

    // Preuve géométrique : tourner le vecteur avant natif Sud (0, 1) aligne exactement sur (DIR_DX, DIR_DY)
    for (const dir of [0, 1, 2, 3] as Direction[]) {
      const theta = angleIndexToSvgRotationRad(dir);
      const vx = -Math.sin(theta);
      const vy = Math.cos(theta);
      expect(vx).toBeCloseTo(DIR_DX[dir], 6);
      expect(vy).toBeCloseTo(DIR_DY[dir], 6);
      // Cohérence avec dirToAngle (Est=0, Sud=+pi/2) : theta === dirToAngle - pi/2 (mod 2pi)
      expect(normalizeAngleDelta(theta - (dirToAngle(dir) - Math.PI / 2))).toBeCloseTo(0, 6);
    }
  });

  it('normalizes angle deltas into (-pi, pi] for residual rotation', () => {
    expect(normalizeAngleDelta(0)).toBe(0);
    expect(normalizeAngleDelta(2 * Math.PI)).toBeCloseTo(0);
    expect(normalizeAngleDelta((3 * Math.PI) / 2)).toBeCloseTo(-Math.PI / 2);
    expect(normalizeAngleDelta((-3 * Math.PI) / 2)).toBeCloseTo(Math.PI / 2);
    expect(normalizeAngleDelta(Number.NaN)).toBe(0);
  });

  it('builds sprite URLs from BASE_URL without hardcoding /sprites/', () => {
    expect(buildSpriteUrl('sprites/terminator.svg', '/spacehulk/')).toBe(
      '/spacehulk/sprites/terminator.svg',
    );
    expect(buildSpriteUrl('sprites/genestealer.svg', '/')).toBe('/sprites/genestealer.svg');
    expect(buildSpriteUrl('/sprites/terminator.svg', '/spacehulk')).toBe(
      '/spacehulk/sprites/terminator.svg',
    );
  });
});

describe('sprite tile scaling, centering and raster resolution', () => {
  it('centers sprites inside desktop tiles with SPRITE_TILE_SCALE and symmetric margin', () => {
    const rect = computeSpriteDrawRect(3, 5, 40);
    expect(rect.size).toBeCloseTo(40 * SPRITE_TILE_SCALE);
    expect(rect.centerX).toBeCloseTo(3.5 * 40);
    expect(rect.centerY).toBeCloseTo(5.5 * 40);
    expect(rect.x + rect.size / 2).toBeCloseTo(rect.centerX);
    expect(rect.y + rect.size / 2).toBeCloseTo(rect.centerY);
    expect(rect.margin).toBeCloseTo((40 * (1 - SPRITE_TILE_SCALE)) / 2);
    expect(rect.x).toBeGreaterThan(3 * 40);
    expect(rect.x + rect.size).toBeLessThan(4 * 40);
  });

  it('keeps small mobile tiles legible while preserving centering and positive margin', () => {
    for (const tileSize of [12, 16, 20, 24]) {
      const rect = computeSpriteDrawRect(1, 2, tileSize);
      expect(rect.size).toBeCloseTo(tileSize * MOBILE_SPRITE_TILE_SCALE);
      expect(rect.size).toBeLessThan(tileSize);
      expect(rect.margin).toBeGreaterThan(0);
      expect(rect.x + rect.size / 2).toBeCloseTo((1 + 0.5) * tileSize);
      expect(rect.y + rect.size / 2).toBeCloseTo((2 + 0.5) * tileSize);
    }
  });

  it('handles fractional animated coordinates and degenerate tile sizes safely', () => {
    const animRect = computeSpriteDrawRect(2.25, 4.75, 32);
    expect(animRect.centerX).toBeCloseTo(2.75 * 32);
    expect(animRect.centerY).toBeCloseTo(5.25 * 32);

    const zeroRect = computeSpriteDrawRect(1, 1, 0);
    expect(zeroRect.size).toBe(0);
    expect(zeroRect.margin).toBe(0);

    const nanRect = computeSpriteDrawRect(1, 1, Number.NaN);
    expect(nanRect.size).toBe(0);
  });

  it('clamps pre-rasterization sizes into [64..256]px buckets', () => {
    expect(computeRasterSize(14, 1)).toBe(MIN_SPRITE_RASTER_SIZE);
    expect(computeRasterSize(36, 2)).toBe(96);
    expect(computeRasterSize(200, 3)).toBe(MAX_SPRITE_RASTER_SIZE);
    expect(computeRasterSize(0, 1)).toBe(DEFAULT_SPRITE_RASTER_SIZE);
  });

  it('frames terminator and genestealer from real SVG bboxes to fill 75-90% of tile consistently', () => {
    const termBounds = SPRITE_CONTENT_BOUNDS.terminator;
    const stealerBounds = SPRITE_CONTENT_BOUNDS.genestealer;
    const termFraming = computeSpriteFraming(termBounds);
    const stealerFraming = computeSpriteFraming(stealerBounds);

    // Les deux factions atteignent la même emprise normalisée dans le cadre raster
    expect(Math.max(termFraming.silhouetteWidthRatio, termFraming.silhouetteHeightRatio)).toBeCloseTo(
      SPRITE_SILHOUETTE_FRAME_FILL,
    );
    expect(
      Math.max(stealerFraming.silhouetteWidthRatio, stealerFraming.silhouetteHeightRatio),
    ).toBeCloseTo(SPRITE_SILHOUETTE_FRAME_FILL);

    // Occupation réelle de la case : entre 75 % et 90 % (desktop & mobile) sans débordement
    for (const framing of [termFraming, stealerFraming]) {
      const desktopW = framing.silhouetteWidthRatio * SPRITE_TILE_SCALE;
      const desktopH = framing.silhouetteHeightRatio * SPRITE_TILE_SCALE;
      const mobileMax =
        Math.max(framing.silhouetteWidthRatio, framing.silhouetteHeightRatio) *
        MOBILE_SPRITE_TILE_SCALE;

      expect(desktopW).toBeGreaterThanOrEqual(0.75);
      expect(desktopW).toBeLessThanOrEqual(0.9);
      expect(desktopH).toBeGreaterThanOrEqual(0.75);
      expect(desktopH).toBeLessThanOrEqual(0.9);
      expect(mobileMax).toBeGreaterThanOrEqual(0.75);
      expect(mobileMax).toBeLessThanOrEqual(0.9);
    }

    // Le centre géométrique de chaque bbox atterrit exactement sur le pivot (0, 0) de rotation
    const rasterSize = 128;
    for (const [bounds, framing] of [
      [termBounds, termFraming],
      [stealerBounds, stealerFraming],
    ] as const) {
      const drawDim = rasterSize * framing.fitScale;
      const drawX = -drawDim / 2 + drawDim * framing.offsetXRatio;
      const drawY = -drawDim / 2 + drawDim * framing.offsetYRatio;
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;

      const mappedCx = drawX + (cx / bounds.viewBoxSize) * drawDim;
      const mappedCy = drawY + (cy / bounds.viewBoxSize) * drawDim;
      expect(mappedCx).toBeCloseTo(0, 6);
      expect(mappedCy).toBeCloseTo(0, 6);

      // Marge positive autour de la silhouette pour conserver l'ombre portée (`feDropShadow`)
      const mappedMinX = drawX + (bounds.minX / bounds.viewBoxSize) * drawDim;
      const mappedMaxX = drawX + (bounds.maxX / bounds.viewBoxSize) * drawDim;
      const mappedMinY = drawY + (bounds.minY / bounds.viewBoxSize) * drawDim;
      const mappedMaxY = drawY + (bounds.maxY / bounds.viewBoxSize) * drawDim;
      expect(mappedMinX).toBeGreaterThan(-rasterSize / 2);
      expect(mappedMaxX).toBeLessThan(rasterSize / 2);
      expect(mappedMinY).toBeGreaterThan(-rasterSize / 2);
      expect(mappedMaxY).toBeLessThan(rasterSize / 2);
    }

    // Garde sur bbox dégénérée
    expect(
      computeSpriteFraming({ viewBoxSize: 400, minX: 100, minY: 100, maxX: 100, maxY: 100 }),
    ).toEqual({
      fitScale: 1,
      offsetXRatio: 0,
      offsetYRatio: 0,
      silhouetteWidthRatio: 1,
      silhouetteHeightRatio: 1,
    });
  });

  it('keeps visible silhouette width in [0.80, 0.92] of tile across orientations and tile sizes (16, 32, 70px) for both factions', () => {
    const tileSizes = [16, 32, 70] as const;
    const termFraming = computeSpriteFraming(SPRITE_CONTENT_BOUNDS.terminator);
    const stealerFraming = computeSpriteFraming(SPRITE_CONTENT_BOUNDS.genestealer);

    for (const tileSize of tileSizes) {
      const rect = computeSpriteDrawRect(0, 0, tileSize);
      const rectTileRatio = rect.size / tileSize;

      // En orientation Nord/Sud (dir 0/2), la largeur horizontale correspond à silhouetteWidthRatio.
      // En orientation Est/Ouest (dir 1/3, ex. déploiement Mission I), elle correspond à silhouetteHeightRatio.
      for (const framing of [termFraming, stealerFraming]) {
        const widthRatioNS = framing.silhouetteWidthRatio * rectTileRatio;
        const widthRatioEW = framing.silhouetteHeightRatio * rectTileRatio;

        expect(widthRatioNS).toBeGreaterThanOrEqual(0.8);
        expect(widthRatioNS).toBeLessThanOrEqual(0.92);
        expect(widthRatioEW).toBeGreaterThanOrEqual(0.8);
        expect(widthRatioEW).toBeLessThanOrEqual(0.92);
      }

      // Taille perçue cohérente entre Terminator et Genestealer
      expect(termFraming.silhouetteWidthRatio * rectTileRatio).toBeCloseTo(
        stealerFraming.silhouetteWidthRatio * rectTileRatio,
        6,
      );
      expect(
        Math.abs(
          (termFraming.silhouetteHeightRatio - stealerFraming.silhouetteHeightRatio) * rectTileRatio,
        ),
      ).toBeLessThan(0.05);

      // Aucun débordement sur les cases voisines
      expect(rect.size).toBeLessThan(tileSize);
      expect(rect.margin).toBeGreaterThan(0);
    }
  });
});

describe('procedural fallback when sprites are not loaded vs sprite rendering', () => {
  const unloadedSprites: UnitSpriteStore = {
    getFrame: () => null,
    getStatus: () => 'loading',
  };

  it('uses the procedural Genestealer drawing when sprite is not yet loaded', () => {
    const ctx = makeMockCtx();
    drawGenestealer(ctx as unknown as CanvasRenderingContext2D, 2, 4, 32, 2, unloadedSprites);

    expect(ctx.drawImage).not.toHaveBeenCalled();
    expect(ctx.arc).toHaveBeenCalledTimes(1);
    expect(ctx.fill).toHaveBeenCalledTimes(1);
    expect(ctx.stroke).toHaveBeenCalledTimes(2); // contour + griffes
    expect(ctx.moveTo).toHaveBeenCalledTimes(2);
    expect(ctx.lineTo).toHaveBeenCalledTimes(2);
  });

  it('uses the procedural Terminator drawing when sprite is not loaded and keeps overlays', () => {
    const ctx = makeMockCtx();
    const marine = makeMarine({ overwatch: true, dir: 1 });
    drawTerminator(
      ctx as unknown as CanvasRenderingContext2D,
      marine,
      marine.x,
      marine.y,
      dirToAngle(marine.dir),
      36,
      true,
      true,
      1000,
      true,
      unloadedSprites,
    );

    expect(ctx.drawImage).not.toHaveBeenCalled();
    // Alerte menace + halo sélection + cône de vision + cercle armure + flèche + initiale + pastille A (+ pastille d’équipement ★)
    expect(ctx.fillRect).toHaveBeenCalledTimes(2);
    expect(ctx.arc).toHaveBeenCalledTimes(6);
    expect(ctx.fillText).toHaveBeenCalledWith('L', 0, 1);
    expect(ctx.fillText).toHaveBeenCalledWith('A', expect.any(Number), expect.any(Number));
  });

  it('draws Genestealer from the pre-rasterized sprite cache when ready', () => {
    const mockFrame = { width: 128, height: 128 } as unknown as RasterizedSpriteFrame;
    const getFrame = vi.fn(() => mockFrame);
    const readySprites: UnitSpriteStore = { getFrame, getStatus: () => 'ready' };

    const ctx = makeMockCtx();
    drawGenestealer(ctx as unknown as CanvasRenderingContext2D, 3, 2, 40, 3, readySprites);

    expect(getFrame).toHaveBeenCalledWith('genestealer', 3);
    const expected = computeSpriteDrawRect(3, 2, 40);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(ctx.drawImage).toHaveBeenCalledWith(
      mockFrame,
      expected.x,
      expected.y,
      expected.size,
      expected.size,
    );
    expect(ctx.arc).not.toHaveBeenCalled();
  });

  it('draws Terminator from the sprite cache while preserving overlays and residual rotation', () => {
    const mockFrame = { width: 128, height: 128 } as unknown as RasterizedSpriteFrame;
    const getFrame = vi.fn(() => mockFrame);
    const readySprites: UnitSpriteStore = { getFrame, getStatus: () => 'ready' };

    const ctx = makeMockCtx();
    const marine = makeMarine({ dir: 1, overwatch: true });
    // Angle aligné avec la direction : aucune rotation résiduelle nécessaire
    drawTerminator(
      ctx as unknown as CanvasRenderingContext2D,
      marine,
      marine.x,
      marine.y,
      dirToAngle(marine.dir),
      40,
      true,
      false,
      1000,
      true,
      readySprites,
    );

    const expected = computeSpriteDrawRect(marine.x, marine.y, 40);
    expect(getFrame).toHaveBeenCalledWith('terminator', 1);
    expect(ctx.drawImage).toHaveBeenCalledWith(
      mockFrame,
      -expected.size / 2,
      -expected.size / 2,
      expected.size,
      expected.size,
    );
    expect(ctx.rotate).not.toHaveBeenCalled();
    // Initiale en pastille + pastille d'état A toujours présentes
    expect(ctx.fillText).toHaveBeenCalledWith('L', expect.any(Number), expect.any(Number));
    expect(ctx.fillText).toHaveBeenCalledWith('A', expect.any(Number), expect.any(Number));

    // En cours de rotation animée : applique uniquement la rotation résiduelle
    const ctxTurning = makeMockCtx();
    drawTerminator(
      ctxTurning as unknown as CanvasRenderingContext2D,
      marine,
      marine.x,
      marine.y,
      dirToAngle(marine.dir) - Math.PI / 4,
      40,
      false,
      false,
      1000,
      false,
      readySprites,
    );
    expect(ctxTurning.rotate).toHaveBeenCalledTimes(1);
    expect(ctxTurning.rotate.mock.calls[0][0]).toBeCloseTo(-Math.PI / 4);
  });

  it('passes custom variantKey to UnitSpriteStore when drawing a painted Terminator', () => {
    const mockFrame = { width: 128, height: 128 } as unknown as RasterizedSpriteFrame;
    const getFrame = vi.fn(() => mockFrame);
    const readySprites: UnitSpriteStore = { getFrame, getStatus: () => 'ready' };

    const ctx = makeMockCtx();
    const marine = makeMarine({ dir: 2 });
    const variantKey = makeSpriteVariantKey('terminator', 'deadbeef');

    drawTerminator(
      ctx as unknown as CanvasRenderingContext2D,
      marine,
      marine.x,
      marine.y,
      dirToAngle(marine.dir),
      40,
      false,
      false,
      1000,
      true,
      readySprites,
      variantKey,
    );

    expect(getFrame).toHaveBeenCalledWith('terminator', 2, variantKey);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
  });
});

describe('bounded LRU sprite variant cache', () => {
  it('enforces the documented LRU limit (8..12 entries) and evicts least-recently-used entries', () => {
    expect(MAX_SPRITE_VARIANT_CACHE_ENTRIES).toBeGreaterThanOrEqual(8);
    expect(MAX_SPRITE_VARIANT_CACHE_ENTRIES).toBeLessThanOrEqual(12);

    const evicted: string[] = [];
    const cache = new SpriteVariantLruCache<number>(3, (key) => {
      evicted.push(key);
    });

    const k1 = makeSpriteVariantKey('terminator', 'pal1');
    const k2 = makeSpriteVariantKey('terminator', 'pal2');
    const k3 = makeSpriteVariantKey('terminator', 'pal3');
    const k4 = makeSpriteVariantKey('terminator', 'pal4');

    cache.set(k1, 1);
    cache.set(k2, 2);
    cache.set(k3, 3);
    expect(cache.size).toBe(3);

    // Consulter k1 le promeut en plus récent -> k2 devient le moins récent
    expect(cache.get(k1)).toBe(1);

    cache.set(k4, 4);
    expect(cache.size).toBe(3);
    expect(cache.has(k2)).toBe(false);
    expect(cache.has(k1)).toBe(true);
    expect(cache.has(k3)).toBe(true);
    expect(cache.has(k4)).toBe(true);
    expect(evicted).toEqual([k2]);
  });

  it('evicts oldest entries beyond MAX_SPRITE_VARIANT_CACHE_ENTRIES', () => {
    const evicted: string[] = [];
    const cache = new SpriteVariantLruCache<string>(
      MAX_SPRITE_VARIANT_CACHE_ENTRIES,
      (key) => evicted.push(key),
    );

    const total = MAX_SPRITE_VARIANT_CACHE_ENTRIES + 4;
    for (let i = 0; i < total; i++) {
      cache.set(makeSpriteVariantKey('terminator', `hash_${i}`), `val_${i}`);
    }

    expect(cache.size).toBe(MAX_SPRITE_VARIANT_CACHE_ENTRIES);
    expect(evicted).toHaveLength(4);
    expect(evicted[0]).toBe(makeSpriteVariantKey('terminator', 'hash_0'));
    expect(evicted[3]).toBe(makeSpriteVariantKey('terminator', 'hash_3'));
    expect(cache.has(makeSpriteVariantKey('terminator', 'hash_0'))).toBe(false);
    expect(cache.has(makeSpriteVariantKey('terminator', `hash_${total - 1}`))).toBe(true);
  });
});

describe('rasterization non-empty guard and null fallback on image failure', () => {
  it('rejects all-transparent rasters so getFrame never serves an empty canvas instead of procedural fallback', () => {
    const emptyPixels = new Uint8ClampedArray(16 * 16 * 4); // tous les alphas à 0
    const opaquePixels = new Uint8ClampedArray(16 * 16 * 4);
    opaquePixels[3] = 255; // un pixel opaque

    const makeMockOffscreen = (pixels: Uint8ClampedArray) =>
      class MockOffscreenCanvas {
        width: number;
        height: number;
        constructor(w: number, h: number) {
          this.width = w;
          this.height = h;
        }
        getContext() {
          return {
            clearRect: vi.fn(),
            save: vi.fn(),
            restore: vi.fn(),
            translate: vi.fn(),
            rotate: vi.fn(),
            drawImage: vi.fn(),
            imageSmoothingEnabled: true,
            imageSmoothingQuality: 'high',
            getImageData: () => ({ data: pixels }),
          };
        }
      };

    const prevOffscreen = globalThis.OffscreenCanvas;
    try {
      // 1. Canvas entièrement transparent -> hasVisibleRasterPixels=false et rasterizeSpriteAngles retourne null
      (globalThis as unknown as { OffscreenCanvas: unknown }).OffscreenCanvas =
        makeMockOffscreen(emptyPixels);
      const emptyCanvas = new OffscreenCanvas(16, 16) as unknown as RasterizedSpriteFrame;
      expect(hasVisibleRasterPixels(emptyCanvas)).toBe(false);
      expect(
        rasterizeSpriteAngles({} as CanvasImageSource, 16, SPRITE_CONTENT_BOUNDS.terminator),
      ).toBeNull();

      // 2. Canvas avec pixels non transparents -> hasVisibleRasterPixels=true et 4 frames retournées
      (globalThis as unknown as { OffscreenCanvas: unknown }).OffscreenCanvas =
        makeMockOffscreen(opaquePixels);
      const filledCanvas = new OffscreenCanvas(16, 16) as unknown as RasterizedSpriteFrame;
      expect(hasVisibleRasterPixels(filledCanvas)).toBe(true);
      const frames = rasterizeSpriteAngles(
        {} as CanvasImageSource,
        16,
        SPRITE_CONTENT_BOUNDS.terminator,
      );
      expect(frames).not.toBeNull();
      expect(frames).toHaveLength(SPRITE_ANGLE_COUNT);
    } finally {
      (globalThis as unknown as { OffscreenCanvas: unknown }).OffscreenCanvas = prevOffscreen;
    }
  });

  it('returns null from getUnitSpriteFrame and getComposedUnitFrame when Image loading fails', () => {
    const prevImage = globalThis.Image;
    const prevCreateObjectUrl = URL.createObjectURL;
    const prevRevokeObjectUrl = URL.revokeObjectURL;

    class FailingImage {
      decoding = 'async';
      naturalWidth = 0;
      naturalHeight = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        if (this.onerror) this.onerror();
      }
    }

    try {
      (globalThis as unknown as { Image: unknown }).Image = FailingImage;
      URL.createObjectURL = vi.fn(() => 'blob:mock-failed-svg');
      URL.revokeObjectURL = vi.fn();

      const variantKey = preloadTerminatorLoadoutVariant('STORM_BOLTER', {
        tronc: '#112233',
        casque: '#112233',
        epauliereDroite: '#112233',
        bordureEpauliereDroite: '#112233',
        epauliereGauche: '#112233',
        bordureEpauliereGauche: '#112233',
        brasDroit: '#112233',
        brasGauche: '#112233',
        jambeDroite: '#112233',
        jambeGauche: '#112233',
        armeDroite: '#112233',
        armeDroiteMetal: '#112233',
        armeGauche: '#112233',
        armeGaucheDoigts: '#112233',
        armeGaucheEnergie: '#112233',
        yeux: '#112233',
        yeuxReflet: '#112233',
        ornements: '#112233',
        contours: '#112233',
      });
      expect(getUnitSpriteFrame('terminator', 1, variantKey)).toBeNull();

      const angleKeys = preloadUnitComposition(
        {
          bodyId: 'terminator_indomitus',
          roleId: 'TEST_FAIL',
          equipment: { right: 'storm_bolter', left: 'power_fist' },
        },
        null,
      );
      for (const k of angleKeys) {
        expect(getComposedUnitFrame(k)).toBeNull();
      }
      expect(URL.revokeObjectURL).toHaveBeenCalled();
    } finally {
      (globalThis as unknown as { Image: unknown }).Image = prevImage;
      URL.createObjectURL = prevCreateObjectUrl;
      URL.revokeObjectURL = prevRevokeObjectUrl;
    }
  });

  it('rasterizes each unique (loadout, palette) only once via variantCache without double pipeline (M4)', () => {
    const prevImage = globalThis.Image;
    const prevCreateObjectUrl = URL.createObjectURL;
    const prevRevokeObjectUrl = URL.revokeObjectURL;

    let imageCount = 0;
    class CountingImage {
      decoding = 'async';
      naturalWidth = 64;
      naturalHeight = 64;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        imageCount += 1;
      }
      set src(_value: string) {
        if (this.onload) this.onload();
      }
    }

    const paletteA = {
      tronc: '#441122',
      casque: '#441122',
      epauliereDroite: '#441122',
      bordureEpauliereDroite: '#441122',
      epauliereGauche: '#441122',
      bordureEpauliereGauche: '#441122',
      brasDroit: '#441122',
      brasGauche: '#441122',
      jambeDroite: '#441122',
      jambeGauche: '#441122',
      armeDroite: '#441122',
      armeDroiteMetal: '#441122',
      armeGauche: '#441122',
      armeGaucheDoigts: '#441122',
      armeGaucheEnergie: '#441122',
      yeux: '#441122',
      yeuxReflet: '#441122',
      ornements: '#441122',
      contours: '#441122',
    };

    try {
      (globalThis as unknown as { Image: unknown }).Image = CountingImage;
      URL.createObjectURL = vi.fn(() => 'blob:mock-m4');
      URL.revokeObjectURL = vi.fn();

      // 3 Marines dont 2 partagent exactement (STORM_BOLTER + paletteA) :
      // seulement 2 créations d'Image (jamais 6 via le double pipeline composedFrameCache)
      preloadSquadTerminatorVariants(
        [
          { loadout: 'STORM_BOLTER', palette: paletteA },
          { loadout: 'STORM_BOLTER', palette: paletteA },
          { loadout: 'HEAVY_FLAMER', palette: paletteA },
        ],
        32,
        2,
      );
      expect(imageCount).toBe(2);
    } finally {
      (globalThis as unknown as { Image: unknown }).Image = prevImage;
      URL.createObjectURL = prevCreateObjectUrl;
      URL.revokeObjectURL = prevRevokeObjectUrl;
    }
  });
});
