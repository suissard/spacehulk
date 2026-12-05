import { describe, expect, it } from 'vitest';
import { createInitialState, startMission } from '../../game/engine';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { computeContrastRatio } from '../../utils/actionVariants';
import {
  BOARD_FOG_OVERLAY,
  BOARD_PERIMETER_COLOR,
  BOARD_VOID_BG,
  BOARD_VOID_HATCH,
  BOARD_WALL_COLOR,
  clearStaticBoardCache,
  drawBoardLayers,
} from '../drawBoard';
import { createRenderAnimState } from '../effects';

interface RecordedOp {
  op: 'fillRect' | 'stroke' | 'strokeRect';
  style: string;
  lineWidth: number;
}

function createMockCtx() {
  const ops: RecordedOp[] = [];
  const stateStack: Array<{ fillStyle: string; strokeStyle: string; lineWidth: number }> = [];
  let fillStyle = '#000000';
  let strokeStyle = '#000000';
  let lineWidth = 1;

  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v: string) {
      fillStyle = v;
    },
    get strokeStyle() {
      return strokeStyle;
    },
    set strokeStyle(v: string) {
      strokeStyle = v;
    },
    get lineWidth() {
      return lineWidth;
    },
    set lineWidth(v: number) {
      lineWidth = v;
    },
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    save() {
      stateStack.push({ fillStyle, strokeStyle, lineWidth });
    },
    restore() {
      const prev = stateStack.pop();
      if (prev) {
        fillStyle = prev.fillStyle;
        strokeStyle = prev.strokeStyle;
        lineWidth = prev.lineWidth;
      }
    },
    setTransform() {},
    translate() {},
    rotate() {},
    scale() {},
    rect() {},
    clip() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
    setLineDash() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    fill() {},
    fillText() {},
    strokeText() {},
    measureText: () => ({ width: 20 }),
    drawImage() {},
    fillRect() {
      ops.push({ op: 'fillRect', style: fillStyle, lineWidth });
    },
    stroke() {
      ops.push({ op: 'stroke', style: strokeStyle, lineWidth });
    },
    strokeRect() {
      ops.push({ op: 'strokeRect', style: strokeStyle, lineWidth });
    },
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
}

describe('P1 — Bords de carte lisibles et contraste hors-carte / plateau', () => {
  it('augmente nettement le contraste entre la bordure de carte et le hors-carte', () => {
    const previousContrast = computeContrastRatio(BOARD_WALL_COLOR, '#08090a');
    const newVoidContrast = computeContrastRatio(BOARD_PERIMETER_COLOR, BOARD_VOID_BG);
    const newTileContrast = computeContrastRatio(BOARD_PERIMETER_COLOR, '#101419');

    // Avant : ~1.9:1 ; après : ~8.1:1 sur le hors-carte et ~6.9:1 sur les cases sombres
    expect(previousContrast).toBeLessThan(2.2);
    expect(newVoidContrast).toBeGreaterThan(7.5);
    expect(newTileContrast).toBeGreaterThan(6.5);
    expect(newVoidContrast).toBeGreaterThan(previousContrast * 3);
  });

  it('dessine le fond hors-carte hachuré puis la bordure périmétrique épaisse au-dessus du brouillard (mobile 390px et bureau 1280px)', () => {
    clearStaticBoardCache();
    const state = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const anim = createRenderAnimState();
    const emptyThreats = {
      sporedTiles: new Set<string>(),
      blipTiles: new Set<string>(),
      threatenedSalvagerIds: new Set<string>(),
    };

    for (const tileSize of [16, 40]) {
      clearStaticBoardCache();
      const { ctx, ops } = createMockCtx();
      drawBoardLayers(
        ctx,
        state.cols * tileSize,
        state.rows * tileSize,
        state,
        anim,
        emptyThreats,
        tileSize,
        1000,
        { hoverTile: null, clickFeedback: null, reducedMotion: true, cleanMode: false, dpr: 1 },
      );

      const voidFillIdx = ops.findIndex((o) => o.op === 'fillRect' && o.style === BOARD_VOID_BG);
      const voidHatchIdx = ops.findIndex((o) => o.op === 'stroke' && o.style === BOARD_VOID_HATCH);
      const lastFogIdx = ops.reduce(
        (acc, o, i) => (o.op === 'fillRect' && o.style === BOARD_FOG_OVERLAY ? i : acc),
        -1,
      );
      const perimeterIdx = ops.findIndex(
        (o) => o.op === 'stroke' && o.style === BOARD_PERIMETER_COLOR && o.lineWidth >= 2.5,
      );

      expect(voidFillIdx).toBeGreaterThanOrEqual(0);
      expect(voidHatchIdx).toBeGreaterThan(voidFillIdx);
      expect(lastFogIdx).toBeGreaterThan(voidHatchIdx);
      expect(perimeterIdx).toBeGreaterThan(lastFogIdx);
    }
  });
});
