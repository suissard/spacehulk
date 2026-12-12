/**
 * Modèle de données, classification par paliers, validation et sérialisation
 * du catalogue de seeds (`seed_catalog.json`, Jalon 5).
 *
 * Module pur sans dépendance Node/DOM ni simulation : utilisable aussi bien côté client
 * (`MissionSelector`) que dans les scripts de baking (`bake-seeds`).
 */
import { computeBalanceHash } from './balanceHash';
import {
  DEFAULT_DIFFICULTY_LADDER,
  classifyDangerScoreWithLadder,
  countEntriesByLadder,
  getDifficultyLadderLabel,
  type DifficultyLadder,
} from './difficultyLadder';
import { GENERATOR_VERSION } from './generator';
import { ALL_PROCEDURAL_WIN_TYPES, type ProceduralWinType } from './generator/naming';

/** Numéro de palier 1-based dans l'échelle de difficulté courante (`1..N`). */
export type DifficultyTier = number;

export interface DangerWeightsSpec {
  readonly defeat: number;
  readonly losses: number;
  readonly turnRatio: number;
  readonly combatIntensity: number;
}

export const DEFAULT_CATALOG_DANGER_WEIGHTS: Readonly<DangerWeightsSpec> = {
  defeat: 0.45,
  losses: 0.3,
  turnRatio: 0.15,
  combatIntensity: 0.1,
};

export interface DifficultyTierBound {
  readonly tier: DifficultyTier;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly maxInclusive: boolean;
}

/**
 * Répartition officielle des paliers de dangerosité :
 * 1 Recrue `[15, 30[`, 2 Standard `[30, 45[`, 3 Vétéran `[45, 62[`,
 * 4 Critique `[62, 78[`, 5 Suicidaire `[78, 90]`.
 */
export const DIFFICULTY_TIER_BOUNDS: readonly DifficultyTierBound[] = [
  { tier: 1, label: 'Recrue', min: 15, max: 30, maxInclusive: false },
  { tier: 2, label: 'Standard', min: 30, max: 45, maxInclusive: false },
  { tier: 3, label: 'Vétéran', min: 45, max: 62, maxInclusive: false },
  { tier: 4, label: 'Critique', min: 62, max: 78, maxInclusive: false },
  { tier: 5, label: 'Suicidaire', min: 78, max: 90, maxInclusive: true },
] as const;

export const SEED_CATALOG_MIN_DANGER = 15;
export const SEED_CATALOG_MAX_DANGER = 90;
/** Budget maximal du catalogue complet : < 500 Ko pour 2 000 entrées. */
export const SEED_CATALOG_MAX_BYTES_2000 = 500 * 1024;

export interface SeedCatalogParams {
  sims: number;
  policy: string;
  lootAttemptRatio: number;
  weights: DangerWeightsSpec;
}

export interface SeedCatalogEntry {
  seed: number;
  missionType: ProceduralWinType;
  isExtractionAtEntry: boolean;
  dangerScore: number;
  difficultyTier: DifficultyTier;
  estimatedTurns: number;
  winRate: number;
  rewardCount: number;
  parActionPoints: number;
}

export interface SeedCatalog {
  generatorVersion: string;
  balanceHash: string;
  generatedAt: string;
  params: SeedCatalogParams;
  entries: SeedCatalogEntry[];
}

export type SeedRejectionCode =
  | 'TOO_PUNITIVE'
  | 'TOO_TRIVIAL'
  | 'NO_SIMULATIONS'
  | 'OUT_OF_RANGE_LOW'
  | 'OUT_OF_RANGE_HIGH';

export interface RejectedSeedSummary {
  seed: number;
  missionType: ProceduralWinType;
  code: SeedRejectionCode;
  dangerScore: number;
  winRate: number;
  lossRate: number;
  reason: string;
}

export interface SeedRejectionReport {
  totalEvaluated: number;
  accepted: number;
  rejected: number;
  byCode: Record<SeedRejectionCode, number>;
  samples: RejectedSeedSummary[];
}

export interface PartialSeedCatalog {
  version: 1;
  generatorVersion: string;
  balanceHash: string;
  generatedAt: string;
  params: SeedCatalogParams;
  seedStart: number;
  lastEvaluatedSeed: number;
  entries: SeedCatalogEntry[];
  rejections: SeedRejectionReport;
}

export type SeedEvaluationOutcome =
  | {
      accepted: true;
      seed: number;
      missionType: ProceduralWinType;
      entry: SeedCatalogEntry;
    }
  | {
      accepted: false;
      seed: number;
      missionType: ProceduralWinType;
      code: SeedRejectionCode;
      reason: string;
      dangerScore: number;
      winRate: number;
      lossRate: number;
    };

export type CatalogValidationReason =
  | 'OK'
  | 'MISSING'
  | 'INVALID_SCHEMA'
  | 'STALE_BALANCE_HASH'
  | 'STALE_GENERATOR_VERSION';

export interface CatalogValidationResult {
  valid: boolean;
  stale: boolean;
  reason: CatalogValidationReason;
  message: string;
}

const FORBIDDEN_GEOMETRY_KEYS = new Set([
  'map',
  'tiles',
  'grid',
  'doors',
  'wideDoors',
  'doorEdges',
  'sections',
  'ladders',
  'salvagers',
  'initialBlips',
  'layout',
]);

/** Arrondit un nombre à `decimals` décimales de façon déterministe. */
export function roundCatalogNumber(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Associe un score de dangerosité `D` à son palier de baking (`1..5`), ou `null` si `D < 15` ou `D > 90`.
 * Utilise `DEFAULT_DIFFICULTY_LADDER` borné à `SEED_CATALOG_MAX_DANGER` pour le filtrage du catalogue.
 */
export function classifyDifficultyTier(dangerScore: number): DifficultyTier | null {
  if (!Number.isFinite(dangerScore) || dangerScore > SEED_CATALOG_MAX_DANGER) return null;
  return classifyDangerScoreWithLadder(dangerScore, DEFAULT_DIFFICULTY_LADDER);
}

/** Libellé lisible d'un palier de dangerosité (`1..N`) selon l'échelle fournie (défaut : 5 paliers). */
export function getDifficultyTierLabel(
  tier: DifficultyTier,
  ladder: DifficultyLadder = DEFAULT_DIFFICULTY_LADDER,
): string {
  return getDifficultyLadderLabel(tier, ladder);
}

/** Trie les entrées par `dangerScore` croissant avec départage déterministe sur `seed`. */
export function sortSeedCatalogEntries(
  entries: readonly SeedCatalogEntry[],
): SeedCatalogEntry[] {
  return [...entries].sort(
    (a, b) =>
      (Number.isFinite(a.dangerScore) ? a.dangerScore : 0) -
        (Number.isFinite(b.dangerScore) ? b.dangerScore : 0) ||
      a.seed - b.seed ||
      a.missionType.localeCompare(b.missionType),
  );
}

export function createEmptyRejectionReport(): SeedRejectionReport {
  return {
    totalEvaluated: 0,
    accepted: 0,
    rejected: 0,
    byCode: {
      TOO_PUNITIVE: 0,
      TOO_TRIVIAL: 0,
      NO_SIMULATIONS: 0,
      OUT_OF_RANGE_LOW: 0,
      OUT_OF_RANGE_HIGH: 0,
    },
    samples: [],
  };
}

export function recordEvaluationOutcome(
  report: SeedRejectionReport,
  outcome: SeedEvaluationOutcome,
  maxSamples = 50,
): void {
  report.totalEvaluated += 1;
  if (outcome.accepted) {
    report.accepted += 1;
    return;
  }
  report.rejected += 1;
  report.byCode[outcome.code] = (report.byCode[outcome.code] ?? 0) + 1;
  if (report.samples.length < maxSamples) {
    report.samples.push({
      seed: outcome.seed,
      missionType: outcome.missionType,
      code: outcome.code,
      dangerScore: outcome.dangerScore,
      winRate: outcome.winRate,
      lossRate: outcome.lossRate,
      reason: outcome.reason,
    });
  }
}

/** Vérifie récursivement qu'aucune donnée de grille ou de tuile n'est présente dans le catalogue. */
export function containsForbiddenGeometryData(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some(containsForbiddenGeometryData);
  }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_GEOMETRY_KEYS.has(key)) return true;
    if (containsForbiddenGeometryData(nested)) return true;
  }
  return false;
}

function isValidMissionType(v: unknown): v is ProceduralWinType {
  return typeof v === 'string' && (ALL_PROCEDURAL_WIN_TYPES as readonly string[]).includes(v);
}

function isValidEntry(raw: unknown): raw is SeedCatalogEntry {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const e = raw as Record<string, unknown>;
  if (containsForbiddenGeometryData(e)) return false;
  if (typeof e.seed !== 'number' || !Number.isInteger(e.seed) || e.seed < 1) return false;
  if (!isValidMissionType(e.missionType)) return false;
  if (typeof e.isExtractionAtEntry !== 'boolean') return false;
  const hasDanger = e.dangerScore !== undefined && e.dangerScore !== null;
  if (hasDanger && (typeof e.dangerScore !== 'number' || !Number.isFinite(e.dangerScore) || e.dangerScore < 0)) {
    return false;
  }
  const hasTier = e.difficultyTier !== undefined && e.difficultyTier !== null;
  if (
    hasTier &&
    (typeof e.difficultyTier !== 'number' ||
      !Number.isInteger(e.difficultyTier) ||
      e.difficultyTier < 1)
  ) {
    return false;
  }
  if (!hasDanger && !hasTier) return false;
  if (typeof e.estimatedTurns !== 'number' || !Number.isFinite(e.estimatedTurns) || e.estimatedTurns < 0)
    return false;
  if (typeof e.winRate !== 'number' || !Number.isFinite(e.winRate) || e.winRate < 0 || e.winRate > 1)
    return false;
  if (typeof e.rewardCount !== 'number' || !Number.isInteger(e.rewardCount) || e.rewardCount < 0)
    return false;
  if (
    typeof e.parActionPoints !== 'number' ||
    !Number.isFinite(e.parActionPoints) ||
    e.parActionPoints < 0
  ) {
    return false;
  }
  return true;
}

function isValidWeights(raw: unknown): raw is DangerWeightsSpec {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const w = raw as Record<string, unknown>;
  return (
    typeof w.defeat === 'number' &&
    Number.isFinite(w.defeat) &&
    typeof w.losses === 'number' &&
    Number.isFinite(w.losses) &&
    typeof w.turnRatio === 'number' &&
    Number.isFinite(w.turnRatio) &&
    typeof w.combatIntensity === 'number' &&
    Number.isFinite(w.combatIntensity)
  );
}

/**
 * Valide le schéma, l'absence de géométrie, le tri par `dangerScore` croissant,
 * ainsi que la fraîcheur (`balanceHash` et `generatorVersion`).
 */
export function validateSeedCatalog(
  raw: unknown,
  options: {
    expectedBalanceHash?: string;
    expectedGeneratorVersion?: string;
  } = {},
): CatalogValidationResult {
  if (!raw) {
    return {
      valid: false,
      stale: false,
      reason: 'MISSING',
      message: 'Catalogue de seeds absent.',
    };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      stale: false,
      reason: 'INVALID_SCHEMA',
      message: 'Le catalogue doit être un objet JSON.',
    };
  }
  const obj = raw as Record<string, unknown>;
  if (containsForbiddenGeometryData(obj)) {
    return {
      valid: false,
      stale: false,
      reason: 'INVALID_SCHEMA',
      message: 'Le catalogue ne doit contenir aucune donnée de grille ou de tuile.',
    };
  }
  if (typeof obj.generatorVersion !== 'string' || !obj.generatorVersion.trim()) {
    return {
      valid: false,
      stale: false,
      reason: 'INVALID_SCHEMA',
      message: 'Champ generatorVersion manquant ou invalide.',
    };
  }
  if (typeof obj.balanceHash !== 'string' || !/^[0-9a-f]{16}$/i.test(obj.balanceHash)) {
    return {
      valid: false,
      stale: false,
      reason: 'INVALID_SCHEMA',
      message: 'Champ balanceHash manquant ou invalide.',
    };
  }
  if (typeof obj.generatedAt !== 'string' || Number.isNaN(Date.parse(obj.generatedAt))) {
    return {
      valid: false,
      stale: false,
      reason: 'INVALID_SCHEMA',
      message: 'Champ generatedAt ISO-8601 manquant ou invalide.',
    };
  }
  const params = obj.params as Record<string, unknown> | undefined;
  if (
    !params ||
    typeof params !== 'object' ||
    typeof params.sims !== 'number' ||
    !Number.isInteger(params.sims) ||
    params.sims < 1 ||
    typeof params.policy !== 'string' ||
    typeof params.lootAttemptRatio !== 'number' ||
    !Number.isFinite(params.lootAttemptRatio) ||
    !isValidWeights(params.weights)
  ) {
    return {
      valid: false,
      stale: false,
      reason: 'INVALID_SCHEMA',
      message: 'Champ params invalide.',
    };
  }
  if (!Array.isArray(obj.entries)) {
    return {
      valid: false,
      stale: false,
      reason: 'INVALID_SCHEMA',
      message: 'Champ entries manquant ou non tabulaire.',
    };
  }

  let prevDanger = -Infinity;
  for (let i = 0; i < obj.entries.length; i += 1) {
    const entry = obj.entries[i];
    if (!isValidEntry(entry)) {
      return {
        valid: false,
        stale: false,
        reason: 'INVALID_SCHEMA',
        message: `Entrée de catalogue invalide à l'index ${i}.`,
      };
    }
    if (typeof entry.dangerScore === 'number' && Number.isFinite(entry.dangerScore)) {
      if (entry.dangerScore < prevDanger) {
        return {
          valid: false,
          stale: false,
          reason: 'INVALID_SCHEMA',
          message: `Entrées non triées par dangerScore croissant à l'index ${i}.`,
        };
      }
      prevDanger = entry.dangerScore;
    }
  }

  const expectedGeneratorVersion = options.expectedGeneratorVersion ?? GENERATOR_VERSION;
  if (obj.generatorVersion !== expectedGeneratorVersion) {
    return {
      valid: false,
      stale: true,
      reason: 'STALE_GENERATOR_VERSION',
      message: `Catalogue périmé : generatorVersion=${obj.generatorVersion} ≠ attendu ${expectedGeneratorVersion}.`,
    };
  }

  const expectedBalanceHash = options.expectedBalanceHash ?? computeBalanceHash();
  if (obj.balanceHash !== expectedBalanceHash) {
    return {
      valid: false,
      stale: true,
      reason: 'STALE_BALANCE_HASH',
      message: `Catalogue périmé : balanceHash=${obj.balanceHash} ≠ actif ${expectedBalanceHash}.`,
    };
  }

  return {
    valid: true,
    stale: false,
    reason: 'OK',
    message: 'Catalogue valide.',
  };
}

/**
 * Sérialise le catalogue en JSON compact (1 entrée par ligne dans `entries`),
 * gardant 2 000 entrées largement sous le budget de 500 Ko (~375 Ko) tout en restant lisible.
 */
export function serializeSeedCatalog(catalog: SeedCatalog): string {
  const sortedEntries = sortSeedCatalogEntries(catalog.entries);
  const header = [
    '{',
    `  "generatorVersion": ${JSON.stringify(catalog.generatorVersion)},`,
    `  "balanceHash": ${JSON.stringify(catalog.balanceHash)},`,
    `  "generatedAt": ${JSON.stringify(catalog.generatedAt)},`,
    `  "params": ${JSON.stringify(catalog.params)},`,
  ];
  if (sortedEntries.length === 0) {
    return `${header.join('\n')}\n  "entries": []\n}\n`;
  }
  const entryLines = sortedEntries.map(
    (entry, idx) => `    ${JSON.stringify(entry)}${idx < sortedEntries.length - 1 ? ',' : ''}`,
  );
  return `${header.join('\n')}\n  "entries": [\n${entryLines.join('\n')}\n  ]\n}\n`;
}

/**
 * Compte la répartition des entrées par palier (`1..ladder.length`),
 * recalculée à l'exécution depuis `dangerScore` (ou `difficultyTier` en repli si score absent).
 */
export function countEntriesByTier(
  entries: readonly SeedCatalogEntry[],
  ladder: DifficultyLadder = DEFAULT_DIFFICULTY_LADDER,
): Record<DifficultyTier, number> {
  return countEntriesByLadder(entries, ladder).byTier;
}

/** Compte la répartition des entrées par type de mission. */
export function countEntriesByMissionType(
  entries: readonly SeedCatalogEntry[],
): Record<ProceduralWinType, number> {
  const counts = Object.fromEntries(
    ALL_PROCEDURAL_WIN_TYPES.map((wt) => [wt, 0]),
  ) as Record<ProceduralWinType, number>;
  for (const e of entries) {
    counts[e.missionType] = (counts[e.missionType] ?? 0) + 1;
  }
  return counts;
}
