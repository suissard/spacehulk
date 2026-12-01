import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pb } from '../net/pocketbase';
import {
  EconomyError,
  economyApi,
  newIdempotencyKey,
  type BoosterResult,
  type ServerEconomyState,
} from '../net/economyApi';
import { ECONOMY_STORAGE_KEY, parseEconomy, type MissionRewardBreakdown } from '../game/shop';
import { ECONOMY_LIMITS, type MissionOutcome } from '../economy/rules';
import { MISSION_RUN_STORAGE_KEY, SERVER_ECONOMY_CACHE_KEY } from '../net/syncMerge';

/**
 * - `local`   : aucun serveur configuré, ancienne économie locale (mode développement).
 * - `guest`   : serveur configuré, joueur non connecté → ni gains ni achats.
 * - `online`  : connecté et serveur joignable → économie serveur.
 * - `offline` : connecté mais serveur injoignable → solde en cache, ni gains ni achats.
 */
export type EconomyMode = 'local' | 'guest' | 'online' | 'offline';

const STATE_CACHE_KEY = SERVER_ECONOMY_CACHE_KEY;
const RUN_KEY = MISSION_RUN_STORAGE_KEY;

interface MissionRunEntry {
  userId: string | null;
  missionKey: string;
  token: string | null;
  /** Horodatage client de création du jeton (pour détecter l'expiration > 3 h au rechargement). */
  startedAt?: number;
  /** Raison pour laquelle la mission ne sera pas récompensée (si token null). */
  note: string | null;
  /** Victoire en attente d'envoi (coupure réseau à la fin). */
  pendingOutcome?: MissionOutcome;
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
  openBooster: (boosterId: string) => Promise<ActionResult<BoosterResult>>;
  startMission: (missionKey: string) => void;
  completeMission: (missionKey: string, outcome: MissionOutcome) => Promise<CompletionResult>;
  inspectResumedRun: (missionKey: string) => ResumedRunInspection;
  refresh: () => void;
}

export interface ServerEconomyCallbacks {
  /** Récompense validée après coup (victoire envoyée au retour du réseau). */
  onLateReward?: (reward: MissionRewardBreakdown) => void;
  /** Ancienne économie locale importée sur le compte. */
  onLegacyImported?: (imported: { itemIds: string[]; balance: number }) => void;
}

const NOTE_GUEST = 'Mission non récompensée : connectez-vous (Paramètres) pour gagner des Sceaux.';
const NOTE_OFFLINE = 'Mission lancée hors connexion : aucune récompense.';
const NOTE_EXPIRED =
  'Jeton de mission expiré (> 3 h) : relancez la mission pour gagner des Sceaux.';
const NOTE_NO_TOKEN =
  'Partie reprise sans jeton serveur actif : relancez la mission pour gagner des Sceaux.';
const NOTE_LATE =
  'Serveur injoignable : la victoire sera validée au retour de la connexion (3 h max).';

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // stockage indisponible
  }
}

function loadCachedState(userId: string | null): ServerEconomyState | null {
  const cached = readJson<{ userId: string; state: ServerEconomyState }>(STATE_CACHE_KEY);
  return cached && userId && cached.userId === userId ? cached.state : null;
}

/** Ancienne économie locale encore présente et non vide (à importer une fois). */
function readLegacyEconomy() {
  try {
    const raw = window.localStorage.getItem(ECONOMY_STORAGE_KEY);
    if (!raw) return null;
    const eco = parseEconomy(raw);
    return eco.balance > 0 || eco.purchasedIds.length > 0 ? eco : null;
  } catch {
    return null;
  }
}

/**
 * Économie autoritaire serveur : solde, inventaire, jetons de mission.
 * Le jeu ne dépend jamais de ce hook pour être jouable : il ne gère que les gains et achats.
 */
export function useServerEconomy(
  userId: string | null,
  callbacks: ServerEconomyCallbacks = {},
): ServerEconomyApi {
  const [state, setState] = useState<ServerEconomyState | null>(() => loadCachedState(userId));
  const [reachable, setReachable] = useState(true);
  const [busy, setBusy] = useState(false);
  const userRef = useRef(userId);
  userRef.current = userId;
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const startPromiseRef = useRef<Promise<void> | null>(null);

  const mode: EconomyMode = !pb ? 'local' : !userId ? 'guest' : reachable ? 'online' : 'offline';

  const accept = useCallback((next: ServerEconomyState) => {
    const uid = userRef.current;
    if (!uid) return;
    setState(next);
    setReachable(true);
    writeJson(STATE_CACHE_KEY, { userId: uid, state: next });
  }, []);

  const handleError = useCallback((err: unknown): string => {
    const e = err instanceof EconomyError ? err : new EconomyError(String(err), 0);
    if (e.isNetwork) setReachable(false);
    return e.message;
  }, []);

  /** Envoie une victoire restée en attente (coupure réseau en fin de mission). */
  const flushPendingCompletion = useCallback(async () => {
    const client = pb;
    const entry = readJson<MissionRunEntry>(RUN_KEY);
    if (!client || !entry?.pendingOutcome || !entry.token || entry.userId !== userRef.current) {
      return;
    }
    try {
      const res = await economyApi.completeMission(client, entry.token, entry.pendingOutcome);
      writeJson(RUN_KEY, null);
      accept(res.state);
      callbacksRef.current.onLateReward?.(res.reward);
    } catch (err) {
      const keepToken =
        err instanceof EconomyError && (err.isNetwork || err.code === 'RUN_TOO_FAST');
      if (!keepToken) writeJson(RUN_KEY, null);
      handleError(err);
    }
  }, [accept, handleError]);

  const refreshInFlightRef = useRef<Promise<void> | null>(null);

  const refresh = useCallback((): Promise<void> => {
    const client = pb;
    if (!client || !userRef.current) return Promise.resolve();
    // Dédoublonne les rafraîchissements simultanés (montage, retour réseau, changement de compte).
    if (refreshInFlightRef.current) return refreshInFlightRef.current;
    const run = (async () => {
      try {
        let next = await economyApi.state(client);
        const legacy = readLegacyEconomy();
        if (legacy && !next.legacyImported) {
          let clearLegacy = true;
          try {
            const res = await economyApi.legacyImport(client, legacy);
            next = res.state;
            callbacksRef.current.onLegacyImported?.(res.imported);
          } catch (err) {
            if (err instanceof EconomyError && err.status === 409) {
              // Déjà importé (autre onglet/appareil) → on oublie simplement l'ancien stock.
              next = await economyApi.state(client);
            } else if (err instanceof EconomyError && err.status === 410) {
              // Fenêtre d'import expirée → ne plus tenter d'importer.
              clearLegacy = true;
            } else if (err instanceof EconomyError && err.status === 403) {
              // Import désactivé sur ce serveur → on ignore sans bloquer la synchro.
              clearLegacy = false;
            } else {
              throw err;
            }
          }
          if (clearLegacy) writeJson(ECONOMY_STORAGE_KEY, null);
        }
        accept(next);
        await flushPendingCompletion();
      } catch (err) {
        handleError(err);
      } finally {
        refreshInFlightRef.current = null;
      }
    })();
    refreshInFlightRef.current = run;
    return run;
  }, [accept, flushPendingCompletion, handleError]);

  // Changement de compte : cache du bon joueur puis rafraîchissement.
  useEffect(() => {
    setState(loadCachedState(userId));
    setReachable(true);
    if (userId) void refresh();
  }, [userId, refresh]);

  useEffect(() => {
    if (!pb) return undefined;
    const onOnline = () => void refresh();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [refresh]);

  const buy = useCallback(
    async (itemId: string): Promise<ActionResult> => {
      const client = pb;
      if (!client || !userRef.current) {
        return { ok: false, message: 'Connectez-vous (Paramètres) pour acheter.' };
      }
      setBusy(true);
      try {
        const res = await economyApi.buy(client, itemId, newIdempotencyKey());
        accept(res.state);
        return { ok: true, message: res.purchase.message };
      } catch (err) {
        return { ok: false, message: handleError(err) };
      } finally {
        setBusy(false);
      }
    },
    [accept, handleError],
  );

  const openBooster = useCallback(
    async (boosterId: string): Promise<ActionResult<BoosterResult>> => {
      const client = pb;
      if (!client || !userRef.current) {
        return { ok: false, message: 'Connectez-vous (Paramètres) pour ouvrir un reliquaire.' };
      }
      setBusy(true);
      try {
        const res = await economyApi.openBooster(client, boosterId, newIdempotencyKey());
        accept(res.state);
        return { ok: true, message: '', data: res.booster };
      } catch (err) {
        return { ok: false, message: handleError(err) };
      } finally {
        setBusy(false);
      }
    },
    [accept, handleError],
  );

  const startMission = useCallback(
    (missionKey: string) => {
      const client = pb;
      const uid = userRef.current;
      if (!client) return;
      // Une victoire encore en attente d'envoi est abandonnée par le nouveau départ.
      if (!uid) {
        writeJson(RUN_KEY, { userId: null, missionKey, token: null, note: NOTE_GUEST });
        startPromiseRef.current = null;
        return;
      }
      writeJson(RUN_KEY, { userId: uid, missionKey, token: null, note: NOTE_OFFLINE });
      startPromiseRef.current = economyApi
        .startMission(client, missionKey)
        .then((res) => {
          setReachable(true);
          writeJson(RUN_KEY, {
            userId: uid,
            missionKey,
            token: res.token,
            startedAt: res.token ? Date.now() : undefined,
            note: res.token ? null : (res.reason ?? 'Mission non récompensable.'),
          });
        })
        .catch((err: unknown) => {
          handleError(err);
        });
    },
    [handleError],
  );

  const completeMission = useCallback(
    async (missionKey: string, outcome: MissionOutcome): Promise<CompletionResult> => {
      const client = pb;
      if (!client) return { reward: null, note: null };
      if (startPromiseRef.current) await startPromiseRef.current;
      const entry = readJson<MissionRunEntry>(RUN_KEY);
      if (!entry || entry.missionKey !== missionKey || entry.userId !== userRef.current) {
        return {
          reward: null,
          note: userRef.current ? NOTE_OFFLINE : NOTE_GUEST,
        };
      }
      if (!entry.token) {
        writeJson(RUN_KEY, null);
        return { reward: null, note: entry.note ?? NOTE_OFFLINE };
      }
      try {
        const res = await economyApi.completeMission(client, entry.token, outcome);
        writeJson(RUN_KEY, null);
        accept(res.state);
        return { reward: res.reward, note: null };
      } catch (err) {
        const message = handleError(err);
        if (err instanceof EconomyError && err.isNetwork) {
          writeJson(RUN_KEY, { ...entry, pendingOutcome: outcome });
          return { reward: null, note: NOTE_LATE };
        }
        if (err instanceof EconomyError && err.code === 'RUN_TOO_FAST') {
          writeJson(RUN_KEY, { ...entry, pendingOutcome: outcome });
          return { reward: null, note: message };
        }
        writeJson(RUN_KEY, null);
        return { reward: null, note: `Mission non récompensée : ${message}` };
      }
    },
    [accept, handleError],
  );

  const inspectResumedRun = useCallback((missionKey: string): ResumedRunInspection => {
    const client = pb;
    const uid = userRef.current;
    if (!client || !uid) return { status: 'not-applicable', note: null };
    const entry = readJson<MissionRunEntry>(RUN_KEY);
    if (!entry || entry.userId !== uid || entry.missionKey !== missionKey) {
      return { status: 'missing', note: NOTE_NO_TOKEN };
    }
    if (!entry.token) {
      return { status: 'missing', note: entry.note ?? NOTE_NO_TOKEN };
    }
    if (isMissionRunExpired(entry.startedAt)) {
      writeJson(RUN_KEY, { userId: uid, missionKey, token: null, note: NOTE_EXPIRED });
      return { status: 'expired', note: NOTE_EXPIRED };
    }
    return { status: 'ok', note: null };
  }, []);

  const refreshNow = useCallback(() => void refresh(), [refresh]);

  return useMemo(
    () => ({
      mode,
      state,
      busy,
      buy,
      openBooster,
      startMission,
      completeMission,
      inspectResumedRun,
      refresh: refreshNow,
    }),
    [
      mode,
      state,
      busy,
      buy,
      openBooster,
      startMission,
      completeMission,
      inspectResumedRun,
      refreshNow,
    ],
  );
}
