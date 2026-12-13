import { describe, expect, it, vi } from 'vitest';
import { computeBalanceHash } from '../balanceHash';
import {
  DEFAULT_CAMPAIGN_CURVE_CONFIG,
  computeCampaignCurvePoint,
  generateCampaignSequence,
  getCampaignNominalLength,
  getCampaignTargetTier,
  resolveAvailableTier,
} from '../campaign';
import {
  DEFAULT_DIFFICULTY_LADDER,
  MAX_DIFFICULTY_LADDER_LENGTH,
  MIN_DIFFICULTY_LADDER_LENGTH,
  assertValidDifficultyLadder,
  classifyDangerScoreWithLadder,
  cloneDefaultDifficultyLadder,
  countEntriesByLadder,
  resolveEntryTier,
  sanitizeDifficultyLadder,
  validateDifficultyLadder,
  type DifficultyLadder,
} from '../difficultyLadder';
import { GENERATOR_VERSION, type ProceduralWinType } from '../generator';
import { MissionSelector } from '../missionSelector';
import { sortSeedCatalogEntries, type SeedCatalog, type SeedCatalogEntry } from '../seedCatalog';
import {
  CAMPAIGN_CURVE_CONFIG_KEY,
  DIFFICULTY_LADDER_KEY,
  loadDifficultyLadder,
  migrateDifficultyLadderPreference,
  saveDifficultyLadder,
} from '../../utils/preferences';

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

function loadRealCatalog(): SeedCatalog {
  const raw = fs.readFileSync(path.join(nodeProcess.cwd(), 'public', 'seed_catalog.json'), 'utf8');
  const parsed = JSON.parse(raw) as SeedCatalog;
  return {
    ...parsed,
    generatorVersion: GENERATOR_VERSION,
    balanceHash: computeBalanceHash(),
  };
}

function makeCatalog(entries: SeedCatalogEntry[]): SeedCatalog {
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
  };
}

function makeEntry(
  seed: number,
  dangerScore: number,
  difficultyTier: number,
  missionType: ProceduralWinType = 'PURGE_ROOM',
): SeedCatalogEntry {
  return {
    seed,
    missionType,
    isExtractionAtEntry: seed % 2 === 0,
    dangerScore,
    difficultyTier,
    estimatedTurns: 9,
    winRate: 0.7,
    rewardCount: 2,
    parActionPoints: 40,
  };
}

const LADDER_7_POPULATED: DifficultyLadder = [
  { key: 'novice', label: 'Novice', minDanger: 15 },
  { key: 'recrue', label: 'Recrue', minDanger: 25 },
  { key: 'standard', label: 'Standard', minDanger: 35 },
  { key: 'veteran', label: 'Vétéran', minDanger: 45 },
  { key: 'critique', label: 'Critique', minDanger: 55 },
  { key: 'suicidaire', label: 'Suicidaire', minDanger: 65 },
  { key: 'abysse', label: 'Abysse', minDanger: 75 },
];

const LADDER_7_EMPTY_TOP: DifficultyLadder = [
  { key: 't1', label: 'Palier 1', minDanger: 15 },
  { key: 't2', label: 'Palier 2', minDanger: 25 },
  { key: 't3', label: 'Palier 3', minDanger: 35 },
  { key: 't4', label: 'Palier 4', minDanger: 45 },
  { key: 't5', label: 'Palier 5', minDanger: 58 },
  { key: 't6', label: 'Palier 6', minDanger: 70 },
  { key: 't7', label: 'Vide absolu', minDanger: 82 },
];

describe('Échelle de difficulté dynamique (DifficultyLadder)', () => {
  it('1. Défaut : classe les dangerScore de référence et tout le catalogue exactement comme l’échelle historique', () => {
    expect(DEFAULT_DIFFICULTY_LADDER).toHaveLength(5);
    expect(classifyDangerScoreWithLadder(14.99)).toBeNull();
    expect(classifyDangerScoreWithLadder(15)).toBe(1);
    expect(classifyDangerScoreWithLadder(29.99)).toBe(1);
    expect(classifyDangerScoreWithLadder(30)).toBe(2);
    expect(classifyDangerScoreWithLadder(44.99)).toBe(2);
    expect(classifyDangerScoreWithLadder(45)).toBe(3);
    expect(classifyDangerScoreWithLadder(61.99)).toBe(3);
    expect(classifyDangerScoreWithLadder(62)).toBe(4);
    expect(classifyDangerScoreWithLadder(77.99)).toBe(4);
    expect(classifyDangerScoreWithLadder(78)).toBe(5);
    expect(classifyDangerScoreWithLadder(90)).toBe(5);
    // Le dernier palier est désormais ouvert vers le haut
    expect(classifyDangerScoreWithLadder(95)).toBe(5);

    const realCatalog = loadRealCatalog();
    for (const entry of realCatalog.entries) {
      const resolved = resolveEntryTier(entry, DEFAULT_DIFFICULTY_LADDER);
      expect(resolved).not.toBeNull();
      expect(resolved?.usedBakingFallback).toBe(false);
      expect(resolved?.tier).toBe(entry.difficultyTier);
    }
  });

  it('2. Recalcul à l’exécution : une carte dangerScore = 80 change de palier selon la borne, difficultyTier ne sert que de repli sans score', () => {
    const entry = makeEntry(777, 80, 5);

    // Échelle par défaut -> palier 5 (Suicidaire >= 78)
    expect(resolveEntryTier(entry, DEFAULT_DIFFICULTY_LADDER)).toEqual({
      tier: 5,
      index: 4,
      usedBakingFallback: false,
    });

    // Déplacer la borne du dernier palier au-dessus de 80 -> la carte redescend au palier 4
    const raisedLadder: DifficultyLadder = [
      { key: 'recrue', label: 'Recrue', minDanger: 15 },
      { key: 'standard', label: 'Standard', minDanger: 30 },
      { key: 'veteran', label: 'Vétéran', minDanger: 45 },
      { key: 'critique', label: 'Critique', minDanger: 62 },
      { key: 'suicidaire', label: 'Suicidaire', minDanger: 85 },
    ];
    expect(resolveEntryTier(entry, raisedLadder)).toEqual({
      tier: 4,
      index: 3,
      usedBakingFallback: false,
    });

    // Même avec un difficultyTier de baking obsolète (= 1), dangerScore = 80 reste souverain
    const staleTagEntry = makeEntry(778, 80, 1);
    expect(resolveEntryTier(staleTagEntry, LADDER_7_POPULATED)?.tier).toBe(7);

    // Vérification dans generateCampaignSequence & MissionSelector : la carte est classée selon dangerScore
    const cat = makeCatalog([makeEntry(501, 80, 1, 'ASSASSINATION')]);
    const seq = generateCampaignSequence(cat, 1, {
      ladder: raisedLadder,
      curve: { tierStepMaps: 1, spikeEveryMaps: 0, bigSpikeEveryMaps: 0 },
    });
    expect(seq.cards[0].tier).toBe(4);
    expect(seq.cards[0].tierLabel).toBe('Critique');

    const selector = new MissionSelector({ catalog: cat, ladder: raisedLadder });
    const picked = selector.selectMission({ targetTier: 4, allowAdjacentTier: false });
    expect(picked.source).toBe('catalog');
    expect(picked.resolvedTier).toBe(4);

    // Repli sur difficultyTier uniquement lorsque dangerScore est absent/invalide
    const noScoreEntry = {
      ...makeEntry(779, 80, 3),
      dangerScore: undefined as unknown as number,
    };
    expect(resolveEntryTier(noScoreEntry, DEFAULT_DIFFICULTY_LADDER)).toEqual({
      tier: 3,
      index: 2,
      usedBakingFallback: true,
    });
  });

  it('3. Validation stricte : bornes non croissantes, doublons de clés, libellé vide et longueur hors bornes sont refusés explicitement', () => {
    // Bornes non croissantes (égales et décroissantes)
    const equalBounds = validateDifficultyLadder([
      { key: 'a', label: 'A', minDanger: 15 },
      { key: 'b', label: 'B', minDanger: 30 },
      { key: 'c', label: 'C', minDanger: 30 },
    ]);
    expect(equalBounds.valid).toBe(false);
    expect(equalBounds.codes).toContain('NON_INCREASING_BOUNDS');
    expect(equalBounds.message).toMatch(/Palier 3/i);

    const decreasingBounds = validateDifficultyLadder([
      { key: 'a', label: 'A', minDanger: 20 },
      { key: 'b', label: 'B', minDanger: 45 },
      { key: 'c', label: 'C', minDanger: 40 },
    ]);
    expect(decreasingBounds.valid).toBe(false);
    expect(decreasingBounds.codes).toContain('NON_INCREASING_BOUNDS');

    // Doublons de clés
    const duplicateKeys = validateDifficultyLadder([
      { key: 'same', label: 'Un', minDanger: 15 },
      { key: 'same', label: 'Deux', minDanger: 30 },
      { key: 'three', label: 'Trois', minDanger: 45 },
    ]);
    expect(duplicateKeys.valid).toBe(false);
    expect(duplicateKeys.codes).toContain('DUPLICATE_KEY');

    // Libellé vide ou espaces uniquement
    const emptyLabel = validateDifficultyLadder([
      { key: 'a', label: '   ', minDanger: 15 },
      { key: 'b', label: 'B', minDanger: 30 },
      { key: 'c', label: 'C', minDanger: 45 },
    ]);
    expect(emptyLabel.valid).toBe(false);
    expect(emptyLabel.codes).toContain('EMPTY_LABEL');
    expect(emptyLabel.message).toMatch(/libellé/i);

    // Longueur hors bornes (< 3 et > 9)
    const tooShort = validateDifficultyLadder([
      { key: 'a', label: 'A', minDanger: 15 },
      { key: 'b', label: 'B', minDanger: 30 },
    ]);
    expect(tooShort.valid).toBe(false);
    expect(tooShort.codes).toContain('INVALID_LENGTH');
    expect(tooShort.message).toContain(
      `${MIN_DIFFICULTY_LADDER_LENGTH} et ${MAX_DIFFICULTY_LADDER_LENGTH}`,
    );

    const tooLong = validateDifficultyLadder(
      Array.from({ length: 10 }, (_, idx) => ({
        key: `k-${idx}`,
        label: `Palier ${idx + 1}`,
        minDanger: 10 + idx * 5,
      })),
    );
    expect(tooLong.valid).toBe(false);
    expect(tooLong.codes).toContain('INVALID_LENGTH');

    // assertValidDifficultyLadder lève une erreur explicite
    expect(() =>
      assertValidDifficultyLadder([
        { key: 'a', label: 'A', minDanger: 30 },
        { key: 'b', label: 'B', minDanger: 20 },
        { key: 'c', label: 'C', minDanger: 40 },
      ]),
    ).toThrow(/strictement supérieure/);
    expect(() => assertValidDifficultyLadder([{ key: 'a', label: 'A', minDanger: 10 }])).toThrow(
      /3 et 9/,
    );
  });

  it('4. Évolutivité : une échelle à 7 paliers allonge mécaniquement la campagne à 7 × tierStepMaps cartes avant saturation', () => {
    const step = 30;
    const curve = { ...DEFAULT_CAMPAIGN_CURVE_CONFIG, tierStepMaps: step, spikeEveryMaps: 0, bigSpikeEveryMaps: 0 };

    expect(getCampaignNominalLength(curve, DEFAULT_DIFFICULTY_LADDER)).toBe(5 * step);
    expect(getCampaignNominalLength(curve, LADDER_7_POPULATED)).toBe(7 * step);

    // À l'index 5 * step (= 150), l'échelle à 5 paliers est déjà saturée (palier 5, nextRiseInMaps = null),
    // alors que l'échelle à 7 paliers est encore au palier 6 et continue de monter !
    const pt5 = computeCampaignCurvePoint(5 * step, curve, undefined, DEFAULT_DIFFICULTY_LADDER);
    const pt7At5 = computeCampaignCurvePoint(5 * step, curve, undefined, LADDER_7_POPULATED);
    expect(pt5.baseTier).toBe(5);
    expect(pt5.nextRiseInMaps).toBeNull();
    expect(pt7At5.baseTier).toBe(6);
    expect(pt7At5.nextRiseInMaps).toBe(step);

    // La saturation de l'échelle à 7 paliers n'arrive qu'au bloc 7 (index 6 * step = 180 -> 7e palier, bloc complet à 7 * step = 210)
    const pt7BeforeLast = computeCampaignCurvePoint(6 * step - 1, curve, undefined, LADDER_7_POPULATED);
    const pt7LastStart = computeCampaignCurvePoint(6 * step, curve, undefined, LADDER_7_POPULATED);
    expect(pt7BeforeLast.baseTier).toBe(6);
    expect(pt7BeforeLast.nextRiseInMaps).toBe(1);
    expect(pt7LastStart.baseTier).toBe(7);
    expect(pt7LastStart.nextRiseInMaps).toBeNull();

    // Les pics décalent l'indice de palier et bornent à longueur - 1 (palier 7)
    const spikeCurve = { tierStepMaps: step, spikeEveryMaps: 10, spikeTierDelta: 1, bigSpikeEveryMaps: 20, bigSpikeTierDelta: 2, spikeCumulative: true };
    const spikeAt20 = computeCampaignCurvePoint(20, spikeCurve, undefined, LADDER_7_POPULATED);
    expect(spikeAt20.baseTier).toBe(1);
    expect(spikeAt20.targetTier).toBe(4);
    const spikeAt160 = computeCampaignCurvePoint(160, spikeCurve, undefined, LADDER_7_POPULATED);
    expect(spikeAt160.baseTier).toBe(6);
    expect(spikeAt160.targetTier).toBe(7);
    expect(spikeAt160.wasClamped).toBe(true);

    // Génération réelle sur 7 * step = 210 cartes avec le catalogue réel
    const realCatalog = loadRealCatalog();
    const seq7 = generateCampaignSequence(realCatalog, 7 * step, {
      curve,
      ladder: LADDER_7_POPULATED,
    });
    expect(seq7.source).toBe('catalog');
    expect(seq7.cards).toHaveLength(7 * step);
    expect(seq7.cards[5 * step].curve.baseTier).toBe(6);
    expect(seq7.cards[6 * step].curve.baseTier).toBe(7);
    expect(seq7.stats.byTier[6]).toBeGreaterThan(0);
    expect(seq7.stats.byTier[7]).toBeGreaterThan(0);
    expect(seq7.cards.some((c) => c.tier === 7 && c.tierLabel === 'Abysse')).toBe(true);
  });

  it('5. Repli : palier cible vide (y compris dernier palier vide) -> palier peuplé le plus proche, séquence toujours non vide', () => {
    // Repli pur de courbe
    expect(resolveAvailableTier(7, [1, 2, 3, 4, 5, 6], 7)).toBe(6);
    expect(resolveAvailableTier(3, [1, 4], 5)).toBe(4);
    expect(getCampaignTargetTier(250, DEFAULT_CAMPAIGN_CURVE_CONFIG, [1, 2, 3, 4, 5, 6], LADDER_7_EMPTY_TOP)).toBe(6);

    // Sur le catalogue réel (max dangerScore = 79.03), le palier 7 (>= 82) est totalement vide
    const realCatalog = loadRealCatalog();
    const dist = countEntriesByLadder(realCatalog.entries, LADDER_7_EMPTY_TOP);
    expect(dist.byTier[7]).toBe(0);

    const seq = generateCampaignSequence(realCatalog, 7 * 40, {
      curve: DEFAULT_CAMPAIGN_CURVE_CONFIG,
      ladder: LADDER_7_EMPTY_TOP,
    });
    expect(seq.source).toBe('catalog');
    expect(seq.cards).toHaveLength(280);
    expect(seq.stats.byTier[7]).toBe(0);
    expect(seq.stats.tierFallbackCount).toBeGreaterThan(0);
    // Les cartes qui visaient le palier 7 (vide) se sont repliées sur le palier 6
    const cardsTargeting7 = seq.cards.filter((c) => c.curve.targetTier === 7);
    expect(cardsTargeting7.length).toBeGreaterThan(0);
    expect(cardsTargeting7.every((c) => c.tier === 6 && c.curve.usedTierFallback)).toBe(true);

    // Cas extrême : toutes les entrées du catalogue sont sous ladder[0].minDanger -> séquence toujours non vide
    const highFloorLadder: DifficultyLadder = [
      { key: 'h1', label: 'H1', minDanger: 85 },
      { key: 'h2', label: 'H2', minDanger: 90 },
      { key: 'h3', label: 'H3', minDanger: 95 },
    ];
    const smallCat = makeCatalog([makeEntry(10, 22, 1), makeEntry(11, 40, 2)]);
    const extremeSeq = generateCampaignSequence(smallCat, 5, { ladder: highFloorLadder });
    expect(extremeSeq.cards).toHaveLength(5);
  });

  it('6. Migration : préférences sans échelle ou avec échelle corrompue donnent l’échelle par défaut, sans propagation', () => {
    const store: Record<string, string> = {};
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => (k in store ? store[k] : null),
        setItem: (k: string, v: string) => {
          store[k] = v;
        },
        removeItem: (k: string) => {
          delete store[k];
        },
      },
    });

    try {
      // Préférence vide / ancienne sans échelle -> défaut
      expect(migrateDifficultyLadderPreference(null)).toEqual(cloneDefaultDifficultyLadder());
      expect(migrateDifficultyLadderPreference({ tierStepMaps: 40, spikeEveryMaps: 10 })).toEqual(
        cloneDefaultDifficultyLadder(),
      );

      store[CAMPAIGN_CURVE_CONFIG_KEY] = JSON.stringify({
        tierStepMaps: 40,
        spikeEveryMaps: 10,
        spikeTierDelta: 1,
        bigSpikeEveryMaps: 20,
        bigSpikeTierDelta: 2,
        spikeCumulative: true,
      });
      expect(loadDifficultyLadder()).toEqual(cloneDefaultDifficultyLadder());

      // Échelle corrompue stockée (JSON cassé, bornes décroissantes, longueur 2, libellé vide) -> corrigée au chargement
      store[DIFFICULTY_LADDER_KEY] = '{not-json';
      expect(loadDifficultyLadder()).toEqual(cloneDefaultDifficultyLadder());

      store[DIFFICULTY_LADDER_KEY] = JSON.stringify([
        { key: 'a', label: 'A', minDanger: 40 },
        { key: 'b', label: 'B', minDanger: 30 },
        { key: 'c', label: 'C', minDanger: 50 },
      ]);
      expect(loadDifficultyLadder()).toEqual(cloneDefaultDifficultyLadder());

      store[DIFFICULTY_LADDER_KEY] = JSON.stringify([
        { key: 'a', label: 'A', minDanger: 15 },
        { key: 'b', label: 'B', minDanger: 30 },
      ]);
      expect(loadDifficultyLadder()).toEqual(cloneDefaultDifficultyLadder());

      expect(
        sanitizeDifficultyLadder([
          { key: 'a', label: '', minDanger: 15 },
          { key: 'b', label: 'B', minDanger: 30 },
          { key: 'c', label: 'C', minDanger: 45 },
        ]),
      ).toEqual(cloneDefaultDifficultyLadder());

      // saveDifficultyLadder refuse d'écrire une échelle invalide et conserve la précédente valide
      const validSave = saveDifficultyLadder(LADDER_7_POPULATED);
      expect(validSave.valid).toBe(true);
      expect(loadDifficultyLadder()).toHaveLength(7);

      const blockedSave = saveDifficultyLadder([
        { key: 'a', label: 'A', minDanger: 50 },
        { key: 'b', label: 'B', minDanger: 30 },
        { key: 'c', label: 'C', minDanger: 60 },
      ]);
      expect(blockedSave.valid).toBe(false);
      expect(loadDifficultyLadder()).toHaveLength(7);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('7. Distribution des types (Bonus) : sur 200 cartes, aucun type > 25 % et >= 5 types distincts dans les 20 premières cartes', () => {
    const realCatalog = loadRealCatalog();
    const seq = generateCampaignSequence(realCatalog, 200, {
      curve: DEFAULT_CAMPAIGN_CURVE_CONFIG,
      ladder: DEFAULT_DIFFICULTY_LADDER,
    });

    expect(seq.cards).toHaveLength(200);
    for (const [type, count] of Object.entries(seq.stats.byType)) {
      const share = count / 200;
      expect(share, `${type} dépasse 25 % (${count}/200)`).toBeLessThanOrEqual(0.25);
    }

    const distinctFirst20 = new Set(seq.cards.slice(0, 20).map((c) => c.missionType));
    expect(distinctFirst20.size).toBeGreaterThanOrEqual(5);

    // Même sans pics, on garde >= 5 types distincts sur les 20 premières cartes et <= 25 % sur 200 cartes
    const noSpikeSeq = generateCampaignSequence(realCatalog, 200, {
      curve: { ...DEFAULT_CAMPAIGN_CURVE_CONFIG, spikeEveryMaps: 0, bigSpikeEveryMaps: 0 },
      ladder: DEFAULT_DIFFICULTY_LADDER,
    });
    for (const [type, count] of Object.entries(noSpikeSeq.stats.byType)) {
      expect(count / 200, `${type} (sans pics) dépasse 25 %`).toBeLessThanOrEqual(0.25);
    }
    const distinctFirst20NoSpike = new Set(noSpikeSeq.cards.slice(0, 20).map((c) => c.missionType));
    expect(distinctFirst20NoSpike.size).toBeGreaterThanOrEqual(5);
  });
});
