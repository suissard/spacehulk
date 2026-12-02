import { useSyncExternalStore } from 'react';
import { pb } from '../net/pocketbase';
import {
  fetchAdminVerdict,
  isAdminRecord,
  resolveAdminAccess,
  type AdminAccess,
} from '../net/adminAccess';

/**
 * Magasin partagé du statut admin : un seul appel `whoami` par session et par compte,
 * recalculé à chaque changement de session PocketBase.
 */
let verdictKey: string | null = null;
let verdict: boolean | null = null;
// État initial sans réseau : `checking` pour un compte au rôle admin (évite un 404 fugace).
let current: AdminAccess = resolveAdminAccess({
  backendEnabled: pb !== null,
  authValid: Boolean(pb?.authStore.isValid),
  record: pb?.authStore.record ?? null,
  serverVerdict: null,
});
const listeners = new Set<() => void>();
let subscribedToAuth = false;

function sessionKey(): string | null {
  if (!pb?.authStore.isValid || !pb.authStore.record) return null;
  return `${pb.authStore.record.id}:${pb.authStore.token}`;
}

function recompute(): void {
  const key = sessionKey();
  if (key !== verdictKey) {
    verdictKey = key;
    verdict = null;
    if (key && pb && isAdminRecord(pb.authStore.record)) {
      const client = pb;
      void fetchAdminVerdict(client).then((ok) => {
        if (verdictKey !== key) return;
        verdict = ok;
        publish();
      });
    }
  }
  publish();
}

function publish(): void {
  const next = resolveAdminAccess({
    backendEnabled: pb !== null,
    authValid: Boolean(pb?.authStore.isValid),
    record: pb?.authStore.record ?? null,
    serverVerdict: verdict,
  });
  if (next === current) return;
  current = next;
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!subscribedToAuth && pb) {
    subscribedToAuth = true;
    pb.authStore.onChange(() => recompute());
  }
  recompute();
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): AdminAccess {
  return current;
}

function getServerSnapshot(): AdminAccess {
  return 'denied';
}

/** Statut d'accès aux outils d'administration de l'utilisateur courant. */
export function useAdminAccess(): AdminAccess {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
