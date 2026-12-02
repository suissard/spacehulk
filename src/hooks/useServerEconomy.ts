import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type PocketBase from 'pocketbase';
import { pb } from '../net/pocketbase';
import { serverStatus, useServerStatus } from '../net/serverStatus';
import {
  EconomyError,
  economyApi,
  newIdempotencyKey,
  type BoosterResult,
  type ServerEconomyState,
} from '../net/economyApi';
import { ECONOMY_STORAGE_KEY, parseEconomy, type MissionRewardBreakdown } from '../game/shop';
import {
  ECONOMY_LIMITS,
  withdrawKits,
  type KitSettlement,
  type MissionOutcome,
} from '../economy/rules';
import type { ArmorId, LoadoutId } from '../game/types';
import {
  ECONOMY_IDEMPOTENCY_STORAGE_KEY,
  MISSION_RUN_STORAGE_KEY,
  PENDING_COMPLETIONS_STORAGE_KEY,
  SERVER_ECONOMY_CACHE_KEY,
} from '../net/syncMerge';

/**
 * - `local`   : aucun serveur configuré, ancienne économie locale (mode développement).
 * - `guest`   : serveur configuré, joueur non connecté → ni gains ni achats.
 * - `online`  : connecté et serveur joignable → économie serveur.
 * - `offline` : connecté mais serveur injoignable → solde en cache, ni gains ni achats.
 */
export type EconomyMode = 'local' | 'guest' | 'online' | 'offline';

const STATE_CACHE_KEY = SERVER_ECONOMY_CACHE_KEY;
const RUN_KEY = MISSION_RUN_STORAGE_KEY;
const PENDING_QUEUE_KEY = PENDING_COMPLETIONS_STORAGE_KEY;
const IDEM_KEY = ECONOMY_IDEMPOTENCY_STORAGE_KEY;
const MAX_PENDING_COMPLETIONS = 20;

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

export interface ResumedRunInspection {
  status: 'ok' | 'expired' | 'missing' | 'not-applicable';
  note: string | null;
}

export function isMissionRunExpired(
  startedAt: number | undefined,
  now = Date.now(),
  ttlMs: number = ECONOMY_LIMITS.runTtlMs,
): boolean {
  return typeof startedAt === 'number' && Number.isFinite(startedAt) && now - startedAt >= ttlMs;
}

export interface CompletionResult {
  reward: MissionRewardBreakdown | null;
  note: string | null;
  /** Bilan des dotations (rendues / perdues) si le serveur a clôturé la mission. */
  kits?: KitSettlement | null;
}

export interface ActionResult<T = undefined> {
  ok: boolean;
  message: string;
  data?: T;
}

export interface ServerEconomyApi {
  mode: EconomyMode;
  state: ServerEconomyState | null;
  busy: boolean;
  buy: (itemId: string) => Promise<ActionResult>;
  buyKit: (loadoutId: LoadoutId, quantity: number) => Promise<ActionResult>;
  buyArmor: (armorId: ArmorId, quantity: number) => Promise<ActionResult>;
  openBooster: (boosterId: string) => Promise<ActionResult<BoosterResult>>;
  startMission: (
    missionKey: string,
    kits?: readonly LoadoutId[],
    armors?: readonly ArmorId[],
  ) => void;
  completeMission: (missionKey: string, outcome: MissionOutcome) => Promise<CompletionResult>;
  failMission: (missionKey: string, outcome: MissionOutcome) => Promise<KitSettlement | null>;
  inspectResumedRun: (missionKey: string) => ResumedRunInspection;
  refresh: () => void;
}

export interface ServerEconomyCallbacks {
  /** Récompense validée après coup (victoire envoyée au retour du réseau). */
  onLateReward?: (reward: MissionRewardBreakdown) => void;
  /** Ancienne économie locale importée sur le compte. */
  onLegacyImported?: (imported: { itemIds: string[]; balance: number }) => void;
  /** Un autre onglet a démarré une mission et remplacé le jeton actif de cet onglet. */
  onMultiTabConflict?: (missionKey: string) => void;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface EconomyApiClient {
  state: (client: PocketBase) => Promise<ServerEconomyState>;
  buy: (
    client: PocketBase,
    itemId: string,
    idempotencyKey: string,
  ) => Promise<{ purchase: { itemId: string; message: string }; state: ServerEconomyState }>;
  openBooster: (
    client: PocketBase,
    boosterId: string,
    idempotencyKey: string,
  ) => Promise<{ booster: BoosterResult; state: ServerEconomyState }>;
  buyKit?: (
    client: PocketBase,
    loadoutId: LoadoutId,
    quantity: number,
    idempotencyKey: string,
  ) => Promise<{ purchase: { message: string }; state: ServerEconomyState }>;
  buyArmor?: (
    client: PocketBase,
    armorId: ArmorId,
    quantity: number,
    idempotencyKey: string,
  ) => Promise<{ purchase: { message: string }; state: ServerEconomyState }>;
  startMission: (
    client: PocketBase,
    missionKey: string,
    kits?: readonly LoadoutId[],
    armors?: readonly ArmorId[],
  ) => Promise<{ token: string | null; rewardable: boolean; reason?: string; expiresAt?: number }>;
  completeMission: (
    client: PocketBase,
    token: string,
    outcome: MissionOutcome,
  ) => Promise<{ reward: MissionRewardBreakdown; kits?: KitSettlement; state: ServerEconomyState }>;
  failMission?: (
    client: PocketBase,
    token: string,
    outcome: MissionOutcome,
  ) => Promise<{ kits: KitSettlement; state: ServerEconomyState }>;
  legacyImport: (
    client: PocketBase,
    economy: unknown,
  ) => Promise<{ imported: { itemIds: string[]; balance: number }; state: ServerEconomyState }>;
}

const NOTE_GUEST = 'Contrat non récompensé : connectez-vous (Paramètres) pour gagner des Crédits.';
const NOTE_OFFLINE = 'Déploiement lancé hors connexion : aucune récompense.';
const NOTE_EXPIRED =
  'Jeton de contrat expiré (> 3 h) : relancez le secteur pour gagner des Crédits.';
const NOTE_NO_TOKEN =
  'Partie reprise sans jeton serveur actif : relancez le secteur pour gagner des Crédits.';
const NOTE_SERVER_DOWN = 'Serveur hors ligne : action indisponible pour le moment.';
const NOTE_LATE =
  'Serveur injoignable : la victoire sera validée au retour de la connexion (3 h max).';

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readJson<T>(storage: StorageLike | null, key: string): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(storage: StorageLike | null, key: string, value: unknown): void {
  if (!storage) return;
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
    // stockage indisponible
  }
}

function loadCachedState(storage: StorageLike | null, userId: string | null): ServerEconomyState | null {
  const cached = readJson<{ userId: string; state: ServerEconomyState }>(storage, STATE_CACHE_KEY);
  return cached && userId && cached.userId === userId ? cached.state : null;
}

/** Ancienne économie locale encore présente et non vide (à importer une fois). */
function readLegacyEconomy(storage: StorageLike | null) {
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

function readPendingCompletions(storage: StorageLike | null): PendingCompletionEntry[] {
  const raw = readJson<unknown>(storage, PENDING_QUEUE_KEY);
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

function enqueuePendingCompletion(
  storage: StorageLike | null,
  entry: PendingCompletionEntry,
): void {
  const queue = readPendingCompletions(storage).filter((q) => q.token !== entry.token);
  queue.push(entry);
  const trimmed =
    queue.length > MAX_PENDING_COMPLETIONS
      ? queue.slice(queue.length - MAX_PENDING_COMPLETIONS)
      : queue;
  writeJson(storage, PENDING_QUEUE_KEY, trimmed);
}

function readIdempotencyMap(storage: StorageLike | null): Record<string, string> {
  const raw = readJson<unknown>(storage, IDEM_KEY);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string' && v.length > 0) out[k] = v;
  }
  return out;
}

export interface EconomyControllerDeps {
  client: PocketBase | null;
  api?: EconomyApiClient;
  storage?: StorageLike | null;
  keyGen?: () => string;
  now?: () => number;
  tabId?: string;
  onStateChange?: (state: ServerEconomyState | null) => void;
  onReachableChange?: (reachable: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  getCallbacks?: () => ServerEconomyCallbacks;
  /** Erreur réseau constatée (le suivi de connexion revérifie le serveur). */
  onNetworkError?: () => void;
  /** Planificateur injectable (tests) ; renvoie une fonction d'annulation. */
  schedule?: (fn: () => void, delayMs: number) => () => void;
}

/** Délai de relance d'une victoire en attente : marge réseau, bornée. */
export const RETRY_MARGIN_MS = 750;
const RETRY_MIN_MS = 1_000;
const RETRY_FALLBACK_MS = 15_000;

export function pendingRetryDelayMs(retryAfterMs: number | undefined): number {
  const base =
    typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs)
      ? retryAfterMs + RETRY_MARGIN_MS
      : RETRY_FALLBACK_MS;
  return Math.min(ECONOMY_LIMITS.runTtlMs, Math.max(RETRY_MIN_MS, base));
}

function defaultSchedule(fn: () => void, delayMs: number): () => void {
  const id = setTimeout(fn, delayMs);
  return () => clearTimeout(id);
}

export interface EconomyController {
  getUserId: () => string | null;
  setUserId: (userId: string | null) => void;
  getState: () => ServerEconomyState | null;
  getReachable: () => boolean;
  getBusy: () => boolean;
  getMode: () => EconomyMode;
  getActiveTabToken: () => string | null;
  buy: (itemId: string) => Promise<ActionResult>;
  buyKit: (loadoutId: LoadoutId, quantity: number) => Promise<ActionResult>;
  buyArmor: (armorId: ArmorId, quantity: number) => Promise<ActionResult>;
  openBooster: (boosterId: string) => Promise<ActionResult<BoosterResult>>;
  startMission: (
    missionKey: string,
    kits?: readonly LoadoutId[],
    armors?: readonly ArmorId[],
  ) => Promise<void>;
  completeMission: (missionKey: string, outcome: MissionOutcome) => Promise<CompletionResult>;
  failMission: (missionKey: string, outcome: MissionOutcome) => Promise<KitSettlement | null>;
  inspectResumedRun: (missionKey: string) => ResumedRunInspection;
  refresh: () => Promise<void>;
  flushPendingCompletions: () => Promise<void>;
  handleExternalRunChange: (rawNewValue: string | null) => void;
  /** Annule la relance programmée (démontage React). */
  dispose: () => void;
}

/**
 * Contrôleur sans dépendance React de l'économie serveur :
 * - conserve les clés d'idempotence tant qu'une mutation échoue sur erreur réseau ;
 * - garde synchrone `busy` contre les doubles clics / appels concurrents ;
 * - numérote chaque `startMission` (`startSeq`) pour éliminer les courses réseau ;
 * - conserve les victoires en attente dans une file distincte `pendingCompletions[]`
 *   qui n'est jamais écrasée par un nouveau `startMission` ;
 * - détecte les remplacements de jeton par un autre onglet.
 */
export function createServerEconomyController(
  initialUserId: string | null,
  deps: EconomyControllerDeps,
): EconomyController {
  const api = deps.api ?? economyApi;
  const storage = deps.storage !== undefined ? deps.storage : defaultStorage();
  const keyGen = deps.keyGen ?? newIdempotencyKey;
  const nowFn = deps.now ?? (() => Date.now());
  const tabId = deps.tabId ?? keyGen();
  const schedule = deps.schedule ?? defaultSchedule;

  let userId: string | null = initialUserId;
  let state: ServerEconomyState | null = loadCachedState(storage, initialUserId);
  let reachable = true;
  let busy = false;
  let startSeq = 0;
  let startPromise: Promise<void> | null = null;
  let refreshInFlight: Promise<void> | null = null;
  let flushInFlight: Promise<void> | null = null;
  let activeTabToken: string | null = (() => {
    const existing = readJson<MissionRunEntry>(storage, RUN_KEY);
    return existing && existing.userId === initialUserId && existing.token ? existing.token : null;
  })();

  const callbacks = () => deps.getCallbacks?.() ?? {};

  // Relance automatique des victoires conservées par le serveur (RUN_TOO_FAST / HOURLY_LIMIT).
  let cancelRetry: (() => void) | null = null;
  let retryDueAt = Infinity;
  const clearRetry = () => {
    cancelRetry?.();
    cancelRetry = null;
    retryDueAt = Infinity;
  };
  const scheduleRetry = (retryAfterMs: number | undefined) => {
    const delay = pendingRetryDelayMs(retryAfterMs);
    const due = nowFn() + delay;
    // Garder l'échéance la plus proche si une relance est déjà prévue.
    if (cancelRetry && retryDueAt <= due) return;
    clearRetry();
    const uid = userId;
    retryDueAt = due;
    cancelRetry = schedule(() => {
      cancelRetry = null;
      retryDueAt = Infinity;
      if (userId === uid) void flushPendingCompletions();
    }, delay);
  };

  const setState = (next: ServerEconomyState | null) => {
    state = next;
    deps.onStateChange?.(next);
  };

  const setReachable = (next: boolean) => {
    reachable = next;
    deps.onReachableChange?.(next);
  };

  const setBusy = (next: boolean) => {
    busy = next;
    deps.onBusyChange?.(next);
  };

  const getMode = (): EconomyMode =>
    !deps.client ? 'local' : !userId ? 'guest' : reachable ? 'online' : 'offline';

  const accept = (next: ServerEconomyState) => {
    if (!userId) return;
    setState(next);
    setReachable(true);
    writeJson(storage, STATE_CACHE_KEY, { userId, state: next });
  };

  const handleError = (err: unknown): string => {
    const e = err instanceof EconomyError ? err : new EconomyError(String(err), 0);
    if (e.isNetwork) {
      setReachable(false);
      deps.onNetworkError?.();
    }
    return e.message;
  };

  const getOrCreateIntentKey = (intent: string): string => {
    const map = readIdempotencyMap(storage);
    const existing = map[intent];
    if (existing) return existing;
    const created = keyGen();
    map[intent] = created;
    writeJson(storage, IDEM_KEY, map);
    return created;
  };

  const clearIntentKey = (intent: string): void => {
    const map = readIdempotencyMap(storage);
    if (!(intent in map)) return;
    delete map[intent];
    writeJson(storage, IDEM_KEY, Object.keys(map).length > 0 ? map : null);
  };

  const flushPendingCompletions = (): Promise<void> => {
    if (!deps.client || !userId) return Promise.resolve();
    if (flushInFlight) return flushInFlight;
    const client = deps.client;
    const uid = userId;

    const run = (async () => {
      const queue = readPendingCompletions(storage);
      if (queue.length === 0) return;

      const remaining: PendingCompletionEntry[] = [];
      let networkFailed = false;

      for (const item of queue) {
        // Conserver intactes les entrées d'un autre compte éventuel
        if (item.userId !== uid) {
          remaining.push(item);
          continue;
        }
        // Si le jeton a expiré côté client (> 3 h), on ne boucle plus dessus
        if (isMissionRunExpired(item.queuedAt, nowFn())) {
          continue;
        }
        if (networkFailed) {
          remaining.push(item);
          continue;
        }
        try {
          const res = await api.completeMission(client, item.token, item.outcome);
          if (userId === uid) {
            accept(res.state);
            callbacks().onLateReward?.(res.reward);
          }
        } catch (err) {
          const isNet = err instanceof EconomyError && err.isNetwork;
          const deferred = err instanceof EconomyError && err.isDeferredCompletion;
          if (isNet) {
            networkFailed = true;
            remaining.push(item);
          } else if (deferred) {
            remaining.push(item);
            scheduleRetry(err.retryAfterMs);
          }
          handleError(err);
        }
      }

      // Fusionner d'éventuelles entrées ajoutées pendant le flush
      const latest = readPendingCompletions(storage);
      const processedTokens = new Set(queue.map((q) => q.token));
      const newlyAdded = latest.filter((q) => !processedTokens.has(q.token));
      const finalQueue = [...remaining, ...newlyAdded];
      writeJson(storage, PENDING_QUEUE_KEY, finalQueue.length > 0 ? finalQueue : null);
    })().finally(() => {
      flushInFlight = null;
    });

    flushInFlight = run;
    return run;
  };

  const refresh = (): Promise<void> => {
    const client = deps.client;
    if (!client || !userId) return Promise.resolve();
    if (refreshInFlight) return refreshInFlight;
    const uid = userId;

    const run = (async () => {
      try {
        let next = await api.state(client);
        if (userId !== uid) return;
        const legacy = readLegacyEconomy(storage);
        if (legacy && !next.legacyImported) {
          let clearLegacy = true;
          try {
            const res = await api.legacyImport(client, legacy);
            next = res.state;
            callbacks().onLegacyImported?.(res.imported);
          } catch (err) {
            if (err instanceof EconomyError && err.status === 409) {
              next = await api.state(client);
            } else if (err instanceof EconomyError && err.status === 410) {
              clearLegacy = true;
            } else if (err instanceof EconomyError && err.status === 403) {
              clearLegacy = false;
            } else {
              throw err;
            }
          }
          if (clearLegacy) writeJson(storage, ECONOMY_STORAGE_KEY, null);
        }
        if (userId === uid) {
          accept(next);
          await flushPendingCompletions();
        }
      } catch (err) {
        handleError(err);
      } finally {
        refreshInFlight = null;
      }
    })();

    refreshInFlight = run;
    return run;
  };

  const buy = async (itemId: string): Promise<ActionResult> => {
    const client = deps.client;
    if (!client || !userId) {
      return { ok: false, message: 'Connectez-vous (Paramètres) pour acheter.' };
    }
    if (busy) {
      return { ok: false, message: 'Opération déjà en cours, patientez un instant.' };
    }
    setBusy(true);
    const intent = `buy:${userId}:${itemId}`;
    const idemKey = getOrCreateIntentKey(intent);
    try {
      const res = await api.buy(client, itemId, idemKey);
      clearIntentKey(intent);
      accept(res.state);
      return { ok: true, message: res.purchase.message };
    } catch (err) {
      const keepKey = err instanceof EconomyError && err.isNetwork;
      if (!keepKey) clearIntentKey(intent);
      return { ok: false, message: handleError(err) };
    } finally {
      setBusy(false);
    }
  };

  const buyKit = async (loadoutId: LoadoutId, quantity: number): Promise<ActionResult> => {
    const client = deps.client;
    if (!client || !userId || !api.buyKit) {
      return { ok: false, message: 'Connectez-vous (Paramètres) pour acheter des dotations.' };
    }
    if (busy) {
      return { ok: false, message: 'Opération déjà en cours, patientez un instant.' };
    }
    setBusy(true);
    const intent = `kit:${userId}:${loadoutId}:${quantity}`;
    const idemKey = getOrCreateIntentKey(intent);
    try {
      const res = await api.buyKit(client, loadoutId, quantity, idemKey);
      clearIntentKey(intent);
      accept(res.state);
      return { ok: true, message: res.purchase.message };
    } catch (err) {
      const keepKey = err instanceof EconomyError && err.isNetwork;
      if (!keepKey) clearIntentKey(intent);
      return { ok: false, message: handleError(err) };
    } finally {
      setBusy(false);
    }
  };

  const buyArmor = async (armorId: ArmorId, quantity: number): Promise<ActionResult> => {
    const client = deps.client;
    if (!client || !userId || !api.buyArmor) {
      return { ok: false, message: 'Connectez-vous (Paramètres) pour acheter des armures.' };
    }
    if (busy) {
      return { ok: false, message: 'Opération déjà en cours, patientez un instant.' };
    }
    setBusy(true);
    const intent = `armor:${userId}:${armorId}:${quantity}`;
    const idemKey = getOrCreateIntentKey(intent);
    try {
      const res = await api.buyArmor(client, armorId, quantity, idemKey);
      clearIntentKey(intent);
      accept(res.state);
      return { ok: true, message: res.purchase.message };
    } catch (err) {
      const keepKey = err instanceof EconomyError && err.isNetwork;
      if (!keepKey) clearIntentKey(intent);
      return { ok: false, message: handleError(err) };
    } finally {
      setBusy(false);
    }
  };

  const openBooster = async (boosterId: string): Promise<ActionResult<BoosterResult>> => {
    const client = deps.client;
    if (!client || !userId) {
      return { ok: false, message: 'Connectez-vous (Paramètres) pour ouvrir un conteneur scellé.' };
    }
    if (busy) {
      return { ok: false, message: 'Opération déjà en cours, patientez un instant.' };
    }
    setBusy(true);
    const intent = `booster:${userId}:${boosterId}`;
    const idemKey = getOrCreateIntentKey(intent);
    try {
      const res = await api.openBooster(client, boosterId, idemKey);
      clearIntentKey(intent);
      accept(res.state);
      return { ok: true, message: '', data: res.booster };
    } catch (err) {
      const keepKey = err instanceof EconomyError && err.isNetwork;
      if (!keepKey) clearIntentKey(intent);
      return { ok: false, message: handleError(err) };
    } finally {
      setBusy(false);
    }
  };

  const startMission = (
    missionKey: string,
    kits: readonly LoadoutId[] = [],
    armors: readonly ArmorId[] = [],
  ): Promise<void> => {
    const client = deps.client;
    const uid = userId;
    if (!client) return Promise.resolve();

    const seq = ++startSeq;
    activeTabToken = null;

    if (!uid) {
      writeJson(storage, RUN_KEY, {
        userId: null,
        missionKey,
        token: null,
        tabId,
        note: NOTE_GUEST,
      } satisfies MissionRunEntry);
      startPromise = null;
      return Promise.resolve();
    }

    // Ne touche JAMAIS à `pendingCompletions[]` : les victoires en attente sont préservées.
    writeJson(storage, RUN_KEY, {
      userId: uid,
      missionKey,
      token: null,
      tabId,
      note: NOTE_OFFLINE,
    } satisfies MissionRunEntry);

    const p = api
      .startMission(client, missionKey, kits, armors)
      .then((res) => {
        // Ignorer les réponses obsolètes si un démarrage plus récent a été lancé (course réseau)
        if (seq !== startSeq || userId !== uid) return;
        setReachable(true);
        activeTabToken = res.token;
        // Le serveur a débité les dotations engagées : refléter le stock sans attendre.
        const reserved = 'kits' in res && Array.isArray(res.kits) ? res.kits : [];
        if (res.token && reserved.length > 0 && state) {
          accept({ ...state, kits: withdrawKits(state.kits ?? {}, reserved) });
        }
        writeJson(storage, RUN_KEY, {
          userId: uid,
          missionKey,
          token: res.token,
          tabId,
          startedAt: res.token ? nowFn() : undefined,
          note: res.token ? null : (res.reason ?? 'Mission non récompensable.'),
        } satisfies MissionRunEntry);
      })
      .catch((err: unknown) => {
        if (seq !== startSeq) return;
        handleError(err);
      });

    startPromise = p;
    return p;
  };

  const completeMission = async (
    missionKey: string,
    outcome: MissionOutcome,
  ): Promise<CompletionResult> => {
    const client = deps.client;
    if (!client) return { reward: null, note: null };
    if (startPromise) await startPromise;

    const uid = userId;
    const entry = readJson<MissionRunEntry>(storage, RUN_KEY);
    if (!entry || entry.missionKey !== missionKey || entry.userId !== uid) {
      return {
        reward: null,
        note: uid ? NOTE_OFFLINE : NOTE_GUEST,
      };
    }
    if (!entry.token) {
      writeJson(storage, RUN_KEY, null);
      activeTabToken = null;
      return { reward: null, note: entry.note ?? NOTE_OFFLINE };
    }
    if (isMissionRunExpired(entry.startedAt, nowFn())) {
      writeJson(storage, RUN_KEY, null);
      activeTabToken = null;
      return { reward: null, note: NOTE_EXPIRED };
    }

    const token = entry.token;
    try {
      const res = await api.completeMission(client, token, outcome);
      writeJson(storage, RUN_KEY, null);
      activeTabToken = null;
      accept(res.state);
      return { reward: res.reward, note: null, kits: res.kits ?? null };
    } catch (err) {
      const message = handleError(err);
      if (err instanceof EconomyError && err.isNetwork && uid) {
        enqueuePendingCompletion(storage, {
          userId: uid,
          missionKey,
          token,
          outcome,
          queuedAt: entry.startedAt ?? nowFn(),
        });
        writeJson(storage, RUN_KEY, null);
        activeTabToken = null;
        return { reward: null, note: NOTE_LATE };
      }
      if (err instanceof EconomyError && err.isDeferredCompletion && uid) {
        enqueuePendingCompletion(storage, {
          userId: uid,
          missionKey,
          token,
          outcome,
          queuedAt: entry.startedAt ?? nowFn(),
        });
        writeJson(storage, RUN_KEY, null);
        activeTabToken = null;
        scheduleRetry(err.retryAfterMs);
        return { reward: null, note: message };
      }
      writeJson(storage, RUN_KEY, null);
      activeTabToken = null;
      return { reward: null, note: `Mission non récompensée : ${message}` };
    }
  };

  /** Défaite : clôt le jeton et récupère les dotations des survivants. */
  const failMission = async (
    missionKey: string,
    outcome: MissionOutcome,
  ): Promise<KitSettlement | null> => {
    const client = deps.client;
    if (!client || !userId || !api.failMission) return null;
    if (startPromise) await startPromise;
    const entry = readJson<MissionRunEntry>(storage, RUN_KEY);
    if (!entry || entry.missionKey !== missionKey || entry.userId !== userId || !entry.token) {
      return null;
    }
    const token = entry.token;
    writeJson(storage, RUN_KEY, null);
    activeTabToken = null;
    try {
      const res = await api.failMission(client, token, outcome);
      accept(res.state);
      return res.kits;
    } catch (err) {
      handleError(err);
      return null;
    }
  };

  const inspectResumedRun = (missionKey: string): ResumedRunInspection => {
    const client = deps.client;
    if (!client || !userId) return { status: 'not-applicable', note: null };
    const entry = readJson<MissionRunEntry>(storage, RUN_KEY);
    if (!entry || entry.userId !== userId || entry.missionKey !== missionKey) {
      return { status: 'missing', note: NOTE_NO_TOKEN };
    }
    if (!entry.token) {
      return { status: 'missing', note: entry.note ?? NOTE_NO_TOKEN };
    }
    if (isMissionRunExpired(entry.startedAt, nowFn())) {
      writeJson(storage, RUN_KEY, {
        userId,
        missionKey,
        token: null,
        tabId,
        note: NOTE_EXPIRED,
      } satisfies MissionRunEntry);
      activeTabToken = null;
      return { status: 'expired', note: NOTE_EXPIRED };
    }
    activeTabToken = entry.token;
    return { status: 'ok', note: null };
  };

  const handleExternalRunChange = (rawNewValue: string | null) => {
    if (!userId || !activeTabToken || !rawNewValue) return;
    try {
      const parsed = JSON.parse(rawNewValue) as Partial<MissionRunEntry> | null;
      if (!parsed || parsed.userId !== userId) return;
      if (parsed.tabId && parsed.tabId === tabId) return;
      if (parsed.token && parsed.token !== activeTabToken) {
        activeTabToken = null;
        callbacks().onMultiTabConflict?.(parsed.missionKey ?? '');
      }
    } catch {
      // JSON invalide ignoré
    }
  };

  const setUserId = (nextUserId: string | null) => {
    if (nextUserId === userId) return;
    userId = nextUserId;
    clearRetry();
    startSeq += 1;
    startPromise = null;
    activeTabToken = null;
    setState(loadCachedState(storage, nextUserId));
    setReachable(true);
  };

  return {
    getUserId: () => userId,
    setUserId,
    getState: () => state,
    getReachable: () => reachable,
    getBusy: () => busy,
    getMode,
    getActiveTabToken: () => activeTabToken,
    buy,
    buyKit,
    buyArmor,
    openBooster,
    startMission,
    completeMission,
    failMission,
    inspectResumedRun,
    refresh,
    flushPendingCompletions,
    handleExternalRunChange,
    dispose: clearRetry,
  };
}

/**
 * Économie autoritaire serveur : solde, inventaire, jetons de mission.
 * Le jeu ne dépend jamais de ce hook pour être jouable : il ne gère que les gains et achats.
 */
export function useServerEconomy(
  userId: string | null,
  callbacks: ServerEconomyCallbacks = {},
): ServerEconomyApi {
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  const [state, setState] = useState<ServerEconomyState | null>(() =>
    loadCachedState(defaultStorage(), userId),
  );
  const [reachable, setReachable] = useState(true);
  const [busy, setBusy] = useState(false);

  const controllerRef = useRef<EconomyController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = createServerEconomyController(userId, {
      client: pb,
      onStateChange: setState,
      onReachableChange: setReachable,
      onBusyChange: setBusy,
      onNetworkError: () => serverStatus.reportNetworkFailure(),
      getCallbacks: () => callbacksRef.current,
    });
  }

  // Le suivi de connexion fait foi : serveur injoignable → ni gains ni achats.
  const server = useServerStatus();
  const serverDown = server.status === 'offline';
  const mode: EconomyMode = !pb
    ? 'local'
    : !userId
      ? 'guest'
      : reachable && !serverDown
        ? 'online'
        : 'offline';

  // Retour du serveur : rafraîchit le solde et revalide les victoires en attente.
  const prevServerStatusRef = useRef(server.status);
  useEffect(() => {
    const prev = prevServerStatusRef.current;
    prevServerStatusRef.current = server.status;
    if (server.status === 'online' && prev !== 'online' && userId) {
      void controllerRef.current!.refresh();
    }
  }, [server.status, userId]);

  // Changement de compte : synchronise le contrôleur et rafraîchit depuis le serveur.
  useEffect(() => {
    const ctrl = controllerRef.current!;
    ctrl.setUserId(userId);
    if (userId) void ctrl.refresh();
  }, [userId]);

  // Démontage : annule une éventuelle relance programmée de victoire en attente.
  useEffect(() => () => controllerRef.current?.dispose(), []);

  // Retour en ligne, retour sur l'onglet (visibilitychange) et détection multi-onglets (storage).
  useEffect(() => {
    if (!pb || typeof window === 'undefined') return undefined;
    const ctrl = controllerRef.current!;
    const onOnline = () => void ctrl.refresh();
    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        void ctrl.refresh();
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === RUN_KEY) {
        ctrl.handleExternalRunChange(e.newValue);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('storage', onStorage);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('storage', onStorage);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, []);

  const buy = useCallback(
    (itemId: string): Promise<ActionResult> =>
      serverStatus.getSnapshot().status === 'offline'
        ? Promise.resolve({ ok: false, message: NOTE_SERVER_DOWN })
        : controllerRef.current!.buy(itemId),
    [],
  );
  const openBooster = useCallback(
    (boosterId: string): Promise<ActionResult<BoosterResult>> =>
      serverStatus.getSnapshot().status === 'offline'
        ? Promise.resolve({ ok: false, message: NOTE_SERVER_DOWN })
        : controllerRef.current!.openBooster(boosterId),
    [],
  );
  const buyKit = useCallback(
    (loadoutId: LoadoutId, quantity: number): Promise<ActionResult> =>
      serverStatus.getSnapshot().status === 'offline'
        ? Promise.resolve({ ok: false, message: NOTE_SERVER_DOWN })
        : controllerRef.current!.buyKit(loadoutId, quantity),
    [],
  );
  const buyArmor = useCallback(
    (armorId: ArmorId, quantity: number): Promise<ActionResult> =>
      serverStatus.getSnapshot().status === 'offline'
        ? Promise.resolve({ ok: false, message: NOTE_SERVER_DOWN })
        : controllerRef.current!.buyArmor(armorId, quantity),
    [],
  );
  const startMission = useCallback(
    (missionKey: string, kits?: readonly LoadoutId[], armors?: readonly ArmorId[]) => {
      void controllerRef.current!.startMission(missionKey, kits, armors);
    },
    [],
  );
  const failMission = useCallback(
    (missionKey: string, outcome: MissionOutcome) =>
      controllerRef.current!.failMission(missionKey, outcome),
    [],
  );
  const completeMission = useCallback(
    (missionKey: string, outcome: MissionOutcome) =>
      controllerRef.current!.completeMission(missionKey, outcome),
    [],
  );
  const inspectResumedRun = useCallback(
    (missionKey: string) => controllerRef.current!.inspectResumedRun(missionKey),
    [],
  );
  const refresh = useCallback(() => {
    void controllerRef.current!.refresh();
  }, []);

  return useMemo(
    () => ({
      mode,
      state,
      busy,
      buy,
      buyKit,
      buyArmor,
      openBooster,
      startMission,
      completeMission,
      failMission,
      inspectResumedRun,
      refresh,
    }),
    [
      mode,
      state,
      busy,
      buy,
      buyKit,
      buyArmor,
      openBooster,
      startMission,
      completeMission,
      failMission,
      inspectResumedRun,
      refresh,
    ],
  );
}
