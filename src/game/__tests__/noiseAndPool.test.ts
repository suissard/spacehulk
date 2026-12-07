import { describe, expect, it } from 'vitest';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';
import { initAiTurn, runAiTurnToCompletion, stepAiTurn } from '../ai';
import { getEdgeKey } from '../board';
import { explodeAutocannon } from '../combat';
import { enemyCompositionOf } from '../enemyProfile';
import { applyGameAction, createInitialState } from '../engine';
import { computeDifficultyProfile, generateSegmentMission } from '../generator';
import { buildGuaranteedFallbackMission } from '../generator/fallback';
import { getProceduralMission } from '../missions';
import {
  NOISE_DECAY_PER_TURN,
  NOISE_EMISSIONS,
  NOISE_MAX,
  NOISE_MIN,
  NOISE_SPAWN_PARAMS,
  addNoise,
  buildCreaturePoolForMission,
  clampNoise,
  computeMissionCreaturePoolSpec,
  computeSpawnProbability,
  decayNoise,
  drawCreaturesFromPool,
  getNoiseTier,
} from '../noise';
import { SALVAGER_AI_PROFILES } from '../salvagerAi';
import { runMatch } from '../sim/runMatch';
import type { GameState } from '../types';
import { parseSavedSession, serializeGame } from '../../utils/savegame';

function started(index = 1, seed = 42): GameState {
  const mission = REFERENCE_MISSIONS[index];
  return applyGameAction(createInitialState(index, mission, seed), {
    type: 'START_MISSION',
    missionIndex: index,
    mission,
    timerEnabled: false,
    seed,
  }).state;
}

describe('Bruit — génération, décroissance, bornes et seuils qualitatifs', () => {
  it('borne strictement le bruit dans [0, 100] et protège contre négatifs, infini et NaN', () => {
    expect(clampNoise(-50)).toBe(NOISE_MIN);
    expect(clampNoise(0)).toBe(0);
    expect(clampNoise(150)).toBe(NOISE_MAX);
    expect(clampNoise(Number.NaN)).toBe(NOISE_MIN);
    expect(clampNoise(Number.POSITIVE_INFINITY)).toBe(NOISE_MIN);
    expect(clampNoise(Number.NEGATIVE_INFINITY)).toBe(NOISE_MIN);

    const base = started(0);
    expect(base.noise).toBe(0);
    expect(addNoise(base, -25).noise).toBe(0);
    expect(addNoise(base, 500).noise).toBe(100);
    expect(decayNoise(5)).toBe(0);
    expect(decayNoise(40)).toBe(40 - NOISE_DECAY_PER_TURN);
  });

  it('associe les seuils qualitatifs Calme, Bruyant et Assourdissant aux plages documentées', () => {
    expect(getNoiseTier(0)).toMatchObject({ id: 'CALM', label: 'Calme' });
    expect(getNoiseTier(29)).toMatchObject({ id: 'CALM', label: 'Calme' });
    expect(getNoiseTier(30)).toMatchObject({ id: 'NOISY', label: 'Bruyant' });
    expect(getNoiseTier(55)).toMatchObject({ id: 'NOISY', label: 'Bruyant' });
    expect(getNoiseTier(69)).toMatchObject({ id: 'NOISY', label: 'Bruyant' });
    expect(getNoiseTier(70)).toMatchObject({ id: 'DEAFENING', label: 'Assourdissant' });
    expect(getNoiseTier(100)).toMatchObject({ id: 'DEAFENING', label: 'Assourdissant' });
  });

  it('émet du bruit sur tir, course, soudure, porte enfoncée/détruite, explosion et décroît en fin de tour', () => {
    const base = started(0);
    const d1 = getEdgeKey(4, 8, 5, 8);
    // 1. Course multi-cases (3 pas de (4,8) -> (7,8))
    const open = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
    };
    const ran = applyGameAction(open, { type: 'MOVE_TO_TILE', x: 7, y: 8 }).state;
    expect(ran.noise).toBeGreaterThan(NOISE_EMISSIONS.stepHeavy * 2);

    // 2. Soudure de sas
    const welded = applyGameAction(base, { type: 'WELD_DOOR', doorKey: d1 }).state;
    expect(welded.noise).toBe(NOISE_EMISSIONS.doorWeld);

    // 3. Tir direct et tir destructeur sur sas
    const withSpored: GameState = {
      ...open,
      spored: [{ id: 's1', x: 7, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    const shot = applyGameAction(withSpored, { type: 'FIRE_BUTTON' }).state;
    expect(shot.noise).toBe(NOISE_EMISSIONS.shotStandard);

    const lowDoor: GameState = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], hp: 1, maxHp: 30 } },
    };
    const doorShot = applyGameAction(lowDoor, { type: 'SHOOT_DOOR', doorKey: d1 }).state;
    expect(doorShot.noise).toBeGreaterThanOrEqual(NOISE_EMISSIONS.shotStandard);

    // 4. Explosion d'Autocanon
    const gordo = base.salvagers.find((s) => s.code === 'G')!;
    const exploded = explodeAutocannon(base, gordo.id, { rng: () => 0.5 }).state;
    expect(exploded.noise).toBeGreaterThanOrEqual(NOISE_EMISSIONS.explosion);

    // 5. Bris de sas par une Souche Noueuse + Décroissance en fin de tour Sporulé
    const brute = enemyCompositionOf('spored_brute');
    const bruteBreak: GameState = {
      ...base,
      noise: 0,
      entryPoints: [],
      blips: [],
      salvagers: base.salvagers.map((m, idx) =>
        idx === 0 ? { ...m, x: 3, y: 8, dir: 1, alive: true } : { ...m, alive: false },
      ),
      spored: [
        {
          id: 's_brute',
          x: 5,
          y: 8,
          dir: 3,
          ap: 4,
          actedThisTurn: false,
          alive: true,
          composition: brute,
        },
      ],
    };
    const afterBrute = runAiTurnToCompletion(bruteBreak, { rng: () => 0.99 }).state;
    expect(afterBrute.doors[d1].destroyed).toBe(true);
    // 16 émis au bris - 15 de décroissance en fin de tour = 1
    expect(afterBrute.noise).toBe(NOISE_EMISSIONS.doorBreakBySpored - NOISE_DECAY_PER_TURN);

    const noisyEnd: GameState = {
      ...base,
      noise: 45,
      entryPoints: [],
      blips: [],
      spored: [],
    };
    const afterTurn = runAiTurnToCompletion(noisyEnd, { rng: () => 0.5 }).state;
    expect(afterTurn.noise).toBe(45 - NOISE_DECAY_PER_TURN);
  });
});

describe('Courbe d’apparition en cloche et vivier de créatures', () => {
  it('suit une courbe en cloche croissante puis décroissante, toujours dans [0, 1], et nulle si vivier vide', () => {
    const fullPool = { total: 20, remaining: 20 };
    const samples = [0, 15, 30, 45, NOISE_SPAWN_PARAMS.peakNoise, 70, 85, 100];
    const probs = samples.map((n) => computeSpawnProbability(n, fullPool));

    for (const p of probs) {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
    }

    const peakIdx = samples.indexOf(NOISE_SPAWN_PARAMS.peakNoise);
    for (let i = 1; i <= peakIdx; i++) {
      expect(probs[i]).toBeGreaterThan(probs[i - 1]);
    }
    for (let i = peakIdx + 1; i < probs.length; i++) {
      expect(probs[i]).toBeLessThan(probs[i - 1]);
    }

    // Décroissance progressive quand le vivier se vide
    const pFull = computeSpawnProbability(55, { total: 20, remaining: 20 });
    const pHalf = computeSpawnProbability(55, { total: 20, remaining: 10 });
    const pLow = computeSpawnProbability(55, { total: 20, remaining: 2 });
    const pEmpty = computeSpawnProbability(55, { total: 20, remaining: 0 });
    expect(pFull).toBeGreaterThan(pHalf);
    expect(pHalf).toBeGreaterThan(pLow);
    expect(pEmpty).toBe(0);
    expect(computeSpawnProbability(100, { total: 20, remaining: 0 })).toBe(0);
  });

  it('chaque carte fixe et générée déclare un vivier cohérent avec sa taille et son contrat', () => {
    for (const m of REFERENCE_MISSIONS) {
      expect(m.creaturePool).toBeDefined();
      const pool = buildCreaturePoolForMission(m);
      expect(pool.total).toBeGreaterThanOrEqual(12);
      const sum = Object.values(pool.counts).reduce((a, b) => a + b, 0);
      expect(sum).toBe(pool.total);
    }

    const small = generateSegmentMission({ seed: 1, level: 1 });
    const big = generateSegmentMission({ seed: 1, level: 30, cells: { cols: 4, rows: 3 } });
    expect(small.creaturePool).toBeDefined();
    expect(big.creaturePool).toBeDefined();
    expect(big.creaturePool!.total).toBeGreaterThan(small.creaturePool!.total);
    expect(big.creaturePool!.total).toBeGreaterThanOrEqual(24);
    expect(big.creaturePool!.counts.mycelium_mother).toBe(1);

    const fb = buildGuaranteedFallbackMission(10, computeDifficultyProfile(10));
    expect(fb.creaturePool).toBeDefined();
    expect(fb.creaturePool!.total).toBeGreaterThanOrEqual(12);

    const proc = getProceduralMission(4);
    expect(proc.creaturePool).toBeDefined();
    expect(computeMissionCreaturePoolSpec(proc).total).toBe(proc.creaturePool!.total);
  });

  it('diminue le vivier à chaque apparition et bloque toute apparition à zéro', () => {
    const base = started(1, 77);
    const smallPool: GameState = {
      ...base,
      noise: NOISE_SPAWN_PARAMS.peakNoise,
      blips: [],
      spored: [],
      blipReserve: [],
      creaturePool: { total: 20, remaining: 2, counts: { spored: 2 } },
    };
    // rng = 0.01 < P(55, 2/20) ≈ 0.30 : déclenche une apparition qui consomme le reste du vivier
    const afterSpawn = stepAiTurn(initAiTurn(smallPool), { rng: () => 0.01 }).state;
    expect(afterSpawn.creaturePool.remaining).toBeLessThan(2);
    expect(afterSpawn.blipReserve.length).toBeGreaterThanOrEqual(1);

    const emptyPool: GameState = {
      ...base,
      noise: NOISE_SPAWN_PARAMS.peakNoise,
      blips: [],
      spored: [],
      blipReserve: [],
      creaturePool: { total: 20, remaining: 0, counts: {} },
    };
    const afterEmpty = stepAiTurn(initAiTurn(emptyPool), { rng: () => 0.01 }).state;
    expect(afterEmpty.blipReserve).toHaveLength(0);
    expect(afterEmpty.creaturePool.remaining).toBe(0);

    // Cohérence de drawCreaturesFromPool
    const drawn = drawCreaturesFromPool(
      { total: 5, remaining: 3, counts: { spored: 2, spored_creeper: 1 } },
      3,
      () => 0.25,
      false,
    );
    expect(drawn.presets).toHaveLength(3);
    expect(drawn.pool.remaining).toBe(0);
    expect(drawn.pool.counts).toEqual({});
  });

  it('permet à une partie normale bruyante d’épuiser réellement le vivier', () => {
    const mission = {
      ...getProceduralMission(1),
      winType: 'SURVIVE_TURNS' as const,
      winTarget: 20,
      maxTurns: null,
    };
    const res = runMatch({
      mission,
      seed: 3,
      policy: SALVAGER_AI_PROFILES.offensif,
      turnLimit: 25,
    });
    expect(res.outcome).not.toBe('ABORTED');

    // Vérification directe sur une boucle bruyante (tirs répétés) : le vivier se vide en <= 18 tours
    let s = started(0, 12);
    s = { ...s, blips: [], spored: [], blipReserve: [] };
    const initialTotal = s.creaturePool.total;
    for (let t = 0; t < 18 && s.creaturePool.remaining > 0; t++) {
      s = addNoise(s, 55);
      s = { ...s, blips: [], spored: [], blipReserve: [] };
      const step = stepAiTurn(initAiTurn(s), { rng: () => 0.05 }).state;
      s = { ...step, phase: 'SALVAGERS', ai: null, turn: step.turn + 1, noise: decayNoise(step.noise) };
    }
    expect(initialTotal).toBeGreaterThan(10);
    expect(s.creaturePool.remaining).toBe(0);
  });

  it('migre sans perte les sauvegardes antérieures sans noise/creaturePool et préserve v4', () => {
    const active = addNoise(started(1, 9), 42);
    const raw = serializeGame(active, 1_700_000_000_000);
    const roundtrip = parseSavedSession(raw);
    expect(roundtrip?.game.noise).toBe(42);
    expect(roundtrip?.game.creaturePool).toEqual(active.creaturePool);

    const legacyObj = JSON.parse(raw) as { version: number; savedAt: number; game: Record<string, unknown> };
    delete legacyObj.game.noise;
    delete legacyObj.game.creaturePool;
    legacyObj.version = 3;
    const migrated = parseSavedSession(JSON.stringify(legacyObj));
    expect(migrated?.game.noise).toBe(0);
    expect(migrated?.game.creaturePool.total).toBe(active.creaturePool.total);
    expect(migrated?.game.creaturePool.remaining).toBe(active.creaturePool.total);
  });
});
