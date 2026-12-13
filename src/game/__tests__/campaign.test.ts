import { describe, expect, it } from 'vitest';
import { computeBalanceHash } from '../balanceHash';
import {
  CAMPAIGN_CURVE_BOUNDS,
  DEFAULT_CAMPAIGN_CURVE_CONFIG,
  computeCampaignCurvePoint,
  generateCampaignSequence,
  getCampaignTargetTier,
  sanitizeCampaignCurveConfig,
} from '../campaign';
import { GENERATOR_VERSION, type ProceduralWinType } from '../generator';
import { getProceduralMission } from '../missions';
import {
  classifyDifficultyTier,
  sortSeedCatalogEntries,
  type DifficultyTier,
  type SeedCatalog,
  type SeedCatalogEntry,
} from '../seedCatalog';

interface NodeProcessLike {
  cwd(): string;
  getBuiltinModule(name: string): unknown;
}
interface NodeFs {
  readFileSync(path: string, encoding: string): string;
}
interface NodePath {
  join(...paths: string[]): string;
}

const nodeProcess = (globalThis as unknown as { process: NodeProcessLike }).process;
const fs = nodeProcess.getBuiltinModule('node:fs') as NodeFs;
const path = nodeProcess.getBuiltinModule('node:path') as NodePath;

function loadRawDiskCatalog(): SeedCatalog {
  const raw = fs.readFileSync(path.join(nodeProcess.cwd(), 'public', 'seed_catalog.json'), 'utf8');
  return JSON.parse(raw) as SeedCatalog;
}

function loadRealCatalog(): SeedCatalog {
  return {
    ...loadRawDiskCatalog(),
    generatorVersion: GENERATOR_VERSION,
    balanceHash: computeBalanceHash(),
  };
}

function makeEntry(
  seed: number,
  tier: DifficultyTier,
  missionType: ProceduralWinType,
  dangerOffset = 0,
): SeedCatalogEntry {
  const baseDanger: Record<DifficultyTier, number> = {
    1: 20,
    2: 35,
    3: 50,
    4: 68,
    5: 80,
  };
  const dangerScore = Number((baseDanger[tier] + dangerOffset).toFixed(2));
  return {
    seed,
    missionType,
    isExtractionAtEntry: seed % 2 === 0,
    dangerScore,
    difficultyTier: classifyDifficultyTier(dangerScore) ?? tier,
    estimatedTurns: 8,
    winRate: 0.7,
    rewardCount: 2,
    parActionPoints: 40,
  };
}

function makeCatalog(entries: SeedCatalogEntry[], overrides: Partial<SeedCatalog> = {}): SeedCatalog {
  return {
    generatorVersion: GENERATOR_VERSION,
    balanceHash: computeBalanceHash(),
    generatedAt: '2026-12-12T00:00:00.000Z',
    params: {
      sims: 20,
      policy: 'prudent',
      lootAttemptRatio: 0.5,
      weights: { defeat: 0.45, losses: 0.3, turnRatio: 0.15, combatIntensity: 0.1 },
    },
    entries: sortSeedCatalogEntries(entries),
    ...overrides,
  };
}

describe('Campagne dynamique — courbe de difficulté et séquence de seeds', () => {
  it('1. Périodicité : avec les défauts (40/10/20), les positions 0..200 donnent les paliers de base et les pics attendus', () => {
    for (let i = 0; i <= 200; i += 1) {
      const point = computeCampaignCurvePoint(i, DEFAULT_CAMPAIGN_CURVE_CONFIG);
      const expectedBase = Math.min(5, 1 + Math.floor(i / 40)) as DifficultyTier;
      expect(point.baseTier).toBe(expectedBase);

      if (i === 0) {
        expect(point.spikeKind).toBe('none');
        expect(point.targetTier).toBe(1);
      } else if (i % 20 === 0) {
        expect(point.minorSpike).toBe(true);
        expect(point.majorSpike).toBe(true);
        expect(point.spikeKind).toBe('combined');
        expect(point.targetTier).toBe(Math.min(5, expectedBase + 3));
      } else if (i % 10 === 0) {
        expect(point.minorSpike).toBe(true);
        expect(point.majorSpike).toBe(false);
        expect(point.spikeKind).toBe('minor');
        expect(point.targetTier).toBe(Math.min(5, expectedBase + 1));
      } else {
        expect(point.spikeKind).toBe('none');
        expect(point.targetTier).toBe(expectedBase);
      }
    }

    // Vérifications ponctuelles clés
    expect(computeCampaignCurvePoint(0)).toMatchObject({
      baseTier: 1,
      targetTier: 1,
      blockStartCard: 1,
      blockEndCard: 40,
      nextRiseInMaps: 40,
    });
    expect(computeCampaignCurvePoint(39)).toMatchObject({
      baseTier: 1,
      targetTier: 1,
      nextRiseInMaps: 1,
    });
    expect(computeCampaignCurvePoint(40)).toMatchObject({
      baseTier: 2,
      targetTier: 5,
      blockStartCard: 41,
      blockEndCard: 80,
      nextRiseInMaps: 40,
    });
    expect(computeCampaignCurvePoint(160)).toMatchObject({
      baseTier: 5,
      targetTier: 5,
      nextRiseInMaps: null,
    });
  });

  it('2. Cumul : position 20 avec cumul -> +3 ; sans cumul -> +2', () => {
    const withCumul = computeCampaignCurvePoint(20, {
      ...DEFAULT_CAMPAIGN_CURVE_CONFIG,
      spikeCumulative: true,
    });
    expect(withCumul.baseTier).toBe(1);
    expect(withCumul.spikeDelta).toBe(3);
    expect(withCumul.targetTier).toBe(4);
    expect(withCumul.spikeKind).toBe('combined');

    const withoutCumul = computeCampaignCurvePoint(20, {
      ...DEFAULT_CAMPAIGN_CURVE_CONFIG,
      spikeCumulative: false,
    });
    expect(withoutCumul.baseTier).toBe(1);
    expect(withoutCumul.spikeDelta).toBe(2);
    expect(withoutCumul.targetTier).toBe(3);
    expect(withoutCumul.spikeKind).toBe('combined');
  });

  it('3. Bornage : jamais de palier > 5 ; repli correct quand T5 ne contient que 6 entrées', () => {
    // Bornage à 5 même avec cumul élevé
    const extreme = computeCampaignCurvePoint(180, {
      tierStepMaps: 20,
      spikeEveryMaps: 5,
      spikeTierDelta: 3,
      bigSpikeEveryMaps: 10,
      bigSpikeTierDelta: 4,
      spikeCumulative: true,
    });
    expect(extreme.targetTier).toBe(5);
    expect(extreme.wasClamped).toBe(true);

    // Repli de palier pur lorsque T5 est absent des paliers peuplés
    expect(getCampaignTargetTier(170, DEFAULT_CAMPAIGN_CURVE_CONFIG, [1, 2, 3, 4])).toBe(4);
    expect(getCampaignTargetTier(170, DEFAULT_CAMPAIGN_CURVE_CONFIG, [1, 2])).toBe(2);

    // Sur le catalogue réel (T5 = 6 entrées), 200 cartes ne plantent jamais, ne dépassent jamais T5,
    // consomment les 6 entrées T5 puis se replient proprement sur T4.
    const realCatalog = loadRealCatalog();
    const seq = generateCampaignSequence(realCatalog, 200);
    expect(seq.source).toBe('catalog');
    expect(seq.cards).toHaveLength(200);
    expect(seq.cards.every((c) => c.tier >= 1 && c.tier <= 5)).toBe(true);
    expect(seq.stats.byTier[5]).toBe(6);
    expect(seq.stats.tierFallbackCount).toBeGreaterThan(0);
    expect(seq.stats.uniqueSeeds).toBe(200);
    expect(seq.stats.recycledCount).toBe(0);
  });

  it('4. Variété : sur 60 cartes, aucune répétition consécutive de type ni seed répétée, et relâchement propre en cas de pénurie', () => {
    const realCatalog = loadRealCatalog();
    const seq60 = generateCampaignSequence(realCatalog, 60);
    expect(seq60.source).toBe('catalog');
    expect(seq60.cards).toHaveLength(60);
    expect(seq60.stats.uniqueSeeds).toBe(60);
    expect(seq60.stats.consecutiveTypeRepeats).toBe(0);

    for (let i = 1; i < seq60.cards.length; i += 1) {
      expect(seq60.cards[i].missionType).not.toBe(seq60.cards[i - 1].missionType);
    }

    // Même sur 200 cartes du catalogue réel, aucune seed répétée et aucune répétition consécutive de type
    const seq200 = generateCampaignSequence(realCatalog, 200);
    expect(seq200.stats.uniqueSeeds).toBe(200);
    expect(seq200.stats.consecutiveTypeRepeats).toBe(0);

    // Pénurie de types dans un palier (que des ASSASSINATION au palier 1) :
    // relâche la contrainte de variété plutôt que de répéter une seed.
    const singleTypeCatalog = makeCatalog([
      makeEntry(101, 1, 'ASSASSINATION', 0.1),
      makeEntry(102, 1, 'ASSASSINATION', 0.2),
      makeEntry(103, 1, 'ASSASSINATION', 0.3),
      makeEntry(104, 1, 'ASSASSINATION', 0.4),
      makeEntry(105, 1, 'ASSASSINATION', 0.5),
      makeEntry(201, 2, 'KILL_COUNT', 0.1),
    ]);
    const shortageSeq = generateCampaignSequence(singleTypeCatalog, 5, {
      curve: { tierStepMaps: 40, spikeEveryMaps: 0, bigSpikeEveryMaps: 0 },
    });
    expect(shortageSeq.cards).toHaveLength(5);
    expect(shortageSeq.stats.uniqueSeeds).toBe(5);
    expect(shortageSeq.stats.relaxedVarietyCount).toBeGreaterThan(0);

    // Recyclage propre lorsque le catalogue entier d'un palier est plus court que la séquence demandée
    const recycledSeq = generateCampaignSequence(singleTypeCatalog, 12, {
      curve: { tierStepMaps: 40, spikeEveryMaps: 0, bigSpikeEveryMaps: 0 },
    });
    expect(recycledSeq.cards).toHaveLength(12);
    expect(recycledSeq.stats.recycledCount).toBeGreaterThan(0);
    expect(recycledSeq.cards.every((c) => c.tier === 1)).toBe(true);
  });

  it('5. Déterminisme : deux appels avec les mêmes entrées produisent exactement la même séquence', () => {
    const realCatalog = loadRealCatalog();
    const runA = generateCampaignSequence(realCatalog, 200, {
      curve: DEFAULT_CAMPAIGN_CURVE_CONFIG,
    });
    const runB = generateCampaignSequence(realCatalog, 200, {
      curve: DEFAULT_CAMPAIGN_CURVE_CONFIG,
    });
    expect(runB).toEqual(runA);

    // Chaque carte reconstruite via getProceduralMission(seed) reste valide et déterministe
    const sample = runA.cards[0];
    expect(getProceduralMission(sample.seed).seed).toBe(sample.seed);
  });

  it('6. Paramètres : changer tierStepMaps à 10 décale visiblement la courbe (et sanitization bornée)', () => {
    const realCatalog = loadRealCatalog();
    const slowCurve = generateCampaignSequence(realCatalog, 60, {
      curve: { ...DEFAULT_CAMPAIGN_CURVE_CONFIG, tierStepMaps: 40 },
    });
    const fastCurve = generateCampaignSequence(realCatalog, 60, {
      curve: { ...DEFAULT_CAMPAIGN_CURVE_CONFIG, tierStepMaps: 10 },
    });

    // À la position 15 : config défaut = baseTier 1, tierStepMaps=10 = baseTier 2
    expect(slowCurve.cards[15].curve.baseTier).toBe(1);
    expect(fastCurve.cards[15].curve.baseTier).toBe(2);
    expect(slowCurve.cards[35].curve.baseTier).toBe(1);
    expect(fastCurve.cards[35].curve.baseTier).toBe(4);
    expect(fastCurve.cards.map((c) => c.seed)).not.toEqual(slowCurve.cards.map((c) => c.seed));

    // Vérifie le bornage des paramètres invalides
    expect(
      sanitizeCampaignCurveConfig({
        tierStepMaps: -5,
        spikeEveryMaps: 999,
        spikeTierDelta: 99,
        bigSpikeEveryMaps: Number.NaN,
        bigSpikeTierDelta: -1,
      }),
    ).toEqual({
      tierStepMaps: CAMPAIGN_CURVE_BOUNDS.tierStepMaps.min,
      spikeEveryMaps: CAMPAIGN_CURVE_BOUNDS.spikeEveryMaps.max,
      spikeTierDelta: CAMPAIGN_CURVE_BOUNDS.spikeTierDelta.max,
      bigSpikeEveryMaps: DEFAULT_CAMPAIGN_CURVE_CONFIG.bigSpikeEveryMaps,
      bigSpikeTierDelta: CAMPAIGN_CURVE_BOUNDS.bigSpikeTierDelta.min,
      spikeCumulative: DEFAULT_CAMPAIGN_CURVE_CONFIG.spikeCumulative,
    });
  });

  it('7. Repli : catalogue absent, vide ou balanceHash périmé bascule proprement en fallback', () => {
    const missing = generateCampaignSequence(null, 200);
    expect(missing.source).toBe('fallback');
    expect(missing.validation.reason).toBe('MISSING');
    expect(missing.cards).toEqual([]);

    const realCatalog = loadRealCatalog();
    const stale = generateCampaignSequence(
      { ...realCatalog, balanceHash: '0000000000000000' },
      200,
    );
    expect(stale.source).toBe('fallback');
    expect(stale.validation.stale).toBe(true);
    expect(stale.validation.reason).toBe('STALE_BALANCE_HASH');
    expect(stale.cards).toEqual([]);

    // Le catalogue historique 5 Ferrailleurs (v1.0.0) est détecté comme périmé après passage à 3 Ferrailleurs.
    const legacyDisk = generateCampaignSequence(loadRawDiskCatalog(), 200);
    expect(legacyDisk.source).toBe('fallback');
    expect(legacyDisk.validation.stale).toBe(true);

    const empty = generateCampaignSequence(makeCatalog([]), 200);
    expect(empty.source).toBe('fallback');
    expect(empty.cards).toEqual([]);
  });
});
