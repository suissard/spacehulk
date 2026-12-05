import { describe, expect, it } from 'vitest';
import {
  CALIBRATION_CORPUS_VERSION,
  CALIBRATION_SEEDS,
  compareCalibrationReports,
  formatCalibrationMarkdown,
  formatComparisonMarkdown,
  getCalibrationCorpus,
  normalizeDefeatReason,
  runCalibrationBenchmark,
} from '../sim/calibration';

describe('banc de calibrage D6 / d100', () => {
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
    expect(CALIBRATION_CORPUS_VERSION).toBe('corpus-v1');
    expect(CALIBRATION_SEEDS).toHaveLength(40);
  });

  it('est strictement déterministe en D6 sur un échantillon de graines', () => {
    const corpus = getCalibrationCorpus().slice(0, 2);
    let clock = 0;
    const fakeNow = () => {
      clock += 10;
      return clock;
    };
    const a = runCalibrationBenchmark({
      model: 'd6',
      contracts: corpus,
      seeds: [1, 2],
      now: fakeNow,
    });
    clock = 0;
    const b = runCalibrationBenchmark({
      model: 'd6',
      contracts: corpus,
      seeds: [1, 2],
      now: fakeNow,
    });
    expect(a).toEqual(b);
    expect(a.global.games).toBe(4);
    expect(a.diagnostics.refusals).toBe(0);
    expect(formatCalibrationMarkdown(a)).toContain('Global');
  }, 30000);

  it('évalue correctement les 3 critères d’équivalence et le chevauchement Wilson', () => {
    const corpus = getCalibrationCorpus().slice(0, 2);
    const ref = runCalibrationBenchmark({
      model: 'd6',
      contracts: corpus,
      seeds: [1, 2],
      now: (() => {
        let t = 0;
        return () => (t += 100);
      })(),
    });
    const clone = structuredClone(ref);
    const cmp = compareCalibrationReports(ref, { ...clone, model: 'd100' });
    expect(cmp.criteria.allPassed).toBe(true);
    expect(cmp.globalDeltaPts).toBe(0);
    expect(cmp.timeRatio).toBe(1);
    expect(formatComparisonMarkdown(cmp)).toContain('ÉQUIVALENCE DÉMONTRÉE');
  }, 30000);

  it('normalise les causes de défaite', () => {
    expect(normalizeDefeatReason("Toute l'escouade a été décimée.")).toBe('Escouade décimée');
    expect(normalizeDefeatReason('Zora (Chalumeau) est tombée.')).toBe(
      'Opérateur thermique neutralisé',
    );
    expect(normalizeDefeatReason('La limite de tours est dépassée.')).toBe(
      'Limite de tours atteinte',
    );
  });
});
