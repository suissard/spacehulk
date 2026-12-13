import { SQUAD_ARMOR_STORAGE_KEY } from '../game/armors';
import {
  INDIVIDUAL_ROSTER_STORAGE_KEY,
  createDefaultIndividualsState,
  parseAndMigrateIndividualsState,
  type SquadIndividualsState,
} from '../game/individuals';
import {
  VETERAN_STORAGE_KEY,
  createEmptyVeteranState,
  mergeVeteranStates,
  parseVeteranState,
  type VeteranProgressionState,
} from '../game/veterans';
import {
  PAINT_STORAGE_KEY,
  createDefaultSquadPaintConfig,
  parseSquadPaintConfig,
  type SquadPaintConfig,
} from '../paint/storage';
import {
  SQUAD_LOADOUT_STORAGE_KEY,
  parseSquadLoadoutConfig,
  type SquadLoadoutMap,
} from '../game/squad';
import {
  PROGRESSION_SCHEMA_VERSION,
  PROGRESSION_STORAGE_KEY,
  createEmptyProgression,
  parseProgression,
  type MissionCompletionRecord,
  type ProgressionData,
} from '../utils/progression';
import { PLAYED_CATALOG_SEEDS_KEY } from '../game/missionSelector';
import { SAVE_KEY } from '../utils/savegame';
import { CAMPAIGN_INDEX_KEY, UNLOCK_ALL_UI_KEY } from '../utils/preferences';

/** Collections PocketBase des données de confort. */
export type SyncKind = 'progression' | 'squad_loadout' | 'paint' | 'individuals' | 'veterans';
export const SYNC_KINDS: readonly SyncKind[] = [
  'progression',
  'squad_loadout',
  'paint',
  'individuals',
  'veterans',
];

export interface SyncPayloads {
  progression: ProgressionData;
  squad_loadout: SquadLoadoutMap | null;
  paint: SquadPaintConfig;
  individuals: SquadIndividualsState;
  veterans: VeteranProgressionState;
}

/** Contenu du champ JSON `data` côté serveur. `updatedAt` = horloge du client émetteur (ms). */
export interface SyncEnvelope<T> {
  v: 1;
  updatedAt: number;
  /** Horodatage d'une remise à zéro volontaire : empêche la fusion de données antérieures. */
  resetAt?: number;
  payload: T;
}

/** État de synchro local d'un document. */
export interface LocalDocMeta {
  /** Dernière modification locale (ms). 0 = inconnue (données antérieures à la synchro). */
  updatedAt: number;
  /** Modifié localement depuis la dernière synchro réussie. */
  dirty: boolean;
  /** Id de l'enregistrement PocketBase associé, s'il est connu. */
  recordId?: string;
  /** Dernier horodatage de remise à zéro connu pour ce document. */
  resetAt?: number;
}

export interface SyncMeta {
  /** Compte auquel les données locales ont été synchronisées pour la dernière fois. */
  userId: string | null;
  docs: Record<SyncKind, LocalDocMeta>;
}

export const SYNC_META_STORAGE_KEY = 'terranullius_sync_meta_v1';
export const SERVER_ECONOMY_CACHE_KEY = 'terranullius_economy_server_v1';
export const MISSION_RUN_STORAGE_KEY = 'terranullius_mission_run_v1';
export const PENDING_COMPLETIONS_STORAGE_KEY = 'terranullius_pending_completions_v1';
export const ECONOMY_IDEMPOTENCY_STORAGE_KEY = 'terranullius_economy_idem_v1';
export const LOCAL_ARMOR_STOCK_KEY = 'terranullius_armor_stock_v1';

/**
 * Clés `localStorage` liées à la session d'un compte, purgées à la déconnexion (`logout`)
 * pour empêcher toute fuite inter-comptes sur un appareil partagé :
 * - progression, dotations d'équipe, armures d'équipe, vivier d'individus, peinture ;
 * - préférence de dévoilement complet de l'interface (`terranullius_unlock_all_ui_v1`) ;
 * - cache économie serveur, stock local d'armures et jeton de contrat actif ;
 * - partie en cours et métadonnées de synchronisation.
 *
 * Clés volontairement conservées (propres à l'appareil, indépendantes du compte) :
 * - préférences UI (`terranullius_ai_speed_v1`, `terranullius_timer_seconds_v1`,
 *   `terranullius_timer_enabled_v1`, `terranullius_clean_mode_v1`,
 *   `terranullius_campaign_curve_v1`, `terranullius_difficulty_ladder_v1`,
 *   `terranullius_audio_enabled_v1`) ;
 * - indicateur d'onboarding vu (`terranullius_onboarding_seen_v1`) ;
 * - économie locale hors ligne (`terranullius_economy_v1`) ;
 * - stock de ressources par rareté (`terranullius_resources_v1`) et modèles d'équipement
 *   (`terranullius_squad_presets_v1`) : pas encore synchronisés avec le compte, donc gardés
 *   sur l'appareil pour ne pas être perdus à la déconnexion.
 */
export const SESSION_STORAGE_KEYS: readonly string[] = [
  PROGRESSION_STORAGE_KEY,
  SQUAD_LOADOUT_STORAGE_KEY,
  SQUAD_ARMOR_STORAGE_KEY,
  INDIVIDUAL_ROSTER_STORAGE_KEY,
  VETERAN_STORAGE_KEY,
  LOCAL_ARMOR_STOCK_KEY,
  PAINT_STORAGE_KEY,
  SERVER_ECONOMY_CACHE_KEY,
  MISSION_RUN_STORAGE_KEY,
  PENDING_COMPLETIONS_STORAGE_KEY,
  ECONOMY_IDEMPOTENCY_STORAGE_KEY,
  SAVE_KEY,
  SYNC_META_STORAGE_KEY,
  UNLOCK_ALL_UI_KEY,
  PLAYED_CATALOG_SEEDS_KEY,
  CAMPAIGN_INDEX_KEY,
];

/** Purge les clés locales liées au compte lors de la déconnexion, sans toucher aux préférences UI. */
export function purgeSessionStorage(
  storage: Pick<Storage, 'removeItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null,
): void {
  if (!storage) return;
  for (const key of SESSION_STORAGE_KEYS) {
    try {
      storage.removeItem(key);
    } catch {
      // stockage indisponible (navigation privée / quota)
    }
  }
}

/** Retourne la valeur propre par défaut pour un document synchronisé. */
export function createDefaultPayload<K extends SyncKind>(kind: K): SyncPayloads[K] {
  switch (kind) {
    case 'progression':
      return createEmptyProgression() as SyncPayloads[K];
    case 'paint':
      return createDefaultSquadPaintConfig() as SyncPayloads[K];
    case 'individuals':
      return createDefaultIndividualsState() as SyncPayloads[K];
    case 'veterans':
      return createEmptyVeteranState() as SyncPayloads[K];
    default:
      return null as SyncPayloads[K];
  }
}

export function createDefaultSyncMeta(): SyncMeta {
  // Données locales préexistantes : jamais synchronisées, date inconnue.
  // `dirty` = true pour qu'elles soient envoyées si le serveur n'a rien,
  // `updatedAt` = 0 pour qu'une version serveur existante l'emporte.
  const doc = (): LocalDocMeta => ({ updatedAt: 0, dirty: true });
  return {
    userId: null,
    docs: {
      progression: doc(),
      squad_loadout: doc(),
      paint: doc(),
      individuals: doc(),
      veterans: doc(),
    },
  };
}

export function parseSyncMeta(raw: string | null): SyncMeta {
  const fallback = createDefaultSyncMeta();
  if (!raw) return fallback;
  try {
    const obj = JSON.parse(raw) as Partial<SyncMeta> | null;
    if (!obj || typeof obj !== 'object') return fallback;
    const docs = { ...fallback.docs };
    for (const kind of SYNC_KINDS) {
      const d = obj.docs?.[kind];
      if (d && typeof d === 'object') {
        docs[kind] = {
          updatedAt: Number.isFinite(d.updatedAt) ? Number(d.updatedAt) : 0,
          dirty: Boolean(d.dirty),
          recordId: typeof d.recordId === 'string' ? d.recordId : undefined,
          ...(typeof d.resetAt === 'number' && Number.isFinite(d.resetAt) && d.resetAt > 0
            ? { resetAt: Number(d.resetAt) }
            : {}),
        };
      }
    }
    return { userId: typeof obj.userId === 'string' ? obj.userId : null, docs };
  } catch {
    return fallback;
  }
}

/** Valide et assainit un payload reçu du serveur avec les parseurs existants. */
export function sanitizePayload<K extends SyncKind>(kind: K, payload: unknown): SyncPayloads[K] {
  switch (kind) {
    case 'progression':
      return parseProgression(JSON.stringify(payload ?? null)) as SyncPayloads[K];
    case 'paint':
      return parseSquadPaintConfig(JSON.stringify(payload ?? null)) as SyncPayloads[K];
    case 'individuals':
      return parseAndMigrateIndividualsState(payload) as SyncPayloads[K];
    case 'veterans':
      return parseVeteranState(payload) as SyncPayloads[K];
    default:
      return parseSquadLoadoutConfig(payload) as SyncPayloads[K];
  }
}

export function parseEnvelope<K extends SyncKind>(
  kind: K,
  data: unknown,
): SyncEnvelope<SyncPayloads[K]> | null {
  if (!data || typeof data !== 'object') return null;
  const env = data as Partial<SyncEnvelope<unknown>>;
  if (env.v !== 1 || !Number.isFinite(env.updatedAt)) return null;
  return {
    v: 1,
    updatedAt: Number(env.updatedAt),
    ...(typeof env.resetAt === 'number' && Number.isFinite(env.resetAt) && env.resetAt > 0
      ? { resetAt: Number(env.resetAt) }
      : {}),
    payload: sanitizePayload(kind, env.payload),
  };
}

function laterIso(a: string, b: string): string {
  return Date.parse(b) > Date.parse(a) ? b : a;
}

function mergeRecord(
  a: MissionCompletionRecord,
  b: MissionCompletionRecord,
): MissionCompletionRecord {
  const bestTurns =
    a.bestTurns === 0
      ? b.bestTurns
      : b.bestTurns === 0
        ? a.bestTurns
        : Math.min(a.bestTurns, b.bestTurns);
  return {
    missionKey: a.missionKey,
    missionNumber: a.missionNumber ?? b.missionNumber,
    bestTurns,
    bestKills: Math.max(a.bestKills, b.bestKills),
    bestSalvagersAlive: Math.max(a.bestSalvagersAlive, b.bestSalvagersAlive),
    // Max et non somme : une même victoire peut être vue des deux côtés à chaque synchro.
    completions: Math.max(a.completions, b.completions),
    lastCompletedAt: laterIso(a.lastCompletedAt, b.lastCompletedAt),
  };
}

/** Fusion sans perte de deux progressions (union des missions, meilleurs scores). */
export function mergeProgression(a: ProgressionData, b: ProgressionData): ProgressionData {
  const completed: Record<string, MissionCompletionRecord> = { ...a.completed };
  for (const [key, rec] of Object.entries(b.completed)) {
    const mine = completed[key];
    completed[key] = mine ? mergeRecord(mine, rec) : rec;
  }
  return { version: PROGRESSION_SCHEMA_VERSION, completed };
}

function stableEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export interface Resolution<T> {
  /** Valeur à appliquer localement. */
  value: T;
  /** Valeur différente de celle du serveur : il faut l'envoyer. */
  push: boolean;
  /** Valeur différente de la valeur locale : il faut l'appliquer au jeu. */
  changedLocally: boolean;
  updatedAt: number;
  /** Horodatage de remise à zéro à propager si présent. */
  resetAt?: number;
}

/**
 * Décide quelle version garder pour un document.
 * - Données locales d'un autre compte (`!sameOwner`) : jamais de fusion ni d'envoi ;
 *   si le serveur a un document, il l'emporte ; s'il n'a rien, on réinitialise sur
 *   les valeurs par défaut sans pousser les données locales de l'ancien compte.
 * - Pas de version serveur (même compte ou premier lien local) : on garde le local et on l'envoie.
 * - Progression : fusion sans perte.
 * - Escouade/peinture : dernière modification gagnante (si le local a été modifié depuis la synchro).
 */
export function resolveDoc<K extends SyncKind>(
  kind: K,
  local: SyncPayloads[K],
  localMeta: LocalDocMeta,
  remote: SyncEnvelope<SyncPayloads[K]> | null,
  sameOwner: boolean,
): Resolution<SyncPayloads[K]> {
  if (!sameOwner) {
    if (!remote) {
      const fallback = createDefaultPayload(kind);
      return {
        value: fallback,
        push: false,
        changedLocally: !stableEqual(local, fallback),
        updatedAt: 0,
      };
    }
    return {
      value: remote.payload,
      push: false,
      changedLocally: !stableEqual(local, remote.payload),
      updatedAt: remote.updatedAt,
    };
  }
  if (!remote) {
    return {
      value: local,
      push: true,
      changedLocally: false,
      updatedAt: localMeta.updatedAt || Date.now(),
      ...(localMeta.resetAt ? { resetAt: localMeta.resetAt } : {}),
    };
  }
  const localResetAt = localMeta.resetAt ?? 0;
  const remoteResetAt = remote.resetAt ?? 0;
  // Pierre tombale de remise à zéro : une remise à zéro plus récente écrase les données
  // antérieures au lieu de les fusionner (empêche toute résurrection par un appareil en retard).
  if (remoteResetAt > localResetAt && localMeta.updatedAt <= remoteResetAt) {
    return {
      value: remote.payload,
      push: false,
      changedLocally: !stableEqual(local, remote.payload),
      updatedAt: remote.updatedAt,
      resetAt: remoteResetAt,
    };
  }
  if (localResetAt > remoteResetAt && remote.updatedAt <= localResetAt) {
    return {
      value: local,
      push: true,
      changedLocally: false,
      updatedAt: Math.max(localMeta.updatedAt, localResetAt),
      resetAt: localResetAt,
    };
  }
  const preservedResetAt = Math.max(localResetAt, remoteResetAt) || undefined;
  if (kind === 'progression') {
    const merged = mergeProgression(
      local as ProgressionData,
      remote.payload as ProgressionData,
    ) as SyncPayloads[K];
    const push = !stableEqual(merged, remote.payload);
    return {
      value: merged,
      push,
      changedLocally: !stableEqual(merged, local),
      updatedAt: push ? Date.now() : remote.updatedAt,
      ...(preservedResetAt ? { resetAt: preservedResetAt } : {}),
    };
  }
  if (kind === 'veterans') {
    const merged = mergeVeteranStates(
      local as VeteranProgressionState,
      remote.payload as VeteranProgressionState,
    ) as SyncPayloads[K];
    const push = !stableEqual(merged, remote.payload);
    return {
      value: merged,
      push,
      changedLocally: !stableEqual(merged, local),
      updatedAt: push ? Date.now() : remote.updatedAt,
      ...(preservedResetAt ? { resetAt: preservedResetAt } : {}),
    };
  }
  if (localMeta.dirty && localMeta.updatedAt > remote.updatedAt) {
    return {
      value: local,
      push: !stableEqual(local, remote.payload),
      changedLocally: false,
      updatedAt: localMeta.updatedAt,
      ...(preservedResetAt ? { resetAt: preservedResetAt } : {}),
    };
  }
  return {
    value: remote.payload,
    push: false,
    changedLocally: !stableEqual(local, remote.payload),
    updatedAt: remote.updatedAt,
    ...(preservedResetAt ? { resetAt: preservedResetAt } : {}),
  };
}
