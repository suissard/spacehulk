import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ClientResponseError } from 'pocketbase';
import { pb } from '../net/pocketbase';
import { serverStatus, useServerStatus } from '../net/serverStatus';
import {
  fetchRemoteDoc,
  isNetworkError,
  loadSyncMeta,
  pushRemoteDoc,
  saveSyncMeta,
} from '../net/cloudSync';
import {
  SYNC_KINDS,
  createDefaultPayload,
  createDefaultSyncMeta,
  purgeSessionStorage,
  resolveDoc,
  type SyncKind,
  type SyncPayloads,
} from '../net/syncMerge';

/**
 * - `disabled` : aucun serveur configuré (VITE_PB_URL vide), jeu 100 % local.
 * - `guest` : serveur configuré mais joueur non connecté.
 * - `offline` : connecté mais serveur injoignable ; les modifications seront envoyées plus tard.
 */
export type CloudStatus = 'disabled' | 'guest' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudSyncApi {
  enabled: boolean;
  userId: string | null;
  email: string | null;
  status: CloudStatus;
  lastSyncAt: number | null;
  error: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  register: (email: string, password: string, passwordConfirm?: string) => Promise<boolean>;
  logout: () => void;
  syncNow: () => void;
  /**
   * Pousse une remise à zéro sur PocketBase (avec pierre tombale `resetAt`) puis applique
   * localement les documents réinitialisés. Échoue sans modifier le local si le serveur échoue.
   */
  commitResetDocs: (
    patches: Partial<SyncPayloads>,
    resetAt: number,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
}

type Appliers = { [K in SyncKind]: (value: SyncPayloads[K]) => void };

const SERVER_DOWN_MESSAGE = 'Serveur hors ligne : connexion et création de compte indisponibles.';

/** Délai de regroupement des envois après une modification locale. */
const PUSH_DEBOUNCE_MS = 2000;

function currentUser(): { id: string; email: string | null } | null {
  const record = pb?.authStore.isValid ? pb.authStore.record : null;
  if (!record) return null;
  return { id: record.id, email: typeof record.email === 'string' ? record.email : null };
}

export function describeAuthError(err: unknown, mode: 'login' | 'register'): string {
  if (isNetworkError(err)) return 'Serveur injoignable. Réessayez une fois en ligne.';
  if (err instanceof ClientResponseError) {
    const data = (err.response?.data ?? {}) as Record<string, { code?: string } | undefined>;
    if (mode === 'register') {
      if (data.email?.code === 'validation_not_unique')
        return 'Un compte existe déjà avec cet email.';
      if (data.email) return 'Adresse email invalide.';
      if (data.passwordConfirm) return 'Les mots de passe ne correspondent pas.';
      if (data.password) return 'Mot de passe trop court (8 caractères minimum).';
    }
    if (mode === 'login' && err.status === 400) return 'Email ou mot de passe incorrect.';
    if (err.status === 429) return 'Trop de tentatives, patientez un instant.';
  }
  return 'Une erreur inattendue est survenue.';
}

export interface UseCloudSyncOptions {
  /** Rappel invoqué à la déconnexion pour réinitialiser les états mémoire hors `SYNC_KINDS`. */
  onLogout?: () => void;
  /** Observateur de transitions de statut (utile pour tests/diagnostics). */
  onStatusChange?: (status: CloudStatus) => void;
}

/**
 * Synchronise les données de confort (progression, escouade, peinture) avec PocketBase.
 * Le jeu reste entièrement jouable sans serveur : le localStorage reste la source immédiate,
 * le serveur sert de sauvegarde et de partage entre appareils.
 */
export function useCloudSync(
  values: SyncPayloads,
  apply: Appliers,
  options?: UseCloudSyncOptions,
): CloudSyncApi {
  const [user, setUser] = useState(currentUser);
  const [status, setStatusState] = useState<CloudStatus>(() =>
    !pb ? 'disabled' : currentUser() ? 'syncing' : 'guest',
  );
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const valuesRef = useRef(values);
  valuesRef.current = values;
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const prevValuesRef = useRef(values);
  const metaRef = useRef(loadSyncMeta());
  const applyingRemoteRef = useRef(new Set<SyncKind>());
  const runningRef = useRef(false);
  const rerunRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const userRef = useRef(user);
  userRef.current = user;
  // Compteur d'époque incrémenté à chaque déconnexion / changement de compte pour invalider toute synchro en vol (A7).
  const authEpochRef = useRef(0);

  const setStatus = useCallback((next: CloudStatus) => {
    setStatusState(next);
    optionsRef.current?.onStatusChange?.(next);
  }, []);

  const syncAll = useCallback(async () => {
    const client = pb;
    const u = userRef.current;
    if (!client || !u) return;
    if (runningRef.current) {
      rerunRef.current = true;
      return;
    }
    const epoch = authEpochRef.current;
    const isStale = () => authEpochRef.current !== epoch || userRef.current?.id !== u.id;
    runningRef.current = true;
    setStatus('syncing');
    try {
      const meta = metaRef.current;
      const sameOwner = meta.userId === null || meta.userId === u.id;
      for (const kind of SYNC_KINDS) {
        if (isStale()) return;
        const remote = await fetchRemoteDoc(client, kind, u.id);
        if (isStale()) return;
        const local = valuesRef.current[kind];
        const res = resolveDoc(kind, local, meta.docs[kind], remote?.envelope ?? null, sameOwner);
        if (res.changedLocally) {
          applyingRemoteRef.current.add(kind);
          (applyRef.current[kind] as (v: typeof res.value) => void)(res.value);
          valuesRef.current = { ...valuesRef.current, [kind]: res.value };
        }
        let recordId = remote?.recordId ?? (sameOwner ? meta.docs[kind].recordId : undefined);
        if (res.push) {
          recordId = await pushRemoteDoc(
            client,
            kind,
            u.id,
            {
              v: 1,
              updatedAt: res.updatedAt,
              ...(res.resetAt ? { resetAt: res.resetAt } : {}),
              payload: res.value,
            },
            recordId,
          );
          if (isStale()) return;
        }
        // Modifié pendant l'aller-retour réseau : rester « dirty » pour le prochain passage.
        const expected = res.changedLocally ? res.value : local;
        const touchedMeanwhile = valuesRef.current[kind] !== expected;
        meta.docs[kind] = {
          updatedAt: touchedMeanwhile ? meta.docs[kind].updatedAt : res.updatedAt,
          dirty: touchedMeanwhile,
          recordId,
          ...(res.resetAt
            ? { resetAt: res.resetAt }
            : meta.docs[kind].resetAt
              ? { resetAt: meta.docs[kind].resetAt }
              : {}),
        };
      }
      if (isStale()) return;
      meta.userId = u.id;
      saveSyncMeta(meta);
      setStatus('synced');
      setError(null);
      setLastSyncAt(Date.now());
    } catch (err) {
      if (isStale()) return;
      saveSyncMeta(metaRef.current);
      if (isNetworkError(err)) {
        serverStatus.reportNetworkFailure();
        setStatus('offline');
      } else if (err instanceof ClientResponseError && err.status === 401) {
        pb?.authStore.clear();
      } else {
        setStatus('error');
        setError('Synchronisation impossible pour le moment.');
      }
    } finally {
      runningRef.current = false;
      if (rerunRef.current) {
        rerunRef.current = false;
        if (!isStale()) void syncAll();
      }
    }
  }, [setStatus]);

  const schedulePush = useCallback(() => {
    if (!pb || !userRef.current) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void syncAll();
    }, PUSH_DEBOUNCE_MS);
  }, [syncAll]);

  // Modifications locales → marquer « dirty » et programmer un envoi.
  useEffect(() => {
    const prev = prevValuesRef.current;
    prevValuesRef.current = values;
    let changed = false;
    for (const kind of SYNC_KINDS) {
      if (values[kind] === prev[kind]) continue;
      if (applyingRemoteRef.current.delete(kind)) continue;
      metaRef.current.docs[kind] = {
        ...metaRef.current.docs[kind],
        dirty: true,
        updatedAt: Date.now(),
      };
      changed = true;
    }
    if (changed) {
      saveSyncMeta(metaRef.current);
      schedulePush();
    }
  }, [values, schedulePush]);

  // Suivi de la session PocketBase.
  useEffect(() => {
    if (!pb) return undefined;
    const unsubscribe = pb.authStore.onChange(() => {
      const next = currentUser();
      if (next?.id !== userRef.current?.id) {
        authEpochRef.current += 1;
        rerunRef.current = false;
        userRef.current = next;
      }
      setUser((prev) => (prev?.id === next?.id && prev?.email === next?.email ? prev : next));
      if (!next) setStatus('guest');
    });
    // Valide le jeton mémorisé au démarrage (compte supprimé, jeton expiré…).
    if (pb.authStore.isValid) {
      pb.collection('users')
        .authRefresh()
        .catch((err: unknown) => {
          if (err instanceof ClientResponseError && (err.status === 401 || err.status === 403)) {
            pb?.authStore.clear();
          }
        });
    }
    return unsubscribe;
  }, [setStatus]);

  // Connexion / changement de compte → synchro complète.
  useEffect(() => {
    if (user) void syncAll();
  }, [user, syncAll]);

  // Retour du serveur (suivi de connexion) → renvoyer ce qui attend.
  const server = useServerStatus();
  const prevServerStatusRef = useRef(server.status);
  useEffect(() => {
    const prev = prevServerStatusRef.current;
    prevServerStatusRef.current = server.status;
    if (server.status === prev) return;
    if (server.status === 'online') {
      setError(null);
      if (userRef.current) void syncAll();
    }
    if (server.status === 'offline' && userRef.current) setStatus('offline');
  }, [server.status, syncAll, setStatus]);

  // Retour du réseau → renvoyer ce qui attend.
  useEffect(() => {
    if (!pb) return undefined;
    const onOnline = () => void syncAll();
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [syncAll]);

  const login = useCallback(async (email: string, password: string) => {
    if (!pb) return false;
    if (serverStatus.getSnapshot().status === 'offline') {
      setError(SERVER_DOWN_MESSAGE);
      return false;
    }
    try {
      await pb.collection('users').authWithPassword(email.trim(), password);
      setError(null);
      return true;
    } catch (err) {
      if (isNetworkError(err)) serverStatus.reportNetworkFailure();
      setError(describeAuthError(err, 'login'));
      return false;
    }
  }, []);

  const register = useCallback(
    async (email: string, password: string, passwordConfirm: string = password) => {
      if (!pb) return false;
      if (serverStatus.getSnapshot().status === 'offline') {
        setError(SERVER_DOWN_MESSAGE);
        return false;
      }
      try {
        // La confirmation saisie est transmise telle quelle : PocketBase la revalide.
        await pb.collection('users').create({ email: email.trim(), password, passwordConfirm });
      } catch (err) {
        if (isNetworkError(err)) serverStatus.reportNetworkFailure();
        setError(describeAuthError(err, 'register'));
        return false;
      }
      return login(email, password);
    },
    [login],
  );

  const logout = useCallback(() => {
    authEpochRef.current += 1;
    rerunRef.current = false;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    userRef.current = null;
    setUser(null);
    setStatus('guest');
    pb?.authStore.clear();
    metaRef.current = createDefaultSyncMeta();
    // Réinitialise l'état en mémoire des documents de session avant de purger localStorage.
    for (const kind of SYNC_KINDS) {
      const resetValue = createDefaultPayload(kind);
      applyingRemoteRef.current.add(kind);
      (applyRef.current[kind] as (v: typeof resetValue) => void)(resetValue);
      valuesRef.current = { ...valuesRef.current, [kind]: resetValue };
    }
    optionsRef.current?.onLogout?.();
    purgeSessionStorage();
    setError(null);
    setLastSyncAt(null);
  }, [setStatus]);

  const syncNow = useCallback(() => void syncAll(), [syncAll]);

  const commitResetDocs = useCallback(
    async (
      patches: Partial<SyncPayloads>,
      resetAt: number,
    ): Promise<{ ok: true } | { ok: false; message: string }> => {
      const kinds = (Object.keys(patches) as SyncKind[]).filter((k) => k in patches);
      const client = pb;
      const u = userRef.current;

      if (client && u) {
        if (serverStatus.getSnapshot().status === 'offline') {
          return {
            ok: false,
            message:
              'Serveur injoignable : remise à zéro annulée pour éviter toute divergence.',
          };
        }
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        const pushedRecordIds: Partial<Record<SyncKind, string>> = {};
        try {
          for (const kind of kinds) {
            const payload = patches[kind] as SyncPayloads[typeof kind];
            const prevRecId = metaRef.current.docs[kind]?.recordId;
            const recId = await pushRemoteDoc(
              client,
              kind,
              u.id,
              { v: 1, updatedAt: resetAt, resetAt, payload },
              prevRecId,
            );
            pushedRecordIds[kind] = recId;
          }
        } catch (err) {
          if (isNetworkError(err)) {
            serverStatus.reportNetworkFailure();
            setStatus('offline');
          }
          return {
            ok: false,
            message:
              'Serveur injoignable ou erreur de synchronisation : aucune donnée locale n’a été effacée.',
          };
        }

        const meta = metaRef.current;
        for (const kind of kinds) {
          meta.docs[kind] = {
            updatedAt: resetAt,
            dirty: false,
            recordId: pushedRecordIds[kind] ?? meta.docs[kind]?.recordId,
            resetAt,
          };
        }
        meta.userId = u.id;
        saveSyncMeta(meta);
        setStatus('synced');
        setError(null);
        setLastSyncAt(Date.now());
      }

      for (const kind of kinds) {
        const nextValue = patches[kind] as SyncPayloads[typeof kind];
        applyingRemoteRef.current.add(kind);
        (applyRef.current[kind] as (v: typeof nextValue) => void)(nextValue);
        valuesRef.current = { ...valuesRef.current, [kind]: nextValue };
      }
      return { ok: true };
    },
    [setStatus],
  );

  const email = user?.email ?? null;
  const userId = user?.id ?? null;
  return useMemo(
    () => ({
      enabled: pb !== null,
      userId,
      email,
      status,
      lastSyncAt,
      error,
      login,
      register,
      logout,
      syncNow,
      commitResetDocs,
    }),
    [userId, email, status, lastSyncAt, error, login, register, logout, syncNow, commitResetDocs],
  );
}

export const CloudSyncContext = createContext<CloudSyncApi | null>(null);

export function useCloud(): CloudSyncApi {
  const ctx = useContext(CloudSyncContext);
  if (!ctx) throw new Error('useCloud must be used inside <GameProvider>');
  return ctx;
}
