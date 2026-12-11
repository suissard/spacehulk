/**
 * Évaluation d'une seed et orchestration déterministe du baking de catalogue (Jalon 5).
 * Réutilise directement `buildProceduralMissionWithBlueprint`, `computeMissionOptimalAp`
 * et `evaluateMissionDanger` sans dupliquer les règles métier.
 */
import { computeBalanceHash } from '../balanceHash';
import {
  ALL_PROCEDURAL_WIN_TYPES,
  GENERATOR_VERSION,
  buildProceduralMissionWithBlueprint,
  computeMissionOptimalAp,
  type ProceduralWinType,
} from '../generator';
import { deriveSubSeed } from '../rng';
import { SALVAGER_AI_PROFILES, type SalvagerAiPolicy } from '../salvagerAi';
import {
  DEFAULT_CATALOG_DANGER_WEIGHTS,
  SEED_CATALOG_MAX_DANGER,
  SEED_CATALOG_MIN_DANGER,
  classifyDifficultyTier,
  createEmptyRejectionReport,
  recordEvaluationOutcome,
  roundCatalogNumber,
  sortSeedCatalogEntries,
  type DangerWeightsSpec,
  type PartialSeedCatalog,
  type SeedCatalog,
  type SeedCatalogEntry,
  type SeedCatalogParams,
  type SeedEvaluationOutcome,
  type SeedRejectionReport,
} from '../seedCatalog';
import {
  DEFAULT_LOOT_ATTEMPT_RATIO,
  evaluateMissionDanger,
  type FeasibilityThresholds,
} from './aggregate';

export const DEFAULT_BAKE_SIMULATIONS = 20;

export type BakePolicyId = keyof typeof SALVAGER_AI_PROFILES;

export interface BakeSeedOptions {
  sims?: number;
  policyId?: BakePolicyId;
  lootAttemptRatio?: number;
  weights?: Partial<DangerWeightsSpec>;
  thresholds?: Partial<FeasibilityThresholds>;
  balanceHash?: string;
}

export interface BakeRangeOptions extends BakeSeedOptions {
  seedStart?: number;
  seedEnd?: number;
  /** Cible d'entrées acceptées par type de mission (`Infinity` si `seedEnd` est fixé sans `count`). */
  countPerType?: number;
  generatedAt?: string;
  /** État partiel initial pour reprendre un baking interrompu. */
  resumeFrom?: PartialSeedCatalog | null;
}

export interface BakeRangeResult {
  catalog: SeedCatalog;
  rejections: SeedRejectionReport;
  lastEvaluatedSeed: number;
  evaluatedInThisRun: number;
}

export function resolveBakePolicy(policyId?: string): {
  id: BakePolicyId;
  policy: SalvagerAiPolicy;
} {
  if (policyId === 'offensif' || policyId === 'offensive') {
    return { id: 'offensif', policy: SALVAGER_AI_PROFILES.offensif };
  }
  return { id: 'prudent', policy: SALVAGER_AI_PROFILES.prudent };
}

export function resolveSeedCatalogParams(options: BakeSeedOptions = {}): SeedCatalogParams {
  const sims = Math.max(1, Math.floor(options.sims ?? DEFAULT_BAKE_SIMULATIONS));
  const { id } = resolveBakePolicy(options.policyId);
  const lootAttemptRatio =
    options.lootAttemptRatio !== undefined && Number.isFinite(options.lootAttemptRatio)
      ? Math.max(0, Math.min(1, options.lootAttemptRatio))
      : DEFAULT_LOOT_ATTEMPT_RATIO;
  const weights: DangerWeightsSpec = {
    defeat: options.weights?.defeat ?? DEFAULT_CATALOG_DANGER_WEIGHTS.defeat,
    losses: options.weights?.losses ?? DEFAULT_CATALOG_DANGER_WEIGHTS.losses,
    turnRatio: options.weights?.turnRatio ?? DEFAULT_CATALOG_DANGER_WEIGHTS.turnRatio,
    combatIntensity:
      options.weights?.combatIntensity ?? DEFAULT_CATALOG_DANGER_WEIGHTS.combatIntensity,
  };
  return {
    sims,
    policy: id,
    lootAttemptRatio,
    weights,
  };
}

/**
 * Évalue une graine procédurale unique (`getProceduralMission(seed)`) par simulation *headless*
 * et retourne soit une `SeedCatalogEntry` acceptée, soit un verdict de rejet structuré.
 */
export function evaluateSeedForCatalog(
  seed: number,
  options: BakeSeedOptions = {},
): SeedEvaluationOutcome {
  const normalizedSeed = Math.max(1, Math.floor(seed));
  const params = resolveSeedCatalogParams(options);
  const { policy } = resolveBakePolicy(params.policy);
  const balanceHash = options.balanceHash ?? computeBalanceHash();

  const { mission, blueprint } = buildProceduralMissionWithBlueprint(normalizedSeed);
  const missionType = blueprint.objective.winType as ProceduralWinType;
  const ap = computeMissionOptimalAp(mission);
  const parActionPoints = Number.isFinite(ap.paOpt) ? Math.max(0, Math.round(ap.paOpt)) : 0;

  const evaluation = evaluateMissionDanger(mission, {
    seed: deriveSubSeed(normalizedSeed, 'BAKE', 0),
    simulations: params.sims,
    policy,
    reactions: true,
    lootAttemptRatio: params.lootAttemptRatio,
    weights: params.weights,
    thresholds: options.thresholds,
    balanceHash,
  });

  const dangerScore = roundCatalogNumber(evaluation.dangerScore, 2);
  const winRate = roundCatalogNumber(evaluation.winRate, 4);
  const estimatedTurns = roundCatalogNumber(evaluation.estimatedTurns, 2);
  const lossRate = roundCatalogNumber(evaluation.lossRate, 4);

  if (evaluation.rejected && evaluation.rejectCode) {
    return {
      accepted: false,
      seed: normalizedSeed,
      missionType,
      code: evaluation.rejectCode,
      reason: evaluation.rejectReason ?? 'Graine rejetée au filtrage de faisabilité.',
      dangerScore,
      winRate,
      lossRate,
    };
  }

  const tier = classifyDifficultyTier(dangerScore);
  if (tier === null) {
    const low = dangerScore < SEED_CATALOG_MIN_DANGER;
    return {
      accepted: false,
      seed: normalizedSeed,
      missionType,
      code: low ? 'OUT_OF_RANGE_LOW' : 'OUT_OF_RANGE_HIGH',
      reason: low
        ? `Score de dangerosité hors bornes (D = ${dangerScore.toFixed(2)} < ${SEED_CATALOG_MIN_DANGER}).`
        : `Score de dangerosité hors bornes (D = ${dangerScore.toFixed(2)} > ${SEED_CATALOG_MAX_DANGER}).`,
      dangerScore,
      winRate,
      lossRate,
    };
  }

  const entry: SeedCatalogEntry = {
    seed: normalizedSeed,
    missionType,
    isExtractionAtEntry: blueprint.extraction.isExtractionAtEntry,
    dangerScore,
    difficultyTier: tier,
    estimatedTurns,
    winRate,
    rewardCount: blueprint.rewards.length,
    parActionPoints,
  };

  return {
    accepted: true,
    seed: normalizedSeed,
    missionType,
    entry,
  };
}

/** Vérifie si chaque type de mission a atteint la cible `countPerType`. */
export function hasReachedMissionTypeQuota(
  entries: readonly SeedCatalogEntry[],
  countPerType: number,
): boolean {
  if (!Number.isFinite(countPerType)) return false;
  const counts = new Map<ProceduralWinType, number>(
    ALL_PROCEDURAL_WIN_TYPES.map((wt) => [wt, 0]),
  );
  for (const e of entries) {
    counts.set(e.missionType, (counts.get(e.missionType) ?? 0) + 1);
  }
  for (const wt of ALL_PROCEDURAL_WIN_TYPES) {
    if ((counts.get(wt) ?? 0) < countPerType) return false;
  }
  return true;
}

/** Fusionne des entrées sans doublon sur `seed` et les trie par `dangerScore` croissant. */
export function mergeUniqueEntries(
  existing: readonly SeedCatalogEntry[],
  additions: readonly SeedCatalogEntry[],
): SeedCatalogEntry[] {
  const bySeed = new Map<number, SeedCatalogEntry>();
  for (const e of existing) bySeed.set(e.seed, e);
  for (const e of additions) bySeed.set(e.seed, e);
  return sortSeedCatalogEntries(Array.from(bySeed.values()));
}

/**
 * Exécute un baking séquentiel déterministe (utilisé pour `--threads=1` et les tests),
 * avec support de reprise à partir d'un état partiel `PartialSeedCatalog`.
 */
export function bakeSeedRangeSequential(options: BakeRangeOptions = {}): BakeRangeResult {
  const params = resolveSeedCatalogParams(options);
  const balanceHash = options.balanceHash ?? computeBalanceHash();
  const resume = options.resumeFrom ?? null;

  if (resume) {
    if (resume.generatorVersion !== GENERATOR_VERSION) {
      throw new Error(
        `Fichier partiel périmé : generatorVersion=${resume.generatorVersion} ≠ ${GENERATOR_VERSION}.`,
      );
    }
    if (resume.balanceHash !== balanceHash) {
      throw new Error(
        `Fichier partiel périmé : balanceHash=${resume.balanceHash} ≠ ${balanceHash}.`,
      );
    }
  }

  const seedStart = Math.max(1, Math.floor(options.seedStart ?? resume?.seedStart ?? 1));
  const hasExplicitEnd = options.seedEnd !== undefined && Number.isFinite(options.seedEnd);
  const countPerType =
    options.countPerType !== undefined && Number.isFinite(options.countPerType)
      ? Math.max(1, Math.floor(options.countPerType))
      : hasExplicitEnd
        ? Infinity
        : 500;
  const seedEnd = hasExplicitEnd
    ? Math.max(seedStart, Math.floor(options.seedEnd!))
    : seedStart + Math.max(100, countPerType * ALL_PROCEDURAL_WIN_TYPES.length * 25) - 1;

  const entries: SeedCatalogEntry[] = resume ? [...resume.entries] : [];
  const seenSeeds = new Set(entries.map((e) => e.seed));
  const rejections: SeedRejectionReport = resume
    ? {
        totalEvaluated: resume.rejections.totalEvaluated,
        accepted: resume.rejections.accepted,
        rejected: resume.rejections.rejected,
        byCode: { ...resume.rejections.byCode },
        samples: [...resume.rejections.samples],
      }
    : createEmptyRejectionReport();

  let lastEvaluatedSeed = resume ? resume.lastEvaluatedSeed : seedStart - 1;
  const startFrom = Math.max(seedStart, lastEvaluatedSeed + 1);
  let evaluatedInThisRun = 0;

  for (let seed = startFrom; seed <= seedEnd; seed += 1) {
    if (Number.isFinite(countPerType) && hasReachedMissionTypeQuota(entries, countPerType)) {
      break;
    }
    const outcome = evaluateSeedForCatalog(seed, { ...options, balanceHash });
    evaluatedInThisRun += 1;
    lastEvaluatedSeed = seed;
    recordEvaluationOutcome(rejections, outcome);
    if (outcome.accepted && !seenSeeds.has(outcome.seed)) {
      seenSeeds.add(outcome.seed);
      entries.push(outcome.entry);
    }
  }

  const catalog: SeedCatalog = {
    generatorVersion: GENERATOR_VERSION,
    balanceHash,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    params,
    entries: sortSeedCatalogEntries(entries),
  };

  return {
    catalog,
    rejections,
    lastEvaluatedSeed,
    evaluatedInThisRun,
  };
}
