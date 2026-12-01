import { useSyncExternalStore } from 'react';
import type PocketBase from 'pocketbase';
import { pb } from './pocketbase';

/**
 * Joignabilité du serveur PocketBase, source unique pour l'interface :
 * - `disabled` : aucun serveur configuré (`VITE_PB_URL` vide), jeu 100 % local ;
 * - `checking` : premier contrôle en cours ;
 * - `online`   : `/api/health` répond → connexion, inscription, achats et récompenses possibles ;
 * - `offline`  : serveur injoignable → ces fonctions sont désactivées, le jeu reste jouable.
 *
 * Contrôle par `/api/health` au démarrage, à intervalle régulier (plus rapproché hors
 * ligne), au retour du réseau / de l'onglet, et dès qu'une autre requête signale
 * une erreur réseau (`reportNetworkFailure`).
 */
export type ServerStatus = 'disabled' | 'checking' | 'online' | 'offline';

export interface ServerStatusSnapshot {
  status: ServerStatus;
  /** Horodatage du dernier contrôle abouti (succès ou échec), sinon null. */
  lastCheckedAt: number | null;
}

/** Intervalle de contrôle quand le serveur répond. */
export const ONLINE_POLL_MS = 30_000;
/** Intervalles de nouvelle tentative hors ligne (backoff plafonné). */
export const OFFLINE_RETRY_MS = [3_000, 5_000, 10_000, 20_000, 30_000] as const;
/** Délai maximal d'un contrôle avant de considérer le serveur injoignable. */
export const HEALTH_TIMEOUT_MS = 5_000;

export interface ServerStatusDeps {
  /** Résout si le serveur répond, rejette sinon. `null` = aucun serveur configuré. */
  check: (() => Promise<unknown>) | null;
  now?: () => number;
  schedule?: (fn: () => void, delayMs: number) => () => void;
}

export interface ServerStatusStore {
  getSnapshot: () => ServerStatusSnapshot;
  subscribe: (listener: () => void) => () => void;
  /** Lance un contrôle immédiat (déduplique les contrôles concurrents). */
  checkNow: () => Promise<ServerStatus>;
  /** Une requête vient d'échouer faute de réseau : revérifier sans attendre. */
  reportNetworkFailure: () => void;
  /** Démarre les contrôles périodiques (idempotent). */
  start: () => void;
  stop: () => void;
}

function defaultSchedule(fn: () => void, delayMs: number): () => void {
  const id = setTimeout(fn, delayMs);
  return () => clearTimeout(id);
}

export function createServerStatusStore(deps: ServerStatusDeps): ServerStatusStore {
  const now = deps.now ?? (() => Date.now());
  const schedule = deps.schedule ?? defaultSchedule;
  const listeners = new Set<() => void>();

  let snapshot: ServerStatusSnapshot = {
    status: deps.check ? 'checking' : 'disabled',
    lastCheckedAt: null,
  };
  let inFlight: Promise<ServerStatus> | null = null;
  let cancelNext: (() => void) | null = null;
  let failures = 0;
  let running = false;

  const emit = (next: ServerStatusSnapshot) => {
    snapshot = next;
    for (const l of listeners) l();
  };

  const scheduleNext = () => {
    cancelNext?.();
    cancelNext = null;
    if (!running || !deps.check) return;
    const delay =
      snapshot.status === 'online'
        ? ONLINE_POLL_MS
        : (OFFLINE_RETRY_MS[Math.min(failures - 1, OFFLINE_RETRY_MS.length - 1)] ??
          OFFLINE_RETRY_MS[0]);
    cancelNext = schedule(() => {
      cancelNext = null;
      void checkNow();
    }, delay);
  };

  const checkNow = (): Promise<ServerStatus> => {
    const check = deps.check;
    if (!check) return Promise.resolve('disabled');
    if (inFlight) return inFlight;
    inFlight = check()
      .then(
        () => {
          failures = 0;
          return 'online' as const;
        },
        () => {
          failures += 1;
          return 'offline' as const;
        },
      )
      .then((status) => {
        inFlight = null;
        emit({ status, lastCheckedAt: now() });
        scheduleNext();
        return status;
      });
    return inFlight;
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    checkNow,
    reportNetworkFailure: () => {
      void checkNow();
    },
    start: () => {
      if (running || !deps.check) return;
      running = true;
      void checkNow();
    },
    stop: () => {
      running = false;
      cancelNext?.();
      cancelNext = null;
    },
  };
}

/** Contrôle `/api/health` borné dans le temps (un serveur figé compte comme injoignable). */
export function healthCheck(client: PocketBase): () => Promise<unknown> {
  return () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => controller?.abort(), HEALTH_TIMEOUT_MS);
    return client.health
      .check({ requestKey: null, signal: controller?.signal })
      .finally(() => clearTimeout(timer));
  };
}

/** Store partagé par toute l'application. */
export const serverStatus: ServerStatusStore = createServerStatusStore({
  check: pb ? healthCheck(pb) : null,
});

let browserWired = false;

/** Démarre le suivi et le branche sur les événements navigateur (une seule fois). */
export function startServerStatusMonitoring(store: ServerStatusStore = serverStatus): void {
  if (typeof window === 'undefined') return;
  store.start();
  if (browserWired || store !== serverStatus) return;
  browserWired = true;
  window.addEventListener('online', () => void store.checkNow());
  window.addEventListener('offline', () => void store.checkNow());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void store.checkNow();
  });
}

export function useServerStatus(store: ServerStatusStore = serverStatus): ServerStatusSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

/** Vrai si les fonctions serveur (compte, achats, récompenses) sont utilisables. */
export function isServerUsable(status: ServerStatus): boolean {
  return status === 'online';
}
