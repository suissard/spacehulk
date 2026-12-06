import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../../game/board';
import { KILL_PHYSICS_CONSTANTS, getBodyMass } from '../../game/d100';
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

describe('physique de mort — Étape 2 : impact sur obstacle, rebond et explosion murale', () => {
  it('déclenche une explosion en gerbe au-dessus du seuil de vitesse résiduelle', () => {
    const board = openBoard(12, 7);
    board.grid[3][7] = 0; // mur juste derrière en x=7
    const sim = simulateKillPhysics(
      {
        x: 6,
        y: 3,
        originX: 3,
        originY: 3,
        force: 3.2, // v0 = 19.2 > 8.5
        mass: 1.0,
        bodyId: 'spored_host',
        color: '#a3e635',
        seed: 101,
      },
      board,
    );

    expect(sim.hitWall).toBe(true);
    expect(sim.impactSpeed).toBeGreaterThanOrEqual(KILL_PHYSICS_CONSTANTS.EXPLODE_SPEED_THRESHOLD);
    expect(sim.exploded).toBe(true);
    expect(sim.bounces).toBe(0);
    expect(sim.impacts).toHaveLength(1);
    expect(sim.impacts[0].kind).toBe('EXPLOSION');
    expect(sim.endX).toBeLessThan(7);
  });

  it('fait rebondir avec amortissement sous le seuil et borne le nombre de rebonds', () => {
    // Couloir étroit de 2 cases (x=4..5) fermé par des murs en x=3 et x=6
    const board = openBoard(10, 7);
    for (let y = 0; y < 7; y++) {
      board.grid[y][3] = 0;
      board.grid[y][6] = 0;
    }

    // Vitesse sous le seuil d'explosion (force 1.3 -> v0 = 7.8 < 8.5)
    const sim = simulateKillPhysics(
      {
        x: 5,
        y: 3,
        originX: 4,
        originY: 3,
        force: 1.3,
        mass: 1.0,
        bodyId: 'spored_host',
        color: '#a3e635',
        seed: 202,
      },
      board,
    );

    expect(sim.hitWall).toBe(true);
    expect(sim.impactSpeed).toBeLessThan(KILL_PHYSICS_CONSTANTS.EXPLODE_SPEED_THRESHOLD);
    expect(sim.exploded).toBe(false);
    expect(sim.bounces).toBeGreaterThanOrEqual(1);
    expect(sim.bounces).toBeLessThanOrEqual(KILL_PHYSICS_CONSTANTS.MAX_BOUNCES);
    expect(sim.impacts.every((imp) => imp.kind === 'BOUNCE')).toBe(true);

    // Chaque rebond perd strictement de l'énergie
    for (let i = 1; i < sim.impacts.length; i++) {
      expect(sim.impacts[i].speed).toBeLessThan(sim.impacts[i - 1].speed);
    }
    expect(sim.frames[sim.frames.length - 1].speed).toBeLessThanOrEqual(
      KILL_PHYSICS_CONSTANTS.STOP_SPEED,
    );
  });

  it('ne traverse jamais un mur ni un sas fermé sur aucune image, même à très forte vitesse', () => {
    // Caisson étroit (x=4..5, y=3..4) entouré de murs et d'un sas fermé
    const board = openBoard(10, 8);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 10; x++) {
        if (x < 4 || x > 5 || y < 3 || y > 4) board.grid[y][x] = 0;
      }
    }
    // Vitesse sous le seuil d'explosion en diagonale → rebonds multiples dans le caisson
    const bounceSim = simulateKillPhysics(
      {
        x: 5,
        y: 4,
        originX: 4,
        originY: 3,
        force: 1.5, // v0 = 9.0, impact ~7.4 < 8.5 -> rebonds
        mass: 1.0,
        bodyId: 'spored_host',
        color: '#a3e635',
        seed: 303,
      },
      board,
    );

    expect(bounceSim.bounces).toBeGreaterThanOrEqual(1);
    expect(bounceSim.bounces).toBeLessThanOrEqual(KILL_PHYSICS_CONSTANTS.MAX_BOUNCES);
    for (const f of bounceSim.frames) {
      const tx = Math.floor(f.x);
      const ty = Math.floor(f.y);
      expect(tx).toBeGreaterThanOrEqual(4);
      expect(tx).toBeLessThanOrEqual(5);
      expect(ty).toBeGreaterThanOrEqual(3);
      expect(ty).toBeLessThanOrEqual(4);
      expect(board.grid[ty][tx]).toBe(1);
    }

    // Très haute vitesse (force 5.0 sur Rampant léger) → ne traverse jamais le mur non plus
    const fastSim = simulateKillPhysics(
      {
        x: 5,
        y: 4,
        originX: 4,
        originY: 3,
        force: 5.0,
        mass: 0.7,
        bodyId: 'spored_creeper',
        color: '#a3e635',
        seed: 304,
      },
      board,
    );
    expect(fastSim.exploded).toBe(true);
    for (const f of fastSim.frames) {
      const tx = Math.floor(f.x);
      const ty = Math.floor(f.y);
      expect(tx).toBeGreaterThanOrEqual(4);
      expect(tx).toBeLessThanOrEqual(5);
      expect(ty).toBeGreaterThanOrEqual(3);
      expect(ty).toBeLessThanOrEqual(4);
      expect(board.grid[ty][tx]).toBe(1);
    }
  });
});
