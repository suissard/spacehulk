import { describe, expect, it } from 'vitest';
import { buildBoardFromMission, DIR_DX, DIR_DY, getEdgeKey } from '../../game/board';
import { buildProceduralMission } from '../../game/generator';
import { DECAL_LIMITS, computeDecalIntensity, generateBoardDecals } from '../boardDecals';

describe('procedural board decals (determinism, readability bounds, intensity scaling)', () => {
  it('generates identical decals deterministically for the same mission seed', () => {
    const mission = buildProceduralMission(12);
    const board = buildBoardFromMission(mission);

    const first = generateBoardDecals({
      mission,
      missionIndex: 11,
      grid: board.grid,
      doors: board.doors,
      blackBoxPos: board.blackBoxPos,
    });
    const second = generateBoardDecals({
      mission,
      missionIndex: 11,
      grid: board.grid,
      doors: board.doors,
      blackBoxPos: board.blackBoxPos,
    });

    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThan(0);
  });

  it('respects opacity, density, and exclusion rules (no wall, entry, Black Box, or double-door tiles)', () => {
    for (const seed of [1, 5, 20, 50]) {
      const mission = buildProceduralMission(seed);
      const board = buildBoardFromMission(mission);
      const decals = generateBoardDecals({
        mission,
        missionIndex: seed - 1,
        grid: board.grid,
        doors: board.doors,
        blackBoxPos: board.blackBoxPos,
      });

      let walkable = 0;
      for (const row of board.grid) {
        for (const t of row) {
          if (t !== 0) walkable++;
        }
      }

      // Densité bornée
      expect(decals.length).toBeLessThanOrEqual(Math.ceil(walkable * DECAL_LIMITS.MAX_DENSITY));

      const seenTiles = new Set<string>();
      for (const d of decals) {
        const key = `${d.x},${d.y}`;
        expect(seenTiles.has(key)).toBe(false);
        seenTiles.add(key);

        const tile = board.grid[d.y][d.x];
        expect(tile).not.toBe(0);
        expect(tile).not.toBe(5);
        if (board.blackBoxPos) {
          expect(d.x === board.blackBoxPos.x && d.y === board.blackBoxPos.y).toBe(false);
        }

        // Opacité faible garantie
        expect(d.opacity).toBeGreaterThanOrEqual(DECAL_LIMITS.MIN_OPACITY);
        expect(d.opacity).toBeLessThanOrEqual(DECAL_LIMITS.MAX_OPACITY);

        // Éloignement des arêtes de portes
        let doorEdges = 0;
        for (let dir = 0; dir < 4; dir++) {
          const nx = d.x + DIR_DX[dir];
          const ny = d.y + DIR_DY[dir];
          if (board.doors[getEdgeKey(d.x, d.y, nx, ny)]) {
            doorEdges++;
          }
        }
        expect(doorEdges).toBeLessThan(2);
      }
    }
  });

  it('scales decal intensity monotonically with mission number up to a capped ceiling', () => {
    const i1 = computeDecalIntensity(1);
    const i5 = computeDecalIntensity(5);
    const i20 = computeDecalIntensity(20);
    const i50 = computeDecalIntensity(50);
    const i200 = computeDecalIntensity(200);

    expect(i1).toBeLessThan(i5);
    expect(i5).toBeLessThan(i20);
    expect(i20).toBeLessThan(i50);
    expect(i50).toBeLessThanOrEqual(1);
    expect(i200).toBeLessThanOrEqual(1);
  });
});
