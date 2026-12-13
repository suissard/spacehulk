/**
 * Courbe de difficulté réglable et génération déterministe de la séquence de campagne
 * depuis `seed_catalog.json`, indexée sur une échelle dynamique (`DifficultyLadder`).
 *
 * Module pur sans accès DOM, stockage ni `Math.random` : déterministe pour un
 * catalogue, une échelle, une configuration et une position donnés.
 *
 * Ordre de priorité lors de la sélection d'une carte à l'index `i` :
 * 1. **Unicité de seed** : ne jamais répéter une seed déjà utilisée tant qu'il reste
 *    des seeds disponibles dans la plage de paliers autorisée (`<= targetTier`).
 * 2. **Équilibre et variété de type** : choisir d'abord le `missionType` le moins
 *    représenté jusqu'ici dans la séquence (en évitant `prevType`), en cherchant au
 *    palier visé puis en tolérant le palier voisin (`-1`, ou `+1` si aucun palier
 *    `<= targetTier` n'est peuplé) avant de retomber sur le type suivant. En cas de
 *    pénurie de types, relâcher la variété plutôt que de répéter une seed.
 * 3. **Recalcul à l'exécution** : le palier de chaque entrée est recalculé à partir de
 *    `dangerScore` avec l'échelle courante (`difficultyTier` du catalogue ne servant que
 *    de repli si le score est absent). Si le palier visé est vide, repli vers le palier
 *    peuplé le plus proche.
 */
import { getProceduralProgressKey, type ProgressionData } from '../domain/progression';
import {
  DEFAULT_DIFFICULTY_LADDER,
  getDifficultyLadderLabel,
  resolveEntryTier,
  sanitizeDifficultyLadder,
  type DifficultyLadder,
  type DifficultyTierStep,
} from './difficultyLadder';
import { ALL_PROCEDURAL_WIN_TYPES, type ProceduralWinType } from './generator/naming';
import {
  formatCampaignCardLabel,
  formatSeedLabel,
  getProceduralMission,
} from './missions';
import { mixSeed } from './rng';
import type { MissionDef } from './types';
import {
  countEntriesByMissionType,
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
  /** Écart d'indice de palier ajouté lors d'un pic mineur (défaut : 1). */
  spikeTierDelta: number;
  /** Fréquence des pics majeurs en nombre de cartes, 0 = désactivé (défaut : 20). */
  bigSpikeEveryMaps: number;
  /** Écart d'indice de palier ajouté lors d'un pic majeur (défaut : 2). */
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
  /** Palier de base 1-based issu de `tierStepMaps` (`1..ladder.length`). */
  baseTier: DifficultyTier;
  /** Indique si la règle de pic mineur s'applique à cette position. */
  minorSpike: boolean;
  /** Indique si la règle de pic majeur s'applique à cette position. */
  majorSpike: boolean;
  /** Nature du pic à cette position. */
  spikeKind: CampaignSpikeKind;
  /** Écart d'indice de palier appliqué par les pics avant écrêtage à `ladder.length`. */
  spikeDelta: number;
  /** Palier visé 1-based par la courbe après bornage à `[1, ladder.length]`. */
  targetTier: DifficultyTier;
  /** Palier effectivement retenu après repli sur les paliers peuplés du catalogue. */
  resolvedTier: DifficultyTier;
  /** Vrai si `baseTier + spikeDelta > ladder.length` a été borné à `ladder.length`. */
  wasClamped: boolean;
  /** Vrai si `resolvedTier !== targetTier` (repli vers un palier disponible). */
  usedTierFallback: boolean;
  /** Première carte (1-based) du palier de base courant. */
  blockStartCard: number;
  /** Dernière carte (1-based) du palier de base courant (`null` si déjà au dernier palier). */
  blockEndCard: number | null;
  /** Nombre de cartes restantes avant la prochaine hausse du palier de base (`null` au dernier palier). */
  nextRiseInMaps: number | null;
}

export interface CampaignCard {
  index: number;
  cardNumber: number;
  /** Libellé canonique 1-based (`Carte 1`, `Carte 12`, …), indépendant de `seed`. */
  label: string;
  seed: number;
  entry: SeedCatalogEntry;
  curve: CampaignCurvePoint;
  tier: DifficultyTier;
  tierKey: string;
  tierLabel: string;
  dangerScore: number;
  missionType: ProceduralWinType;
  spikeKind: CampaignSpikeKind;
  recycled: boolean;
  relaxedVariety: boolean;
}

export { formatCampaignCardLabel, formatSeedLabel };

/** Construit la `MissionDef` d'une carte de campagne en préservant `Carte N` comme `code`. */
export function resolveCampaignCardMission(
  card: Pick<CampaignCard, 'cardNumber' | 'seed'>,
): MissionDef {
  return getProceduralMission(card.seed, { cardNumber: card.cardNumber });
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
  ladder?: DifficultyLadder | null;
  maxTypeRun?: number;
  expectedBalanceHash?: string;
  expectedGeneratorVersion?: string;
}

export interface CampaignSequenceResult {
  source: 'catalog' | 'fallback';
  validation: CatalogValidationResult;
  curveConfig: CampaignCurveConfig;
  ladder: DifficultyTierStep[];
  cards: CampaignCard[];
  stats: CampaignSequenceStats;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function resolveActiveLadder(ladder?: DifficultyLadder | null): DifficultyTierStep[] {
  return sanitizeDifficultyLadder(ladder ?? DEFAULT_DIFFICULTY_LADDER);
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

/**
 * Durée nominale d'une campagne avant saturation sur le dernier palier
 * (`ladder.length * tierStepMaps`).
 */
export function getCampaignNominalLength(
  config?: Partial<CampaignCurveConfig> | null,
  ladder?: DifficultyLadder | null,
): number {
  const cfg = sanitizeCampaignCurveConfig(config);
  const activeLadder = resolveActiveLadder(ladder);
  return activeLadder.length * cfg.tierStepMaps;
}

function toTierSet(
  availableTiers?: ReadonlySet<DifficultyTier> | readonly DifficultyTier[],
): ReadonlySet<DifficultyTier> | null {
  if (!availableTiers) return null;
  if (availableTiers instanceof Set) return availableTiers;
  return new Set(availableTiers);
}

/**
 * Si `targetTier` n'a aucune entrée disponible dans `availableTiers`, se replie vers le
 * palier peuplé le plus proche (en privilégiant le palier inférieur en cas d'égalité).
 */
export function resolveAvailableTier(
  targetTier: DifficultyTier,
  availableTiers?: ReadonlySet<DifficultyTier> | readonly DifficultyTier[],
  maxTier: number = DEFAULT_DIFFICULTY_LADDER.length,
): DifficultyTier {
  const tierSet = toTierSet(availableTiers);
  if (!tierSet || tierSet.size === 0 || tierSet.has(targetTier)) {
    return targetTier;
  }
  const ceiling = Math.max(maxTier, targetTier, ...tierSet);
  let bestTier: DifficultyTier | null = null;
  let bestDist = Infinity;
  for (let t = 1; t <= ceiling; t += 1) {
    if (!tierSet.has(t)) continue;
    const dist = Math.abs(t - targetTier);
    if (dist < bestDist || (dist === bestDist && bestTier !== null && t < bestTier)) {
      bestDist = dist;
      bestTier = t;
    }
  }
  return bestTier ?? targetTier;
}

/**
 * Fonction pure et déterministe qui calcule le palier visé (d'indice en indice dans
 * l'échelle courante) et les métadonnées de courbe pour une position `index` (0-based).
 */
export function computeCampaignCurvePoint(
  index: number,
  config?: Partial<CampaignCurveConfig> | null,
  availableTiers?: ReadonlySet<DifficultyTier> | readonly DifficultyTier[],
  ladder?: DifficultyLadder | null,
): CampaignCurvePoint {
  const pos = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  const cfg = sanitizeCampaignCurveConfig(config);
  const activeLadder = resolveActiveLadder(ladder);
  const maxTier = activeLadder.length;
  const maxIndex = maxTier - 1;

  const blockIndex = Math.floor(pos / cfg.tierStepMaps);
  const baseIndex = Math.min(maxIndex, blockIndex);
  const baseTier = baseIndex + 1;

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

  const unclampedIndex = baseIndex + spikeDelta;
  const targetIndex = Math.max(0, Math.min(maxIndex, unclampedIndex));
  const targetTier = targetIndex + 1;
  const resolvedTier = resolveAvailableTier(targetTier, availableTiers, maxTier);

  const blockStartIndex =
    baseIndex < maxIndex ? blockIndex * cfg.tierStepMaps : maxIndex * cfg.tierStepMaps;
  const blockStartCard = blockStartIndex + 1;
  const blockEndCard = baseIndex < maxIndex ? blockStartIndex + cfg.tierStepMaps : null;
  const nextRiseInMaps = baseIndex < maxIndex ? cfg.tierStepMaps - (pos % cfg.tierStepMaps) : null;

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
    wasClamped: unclampedIndex > maxIndex,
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
  ladder?: DifficultyLadder | null,
): DifficultyTier {
  return computeCampaignCurvePoint(index, config, availableTiers, ladder).resolvedTier;
}

function makeEmptyStats(ladderLength = DEFAULT_DIFFICULTY_LADDER.length): CampaignSequenceStats {
  const byTier: Record<number, number> = {};
  for (let t = 1; t <= ladderLength; t += 1) {
    byTier[t] = 0;
  }
  return {
    total: 0,
    uniqueSeeds: 0,
    recycledCount: 0,
    tierFallbackCount: 0,
    relaxedVarietyCount: 0,
    consecutiveTypeRepeats: 0,
    byTier,
    byType: Object.fromEntries(ALL_PROCEDURAL_WIN_TYPES.map((t) => [t, 0])) as Record<
      ProceduralWinType,
      number
    >,
  };
}

/** Ordre de repli des paliers trié par proximité croissante à `targetTier` (inférieur prioritaire). */
function getTierFallbackOrder(targetTier: DifficultyTier, maxTier: number): DifficultyTier[] {
  const tiers = Array.from({ length: maxTier }, (_, idx) => idx + 1);
  return tiers.sort((a, b) => Math.abs(a - targetTier) - Math.abs(b - targetTier) || a - b);
}

function typeHash(type: ProceduralWinType): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < type.length; i += 1) {
    hash ^= type.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function orderTypesByLeastRepresented(
  index: number,
  typeCounts: Readonly<Record<ProceduralWinType, number>>,
  prevType: ProceduralWinType | null,
  prevType2: ProceduralWinType | null,
  avoidPrevType: boolean,
): ProceduralWinType[] {
  return [...ALL_PROCEDURAL_WIN_TYPES].sort((a, b) => {
    if (avoidPrevType && prevType !== null) {
      if (a === prevType && b !== prevType) return 1;
      if (b === prevType && a !== prevType) return -1;
    }
    const countDiff = (typeCounts[a] ?? 0) - (typeCounts[b] ?? 0);
    if (countDiff !== 0) return countDiff;
    if (prevType2 !== null) {
      if (a === prevType2 && b !== prevType2) return 1;
      if (b === prevType2 && a !== prevType2) return -1;
    }
    const tieA = mixSeed(index + 1, typeHash(a));
    const tieB = mixSeed(index + 1, typeHash(b));
    return tieA - tieB || a.localeCompare(b);
  });
}

interface PoolCandidate {
  entry: SeedCatalogEntry;
  tier: DifficultyTier;
  relaxedVariety: boolean;
}

function selectTypeFirstCandidate(
  index: number,
  allowedTiers: readonly DifficultyTier[],
  effectiveTargetTier: DifficultyTier,
  getPoolForTier: (tier: DifficultyTier) => readonly SeedCatalogEntry[],
  typeCounts: Readonly<Record<ProceduralWinType, number>>,
  prevType: ProceduralWinType | null,
  prevType2: ProceduralWinType | null,
  enforceSwitchFromPrev: boolean,
): PoolCandidate | null {
  // Paliers autorisés pour le type choisi : d'abord le palier visé, puis ses voisins ±1 autorisés.
  const neighborTiers: DifficultyTier[] = [effectiveTargetTier];
  const lowerNeighbor = effectiveTargetTier - 1;
  const upperNeighbor = effectiveTargetTier + 1;
  if (allowedTiers.includes(lowerNeighbor)) neighborTiers.push(lowerNeighbor);
  if (allowedTiers.includes(upperNeighbor)) neighborTiers.push(upperNeighbor);

  const pickInTiers = (
    typesOrder: readonly ProceduralWinType[],
    tiersToSearch: readonly DifficultyTier[],
    relaxedVariety: boolean,
  ): PoolCandidate | null => {
    for (const missionType of typesOrder) {
      for (const tier of tiersToSearch) {
        const matches = getPoolForTier(tier).filter((e) => e.missionType === missionType);
        if (matches.length > 0) {
          const entryIdx = mixSeed(index + 1, 0x7f4a7c15) % matches.length;
          return {
            entry: matches[entryIdx],
            tier,
            relaxedVariety,
          };
        }
      }
    }
    return null;
  };

  const preferredTypes = orderTypesByLeastRepresented(
    index,
    typeCounts,
    prevType,
    prevType2,
    true,
  );
  const nonPrevTypes =
    prevType !== null ? preferredTypes.filter((t) => t !== prevType) : preferredTypes;

  // 1. Si `enforceSwitchFromPrev` est actif (ou s'il reste un autre type dans les paliers autorisés),
  // chercher d'abord au palier visé + voisins ±1, puis élargir aux autres paliers autorisés.
  if (nonPrevTypes.length > 0) {
    const localHit = pickInTiers(nonPrevTypes, neighborTiers, false);
    if (localHit) return localHit;
    const broaderHit = pickInTiers(nonPrevTypes, allowedTiers, false);
    if (broaderHit) return broaderHit;
    if (enforceSwitchFromPrev) {
      // Aucun autre type disponible dans `allowedTiers` : on autorisera le relâchement ci-dessous.
    }
  }

  // 2. Relâchement de variété (ex. palier ne contenant qu'un seul type).
  const relaxedTypes = prevType !== null ? [prevType] : preferredTypes;
  const localRelaxed = pickInTiers(relaxedTypes, neighborTiers, prevType !== null);
  if (localRelaxed) return localRelaxed;
  return pickInTiers(relaxedTypes, allowedTiers, prevType !== null);
}

/**
 * Génère de façon déterministe une séquence de `length` cartes de campagne depuis `catalog`.
 *
 * - Recalcule le palier de chaque entrée à l'exécution depuis `dangerScore` avec `ladder`
 *   (repli sur `entry.difficultyTier` uniquement si `dangerScore` est absent/non fini).
 * - Si le catalogue est absent, invalide ou périmé (`balanceHash` / `generatorVersion` différent),
 *   renvoie `source: 'fallback'` sans lever d'exception afin que l'UI bascule sur le mode standard.
 * - Garantit l'ordre de priorité : unicité de seed > équilibre & variété de type > palier exact.
 */
export function generateCampaignSequence(
  catalog: SeedCatalog | unknown | null,
  length: number = DEFAULT_CAMPAIGN_LENGTH,
  options: CampaignSequenceOptions = {},
): CampaignSequenceResult {
  const curveConfig = sanitizeCampaignCurveConfig(options.curve);
  const activeLadder = resolveActiveLadder(options.ladder);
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
      ladder: activeLadder,
      cards: [],
      stats: makeEmptyStats(activeLadder.length),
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
      ladder: activeLadder,
      cards: [],
      stats: makeEmptyStats(activeLadder.length),
    };
  }

  const byTier = new Map<DifficultyTier, SeedCatalogEntry[]>();
  for (let t = 1; t <= activeLadder.length; t += 1) {
    byTier.set(t, []);
  }
  const entryResolvedTier = new Map<SeedCatalogEntry, DifficultyTier>();
  for (const entry of typedCatalog.entries) {
    const resolved = resolveEntryTier(entry, activeLadder);
    if (!resolved) continue;
    byTier.get(resolved.tier)?.push(entry);
    entryResolvedTier.set(entry, resolved.tier);
  }

  // Garantie défensive si toutes les entrées sont sous `activeLadder[0].minDanger`.
  const populatedTiers = new Set<DifficultyTier>();
  for (const [tier, list] of byTier.entries()) {
    if (list.length > 0) populatedTiers.add(tier);
  }
  if (populatedTiers.size === 0) {
    byTier.set(1, [...typedCatalog.entries]);
    for (const entry of typedCatalog.entries) {
      entryResolvedTier.set(entry, 1);
    }
    populatedTiers.add(1);
  }

  const usedSeeds = new Set<number>();
  const cards: CampaignCard[] = [];
  const typeCountsSoFar = Object.fromEntries(
    ALL_PROCEDURAL_WIN_TYPES.map((t) => [t, 0]),
  ) as Record<ProceduralWinType, number>;
  const tierCountsStats: Record<number, number> = {};
  for (let t = 1; t <= activeLadder.length; t += 1) {
    tierCountsStats[t] = 0;
  }

  let prevType: ProceduralWinType | null = null;
  let prevType2: ProceduralWinType | null = null;
  let currentTypeRun = 0;
  let prevSeed: number | null = null;
  let recycledCount = 0;
  let tierFallbackCount = 0;
  let relaxedVarietyCount = 0;
  let consecutiveTypeRepeats = 0;

  for (let i = 0; i < count; i += 1) {
    const baseCurve = computeCampaignCurvePoint(i, curveConfig, populatedTiers, activeLadder);
    const tierOrder = getTierFallbackOrder(baseCurve.targetTier, activeLadder.length);
    const lowerOrEqualTiers = tierOrder.filter((t) => t <= baseCurve.targetTier);
    const hasCatalogEntriesAtOrBelow = lowerOrEqualTiers.some(
      (t) => (byTier.get(t)?.length ?? 0) > 0,
    );
    const allowedTiersForStep = hasCatalogEntriesAtOrBelow ? lowerOrEqualTiers : tierOrder;

    const findUnusedForTier = (tier: DifficultyTier): SeedCatalogEntry[] =>
      (byTier.get(tier) ?? []).filter((e) => !usedSeeds.has(e.seed));

    const findRecycledForTier = (tier: DifficultyTier): SeedCatalogEntry[] => {
      const entries = byTier.get(tier) ?? [];
      if (entries.length > 1 && prevSeed !== null) {
        return entries.filter((e) => e.seed !== prevSeed);
      }
      return entries;
    };

    const enforceSwitch = prevType !== null && currentTypeRun >= maxTypeRun;
    const firstUnusedTier =
      allowedTiersForStep.find((t) => findUnusedForTier(t).length > 0) ?? null;

    let recycled = false;
    let candidate: PoolCandidate | null = null;

    if (firstUnusedTier !== null) {
      const effectiveTarget =
        findUnusedForTier(baseCurve.targetTier).length > 0
          ? baseCurve.targetTier
          : firstUnusedTier;
      candidate = selectTypeFirstCandidate(
        i,
        allowedTiersForStep,
        effectiveTarget,
        findUnusedForTier,
        typeCountsSoFar,
        prevType,
        prevType2,
        enforceSwitch,
      );
    }

    // Si tous les paliers éligibles sont épuisés, recycler les seeds de cette plage sans casser la courbe.
    if (!candidate) {
      recycled = true;
      for (const tier of allowedTiersForStep) {
        for (const e of byTier.get(tier) ?? []) {
          usedSeeds.delete(e.seed);
        }
      }
      const effectiveRecycledTarget =
        findRecycledForTier(baseCurve.targetTier).length > 0
          ? baseCurve.targetTier
          : (allowedTiersForStep.find((t) => findRecycledForTier(t).length > 0) ??
            baseCurve.resolvedTier);
      candidate = selectTypeFirstCandidate(
        i,
        allowedTiersForStep,
        effectiveRecycledTarget,
        findRecycledForTier,
        typeCountsSoFar,
        prevType,
        prevType2,
        enforceSwitch,
      );
    }

    const chosenEntry = candidate ? candidate.entry : typedCatalog.entries[0];
    const resolvedTier =
      candidate?.tier ?? entryResolvedTier.get(chosenEntry) ?? baseCurve.resolvedTier;
    const relaxedVariety = candidate?.relaxedVariety ?? false;
    const stepMeta = activeLadder[resolvedTier - 1];

    const resolvedCurve: CampaignCurvePoint = {
      ...baseCurve,
      resolvedTier,
      usedTierFallback: resolvedTier !== baseCurve.targetTier,
    };

    if (prevType !== null && chosenEntry.missionType === prevType) {
      currentTypeRun += 1;
      consecutiveTypeRepeats += 1;
    } else {
      currentTypeRun = 1;
    }
    if (recycled) recycledCount += 1;
    if (resolvedCurve.usedTierFallback) tierFallbackCount += 1;
    if (relaxedVariety) relaxedVarietyCount += 1;

    usedSeeds.add(chosenEntry.seed);
    typeCountsSoFar[chosenEntry.missionType] =
      (typeCountsSoFar[chosenEntry.missionType] ?? 0) + 1;
    tierCountsStats[resolvedTier] = (tierCountsStats[resolvedTier] ?? 0) + 1;
    prevType2 = prevType;
    prevType = chosenEntry.missionType;
    prevSeed = chosenEntry.seed;

    cards.push({
      index: i,
      cardNumber: i + 1,
      label: formatCampaignCardLabel(i + 1),
      seed: chosenEntry.seed,
      entry: chosenEntry,
      curve: resolvedCurve,
      tier: resolvedTier,
      tierKey: stepMeta?.key ?? `palier-${resolvedTier}`,
      tierLabel: stepMeta?.label ?? getDifficultyLadderLabel(resolvedTier, activeLadder),
      dangerScore: chosenEntry.dangerScore,
      missionType: chosenEntry.missionType,
      spikeKind: resolvedCurve.spikeKind,
      recycled,
      relaxedVariety,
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
    byTier: tierCountsStats,
    byType: countEntriesByMissionType(chosenEntries),
  };

  return {
    source: 'catalog',
    validation,
    curveConfig,
    ladder: activeLadder,
    cards,
    stats,
  };
}

export interface BuildCampaignSequenceOptions {
  catalog: SeedCatalog | unknown | null;
  useSeedCatalog?: boolean;
  curve?: Partial<CampaignCurveConfig> | null;
  ladder?: DifficultyLadder | null;
  campaignIndex?: number | null;
}

/** Normalise un index 0-based de campagne (entier >= 0, défaut `0`). */
export function normalizeCampaignIndex(index: number | null | undefined): number {
  return typeof index === 'number' && Number.isFinite(index)
    ? Math.max(0, Math.floor(index))
    : 0;
}

/**
 * Calcule la longueur logique (multiple de 40) de la séquence de campagne.
 * Partagée entre `useGameSession`, `MissionsPage` et `HomePage` pour garantir
 * l'égalité stricte des séquences utilisées lors de la navigation et de l'avancement.
 */
export function computeCampaignSequenceLength(
  curve?: Partial<CampaignCurveConfig> | null,
  ladder?: DifficultyLadder | null,
  campaignIndex?: number | null,
): number {
  const nominalLength = getCampaignNominalLength(curve, ladder);
  const currentIdx = normalizeCampaignIndex(campaignIndex);
  const needed = Math.max(DEFAULT_CAMPAIGN_LENGTH, nominalLength, currentIdx + 40);
  return Math.ceil(needed / 40) * 40;
}

/**
 * Génère la séquence de campagne avec les paramètres unifiés (`curve`, `ladder`, `length`).
 * Lorsque `useSeedCatalog` est `false`, le catalogue est ignoré (`null`) pour produire
 * le repli générateur sans empêcher la progression de campagne.
 */
export function buildCampaignSequenceForContext(
  options: BuildCampaignSequenceOptions,
): { sequence: CampaignSequenceResult; length: number } {
  const length = computeCampaignSequenceLength(
    options.curve,
    options.ladder,
    options.campaignIndex,
  );
  const catalogInput = options.useSeedCatalog === false ? null : options.catalog;
  const sequence = generateCampaignSequence(catalogInput, length, {
    curve: options.curve,
    ladder: options.ladder,
  });
  return { sequence, length };
}

/**
 * Détermine l'index 0-based de la carte en cours :
 * - si `savedCampaignIndex` est défini, il est utilisé comme frontière (permet de reprendre au point sauvegardé),
 * - sinon la première carte non complétée de la campagne.
 */
export function resolveCurrentCampaignIndex(
  campaignCards: readonly CampaignCard[] | null,
  progression: ProgressionData,
  savedCampaignIndex: number | null,
  totalCards: number,
): number {
  const limit = Math.max(1, Math.floor(totalCards));
  if (savedCampaignIndex !== null && Number.isFinite(savedCampaignIndex)) {
    return Math.max(0, Math.min(limit - 1, Math.floor(savedCampaignIndex)));
  }
  if (campaignCards && campaignCards.length > 0) {
    const firstUncompleted = campaignCards.findIndex(
      (c) => !progression.completed[getProceduralProgressKey(c.seed)],
    );
    return firstUncompleted >= 0 ? firstUncompleted : campaignCards.length - 1;
  }
  // Mode repli générateur : premier numéro non complété (1-based -> 0-based).
  let n = 1;
  while (n < limit && progression.completed[getProceduralProgressKey(n)]) {
    n += 1;
  }
  return Math.max(0, Math.min(limit - 1, n - 1));
}

export interface PlayedCardResolution {
  playedIndex: number | null;
  identifiedBy: 'cardNumber' | 'seed' | null;
  warning?: string;
}

/**
 * Identifie la position 0-based d'une mission procédurale dans la campagne :
 * 1. `campaignCardNumber` (index 1-based explicite) fait foi en priorité absolue.
 * 2. À défaut, appariement par `seed` (`mission.seed ?? mission.missionNumber`) sur la
 *    séquence générée (catalogue ou repli générateur `1..sequenceLength`).
 */
export function resolvePlayedCampaignCardIndex(params: {
  mission: Pick<
    MissionDef,
    'isProcedural' | 'isTutorial' | 'campaignCardNumber' | 'seed' | 'missionNumber'
  >;
  currentCampaignIndex: number;
  sequence: CampaignSequenceResult;
  sequenceLength: number;
}): PlayedCardResolution {
  const { mission, currentCampaignIndex, sequence, sequenceLength } = params;
  if (!mission.isProcedural || mission.isTutorial) {
    return { playedIndex: null, identifiedBy: null };
  }

  if (typeof mission.campaignCardNumber === 'number') {
    if (Number.isInteger(mission.campaignCardNumber) && mission.campaignCardNumber >= 1) {
      return {
        playedIndex: mission.campaignCardNumber - 1,
        identifiedBy: 'cardNumber',
      };
    }
    return {
      playedIndex: null,
      identifiedBy: null,
      warning: `[campagne] campaignCardNumber invalide (${String(mission.campaignCardNumber)}) : progression figée.`,
    };
  }

  const playedSeed = mission.seed ?? mission.missionNumber;
  if (typeof playedSeed !== 'number' || !Number.isInteger(playedSeed) || playedSeed < 1) {
    return {
      playedIndex: null,
      identifiedBy: null,
      warning:
        '[campagne] Mission procédurale sans campaignCardNumber ni seed valide : progression figée.',
    };
  }

  if (sequence.source === 'catalog' && sequence.cards.length > 0) {
    const curCard = sequence.cards[currentCampaignIndex];
    if (curCard && curCard.seed === playedSeed) {
      return { playedIndex: curCard.index, identifiedBy: 'seed' };
    }
    const matches = sequence.cards.filter((c) => c.seed === playedSeed);
    if (matches.length === 1) {
      return { playedIndex: matches[0].index, identifiedBy: 'seed' };
    }
    return {
      playedIndex: null,
      identifiedBy: null,
      warning:
        matches.length === 0
          ? `[campagne] Seed ${playedSeed} introuvable dans la séquence catalogue (len=${sequence.cards.length}) : progression figée.`
          : `[campagne] Seed ${playedSeed} ambiguë (${matches.length} occurrences) hors index courant ${currentCampaignIndex} : progression figée.`,
    };
  }

  if (playedSeed <= sequenceLength) {
    return { playedIndex: playedSeed - 1, identifiedBy: 'seed' };
  }
  return {
    playedIndex: null,
    identifiedBy: null,
    warning: `[campagne] Seed ${playedSeed} hors séquence générateur (1..${sequenceLength}) sans campaignCardNumber : progression figée.`,
  };
}

export interface CampaignAdvanceInput {
  mission: Pick<
    MissionDef,
    'isProcedural' | 'isTutorial' | 'campaignCardNumber' | 'seed' | 'missionNumber'
  >;
  currentCampaignIndex: number | null;
  sequence: CampaignSequenceResult;
  sequenceLength: number;
}

export type CampaignAdvanceResolution =
  | {
      advance: true;
      playedIndex: number;
      nextIndex: number;
      identifiedBy: 'cardNumber' | 'seed';
    }
  | {
      advance: false;
      reason: 'NOT_PROCEDURAL' | 'REPLAY_PAST_CARD' | 'UNIDENTIFIABLE';
      playedIndex: number | null;
      warning?: string;
    };

/**
 * Résout l'avancement de l'index de campagne après une victoire.
 * - Indépendant de `useSeedCatalog`, de la présence du catalogue et de `sequence.source`.
 * - Ne recule jamais et ne saute jamais la carte courante en cas de rejeu d'une carte passée.
 * - N'avance pas (avec avertissement) si la carte jouée n'est pas identifiable avec certitude.
 */
export function resolveCampaignAdvanceOnVictory(
  input: CampaignAdvanceInput,
): CampaignAdvanceResolution {
  const { mission, currentCampaignIndex, sequence, sequenceLength } = input;
  if (!mission.isProcedural || mission.isTutorial) {
    return { advance: false, reason: 'NOT_PROCEDURAL', playedIndex: null };
  }

  const curIdx = normalizeCampaignIndex(currentCampaignIndex);
  const resolved = resolvePlayedCampaignCardIndex({
    mission,
    currentCampaignIndex: curIdx,
    sequence,
    sequenceLength,
  });

  if (resolved.playedIndex === null || resolved.identifiedBy === null) {
    return {
      advance: false,
      reason: 'UNIDENTIFIABLE',
      playedIndex: null,
      warning: resolved.warning,
    };
  }

  if (resolved.playedIndex < curIdx) {
    return {
      advance: false,
      reason: 'REPLAY_PAST_CARD',
      playedIndex: resolved.playedIndex,
    };
  }

  return {
    advance: true,
    playedIndex: resolved.playedIndex,
    nextIndex: Math.max(curIdx + 1, resolved.playedIndex + 1),
    identifiedBy: resolved.identifiedBy,
  };
}
