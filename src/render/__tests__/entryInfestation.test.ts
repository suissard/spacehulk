import { describe, expect, it, vi } from 'vitest';
import { buildBoardFromMission } from '../../game/board';
import { createInitialState, startMission } from '../../game/engine';
import { buildProceduralMission } from '../../game/generator';

import { computeAllEnemyThreats } from '../../game/pathfinding';
import { drawBoardLayers } from '../drawBoard';
import { createRenderAnimState } from '../effects';
import { drawEffects } from '../effects';
import {
  drawDisabledEntryEyes,
  drawEntryInfestationAround,
  drawEntryTileVisual,
  generateEntryInfestation,
  getEntryPointDirection,
  getEntryPointDirections,
} from '../entryInfestation';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';

function makeMockCtx() {
  const gradient = { addColorStop: vi.fn() };
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    setLineDash: vi.fn(),
    createRadialGradient: vi.fn(() => gradient),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineDashOffset: 0,
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    shadowColor: '',
    shadowBlur: 0,
  } as unknown as CanvasRenderingContext2D;
}

describe('Spored entry point arrows and surrounding fungal infestation', () => {
  it('resolves entry arrow directions pointing toward every open contact border', () => {
    const m1 = buildBoardFromMission(REFERENCE_MISSIONS[0]);
    expect(getEntryPointDirection(m1.grid, 19, 5)).toBe(2); // Sud -> (19,6)
    expect(getEntryPointDirection(m1.grid, 19, 9)).toBe(0); // Nord -> (19,8)
    expect(getEntryPointDirection(m1.grid, 14, 12)).toBe(1); // Est -> (15,12)
    expect(getEntryPointDirection(m1.grid, 16, 12)).toBe(3); // Ouest -> (15,12)

    const m4 = buildBoardFromMission(REFERENCE_MISSIONS[3]);
    expect(getEntryPointDirection(m4.grid, 8, 0)).toBe(2); // Sud
    expect(getEntryPointDirection(m4.grid, 0, 6)).toBe(1); // Est
    expect(getEntryPointDirection(m4.grid, 16, 6)).toBe(3); // Ouest
    expect(getEntryPointDirection(m4.grid, 8, 12)).toBe(0); // Nord

    // Entrée au contact de plusieurs bords praticables (Nord, Est et Sud)
    const multiContactGrid = [
      [0, 1, 0],
      [0, 5, 1],
      [0, 1, 0],
    ] as const;
    expect(
      getEntryPointDirections(
        multiContactGrid.map((r) => [...r]),
        1,
        1,
      ),
    ).toEqual([0, 1, 2]);
  });

  it('generates deterministic entry visuals, wall rims, and surrounding floor infestation without touching walls or entries', () => {
    const mission = buildProceduralMission(15);
    const board = buildBoardFromMission(mission);

    const first = generateEntryInfestation({
      mission,
      missionIndex: 14,
      grid: board.grid,
      doors: board.doors,
    });
    const second = generateEntryInfestation({
      mission,
      missionIndex: 14,
      grid: board.grid,
      doors: board.doors,
    });

    expect(first).toEqual(second);
    expect(first.entries).toHaveLength(board.entryPoints.length);
    expect(first.wallRims.length).toBeGreaterThan(0);
    expect(first.floorPatches.length).toBeGreaterThanOrEqual(board.entryPoints.length);

    for (const patch of first.floorPatches) {
      const t = board.grid[patch.y][patch.x];
      expect(t).not.toBe(0);
      expect(t).not.toBe(5);
      expect([1, 2]).toContain(patch.dist);
    }
  });

  it('draws green arrows and surrounding fungal infestation while skipping fire and Black Box tiles', () => {
    const board = buildBoardFromMission(REFERENCE_MISSIONS[0]);
    const data = generateEntryInfestation({
      mission: REFERENCE_MISSIONS[0],
      missionIndex: 0,
      grid: board.grid,
      doors: board.doors,
    });

    const ctx = makeMockCtx();
    const fireTile = data.floorPatches[0];
    const boxTile = data.floorPatches[1];

    drawEntryInfestationAround(
      ctx,
      data,
      36,
      fireTile ? { [`${fireTile.x},${fireTile.y}`]: true } : {},
      boxTile ? { x: boxTile.x, y: boxTile.y } : null,
    );

    expect(ctx.ellipse).toHaveBeenCalled();
    expect(ctx.quadraticCurveTo).toHaveBeenCalled();

    const arrowCtx = makeMockCtx();
    drawEntryTileVisual(arrowCtx, data.entries[0], 36, 1000, true);
    expect(arrowCtx.createRadialGradient).toHaveBeenCalled();
    expect(arrowCtx.rotate).toHaveBeenCalledTimes(1);
    expect(arrowCtx.fill).toHaveBeenCalled();
    expect(arrowCtx.stroke).toHaveBeenCalled();

    // Entrée multi-directionnelle : dessine une flèche par direction de contact
    const multiCtx = makeMockCtx();
    drawEntryTileVisual(multiCtx, { x: 1, y: 1, dirs: [0, 1, 2], variantSeed: 42 }, 36, 1000, true);
    expect(multiCtx.rotate).toHaveBeenCalledTimes(3);
  });

  it('draws lurking glowing eyes without arrows when an entry point is disabled', () => {
    const entry = { x: 19, y: 5, dirs: [2] as (0 | 1 | 2 | 3)[], variantSeed: 7 };
    const disabledCtx = makeMockCtx();
    drawEntryTileVisual(disabledCtx, entry, 36, 1000, true, true);

    // Aucun tracé de flèche (moveTo/lineTo), uniquement la brèche sombre + yeux luisants (ellipse/arc)
    expect(disabledCtx.moveTo).not.toHaveBeenCalled();
    expect(disabledCtx.lineTo).not.toHaveBeenCalled();
    expect(disabledCtx.ellipse).toHaveBeenCalled();
    expect(disabledCtx.arc).toHaveBeenCalled();

    const eyesCtx = makeMockCtx();
    drawDisabledEntryEyes(eyesCtx, entry, 36, 1000, false);
    expect(eyesCtx.createRadialGradient).toHaveBeenCalled();
    expect(eyesCtx.ellipse).toHaveBeenCalled();

    // Deux spawns désactivés différents utilisent la même animation synchronisée d'yeux
    const fillsA: string[] = [];
    const fillsB: string[] = [];
    const ctxA = makeMockCtx();
    const ctxB = makeMockCtx();
    (ctxA.fill as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => {
      if (typeof ctxA.fillStyle === 'string') fillsA.push(ctxA.fillStyle);
    });
    (ctxB.fill as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => {
      if (typeof ctxB.fillStyle === 'string') fillsB.push(ctxB.fillStyle);
    });
    drawDisabledEntryEyes(ctxA, { x: 1, y: 1, dirs: [2], variantSeed: 7 }, 36, 1250, false);
    drawDisabledEntryEyes(ctxB, { x: 8, y: 9, dirs: [2], variantSeed: 999 }, 36, 1250, false);
    expect(fillsA).toEqual(fillsB);
  });

  it('darkens unseen tiles strongly while highlighting tiles in Salvager field of view', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
      rng: () => 0.5,
    }).state;
    const fillStyles: string[] = [];
    const ctx = makeMockCtx();
    (ctx.fillRect as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => {
      if (typeof ctx.fillStyle === 'string') fillStyles.push(ctx.fillStyle);
    });

    const anim = createRenderAnimState();
    const threats = computeAllEnemyThreats(base);
    drawBoardLayers(ctx, 20 * 32, 16 * 32, base, anim, threats, 32, 1000, {
      hoverTile: null,
      clickFeedback: null,
      reducedMotion: true,
    });

    expect(fillStyles).toContain('rgba(2, 5, 14, 0.76)');
    expect(fillStyles).toContain('rgba(241, 245, 249, 0.08)');
  });

  it('highlights the hovered Spored reachable zone in fungal green on the board', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const state = {
      ...base,
      showEnemyRange: false,
      spored: [
        { id: 's1', x: 15, y: 8, dir: 3 as const, ap: 6, actedThisTurn: false, alive: true },
      ],
    };

    const strokeStyles: string[] = [];
    const ctx = makeMockCtx();
    (ctx.strokeRect as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => {
      strokeStyles.push(String(ctx.strokeStyle));
    });

    const anim = createRenderAnimState();
    const threats = computeAllEnemyThreats(state);
    drawBoardLayers(ctx, 20 * 32, 16 * 32, state, anim, threats, 32, 1000, {
      hoverTile: { x: 15, y: 8 },
      clickFeedback: null,
      reducedMotion: true,
    });

    // Même lorsque showEnemyRange=false, le survol d'un Sporulé met sa zone atteignable en valeur en vert fongique
    expect(strokeStyles).toContain('rgba(190, 242, 100, 0.92)');
    expect(strokeStyles).toContain('#bef264');
  });

  it('renders yellow multi-bullet bursts and wall-impact spark flashes', () => {
    const ctx = makeMockCtx();
    const effect = {
      type: 'LASER' as const,
      x1: 4,
      y1: 8,
      x2: 9,
      y2: 8,
      color: '#facc15',
      hit: false,
      start: 1000,
      expires: 1340,
      burst: [
        { ex: 18.9, ey: 8.3, delay: 0, hitWall: true, hitTarget: false },
        { ex: 18.9, ey: 8.6, delay: 0.08, hitWall: true, hitTarget: false },
      ],
    };

    // En plein vol (p ≈ 0.25) : traînées jaunes multiples
    drawEffects(ctx, [effect], 32, 1085);
    expect(ctx.moveTo).toHaveBeenCalled();
    expect(ctx.lineTo).toHaveBeenCalled();

    // À l'impact sur le mur (p ≈ 0.85) : éclats d'impact métallique
    const impactCtx = makeMockCtx();
    drawEffects(impactCtx, [effect], 32, 1290);
    expect(impactCtx.arc).toHaveBeenCalled();
    expect(impactCtx.stroke).toHaveBeenCalled();
  });
});
