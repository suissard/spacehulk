/**
 * Sélecteur de contrats côté client (`MissionSelector`, Jalon 5).
 *
 * - Filtre `seed_catalog.json` selon le palier visé (ou la progression du joueur).
 * - Exclut les seeds déjà jouées (persistées en stockage local).
 * - Reconstruit la carte à la volée via `getProceduralMission(seed)` sans stocker de géométrie.
 * - Se rabat systématiquement sur `getProceduralMission` si le catalogue est absent,
 *   invalide, périmé (`balanceHash` / `generatorVersion` différent) ou épuisé.
 */
import { computeBalanceHash } from './balanceHash';
import {
  DEFAULT_DIFFICULTY_LADDER,
  resolveEntryTier,
  sanitizeDifficultyLadder,
  type DifficultyLadder,
} from './difficultyLadder';
import { GENERATOR_VERSION, type ProceduralWinType } from './generator';
import { getProceduralMission } from './missions';
import type { SeededRng } from './rng';
import {
  validateSeedCatalog,
  type CatalogValidationReason,
  type CatalogValidationResult,
  type DifficultyTier,
  type SeedCatalog,
  type SeedCatalogEntry,
} from './seedCatalog';
import type { MissionDef } from './types';

export const PLAYED_CATALOG_SEEDS_KEY = 'terranullius_played_catalog_seeds_v1';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function loadPlayedCatalogSeeds(
  storage: Pick<Storage, 'getItem'> | null | undefined = null,
  storageKey = PLAYED_CATALOG_SEEDS_KEY,
): number[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: number[] = [];
    const seen = new Set<number>();
    for (const item of parsed) {
      if (typeof item === 'number' && Number.isInteger(item) && item >= 1 && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function savePlayedCatalogSeeds(
  seeds: Iterable<number>,
  storage: Pick<Storage, 'setItem'> | null | undefined = null,
  storageKey = PLAYED_CATALOG_SEEDS_KEY,
): boolean {
  if (!storage) return false;
  try {
    const unique = Array.from(
      new Set(
        Array.from(seeds).filter((s) => typeof s === 'number' && Number.isInteger(s) && s >= 1),
      ),
    ).sort((a, b) => a - b);
    storage.setItem(storageKey, JSON.stringify(unique));
    return true;
  } catch {
    return false;
  }
}

/**
 * Convertit le nombre de contrats déjà complétés par le joueur en palier de difficulté cible (`1..5`),
 * aligné sur `computeDifficultyProfile`.
 */
export function resolveTierFromProgression(completedContractsCount: number): DifficultyTier {
  const n = Math.max(0, Math.floor(completedContractsCount));
  if (n < 3) return 1;
  if (n < 8) return 2;
  if (n < 18) return 3;
  if (n < 34) return 4;
  return 5;
}

function pickUnplayedFallbackSeed(startSeed: number, excluded: ReadonlySet<number>): number {
  let candidate = Math.max(1, Math.floor(startSeed));
  const maxProbe = candidate + 10_000;
  while (excluded.has(candidate) && candidate < maxProbe) {
    candidate += 1;
  }
  return candidate;
}

export interface MissionSelectorOptions {
  catalog?: SeedCatalog | unknown | null;
  storage?: StorageLike | null;
  storageKey?: string;
  initialPlayedSeeds?: Iterable<number>;
  expectedBalanceHash?: string;
  expectedGeneratorVersion?: string;
  ladder?: DifficultyLadder | null;
}

export interface SelectMissionOptions {
  /** Palier de dangerosité visé (`1..ladder.length`). Si omis, déduit de `completedContractsCount`. */
  targetTier?: DifficultyTier;
  /** Nombre de contrats déjà complétés par le joueur (défaut `0`). */
  completedContractsCount?: number;
  /** Filtre optionnel sur le type de mission. */
  missionType?: ProceduralWinType;
  /** Graine explicite de repli si le catalogue est indisponible ou épuisé. */
  fallbackSeed?: number;
  /** Seeds supplémentaires à exclure (ex. contrats déjà validés dans la progression). */
  extraExcludedSeeds?: Iterable<number>;
  /** Autorise le repli vers le palier voisin le plus proche si le palier cible est épuisé (défaut `true`). */
  allowAdjacentTier?: boolean;
  /** PRNG optionnel pour choisir aléatoirement parmi les entrées éligibles du palier. */
  rng?: SeededRng;
  /** Échelle de difficulté courante pour recalculer les paliers à l'exécution. */
  ladder?: DifficultyLadder | null;
}

export interface MissionSelectionResult {
  source: 'catalog' | 'fallback';
  mission: MissionDef;
  entry: SeedCatalogEntry | null;
  targetTier: DifficultyTier;
  resolvedTier: DifficultyTier | null;
  fallbackReason: CatalogValidationReason | 'NO_MATCHING_ENTRY' | null;
}

export class MissionSelector {
  private catalog: unknown | null;
  private readonly storage: StorageLike | null;
  private readonly storageKey: string;
  private readonly expectedBalanceHash: string;
  private readonly expectedGeneratorVersion: string;
  private readonly defaultLadder: DifficultyLadder;
  private playedSeeds: Set<number>;

  constructor(options: MissionSelectorOptions = {}) {
    this.catalog = options.catalog ?? null;
    this.storage = options.storage ?? null;
    this.storageKey = options.storageKey ?? PLAYED_CATALOG_SEEDS_KEY;
    this.expectedBalanceHash = options.expectedBalanceHash ?? computeBalanceHash();
    this.expectedGeneratorVersion = options.expectedGeneratorVersion ?? GENERATOR_VERSION;
    this.defaultLadder = options.ladder
      ? sanitizeDifficultyLadder(options.ladder)
      : DEFAULT_DIFFICULTY_LADDER;
    const stored = loadPlayedCatalogSeeds(this.storage, this.storageKey);
    this.playedSeeds = new Set<number>(stored);
    if (options.initialPlayedSeeds) {
      for (const s of options.initialPlayedSeeds) {
        if (typeof s === 'number' && Number.isInteger(s) && s >= 1) {
          this.playedSeeds.add(s);
        }
      }
    }
  }

  getStatus(): CatalogValidationResult {
    return validateSeedCatalog(this.catalog, {
      expectedBalanceHash: this.expectedBalanceHash,
      expectedGeneratorVersion: this.expectedGeneratorVersion,
    });
  }

  isCatalogAvailable(): boolean {
    return this.getStatus().valid;
  }

  setCatalog(catalog: SeedCatalog | unknown | null): CatalogValidationResult {
    this.catalog = catalog;
    return this.getStatus();
  }

  getPlayedSeeds(): number[] {
    return Array.from(this.playedSeeds).sort((a, b) => a - b);
  }

  isSeedPlayed(seed: number): boolean {
    return this.playedSeeds.has(seed);
  }

  markSeedPlayed(seed: number): number[] {
    const normalized = Math.floor(seed);
    if (Number.isInteger(normalized) && normalized >= 1) {
      this.playedSeeds.add(normalized);
      savePlayedCatalogSeeds(this.playedSeeds, this.storage, this.storageKey);
    }
    return this.getPlayedSeeds();
  }

  resetPlayedSeeds(): void {
    this.playedSeeds.clear();
    if (this.storage) {
      try {
        this.storage.removeItem(this.storageKey);
      } catch {
        // Stockage indisponible : ignoré sans crash.
      }
    }
  }

  listAvailableEntries(
    options: {
      targetTier?: DifficultyTier;
      missionType?: ProceduralWinType;
      excludePlayed?: boolean;
      extraExcludedSeeds?: Iterable<number>;
      ladder?: DifficultyLadder | null;
    } = {},
  ): SeedCatalogEntry[] {
    const status = this.getStatus();
    if (!status.valid) return [];
    const cat = this.catalog as SeedCatalog;
    const activeLadder = options.ladder ? sanitizeDifficultyLadder(options.ladder) : this.defaultLadder;
    const excludePlayed = options.excludePlayed ?? true;
    const excluded = new Set<number>(excludePlayed ? this.playedSeeds : []);
    if (options.extraExcludedSeeds) {
      for (const s of options.extraExcludedSeeds) excluded.add(s);
    }

    return cat.entries.filter((entry) => {
      if (excluded.has(entry.seed)) return false;
      if (options.targetTier !== undefined) {
        const resolved = resolveEntryTier(entry, activeLadder);
        if (!resolved || resolved.tier !== options.targetTier) return false;
      }
      if (options.missionType !== undefined && entry.missionType !== options.missionType) {
        return false;
      }
      return true;
    });
  }

  /**
   * Sélectionne une entrée du catalogue pour le palier visé en excluant les seeds déjà jouées
   * et reconstruit la carte à la volée via `getProceduralMission(seed)`.
   * Si le catalogue est absent, invalide, périmé ou épuisé, se rabat sur `getProceduralMission`.
   */
  selectMission(options: SelectMissionOptions = {}): MissionSelectionResult {
    const activeLadder = options.ladder ? sanitizeDifficultyLadder(options.ladder) : this.defaultLadder;
    const rawTarget =
      options.targetTier ?? resolveTierFromProgression(options.completedContractsCount ?? 0);
    const targetTier = Math.max(1, Math.min(activeLadder.length, rawTarget));
    const excluded = new Set<number>(this.playedSeeds);
    if (options.extraExcludedSeeds) {
      for (const s of options.extraExcludedSeeds) excluded.add(s);
    }

    const status = this.getStatus();
    if (!status.valid) {
      const fallbackSeed =
        options.fallbackSeed ??
        pickUnplayedFallbackSeed((options.completedContractsCount ?? 0) + 1, excluded);
      return {
        source: 'fallback',
        mission: getProceduralMission(fallbackSeed),
        entry: null,
        targetTier,
        resolvedTier: null,
        fallbackReason: status.reason,
      };
    }

    const allowAdjacent = options.allowAdjacentTier ?? true;
    const allTiers = Array.from({ length: activeLadder.length }, (_, idx) => idx + 1);
    const tiersToTry: DifficultyTier[] = allowAdjacent
      ? allTiers.sort(
          (a, b) => Math.abs(a - targetTier) - Math.abs(b - targetTier) || a - b,
        )
      : [targetTier];

    for (const tier of tiersToTry) {
      const candidates = this.listAvailableEntries({
        targetTier: tier,
        missionType: options.missionType,
        excludePlayed: true,
        extraExcludedSeeds: options.extraExcludedSeeds,
        ladder: activeLadder,
      });
      if (candidates.length === 0) continue;
      const chosen = options.rng ? options.rng.pick(candidates) : candidates[0];
      const resolvedTier = resolveEntryTier(chosen, activeLadder)?.tier ?? tier;
      return {
        source: 'catalog',
        mission: getProceduralMission(chosen.seed),
        entry: chosen,
        targetTier,
        resolvedTier,
        fallbackReason: null,
      };
    }

    const fallbackSeed =
      options.fallbackSeed ??
      pickUnplayedFallbackSeed((options.completedContractsCount ?? 0) + 1, excluded);
    return {
      source: 'fallback',
      mission: getProceduralMission(fallbackSeed),
      entry: null,
      targetTier,
      resolvedTier: null,
      fallbackReason: 'NO_MATCHING_ENTRY',
    };
  }
}
