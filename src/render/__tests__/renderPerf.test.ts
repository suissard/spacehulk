import { describe, expect, it } from 'vitest';
import { applyGameAction, createInitialState } from '../../game/engine';
import type { GameState } from '../../game/types';
import { clearStaticBoardCache, getMemoizedHoverReach, parseTileKeyPoints } from '../drawBoard';
import { computeFrameLerpFactor } from '../effects';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';

describe('render performance helpers (M5)', () => {
  it('makes LERP factor refresh-rate independent (two 120Hz steps == one 60Hz step)', () => {
    const dt60 = 1000 / 60;
    const dt120 = 1000 / 120;
    const f60 = computeFrameLerpFactor(0.24, dt60);
    expect(f60).toBeCloseTo(0.24, 6);

    // Deux pas à 120 Hz doivent avancer exactement de la même fraction qu'un pas à 60 Hz
    const f120 = computeFrameLerpFactor(0.24, dt120);
    const remainingAfterTwo120 = (1 - f120) * (1 - f120);
    const remainingAfterOne60 = 1 - f60;
    expect(remainingAfterTwo120).toBeCloseTo(remainingAfterOne60, 6);

    // dt = 0 → aucun déplacement ; base >= 1 → instantané
    expect(computeFrameLerpFactor(0.24, 0)).toBe(0);
    expect(computeFrameLerpFactor(1, dt120)).toBe(1);
  });

  it('parses tile key strings into numeric Points', () => {
    expect(parseTileKeyPoints(['3,7', '12,0', 'invalid', '5,'])).toEqual([
      { x: 3, y: 7 },
      { x: 12, y: 0 },
      { x: 5, y: 0 },
    ]);
  });

  it('memoizes hovered spored reach and invalidates on state change', () => {
    clearStaticBoardCache();
    const base = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 1,
    }).state;

    const spored = {
      id: 's1',
      x: 6,
      y: 8,
      dir: 3 as const,
      ap: 6,
      actedThisTurn: false,
      alive: true,
    };
    const state1: GameState = { ...base, spored: [spored] };

    const r1 = getMemoizedHoverReach(state1, spored);
    const r2 = getMemoizedHoverReach(state1, spored);
    expect(r2).toBe(r1);
    expect(r1.tiles.length).toBeGreaterThan(0);

    // Changement de référence sur `doors` → recalcule
    const state2: GameState = { ...state1, doors: { ...state1.doors } };
    const r3 = getMemoizedHoverReach(state2, spored);
    expect(r3).not.toBe(r1);
  });
});
