import type PocketBase from 'pocketbase';

/**
 * Accès aux outils d'administration (simulation, éditeur de cartes).
 *
 * Le rôle `admin` est porté par `users.role` et n'est attribuable que par un superuser.
 * Le client s'en sert uniquement pour **afficher** les pages : toute écriture
 * (`dev_maps`, `dev_segments`, `dev_sim_reports`) est revérifiée par le serveur
 * (règles d'API + `server/pb_hooks/admin.pb.js`). Voir docs/outils-admin.md.
 */

/** `checking` : vérification serveur en cours ; `granted` / `denied` : verdict. */
export type AdminAccess = 'checking' | 'granted' | 'denied';

export const ADMIN_ROLE = 'admin';

/** Vrai si l'enregistrement d'authentification porte le rôle admin. */
export function isAdminRecord(record: unknown): boolean {
  if (!record || typeof record !== 'object') return false;
  return (record as { role?: unknown }).role === ADMIN_ROLE;
}

export interface AdminAccessInput {
  /** Un backend PocketBase est configuré (`VITE_PB_URL`). */
  backendEnabled: boolean;
  /** Jeton de session présent et non expiré. */
  authValid: boolean;
  /** Enregistrement de l'utilisateur connecté (peut être obsolète). */
  record: unknown;
  /** Verdict de `GET /api/admin/whoami` (null tant qu'il n'est pas connu). */
  serverVerdict: boolean | null;
}

/**
 * Décision d'accès côté client. Sans backend, sans session ou sans rôle local, c'est
 * non sans appel réseau ; avec le rôle local, on attend la confirmation du serveur
 * (qui relit le rôle en base : une révocation est donc prise en compte).
 */
export function resolveAdminAccess(input: AdminAccessInput): AdminAccess {
  if (!input.backendEnabled || !input.authValid) return 'denied';
  if (!isAdminRecord(input.record)) return 'denied';
  if (input.serverVerdict === null) return 'checking';
  return input.serverVerdict ? 'granted' : 'denied';
}

/** Interroge le serveur : le rôle y est relu en base à chaque appel. */
export async function fetchAdminVerdict(client: PocketBase): Promise<boolean> {
  try {
    const res = (await client.send('/api/admin/whoami', { method: 'GET' })) as { admin?: unknown };
    return res?.admin === true;
  } catch {
    return false;
  }
}
