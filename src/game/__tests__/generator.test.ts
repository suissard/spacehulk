import { describe, expect, it } from 'vitest';
import { createInitialState, startMission } from '../engine';
import {
  CORRIDOR_BOUNDS,
  DIFFICULTY_BOUNDS,
  MAP_BOUNDS,
  computeBfsDistances,
  computeDifficultyProfile,
  generateMission,
  validateGeneratedMission,
} from '../generator';
import { createRng, hashMission } from '../rng';
import type { WinType } from '../types';

describe('procedural mission generator (PRNG, invariants 1..200, difficulty curve)', () => {
  it('produces identical deterministic PRNG sequences and identical mission hashes for the same seed', () => {
    const r1 = createRng(42);
    const r2 = createRng(42);
    for (let i = 0; i < 20; i++) {
      expect(r1.next()).toBe(r2.next());
    }

    for (const seed of [1, 5, 17, 42, 123, 500]) {
      const mA = generateMission(seed);
      const mB = generateMission(seed);
      expect(hashMission(mA)).toBe(hashMission(mB));
      expect(mA).toEqual(mB);
    }

    // Des seeds différentes produisent des cartes différentes
    expect(hashMission(generateMission(1))).not.toBe(hashMission(generateMission(2)));
    expect(hashMission(generateMission(10))).not.toBe(hashMission(generateMission(11)));
  });

  it('guarantees all structural, safety, reachability and distance invariants for seeds 1..200', () => {
    const seenWinTypes = new Set<WinType>();
    const seenHashes = new Set<string>();

    for (let seed = 1; seed <= 200; seed++) {
      const mission = generateMission(seed);
      const profile = computeDifficultyProfile(seed);
      const validation = validateGeneratedMission(mission, profile);

      expect(
        validation.violations,
        `Seed ${seed} violated invariants: ${validation.violations.join('; ')}`,
      ).toEqual([]);
      expect(validation.valid).toBe(true);

      // Bornes de taille
      expect(validation.metrics.cols).toBeGreaterThanOrEqual(MAP_BOUNDS.MIN_COLS);
      expect(validation.metrics.cols).toBeLessThanOrEqual(MAP_BOUNDS.MAX_COLS);
      expect(validation.metrics.rows).toBeGreaterThanOrEqual(MAP_BOUNDS.MIN_ROWS);
      expect(validation.metrics.rows).toBeLessThanOrEqual(MAP_BOUNDS.MAX_ROWS);

      // Distance minimale BFS (à travers les murs) >= seuil du palier
      expect(validation.metrics.minEntryBfsDist).toBeGreaterThanOrEqual(profile.minSpawnDistance);
      expect(validation.metrics.minBlipBfsDist).toBeGreaterThanOrEqual(profile.minSpawnDistance);

      // Couloirs : ni couloir infini sans porte, ni couloir dégénéré d'1 case
      expect(validation.metrics.maxUnbrokenStraight).toBeLessThanOrEqual(
        CORRIDOR_BOUNDS.MAX_UNBROKEN_STRAIGHT,
      );
      expect(validation.metrics.stubCount).toBe(0);

      // Variété topologique (coudes / T / croisements)
      expect(
        validation.metrics.elbowCount +
          validation.metrics.tJunctionCount +
          validation.metrics.crossroadCount,
      ).toBeGreaterThanOrEqual(2);

      seenWinTypes.add(mission.winType);
      seenHashes.add(hashMission(mission));
    }

    // Les 4 types d'objectifs sont représentés et les 200 cartes sont toutes uniques
    expect(seenWinTypes.size).toBe(4);
    expect(seenHashes.size).toBe(200);
  });

  it('enforces a safe starting deployment where no enemy can reach or see Marines on turn 1', () => {
    for (const seed of [1, 2, 3, 5, 10, 20, 50, 100]) {
      const mission = generateMission(seed);
      const init = createInitialState(0, mission);
      const started = startMission(init, 0, true, { rng: () => 0.5, now: 1000 }, mission).state;

      // Aucun Genestealer révélé au tour 1 (aucun blip en LdV au déploiement)
      expect(started.stealers.filter((s) => s.alive)).toHaveLength(0);
      expect(started.blips.filter((b) => b.alive).length).toBe(mission.initialBlips.length);

      // Distance BFS exacte depuis tous les Marines > 6 PA (portée max d'un tour Xenos)
      const bfs = computeBfsDistances(
        started.grid,
        started.marines.map((m) => ({ x: m.x, y: m.y })),
      );
      for (const b of started.blips) {
        const dist = bfs.get(`${b.x},${b.y}`);
        expect(dist).toBeDefined();
        expect(dist!).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('scales difficulty budget monotonically by tier with a hard upper ceiling', () => {
    let prevBudget = 0;
    let prevMinSpawnDist = 0;

    for (let n = 1; n <= 200; n++) {
      const p = computeDifficultyProfile(n);
      expect(p.difficultyBudget).toBeGreaterThanOrEqual(prevBudget);
      expect(p.difficultyBudget).toBeLessThanOrEqual(DIFFICULTY_BOUNDS.MAX_BUDGET);
      expect(p.minSpawnDistance).toBeGreaterThanOrEqual(prevMinSpawnDist);
      expect(p.minSpawnDistance).toBeLessThanOrEqual(11);
      expect(p.initialBlipCount).toBeLessThanOrEqual(DIFFICULTY_BOUNDS.MAX_INITIAL_BLIPS);
      expect(p.entryPointCount).toBeLessThanOrEqual(DIFFICULTY_BOUNDS.MAX_ENTRY_POINTS);
      expect(p.maxActiveStealers).toBeLessThanOrEqual(DIFFICULTY_BOUNDS.MAX_ACTIVE_STEALERS);
      expect(p.reinforcePerTurn).toBeLessThanOrEqual(DIFFICULTY_BOUNDS.MAX_REINFORCE_PER_TURN);
      prevBudget = p.difficultyBudget;
      prevMinSpawnDist = p.minSpawnDistance;
    }

    const p1 = computeDifficultyProfile(1);
    const p5 = computeDifficultyProfile(5);
    const p20 = computeDifficultyProfile(20);
    const p50 = computeDifficultyProfile(50);
    const p500 = computeDifficultyProfile(500);

    expect(p1.difficultyBudget).toBeLessThan(p5.difficultyBudget);
    expect(p5.difficultyBudget).toBeLessThan(p20.difficultyBudget);
    expect(p20.difficultyBudget).toBeLessThan(p50.difficultyBudget);
    expect(p50.difficultyBudget).toBeLessThanOrEqual(DIFFICULTY_BOUNDS.MAX_BUDGET);
    expect(p500.difficultyBudget).toBe(DIFFICULTY_BOUNDS.MAX_BUDGET);
  });

  it('starts and plays procedural missions cleanly through the game engine', () => {
    for (const seed of [1, 2, 3, 4, 25]) {
      const mission = generateMission(seed);
      const state = startMission(
        createInitialState(0, mission),
        0,
        true,
        { rng: () => 0.5, now: 1000 },
        mission,
      ).state;

      expect(state.phase).toBe('MARINES');
      expect(state.marines).toHaveLength(5);
      expect(state.entryPoints.length).toBeGreaterThanOrEqual(2);
      expect(Object.keys(state.doors).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('rejects maps that violate spawn distance, deployment safety, reachability or corridor bounds', () => {
    const validMission = generateMission(7);
    const profile = computeDifficultyProfile(7);

    // 1. Blip initial trop proche du déploiement -> rejeté
    const marine0 = validMission.marines[0];
    const tooClose = {
      ...validMission,
      initialBlips: [{ x: marine0.x, y: marine0.y }],
    };
    const resClose = validateGeneratedMission(tooClose, profile);
    expect(resClose.valid).toBe(false);
    expect(resClose.violations.some((v) => v.includes('trop proche'))).toBe(true);

    // 2. Suppression des portes -> sortie de déploiement non protégée + couloir trop long -> rejeté
    const noDoors = { ...validMission, doors: [] };
    const resNoDoors = validateGeneratedMission(noDoors, profile);
    expect(resNoDoors.valid).toBe(false);
    expect(resNoDoors.violations.some((v) => v.includes('sans porte'))).toBe(true);

    // 3. Zone isolée inaccessible -> rejetée
    const brokenMap = validMission.map.map((row) => [...row]);
    brokenMap[0][0] = 1;
    const isolated = { ...validMission, map: brokenMap };
    const resIsolated = validateGeneratedMission(isolated, profile);
    expect(resIsolated.valid).toBe(false);
    expect(resIsolated.violations.some((v) => v.includes('inaccessibles'))).toBe(true);
  });
});
