import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../../game/board';
import { getBodyMass } from '../../game/d100';
import { fireRiveterAt } from '../../game/combat';
import { createInitialState, applyGameAction } from '../../game/engine';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { enemyCompositionOf } from '../../game/enemyProfile';
import type { GameState, TileType } from '../../game/types';
import { simulateKillPhysics, type KillPhysicsBoard } from '../killPhysics';

function openBoard(cols = 20, rows = 9): KillPhysicsBoard {
  const grid: TileType[][] = Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, (__, x) =>
      x === 0 || y === 0 || x === cols - 1 || y === rows - 1 ? 0 : 1,
    ),
  );
  return { cols, rows, grid, doors: {}, barrierTiles: {} };
}

describe('physique de mort — Étape 1 : projection selon force, masse et obstacles', () => {
  it('projette à l’opposé de la direction de l’impact (orthogonal et diagonal)', () => {
    const board = openBoard(24, 15);
    const east = simulateKillPhysics(
      {
        x: 6,
        y: 7,
        originX: 3,
        originY: 7,
        force: 2.0,
        mass: 1.0,
        bodyId: 'spored_host',
        color: '#a3e635',
        seed: 1,
      },
      board,
    );
    expect(east.dirX).toBeCloseTo(1, 6);
    expect(east.dirY).toBeCloseTo(0, 6);
    expect(east.endX).toBeGreaterThan(east.startX + 2);
    expect(east.endY).toBeCloseTo(east.startY, 6);

    const diag = simulateKillPhysics(
      {
        x: 10,
        y: 10,
        originX: 13,
        originY: 7,
        force: 2.0,
        mass: 1.0,
        bodyId: 'spored_host',
        color: '#a3e635',
        seed: 2,
      },
      board,
    );
    expect(diag.dirX).toBeLessThan(0);
    expect(diag.dirY).toBeGreaterThan(0);
    expect(diag.endX).toBeLessThan(diag.startX);
    expect(diag.endY).toBeGreaterThan(diag.startY);
  });

  it('à force égale, projette un monstre léger plus loin qu’un monstre lourd (Mycète-Mère < Sporulé < Rampant)', () => {
    const board = openBoard(30, 9);
    const force = 3.2;

    const creeper = simulateKillPhysics(
      {
        x: 5,
        y: 4,
        originX: 2,
        originY: 4,
        force,
        mass: getBodyMass('spored_creeper'),
        bodyId: 'spored_creeper',
        color: '#a3e635',
        seed: 10,
      },
      board,
    );
    const spored = simulateKillPhysics(
      {
        x: 5,
        y: 4,
        originX: 2,
        originY: 4,
        force,
        mass: getBodyMass('spored_host'),
        bodyId: 'spored_host',
        color: '#a3e635',
        seed: 10,
      },
      board,
    );
    const brute = simulateKillPhysics(
      {
        x: 5,
        y: 4,
        originX: 2,
        originY: 4,
        force,
        mass: getBodyMass('spored_brute'),
        bodyId: 'spored_brute',
        color: '#a3e635',
        seed: 10,
      },
      board,
    );
    const mother = simulateKillPhysics(
      {
        x: 5,
        y: 4,
        originX: 2,
        originY: 4,
        force,
        mass: getBodyMass('mycelium_mother'),
        bodyId: 'mycelium_mother',
        color: '#a3e635',
        seed: 10,
      },
      board,
    );

    expect(creeper.distance).toBeGreaterThan(spored.distance);
    expect(spored.distance).toBeGreaterThan(brute.distance);
    expect(brute.distance).toBeGreaterThan(mother.distance);
    expect(mother.distance).toBeLessThan(spored.distance * 0.4);
  });

  it('fait varier linéairement la distance avec la force dans la plage utile', () => {
    const board = openBoard(40, 9);
    const forces = [1.0, 2.0, 3.0, 4.0];
    const distances = forces.map(
      (force) =>
        simulateKillPhysics(
          {
            x: 5,
            y: 4,
            originX: 2,
            originY: 4,
            force,
            mass: 1.0,
            bodyId: 'spored_host',
            color: '#a3e635',
            seed: 42,
          },
          board,
        ).distance,
    );

    // Chaque incrément +1.0 de force ajoute la même distance (~1.5 cases)
    const step1 = distances[1] - distances[0];
    const step2 = distances[2] - distances[1];
    const step3 = distances[3] - distances[2];
    expect(step1).toBeGreaterThan(1.3);
    expect(Math.abs(step2 - step1)).toBeLessThan(0.08);
    expect(Math.abs(step3 - step2)).toBeLessThan(0.08);
  });

  it('arrête la projection sur une cloison, un sas fermé ou une barrière CEM', () => {
    // Mur en x=8
    const wallBoard = openBoard(16, 7);
    wallBoard.grid[3][8] = 0;
    const hitWall = simulateKillPhysics(
      {
        x: 6,
        y: 3,
        originX: 3,
        originY: 3,
        force: 3.2,
        mass: 1.0,
        bodyId: 'spored_host',
        color: '#a3e635',
        seed: 7,
      },
      wallBoard,
    );
    expect(hitWall.hitWall).toBe(true);
    expect(hitWall.endX).toBeLessThan(8);
    expect(hitWall.endX).toBeGreaterThan(7.5);

    // Sas fermé entre x=7 et x=8
    const doorKey = getEdgeKey(7, 3, 8, 3);
    const doorBoard = openBoard(16, 7);
    doorBoard.doors = {
      [doorKey]: { x1: 7, y1: 3, x2: 8, y2: 3, open: false },
    };
    const hitDoor = simulateKillPhysics(
      {
        x: 6,
        y: 3,
        originX: 3,
        originY: 3,
        force: 3.2,
        mass: 1.0,
        bodyId: 'spored_host',
        color: '#a3e635',
        seed: 7,
      },
      doorBoard,
    );
    expect(hitDoor.hitWall).toBe(true);
    expect(hitDoor.endX).toBeLessThan(8);

    // Sas ouvert : traverse librement
    const openDoorBoard: KillPhysicsBoard = {
      ...doorBoard,
      doors: { [doorKey]: { x1: 7, y1: 3, x2: 8, y2: 3, open: true } },
    };
    const throughDoor = simulateKillPhysics(
      {
        x: 6,
        y: 3,
        originX: 3,
        originY: 3,
        force: 3.2,
        mass: 1.0,
        bodyId: 'spored_host',
        color: '#a3e635',
        seed: 7,
      },
      openDoorBoard,
    );
    expect(throughDoor.endX).toBeGreaterThan(8.5);
  });

  it('émet un événement KILL_PHYSICS déterministe à la mort d’un Sporulé sans modifier les règles', () => {
    const start = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 17,
    }).state;
    const doorKey = getEdgeKey(4, 8, 5, 8);
    const state: GameState = {
      ...start,
      doors: { ...start.doors, [doorKey]: { ...start.doors[doorKey], open: true } },
      salvagers: start.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, ranged: 'SONIC_CANNON', isTorch: false } : u,
      ),
      spored: [
        {
          id: 's_kill',
          x: 6,
          y: 8,
          dir: 3,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          composition: enemyCompositionOf('spored'),
          d100: { hp: 1, maxHp: 28, integrity: 30, maxIntegrity: 30, energy: 0, maxEnergy: 0 },
        },
      ],
    };

    const resA = fireRiveterAt(state, 'm1', 's_kill', false, { rng: () => 0.05 });
    const resB = fireRiveterAt(state, 'm1', 's_kill', false, { rng: () => 0.05 });
    expect(resA.state.spored[0].alive).toBe(false);

    const physA = resA.state.fx.find(
      (f) => f.kind === 'EFFECT' && f.effect.type === 'KILL_PHYSICS',
    );
    const physB = resB.state.fx.find(
      (f) => f.kind === 'EFFECT' && f.effect.type === 'KILL_PHYSICS',
    );
    expect(physA).toBeDefined();
    expect(physA).toEqual(physB);
    if (physA && physA.kind === 'EFFECT' && physA.effect.type === 'KILL_PHYSICS') {
      expect(physA.effect.force).toBeGreaterThan(0);
      expect(physA.effect.kind).toBe('sonic');
      expect(physA.effect.mass).toBe(1.0);
    }
  });
});
