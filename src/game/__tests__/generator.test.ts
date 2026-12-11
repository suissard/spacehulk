import { describe, expect, it } from 'vitest';
import { createInitialState, startMission } from '../engine';
import {
  CORRIDOR_BOUNDS,
  DIFFICULTY_BOUNDS,
  SEGMENT_MAP_BOUNDS,
  computeBfsDistances,
  computeDifficultyProfile,
  buildProceduralMission,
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
      const mA = buildProceduralMission(seed);
      const mB = buildProceduralMission(seed);
      expect(hashMission(mA)).toBe(hashMission(mB));
      expect(mA).toEqual(mB);
    }

    // Des seeds différentes produisent des cartes différentes
    expect(hashMission(buildProceduralMission(1))).not.toBe(hashMission(buildProceduralMission(2)));
    expect(hashMission(buildProceduralMission(10))).not.toBe(
      hashMission(buildProceduralMission(11)),
    );
  });

  it('guarantees all structural, safety, reachability and distance invariants for seeds 1..200', () => {
    const seenWinTypes = new Set<WinType>();
    const seenHashes = new Set<string>();

    for (let seed = 1; seed <= 200; seed++) {
      const mission = buildProceduralMission(seed);
      // Contrats à tronçons : taille fixée par la grille de tronçons (bornes dédiées).
      const W = mission.map[0].length;
      const H = mission.map.length;
      const profile = {
        ...computeDifficultyProfile(seed),
        colsRange: [W, W] as const,
        rowsRange: [H, H] as const,
      };
      const validation = validateGeneratedMission(mission, profile, {
        mapBounds: SEGMENT_MAP_BOUNDS,
      });

      expect(
        validation.violations,
        `Seed ${seed} violated invariants: ${validation.violations.join('; ')}`,
      ).toEqual([]);
      expect(validation.valid).toBe(true);

      // Bornes de taille
      expect(validation.metrics.cols).toBeGreaterThanOrEqual(SEGMENT_MAP_BOUNDS.MIN_COLS);
      expect(validation.metrics.cols).toBeLessThanOrEqual(SEGMENT_MAP_BOUNDS.MAX_COLS);
      expect(validation.metrics.rows).toBeGreaterThanOrEqual(SEGMENT_MAP_BOUNDS.MIN_ROWS);
      expect(validation.metrics.rows).toBeLessThanOrEqual(SEGMENT_MAP_BOUNDS.MAX_ROWS);
      expect(mission.id).toBe(`proc-${seed}`);
      expect(mission.isProcedural).toBe(true);
      expect(mission.generator).toBeUndefined();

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

    // Les 6 types d'objectifs (historique 4 sur 1..50 + ASSASSINATION/SECURE au-delà) sont représentés et uniques
    expect(seenWinTypes.size).toBe(6);
    expect(seenHashes.size).toBe(200);
    // 200 générations complètes : la validation PA_opt mesure les vrais coûts de
    // déplacement, ce qui dépasse largement les 5 s par défaut de Vitest.
  }, 120_000);

  it('enforces a safe starting deployment where no enemy can reach or see Salvagers on turn 1', () => {
    for (const seed of [1, 2, 3, 5, 10, 20, 50, 100]) {
      const mission = buildProceduralMission(seed);
      const init = createInitialState(0, mission);
      const started = startMission(init, 0, true, { rng: () => 0.5 }, mission).state;

      // Aucun écho révélé au tour 1 ; en ASSASSINATION, seul le Boss (et son éventuelle escorte) est présent en salle du Boss
      const aliveSpored = started.spored.filter((s) => s.alive);
      if (mission.winType === 'ASSASSINATION') {
        const expectedBossUnits = 1 + (mission.boss?.escort?.length ?? 0);
        expect(aliveSpored).toHaveLength(expectedBossUnits);
        expect(started.bossId).toBeTruthy();
      } else {
        expect(aliveSpored).toHaveLength(0);
      }
      expect(started.blips.filter((b) => b.alive).length).toBe(mission.initialBlips.length);

      // Distance BFS exacte depuis tous les Ferrailleurs > 6 PA (portée max d'un tour Sporulé)
      const bfs = computeBfsDistances(
        started.grid,
        started.salvagers.map((m) => ({ x: m.x, y: m.y })),
      );
      for (const b of started.blips) {
        const dist = bfs.get(`${b.x},${b.y}`);
        expect(dist).toBeDefined();
        expect(dist!).toBeGreaterThanOrEqual(8);
      }
      for (const s of aliveSpored) {
        const dist = bfs.get(`${s.x},${s.y}`);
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
      expect(p.maxActiveSpored).toBeLessThanOrEqual(DIFFICULTY_BOUNDS.MAX_ACTIVE_SPORED);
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
      const mission = buildProceduralMission(seed);
      const state = startMission(
        createInitialState(0, mission),
        0,
        true,
        { rng: () => 0.5 },
        mission,
      ).state;

      expect(state.phase).toBe('SALVAGERS');
      expect(state.salvagers).toHaveLength(5);
      expect(state.entryPoints.length).toBeGreaterThanOrEqual(2);
      expect(Object.keys(state.doors).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('rejects maps that violate spawn distance, deployment safety, reachability or corridor bounds', () => {
    const validMission = buildProceduralMission(7);
    const profile = computeDifficultyProfile(7);

    // 1. Écho initial trop proche du déploiement -> rejeté
    const salvager0 = validMission.salvagers[0];
    const tooClose = {
      ...validMission,
      initialBlips: [{ x: salvager0.x, y: salvager0.y }],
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
