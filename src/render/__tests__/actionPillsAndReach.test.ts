import { describe, expect, it } from 'vitest';
import { getActionableDoorsForSalvager, getEdgeKey } from '../../game/board';
import { createInitialState, startMission } from '../../game/engine';
import { getActionableLootForSalvager, getLootPillPosition } from '../../game/loot';
import { LOOT_CATALOG } from '../../game/lootCatalog';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { clearStaticBoardCache, drawActionPills, drawBoardLayers } from '../drawBoard';
import { createRenderAnimState } from '../effects';

interface MockDrawState {
  fillRects: Array<{ x: number; y: number; w: number; h: number; fillStyle: string }>;
  arcs: Array<{ x: number; y: number; r: number; strokeStyle: string; fillStyle: string }>;
  texts: Array<{ text: string; x: number; y: number }>;
}

function createSpyCtx(): { ctx: CanvasRenderingContext2D; rec: MockDrawState } {
  const rec: MockDrawState = { fillRects: [], arcs: [], texts: [] };
  const stack: Array<{ fillStyle: string; strokeStyle: string; lineWidth: number }> = [];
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
      stack.push({ fillStyle, strokeStyle, lineWidth });
    },
    restore() {
      const p = stack.pop();
      if (p) {
        fillStyle = p.fillStyle;
        strokeStyle = p.strokeStyle;
        lineWidth = p.lineWidth;
      }
    },
    setTransform() {},
    translate() {},
    rotate() {},
    scale() {},
    rect() {},
    roundRect() {},
    clip() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
    setLineDash() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc(x: number, y: number, r: number) {
      rec.arcs.push({ x, y, r, strokeStyle, fillStyle });
    },
    ellipse() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    fill() {},
    fillText(text: string, x: number, y: number) {
      rec.texts.push({ text, x, y });
    },
    strokeText() {},
    measureText: (t: string) => ({ width: t.length * 6 }),
    drawImage() {},
    fillRect(x: number, y: number, w: number, h: number) {
      rec.fillRects.push({ x, y, w, h, fillStyle });
    },
    stroke() {},
    strokeRect() {},
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, rec };
}

describe('Rendu cases vertes, caisses métalliques et pastilles cliquables', () => {
  it('indique en vert les cases atteignables (portes comprises) et dessine les caisses + pastilles', () => {
    clearStaticBoardCache();
    const mission = {
      ...REFERENCE_MISSIONS[0],
      loot: [
        { id: 'loot-1', kind: 'RELIC' as const, rarity: 'RARE' as const, x: 5, y: 8, value: LOOT_CATALOG.RELIC.value },
      ],
    };
    const base = startMission(createInitialState(0, mission), 0, false, { rng: () => 0.5 }, mission).state;
    const tileSize = 32;

    // 1. Sas fermé devant Lask (4,8)|(5,8) : cases derrière le sas (5,8), (6,8), (7,8) surlignées en vert
    const { ctx: ctxClosed, rec: recClosed } = createSpyCtx();
    const threats = {
      sporedTiles: new Set<string>(),
      blipTiles: new Set<string>(),
      threatenedSalvagerIds: new Set<string>(),
    };
    drawBoardLayers(
      ctxClosed,
      base.cols * tileSize,
      base.rows * tileSize,
      base,
      createRenderAnimState(),
      threats,
      tileSize,
      1000,
      { hoverTile: null, clickFeedback: null, reducedMotion: true, cleanMode: false },
    );

    const greenAt58 = recClosed.fillRects.some(
      (r) =>
        typeof r.fillStyle === 'string' &&
        r.fillStyle.includes('34, 197, 94') &&
        Math.floor(r.x / tileSize) === 5 &&
        Math.floor(r.y / tileSize) === 8,
    );
    const greenAt78 = recClosed.fillRects.some(
      (r) =>
        typeof r.fillStyle === 'string' &&
        r.fillStyle.includes('34, 197, 94') &&
        Math.floor(r.x / tileSize) === 7 &&
        Math.floor(r.y / tileSize) === 8,
    );
    expect(greenAt58).toBe(true);
    expect(greenAt78).toBe(true);

    // Caisses métalliques entassées : faces acier (#334155 / #475569) sur la case (5,8)
    const metalCrateRects = recClosed.fillRects.filter(
      (r) =>
        typeof r.fillStyle === 'string' &&
        (r.fillStyle === '#334155' || r.fillStyle === '#475569') &&
        Math.floor(r.x / tileSize) === 5 &&
        Math.floor(r.y / tileSize) === 8,
    );
    expect(metalCrateRects.length).toBeGreaterThanOrEqual(3);

    // Pastille de porte à portée dessinée sur l'arête (4,8)|(5,8), pas de pastille butin tant que le sas est fermé
    const doorPillSpy = createSpyCtx();
    drawActionPills(doorPillSpy.ctx, base, tileSize, 1000, true);
    const actionableDoors = getActionableDoorsForSalvager(base, base.salvagers[0]);
    expect(actionableDoors).toHaveLength(1);
    expect(
      doorPillSpy.rec.arcs.some(
        (a) =>
          Math.abs(a.x - actionableDoors[0].edgeCenter.x * tileSize) < 0.5 &&
          Math.abs(a.y - actionableDoors[0].edgeCenter.y * tileSize) < 0.5,
      ),
    ).toBe(true);
    expect(doorPillSpy.rec.texts.some((t) => t.text.includes('1 PA'))).toBe(false);

    // 2. Une fois le sas ouvert : la pastille du butin à portée apparaît au-dessus des caisses
    const d1 = getEdgeKey(4, 8, 5, 8);
    const opened = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
    };
    const openPillSpy = createSpyCtx();
    drawActionPills(openPillSpy.ctx, opened, tileSize, 1000, true);
    const actionableLoot = getActionableLootForSalvager(opened, opened.salvagers[0]);
    expect(actionableLoot).toHaveLength(1);
    const lootPos = getLootPillPosition(opened, actionableLoot[0]);
    expect(
      openPillSpy.rec.texts.some(
        (t) =>
          t.text === '↑ 1 PA' &&
          Math.abs(t.x - lootPos.x * tileSize) < 0.5 &&
          Math.abs(t.y - lootPos.y * tileSize) < 2,
      ),
    ).toBe(true);
  });
});
