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
import { progressionFromKeys } from '../economy/rules';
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
  resetVictoryState: () => void;
  recordVictory: (params: {
    mission: MissionDef;
    turns: number;
    kills: number;
    marinesAlive: number;
    squadTotal: number;
  }) => void;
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

  const serverEconomy = useServerEconomy(cloud.userId, {
    onLateReward: (reward) =>
      notifyRef.current(
        `⚜ Victoire validée : +${reward.total} Sceaux de Pureté crédités.`,
        'success',
      ),
    onLegacyImported: (imported) =>
      notifyRef.current(
        `⚜ Anciens Sceaux importés sur votre compte : ${imported.balance} ⚜ et ${imported.itemIds.length} objet(s).`,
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
  }, []);

  const recordVictory = useCallback(
    ({
      mission,
      turns,
      kills,
      marinesAlive,
      squadTotal,
    }: {
      mission: MissionDef;
      turns: number;
      kills: number;
      marinesAlive: number;
      squadTotal: number;
    }) => {
      const missionKey = getMissionProgressKey(mission);
      const prevProg = progressionRef.current;
      const isFirstClear = !prevProg.completed[missionKey];
      const nextProg = recordMissionVictory(prevProg, {
        missionKey,
        missionNumber: mission.isProcedural ? mission.missionNumber : undefined,
        turns,
        kills,
        marinesAlive,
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
          .completeMission(missionKey, { kills, marinesAlive, squadTotal, turns })
          .then((res) => {
            setLastVictoryReward(res.reward);
            setVictoryRewardNote(res.note);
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
        marinesAlive,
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

  const buyShopItem = useCallback(
    async (itemId: string): Promise<{ ok: boolean; message: string }> => {
      const eco = serverEconomyRef.current;
      if (eco.mode !== 'local') {
        if (eco.mode === 'guest') {
          const message = 'Connectez-vous (Paramètres) pour acheter avec vos Sceaux.';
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
        const message = 'Les reliquaires nécessitent un compte connecté au serveur.';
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
      resetVictoryState,
      recordVictory,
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
      resetVictoryState,
      recordVictory,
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
