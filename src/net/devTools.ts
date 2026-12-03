import { pb } from './pocketbase';

/**
 * Accès aux collections des outils d'administration. Le serveur refuse toute requête
 * d'un compte sans rôle admin (règles d'API + hooks `admin.pb.js`) : ce module ne fait
 * qu'appeler l'API, il ne « protège » rien côté client.
 */
export type DevCollection = 'dev_maps' | 'dev_segments' | 'dev_sim_reports';

export interface DevRecord<T> {
  id: string;
  name: string;
  description: string;
  data: T;
  config?: unknown;
  updated: string;
}

function client() {
  if (!pb || !pb.authStore.isValid || !pb.authStore.record) {
    throw new Error('Connexion administrateur requise.');
  }
  return { pb, userId: pb.authStore.record.id };
}

/** Message lisible pour une erreur PocketBase (403 = rôle refusé par le serveur). */
export function describeDevError(err: unknown): string {
  const status = (err as { status?: number })?.status;
  if (status === 403 || status === 401)
    return 'Refusé par le serveur : rôle administrateur requis.';
  if (status === 400) return 'Données refusées par le serveur (taille ou format).';
  if (status === 0) return 'Serveur injoignable.';
  return (err as Error)?.message || 'Erreur inattendue.';
}

export async function listDevRecords<T>(
  collection: DevCollection,
  limit = 100,
): Promise<DevRecord<T>[]> {
  const { pb: c } = client();
  const res = await c.collection(collection).getList(1, limit, { sort: '-updated' });
  return res.items.map((r) => ({
    id: r.id,
    name: String(r.name ?? ''),
    description: String(r.description ?? ''),
    data: r.data as T,
    config: r.config,
    updated: String(r.updated ?? ''),
  }));
}

export async function saveDevRecord<T>(
  collection: DevCollection,
  record: { id?: string; name: string; description?: string; data: T; config?: unknown },
): Promise<string> {
  const { pb: c, userId } = client();
  const body: Record<string, unknown> = {
    name: record.name.slice(0, 80) || 'Sans titre',
    description: (record.description ?? '').slice(0, 2000),
    data: record.data,
    ...(record.config !== undefined ? { config: record.config } : {}),
  };
  if (record.id) {
    const updated = await c.collection(collection).update(record.id, body);
    return updated.id;
  }
  const created = await c.collection(collection).create({ ...body, author: userId });
  return created.id;
}

export async function deleteDevRecord(collection: DevCollection, id: string): Promise<void> {
  const { pb: c } = client();
  await c.collection(collection).delete(id);
}
