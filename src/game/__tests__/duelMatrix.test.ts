import { describe, expect, it } from 'vitest';
import type { DuelMonstrosityId, DuelResult } from '../sim/duel';
import {
  aggregateDuelCell,
  buildDuelMatrix,
  buildDuelSliceMatrix,
  computeDistributionStats,
  duelCellKey,
  expandDuelTasks,
  normalizeDuelDistances,
  normalizeDuelMonsterCounts,
  type DuelMatrixEntry,
  type DuelUnitDef,
} from '../sim/duelMatrix';

function fakeResult(
  monstrosity: DuelMonstrosityId,
  distance: number,
  seed: number,
  outcome: DuelResult['outcome'],
  overrides: Partial<DuelResult> = {},
): DuelResult {
  return {
    monstrosity,
    distance,
    monsterCount: 1,
    seed,
    outcome,
    winner: outcome === 'VICTORY' ? 'SALVAGERS' : outcome === 'DEFEAT' ? 'MONSTROSITY' : 'NONE',
    turns: 3,
    salvagersLost: outcome === 'DEFEAT' ? 1 : 0,
    salvagersTotal: 1,
    monstrosityLost: outcome === 'VICTORY' ? 1 : 0,
    monstrosityTotal: 1,
    salvagerHpRemaining: outcome === 'DEFEAT' ? 0 : 20,
    salvagerHpMax: 26,
    monstrosityHpRemaining: outcome === 'VICTORY' ? 0 : 28,
    monstrosityHpMax: 28,
    shots: 4,
    overwatchShots: 1,
    overwatchEntered: distance > 2 ? 2 : 0,
    meleeFights: distance <= 2 ? 2 : 0,
    kills: outcome === 'VICTORY' ? 1 : 0,
    endMessage: '',
    ...overrides,
  };
}

const UNIT: DuelUnitDef = { id: 'u1', label: 'Ferrailleur Standard' };
const DISTANCES = [2, 8];
const MONSTERS: DuelMonstrosityId[] = ['spored', 'spored_brute', 'mycelium_mother'];

describe('tableau croisé du banc de duel (distances × monstruosités)', () => {
  it('valide et trie les distances sélectionnées', () => {
    expect(normalizeDuelDistances([8, 2, 8, 4])).toEqual([2, 4, 8]);
    expect(() => normalizeDuelDistances([])).toThrow();
    expect(() => normalizeDuelDistances([0, 4])).toThrow();
    expect(() => normalizeDuelDistances([13])).toThrow();
  });

  it('produit une ligne par distance, une colonne par monstruosité et une synthèse par monstre', () => {
    const entries: DuelMatrixEntry[] = [
      { unitId: 'u1', result: fakeResult('spored', 2, 1, 'VICTORY') },
      { unitId: 'u1', result: fakeResult('spored', 8, 1, 'VICTORY') },
      { unitId: 'u1', result: fakeResult('mycelium_mother', 8, 1, 'DEFEAT') },
      // Autre unité ignorée dans cette matrice
      { unitId: 'u2', result: fakeResult('spored', 2, 1, 'DEFEAT') },
    ];
    const matrix = buildDuelMatrix(UNIT, DISTANCES, MONSTERS, entries);

    expect(matrix.distances).toEqual([2, 8]);
    expect(matrix.rows).toHaveLength(DISTANCES.length);
    for (const row of matrix.rows) {
      expect(row).toHaveLength(MONSTERS.length);
    }
    expect(matrix.rows[0][0].distance).toBe(2);
    expect(matrix.rows[0][0].monstrosity).toBe('spored');
    expect(matrix.rows[1][2].distance).toBe(8);
    expect(matrix.rows[1][2].monstrosity).toBe('mycelium_mother');
    expect(matrix.byCellKey[duelCellKey('u1', 2, 'spored')].wins).toBe(1);
    expect(matrix.byCellKey[duelCellKey('u1', 2, 'spored_brute')].games).toBe(0);

    // Synthèse sur les distances
    expect(matrix.summaryByMonstrosity).toHaveLength(MONSTERS.length);
    expect(matrix.summaryByMonstrosity[0].games).toBe(2);
    expect(matrix.summaryByMonstrosity[0].wins).toBe(2);
    expect(matrix.summaryByMonstrosity[2].games).toBe(1);
    expect(matrix.summaryByMonstrosity[2].losses).toBe(1);
  });

  it('agrège exactement les victoires, défaites, tours et pertes moyennes', () => {
    const results: DuelResult[] = [
      fakeResult('spored_brute', 4, 1, 'VICTORY', { turns: 2, salvagersLost: 0, monstrosityLost: 1 }),
      fakeResult('spored_brute', 4, 2, 'VICTORY', { turns: 4, salvagersLost: 0, monstrosityLost: 1 }),
      fakeResult('spored_brute', 4, 3, 'DEFEAT', { turns: 6, salvagersLost: 1, monstrosityLost: 0 }),
      fakeResult('spored_brute', 4, 4, 'ABORTED', { turns: 40, salvagersLost: 0, monstrosityLost: 0 }),
    ];

    const cell = aggregateDuelCell('u1', 4, 'spored_brute', results);
    expect(cell.games).toBe(4);
    expect(cell.wins).toBe(2);
    expect(cell.losses).toBe(1);
    expect(cell.aborted).toBe(1);
    expect(cell.win.rate).toBeCloseTo(0.5, 6);
    expect(cell.avgTurns).toBeCloseTo(4, 6);
    expect(cell.avgSalvagersLost).toBeCloseTo(0.25, 6);
    expect(cell.avgMonstrosityLost).toBeCloseTo(0.5, 6);
  });

  it('calcule des intervalles de confiance Wilson cohérents (low < rate < high)', () => {
    const results: DuelResult[] = [
      ...Array.from({ length: 6 }, (_, i) => fakeResult('spored', 6, i + 1, 'VICTORY')),
      ...Array.from({ length: 4 }, (_, i) => fakeResult('spored', 6, i + 7, 'DEFEAT')),
    ];
    const cell = aggregateDuelCell('u1', 6, 'spored', results);
    expect(cell.win.rate).toBeCloseTo(0.6, 6);
    expect(cell.win.low).toBeGreaterThan(0);
    expect(cell.win.low).toBeLessThan(cell.win.rate);
    expect(cell.win.high).toBeGreaterThan(cell.win.rate);
    expect(cell.win.high).toBeLessThan(1);
  });

  it('déplie les tâches en 1v1 avec des graines déterministes 1..N par cellule', () => {
    const tasks = expandDuelTasks({
      units: [UNIT],
      distances: [8, 2],
      monstrosities: MONSTERS,
      iterations: 3,
    });
    expect(tasks).toHaveLength(2 * 3 * 3);
    expect(tasks.every((t) => t.attackerCount === 1)).toBe(true);
    expect(tasks.slice(0, 3).map((t) => t.seed)).toEqual([1, 2, 3]);
    expect(tasks[0].distance).toBe(2);
    expect(tasks[0].monstrosity).toBe('spored');
    expect(tasks[tasks.length - 1].distance).toBe(8);
    expect(tasks[tasks.length - 1].monstrosity).toBe('mycelium_mother');
  });

  it('calcule exactement la moyenne et l’écart type d’échantillon (N-1) sur des valeurs fixes connues', () => {
    // [10, 14, 18, 22, 26] -> moyenne = 18, somme carrés écarts = 64+16+0+16+64 = 160, s = sqrt(160/4) = sqrt(40)
    const stats = computeDistributionStats([10, 14, 18, 22, 26]);
    expect(stats.n).toBe(5);
    expect(stats.mean).toBeCloseTo(18, 6);
    expect(stats.stdDev).toBeCloseTo(Math.sqrt(40), 6);
    expect(stats.min).toBe(10);
    expect(stats.max).toBe(26);
    expect(stats.values).toEqual([10, 14, 18, 22, 26]);

    // Cas limites N=0 et N=1 et valeurs constantes
    expect(computeDistributionStats([])).toEqual({
      n: 0,
      mean: 0,
      stdDev: 0,
      min: 0,
      max: 0,
      values: [],
    });
    expect(computeDistributionStats([12])).toEqual({
      n: 1,
      mean: 12,
      stdDev: 0,
      min: 12,
      max: 12,
      values: [12],
    });
    expect(computeDistributionStats([7, 7, 7]).stdDev).toBe(0);
  });

  it('agrège les PV restants (Ferrailleur et monstre si survit) en valeur absolue et en %', () => {
    const results: DuelResult[] = [
      fakeResult('spored_brute', 2, 1, 'VICTORY', {
        salvagerHpRemaining: 20,
        salvagerHpMax: 26,
        monstrosityHpRemaining: 0,
        monstrosityHpMax: 65,
      }),
      fakeResult('spored_brute', 2, 2, 'VICTORY', {
        salvagerHpRemaining: 12,
        salvagerHpMax: 26,
        monstrosityHpRemaining: 0,
        monstrosityHpMax: 65,
      }),
      fakeResult('spored_brute', 2, 3, 'DEFEAT', {
        salvagerHpRemaining: 0,
        salvagerHpMax: 26,
        monstrosityHpRemaining: 40,
        monstrosityHpMax: 65,
      }),
      fakeResult('spored_brute', 2, 4, 'ABORTED', {
        salvagerHpRemaining: 8,
        salvagerHpMax: 26,
        monstrosityHpRemaining: 25,
        monstrosityHpMax: 65,
      }),
    ];

    const cell = aggregateDuelCell('u1', 2, 'spored_brute', results, 1);
    expect(cell.wins).toBe(2);
    expect(cell.losses).toBe(1);
    expect(cell.draws).toBe(1);
    // PV moyens Ferrailleur = (20 + 12 + 0 + 8) / 4 = 10
    expect(cell.avgSalvagerHp).toBeCloseTo(10, 6);
    expect(cell.avgSalvagerHpMax).toBe(26);
    expect(cell.avgSalvagerHpPct).toBeCloseTo(10 / 26, 6);
    expect(cell.avgSalvagerHpOnWin).toBeCloseTo(16, 6);
    // Écart type d'échantillon sur [20, 12, 0, 8] : moy=10, var=(100+4+100+4)/3 = 208/3
    expect(cell.salvagerHpStats.mean).toBeCloseTo(10, 6);
    expect(cell.salvagerHpStats.stdDev).toBeCloseTo(Math.sqrt(208 / 3), 6);

    // PV monstre si survit : 2 duels avec survie (40 et 25) -> moy = 32.5 / 65 = 50 %
    expect(cell.monstrositySurvivals).toBe(2);
    expect(cell.avgMonstrosityHpWhenSurvives).toBeCloseTo(32.5, 6);
    expect(cell.avgMonstrosityHpWhenSurvivesPct).toBeCloseTo(0.5, 6);
    // Sur l'ensemble des 4 duels : (0 + 0 + 40 + 25) / 4 = 16.25
    expect(cell.avgMonstrosityHp).toBeCloseTo(16.25, 6);
  });

  it('construit les deux vues 2D (Monstres × Nombre et Monstres × Distances) et valide monsterCounts', () => {
    expect(normalizeDuelMonsterCounts([3, 1, 3])).toEqual([1, 3]);
    expect(() => normalizeDuelMonsterCounts([])).toThrow();
    expect(() => normalizeDuelMonsterCounts([0])).toThrow();
    expect(() => normalizeDuelMonsterCounts([7])).toThrow();

    const entries: DuelMatrixEntry[] = [
      { unitId: 'u1', result: fakeResult('spored', 2, 1, 'VICTORY', { monsterCount: 1 }) },
      { unitId: 'u1', result: fakeResult('spored', 2, 2, 'DEFEAT', { monsterCount: 3, monstrosityTotal: 3 }) },
      { unitId: 'u1', result: fakeResult('spored', 8, 1, 'VICTORY', { monsterCount: 1 }) },
      { unitId: 'u1', result: fakeResult('spored', 8, 2, 'VICTORY', { monsterCount: 3, monstrosityTotal: 3 }) },
    ];

    const byCount = buildDuelSliceMatrix({
      unit: UNIT,
      mode: 'BY_COUNT',
      distances: [2, 8],
      monsterCounts: [1, 3],
      monstrosities: ['spored'],
      entries,
      fixedDistance: 2,
      fixedMonsterCount: 1,
    });
    expect(byCount.rows.map((r) => r.label)).toEqual(['1 monstre', '3 monstres']);
    expect(byCount.rows[0].cells[0].wins).toBe(1);
    expect(byCount.rows[1].cells[0].losses).toBe(1);

    const byDist = buildDuelSliceMatrix({
      unit: UNIT,
      mode: 'BY_DISTANCE',
      distances: [2, 8],
      monsterCounts: [1, 3],
      monstrosities: ['spored'],
      entries,
      fixedDistance: 2,
      fixedMonsterCount: 3,
    });
    expect(byDist.rows.map((r) => r.label)).toEqual(['2 cases', '8 cases']);
    expect(byDist.rows[0].cells[0].losses).toBe(1);
    expect(byDist.rows[1].cells[0].wins).toBe(1);
  });
});
