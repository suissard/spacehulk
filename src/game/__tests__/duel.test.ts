import { describe, expect, it } from 'vitest';
import { chebyshev, isWalkableTile } from '../board';
import { applyGameAction } from '../engine';
import {
  DUEL_MONSTROSITY_IDS,
  buildDuelMission,
  chooseDuelSalvagerAction,
  createDuelInitialState,
  runDuel,
} from '../sim/duel';
import { runDuelUnitMatrix } from '../sim/duelMatrix';

describe('duel en couloir (module pur)', () => {
  it('valide les bornes de distance, assaillants et monstruosité', () => {
    expect(() => buildDuelMission({ distance: 0, monstrosity: 'spored' })).toThrow();
    expect(() => buildDuelMission({ distance: 13, monstrosity: 'spored' })).toThrow();
    expect(() =>
      buildDuelMission({ distance: 5, attackerCount: 0, monstrosity: 'spored' }),
    ).toThrow();
    expect(() =>
      buildDuelMission({ distance: 5, attackerCount: 6, monstrosity: 'spored' }),
    ).toThrow();
    expect(() =>
      buildDuelMission({ distance: 5, monsterCount: 0, monstrosity: 'spored' }),
    ).toThrow();
    expect(() =>
      buildDuelMission({ distance: 5, monsterCount: 7, monstrosity: 'spored' }),
    ).toThrow();
    expect(() =>
      buildDuelMission({
        distance: 5,
        monstrosity: 'inconnu' as (typeof DUEL_MONSTROSITY_IDS)[number],
      }),
    ).toThrow();
  });

  it('gère plusieurs monstres simultanés (1..6) et réduit les victoires face au nombre', () => {
    const mission3 = buildDuelMission({ distance: 4, monsterCount: 3, monstrosity: 'spored' });
    expect(mission3.winTarget).toBe(3);

    const { state } = createDuelInitialState({
      distance: 4,
      monsterCount: 3,
      monstrosity: 'spored',
      seed: 1,
    });
    expect(state.spored).toHaveLength(3);
    expect(state.spored.map((s) => s.x)).toEqual([5, 6, 7]);
    expect(chebyshev(state.salvagers[0].x, state.salvagers[0].y, state.spored[0].x, state.spored[0].y)).toBe(4);

    // 1 monstre identique à l'appel sans monsterCount
    const oneDefault = runDuel({ distance: 2, monstrosity: 'spored_brute', seed: 5 });
    const oneExplicit = runDuel({ distance: 2, monsterCount: 1, monstrosity: 'spored_brute', seed: 5 });
    expect(oneExplicit).toEqual(oneDefault);

    // 3 monstres simultanés : plus difficile pour le Ferrailleur que 1 seul
    const m1 = runDuelUnitMatrix({
      unit: { id: 'std1', label: 'Standard', loadout: 'HEAVY_RIVETER' },
      distances: [2],
      monsterCounts: [1],
      monstrosities: ['spored'],
      iterations: 20,
    }).rows[0][0];
    const m3 = runDuelUnitMatrix({
      unit: { id: 'std3', label: 'Standard', loadout: 'HEAVY_RIVETER' },
      distances: [2],
      monsterCounts: [3],
      monstrosities: ['spored'],
      iterations: 20,
    }).rows[0][0];
    expect(m3.win.rate).toBeLessThan(m1.win.rate);
    expect(m3.avgMonstrosityHpMax).toBe(28 * 3);

    // Déterminisme en multi-monstres
    const d3a = runDuel({ distance: 4, monsterCount: 3, monstrosity: 'spored', seed: 11 });
    const d3b = runDuel({ distance: 4, monsterCount: 3, monstrosity: 'spored', seed: 11 });
    expect(d3a).toEqual(d3b);
  });

  it.each([1, 2, 5, 12])(
    'respecte exactement la distance initiale demandée (%i cases)',
    (distance) => {
      for (const attackerCount of [1, 5]) {
        const { state } = createDuelInitialState({
          distance,
          attackerCount,
          monstrosity: 'spored',
          seed: 1,
        });
        expect(state.salvagers).toHaveLength(attackerCount);
        expect(state.spored).toHaveLength(1);
        const enemy = state.spored[0];
        const minChebyshev = Math.min(
          ...state.salvagers.map((m) => chebyshev(m.x, m.y, enemy.x, enemy.y)),
        );
        const minManhattan = Math.min(
          ...state.salvagers.map((m) => Math.abs(m.x - enemy.x) + Math.abs(m.y - enemy.y)),
        );
        expect(minChebyshev).toBe(distance);
        expect(minManhattan).toBe(distance);
      }
    },
  );

  it('construit un couloir rectiligne et étanche sans issue ni renfort', () => {
    const mission = buildDuelMission({ distance: 6, attackerCount: 5, monstrosity: 'spored_brute' });
    expect(mission.doors).toHaveLength(0);
    expect(mission.wideDoors ?? []).toHaveLength(0);
    expect(mission.initialBlips).toHaveLength(0);
    expect(mission.map).toHaveLength(3);
    expect(mission.map[0].every((t) => t === 0)).toBe(true);
    expect(mission.map[2].every((t) => t === 0)).toBe(true);

    const { state } = createDuelInitialState({
      distance: 6,
      attackerCount: 5,
      monstrosity: 'spored_brute',
      seed: 1,
    });
    expect(state.entryPoints).toHaveLength(0);
    for (let x = 0; x < state.cols; x++) {
      expect(isWalkableTile(state, x, 0)).toBe(false);
      expect(isWalkableTile(state, x, 2)).toBe(false);
    }
    expect(isWalkableTile(state, 0, 1)).toBe(false);
    expect(isWalkableTile(state, state.cols - 1, 1)).toBe(false);
    for (let x = 1; x <= 5 + 6; x++) {
      expect(isWalkableTile(state, x, 1)).toBe(true);
    }
  });

  it('passe en Alerte au-delà de 2 cases et jamais à 2 cases ou moins', () => {
    // À 6 cases (5 assaillants) : le premier tour met en Alerte, sans avancer ni tirer.
    let farState = createDuelInitialState({
      distance: 6,
      attackerCount: 5,
      monstrosity: 'spored',
      seed: 1,
    }).state;
    const farActions: string[] = [];
    for (let i = 0; i < 40 && farState.phase === 'SALVAGERS'; i++) {
      const act = chooseDuelSalvagerAction(farState);
      if (!act) break;
      farActions.push(act.type);
      farState = applyGameAction(farState, act).state;
    }
    expect(farActions).toContain('OVERWATCH');
    expect(farActions).not.toContain('MOVE_SALVAGER');
    expect(farActions).not.toContain('SHOOT_BUTTON');

    // À 2 cases (1 assaillant au contact de tir) : aucune mise en Alerte.
    let closeState = createDuelInitialState({
      distance: 2,
      attackerCount: 1,
      monstrosity: 'spored_brute',
      seed: 1,
    }).state;
    const closeActions: string[] = [];
    for (let i = 0; i < 40 && closeState.phase === 'SALVAGERS'; i++) {
      const act = chooseDuelSalvagerAction(closeState);
      if (!act) break;
      closeActions.push(act.type);
      closeState = applyGameAction(closeState, act).state;
    }
    expect(closeActions).not.toContain('OVERWATCH');
    expect(closeActions.some((t) => t === 'SHOOT_BUTTON' || t === 'MELEE_BUTTON')).toBe(true);
  });

  it('est strictement déterministe (même graine ⇒ même résultat) et couvre les 6 monstruosités', () => {
    const a = runDuel({ distance: 6, monstrosity: 'spored_brute', seed: 7 });
    const b = runDuel({ distance: 6, monstrosity: 'spored_brute', seed: 7 });
    expect(a).toEqual(b);

    const defaultInit = createDuelInitialState({ distance: 6, monstrosity: 'spored', seed: 1 });
    expect(defaultInit.state.salvagers).toHaveLength(1);
    const defaultRun = runDuel({ distance: 6, monstrosity: 'spored', seed: 1 });
    expect(defaultRun.salvagersTotal).toBe(1);

    for (const monstrosity of DUEL_MONSTROSITY_IDS) {
      const res = runDuel({ distance: 5, monstrosity, seed: 1 });
      expect(res.outcome).not.toBe('ABORTED');
      expect(res.salvagersTotal).toBe(1);
      expect(res.turns).toBeGreaterThanOrEqual(1);
    }
  });

  it('fait varier les taux entre distance 1 (corps à corps) et distance 10 (tir) en 1v1', () => {
    const matrix = runDuelUnitMatrix({
      unit: { id: 'u_riveter', label: 'Riveuse lourde', loadout: 'HEAVY_RIVETER' },
      distances: [1, 10],
      monstrosities: ['spored_brute'],
      iterations: 20,
    });
    const d1 = matrix.rows[0][0];
    const d10 = matrix.rows[1][0];
    expect(d1.distance).toBe(1);
    expect(d10.distance).toBe(10);
    expect(d1.avgOverwatchEntered).toBe(0);
    expect(d10.avgOverwatchEntered).toBeGreaterThan(0);
    expect(d1.win.rate).not.toBe(d10.win.rate);
  });

  it('vérifie la simulation réelle 1 unité × 6 monstruosités × 2 distances sur 10 itérations', () => {
    const matrix = runDuelUnitMatrix({
      unit: { id: 'std', label: 'Ferrailleur standard' },
      distances: [2, 8],
      iterations: 10,
    });
    expect(matrix.rows).toHaveLength(2);
    expect(matrix.summaryByMonstrosity).toHaveLength(6);
    for (const row of matrix.rows) {
      expect(row).toHaveLength(6);
      for (const cell of row) {
        expect(cell.games).toBe(10);
        expect(cell.aborted).toBe(0);
        expect(cell.win.low).toBeGreaterThanOrEqual(0);
        expect(cell.win.high).toBeLessThanOrEqual(1);
      }
    }

    // À 2 cases en 1v1, aucune mise en Alerte au tour 1
    const closeDuel = runDuel({
      distance: 2,
      attackerCount: 1,
      monstrosity: 'spored',
      seed: 1,
    });
    expect(closeDuel.overwatchEntered).toBe(0);
  });

  it('mesure réelle 1v1 (2 cases vs 8 cases, 20 itérations) : discrimine les monstres et les distances', () => {
    for (const unit of [
      { id: 'std', label: 'Ferrailleur standard' },
      { id: 'riv', label: 'Riveuse lourde', loadout: 'HEAVY_RIVETER' as const },
    ]) {
      const m = runDuelUnitMatrix({ unit, distances: [2, 8], iterations: 20 });
      const rates = m.rows.flat().map((c) => c.win.rate);
      const uniqueRates = new Set(rates);
      // Le tableau ne doit pas être plat (ni tout à 100 %, ni tout à 0 %)
      expect(uniqueRates.size).toBeGreaterThan(1);
      expect(rates.some((r) => r < 1 && r > 0)).toBe(true);
      // À 2 cases, la Mycète-Mère est plus dangereuse que le Sporulé Infesté
      const d2Spored = m.rows[0][0];
      const d2Mother = m.rows[0][5];
      expect(d2Mother.win.rate).toBeLessThan(d2Spored.win.rate);
      // À 8 cases, l'Alerte protège le Ferrailleur face à la Mycète-Mère
      const d8Mother = m.rows[1][5];
      expect(d8Mother.win.rate).toBeGreaterThan(d2Mother.win.rate);
    }
  });
});
