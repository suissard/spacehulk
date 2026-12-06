import type { MissionOutcome } from '../economy/rules';
import { ECONOMY_STORAGE_KEY, parseEconomy, type EconomyData } from '../game/shop';
import type { ServerEconomyState } from '../net/economyApi';
import {
  ECONOMY_IDEMPOTENCY_STORAGE_KEY,
  MISSION_RUN_STORAGE_KEY,
  PENDING_COMPLETIONS_STORAGE_KEY,
  SERVER_ECONOMY_CACHE_KEY,
} from '../net/syncMerge';

export const STATE_CACHE_KEY = SERVER_ECONOMY_CACHE_KEY;
export const RUN_KEY = MISSION_RUN_STORAGE_KEY;
export const PENDING_QUEUE_KEY = PENDING_COMPLETIONS_STORAGE_KEY;
export const IDEM_KEY = ECONOMY_IDEMPOTENCY_STORAGE_KEY;
const MAX_PENDING_COMPLETIONS = 20;

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface MissionRunEntry {
  userId: string | null;
  missionKey: string;
  token: string | null;
  /** Identifiant de l'onglet émetteur (détection multi-onglets). */
  tabId?: string;
  /** Horodatage client de création du jeton (pour détecter l'expiration > 3 h au rechargement). */
  startedAt?: number;
  /** Raison pour laquelle la mission ne sera pas récompensée (si token null). */
  note: string | null;
}

export interface PendingCompletionEntry {
  userId: string;
  missionKey: string;
  token: string;
  outcome: MissionOutcome;
  queuedAt: number;
}

export function defaultEconomyStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readStorageJson<T>(storage: StorageLike | null, key: string): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeStorageJson(storage: StorageLike | null, key: string, value: unknown): void {
  if (!storage) return;
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
    // stockage indisponible
  }
}

export function loadCachedServerEconomyState(
  storage: StorageLike | null,
  userId: string | null,
): ServerEconomyState | null {
  const cached = readStorageJson<{ userId: string; state: ServerEconomyState }>(
    storage,
    STATE_CACHE_KEY,
  );
  return cached && userId && cached.userId === userId ? cached.state : null;
}

/** Ancienne économie locale encore présente et non vide (à importer une fois). */
export function readLegacyEconomy(storage: StorageLike | null): EconomyData | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(ECONOMY_STORAGE_KEY);
    if (!raw) return null;
    const eco = parseEconomy(raw);
    return eco.balance > 0 || eco.purchasedIds.length > 0 ? eco : null;
  } catch {
    return null;
  }
}

export function readPendingCompletions(storage: StorageLike | null): PendingCompletionEntry[] {
  const raw = readStorageJson<unknown>(storage, PENDING_QUEUE_KEY);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is PendingCompletionEntry =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as PendingCompletionEntry).userId === 'string' &&
      typeof (item as PendingCompletionEntry).missionKey === 'string' &&
      typeof (item as PendingCompletionEntry).token === 'string' &&
      typeof (item as PendingCompletionEntry).queuedAt === 'number',
  );
}

export function enqueuePendingCompletion(
  storage: StorageLike | null,
  entry: PendingCompletionEntry,
): void {
  const queue = readPendingCompletions(storage).filter((q) => q.token !== entry.token);
  queue.push(entry);
  const trimmed =
    queue.length > MAX_PENDING_COMPLETIONS
      ? queue.slice(queue.length - MAX_PENDING_COMPLETIONS)
      : queue;
  writeStorageJson(storage, PENDING_QUEUE_KEY, trimmed);
}

export function readIdempotencyMap(storage: StorageLike | null): Record<string, string> {
  const raw = readStorageJson<unknown>(storage, IDEM_KEY);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string' && v.length > 0) out[k] = v;
  }
  return out;
}
