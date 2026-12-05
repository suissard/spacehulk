import { describe, expect, it } from 'vitest';
import type { DuelMonstrosityId, DuelResult } from '../sim/duel';
import {
  aggregateDuelCell,
  buildDuelMatrix,
  duelCellKey,
  expandDuelTasks,
  type DuelMatrixEntry,
  type DuelTroopDef,
} from '../sim/duelMatrix';

function fakeResult(
  monstrosity: DuelMonstrosityId,
  seed: number,
  outcome: DuelResult['outcome'],
  overrides: Partial<DuelResult> = {},
): DuelResult {
  return {
    monstrosity,
    distance: 6,
    seed,
    outcome,
    winner: outcome === 'VICTORY' ? 'SALVAGERS' : outcome === 'DEFEAT' ? 'MONSTROSITY' : 'NONE',
    turns: 3,
    salvagersLost: outcome === 'DEFEAT' ? 5 : 1,
    salvagersTotal: 5,
    monstrosityLost: outcome === 'VICTORY' ? 1 : 0,
    shots: 6,
    overwatchShots: 2,
    overwatchEntered: 4,
    meleeFights: 1,
    kills: outcome === 'VICTORY' ? 1 : 0,
    endMessage: '',
    ...overrides,
  };
}

const TROOPS: DuelTroopDef[] = [
  { id: 't1', label: 'Troupe Standard', squad: {}, squadArmors: {} },
  { id: 't2', label: 'Troupe Lourde', squad: {}, squadArmors: {} },
];

const MONSTERS: DuelMonstrosityId[] = ['spored', 'spored_brute', 'mycelium_mother'];

describe('tableau croisé du banc de duel', () => {
  it('produit une ligne par troupe et une colonne par monstruosité', () => {
    const entries: DuelMatrixEntry[] = [
      { troopId: 't1', result: fakeResult('spored', 1, 'VICTORY') },
      { troopId: 't2', result: fakeResult('mycelium_mother', 1, 'DEFEAT') },
    ];
    const matrix = buildDuelMatrix(TROOPS, MONSTERS, entries);

    expect(matrix.rows).toHaveLength(TROOPS.length);
    for (const row of matrix.rows) {
      expect(row).toHaveLength(MONSTERS.length);
    }
    expect(matrix.rows[0][0].troopId).toBe('t1');
    expect(matrix.rows[0][0].monstrosity).toBe('spored');
    expect(matrix.rows[1][2].troopId).toBe('t2');
    expect(matrix.rows[1][2].monstrosity).toBe('mycelium_mother');
    expect(matrix.byCellKey[duelCellKey('t1', 'spored')].wins).toBe(1);
    expect(matrix.byCellKey[duelCellKey('t1', 'spored_brute')].games).toBe(0);
  });

  it('agrège exactement les victoires, défaites, tours et pertes moyennes', () => {
    const results: DuelResult[] = [
      fakeResult('spored_brute', 1, 'VICTORY', { turns: 2, salvagersLost: 0, monstrosityLost: 1 }),
      fakeResult('spored_brute', 2, 'VICTORY', { turns: 4, salvagersLost: 2, monstrosityLost: 1 }),
      fakeResult('spored_brute', 3, 'DEFEAT', { turns: 6, salvagersLost: 5, monstrosityLost: 0 }),
      fakeResult('spored_brute', 4, 'ABORTED', { turns: 40, salvagersLost: 1, monstrosityLost: 0 }),
    ];

    const cell = aggregateDuelCell('t1', 'spored_brute', results);
    expect(cell.games).toBe(4);
    expect(cell.wins).toBe(2);
    expect(cell.losses).toBe(1);
    expect(cell.aborted).toBe(1);
    expect(cell.win.rate).toBeCloseTo(0.5, 6);
    // Tours moyens calculés sur les parties terminées (2, 4, 6 -> 4)
    expect(cell.avgTurns).toBeCloseTo(4, 6);
    // Pertes moyennes sur toutes les parties (0+2+5+1)/4 = 2, (1+1+0+0)/4 = 0.5
    expect(cell.avgSalvagersLost).toBeCloseTo(2, 6);
    expect(cell.avgMonstrosityLost).toBeCloseTo(0.5, 6);
  });

  it('calcule des intervalles de confiance Wilson cohérents (low < rate < high)', () => {
    const results: DuelResult[] = [
      ...Array.from({ length: 6 }, (_, i) => fakeResult('spored', i + 1, 'VICTORY')),
      ...Array.from({ length: 4 }, (_, i) => fakeResult('spored', i + 7, 'DEFEAT')),
    ];
    const cell = aggregateDuelCell('t1', 'spored', results);
    expect(cell.win.rate).toBeCloseTo(0.6, 6);
    expect(cell.win.low).toBeGreaterThan(0);
    expect(cell.win.low).toBeLessThan(cell.win.rate);
    expect(cell.win.high).toBeGreaterThan(cell.win.rate);
    expect(cell.win.high).toBeLessThan(1);
  });

  it('déplie les tâches avec des graines déterministes 1..N par cellule', () => {
    const tasks = expandDuelTasks({
      troops: TROOPS,
      monstrosities: MONSTERS,
      distance: 6,
      iterations: 3,
    });
    expect(tasks).toHaveLength(2 * 3 * 3);
    expect(tasks.slice(0, 3).map((t) => t.seed)).toEqual([1, 2, 3]);
    expect(tasks[0].troopId).toBe('t1');
    expect(tasks[0].monstrosity).toBe('spored');
    expect(tasks[tasks.length - 1].troopId).toBe('t2');
    expect(tasks[tasks.length - 1].monstrosity).toBe('mycelium_mother');
  });
});
