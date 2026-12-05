import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VISIBLE_COLS,
  ZOOM_SCALES,
  clampCanvasDpr,
  clampZoomIndex,
  clampZoomLevel,
  computeCanvasLayout,
  computeDefaultZoomScale,
  computeZoomPresets,
  MAX_CANVAS_DPR,
  pointerToTile,
} from '../canvasMetrics';

describe('HiDPI canvas layout and DPR clamping', () => {
  it('clamps DPR to [1, MAX_CANVAS_DPR] and handles invalid inputs safely', () => {
    expect(MAX_CANVAS_DPR).toBe(2);
    expect(clampCanvasDpr(1)).toBe(1);
    expect(clampCanvasDpr(1.5)).toBe(1.5);
    expect(clampCanvasDpr(2)).toBe(2);
    expect(clampCanvasDpr(3)).toBe(2);
    expect(clampCanvasDpr(4)).toBe(2);
    expect(clampCanvasDpr(0.5)).toBe(1);
    expect(clampCanvasDpr(0)).toBe(1);
    expect(clampCanvasDpr(-2)).toBe(1);
    expect(clampCanvasDpr(Number.NaN)).toBe(1);
    expect(clampCanvasDpr(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it('computes matching CSS and HiDPI backing-store dimensions', () => {
    const layout1x = computeCanvasLayout(800, 600, 20, 15, 1);
    expect(layout1x).toEqual({
      tileSize: 40,
      dpr: 1,
      cssWidth: 800,
      cssHeight: 600,
      backingWidth: 800,
      backingHeight: 600,
    });

    const layout2x = computeCanvasLayout(800, 600, 20, 15, 2);
    expect(layout2x).toEqual({
      tileSize: 40,
      dpr: 2,
      cssWidth: 800,
      cssHeight: 600,
      backingWidth: 1600,
      backingHeight: 1200,
    });

    // DPR 3 plafonné à 2 pour préserver les performances sur mobile
    const layout3x = computeCanvasLayout(800, 600, 20, 15, 3);
    expect(layout3x.dpr).toBe(2);
    expect(layout3x.backingWidth).toBe(1600);
    expect(layout3x.backingHeight).toBe(1200);

    // DPR fractionnaire (ex. 1.5 sur laptop)
    const layout15x = computeCanvasLayout(640, 480, 20, 15, 1.5);
    expect(layout15x.cssWidth).toBe(640);
    expect(layout15x.backingWidth).toBe(960);
    expect(layout15x.backingHeight).toBe(720);
  });
});

describe('HiDPI pointer-to-tile hit-testing', () => {
  it('maps clicks to the exact same tile regardless of DPR (1x vs 2x backing store)', () => {
    const layout1x = computeCanvasLayout(640, 480, 20, 15, 1);
    const layout2x = computeCanvasLayout(640, 480, 20, 15, 2);
    expect(layout2x.backingWidth).toBe(layout1x.backingWidth * 2);

    const rect = { left: 100, top: 50, width: 640, height: 480 };

    // Case (3, 2) -> pixels locaux x ∈ [96, 128), y ∈ [64, 96)
    const tile1x = pointerToTile(212, 124, rect, layout1x.cssWidth, layout1x.cssHeight, layout1x.tileSize);
    const tile2x = pointerToTile(212, 124, rect, layout2x.cssWidth, layout2x.cssHeight, layout2x.tileSize);
    expect(tile1x).toEqual({ x: 3, y: 2 });
    expect(tile2x).toEqual({ x: 3, y: 2 });

    // Première et dernière case du plateau
    expect(pointerToTile(100, 50, rect, layout2x.cssWidth, layout2x.cssHeight, layout2x.tileSize)).toEqual({
      x: 0,
      y: 0,
    });
    expect(
      pointerToTile(739.9, 529.9, rect, layout2x.cssWidth, layout2x.cssHeight, layout2x.tileSize),
    ).toEqual({ x: 19, y: 14 });
  });

  it('accounts for canvas CSS border (clientLeft/clientTop) and CSS scaling', () => {
    // Bordure CSS de 1px autour d'une zone de contenu 640×480 (box-content)
    const borderedRect = {
      left: 50,
      top: 20,
      width: 642,
      height: 482,
      clientLeft: 1,
      clientTop: 1,
      clientWidth: 640,
      clientHeight: 480,
    };
    expect(pointerToTile(51, 21, borderedRect, 640, 480, 32)).toEqual({ x: 0, y: 0 });
    expect(pointerToTile(51 + 32 * 5 + 10, 21 + 32 * 4 + 10, borderedRect, 640, 480, 32)).toEqual({
      x: 5,
      y: 4,
    });

    // Canvas réduit à 50 % en CSS (ex. zoom ou contrainte conteneur)
    const scaledRect = { left: 0, top: 0, width: 320, height: 240 };
    expect(pointerToTile(56, 37, scaledRect, 640, 480, 32)).toEqual({ x: 3, y: 2 });
  });

  it('returns null for degenerate inputs', () => {
    const rect = { left: 0, top: 0, width: 640, height: 480 };
    expect(pointerToTile(10, 10, rect, 640, 480, 0)).toBeNull();
    expect(pointerToTile(Number.NaN, 10, rect, 640, 480, 32)).toBeNull();
    expect(pointerToTile(10, 10, rect, 0, 480, 32)).toBeNull();
  });

  it('supports 3 zoom notches with clamped levels and scaled HiDPI canvas layout', () => {
    expect(ZOOM_SCALES).toHaveLength(3);
    expect(clampZoomLevel(-2)).toBe(0);
    expect(clampZoomLevel(0)).toBe(0);
    expect(clampZoomLevel(1)).toBe(1);
    expect(clampZoomLevel(2)).toBe(2);
    expect(clampZoomLevel(9)).toBe(2);
    expect(clampZoomLevel(Number.NaN)).toBe(0);

    const z0 = computeCanvasLayout(800, 600, 20, 15, 2, ZOOM_SCALES[0]);
    const z1 = computeCanvasLayout(800, 600, 20, 15, 2, ZOOM_SCALES[1]);
    const z2 = computeCanvasLayout(800, 600, 20, 15, 2, ZOOM_SCALES[2]);

    expect(z0.tileSize).toBe(40);
    expect(z1.tileSize).toBeGreaterThan(z0.tileSize);
    expect(z2.tileSize).toBeGreaterThan(z1.tileSize);
    expect(z2.cssWidth).toBe(20 * z2.tileSize);
    expect(z2.backingWidth).toBe(z2.cssWidth * 2);
  });

  it('computes default zoom scale showing ~10 tiles wide in portrait and landscape, and fits narrow maps without forced zoom', () => {
    // Grande carte (24×16) en portrait mobile (380×560) -> ~10 cases visibles en largeur
    const portraitPresets = computeZoomPresets(380, 560, 24, 16);
    const portraitScale = portraitPresets.scales[portraitPresets.defaultLevel];
    const portraitLayout = computeCanvasLayout(380, 560, 24, 16, 2, portraitScale);
    const portraitVisibleCols = 380 / portraitLayout.tileSize;
    expect(portraitVisibleCols).toBeGreaterThanOrEqual(9.5);
    expect(portraitVisibleCols).toBeLessThanOrEqual(10.8);
    // Possibilité de dézoomer (niveau < défaut) et de zoomer (niveau > défaut)
    expect(portraitPresets.defaultLevel).toBeGreaterThan(0);
    expect(portraitPresets.defaultLevel).toBeLessThan(portraitPresets.scales.length - 1);

    // Même grande carte en paysage bureau (1200×700) -> ~10 cases visibles en largeur
    const landscapeScale = computeDefaultZoomScale(1200, 700, 24, 16);
    const landscapeLayout = computeCanvasLayout(1200, 700, 24, 16, 1, landscapeScale);
    const landscapeVisibleCols = 1200 / landscapeLayout.tileSize;
    expect(landscapeVisibleCols).toBeGreaterThanOrEqual(9.5);
    expect(landscapeVisibleCols).toBeLessThanOrEqual(10.5);

    // Carte étroite (8×8 < 10 cases) -> carte entière affichée (scale = 1, pas de zoom forcé)
    const narrowPresets = computeZoomPresets(380, 560, 8, 8);
    expect(narrowPresets.defaultLevel).toBe(0);
    expect(narrowPresets.scales[narrowPresets.defaultLevel]).toBe(1);
    expect(computeDefaultZoomScale(380, 560, DEFAULT_VISIBLE_COLS, 10)).toBe(1);

    // Clamp index de zoom
    expect(clampZoomIndex(-1, portraitPresets.scales.length)).toBe(0);
    expect(clampZoomIndex(99, portraitPresets.scales.length)).toBe(portraitPresets.scales.length - 1);
  });
});
