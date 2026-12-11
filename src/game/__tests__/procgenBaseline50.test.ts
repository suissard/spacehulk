import { describe, expect, it } from 'vitest';
import {
  buildProceduralMission,
  generateSegmentMap,
  hashBlueprint,
  proceduralWinType,
} from '../generator';
import { getProceduralMission } from '../missions';
import { hashMission } from '../rng';
import { PROCGEN_BASELINE_50, hashFullMission } from '../__fixtures__/procgenBaseline50';

describe('Non-régression stricte des contrats procéduraux 1..50', () => {
  it('chaque graine 1..50 produit exactement la même MissionDef que la référence pré-refonte et un hashBlueprint stable', () => {
    expect(PROCGEN_BASELINE_50).toHaveLength(50);
    for (const ref of PROCGEN_BASELINE_50) {
      const built = buildProceduralMission(ref.seed);
      const cached = getProceduralMission(ref.seed);
      const segA = generateSegmentMap({
        seed: ref.seed,
        level: ref.seed,
        winType: proceduralWinType(ref.seed),
      });
      const segB = generateSegmentMap({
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
        hashBlueprint(segB.blueprint),
      );
      expect(segA.blueprint.extraction.isExtractionAtEntry).toBe(true);
    }
  });
});
