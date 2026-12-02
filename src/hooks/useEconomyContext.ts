import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import type { ProgressionData } from '../domain/progression';
import {
  getKitDef,
  kitsValue,
  progressionFromKeys,
  sanitizeKitStock,
  type KitSettlement,
  type KitStock,
} from '../economy/rules';
import { computeDifficultyProfile } from '../game/generator';
import {
  calculateMissionReward,
  creditCurrency,
  getPurchasedLoadoutIds,
  purchaseShopItem,
  type EconomyData,
  type MissionRewardBreakdown,
  type PurchaseResult,
} from '../game/shop';
import type { LoadoutId, MissionDef } from '../game/types';
import { getNewlyUnlockedLoadouts, getUnlockedLoadoutList } from '../game/unlocks';
import type { BoosterResult } from '../net/economyApi';
import { loadEconomy, saveEconomy } from '../storage/economyStorage';
import {
  getMissionProgressKey,
  recordMissionVictory,
  saveProgression,
} from '../utils/progression';
import { usePreferences } from './usePreferencesContext';
import {
  useServerEconomy,
  type EconomyMode,
  type ServerEconomyApi,
} from './useServerEconomy';
import { useUiOverlay } from './useUiOverlayContext';

export interface EconomyContextValue {
  economy: EconomyData;
  economyRef: MutableRefObject<EconomyData>;
  economyMode: EconomyMode;
  shopProgression: ProgressionData;
  roleProgressionRef: MutableRefObject<ProgressionData>;
  economyBusy: boolean;
  victoryRewardNote: string | null;
  purchasedLoadouts: readonly LoadoutId[];
  lastVictoryReward: MissionRewardBreakdown | null;
  unlockedLoadouts: readonly LoadoutId[];
  newlyUnlockedLoadouts: readonly LoadoutId[];
  serverEconomyRef: MutableRefObject<ServerEconomyApi>;
  buyShopItem: (itemId: string) => Promise<{ ok: boolean; message: string }>;
  openBooster: (
    boosterId: string,
  ) => Promise<{ ok: boolean; message: string; data?: BoosterResult }>;
  /** Stock de dotations d'armes (serveur). */
  kitStock: KitStock;
  /** Vrai si les dotations sont exigées au déploiement (compte connecté, serveur joignable). */
  kitsEnforced: boolean;
  kitStockRef: MutableRefObject<KitStock | null>;
  /** Bilan des dotations de la dernière mission clôturée (rendues / perdues). */
  lastKitSettlement: KitSettlement | null;
  buyKit: (loadoutId: LoadoutId, quantity: number) => Promise<{ ok: boolean; message: string }>;
  resetVictoryState: () => void;
  recordVictory: (params: MissionEndParams) => void;
  recordDefeat: (params: MissionEndParams) => void;
}

export interface MissionEndParams {
  mission: MissionDef;
  turns: number;
  kills: number;
  salvagersAlive: number;
  squadTotal: number;
  /** Dotations portées par les survivants (hors prêts de contrat). */
  survivingKits?: LoadoutId[];
}

/** Résumé lisible d'un bilan de dotations, sinon null s'il n'y avait rien d'engagé. */
export function describeKitSettlement(settlement: KitSettlement | null | undefined): string | null {
  if (!settlement) return null;
  const { returned, lost } = settlement;
  if (returned.length === 0 && lost.length === 0) return null;
  const names = (ids: readonly LoadoutId[]) =>
    ids.map((id) => getKitDef(id)?.name ?? id).join(', ');
  const parts: string[] = [];
  if (lost.length > 0) {
    parts.push(`${lost.length} perdue${lost.length > 1 ? 's' : ''} (${names(lost)}, ${kitsValue(lost)} ¤)`);
  }
  if (returned.length > 0) {
    parts.push(`${returned.length} récupérée${returned.length > 1 ? 's' : ''}`);
  }
  return `Dotations : ${parts.join(' · ')}.`;
}

const EconomyContext = createContext<EconomyContextValue | null>(null);

export function EconomyProvider({ children }: { children: ReactNode }) {
  const { notify } = useUiOverlay();
  const { cloud, progression, progressionRef, setProgression } = usePreferences();

  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  const [localEconomy, setLocalEconomy] = useState<EconomyData>(() => loadEconomy());
  const [victoryRewardNote, setVictoryRewardNote] = useState<string | null>(null);
  const [lastVictoryReward, setLastVictoryReward] = useState<MissionRewardBreakdown | null>(null);
  const [newlyUnlockedLoadouts, setNewlyUnlockedLoadouts] = useState<readonly LoadoutId[]>([]);
  const [lastKitSettlement, setLastKitSettlement] = useState<KitSettlement | null>(null);

  const serverEconomy = useServerEconomy(cloud.userId, {
    onLateReward: (reward) =>
      notifyRef.current(
        `¤ Contrat validé : +${reward.total} Crédits de Salvage crédités.`,
        'success',
      ),
    onLegacyImported: (imported) =>
      notifyRef.current(
        `¤ Anciens Crédits importés sur votre compte : ${imported.balance} ¤ et ${imported.itemIds.length} objet(s).`,
        'success',
      ),
    onMultiTabConflict: () =>
      notifyRef.current(
        '⚠️ Une autre mission a été lancée dans un autre onglet : le jeton de cet onglet ne sera plus récompensé.',
        'warning',
      ),
  });
  const serverEconomyRef = useRef(serverEconomy);
  serverEconomyRef.current = serverEconomy;

  const economyMode = serverEconomy.mode;
  const serverState = serverEconomy.state;

  const economy = useMemo<EconomyData>(() => {
    if (economyMode === 'local') return localEconomy;
    if ((economyMode === 'online' || economyMode === 'offline') && serverState) {
      return {
        version: localEconomy.version,
        balance: serverState.balance,
        totalEarned: serverState.totalEarned,
        purchasedIds: serverState.inventory,
      };
    }
    return { version: localEconomy.version, balance: 0, totalEarned: 0, purchasedIds: [] };
  }, [economyMode, serverState, localEconomy]);

  const economyRef = useRef(economy);

  const shopProgression = useMemo<ProgressionData>(() => {
    if (economyMode === 'local') return progression;
    if ((economyMode === 'online' || economyMode === 'offline') && serverState) {
      return progressionFromKeys(serverState.validatedMissions);
    }
    return { version: progression.version, completed: {} };
  }, [economyMode, serverState, progression]);

  const kitsEnforced = economyMode === 'online' && serverState !== null;
  const kitStock = useMemo<KitStock>(
    () => sanitizeKitStock(serverState?.kits ?? null),
    [serverState],
  );
  /** `null` = dotations non exigées (déploiement libre, aucune réservation). */
  const kitStockRef = useRef<KitStock | null>(kitsEnforced ? kitStock : null);
  useEffect(() => {
    kitStockRef.current = kitsEnforced ? kitStock : null;
  }, [kitsEnforced, kitStock]);

  const roleProgression =
    economyMode === 'online' || economyMode === 'offline' ? shopProgression : progression;
  const roleProgressionRef = useRef(roleProgression);

  useEffect(() => {
    economyRef.current = economy;
    roleProgressionRef.current = roleProgression;
  }, [economy, roleProgression]);

  const purchasedLoadouts = useMemo(() => getPurchasedLoadoutIds(economy), [economy]);
  const unlockedLoadouts = useMemo(
    () => getUnlockedLoadoutList(roleProgression, purchasedLoadouts),
    [roleProgression, purchasedLoadouts],
  );

  const resetVictoryState = useCallback(() => {
    setLastVictoryReward(null);
    setVictoryRewardNote(null);
    setNewlyUnlockedLoadouts([]);
    setLastKitSettlement(null);
  }, []);

  const recordVictory = useCallback(
    ({ mission, turns, kills, salvagersAlive, squadTotal, survivingKits }: MissionEndParams) => {
      const missionKey = getMissionProgressKey(mission);
      const prevProg = progressionRef.current;
      const isFirstClear = !prevProg.completed[missionKey];
      const nextProg = recordMissionVictory(prevProg, {
        missionKey,
        missionNumber: mission.isProcedural ? mission.missionNumber : undefined,
        turns,
        kills,
        salvagersAlive,
      });
      const purchasedIds = getPurchasedLoadoutIds(economyRef.current);
      const newly = getNewlyUnlockedLoadouts(prevProg, nextProg, purchasedIds);
      saveProgression(nextProg);
      setProgression(nextProg);
      setNewlyUnlockedLoadouts(newly);

      if (serverEconomyRef.current.mode !== 'local') {
        setLastVictoryReward(null);
        setVictoryRewardNote('Validation de la récompense auprès du serveur…');
        void serverEconomyRef.current
          .completeMission(missionKey, { kills, salvagersAlive, squadTotal, turns, survivingKits })
          .then((res) => {
            setLastVictoryReward(res.reward);
            setLastKitSettlement(res.kits ?? null);
            const kitNote = describeKitSettlement(res.kits);
            setVictoryRewardNote(
              [res.note, kitNote].filter((x): x is string => Boolean(x)).join(' ') || null,
            );
          });
        return;
      }

      const tier =
        mission.isProcedural && typeof mission.missionNumber === 'number'
          ? computeDifficultyProfile(mission.missionNumber).tier
          : 1;
      const reward = calculateMissionReward({
        isTutorial: mission.isTutorial,
        isProcedural: mission.isProcedural,
        tier,
        isFirstClear,
        kills,
        salvagersAlive,
        squadTotal,
      });
      const nextEcon = creditCurrency(economyRef.current, reward.total);
      economyRef.current = nextEcon;
      saveEconomy(nextEcon);
      setLocalEconomy(nextEcon);
      setLastVictoryReward(reward);
    },
    [progressionRef, setProgression],
  );

  const recordDefeat = useCallback(
    ({ mission, turns, kills, salvagersAlive, squadTotal, survivingKits }: MissionEndParams) => {
      const eco = serverEconomyRef.current;
      if (eco.mode === 'local') return;
      void eco
        .failMission(getMissionProgressKey(mission), {
          kills,
          salvagersAlive,
          squadTotal,
          turns,
          survivingKits,
        })
        .then((settlement) => {
          setLastKitSettlement(settlement);
          const note = describeKitSettlement(settlement);
          setVictoryRewardNote(note);
          if (note && settlement && settlement.lost.length > 0) notify(`⚔️ ${note}`, 'warning');
        });
    },
    [notify],
  );

  const buyKit = useCallback(
    async (loadoutId: LoadoutId, quantity: number): Promise<{ ok: boolean; message: string }> => {
      const eco = serverEconomyRef.current;
      if (eco.mode === 'local' || eco.mode === 'guest') {
        const message = 'Les dotations nécessitent un compte connecté au serveur.';
        notify(message, 'warning');
        return { ok: false, message };
      }
      const res = await eco.buyKit(loadoutId, quantity);
      notify(res.ok ? `🛒 ${res.message}` : res.message, res.ok ? 'success' : 'warning');
      return res;
    },
    [notify],
  );

  const buyShopItem = useCallback(
    async (itemId: string): Promise<{ ok: boolean; message: string }> => {
      const eco = serverEconomyRef.current;
      if (eco.mode !== 'local') {
        if (eco.mode === 'guest') {
          const message = 'Connectez-vous (Paramètres) pour acheter avec vos Crédits.';
          notify(message, 'warning');
          return { ok: false, message };
        }
        const res = await eco.buy(itemId);
        notify(res.ok ? `🛒 ${res.message}` : res.message, res.ok ? 'success' : 'warning');
        return res;
      }
      const result: PurchaseResult = purchaseShopItem(
        economyRef.current,
        itemId,
        progressionRef.current,
      );
      if (result.ok) {
        economyRef.current = result.economy;
        saveEconomy(result.economy);
        setLocalEconomy(result.economy);
        notify(`🛒 ${result.message}`, 'success');
      } else {
        notify(result.message, 'warning');
      }
      return { ok: result.ok, message: result.message };
    },
    [notify, progressionRef],
  );

  const openBooster = useCallback(
    async (boosterId: string) => {
      const eco = serverEconomyRef.current;
      if (eco.mode === 'local' || eco.mode === 'guest') {
        const message = 'Les conteneurs scellés nécessitent un compte connecté au serveur.';
        notify(message, 'warning');
        return { ok: false, message };
      }
      const res = await eco.openBooster(boosterId);
      if (!res.ok) notify(res.message, 'warning');
      return res;
    },
    [notify],
  );

  const value = useMemo<EconomyContextValue>(
    () => ({
      economy,
      economyRef,
      economyMode,
      shopProgression,
      roleProgressionRef,
      economyBusy: serverEconomy.busy,
      victoryRewardNote,
      purchasedLoadouts,
      lastVictoryReward,
      unlockedLoadouts,
      newlyUnlockedLoadouts,
      serverEconomyRef,
      buyShopItem,
      openBooster,
      kitStock,
      kitsEnforced,
      kitStockRef,
      lastKitSettlement,
      buyKit,
      resetVictoryState,
      recordVictory,
      recordDefeat,
    }),
    [
      economy,
      economyMode,
      shopProgression,
      serverEconomy.busy,
      victoryRewardNote,
      purchasedLoadouts,
      lastVictoryReward,
      unlockedLoadouts,
      newlyUnlockedLoadouts,
      buyShopItem,
      openBooster,
      kitStock,
      kitsEnforced,
      lastKitSettlement,
      buyKit,
      resetVictoryState,
      recordVictory,
      recordDefeat,
    ],
  );

  return createElement(EconomyContext.Provider, { value }, children);
}

export function useEconomy(): EconomyContextValue {
  const ctx = useContext(EconomyContext);
  if (!ctx) {
    throw new Error('useEconomy must be used inside <EconomyProvider>');
  }
  return ctx;
}
