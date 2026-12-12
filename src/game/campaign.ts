/**
 * Courbe de difficulté réglable et génération déterministe de la séquence de campagne
 * depuis `seed_catalog.json`.
 *
 * Module pur sans accès DOM, stockage ni `Math.random` : déterministe pour un
 * catalogue, une configuration et une position donnés.
 *
 * Ordre de priorité lors de la sélection d'une carte à l'index `i` :
 * 1. **Unicité de seed** : ne jamais répéter une seed déjà utilisée tant qu'il reste
 *    des seeds disponibles dans la plage de paliers autorisée (`<= targetTier`).
 * 2. **Variété de type** : éviter deux contrats consécutifs du même `missionType`
 *    (et limiter les séries au plus à `maxTypeRun`). En cas de pénurie de types
 *    dans un palier, relâcher la variété plutôt que de répéter une seed.
 * 3. **Palier exact** : viser `targetTier` (borné à 5) ; si le palier visé n'a aucune
 *    entrée disponible, redescendre au palier le plus haut effectivement peuplé.
 *
 * Si tous les paliers `<= targetTier` existant dans le catalogue sont épuisés (par ex.
 * au-delà de 2 015 cartes ou sur un petit catalogue), la séquence recycle les entrées
 * de cette plage de paliers sans casser la courbe ni jamais renvoyer de liste vide.
 */
import { ALL_PROCEDURAL_WIN_TYPES, type ProceduralWinType } from './generator/naming';
import { mixSeed } from './rng';
import {
  countEntriesByMissionType,
  countEntriesByTier,
  validateSeedCatalog,
  type CatalogValidationResult,
  type DifficultyTier,
  type SeedCatalog,
  type SeedCatalogEntry,
} from './seedCatalog';

export const DEFAULT_CAMPAIGN_LENGTH = 200;
export const DEFAULT_MAX_TYPE_RUN = 2;

export interface CampaignCurveConfig {
  /** Nombre de cartes avant que le palier de base augmente de 1 (défaut : 40). */
  tierStepMaps: number;
  /** Fréquence des pics mineurs en nombre de cartes, 0 = désactivé (défaut : 10). */
  spikeEveryMaps: number;
  /** Écart de palier ajouté lors d'un pic mineur (défaut : 1). */
  spikeTierDelta: number;
  /** Fréquence des pics majeurs en nombre de cartes, 0 = désactivé (défaut : 20). */
  bigSpikeEveryMaps: number;
  /** Écart de palier ajouté lors d'un pic majeur (défaut : 2). */
  bigSpikeTierDelta: number;
  /** Si true, pics mineur et majeur simultanés additionnent leurs écarts ; sinon on garde le plus fort (défaut : true). */
  spikeCumulative: boolean;
}

export const DEFAULT_CAMPAIGN_CURVE_CONFIG: Readonly<CampaignCurveConfig> = {
  tierStepMaps: 40,
  spikeEveryMaps: 10,
  spikeTierDelta: 1,
  bigSpikeEveryMaps: 20,
  bigSpikeTierDelta: 2,
  spikeCumulative: true,
};

export const CAMPAIGN_CURVE_BOUNDS = {
  tierStepMaps: { min: 1, max: 200 },
  spikeEveryMaps: { min: 0, max: 100 },
  spikeTierDelta: { min: 0, max: 4 },
  bigSpikeEveryMaps: { min: 0, max: 200 },
  bigSpikeTierDelta: { min: 0, max: 4 },
} as const;

export type CampaignSpikeKind = 'none' | 'minor' | 'major' | 'combined';

export interface CampaignCurvePoint {
  /** Index 0-based dans la campagne (`0, 1, 2, ...`). */
  index: number;
  /** Numéro de carte 1-based pour l'affichage (`index + 1`). */
  cardNumber: number;
  /** Palier de base issu de `tierStepMaps` (`1..5`). */
  baseTier: DifficultyTier;
  /** Indique si la règle de pic mineur s'applique à cette position. */
  minorSpike: boolean;
  /** Indique si la règle de pic majeur s'applique à cette position. */
  majorSpike: boolean;
  /** Nature du pic à cette position. */
  spikeKind: CampaignSpikeKind;
  /** Écart de palier appliqué par les pics avant écrêtage à 5. */
  spikeDelta: number;
  /** Palier visé par la courbe après bornage à `[1, 5]`. */
  targetTier: DifficultyTier;
  /** Palier effectivement retenu après repli sur les paliers peuplés du catalogue. */
  resolvedTier: DifficultyTier;
  /** Vrai si `baseTier + spikeDelta > 5` a été borné à 5. */
  wasClamped: boolean;
  /** Vrai si `resolvedTier !== targetTier` (repli vers un palier disponible). */
  usedTierFallback: boolean;
  /** Première carte (1-based) du palier de base courant. */
  blockStartCard: number;
  /** Dernière carte (1-based) du palier de base courant (`null` si déjà au palier 5). */
  blockEndCard: number | null;
  /** Nombre de cartes restantes avant la prochaine hausse du palier de base (`null` au palier 5). */
  nextRiseInMaps: number | null;
}

export interface CampaignCard {
  index: number;
  cardNumber: number;
  seed: number;
  entry: SeedCatalogEntry;
  curve: CampaignCurvePoint;
  tier: DifficultyTier;
  dangerScore: number;
  missionType: ProceduralWinType;
  spikeKind: CampaignSpikeKind;
  recycled: boolean;
  relaxedVariety: boolean;
}

export interface CampaignSequenceStats {
  total: number;
  uniqueSeeds: number;
  recycledCount: number;
  tierFallbackCount: number;
  relaxedVarietyCount: number;
  consecutiveTypeRepeats: number;
  byTier: Record<DifficultyTier, number>;
  byType: Record<ProceduralWinType, number>;
}

export interface CampaignSequenceOptions {
  curve?: Partial<CampaignCurveConfig> | null;
  maxTypeRun?: number;
  expectedBalanceHash?: string;
  expectedGeneratorVersion?: string;
}

export interface CampaignSequenceResult {
  source: 'catalog' | 'fallback';
  validation: CatalogValidationResult;
  curveConfig: CampaignCurveConfig;
  cards: CampaignCard[];
  stats: CampaignSequenceStats;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Normalise et borne une configuration partielle de courbe de difficulté. */
export function sanitizeCampaignCurveConfig(
  raw?: Partial<CampaignCurveConfig> | null,
): CampaignCurveConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CAMPAIGN_CURVE_CONFIG };
  }
  return {
    tierStepMaps: clampInt(
      raw.tierStepMaps,
      CAMPAIGN_CURVE_BOUNDS.tierStepMaps.min,
      CAMPAIGN_CURVE_BOUNDS.tierStepMaps.max,
      DEFAULT_CAMPAIGN_CURVE_CONFIG.tierStepMaps,
    ),
    spikeEveryMaps: clampInt(
      raw.spikeEveryMaps,
      CAMPAIGN_CURVE_BOUNDS.spikeEveryMaps.min,
      CAMPAIGN_CURVE_BOUNDS.spikeEveryMaps.max,
      DEFAULT_CAMPAIGN_CURVE_CONFIG.spikeEveryMaps,
    ),
    spikeTierDelta: clampInt(
      raw.spikeTierDelta,
      CAMPAIGN_CURVE_BOUNDS.spikeTierDelta.min,
      CAMPAIGN_CURVE_BOUNDS.spikeTierDelta.max,
      DEFAULT_CAMPAIGN_CURVE_CONFIG.spikeTierDelta,
    ),
    bigSpikeEveryMaps: clampInt(
      raw.bigSpikeEveryMaps,
      CAMPAIGN_CURVE_BOUNDS.bigSpikeEveryMaps.min,
      CAMPAIGN_CURVE_BOUNDS.bigSpikeEveryMaps.max,
      DEFAULT_CAMPAIGN_CURVE_CONFIG.bigSpikeEveryMaps,
    ),
    bigSpikeTierDelta: clampInt(
      raw.bigSpikeTierDelta,
      CAMPAIGN_CURVE_BOUNDS.bigSpikeTierDelta.min,
      CAMPAIGN_CURVE_BOUNDS.bigSpikeTierDelta.max,
      DEFAULT_CAMPAIGN_CURVE_CONFIG.bigSpikeTierDelta,
    ),
    spikeCumulative:
      typeof raw.spikeCumulative === 'boolean'
        ? raw.spikeCumulative
        : DEFAULT_CAMPAIGN_CURVE_CONFIG.spikeCumulative,
  };
}

function toTierSet(
  availableTiers?: ReadonlySet<DifficultyTier> | readonly DifficultyTier[],
): ReadonlySet<DifficultyTier> | null {
  if (!availableTiers) return null;
  if (availableTiers instanceof Set) return availableTiers;
  return new Set(availableTiers);
}

/**
 * Si `targetTier` n'a aucune entrée disponible dans `availableTiers`, redescend au palier
 * inférieur le plus haut peuplé (ou, à défaut, au plus bas palier supérieur peuplé).
 */
export function resolveAvailableTier(
  targetTier: DifficultyTier,
  availableTiers?: ReadonlySet<DifficultyTier> | readonly DifficultyTier[],
): DifficultyTier {
  const tierSet = toTierSet(availableTiers);
  if (!tierSet || tierSet.size === 0 || tierSet.has(targetTier)) {
    return targetTier;
  }
  for (let t = targetTier - 1; t >= 1; t -= 1) {
    if (tierSet.has(t as DifficultyTier)) {
      return t as DifficultyTier;
    }
  }
  for (let t = targetTier + 1; t <= 5; t += 1) {
    if (tierSet.has(t as DifficultyTier)) {
      return t as DifficultyTier;
    }
  }
  return targetTier;
}

/**
 * Fonction pure et déterministe qui calcule le palier visé et les métadonnées de courbe
 * pour une position `index` (0-based) dans la campagne.
 */
export function computeCampaignCurvePoint(
  index: number,
  config?: Partial<CampaignCurveConfig> | null,
  availableTiers?: ReadonlySet<DifficultyTier> | readonly DifficultyTier[],
): CampaignCurvePoint {
  const pos = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  const cfg = sanitizeCampaignCurveConfig(config);

  const blockIndex = Math.floor(pos / cfg.tierStepMaps);
  const baseTier = Math.min(5, 1 + blockIndex) as DifficultyTier;

  const minorSpike =
    cfg.spikeEveryMaps > 0 && cfg.spikeTierDelta > 0 && pos > 0 && pos % cfg.spikeEveryMaps === 0;
  const majorSpike =
    cfg.bigSpikeEveryMaps > 0 &&
    cfg.bigSpikeTierDelta > 0 &&
    pos > 0 &&
    pos % cfg.bigSpikeEveryMaps === 0;

  let spikeDelta = 0;
  let spikeKind: CampaignSpikeKind = 'none';
  if (minorSpike && majorSpike) {
    spikeKind = 'combined';
    spikeDelta = cfg.spikeCumulative
      ? cfg.spikeTierDelta + cfg.bigSpikeTierDelta
      : Math.max(cfg.spikeTierDelta, cfg.bigSpikeTierDelta);
  } else if (majorSpike) {
    spikeKind = 'major';
    spikeDelta = cfg.bigSpikeTierDelta;
  } else if (minorSpike) {
    spikeKind = 'minor';
    spikeDelta = cfg.spikeTierDelta;
  }

  const unclamped = baseTier + spikeDelta;
  const targetTier = Math.max(1, Math.min(5, unclamped)) as DifficultyTier;
  const resolvedTier = resolveAvailableTier(targetTier, availableTiers);

  const blockStartIndex = baseTier < 5 ? blockIndex * cfg.tierStepMaps : 4 * cfg.tierStepMaps;
  const blockStartCard = blockStartIndex + 1;
  const blockEndCard = baseTier < 5 ? blockStartIndex + cfg.tierStepMaps : null;
  const nextRiseInMaps = baseTier < 5 ? cfg.tierStepMaps - (pos % cfg.tierStepMaps) : null;

  return {
    index: pos,
    cardNumber: pos + 1,
    baseTier,
    minorSpike,
    majorSpike,
    spikeKind,
    spikeDelta,
    targetTier,
    resolvedTier,
    wasClamped: unclamped > 5,
    usedTierFallback: resolvedTier !== targetTier,
    blockStartCard,
    blockEndCard,
    nextRiseInMaps,
  };
}

/** Raccourci pur retournant directement le palier résolu pour la position `index`. */
export function getCampaignTargetTier(
  index: number,
  config?: Partial<CampaignCurveConfig> | null,
  availableTiers?: ReadonlySet<DifficultyTier> | readonly DifficultyTier[],
): DifficultyTier {
  return computeCampaignCurvePoint(index, config, availableTiers).resolvedTier;
}

function makeEmptyStats(): CampaignSequenceStats {
  return {
    total: 0,
    uniqueSeeds: 0,
    recycledCount: 0,
    tierFallbackCount: 0,
    relaxedVarietyCount: 0,
    consecutiveTypeRepeats: 0,
    byTier: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    byType: Object.fromEntries(ALL_PROCEDURAL_WIN_TYPES.map((t) => [t, 0])) as Record<
      ProceduralWinType,
      number
    >,
  };
}

function getTierFallbackOrder(targetTier: DifficultyTier): DifficultyTier[] {
  const order: DifficultyTier[] = [];
  for (let t = targetTier; t >= 1; t -= 1) {
    order.push(t as DifficultyTier);
  }
  for (let t = targetTier + 1; t <= 5; t += 1) {
    order.push(t as DifficultyTier);
  }
  return order;
}

function findMajorityType(entries: readonly SeedCatalogEntry[]): ProceduralWinType | null {
  if (entries.length === 0) return null;
  const counts = new Map<ProceduralWinType, number>();
  for (const e of entries) {
    counts.set(e.missionType, (counts.get(e.missionType) ?? 0) + 1);
  }
  let bestType: ProceduralWinType | null = null;
  let bestCount = 0;
  for (const [type, count] of counts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      bestType = type;
    }
  }
  return bestType && bestCount > entries.length / 2 ? bestType : null;
}

function pickEntryDeterministically(
  index: number,
  tierPool: readonly SeedCatalogEntry[],
  prevType: ProceduralWinType | null,
  prevType2: ProceduralWinType | null,
): { entry: SeedCatalogEntry; relaxedVariety: boolean } {
  const diffPrev =
    prevType !== null ? tierPool.filter((e) => e.missionType !== prevType) : tierPool;
  const relaxedVariety = prevType !== null && diffPrev.length === 0;
  let pool = diffPrev.length > 0 ? diffPrev : tierPool;

  // Si un type représente > 50 % du palier (ex. ASSASSINATION au palier 1),
  // le privilégier dès que `prevType !== majorityType` évite d'épuiser les types rares trop tôt.
  const majorityType = findMajorityType(tierPool);
  if (majorityType && majorityType !== prevType) {
    const majorityPool = pool.filter((e) => e.missionType === majorityType);
    if (majorityPool.length > 0) {
      pool = majorityPool;
    }
  } else if (prevType2 !== null) {
    const diffPrev2 = pool.filter((e) => e.missionType !== prevType2);
    if (diffPrev2.length > 0) {
      pool = diffPrev2;
    }
  }

  const distinctTypes = Array.from(new Set(pool.map((e) => e.missionType))).sort();
  const typeIdx = mixSeed(index + 1, 0x9e3779b9) % distinctTypes.length;
  const chosenType = distinctTypes[typeIdx];
  const typeEntries = pool.filter((e) => e.missionType === chosenType);
  const entryIdx = mixSeed(index + 1, 0x7f4a7c15) % typeEntries.length;
  return {
    entry: typeEntries[entryIdx],
    relaxedVariety,
  };
}

/**
 * Génère de façon déterministe une séquence de `length` cartes de campagne depuis `catalog`.
 *
 * - Si le catalogue est absent, invalide ou périmé (`balanceHash` / `generatorVersion` différent),
 *   renvoie `source: 'fallback'` sans lever d'exception afin que l'UI bascule sur le mode standard.
 * - Garantit l'ordre de priorité : unicité de seed > variété de type > palier exact.
 */
export function generateCampaignSequence(
  catalog: SeedCatalog | unknown | null,
  length: number = DEFAULT_CAMPAIGN_LENGTH,
  options: CampaignSequenceOptions = {},
): CampaignSequenceResult {
  const curveConfig = sanitizeCampaignCurveConfig(options.curve);
  const count = Math.max(0, Math.floor(Number.isFinite(length) ? length : DEFAULT_CAMPAIGN_LENGTH));
  const maxTypeRun = clampInt(options.maxTypeRun, 1, 10, DEFAULT_MAX_TYPE_RUN);
  const validation = validateSeedCatalog(catalog, {
    expectedBalanceHash: options.expectedBalanceHash,
    expectedGeneratorVersion: options.expectedGeneratorVersion,
  });

  if (!validation.valid) {
    return {
      source: 'fallback',
      validation,
      curveConfig,
      cards: [],
      stats: makeEmptyStats(),
    };
  }

  const typedCatalog = catalog as SeedCatalog;
  if (typedCatalog.entries.length === 0) {
    return {
      source: 'fallback',
      validation: {
        valid: false,
        stale: false,
        reason: 'MISSING',
        message: 'Le catalogue ne contient aucune entrée.',
      },
      curveConfig,
      cards: [],
      stats: makeEmptyStats(),
    };
  }

  const byTier = new Map<DifficultyTier, SeedCatalogEntry[]>([
    [1, []],
    [2, []],
    [3, []],
    [4, []],
    [5, []],
  ]);
  for (const entry of typedCatalog.entries) {
    byTier.get(entry.difficultyTier)?.push(entry);
  }
  const populatedTiers = new Set<DifficultyTier>();
  for (const [tier, list] of byTier.entries()) {
    if (list.length > 0) populatedTiers.add(tier);
  }

  const usedSeeds = new Set<number>();
  const cards: CampaignCard[] = [];
  let prevType: ProceduralWinType | null = null;
  let prevType2: ProceduralWinType | null = null;
  let currentTypeRun = 0;
  let prevSeed: number | null = null;
  let recycledCount = 0;
  let tierFallbackCount = 0;
  let relaxedVarietyCount = 0;
  let consecutiveTypeRepeats = 0;

  for (let i = 0; i < count; i += 1) {
    const baseCurve = computeCampaignCurvePoint(i, curveConfig, populatedTiers);
    const tierOrder = getTierFallbackOrder(baseCurve.targetTier);
    const lowerOrEqualTiers = tierOrder.filter((t) => t <= baseCurve.targetTier);
    const hasCatalogEntriesAtOrBelow = lowerOrEqualTiers.some(
      (t) => (byTier.get(t)?.length ?? 0) > 0,
    );
    const allowedTiersForStep = hasCatalogEntriesAtOrBelow
      ? lowerOrEqualTiers
      : tierOrder;

    const findCandidates = (
      tier: DifficultyTier,
      respectUsed: boolean,
    ): SeedCatalogEntry[] => {
      const entries = byTier.get(tier) ?? [];
      if (!respectUsed) {
        if (entries.length > 1 && prevSeed !== null) {
          return entries.filter((e) => e.seed !== prevSeed);
        }
        return entries;
      }
      return entries.filter((e) => !usedSeeds.has(e.seed));
    };

    let chosenTier: DifficultyTier | null = null;
    let tierPool: SeedCatalogEntry[] = [];
    let recycled = false;

    // 1. Chercher un palier dans `allowedTiersForStep` possédant encore des seeds inutilisées.
    // Si la série du même type atteint déjà `maxTypeRun`, préférer d'abord un palier contenant un autre type.
    if (prevType !== null && currentTypeRun >= maxTypeRun) {
      for (const tier of allowedTiersForStep) {
        const unused = findCandidates(tier, true);
        if (unused.some((e) => e.missionType !== prevType)) {
          chosenTier = tier;
          tierPool = unused;
          break;
        }
      }
    }

    if (chosenTier === null) {
      for (const tier of allowedTiersForStep) {
        const unused = findCandidates(tier, true);
        if (unused.length > 0) {
          chosenTier = tier;
          tierPool = unused;
          break;
        }
      }
    }

    // 2. Si tous les paliers éligibles sont épuisés, recycler les seeds de cette plage sans casser la courbe.
    if (chosenTier === null) {
      recycled = true;
      for (const tier of allowedTiersForStep) {
        const entries = byTier.get(tier) ?? [];
        for (const e of entries) {
          usedSeeds.delete(e.seed);
        }
      }
      for (const tier of allowedTiersForStep) {
        const candidates = findCandidates(tier, false);
        if (candidates.length > 0) {
          chosenTier = tier;
          tierPool = candidates;
          break;
        }
      }
    }

    // Garantie défensive (impossible si le catalogue a >= 1 entrée).
    const finalPool = tierPool.length > 0 ? tierPool : typedCatalog.entries;

    const picked = pickEntryDeterministically(i, finalPool, prevType, prevType2);
    const chosenEntry = picked.entry;

    const resolvedCurve: CampaignCurvePoint = {
      ...baseCurve,
      resolvedTier: chosenEntry.difficultyTier,
      usedTierFallback: chosenEntry.difficultyTier !== baseCurve.targetTier,
    };

    if (prevType !== null && chosenEntry.missionType === prevType) {
      currentTypeRun += 1;
      consecutiveTypeRepeats += 1;
    } else {
      currentTypeRun = 1;
    }
    if (recycled) recycledCount += 1;
    if (resolvedCurve.usedTierFallback) tierFallbackCount += 1;
    if (picked.relaxedVariety) relaxedVarietyCount += 1;

    usedSeeds.add(chosenEntry.seed);
    prevType2 = prevType;
    prevType = chosenEntry.missionType;
    prevSeed = chosenEntry.seed;

    cards.push({
      index: i,
      cardNumber: i + 1,
      seed: chosenEntry.seed,
      entry: chosenEntry,
      curve: resolvedCurve,
      tier: chosenEntry.difficultyTier,
      dangerScore: chosenEntry.dangerScore,
      missionType: chosenEntry.missionType,
      spikeKind: resolvedCurve.spikeKind,
      recycled,
      relaxedVariety: picked.relaxedVariety,
    });
  }

  const chosenEntries = cards.map((c) => c.entry);
  const uniqueSeeds = new Set(cards.map((c) => c.seed)).size;
  const stats: CampaignSequenceStats = {
    total: cards.length,
    uniqueSeeds,
    recycledCount,
    tierFallbackCount,
    relaxedVarietyCount,
    consecutiveTypeRepeats,
    byTier: countEntriesByTier(chosenEntries),
    byType: countEntriesByMissionType(chosenEntries),
  };

  return {
    source: 'catalog',
    validation,
    curveConfig,
    cards,
    stats,
  };
}
