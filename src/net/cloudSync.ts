import type PocketBase from 'pocketbase';
import { ClientResponseError } from 'pocketbase';
import {
  SYNC_META_STORAGE_KEY,
  parseEnvelope,
  parseSyncMeta,
  type SyncEnvelope,
  type SyncKind,
  type SyncMeta,
  type SyncPayloads,
} from './syncMerge';

export interface RemoteDoc<K extends SyncKind> {
  recordId: string;
  envelope: SyncEnvelope<SyncPayloads[K]> | null;
}

export function loadSyncMeta(): SyncMeta {
  try {
    return parseSyncMeta(window.localStorage.getItem(SYNC_META_STORAGE_KEY));
  } catch {
    return parseSyncMeta(null);
  }
}

export function saveSyncMeta(meta: SyncMeta): void {
  try {
    window.localStorage.setItem(SYNC_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // stockage indisponible : la synchro repartira de zéro au prochain lancement
  }
}

function isStatus(err: unknown, status: number): boolean {
  return err instanceof ClientResponseError && err.status === status;
}

/** Erreur réseau (serveur injoignable, hors ligne) plutôt qu'un refus du serveur. */
export function isNetworkError(err: unknown): boolean {
  return err instanceof ClientResponseError ? err.status === 0 : err instanceof TypeError;
}

export async function fetchRemoteDoc<K extends SyncKind>(
  client: PocketBase,
  kind: K,
  userId: string,
): Promise<RemoteDoc<K> | null> {
  const list = await client.collection(kind).getList(1, 1, {
    filter: client.filter('user = {:userId}', { userId }),
  });
  const record = list.items[0];
  if (!record) return null;
  return { recordId: record.id, envelope: parseEnvelope(kind, record.data) };
}

/** Crée ou met à jour l'unique enregistrement du joueur pour `kind`. Retourne son id. */
export async function pushRemoteDoc<K extends SyncKind>(
  client: PocketBase,
  kind: K,
  userId: string,
  envelope: SyncEnvelope<SyncPayloads[K]>,
  recordId?: string,
): Promise<string> {
  const col = client.collection(kind);
  if (recordId) {
    try {
      await col.update(recordId, { data: envelope });
      return recordId;
    } catch (err) {
      if (!isStatus(err, 404)) throw err;
    }
  }
  try {
    const created = await col.create({ user: userId, data: envelope });
    return created.id;
  } catch (err) {
    // Index unique (user) : l'enregistrement existe déjà (autre appareil) → mise à jour.
    if (!isStatus(err, 400)) throw err;
    const existing = await fetchRemoteDoc(client, kind, userId);
    if (!existing) throw err;
    await col.update(existing.recordId, { data: envelope });
    return existing.recordId;
  }
}
