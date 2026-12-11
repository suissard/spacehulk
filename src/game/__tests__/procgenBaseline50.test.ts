import { describe, expect, it } from 'vitest';
import {
  ALL_PROCEDURAL_WIN_TYPES,
  buildProceduralMission,
  generateSegmentMap,
  hashBlueprint,
  proceduralWinType,
} from '../generator';
import { getProceduralMission } from '../missions';
import { hashMission } from '../rng';
import { PROCGEN_BASELINE_50, hashFullMission } from '../__fixtures__/procgenBaseline50';

describe('Protection anti-régression des contrats procéduraux 1..50 (post-rééquilibrage)', () => {
  it('couvre exactement les graines 1..50 et expose les 6 types de contrat dans la référence', () => {
    expect(PROCGEN_BASELINE_50).toHaveLength(50);
    expect(PROCGEN_BASELINE_50.map((r) => r.seed)).toEqual(
      Array.from({ length: 50 }, (_, i) => i + 1),
    );
    const baselineTypes = new Set(PROCGEN_BASELINE_50.map((r) => r.winType));
    for (const wt of ALL_PROCEDURAL_WIN_TYPES) {
      expect(baselineTypes.has(wt), `type ${wt} manquant dans la fixture 1..50`).toBe(true);
    }
  });

  it('chaque graine 1..50 produit exactement la même MissionDef et le même LevelBlueprint que la référence figée', () => {
    let atEntryCount = 0;
    let distantCount = 0;
    for (const ref of PROCGEN_BASELINE_50) {
      const built = buildProceduralMission(ref.seed);
      const cached = getProceduralMission(ref.seed);
      const segA = generateSegmentMap({
        seed: ref.seed,
        level: ref.seed,
        winType: proceduralWinType(ref.seed),
      });
      expect(built.winType, `seed ${ref.seed} winType`).toBe(ref.winType);
      expect(built.map[0]?.length, `seed ${ref.seed} cols`).toBe(ref.cols);
      expect(built.map.length, `seed ${ref.seed} rows`).toBe(ref.rows);
      expect(hashMission(built), `seed ${ref.seed} hashMission`).toBe(ref.hashMission);
      expect(hashFullMission(built), `seed ${ref.seed} hashFull`).toBe(ref.hashFull);
      expect(hashFullMission(cached), `seed ${ref.seed} getProceduralMission`).toBe(ref.hashFull);
      expect(hashBlueprint(segA.blueprint), `seed ${ref.seed} hashBlueprint`).toBe(
        ref.hashBlueprint,
      );
      expect(typeof segA.blueprint.extraction.isExtractionAtEntry).toBe('boolean');
      if (segA.blueprint.extraction.isExtractionAtEntry) atEntryCount++;
      else distantCount++;
    }
    expect(atEntryCount).toBeGreaterThan(0);
    expect(distantCount).toBeGreaterThan(0);
  }, 60_000);

  it('détecte immédiatement toute altération accidentelle du générateur ou du blueprint sur une graine 1..50', () => {
    const sample = PROCGEN_BASELINE_50[4]; // graine 5 (ASSASSINATION)
    const built = buildProceduralMission(sample.seed);
    const seg = generateSegmentMap({
      seed: sample.seed,
      level: sample.seed,
      winType: proceduralWinType(sample.seed),
    });

    const mutatedMission = { ...built, winTarget: built.winTarget + 1 };
    expect(hashFullMission(mutatedMission)).not.toBe(sample.hashFull);

    const mutatedMap = built.map.map((row) => [...row]);
    mutatedMap[0][0] = mutatedMap[0][0] === 0 ? 1 : 0;
    expect(hashMission({ ...built, map: mutatedMap })).not.toBe(sample.hashMission);
    expect(hashFullMission({ ...built, map: mutatedMap })).not.toBe(sample.hashFull);

    const mutatedBlueprint = {
      ...seg.blueprint,
      rewards: seg.blueprint.rewards.map((r, idx) =>
        idx === 0 ? { ...r, x: r.x + 1 } : r,
      ),
    };
    expect(hashBlueprint(mutatedBlueprint)).not.toBe(sample.hashBlueprint);
  });
});
