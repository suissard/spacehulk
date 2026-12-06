import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../../board';
import { fireRiveterAt } from '../../combat';
import { enemyCompositionOf } from '../../enemyProfile';
import { applyGameAction, createInitialState } from '../../engine';
import { createRngStream, seedRngState } from '../../rng';
import { runDuel } from '../../sim/duel';
import { REFERENCE_MISSIONS } from '../../__fixtures__/referenceMissions';
import type { GameState } from '../../types';
import {
  D100_ARMORS,
  D100_ENEMY_ARMORS,
  KILL_PHYSICS_CONSTANTS,
  computeKnockbackImpactDamage,
  computeObstacleImpactSpeed,
} from '../index';

function makeSonicScenario(withWallBehind: boolean, ranged: 'SONIC_CANNON' | 'HEAVY_RIVETER' | 'ROTARY_AUTOCANNON' | 'MAG_RAIL'): GameState {
  const start = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission: REFERENCE_MISSIONS[0],
    timerEnabled: false,
    seed: 10,
  }).state;
  const doorKey = getEdgeKey(4, 8, 5, 8);
  const grid = start.grid.map((row) => [...row]);
  grid[8][7] = withWallBehind ? 0 : 1;
  grid[8][8] = 1;
  return {
    ...start,
    grid,
    doors: { ...start.doors, [doorKey]: { ...start.doors[doorKey], open: true } },
    salvagers: start.salvagers.map((u, idx) =>
      idx === 0 ? { ...u, ranged, isTorch: false } : u,
    ),
    spored: [
      {
        id: 's_target',
        x: 6,
        y: 8,
        dir: 3,
        ap: 6,
        actedThisTurn: false,
        alive: true,
        composition: enemyCompositionOf('spored'),
        d100: { hp: 28, maxHp: 28, integrity: 30, maxIntegrity: 30, energy: 0, maxEnergy: 0 },
      },
    ],
  };
}

describe('règle d100 — Étape 4 : dégâts d’impact d’obstacle', () => {
  it('dépend de la vitesse d’impact et respecte strictement la borne maximale', () => {
    const lowSpeed = computeObstacleImpactSpeed({ force: 1.0, mass: 1.0, hits: 1 });
    const highSpeed = computeObstacleImpactSpeed({ force: 3.2, mass: 1.0, hits: 1 });
    const massiveTargetSpeed = computeObstacleImpactSpeed({ force: 3.2, mass: 3.5, hits: 1 });

    expect(highSpeed).toBeGreaterThan(lowSpeed);
    expect(highSpeed).toBeGreaterThan(massiveTargetSpeed);

    const lowDmg = computeKnockbackImpactDamage(D100_ENEMY_ARMORS.spored_host, {
      impactSpeed: lowSpeed,
    });
    const highDmg = computeKnockbackImpactDamage(D100_ENEMY_ARMORS.spored_host, {
      impactSpeed: highSpeed,
    });
    expect(highDmg).toBeGreaterThan(lowDmg);
    expect(highDmg).toBeLessThanOrEqual(KILL_PHYSICS_CONSTANTS.MAX_OBSTACLE_IMPACT_DAMAGE);

    // Borne stricte même pour une vitesse extrême
    const extremeDmg = computeKnockbackImpactDamage(D100_ENEMY_ARMORS.spored_host, {
      impactSpeed: 5000,
    });
    expect(extremeDmg).toBe(KILL_PHYSICS_CONSTANTS.MAX_OBSTACLE_IMPACT_DAMAGE);

    // Résistance cinétique (Mycète-Mère 20 %) + rétrocompatibilité sans option
    const motherExtreme = computeKnockbackImpactDamage(D100_ENEMY_ARMORS.mycelium_mother, {
      impactSpeed: 5000,
    });
    expect(motherExtreme).toBeCloseTo(
      KILL_PHYSICS_CONSTANTS.MAX_OBSTACLE_IMPACT_DAMAGE * 0.8,
      2,
    );
    expect(computeKnockbackImpactDamage(D100_ARMORS.SUPER_HEAVY)).toBe(1.4);
  });

  it('un tir sonique près d’un mur tue plus souvent qu’en champ libre à armes et distances égales', () => {
    const nearWallBase = makeSonicScenario(true, 'SONIC_CANNON');
    const openFieldBase = makeSonicScenario(false, 'SONIC_CANNON');

    const trials = 300;
    let wallKills = 0;
    let openKills = 0;

    for (let seed = 1; seed <= trials; seed++) {
      const rngWall = createRngStream(seedRngState(seed)).next;
      const rngOpen = createRngStream(seedRngState(seed)).next;

      const resWall = fireRiveterAt(nearWallBase, 'm1', 's_target', false, { rng: rngWall });
      const resOpen = fireRiveterAt(openFieldBase, 'm1', 's_target', false, { rng: rngOpen });

      if (!resWall.state.spored[0].alive) wallKills++;
      if (!resOpen.state.spored[0].alive) openKills++;
    }

    expect(wallKills).toBeGreaterThan(openKills);
  });

  it('un tir non-repoussant ne gagne aucun dégât d’impact contre un mur', () => {
    for (const weapon of ['HEAVY_RIVETER', 'ROTARY_AUTOCANNON', 'MAG_RAIL'] as const) {
      const nearWallBase = makeSonicScenario(true, weapon);
      const openFieldBase = makeSonicScenario(false, weapon);

      for (let seed = 1; seed <= 40; seed++) {
        const rngWall = createRngStream(seedRngState(seed)).next;
        const rngOpen = createRngStream(seedRngState(seed)).next;

        const resWall = fireRiveterAt(nearWallBase, 'm1', 's_target', false, { rng: rngWall });
        const resOpen = fireRiveterAt(openFieldBase, 'm1', 's_target', false, { rng: rngOpen });

        expect(resWall.state.spored[0].alive).toBe(resOpen.state.spored[0].alive);
        expect(resWall.state.spored[0].d100?.hp).toBe(resOpen.state.spored[0].d100?.hp);
      }
    }
  });

  it('est 100 % déterministe dans le banc de duel IA-vs-IA avec Canon Sonique', () => {
    const a = runDuel({
      distance: 4,
      monstrosity: 'spored',
      squad: { L: 'SONIC_CANNON' },
      seed: 12,
    });
    const b = runDuel({
      distance: 4,
      monstrosity: 'spored',
      squad: { L: 'SONIC_CANNON' },
      seed: 12,
    });
    expect(a).toEqual(b);
    expect(a.outcome).not.toBe('ABORTED');
  });
});
