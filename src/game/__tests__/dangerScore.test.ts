import { describe, expect, it } from 'vitest';
import { ARMOR_CATALOG } from '../armors';
import { getEdgeKey } from '../board';
import { D100_BODIES } from '../d100/catalogs';
import { applyGameAction, createInitialState } from '../engine';
import {
  DIFFICULTY_BOUNDS,
  ENEMY_ROSTER_WEIGHTS,
  generateSegmentMap,
} from '../generator';
import { LOOT_CATALOG } from '../lootCatalog';
import { getProceduralMission } from '../missions';
import { createRng, deriveSubSeed } from '../rng';
import { RULES } from '../rules';
import { SALVAGER_AI_PROFILES, chooseSalvagerAction } from '../salvagerAi';
import {
  DEFAULT_DANGER_WEIGHTS,
  DEFAULT_EVALUATION_SIMULATIONS,
  DEFAULT_FEASIBILITY_THRESHOLDS,
  DEFAULT_LOOT_ATTEMPT_RATIO,
  computeBalanceHash,
  computeDangerScore,
  evaluateFeasibility,
  evaluateMissionDanger,
  summarizeDangerResults,
} from '../sim/aggregate';
import { runMatch, type MatchResult } from '../sim/runMatch';
import type { GameState, MissionDef } from '../types';
import { RANGED_WEAPONS } from '../weapons';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

function makeSyntheticResult(overrides: Partial<MatchResult> = {}): MatchResult {
  return {
    missionId: 'syn-1',
    missionLabel: 'Synthétique',
    winType: 'KILL_COUNT',
    generator: 'segments',
    mapSeed: 1,
    seed: 1,
    policy: 'prudent',
    outcome: 'VICTORY',
    endMessage: 'Victoire',
    turns: 0,
    kills: 0,
    salvagersLost: 0,
    salvagersTotal: 5,
    refusals: 0,
    forcedEnds: 0,
    salvagers: [],
    lossCauses: [],
    enemies: [],
    lootTaken: 0,
    lootValue: 0,
    lootAttempted: false,
    turnLimit: 40,
    ...overrides,
  };
}

function startedMission(mission: MissionDef, seed = 42): GameState {
  return applyGameAction(createInitialState(0, mission), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission,
    timerEnabled: false,
    seed,
  }).state;
}

describe('Jalon 4 — Formule du score de dangerosité D et pondérations', () => {
  it('produit les valeurs exactes sur les cas analytiques connus', () => {
    expect(DEFAULT_DANGER_WEIGHTS).toEqual({
      defeat: 0.45,
      losses: 0.3,
      turnRatio: 0.15,
      combatIntensity: 0.1,
    });

    // W=0, L=0, T=0, P=0 -> D = 45
    expect(
      computeDangerScore({ winRate: 0, lossRate: 0, turnRatio: 0, combatIntensity: 0 }),
    ).toBeCloseTo(45, 10);

    // W=1, L=0, T=0, P=0 -> D = 0
    expect(
      computeDangerScore({ winRate: 1, lossRate: 0, turnRatio: 0, combatIntensity: 0 }),
    ).toBeCloseTo(0, 10);

    // W=0, L=1, T=1, P=1 -> D = 100
    expect(
      computeDangerScore({ winRate: 0, lossRate: 1, turnRatio: 1, combatIntensity: 1 }),
    ).toBeCloseTo(100, 10);

    // Via summarizeDangerResults sur résultats synthétiques
    const allDefeatZeroCombat = Array.from({ length: 10 }, (_, i) =>
      makeSyntheticResult({ seed: i, outcome: 'DEFEAT', salvagersLost: 0, turns: 0 }),
    );
    const aggDefeat = summarizeDangerResults(allDefeatZeroCombat);
    expect(aggDefeat.simulations).toBe(10);
    expect(aggDefeat.N).toBe(10);
    expect(aggDefeat.winRate).toBe(0);
    expect(aggDefeat.lossRate).toBe(0);
    expect(aggDefeat.turnRatio).toBe(0);
    expect(aggDefeat.combatIntensity).toBe(0);
    expect(aggDefeat.dangerScore).toBeCloseTo(45, 10);

    const allWinZeroCombat = Array.from({ length: 10 }, (_, i) =>
      makeSyntheticResult({ seed: i, outcome: 'VICTORY', salvagersLost: 0, turns: 0 }),
    );
    const aggWin = summarizeDangerResults(allWinZeroCombat);
    expect(aggWin.dangerScore).toBeCloseTo(0, 10);
  });

  it('réagit aux pondérations modifiées dans le sens attendu', () => {
    const baseMetrics = {
      winRate: 0.6,
      lossRate: 0.2,
      turnRatio: 0.5,
      combatIntensity: 0.4,
    };
    const baseD = computeDangerScore(baseMetrics);
    expect(baseD).toBeCloseTo(100 * (0.45 * 0.4 + 0.3 * 0.2 + 0.15 * 0.5 + 0.1 * 0.4), 10);

    const higherDefeat = computeDangerScore(baseMetrics, { defeat: 0.65 });
    const higherLosses = computeDangerScore(baseMetrics, { losses: 0.5 });
    const higherTurns = computeDangerScore(baseMetrics, { turnRatio: 0.35 });
    const higherCombat = computeDangerScore(baseMetrics, { combatIntensity: 0.3 });
    const lowerDefeat = computeDangerScore(baseMetrics, { defeat: 0.15 });

    expect(higherDefeat).toBeGreaterThan(baseD);
    expect(higherLosses).toBeGreaterThan(baseD);
    expect(higherTurns).toBeGreaterThan(baseD);
    expect(higherCombat).toBeGreaterThan(baseD);
    expect(lowerDefeat).toBeLessThan(baseD);

    // Cohérence de P_combat non nul via summarizeDangerResults
    const combatResults = [
      makeSyntheticResult({
        outcome: 'VICTORY',
        turns: 4,
        turnLimit: 20,
        salvagersLost: 1,
        salvagersTotal: 5,
        salvagers: [
          {
            id: 'm1',
            code: 'L',
            name: 'Lask',
            loadout: 'FOREMAN_CUTTER',
            ranged: 'HEAVY_RIVETER',
            melee: 'PLASMA_CUTTER',
            armor: 'MEDIUM',
            survived: true,
            shots: 8,
            hits: 5,
            kills: 3,
            overwatchShots: 2,
            overwatchKills: 1,
            jams: 0,
            areaShots: 0,
            areaKills: 0,
            friendlyKills: 0,
            meleeFights: 4,
            meleeWins: 3,
            meleeLosses: 0,
            cemSurges: 0,
            cemKills: 0,
          },
        ],
      }),
    ];
    const aggDefault = summarizeDangerResults(combatResults);
    const aggWeighted = summarizeDangerResults(combatResults, { weights: { combatIntensity: 0.4 } });
    expect(aggDefault.combatIntensity).toBeCloseTo(Math.min(1, 12 / 4 / 8), 10);
    expect(aggWeighted.dangerScore).toBeGreaterThan(aggDefault.dangerScore);
    expect(aggWeighted.weights.combatIntensity).toBe(0.4);
  });
});

describe('Jalon 4 — Filtrage de faisabilité', () => {
  it('rejette une carte triviale (W=1, L=0) et une carte punitive (W=0.1) avec raison explicite sans valeur sentinelle', () => {
    expect(DEFAULT_FEASIBILITY_THRESHOLDS).toEqual({
      minWinRate: 0.15,
      maxWinRate: 0.98,
      minLossRateWhenTrivial: 0.05,
    });

    // Carte triviale : W=1, L=0
    const trivialResults = Array.from({ length: 20 }, (_, i) =>
      makeSyntheticResult({ seed: i, outcome: 'VICTORY', salvagersLost: 0, turns: 5 }),
    );
    const trivialEval = summarizeDangerResults(trivialResults);
    expect(trivialEval.rejected).toBe(true);
    expect(trivialEval.rejectCode).toBe('TOO_TRIVIAL');
    expect(trivialEval.rejectReason).toContain('triviale');
    expect(trivialEval.dangerScore).toBeGreaterThanOrEqual(0);
    expect(trivialEval.dangerScore).toBeLessThan(10);

    // Carte punitive : W=0.1 (1 victoire sur 10)
    const punitiveResults = Array.from({ length: 10 }, (_, i) =>
      makeSyntheticResult({
        seed: i,
        outcome: i === 0 ? 'VICTORY' : 'DEFEAT',
        salvagersLost: i === 0 ? 3 : 5,
        turns: 12,
      }),
    );
    const punitiveEval = summarizeDangerResults(punitiveResults);
    expect(punitiveEval.winRate).toBeCloseTo(0.1, 10);
    expect(punitiveEval.rejected).toBe(true);
    expect(punitiveEval.rejectCode).toBe('TOO_PUNITIVE');
    expect(punitiveEval.rejectReason).toContain('punitive');
    expect(punitiveEval.dangerScore).toBeGreaterThan(40);

    // Cas accepté : W=0.70, L=0.20
    const balancedResults = Array.from({ length: 10 }, (_, i) =>
      makeSyntheticResult({
        seed: i,
        outcome: i < 7 ? 'VICTORY' : 'DEFEAT',
        salvagersLost: 1,
        turns: 10,
      }),
    );
    const balancedEval = summarizeDangerResults(balancedResults);
    expect(balancedEval.rejected).toBe(false);
    expect(balancedEval.rejectCode).toBeNull();
    expect(balancedEval.rejectReason).toBeNull();

    // W=1 avec pertes significatives (L=0.2 >= 0.05) -> non rejetée comme triviale
    expect(evaluateFeasibility(1, 0.2, 20).rejected).toBe(false);
    // N=0 -> rejet explicite
    expect(evaluateFeasibility(0, 0, 0).rejectCode).toBe('NO_SIMULATIONS');
  });
});

describe('Jalon 4 — Bot butin (PICKUP_LOOT) et prise de risque', () => {
  it('ramasse un butin sûr quand attemptLoot=true, l’ignore si attemptLoot=false, et refuse sous menace critique', () => {
    const baseMission: MissionDef = {
      ...REFERENCE_MISSIONS[0],
      loot: [
        { id: 'loot-safe', kind: 'RELIC', x: 5, y: 8, value: LOOT_CATALOG.RELIC.value },
      ],
    };
    const base = startedMission(baseMission, 12);
    const doorKey = getEdgeKey(4, 8, 5, 8);
    const safeState: GameState = {
      ...base,
      cpRerollAvailable: false,
      blips: [],
      blipReserve: [],
      spored: [],
      doors: { ...base.doors, [doorKey]: { ...base.doors[doorKey], open: true } },
    };

    const actionDisabled = chooseSalvagerAction(safeState, SALVAGER_AI_PROFILES.prudent, {
      attemptLoot: false,
    });
    expect(actionDisabled?.type).not.toBe('PICKUP_LOOT');

    const actionEnabled = chooseSalvagerAction(safeState, SALVAGER_AI_PROFILES.prudent, {
      attemptLoot: true,
    });
    expect(actionEnabled).toEqual({ type: 'PICKUP_LOOT', lootId: 'loot-safe' });

    // Terrain découvert sous menace immédiate (Sporulé adjacent au butin et faible réserve PA) -> refus de ramasser
    const dangerState: GameState = {
      ...safeState,
      salvagers: safeState.salvagers.map((u, idx) => (idx === 0 ? { ...u, ap: 1 } : u)),
      spored: [
        { id: 's-close', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
      ],
    };
    const actionUnderFire = chooseSalvagerAction(dangerState, SALVAGER_AI_PROFILES.prudent, {
      attemptLoot: true,
    });
    expect(actionUnderFire?.type).not.toBe('PICKUP_LOOT');
  });

  it('maintient un ratio de tentatives proche de la cible configurée par sous-graine et ramasse du butin en simulation réelle', () => {
    // 1. Vérification du tirage déterministe par sous-graine (deriveSubSeed(seed, 'LOOT', i))
    const seed = 2026;
    const totalDraws = 400;
    let attempts50 = 0;
    let attempts25 = 0;
    for (let i = 0; i < totalDraws; i++) {
      const u = createRng(deriveSubSeed(seed, 'LOOT', i)).next();
      if (u < 0.5) attempts50++;
      if (u < 0.25) attempts25++;
    }
    expect(attempts50 / totalDraws).toBeGreaterThan(0.42);
    expect(attempts50 / totalDraws).toBeLessThan(0.58);
    expect(attempts25 / totalDraws).toBeGreaterThan(0.18);
    expect(attempts25 / totalDraws).toBeLessThan(0.32);

    // 2. Exécution réelle sur une carte de référence avec butin et politique à 50 %
    const missionWithLoot: MissionDef = {
      ...REFERENCE_MISSIONS[1],
      loot: [
        { id: 'l1', kind: 'SAMPLE', x: 3, y: 6, value: LOOT_CATALOG.SAMPLE.value },
        { id: 'l2', kind: 'RELIC', x: 5, y: 5, value: LOOT_CATALOG.RELIC.value },
        { id: 'l3', kind: 'CAPACITOR', x: 6, y: 6, value: LOOT_CATALOG.CAPACITOR.value },
      ],
    };

    const eval50 = evaluateMissionDanger(missionWithLoot, {
      seed: 1234,
      lootAttemptRatio: DEFAULT_LOOT_ATTEMPT_RATIO,
    });
    expect(eval50.simulations).toBe(30);
    expect(eval50.N).toBe(30);
    expect(eval50.lootAttempts).toBeGreaterThanOrEqual(8);
    expect(eval50.lootAttempts).toBeLessThanOrEqual(22);
    expect(eval50.lootAttemptRate).toBeCloseTo(eval50.lootAttempts / 30, 10);
    expect(eval50.lootTaken).toBeGreaterThan(0);
    expect(eval50.lootValue).toBeGreaterThan(0);

    // Cible 0 % : aucune tentative ni récupération
    const eval0 = evaluateMissionDanger(missionWithLoot, {
      seed: 1234,
      simulations: 6,
      lootAttemptRatio: 0,
    });
    expect(eval0.lootAttempts).toBe(0);
    expect(eval0.lootAttemptRate).toBe(0);
    expect(eval0.lootTaken).toBe(0);
    expect(eval0.lootValue).toBe(0);

    // Cible 100 % : toutes les simulations tentent le butin
    const eval100 = evaluateMissionDanger(missionWithLoot, {
      seed: 1234,
      simulations: 6,
      lootAttemptRatio: 1,
    });
    expect(eval100.lootAttempts).toBe(6);
    expect(eval100.lootAttemptRate).toBe(1);
    expect(eval100.lootTaken).toBeGreaterThan(0);
  }, 90_000);
});

describe('Jalon 4 — Déterminisme et intégration MissionDef / LevelBlueprint', () => {
  it('produit exactement le même résultat sur deux évaluations identiques et accepte un LevelBlueprint', () => {
    const gen = generateSegmentMap({ seed: 7, level: 2, winType: 'KILL_COUNT' });
    const evalA = evaluateMissionDanger(gen.blueprint, {
      seed: 55,
      simulations: 4,
    });
    const evalB = evaluateMissionDanger(gen.blueprint, {
      seed: 55,
      simulations: 4,
    });

    expect(evalB).toEqual(evalA);
    expect(evalA.simulations).toBe(4);
    expect(evalA.N).toBe(4);
    expect(evalA.balanceHash).toMatch(/^[0-9a-f]{16}$/);
    expect(evalA.dangerScore).toBeGreaterThanOrEqual(0);
    expect(evalA.dangerScore).toBeLessThanOrEqual(100);
    expect(evalA.estimatedTurns).toBeGreaterThan(0);
    expect(DEFAULT_EVALUATION_SIMULATIONS).toBe(30);
  }, 60_000);

  it('ne modifie pas le comportement par défaut de runMatch', () => {
    const mission = getProceduralMission(1);
    const res = runMatch({ mission, seed: 11 });
    expect(res.lootAttempted).toBe(false);
    expect(res.lootTaken).toBe(0);
    expect(res.lootValue).toBe(0);
    expect(res.refusals).toBe(0);
  }, 30_000);
});

describe('Jalon 4 — balanceHash', () => {
  it('est stable dans le temps, insensible aux libellés/commentaires/tests, et sensible à toute règle d’équilibrage', () => {
    const base = computeBalanceHash();
    expect(base).toMatch(/^[0-9a-f]{16}$/);
    expect(computeBalanceHash()).toBe(base);

    // 1. Insensible au bruit : renommer un corps d100 ou passer un label différent ne change pas le hash
    const renamedBodies = {
      ...D100_BODIES,
      spored_host: { ...D100_BODIES.spored_host, name: 'Nom Cosmétique Modifié' },
    };
    expect(
      computeBalanceHash({
        d100Bodies: Object.fromEntries(
          Object.entries(renamedBodies).map(([k, v]) => {
            const { name: _n, ...rest } = v;
            void _n;
            return [k, rest];
          }),
        ),
      }),
    ).toBe(base);

    // 2. Sensible : modifier les PV d'un ennemi change balanceHash
    const origHp = D100_BODIES.spored_host.maxHP;
    try {
      (D100_BODIES.spored_host as { maxHP: number }).maxHP = origHp + 5;
      expect(computeBalanceHash()).not.toBe(base);
    } finally {
      (D100_BODIES.spored_host as { maxHP: number }).maxHP = origHp;
    }
    expect(computeBalanceHash()).toBe(base);

    // 3. Sensible : RULES, armes, armures, poids ennemis, bornes du générateur
    expect(
      computeBalanceHash({ rules: { ...RULES, salvagerAp: RULES.salvagerAp + 1 } }),
    ).not.toBe(base);
    expect(
      computeBalanceHash({
        rangedWeapons: {
          ...RANGED_WEAPONS,
          HEAVY_RIVETER: { ...RANGED_WEAPONS.HEAVY_RIVETER, hit: RANGED_WEAPONS.HEAVY_RIVETER.hit + 1 },
        },
      }),
    ).not.toBe(base);
    expect(
      computeBalanceHash({
        armors: {
          ...ARMOR_CATALOG,
          HEAVY: { ...ARMOR_CATALOG.HEAVY, ap: ARMOR_CATALOG.HEAVY.ap + 1 },
        },
      }),
    ).not.toBe(base);
    expect(
      computeBalanceHash({
        enemyRosterWeights: {
          ...ENEMY_ROSTER_WEIGHTS,
          3: { ...ENEMY_ROSTER_WEIGHTS[3], spored_brute: 9 },
        },
      }),
    ).not.toBe(base);
    expect(
      computeBalanceHash({
        difficultyBounds: { ...DIFFICULTY_BOUNDS, MAX_ACTIVE_SPORED: 24 },
      }),
    ).not.toBe(base);

    // 4. Cohérence avec evaluateMissionDanger + StatOverrides
    const evalBase = evaluateMissionDanger(REFERENCE_MISSIONS[0], { seed: 9, simulations: 1 });
    const evalOverride = evaluateMissionDanger(REFERENCE_MISSIONS[0], {
      seed: 9,
      simulations: 1,
      stats: { weapons: { HEAVY_RIVETER: { dice: 3 } } },
    });
    expect(evalBase.balanceHash).toBe(base);
    expect(evalOverride.balanceHash).not.toBe(base);
  }, 30_000);
});
