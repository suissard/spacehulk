import { parseSquadPaintConfig, type SquadPaintConfig } from '../paint/storage';
import { parseSquadLoadoutConfig, type SquadLoadoutMap } from '../game/squad';
import {
  PROGRESSION_SCHEMA_VERSION,
  parseProgression,
  type MissionCompletionRecord,
  type ProgressionData,
} from '../utils/progression';

/** Collections PocketBase des données de confort (phase 1). */
export type SyncKind = 'progression' | 'squad_loadout' | 'paint';
export const SYNC_KINDS: readonly SyncKind[] = ['progression', 'squad_loadout', 'paint'];

export interface SyncPayloads {
  progression: ProgressionData;
  squad_loadout: SquadLoadoutMap | null;
  paint: SquadPaintConfig;
}

/** Contenu du champ JSON `data` côté serveur. `updatedAt` = horloge du client émetteur (ms). */
export interface SyncEnvelope<T> {
  v: 1;
  updatedAt: number;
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
}

export interface SyncMeta {
  /** Compte auquel les données locales ont été synchronisées pour la dernière fois. */
  userId: string | null;
  docs: Record<SyncKind, LocalDocMeta>;
}

export const SYNC_META_STORAGE_KEY = 'spacehulk_sync_meta_v1';

export function createDefaultSyncMeta(): SyncMeta {
  // Données locales préexistantes : jamais synchronisées, date inconnue.
  // `dirty` = true pour qu'elles soient envoyées si le serveur n'a rien,
  // `updatedAt` = 0 pour qu'une version serveur existante l'emporte.
  const doc = (): LocalDocMeta => ({ updatedAt: 0, dirty: true });
  return { userId: null, docs: { progression: doc(), squad_loadout: doc(), paint: doc() } };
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
  return { v: 1, updatedAt: Number(env.updatedAt), payload: sanitizePayload(kind, env.payload) };
}

function laterIso(a: string, b: string): string {
  return Date.parse(b) > Date.parse(a) ? b : a;
}

function mergeRecord(
  a: MissionCompletionRecord,
  b: MissionCompletionRecord,
): MissionCompletionRecord {
  return {
    missionKey: a.missionKey,
    missionNumber: a.missionNumber ?? b.missionNumber,
    bestTurns: Math.min(a.bestTurns, b.bestTurns),
    bestKills: Math.max(a.bestKills, b.bestKills),
    bestMarinesAlive: Math.max(a.bestMarinesAlive, b.bestMarinesAlive),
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
}

/**
 * Décide quelle version garder pour un document.
 * - Pas de version serveur : on garde le local et on l'envoie.
 * - Données locales d'un autre compte : le serveur l'emporte, sans fusion.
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
  if (!remote) {
    return {
      value: local,
      push: true,
      changedLocally: false,
      updatedAt: localMeta.updatedAt || Date.now(),
    };
  }
  if (!sameOwner) {
    return {
      value: remote.payload,
      push: false,
      changedLocally: !stableEqual(local, remote.payload),
      updatedAt: remote.updatedAt,
    };
  }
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
    };
  }
  if (localMeta.dirty && localMeta.updatedAt > remote.updatedAt) {
    return {
      value: local,
      push: !stableEqual(local, remote.payload),
      changedLocally: false,
      updatedAt: localMeta.updatedAt,
    };
  }
  return {
    value: remote.payload,
    push: false,
    changedLocally: !stableEqual(local, remote.payload),
    updatedAt: remote.updatedAt,
  };
}
