import { describe, expect, it } from 'vitest';
import { getProceduralMission } from '../missions';
import { RULES } from '../rules';
import {
  analyzeExperiment,
  buildCells,
  cellVariant,
  countCells,
  experimentVariants,
  findInteraction,
  packSamples,
  slotsWearingArmor,
  toSamples,
  unpackSamples,
  validateFactors,
  type ExperimentSample,
  type FactorDef,
} from '../sim/experiment';
import {
  expandJob,
  mapSimilarity,
  resolveMap,
  resolveMapDetailed,
  runTask,
  spawnMetrics,
  type SimJob,
} from '../sim/jobs';
import { buildProceduralMission } from '../generator';
import { applyMissionOverrides, withStatOverrides } from '../sim/variants';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

const FACTORS: FactorDef[] = [
  { target: { kind: 'turns' }, levels: [0, 6] },
  { target: { kind: 'balance', key: 'reinforcePerTurn' }, levels: [0, 1, 2] },
];

describe('plan factoriel', () => {
  it('croise tous les niveaux, premier facteur le plus lent', () => {
    expect(countCells(FACTORS)).toBe(6);
    expect(buildCells(FACTORS)).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
    ]);
    expect(buildCells([])).toEqual([]);
  });

  it('traduit une cellule en variante (contrat, coûts, stats, équipe)', () => {
    const v = cellVariant(
      [
        ...FACTORS,
        { target: { kind: 'cost', key: 'torch' }, levels: [1, 2] },
        { target: { kind: 'weapon', id: 'TORCH_PURGER', key: 'range' }, levels: [8, 16] },
        { target: { kind: 'loadout', slot: 'D' }, levels: ['TORCH_PURGER', 'BREACH_SAW'] },
        { target: { kind: 'armorSlot', slot: 'Z' }, levels: ['HEAVY', 'SUPER_HEAVY'] },
      ],
      [1, 2, 0, 1, 0, 1],
    );
    expect(v.mission).toEqual({ turnsDelta: 6, balance: { reinforcePerTurn: 2 } });
    expect(v.stats).toEqual({ costs: { torch: 1 }, weapons: { TORCH_PURGER: { range: 16 } } });
    expect(v.squad).toEqual({ D: 'TORCH_PURGER' });
    expect(v.squadArmors).toEqual({ Z: 'SUPER_HEAVY' });
    expect(v.label).toContain('Tours supplémentaires = +6');
  });

  it('signale les facteurs en double et les niveaux insuffisants', () => {
    expect(validateFactors(FACTORS)).toEqual([]);
    expect(validateFactors([])).toHaveLength(1);
    const issues = validateFactors([
      { target: { kind: 'turns' }, levels: [0] },
      { target: { kind: 'turns' }, levels: [1, 1] },
    ]);
    expect(issues.join(' ')).toMatch(/deux fois/);
    expect(issues.join(' ')).toMatch(/au moins 2 niveaux/);
    expect(issues.join(' ')).toMatch(/en double/);
  });

  it('applique les ajustements de contrat et les coûts, puis restaure', () => {
    const m = [1, 2, 3, 4, 5, 6, 7, 8]
      .map((n) => getProceduralMission(n))
      .find((x) => typeof x.maxTurns === 'number')!;
    const adj = applyMissionOverrides(m, { turnsDelta: 5, balance: { cpBonus: 2 } });
    expect(adj.maxTurns).toBe((m.maxTurns ?? 0) + 5);
    expect(adj.balance?.cpBonus).toBe(2);
    expect(adj.balance?.maxTurns).toBe(adj.maxTurns);
    const torch = RULES.salvagerCosts.torch;
    withStatOverrides({ costs: { torch: 1 } }, () => expect(RULES.salvagerCosts.torch).toBe(1));
    expect(RULES.salvagerCosts.torch).toBe(torch);
  });

  it('joue un plan réel et étiquette les parties par cellule', () => {
    const factors: FactorDef[] = [{ target: { kind: 'turns' }, levels: [-100, 0] }];
    const job: SimJob = {
      maps: [{ kind: 'campaign', number: 2 }],
      gamesPerMap: 2,
      baseSeed: 9,
      policies: ['prudent'],
      variants: experimentVariants(factors),
    };
    const results = expandJob(job).map((t) => runTask(job, t));
    expect(results.map((r) => r.variantIndex)).toEqual([0, 0, 1, 1]);
    // Limite ramenée à 1 tour : la partie s'arrête au plus tard au tour 2.
    for (const r of results.filter((x) => x.variantIndex === 0))
      expect(r.turns).toBeLessThanOrEqual(2);
    const samples = toSamples(results);
    const analysis = analyzeExperiment(factors, samples);
    expect(analysis.samples).toBe(4);
    expect(unpackSamples(JSON.parse(JSON.stringify(packSamples(samples))))).toEqual(samples);
  }, 30000);
});

describe('analyse d’un plan', () => {
  const sample = (v: number, win: boolean): ExperimentSample => ({
    v,
    o: win ? 'V' : 'D',
    turns: 8,
    kills: 3,
    lost: win ? 0 : 5,
    winType: 'PURGE_ROOM',
    map: 'm',
  });

  it('attribue l’effet au facteur qui fait varier la victoire', () => {
    // Facteur 0 (tours) décisif : +6 → 90 % de victoires, 0 → 10 %. Facteur 1 neutre.
    const samples: ExperimentSample[] = [];
    buildCells(FACTORS).forEach((cell, v) => {
      for (let i = 0; i < 20; i++) samples.push(sample(v, cell[0] === 1 ? i < 18 : i < 2));
    });
    const a = analyzeExperiment(FACTORS, samples);
    const [turns, reinforce] = a.factors;
    expect(turns.eta2).toBeGreaterThan(0.5);
    expect(reinforce.eta2).toBeLessThan(0.01);
    expect(turns.range).toBeCloseTo(0.8, 5);
    expect(turns.r).toBeGreaterThan(0.7);
    expect(turns.significant).toBe(true);
    expect(reinforce.significant).toBe(false);
    expect(turns.best.label).toBe('+6');
    expect(a.cells[0].labels[0]).toBe('+6');
    expect(findInteraction(a, 1, 0)?.eta2).toBeLessThan(0.01);
  });

  it('détecte une interaction pure (effet seulement quand les deux facteurs sont hauts)', () => {
    const two: FactorDef[] = [
      { target: { kind: 'turns' }, levels: [0, 6] },
      { target: { kind: 'balance', key: 'cpBonus' }, levels: [0, 2] },
    ];
    const samples: ExperimentSample[] = [];
    buildCells(two).forEach((cell, v) => {
      const xor = cell[0] !== cell[1];
      for (let i = 0; i < 20; i++) samples.push(sample(v, xor));
    });
    const a = analyzeExperiment(two, samples);
    expect(a.factors[0].eta2).toBeLessThan(0.01);
    expect(a.interactions[0].eta2).toBeGreaterThan(0.9);
    expect(a.interactions[0].grid[0][1].mean).toBe(1);
  });

  it('métrique inversée : moins de pertes est meilleur', () => {
    const samples = [sample(0, false), sample(3, true)];
    const a = analyzeExperiment(FACTORS, samples, 'losses');
    expect(a.factors[0].best.label).toBe('+6');
  });
});

describe('facteurs de génération de carte', () => {
  const source = { kind: 'segments' as const, seed: 3, level: 6, winType: 'PURGE_ROOM' as const };

  it('sur les tronçons, la distance d’apparition garde la même disposition', () => {
    const base = resolveMap(source);
    for (const d of [6, 12, 16]) {
      const r = resolveMapDetailed(source, [], { minSpawnDistance: d });
      expect(mapSimilarity(base, r.mission)).toBe(1);
      const m = spawnMetrics(r.mission);
      if (m.minBlipDistance !== null) expect(m.minBlipDistance).toBeGreaterThanOrEqual(d);
    }
    const few = resolveMap(source, [], { initialBlipCount: 1 });
    expect(mapSimilarity(base, few)).toBe(1);
    expect(few.initialBlips).toHaveLength(1);
  });

  it('sans réglage, campagne et tronçons sont inchangés', () => {
    expect(resolveMap({ kind: 'campaign', number: 3 })).toEqual(getProceduralMission(3));
    expect(resolveMap({ kind: 'campaign', number: 3 }, [], {})).toEqual(buildProceduralMission(3));
  });

  it('chaque variante joue la carte régénérée avec ses réglages', () => {
    const factors: FactorDef[] = [
      { target: { kind: 'generation', key: 'initialBlipCount' }, levels: [0, 4] },
    ];
    expect(cellVariant(factors, [1]).generation).toEqual({ initialBlipCount: 4 });
    const job: SimJob = {
      maps: [source, { kind: 'mission', mission: REFERENCE_MISSIONS[0] }],
      gamesPerMap: 1,
      baseSeed: 3,
      policies: ['prudent'],
      variants: experimentVariants(factors),
    };
    const cache = new Map();
    const results = expandJob(job).map((t) => runTask(job, t, cache));
    expect(results).toHaveLength(4);
    // Une carte par (carte, réglage) pour les cartes générées ; le contrat classique n'est pas régénéré.
    expect([...cache.keys()].sort()).toEqual([
      '0|{"initialBlipCount":0}',
      '0|{"initialBlipCount":4}',
      '1',
    ]);
    expect(cache.get('0|{"initialBlipCount":0}').initialBlips).toHaveLength(0);
  }, 30000);
});

describe('escouade de base d’un plan', () => {
  it('s’applique à chaque cellule, les facteurs d’emplacement priment', () => {
    const factors: FactorDef[] = [
      { target: { kind: 'armor', id: 'HEAVY', key: 'ap' }, levels: [4, 5] },
      { target: { kind: 'armorSlot', slot: 'Z' }, levels: ['HEAVY', 'SUPER_HEAVY'] },
    ];
    const base = {
      squad: { D: 'BREACH_SAW' as const },
      squadArmors: { L: 'HEAVY' as const, Z: 'LIGHT' as const },
    };
    const variants = experimentVariants(factors, base);
    expect(variants).toHaveLength(4);
    for (const v of variants) {
      expect(v.squad).toEqual({ D: 'BREACH_SAW' });
      expect(v.squadArmors?.L).toBe('HEAVY');
      expect(['HEAVY', 'SUPER_HEAVY']).toContain(v.squadArmors?.Z);
    }
    expect(experimentVariants(factors)[0].squad).toBeUndefined();
  });

  it('indique qui porte le châssis visé', () => {
    expect(slotsWearingArmor('HEAVY')).toEqual({ wearing: [], unknown: ['L', 'Z', 'G', 'D', 'N'] });
    const all = {
      squadArmors: { L: 'HEAVY', Z: 'HEAVY', G: 'HEAVY', D: 'HEAVY', N: 'HEAVY' },
    } as const;
    expect(slotsWearingArmor('HEAVY', all).wearing).toEqual(['L', 'Z', 'G', 'D', 'N']);
    expect(slotsWearingArmor('LIGHT', all)).toEqual({ wearing: [], unknown: [] });
    // Dotation fixée sans armure : châssis par défaut de la dotation.
    expect(slotsWearingArmor('HEAVY', { squad: { Z: 'TORCH_PURGER' } }).wearing).toEqual(['Z']);
  });
});
