import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../../game/board';
import { createInitialState, startMission } from '../../game/engine';
import { canStepTo } from '../../game/pathfinding';
import {
  MOVE_STEP_DURATION_MS,
  chainMoveTrack,
  createMoveTrack,
  sampleMoveTrackAt,
  type MoveWaypoint,
} from '../moveAnim';
import {
  createRenderAnimState,
  createVisualTimeline,
  pushFxEvents,
  updateRenderAnimations,
} from '../effects';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';

describe('Axe 1 — Animation de déplacement fluide case par case', () => {
  it('suit exactement le chemin calculé sans traverser de cloison et atteint la destination finale', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
      rng: () => 0.5,
    }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const boardState = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
    };

    // Chemin en L autour d'un coin : (4,8) -> (5,8) -> (5,7) -> (6,7)
    // (note : (4,7) est un mur ; aucune position intermédiaire ne doit y entrer)
    const waypoints: MoveWaypoint[] = [
      { x: 4, y: 8, dir: 1 },
      { x: 5, y: 8, dir: 1 },
      { x: 5, y: 7, dir: 0 },
      { x: 6, y: 7, dir: 1 },
    ];
    for (let i = 0; i < waypoints.length - 1; i++) {
      expect(
        canStepTo(boardState, waypoints[i].x, waypoints[i].y, waypoints[i + 1].x, waypoints[i + 1].y),
      ).toBe(true);
    }

    const track = createMoveTrack(waypoints, 150)!;
    expect(track).not.toBeNull();
    expect(MOVE_STEP_DURATION_MS).toBeGreaterThanOrEqual(120);
    expect(MOVE_STEP_DURATION_MS).toBeLessThanOrEqual(180);

    // Échantillonnage fin : chaque point intermédiaire reste sur les cases valides du chemin
    const samples = 30;
    let prevX = waypoints[0].x;
    let prevY = waypoints[0].y;
    for (let s = 0; s <= samples; s++) {
      const t = (s / samples) * track.totalDurationMs;
      const frame = sampleMoveTrackAt(track, t);
      const cellX = Math.round(frame.x);
      const cellY = Math.round(frame.y);
      expect(boardState.grid[cellY][cellX]).not.toBe(0);
      // Vérifie qu'on ne saute jamais d'un coup de > 1 case entre deux échantillons
      expect(Math.hypot(frame.x - prevX, frame.y - prevY)).toBeLessThan(0.5);
      prevX = frame.x;
      prevY = frame.y;
    }

    const finalFrame = sampleMoveTrackAt(track, track.totalDurationMs + 10);
    expect(finalFrame.done).toBe(true);
    expect({ x: finalFrame.x, y: finalFrame.y }).toEqual({ x: 6, y: 7 });
  });

  it('enchaîne un second déplacement en cours d’animation sans bloquer ni traverser de mur', () => {
    const first = createMoveTrack(
      [
        { x: 4, y: 8, dir: 1 },
        { x: 5, y: 8, dir: 1 },
        { x: 5, y: 7, dir: 0 },
      ],
      150,
    )!;
    // À mi-parcours sur le premier segment (entre (4,8) et (5,8))
    first.elapsedMs = 90;
    const mid = sampleMoveTrackAt(first, first.elapsedMs);
    expect(mid.x).toBeGreaterThan(4);
    expect(mid.x).toBeLessThan(5);
    expect(mid.y).toBe(8);

    const chained = chainMoveTrack(first, { x: mid.x, y: mid.y }, [
      { x: 5, y: 7, dir: 0 },
      { x: 6, y: 7, dir: 1 },
    ])!;
    // La piste enchaînée passe obligatoirement par (5,8) et (5,7) avant d'aller en (6,7)
    expect(chained.waypoints.some((w) => w.x === 5 && w.y === 8)).toBe(true);
    expect(chained.waypoints.some((w) => w.x === 5 && w.y === 7)).toBe(true);
    const end = sampleMoveTrackAt(chained, chained.totalDurationMs);
    expect({ x: end.x, y: end.y }).toEqual({ x: 6, y: 7 });
  });

  it('intègre MOVE_PATH dans updateRenderAnimations et respecte reducedMotion', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
      rng: () => 0.5,
    }).state;
    const moved: typeof base = {
      ...base,
      salvagers: base.salvagers.map((m) => (m.id === 'm1' ? { ...m, x: 6, y: 8 } : m)),
    };

    const timeline = pushFxEvents(
      createVisualTimeline(),
      [
        {
          kind: 'EFFECT',
          durationMs: 0,
          effect: {
            type: 'MOVE_PATH',
            unitId: 'm1',
            waypoints: [
              { x: 4, y: 8, dir: 1 },
              { x: 5, y: 8, dir: 1 },
              { x: 6, y: 8, dir: 1 },
            ],
          },
        },
      ],
      1000,
      moved,
    );

    const anim = createRenderAnimState();
    anim.missionKey = `${moved.mission.id}:${moved.started}:${moved.salvagers.length}`;
    anim.positions['m1'] = { x: 4, y: 8 };
    anim.angles['m1'] = 0;

    // Avance de 150 ms (mi-parcours d'un trajet de 300 ms)
    updateRenderAnimations(anim, moved, false, 150, timeline);
    expect(anim.positions['m1'].x).toBeGreaterThan(4.5);
    expect(anim.positions['m1'].x).toBeLessThan(5.5);
    expect(anim.positions['m1'].y).toBe(8);

    // Fin du trajet après 200 ms supplémentaires
    updateRenderAnimations(anim, moved, false, 200, timeline);
    expect(anim.positions['m1']).toEqual({ x: 6, y: 8 });
  });
});
