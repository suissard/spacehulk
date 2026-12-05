import { describe, expect, it } from 'vitest';
import { applyGameAction, createInitialState } from '../../game/engine';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { createVisualTimeline } from '../effects';
import { renderGameCanvas } from '../drawUnits';
import {
  computeUnitHealthBarLayout,
  drawSelectedUnitHealthBar,
} from '../unitStatusBar';

interface RecordedRectCall {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly fillStyle: string;
}

function createMockCanvasContext() {
  const fillRects: RecordedRectCall[] = [];
  const strokeRects: RecordedRectCall[] = [];
  const state = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
  };
  const noop = () => {};
  const ctx = {
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(v: string) {
      state.fillStyle = v;
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(v: string) {
      state.strokeStyle = v;
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(v: number) {
      state.lineWidth = v;
    },
    get font() {
      return state.font;
    },
    set font(v: string) {
      state.font = v;
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(v: string) {
      state.textAlign = v;
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(v: string) {
      state.textBaseline = v;
    },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(v: number) {
      state.globalAlpha = v;
    },
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    beginPath: noop,
    closePath: noop,
    arc: noop,
    ellipse: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    roundRect: noop,
    rect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    clearRect: noop,
    setTransform: noop,
    setLineDash: noop,
    drawImage: noop,
    fillText: noop,
    measureText: (t: string) => ({ width: t.length * 6 }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    fillRect: (x: number, y: number, w: number, h: number) => {
      fillRects.push({ x, y, w, h, fillStyle: String(state.fillStyle) });
    },
    strokeRect: (x: number, y: number, w: number, h: number) => {
      strokeRects.push({ x, y, w, h, fillStyle: String(state.strokeStyle) });
    },
  } as unknown as CanvasRenderingContext2D;

  return { ctx, fillRects, strokeRects };
}

describe('unitStatusBar — barre de vie suivant l’unité sélectionnée', () => {
  const baseD100 = {
    hp: 26,
    maxHp: 26,
    integrity: 40,
    maxIntegrity: 40,
    energy: 0,
    maxEnergy: 0,
  };

  it('calcule une géométrie relative à la case, centrée au-dessus de l’unité et réactive au zoom', () => {
    const mobile = computeUnitHealthBarLayout({
      rx: 4,
      ry: 5,
      tileSize: 35,
      canvasWidth: 700,
      canvasHeight: 560,
      d100: baseD100,
    })!;
    expect(mobile).not.toBeNull();
    expect(mobile.width).toBe(Math.round(35 * 0.78));
    expect(mobile.hpHeight).toBeGreaterThanOrEqual(4);
    expect(mobile.armorY).not.toBeNull();
    expect(mobile.placedBelow).toBe(false);
    expect(mobile.y + mobile.totalHeight).toBeLessThan(5 * 35);

    const zoomedOut = computeUnitHealthBarLayout({
      rx: 4,
      ry: 5,
      tileSize: 16,
      canvasWidth: 320,
      canvasHeight: 256,
      d100: baseD100,
    })!;
    expect(zoomedOut.armorY).toBeNull();
    expect(zoomedOut.width).toBe(18);
  });

  it('applique les paliers de couleur sain / entamé / critique et le clamp aux bords du canvas', () => {
    const healthy = computeUnitHealthBarLayout({
      rx: 2,
      ry: 2,
      tileSize: 40,
      canvasWidth: 400,
      canvasHeight: 400,
      d100: { ...baseD100, hp: 20, maxHp: 26 },
    })!;
    const damaged = computeUnitHealthBarLayout({
      rx: 2,
      ry: 2,
      tileSize: 40,
      canvasWidth: 400,
      canvasHeight: 400,
      d100: { ...baseD100, hp: 10, maxHp: 26 },
    })!;
    const critical = computeUnitHealthBarLayout({
      rx: 2,
      ry: 2,
      tileSize: 40,
      canvasWidth: 400,
      canvasHeight: 400,
      d100: { ...baseD100, hp: 4, maxHp: 26 },
    })!;

    expect(healthy.hpColor).toBe('#22c55e');
    expect(damaged.hpColor).toBe('#f59e0b');
    expect(critical.hpColor).toBe('#ef4444');

    // Bord haut (ligne 0) -> bascule sous la case, bord gauche/droit clampés
    const topLeft = computeUnitHealthBarLayout({
      rx: 0,
      ry: 0,
      tileSize: 40,
      canvasWidth: 400,
      canvasHeight: 400,
      d100: baseD100,
    })!;
    expect(topLeft.placedBelow).toBe(true);
    expect(topLeft.y).toBeGreaterThanOrEqual(40);
    expect(topLeft.x).toBeGreaterThanOrEqual(2);

    const rightEdge = computeUnitHealthBarLayout({
      rx: 9,
      ry: 4,
      tileSize: 40,
      canvasWidth: 400,
      canvasHeight: 400,
      d100: baseD100,
    })!;
    expect(rightEdge.x + rightEdge.width).toBeLessThanOrEqual(398);
  });

  it('dessine la barre uniquement pour le Ferrailleur sélectionné et la déplace lors du changement de sélection', () => {
    const base = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 7,
    }).state;

    const tileSize = 36;
    const canvasWidth = base.cols * tileSize;
    const canvasHeight = base.rows * tileSize;
    const anim = { positions: {}, angles: {}, doorProgress: {}, missionKey: 'test' };
    const overlay = {
      hoverTile: null,
      clickFeedback: null,
      visuals: createVisualTimeline(),
      reducedMotion: true,
      cleanMode: false,
    };

    const m1 = base.salvagers[0];
    const m2 = base.salvagers[1];
    expect(m1.id).not.toBe(m2.id);

    const expected1 = computeUnitHealthBarLayout({
      rx: m1.x,
      ry: m1.y,
      tileSize,
      canvasWidth,
      canvasHeight,
      d100: m1.d100,
    })!;
    const expected2 = computeUnitHealthBarLayout({
      rx: m2.x,
      ry: m2.y,
      tileSize,
      canvasWidth,
      canvasHeight,
      d100: m2.d100,
    })!;

    // Sélection sur m1
    const mock1 = createMockCanvasContext();
    renderGameCanvas(
      mock1.ctx,
      canvasWidth,
      canvasHeight,
      { ...base, selectedSalvagerId: m1.id },
      anim,
      tileSize,
      0,
      overlay,
    );
    const greenBars1 = mock1.fillRects.filter((r) => r.fillStyle === '#22c55e');
    expect(greenBars1).toHaveLength(1);
    expect(greenBars1[0].x).toBe(expected1.x);
    expect(greenBars1[0].y).toBe(expected1.y);

    // Changement de sélection vers m2
    const mock2 = createMockCanvasContext();
    renderGameCanvas(
      mock2.ctx,
      canvasWidth,
      canvasHeight,
      { ...base, selectedSalvagerId: m2.id },
      anim,
      tileSize,
      0,
      overlay,
    );
    const greenBars2 = mock2.fillRects.filter((r) => r.fillStyle === '#22c55e');
    expect(greenBars2).toHaveLength(1);
    expect(greenBars2[0].x).toBe(expected2.x);
    expect(greenBars2[0].y).toBe(expected2.y);

    // Aucune barre si aucune unité sélectionnée
    const mockNone = createMockCanvasContext();
    const standalone = drawSelectedUnitHealthBar(mockNone.ctx, {
      rx: 2,
      ry: 2,
      tileSize,
      canvasWidth,
      canvasHeight,
      d100: undefined,
    });
    expect(standalone).toBeNull();
    expect(mockNone.fillRects).toHaveLength(0);
  });
});
