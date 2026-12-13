import { clearProgressionStats, createEmptyProgression, type ProgressionData } from '../domain/progression';
import { SQUAD_ARMOR_STORAGE_KEY, type SquadArmorMap } from '../game/armors';
import {
  createDefaultIndividualsState,
  type SquadIndividualsState,
} from '../game/individuals';
import { PLAYED_CATALOG_SEEDS_KEY, loadPlayedCatalogSeeds } from '../game/missionSelector';
import {
  RESOURCE_STORAGE_KEY,
  type ResourceState,
} from '../game/resources';
import { ECONOMY_STORAGE_KEY, type EconomyData } from '../game/shop';
import type { SquadLoadoutMap } from '../game/squad';
import { SQUAD_PRESETS_STORAGE_KEY, type SquadPreset } from '../game/squadPresets';
import { createEmptyVeteranState, type VeteranProgressionState } from '../game/veterans';
import { createDefaultSquadPaintConfig, type SquadPaintConfig } from '../paint/storage';
import {
  CAMPAIGN_INDEX_KEY,
  CAMPAIGN_CURVE_CONFIG_KEY,
  DIFFICULTY_LADDER_KEY,
  UNLOCK_ALL_UI_KEY,
  USE_SEED_CATALOG_KEY,
} from '../utils/preferences';
import { SAVE_KEY } from '../utils/savegame';
import { AUDIO_ENABLED_STORAGE_KEY, ONBOARDING_STORAGE_KEY } from '../storage/uiStorage';
import {
  ECONOMY_IDEMPOTENCY_STORAGE_KEY,
  LOCAL_ARMOR_STOCK_KEY,
  MISSION_RUN_STORAGE_KEY,
  PENDING_COMPLETIONS_STORAGE_KEY,
  type SyncPayloads,
} from './syncMerge';

export type ResetDomain = 'progression' | 'economy' | 'squad' | 'stats';

export const ALL_RESET_DOMAINS: readonly ResetDomain[] = [
  'progression',
  'economy',
  'squad',
  'stats',
];

export const RESET_CONFIRMATION_WORD = 'EFFACER' as const;

export interface ResetDomainDescriptor {
  readonly id: ResetDomain;
  readonly label: string;
  readonly summary: string;
  readonly details: string;
}

export const RESET_DOMAIN_DESCRIPTORS: readonly ResetDomainDescriptor[] = [
  {
    id: 'progression',
    label: 'Progression',
    summary: 'Jalons, déblocages d’équipement, contrats déjà joués, index de campagne.',
    details:
      'Efface les contrats complétés, la formation validée, la liste des seeds jouées, l’index de campagne, la partie en cours et les courses validées côté serveur.',
  },
  {
    id: 'economy',
    label: 'Économie',
    summary: 'Argent (portefeuille), stock/approvisionnements, inventaire, ressources.',
    details:
      'Remet le solde à 0 ¤, vide le stock d’armures et de dotations, l’inventaire de l’Atelier et les ressources extraites (local + serveur).',
  },
  {
    id: 'squad',
    label: 'Escouade',
    summary: 'Effectif, vétérans, modèles (presets), individus et leur historique.',
    details:
      'Réinitialise les armes, armures, noms, livrées d’escouade, le vivier de recrues, le niveau de vétérans et les modèles enregistrés.',
  },
  {
    id: 'stats',
    label: 'Statistiques',
    summary: 'Compteurs de parties, records et crédits cumulés.',
    details:
      'Efface les records (meilleurs tours, éliminations, survivants), les compteurs de victoires, le compteur de missions vétérans et le total de crédits cumulés, tout en conservant les déblocages.',
  },
] as const;

/** Clés d'interface et préférences que la remise à zéro ne doit JAMAIS modifier. */
export const PRESERVED_PREFERENCE_KEYS: readonly string[] = [
  'terranullius_ai_speed_v1',
  'terranullius_timer_seconds_v1',
  'terranullius_timer_enabled_v1',
  'terranullius_clean_mode_v1',
  AUDIO_ENABLED_STORAGE_KEY,
  UNLOCK_ALL_UI_KEY,
  USE_SEED_CATALOG_KEY,
  CAMPAIGN_CURVE_CONFIG_KEY,
  DIFFICULTY_LADDER_KEY,
  ONBOARDING_STORAGE_KEY,
];

export function isResetConfirmationValid(raw: string): boolean {
  return raw.trim() === RESET_CONFIRMATION_WORD;
}

export function normalizeResetDomains(domains: readonly ResetDomain[]): ResetDomain[] {
  const unique: ResetDomain[] = [];
  for (const d of ALL_RESET_DOMAINS) {
    if (domains.includes(d)) unique.push(d);
  }
  return unique;
}

/** Calcule les documents de confort (`SYNC_KINDS`) à écraser selon les domaines cochés. */
export function buildResetSyncPatches(
  domains: readonly ResetDomain[],
  current: Pick<SyncPayloads, 'progression' | 'veterans'>,
): Partial<SyncPayloads> {
  const set = new Set<ResetDomain>(domains);
  const patches: Partial<SyncPayloads> = {};

  if (set.has('progression')) {
    patches.progression = createEmptyProgression();
  } else if (set.has('stats')) {
    patches.progression = clearProgressionStats(current.progression);
  }

  if (set.has('squad')) {
    patches.squad_loadout = null;
    patches.paint = createDefaultSquadPaintConfig();
    patches.individuals = createDefaultIndividualsState();
    patches.veterans = createEmptyVeteranState();
  } else if (set.has('stats')) {
    patches.veterans = {
      ...current.veterans,
      missionsRecorded: 0,
    };
  }

  return patches;
}

export function needsServerEconomyReset(domains: readonly ResetDomain[]): boolean {
  return (
    domains.includes('progression') ||
    domains.includes('economy') ||
    domains.includes('stats')
  );
}

export interface GranularResetStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface ExecuteGranularResetParams {
  domains: readonly ResetDomain[];
  confirmation: string;
  /** Vrai si le joueur est connecté à un compte PocketBase. */
  isConnected: boolean;
  /** Vrai si le serveur PocketBase est joignable (ignoré si `!isConnected`). */
  isServerReachable: boolean;
  current: Pick<SyncPayloads, 'progression' | 'veterans'>;
  now?: () => number;
  storage?: GranularResetStorageLike | null;
  /** Appelle `/api/economy/reset` côté PocketBase (requis si connecté et économie/progression/stats cochés). */
  resetServerEconomy?: (
    domains: readonly ResetDomain[],
  ) => Promise<{ ok: boolean; message?: string }>;
  /** Pousse les documents de confort réinitialisés (avec `resetAt`) puis les applique localement. */
  commitResetDocs: (
    patches: Partial<SyncPayloads>,
    resetAt: number,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  /** Applique les effets locaux hors `SYNC_KINDS` après succès serveur. */
  applyLocalEffects: {
    clearCampaignIndex: () => void;
    clearSquadArmors: () => void;
    resetResourceState: () => void;
    resetCombatDataReport: () => void;
    resetLocalEconomyDomains: (domains: readonly ResetDomain[]) => void;
  };
}

export type GranularResetResult =
  | { ok: true; resetDomains: ResetDomain[]; resetAt: number }
  | { ok: false; message: string };

function safeRemove(storage: GranularResetStorageLike | null | undefined, key: string): void {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // stockage indisponible
  }
}

/**
 * Exécute une remise à zéro granulaire cohérente local + PocketBase.
 *
 * Garantie anti-résurrection & anti-divergence :
 * 1. Si connecté mais serveur injoignable : échoue immédiatement sans modifier aucune donnée locale.
 * 2. Si connecté : exécute d'abord les mutations serveur (`/api/economy/reset` + `commitResetDocs`
 *    avec horodatage `resetAt`) ; en cas d'échec, aucune donnée locale n'est effacée.
 * 3. N'efface que les domaines demandés et ne touche jamais aux préférences UI ni au catalogue.
 */
export async function executeGranularReset(
  params: ExecuteGranularResetParams,
): Promise<GranularResetResult> {
  const domains = normalizeResetDomains(params.domains);
  if (domains.length === 0) {
    return { ok: false, message: 'Sélectionnez au moins un domaine à effacer.' };
  }
  if (!isResetConfirmationValid(params.confirmation)) {
    return {
      ok: false,
      message: `Saisissez exactement « ${RESET_CONFIRMATION_WORD} » pour confirmer.`,
    };
  }

  if (params.isConnected && !params.isServerReachable) {
    return {
      ok: false,
      message:
        'Serveur injoignable : remise à zéro impossible hors ligne. Vos données locales n’ont pas été modifiées.',
    };
  }

  const resetAt = (params.now ?? Date.now)();
  const syncPatches = buildResetSyncPatches(domains, params.current);
  const hasSyncPatches = Object.keys(syncPatches).length > 0;
  const requiresServerEconomy = params.isConnected && needsServerEconomyReset(domains);

  // Étape 1 : mutations serveur autoritaires (portefeuille, inventaire, stocks, mission_runs)
  if (requiresServerEconomy) {
    if (!params.resetServerEconomy) {
      return {
        ok: false,
        message: 'Serveur injoignable : endpoint de remise à zéro indisponible.',
      };
    }
    const ecoRes = await params.resetServerEconomy(domains);
    if (!ecoRes.ok) {
      return {
        ok: false,
        message:
          ecoRes.message ||
          'Serveur injoignable : remise à zéro annulée sans modifier les données locales.',
      };
    }
  }

  // Étape 2 : documents de confort synchronisés (avec pierre tombale `resetAt`)
  if (hasSyncPatches) {
    const syncRes = await params.commitResetDocs(syncPatches, resetAt);
    if (!syncRes.ok) {
      return {
        ok: false,
        message: syncRes.message,
      };
    }
  }

  // Étape 3 : nettoyage local strictement limité aux domaines sélectionnés
  const storage =
    params.storage !== undefined
      ? params.storage
      : typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : null;

  if (domains.includes('progression')) {
    safeRemove(storage, PLAYED_CATALOG_SEEDS_KEY);
    safeRemove(storage, CAMPAIGN_INDEX_KEY);
    safeRemove(storage, SAVE_KEY);
    safeRemove(storage, MISSION_RUN_STORAGE_KEY);
    safeRemove(storage, PENDING_COMPLETIONS_STORAGE_KEY);
    params.applyLocalEffects.clearCampaignIndex();
  }

  if (domains.includes('economy')) {
    safeRemove(storage, ECONOMY_STORAGE_KEY);
    safeRemove(storage, LOCAL_ARMOR_STOCK_KEY);
    safeRemove(storage, RESOURCE_STORAGE_KEY);
    safeRemove(storage, ECONOMY_IDEMPOTENCY_STORAGE_KEY);
    params.applyLocalEffects.resetResourceState();
  }

  if (domains.includes('squad')) {
    safeRemove(storage, SQUAD_ARMOR_STORAGE_KEY);
    safeRemove(storage, SQUAD_PRESETS_STORAGE_KEY);
    params.applyLocalEffects.clearSquadArmors();
    params.applyLocalEffects.resetCombatDataReport();
  }

  if (!params.isConnected) {
    params.applyLocalEffects.resetLocalEconomyDomains(domains);
  }

  return { ok: true, resetDomains: domains, resetAt };
}

export interface PlayerBackupSnapshot {
  schema: 'terra-nullius-backup';
  version: 1;
  exportedAt: string;
  progression: ProgressionData;
  campaignIndex: number | null;
  playedCatalogSeeds: number[];
  economy: EconomyData;
  resources: ResourceState;
  squad: {
    loadouts: SquadLoadoutMap | null;
    armors: SquadArmorMap | null;
    paint: SquadPaintConfig;
    individuals: SquadIndividualsState;
    veterans: VeteranProgressionState;
    presets: SquadPreset[];
  };
}

export function buildPlayerBackupSnapshot(input: {
  progression: ProgressionData;
  campaignIndex: number | null;
  economy: EconomyData;
  resources: ResourceState;
  squadLoadouts: SquadLoadoutMap | null;
  squadArmors: SquadArmorMap | null;
  paintConfig: SquadPaintConfig;
  individualsState: SquadIndividualsState;
  veteranState: VeteranProgressionState;
  presets: SquadPreset[];
  storage?: Pick<Storage, 'getItem'> | null;
  nowIso?: string;
}): PlayerBackupSnapshot {
  const storage =
    input.storage !== undefined
      ? input.storage
      : typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : null;
  return {
    schema: 'terra-nullius-backup',
    version: 1,
    exportedAt: input.nowIso ?? new Date().toISOString(),
    progression: input.progression,
    campaignIndex: input.campaignIndex,
    playedCatalogSeeds: loadPlayedCatalogSeeds(storage),
    economy: input.economy,
    resources: input.resources,
    squad: {
      loadouts: input.squadLoadouts,
      armors: input.squadArmors,
      paint: input.paintConfig,
      individuals: input.individualsState,
      veterans: input.veteranState,
      presets: input.presets,
    },
  };
}

export function serializePlayerBackup(snapshot: PlayerBackupSnapshot): string {
  return JSON.stringify(snapshot, null, 2);
}
