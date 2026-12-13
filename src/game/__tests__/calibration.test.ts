import { describe, expect, it } from 'vitest';
import frozenV1Reference from '../../../docs/calibrage/corpus-v1-d6.json';
import frozenReference from '../../../docs/calibrage/corpus-v2-d100.json';
import { computeBalanceHash } from '../sim/aggregate';
import {
  CALIBRATION_CORPUS_V1_VERSION,
  CALIBRATION_CORPUS_VERSION,
  CALIBRATION_POLICY_ID,
  CALIBRATION_SEEDS,
  compareCalibrationReports,
  formatCalibrationMarkdown,
  formatComparisonMarkdown,
  getCalibrationCorpus,
  normalizeDefeatReason,
  runCalibrationBenchmark,
  stripCalibrationTiming,
  type CalibrationReport,
} from '../sim/calibration';

describe('banc de calibrage d100 et référence figée', () => {
  it('expose un corpus fixe de 8 contrats incluant proc-1..6 et au moins une carte fixe', () => {
    const corpus = getCalibrationCorpus();
    expect(corpus.length).toBe(8);
    expect(corpus.slice(0, 6).map((c) => c.id)).toEqual([
      'proc-1',
      'proc-2',
      'proc-3',
      'proc-4',
      'proc-5',
      'proc-6',
    ]);
    expect(corpus.some((c) => c.source === 'reference')).toBe(true);
    expect(CALIBRATION_CORPUS_VERSION).toBe('corpus-v2');
    expect(CALIBRATION_CORPUS_V1_VERSION).toBe('corpus-v1');
    expect(CALIBRATION_SEEDS).toHaveLength(40);
  });

  it('est strictement déterministe en d100 sur un échantillon de graines', () => {
    const corpus = getCalibrationCorpus().slice(0, 2);
    let clock = 0;
    const fakeNow = () => {
      clock += 10;
      return clock;
    };
    const a = runCalibrationBenchmark({
      contracts: corpus,
      seeds: [1, 2],
      now: fakeNow,
    });
    clock = 0;
    const b = runCalibrationBenchmark({
      contracts: corpus,
      seeds: [1, 2],
      now: fakeNow,
    });
    expect(a).toEqual(b);
    expect(a.model).toBe('d100');
    expect(a.global.games).toBe(4);
    expect(a.diagnostics.refusals).toBe(0);
    expect(formatCalibrationMarkdown(a)).toContain('Global');
  }, 30000);

  it('évalue correctement les critères d’équivalence contre la référence figée corpus-v2', () => {
    const ref = frozenReference as unknown as CalibrationReport;
    expect(ref.corpusVersion).toBe('corpus-v2');
    expect(ref.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // corpus-v2 est l'archive figée à 5 Ferrailleurs ; le passage à 3 Ferrailleurs modifie balanceHash.
    expect(ref.balanceHash).toMatch(/^[0-9a-f]{16}$/);
    expect(ref.balanceHash).not.toBe(computeBalanceHash());
    expect(ref.policyId).toBe(CALIBRATION_POLICY_ID);
    expect(ref.global.games).toBe(320);
    expect(ref.byContract).toHaveLength(8);
    expect(ref.global.win.rate).toBeGreaterThan(0.85);

    const cmpSelf = compareCalibrationReports(ref, { ...structuredClone(ref), model: 'd100' });
    expect(cmpSelf.criteria.allPassed).toBe(true);
    expect(cmpSelf.globalDeltaPts).toBe(0);
    expect(formatComparisonMarkdown(cmpSelf)).toContain('ÉQUIVALENCE DÉMONTRÉE');
  });

  it('conserve corpus-v1 lisible et comparable comme archive historique', () => {
    const v1 = frozenV1Reference as unknown as CalibrationReport;
    const v2 = frozenReference as unknown as CalibrationReport;
    expect(v1.corpusVersion).toBe('corpus-v1');
    expect(v1.model).toBe('d6');
    expect(v1.policyId).toBe('prudent');
    expect(v1.global.games).toBe(320);
    expect(v1.byContract).toHaveLength(8);
    expect(v1.byContract.map((c) => c.key)).toEqual(v2.byContract.map((c) => c.key));

    const cmpV1VsV2 = compareCalibrationReports(v1, v2);
    expect(cmpV1VsV2.corpusVersion).toBe('corpus-v1');
    expect(cmpV1VsV2.byContract).toHaveLength(8);
    expect(cmpV1VsV2.globalDeltaPts).toBeGreaterThan(20);
    expect(formatComparisonMarkdown(cmpV1VsV2)).toContain('NON ATTEINT');
  });

  it('normalise les causes de défaite', () => {
    expect(normalizeDefeatReason("Toute l'escouade a été décimée.")).toBe('Escouade décimée');
    expect(normalizeDefeatReason('Zora (Chalumeau) est tombée.')).toBe(
      'Opérateur thermique neutralisé',
    );
    expect(normalizeDefeatReason('La limite de tours est dépassée.')).toBe(
      'Limite de tours atteinte',
    );
    expect(
      normalizeDefeatReason(
        "Contrat échoué (objectif impossible) — Lask a rejoint la zone d'extraction (4 survivants).",
      ),
    ).toBe('Extraction de secours (échec)');
    expect(normalizeDefeatReason('Repli effectué', 'FAILED_EXTRACTED')).toBe(
      'Extraction de secours (échec)',
    );
  });

  it('stripCalibrationTiming produit un JSON identique indépendamment des temps machine', () => {
    const corpus = getCalibrationCorpus().slice(0, 1);
    let tickA = 0;
    const a = runCalibrationBenchmark({
      contracts: corpus,
      seeds: [1],
      now: () => (tickA += 12),
    });
    let tickB = 0;
    const b = runCalibrationBenchmark({
      contracts: corpus,
      seeds: [1],
      now: () => (tickB += 999),
    });
    expect(a.global.timing!.avgMsPerMatch).not.toBe(b.global.timing!.avgMsPerMatch);

    const strippedA = stripCalibrationTiming(a);
    const strippedB = stripCalibrationTiming(b);
    expect(strippedA.global.timing).toBeUndefined();
    expect(JSON.stringify(strippedA)).toBe(JSON.stringify(strippedB));

    const cmpNoTiming = compareCalibrationReports(strippedA, { ...strippedB, model: 'd100' });
    expect(cmpNoTiming.timeRatio).toBeNull();
    expect(cmpNoTiming.criteria.allPassed).toBe(true);
    expect(formatComparisonMarkdown(cmpNoTiming)).toContain('NON MESURÉ');
  }, 30000);
});
