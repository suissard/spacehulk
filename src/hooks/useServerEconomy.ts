import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MissionOutcome } from '../economy/rules';
import type { ArmorId, LoadoutId } from '../game/types';
import type { BoosterResult, ServerEconomyState } from '../net/economyApi';
import { pb } from '../net/pocketbase';
import { serverStatus, useServerStatus } from '../net/serverStatus';
import {
  RUN_KEY,
  defaultEconomyStorage,
  loadCachedServerEconomyState,
} from '../storage/serverEconomyStorage';
import {
  NOTE_SERVER_DOWN,
  RETRY_MARGIN_MS,
  createServerEconomyController,
  isMissionRunExpired,
  pendingRetryDelayMs,
  type ActionResult,
  type CompletionResult,
  type EconomyApiClient,
  type EconomyController,
  type EconomyControllerDeps,
  type EconomyMode,
  type MissionRunEntry,
  type PendingCompletionEntry,
  type ResumedRunInspection,
  type ServerEconomyApi,
  type ServerEconomyCallbacks,
  type StorageLike,
} from './serverEconomyController';

export {
  RETRY_MARGIN_MS,
  createServerEconomyController,
  isMissionRunExpired,
  pendingRetryDelayMs,
  type ActionResult,
  type CompletionResult,
  type EconomyApiClient,
  type EconomyController,
  type EconomyControllerDeps,
  type EconomyMode,
  type MissionRunEntry,
  type PendingCompletionEntry,
  type ResumedRunInspection,
  type ServerEconomyApi,
  type ServerEconomyCallbacks,
  type StorageLike,
};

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
    loadCachedServerEconomyState(defaultEconomyStorage(), userId),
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
  const resetDomains = useCallback(
    (
      domains: readonly ('progression' | 'economy' | 'squad' | 'stats')[],
    ): Promise<ActionResult<ServerEconomyState>> =>
      serverStatus.getSnapshot().status === 'offline'
        ? Promise.resolve({ ok: false, message: NOTE_SERVER_DOWN })
        : controllerRef.current!.resetDomains(domains),
    [],
  );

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
      resetDomains,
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
      resetDomains,
    ],
  );
}
