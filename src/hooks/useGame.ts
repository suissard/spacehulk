import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CloudSyncContext, useCloudSync } from './useCloudSync';
import { useServerEconomy, type EconomyMode } from './useServerEconomy';
import { progressionFromKeys } from '../economy/rules';
import type { BoosterResult } from '../net/economyApi';
import type { SyncPayloads } from '../net/syncMerge';
import { getActionableDoorsForMarine, getSelectedMarine, type ActionableDoor } from '../game/board';
import { createInitialState } from '../game/engine';
import { computeDifficultyProfile } from '../game/generator';
import { getMissionByIndex, getProceduralMission } from '../game/missions';
import { RULES } from '../game/rules';
import {
  applyWeaponFinishToPalette,
  calculateMissionReward,
  creditCurrency,
  getPurchasedLoadoutIds,
  loadEconomy,
  purchaseShopItem,
  saveEconomy,
  type EconomyData,
  type MissionRewardBreakdown,
  type PurchaseResult,
  type WeaponFinishDef,
} from '../game/shop';
import {
  loadSquadLoadoutConfig,
  saveSquadLoadoutConfig,
  type SquadLoadoutMap,
} from '../game/squad';
import {
  TUTORIAL_MISSIONS,
  getNextTutorialMission,
  getTutorialMissionByStep,
} from '../game/tutorial';
import type { GameAction, GameState, LoadoutId, MissionDef, ToastTone } from '../game/types';
import { getNewlyUnlockedLoadouts, getUnlockedLoadoutList } from '../game/unlocks';
import type { ChapterPreset } from '../paint/palette';
import {
  cloneSquadPaintConfig,
  getTerminatorConfig,
  getTerminatorNamesByCode,
  loadSquadPaintConfig,
  saveSquadPaintConfig,
  type SquadPaintConfig,
} from '../paint/storage';
import { getMarineLoadoutId } from '../paint/terminatorSvg';
import type { VisualTimeline } from '../render/effects';
import { makeTerminatorLoadoutVariantKey, preloadSquadTerminatorVariants } from '../render/sprites';
import {
  loadAiSpeed,
  loadCleanMode,
  loadTimerEnabled,
  loadTimerSeconds,
  nextAiSpeed,
  saveAiSpeed,
  saveCleanMode,
  saveTimerEnabled,
  saveTimerSeconds,
  type AiSpeed,
  type CleanModePref,
} from '../utils/preferences';
import {
  getMissionProgressKey,
  loadProgression,
  recordMissionVictory,
  saveProgression,
  type ProgressionData,
} from '../utils/progression';
import { clearSavedGame, loadSavedGame, saveGame } from '../utils/savegame';
import { isGameRoutePath, ROUTES } from '../router/routes';
import { canUndo as storeCanUndo, createStore, storeReducer } from './gameStore';
import { useAudio } from './useAudio';
import { useDocumentVisible } from './useDocumentVisible';
import { useReducedMotion } from './useReducedMotion';

export type { ToastTone } from '../game/types';

export interface ToastMessage {
  id: number;
  text: string;
  tone: ToastTone;
}

export interface TurnBannerInfo {
  id: number;
  title: string;
  subtitle: string;
  tone: 'marines' | 'stealers';
}

const ONBOARDING_STORAGE_KEY = 'spacehulk_onboarding_seen_v1';
/** Fenêtre pendant laquelle un second appui confirme la fin de tour (ms). */
const END_TURN_CONFIRM_MS = 3000;
/** Délai de regroupement des écritures de sauvegarde automatique (ms). */
const AUTOSAVE_DEBOUNCE_MS = 400;

function writeOnboardingSeen(): void {
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

function newGameSeed(): number {
  try {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  } catch {
    return Math.floor(Math.random() * 0x100000000) >>> 0;
  }
}

function remainingSquadAp(game: GameState): number {
  return game.marines.reduce((acc, m) => acc + (m.alive ? m.ap : 0), 0);
}

export interface LocatorPing {
  seq: number;
  marineId: string;
}

export type AppScreen = 'home' | 'game';
export type ShopCategoryTab = 'roles' | 'armes' | 'apparences';
export type MissionsTab = 'tutorial' | 'procedural' | 'classic';

interface GameContextValue {
  state: GameState;
  activeScreen: AppScreen;
  /** Effets visuels horodatés (tirs, flammes, textes flottants, secousse). */
  visuals: VisualTimeline;
  progression: ProgressionData;
  economy: EconomyData;
  /** Source de l'économie : locale (sans serveur), invité, en ligne ou hors ligne. */
  economyMode: EconomyMode;
  /** Progression servant aux prérequis de la boutique (validée serveur en mode en ligne). */
  shopProgression: ProgressionData;
  economyBusy: boolean;
  /** Raison d'une victoire non récompensée (hors ligne, invité, refus serveur…). */
  victoryRewardNote: string | null;
  purchasedLoadouts: readonly LoadoutId[];
  lastVictoryReward: MissionRewardBreakdown | null;
  unlockedLoadouts: readonly LoadoutId[];
  newlyUnlockedLoadouts: readonly LoadoutId[];
  paintConfig: SquadPaintConfig;
  squadLoadouts: SquadLoadoutMap | null;
  squadEditorMission: MissionDef;
  terminatorVariantKeys: Readonly<Record<string, string | null>>;
  shopCategory: ShopCategoryTab;
  setShopCategory: (cat: ShopCategoryTab) => void;
  missionsTab: MissionsTab;
  setMissionsTab: (tab: MissionsTab) => void;
  missionsProcNumber: number;
  setMissionsProcNumber: (num: number) => void;
  missionsClassicIdx: number;
  setMissionsClassicIdx: (idx: number) => void;
  missionsTutorialIdx: number;
  setMissionsTutorialIdx: (idx: number) => void;
  toast: ToastMessage | null;
  turnBanner: TurnBannerInfo | null;
  locatorPing: LocatorPing | null;
  audioEnabled: boolean;
  showOnboarding: boolean;
  showMissions: boolean;
  showShop: boolean;
  showPaint: boolean;
  showRules: boolean;
  showSettings: boolean;
  showLog: boolean;
  showEndModal: boolean;
  canReopenEndModal: boolean;
  /** Pause manuelle (sablier et IA suspendus, actions bloquées). */
  paused: boolean;
  /** Sablier et IA suspendus (pause, modale ouverte ou onglet masqué). */
  halted: boolean;
  canUndo: boolean;
  aiSpeed: AiSpeed;
  skippingAi: boolean;
  timerEnabled: boolean;
  timerSeconds: number;
  cleanModePref: CleanModePref;
  doorPickerChoices: ActionableDoor[] | null;
  dispatch: (action: GameAction) => void;
  pingMarineLocator: (marineId: string) => void;
  notify: (text: string, tone?: ToastTone) => void;
  undo: () => void;
  togglePause: () => void;
  cycleAiSpeed: () => void;
  skipAiTurn: () => void;
  requestEndTurn: () => void;
  requestToggleDoor: () => void;
  openDoorPicker: (choices: ActionableDoor[]) => void;
  closeDoorPicker: () => void;
  selectDoorFromPicker: (doorKey: string) => void;
  abandonMission: () => void;
  setTimerEnabled: (enabled: boolean) => void;
  setTimerSeconds: (seconds: number) => void;
  setCleanModePref: (pref: CleanModePref) => void;
  toggleAudio: () => void;
  goHome: () => void;
  resumeGame: () => void;
  openOnboarding: () => void;
  completeOnboarding: (openMissionPicker?: boolean) => void;
  openMissions: () => void;
  closeMissions: () => void;
  openShop: () => void;
  closeShop: () => void;
  buyShopItem: (itemId: string) => Promise<{ ok: boolean; message: string }>;
  openBooster: (
    boosterId: string,
  ) => Promise<{ ok: boolean; message: string; data?: BoosterResult }>;
  equipChapterToSquad: (preset: ChapterPreset) => void;
  equipWeaponFinishToSquad: (finish: WeaponFinishDef) => void;
  openPaint: (
    returnTo?: 'missions' | 'onboarding' | 'shop' | null,
    targetMission?: MissionDef | null,
  ) => void;
  closePaint: () => void;
  applyPaintConfig: (next: SquadPaintConfig) => void;
  applySquadEditorConfig: (
    nextPaint: SquadPaintConfig,
    nextLoadouts: SquadLoadoutMap | null,
  ) => void;
  openRules: () => void;
  closeRules: () => void;
  openSettings: () => void;
  closeSettings: () => void;
  openLog: () => void;
  closeLog: () => void;
  dismissEndModal: () => void;
  reopenEndModal: () => void;
  startSelectedMission: (
    missionIndex: number,
    timerEnabled?: boolean,
    mission?: MissionDef,
    timerSeconds?: number,
  ) => void;
  replayMission: () => void;
  startTutorialMission: (step?: number) => void;
  startNextTutorialMission: () => void;
  startNextProceduralMission: () => void;
  openMissionsFromEnd: () => void;
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();

  // Lecture unique au montage : partie sauvegardée.
  const [initialSave] = useState<GameState | null>(() => loadSavedGame());

  const [store, rawDispatch] = useReducer(storeReducer, undefined, () =>
    createStore(initialSave ?? createInitialState(0)),
  );

  const cleanPathname =
    location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : location.pathname || '/';
  const inGameRoute = isGameRoutePath(cleanPathname);
  const activeScreen: AppScreen = inGameRoute ? 'game' : 'home';

  const [shopCategory, setShopCategory] = useState<ShopCategoryTab>('roles');
  const [missionsTab, setMissionsTab] = useState<MissionsTab>(() => {
    if (store.game.started && store.game.mission.isTutorial) return 'tutorial';
    if (store.game.started && !store.game.mission.isProcedural) return 'classic';
    return 'procedural';
  });
  const [missionsProcNumber, setMissionsProcNumber] = useState<number>(() =>
    store.game.started && store.game.mission.isProcedural && store.game.mission.missionNumber
      ? store.game.mission.missionNumber
      : 1,
  );
  const [missionsClassicIdx, setMissionsClassicIdx] = useState<number>(() =>
    store.game.missionIndex >= 0 && store.game.missionIndex < 4 ? store.game.missionIndex : 0,
  );
  const [missionsTutorialIdx, setMissionsTutorialIdx] = useState<number>(() =>
    store.game.mission.isTutorial && store.game.mission.tutorialStep
      ? Math.max(0, Math.min(TUTORIAL_MISSIONS.length - 1, store.game.mission.tutorialStep - 1))
      : 0,
  );

  const { audioEnabled, initAudio, playSounds, toggleAudio, updateAmbientTension } = useAudio();
  const reducedMotion = useReducedMotion();
  const docVisible = useDocumentVisible();
  const [progression, setProgression] = useState<ProgressionData>(() => loadProgression());
  const progressionRef = useRef(progression);
  const [localEconomy, setLocalEconomy] = useState<EconomyData>(() => loadEconomy());
  const [paintConfig, setPaintConfig] = useState<SquadPaintConfig>(() => loadSquadPaintConfig());
  const [squadLoadouts, setSquadLoadouts] = useState<SquadLoadoutMap | null>(() =>
    loadSquadLoadoutConfig(),
  );
  const cloudValues = useMemo<SyncPayloads>(
    () => ({ progression, squad_loadout: squadLoadouts, paint: paintConfig }),
    [progression, squadLoadouts, paintConfig],
  );
  const cloud = useCloudSync(cloudValues, {
    progression: (next) => {
      progressionRef.current = next;
      saveProgression(next);
      setProgression(next);
    },
    squad_loadout: (next) => {
      saveSquadLoadoutConfig(next);
      setSquadLoadouts(next);
    },
    paint: (next) => {
      saveSquadPaintConfig(next);
      setPaintConfig(next);
      rawDispatch({
        kind: 'GAME',
        action: { type: 'APPLY_TERMINATOR_NAMES', namesByCode: getTerminatorNamesByCode(next) },
        now: Date.now(),
      });
    },
  });
  const [victoryRewardNote, setVictoryRewardNote] = useState<string | null>(null);
  const notifyRef = useRef<(text: string, tone?: ToastTone) => void>(() => {});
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
    // Mode `guest` ou état serveur pas encore reçu : ne jamais exposer un solde local obsolète.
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
  const purchasedLoadouts = useMemo(() => getPurchasedLoadoutIds(economy), [economy]);
  const [lastVictoryReward, setLastVictoryReward] = useState<MissionRewardBreakdown | null>(null);
  const [newlyUnlockedLoadouts, setNewlyUnlockedLoadouts] = useState<readonly LoadoutId[]>([]);
  const unlockedLoadouts = useMemo(
    () => getUnlockedLoadoutList(roleProgression, purchasedLoadouts),
    [roleProgression, purchasedLoadouts],
  );
  const victoryRecordedRef = useRef(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);

  const [turnBanner, setTurnBanner] = useState<TurnBannerInfo | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const bannerSeqRef = useRef(0);
  const [locatorPing, setLocatorPing] = useState<LocatorPing | null>(null);
  const locatorTimerRef = useRef<number | null>(null);
  const locatorSeqRef = useRef(0);
  const prevSelectedMarineRef = useRef<string>(store.game.selectedMarineId);
  const prevPhaseRef = useRef<string>(store.game.phase);
  const prevTurnRef = useRef<number>(store.game.turn);

  const [paintTargetMission, setPaintTargetMission] = useState<MissionDef | null>(null);
  const paintReturnToRef = useRef<'missions' | 'onboarding' | 'shop' | null>(null);
  const [endDismissed, setEndDismissed] = useState(false);

  const showOnboarding = cleanPathname === ROUTES.camp || cleanPathname === ROUTES.gameCamp;
  const showMissions = cleanPathname === ROUTES.missions || cleanPathname === ROUTES.gameMissions;
  const showShop = cleanPathname === ROUTES.shop || cleanPathname === ROUTES.gameShop;
  const showPaint = cleanPathname === ROUTES.squad || cleanPathname === ROUTES.gameSquad;
  const showRules = cleanPathname === ROUTES.codex || cleanPathname === ROUTES.gameCodex;
  const showSettings = cleanPathname === ROUTES.settings || cleanPathname === ROUTES.gameSettings;
  const showLog = cleanPathname === ROUTES.gameLog;

  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  const [aiSpeed, setAiSpeed] = useState<AiSpeed>(() => loadAiSpeed());
  const [skippingAi, setSkippingAi] = useState(false);
  const [timerEnabled, setTimerEnabledState] = useState(() => loadTimerEnabled());
  const [timerSeconds, setTimerSecondsState] = useState(() => loadTimerSeconds());
  const [cleanModePref, setCleanModePrefState] = useState<CleanModePref>(() => loadCleanMode());
  const [doorPickerChoices, setDoorPickerChoices] = useState<ActionableDoor[] | null>(null);
  const endTurnConfirmUntilRef = useRef(0);

  // Références lues par les callbacks stables (mises à jour après chaque rendu validé)
  const gameRef = useRef(store.game);
  useEffect(() => {
    pausedRef.current = paused;
    gameRef.current = store.game;
    progressionRef.current = progression;
    roleProgressionRef.current = roleProgression;
    economyRef.current = economy;
  }, [paused, store.game, progression, roleProgression, economy]);

  const isGameOverState = store.game.phase === 'GAMEOVER' && store.game.gameOver !== null;
  const halted =
    paused || cleanPathname !== ROUTES.game || (isGameOverState && !endDismissed) || !docVisible;

  // Lancement unifié d'une mission (utilisé par startSelectedMission ET l'auto-déploiement /jeu)
  const launchMission = useCallback(
    (
      missionIndex: number,
      useTimer?: boolean,
      mission?: MissionDef,
      seconds?: number,
      options: { navigateToGame?: boolean; initAudioOnStart?: boolean } = {},
    ) => {
      if (options.initAudioOnStart) {
        initAudio();
        writeOnboardingSeen();
      }
      const targetMission = mission ?? getMissionByIndex(missionIndex);
      victoryRecordedRef.current = false;
      setLastVictoryReward(null);
      setVictoryRewardNote(null);
      setNewlyUnlockedLoadouts([]);
      serverEconomyRef.current.startMission(getMissionProgressKey(targetMission));
      setEndDismissed(false);
      setPaintTargetMission(null);
      setPaused(false);
      paintReturnToRef.current = null;
      const effectiveTimerEnabled =
        useTimer !== undefined ? useTimer : targetMission.isTutorial ? false : timerEnabled;
      rawDispatch({
        kind: 'GAME',
        action: {
          type: 'START_MISSION',
          missionIndex,
          timerEnabled: effectiveTimerEnabled,
          mission,
          customNames: getTerminatorNamesByCode(paintConfig),
          customLoadouts: squadLoadouts ?? undefined,
          unlockedLoadouts: getUnlockedLoadoutList(
            roleProgressionRef.current,
            getPurchasedLoadoutIds(economyRef.current),
          ),
          seed: newGameSeed(),
          timerSeconds: seconds ?? timerSeconds,
        },
        now: Date.now(),
      });
      if (options.navigateToGame) {
        navigate(ROUTES.game);
      }
    },
    [initAudio, navigate, paintConfig, squadLoadouts, timerEnabled, timerSeconds],
  );

  // Auto-déploiement en cas d'accès direct sur /jeu (ou sous-route /jeu/*) sans partie démarrée
  const autoStartTriggeredRef = useRef(false);
  useEffect(() => {
    if (!inGameRoute) {
      autoStartTriggeredRef.current = false;
      return;
    }
    if (store.game.started || store.game.phase !== 'MENU') return;
    if (autoStartTriggeredRef.current) return;
    autoStartTriggeredRef.current = true;
    launchMission(store.game.missionIndex, timerEnabled, undefined, timerSeconds);
  }, [
    inGameRoute,
    store.game.started,
    store.game.phase,
    store.game.missionIndex,
    timerEnabled,
    timerSeconds,
    launchMission,
  ]);

  // Vérification du jeton serveur au rechargement d'une partie sauvegardée (> 3 h ou absent)
  const resumedTokenCheckedRef = useRef(false);
  useEffect(() => {
    if (!inGameRoute || resumedTokenCheckedRef.current) return;
    if (!initialSave || !initialSave.started || initialSave.phase === 'GAMEOVER') return;
    resumedTokenCheckedRef.current = true;
    const check = serverEconomyRef.current.inspectResumedRun(
      getMissionProgressKey(initialSave.mission),
    );
    if (check.status === 'expired' || check.status === 'missing') {
      if (check.note) {
        notifyRef.current(`⏱ ${check.note}`, 'warning');
      }
    }
  }, [inGameRoute, initialSave]);

  // Clés de cache précalculées (hors boucle rAF) et préchargement des variantes par équipement + chapitre
  const terminatorVariantKeys = useMemo<Readonly<Record<string, string | null>>>(() => {
    const keys: Record<string, string | null> = {};
    for (const m of store.game.marines) {
      const palette = getTerminatorConfig(paintConfig, m.code).palette;
      const loadout = getMarineLoadoutId(m);
      keys[m.code] = makeTerminatorLoadoutVariantKey(loadout, palette);
    }
    return keys;
  }, [paintConfig, store.game.marines]);

  useEffect(() => {
    preloadSquadTerminatorVariants(
      store.game.marines.map((m) => ({
        loadout: getMarineLoadoutId(m),
        palette: getTerminatorConfig(paintConfig, m.code).palette,
      })),
    );
  }, [paintConfig, store.game.marines]);

  const notify = useCallback((text: string, tone: ToastTone = 'info') => {
    toastSeqRef.current += 1;
    setToast({ id: toastSeqRef.current, text, tone });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);
  notifyRef.current = notify;

  const flashBanner = useCallback(
    (title: string, subtitle: string, tone: 'marines' | 'stealers') => {
      bannerSeqRef.current += 1;
      setTurnBanner({ id: bannerSeqRef.current, title, subtitle, tone });
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      bannerTimerRef.current = window.setTimeout(() => {
        setTurnBanner(null);
        bannerTimerRef.current = null;
      }, 2100);
    },
    [],
  );

  const pingMarineLocator = useCallback((marineId: string) => {
    locatorSeqRef.current += 1;
    setLocatorPing({ seq: locatorSeqRef.current, marineId });
    if (locatorTimerRef.current !== null) {
      window.clearTimeout(locatorTimerRef.current);
    }
    locatorTimerRef.current = window.setTimeout(() => {
      setLocatorPing(null);
      locatorTimerRef.current = null;
    }, 950);
  }, []);

  useEffect(() => {
    const prevId = prevSelectedMarineRef.current;
    const nextId = store.game.selectedMarineId;
    prevSelectedMarineRef.current = nextId;
    if (
      prevId !== nextId &&
      store.game.started &&
      store.game.phase !== 'GAMEOVER' &&
      store.game.phase !== 'MENU'
    ) {
      pingMarineLocator(nextId);
    }
  }, [store.game.selectedMarineId, store.game.started, store.game.phase, pingMarineLocator]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      if (locatorTimerRef.current !== null) {
        window.clearTimeout(locatorTimerRef.current);
      }
    };
  }, []);

  // Annonce de reprise de partie sauvegardée
  useEffect(() => {
    if (initialSave) {
      notify(
        `💾 Partie reprise : ${initialSave.mission.code}, tour ${initialSave.turn}.`,
        'success',
      );
    }
  }, [initialSave, notify]);

  // Déclencher les sons et toasts après chaque transition d'état
  useEffect(() => {
    if (store.eventSeq === 0) return;
    if (store.lastSounds.length > 0) {
      playSounds(store.lastSounds);
    }
    if (store.lastToast) {
      notify(store.lastToast, store.lastToastTone);
    }
  }, [store.eventSeq, store.lastSounds, store.lastToast, store.lastToastTone, playSounds, notify]);

  // Bannière explicite lors des transitions de phase / tour
  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    const prevTurn = prevTurnRef.current;
    const { phase, turn, cp, started } = store.game;
    prevPhaseRef.current = phase;
    prevTurnRef.current = turn;

    if (!started) return;

    if (phase === 'MARINES' && (prevPhase !== 'MARINES' || prevTurn !== turn)) {
      flashBanner(
        `TOUR ${turn} — BLOOD ANGELS`,
        `${RULES.marineAp} PA par Terminator · +${cp} PC de Commandement`,
        'marines',
      );
    } else if (phase === 'STEALERS' && prevPhase !== 'STEALERS') {
      flashBanner('PHASE GENESTEALER', 'Les Xenos progressent dans les coursives…', 'stealers');
    }
  }, [store.game, flashBanner]);

  // Le saut d'animation ne vaut que pour le tour Genestealer en cours
  useEffect(() => {
    if (store.game.phase !== 'STEALERS') setSkippingAi(false);
  }, [store.game.phase]);

  // Synchronisation de la musique d'ambiance 8-bit avec le nombre de Genestealers actifs
  const visibleStealers =
    store.game.started && store.game.phase !== 'GAMEOVER'
      ? store.game.stealers.filter((s) => s.alive).length
      : 0;
  useEffect(() => {
    updateAmbientTension(visibleStealers, reducedMotion);
  }, [visibleStealers, reducedMotion, updateAmbientTension]);

  // Enregistrement robuste de la progression et des récompenses en localStorage à chaque victoire
  useEffect(() => {
    if (store.game.phase !== 'GAMEOVER') {
      victoryRecordedRef.current = false;
      return;
    }
    if (!store.game.gameOver?.victory || victoryRecordedRef.current) return;
    victoryRecordedRef.current = true;

    const mission = store.game.mission;
    const missionKey = getMissionProgressKey(mission);
    const marinesAlive = store.game.marines.filter((m) => m.alive).length;
    const squadTotal = store.game.marines.length || 5;
    const prevProg = progressionRef.current;
    const isFirstClear = !prevProg.completed[missionKey];
    const nextProg = recordMissionVictory(prevProg, {
      missionKey,
      missionNumber: mission.isProcedural ? mission.missionNumber : undefined,
      turns: store.game.turn,
      kills: store.game.kills,
      marinesAlive,
    });
    const purchasedIds = getPurchasedLoadoutIds(economyRef.current);
    const newly = getNewlyUnlockedLoadouts(prevProg, nextProg, purchasedIds);
    progressionRef.current = nextProg;
    saveProgression(nextProg);
    setProgression(nextProg);
    setNewlyUnlockedLoadouts(newly);

    if (serverEconomyRef.current.mode !== 'local') {
      // Économie serveur : la récompense n'existe que si le serveur la valide.
      setLastVictoryReward(null);
      setVictoryRewardNote('Validation de la récompense auprès du serveur…');
      void serverEconomyRef.current
        .completeMission(missionKey, {
          kills: store.game.kills,
          marinesAlive,
          squadTotal,
          turns: store.game.turn,
        })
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
      kills: store.game.kills,
      marinesAlive,
      squadTotal,
    });
    const nextEcon = creditCurrency(economyRef.current, reward.total);
    economyRef.current = nextEcon;
    saveEconomy(nextEcon);
    setLocalEconomy(nextEcon);
    setLastVictoryReward(reward);
  }, [store.game]);

  // Sauvegarde automatique de la partie en cours (effacée en fin de partie)
  useEffect(() => {
    if (!store.game.started) return;
    const id = window.setTimeout(() => saveGame(store.game), AUTOSAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [store.game]);
  useEffect(() => {
    const flush = () => {
      if (gameRef.current.started) saveGame(gameRef.current);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, []);

  // Sablier du tour Marine (suspendu pendant le placement, la pause, modale ouverte ou onglet masqué)
  useEffect(() => {
    if (store.game.phase !== 'MARINES' || !store.game.timerEnabled || halted) return;
    if (store.game.placement) return;
    const id = window.setInterval(() => {
      rawDispatch({ kind: 'GAME', action: { type: 'TICK_TIMER' }, now: Date.now() });
    }, 1000);
    return () => window.clearInterval(id);
  }, [store.game.phase, store.game.timerEnabled, store.game.placement, halted]);

  // Boucle pas-à-pas de la phase IA Genestealer
  useEffect(() => {
    if (store.game.phase !== 'STEALERS' || !store.game.ai || halted) return;
    // En attente du joueur (fenêtre de réaction ou placement) : l'IA est suspendue.
    if (store.game.reaction || store.game.placement) return;
    const delay = skippingAi ? 0 : Math.max(0, store.aiDelayMs) / aiSpeed;
    const id = window.setTimeout(() => {
      rawDispatch({ kind: 'STEP_AI', now: Date.now() });
    }, delay);
    return () => window.clearTimeout(id);
  }, [
    store.game.phase,
    store.game.ai,
    store.game.reaction,
    store.game.placement,
    store.eventSeq,
    store.aiDelayMs,
    halted,
    aiSpeed,
    skippingAi,
  ]);

  const dispatch = useCallback(
    (action: GameAction) => {
      initAudio();
      if (pausedRef.current && action.type !== 'TOGGLE_ENEMY_RANGE') {
        notify('⏸ Jeu en pause — appuyez sur P pour reprendre.', 'info');
        return;
      }
      if (action.type !== 'END_MARINE_TURN') endTurnConfirmUntilRef.current = 0;
      rawDispatch({ kind: 'GAME', action, now: Date.now() });
    },
    [initAudio, notify],
  );

  const undo = useCallback(() => {
    if (pausedRef.current) return;
    rawDispatch({ kind: 'UNDO' });
  }, []);

  const togglePause = useCallback(() => {
    setPaused((p) => !p);
  }, []);

  const cycleAiSpeed = useCallback(() => {
    setAiSpeed((s) => {
      const next = nextAiSpeed(s);
      saveAiSpeed(next);
      return next;
    });
  }, []);

  const skipAiTurn = useCallback(() => setSkippingAi(true), []);

  const setTimerEnabled = useCallback((enabled: boolean) => {
    setTimerEnabledState(enabled);
    saveTimerEnabled(enabled);
  }, []);

  const setTimerSeconds = useCallback((seconds: number) => {
    setTimerSecondsState(seconds);
    saveTimerSeconds(seconds);
  }, []);

  // Fermer automatiquement le sélecteur de porte si l'état du jeu change
  useEffect(() => {
    setDoorPickerChoices(null);
  }, [store.game]);

  const setCleanModePref = useCallback((pref: CleanModePref) => {
    setCleanModePrefState(pref);
    saveCleanMode(pref);
  }, []);

  const openDoorPicker = useCallback((choices: ActionableDoor[]) => {
    setDoorPickerChoices(choices.length > 0 ? choices : null);
  }, []);

  const closeDoorPicker = useCallback(() => {
    setDoorPickerChoices(null);
  }, []);

  const selectDoorFromPicker = useCallback(
    (doorKey: string) => {
      setDoorPickerChoices(null);
      dispatch({ type: 'TOGGLE_DOOR', doorKey });
    },
    [dispatch],
  );

  const requestToggleDoor = useCallback(() => {
    const game = gameRef.current;
    const sel = getSelectedMarine(game);
    const doors = getActionableDoorsForMarine(game, sel);
    if (doors.length > 1) {
      setDoorPickerChoices(doors);
      return;
    }
    setDoorPickerChoices(null);
    dispatch({ type: 'TOGGLE_DOOR', doorKey: doors.length === 1 ? doors[0].key : null });
  }, [dispatch]);

  const requestEndTurn = useCallback(() => {
    const game = gameRef.current;
    if (game.phase !== 'MARINES' || game.isAnimating) return;
    const now = Date.now();
    const ap = remainingSquadAp(game);
    if (ap > 0 && now > endTurnConfirmUntilRef.current) {
      endTurnConfirmUntilRef.current = now + END_TURN_CONFIRM_MS;
      notify(`Il reste ${ap} PA à l'escouade — confirmez pour terminer le tour.`, 'warning');
      return;
    }
    endTurnConfirmUntilRef.current = 0;
    dispatch({ type: 'END_MARINE_TURN' });
  }, [dispatch, notify]);

  const abandonMission = useCallback(() => {
    const game = gameRef.current;
    if (!game.started || game.phase === 'GAMEOVER') return;
    if (!window.confirm('Abandonner la mission en cours ? Elle sera comptée comme une défaite.')) {
      return;
    }
    setPaused(false);
    rawDispatch({ kind: 'GAME', action: { type: 'ABANDON_MISSION' }, now: Date.now() });
    clearSavedGame();
  }, []);

  const inGameRouteRef = useRef(inGameRoute);
  useEffect(() => {
    inGameRouteRef.current = inGameRoute;
  }, [inGameRoute]);

  const completeOnboarding = useCallback(
    (openMissionPicker = false) => {
      writeOnboardingSeen();
      if (openMissionPicker) {
        navigate(inGameRouteRef.current ? ROUTES.gameMissions : ROUTES.missions);
      } else {
        navigate(inGameRouteRef.current ? ROUTES.game : ROUTES.home);
      }
    },
    [navigate],
  );

  const goHome = useCallback(() => {
    navigate(ROUTES.home);
  }, [navigate]);

  const resumeGame = useCallback(() => {
    navigate(ROUTES.game);
  }, [navigate]);

  const openShop = useCallback(() => {
    navigate(inGameRouteRef.current ? ROUTES.gameShop : ROUTES.shop);
  }, [navigate]);

  const closeShop = useCallback(() => {
    navigate(inGameRouteRef.current ? ROUTES.game : ROUTES.home);
  }, [navigate]);

  const openPaint = useCallback(
    (
      returnTo: 'missions' | 'onboarding' | 'shop' | null = null,
      targetMission: MissionDef | null = null,
    ) => {
      paintReturnToRef.current = returnTo;
      setPaintTargetMission(targetMission ?? null);
      navigate(inGameRouteRef.current ? ROUTES.gameSquad : ROUTES.squad);
    },
    [navigate],
  );

  const closePaint = useCallback(() => {
    setPaintTargetMission(null);
    const target = paintReturnToRef.current;
    paintReturnToRef.current = null;
    const inGame = inGameRouteRef.current;
    if (target === 'missions') {
      navigate(inGame ? ROUTES.gameMissions : ROUTES.missions);
      return;
    }
    if (target === 'onboarding') {
      navigate(inGame ? ROUTES.gameCamp : ROUTES.camp);
      return;
    }
    if (target === 'shop') {
      navigate(inGame ? ROUTES.gameShop : ROUTES.shop);
      return;
    }
    navigate(inGame ? ROUTES.game : ROUTES.home);
  }, [navigate]);

  const applyPaintConfig = useCallback(
    (next: SquadPaintConfig) => {
      setPaintConfig(next);
      saveSquadPaintConfig(next);
      preloadSquadTerminatorVariants(
        store.game.marines.map((m) => ({
          loadout: getMarineLoadoutId(m),
          palette: getTerminatorConfig(next, m.code).palette,
        })),
      );
      rawDispatch({
        kind: 'GAME',
        action: {
          type: 'APPLY_TERMINATOR_NAMES',
          namesByCode: getTerminatorNamesByCode(next),
        },
        now: Date.now(),
      });
      notify('🎨 Personnalisation de l’escouade appliquée.', 'success');
    },
    [notify, store.game.marines],
  );

  const applySquadEditorConfig = useCallback(
    (nextPaint: SquadPaintConfig, nextLoadouts: SquadLoadoutMap | null) => {
      setPaintConfig(nextPaint);
      saveSquadPaintConfig(nextPaint);
      preloadSquadTerminatorVariants(
        store.game.marines.map((m) => ({
          loadout: nextLoadouts?.[m.code] ?? getMarineLoadoutId(m),
          palette: getTerminatorConfig(nextPaint, m.code).palette,
        })),
      );
      setSquadLoadouts(nextLoadouts);
      saveSquadLoadoutConfig(nextLoadouts);
      rawDispatch({
        kind: 'GAME',
        action: {
          type: 'APPLY_TERMINATOR_NAMES',
          namesByCode: getTerminatorNamesByCode(nextPaint),
        },
        now: Date.now(),
      });
      const inPlay = store.game.started && store.game.phase !== 'GAMEOVER';
      notify(
        inPlay
          ? '⚔️ Escouade enregistrée (couleurs/noms appliqués, armes au prochain déploiement).'
          : "⚔️ Composition et apparence de l'escouade appliquées.",
        'success',
      );
    },
    [notify, store.game.marines, store.game.started, store.game.phase],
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
    [notify],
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

  const equipChapterToSquad = useCallback(
    (preset: ChapterPreset) => {
      const next = cloneSquadPaintConfig(paintConfig);
      for (const code of Object.keys(next.terminators)) {
        next.terminators[code] = {
          ...next.terminators[code],
          palette: { ...preset.palette },
        };
      }
      applyPaintConfig(next);
      notify(`🎨 Chapitre « ${preset.name} » appliqué à toute l’escouade.`, 'success');
    },
    [applyPaintConfig, notify, paintConfig],
  );

  const equipWeaponFinishToSquad = useCallback(
    (finish: WeaponFinishDef) => {
      const next = cloneSquadPaintConfig(paintConfig);
      for (const code of Object.keys(next.terminators)) {
        next.terminators[code] = {
          ...next.terminators[code],
          palette: applyWeaponFinishToPalette(next.terminators[code].palette, finish),
        };
      }
      applyPaintConfig(next);
      notify(`✨ Finition « ${finish.name} » appliquée aux armes de l’escouade.`, 'success');
    },
    [applyPaintConfig, notify, paintConfig],
  );

  const startSelectedMission = useCallback(
    (missionIndex: number, useTimer?: boolean, mission?: MissionDef, seconds?: number) => {
      launchMission(missionIndex, useTimer, mission, seconds, {
        navigateToGame: true,
        initAudioOnStart: true,
      });
    },
    [launchMission],
  );

  const replayMission = useCallback(() => {
    startSelectedMission(
      store.game.missionIndex,
      store.game.timerEnabled,
      store.game.mission.isProcedural || store.game.mission.isTutorial
        ? store.game.mission
        : undefined,
      store.game.turnTimeLimit,
    );
  }, [
    startSelectedMission,
    store.game.missionIndex,
    store.game.timerEnabled,
    store.game.mission,
    store.game.turnTimeLimit,
  ]);

  const startTutorialMission = useCallback(
    (step = 1) => {
      const target = getTutorialMissionByStep(step) ?? TUTORIAL_MISSIONS[0];
      startSelectedMission(0, false, target, timerSeconds);
    },
    [startSelectedMission, timerSeconds],
  );

  const startNextTutorialMission = useCallback(() => {
    const nextTuto = getNextTutorialMission(store.game.mission.id);
    if (nextTuto) {
      startSelectedMission(0, false, nextTuto, store.game.turnTimeLimit);
      return;
    }
    const firstProc = getProceduralMission(1);
    startSelectedMission(0, timerEnabled, firstProc, store.game.turnTimeLimit);
  }, [startSelectedMission, store.game.mission.id, store.game.turnTimeLimit, timerEnabled]);

  const startNextProceduralMission = useCallback(() => {
    const nextNumber =
      store.game.mission.isProcedural && typeof store.game.mission.missionNumber === 'number'
        ? store.game.mission.missionNumber + 1
        : 1;
    const nextMission = getProceduralMission(nextNumber);
    startSelectedMission(
      nextNumber - 1,
      store.game.timerEnabled,
      nextMission,
      store.game.turnTimeLimit,
    );
  }, [startSelectedMission, store.game.mission, store.game.timerEnabled, store.game.turnTimeLimit]);

  const openMissionsFromEnd = useCallback(() => {
    setEndDismissed(true);
    navigate(ROUTES.gameMissions);
  }, [navigate]);

  const openOnboarding = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.gameCamp : ROUTES.camp),
    [navigate],
  );
  const openMissions = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.gameMissions : ROUTES.missions),
    [navigate],
  );
  const closeMissions = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.game : ROUTES.home),
    [navigate],
  );
  const openRules = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.gameCodex : ROUTES.codex),
    [navigate],
  );
  const closeRules = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.game : ROUTES.home),
    [navigate],
  );
  const openSettings = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.gameSettings : ROUTES.settings),
    [navigate],
  );
  const closeSettings = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.game : ROUTES.home),
    [navigate],
  );
  const openLog = useCallback(() => navigate(ROUTES.gameLog), [navigate]);
  const closeLog = useCallback(() => navigate(ROUTES.game), [navigate]);
  const dismissEndModal = useCallback(() => setEndDismissed(true), []);
  const reopenEndModal = useCallback(() => setEndDismissed(false), []);

  const isGameOver = store.game.phase === 'GAMEOVER' && store.game.gameOver !== null;
  const showEndModal = isGameOver && !endDismissed;
  const canReopenEndModal = isGameOver && endDismissed;
  const canUndo = storeCanUndo(store) && !paused;

  const value = useMemo<GameContextValue>(
    () => ({
      state: store.game,
      activeScreen,
      visuals: store.visuals,
      progression,
      economy,
      economyMode,
      shopProgression,
      economyBusy: serverEconomy.busy,
      victoryRewardNote,
      purchasedLoadouts,
      lastVictoryReward,
      unlockedLoadouts,
      newlyUnlockedLoadouts,
      paintConfig,
      squadLoadouts,
      squadEditorMission: paintTargetMission ?? store.game.mission,
      terminatorVariantKeys,
      shopCategory,
      setShopCategory,
      missionsTab,
      setMissionsTab,
      missionsProcNumber,
      setMissionsProcNumber,
      missionsClassicIdx,
      setMissionsClassicIdx,
      missionsTutorialIdx,
      setMissionsTutorialIdx,
      toast,
      turnBanner,
      locatorPing,
      audioEnabled,
      showOnboarding,
      showMissions,
      showShop,
      showPaint,
      showRules,
      showSettings,
      showLog,
      showEndModal,
      canReopenEndModal,
      paused,
      halted,
      canUndo,
      aiSpeed,
      skippingAi,
      timerEnabled,
      timerSeconds,
      cleanModePref,
      doorPickerChoices,
      dispatch,
      pingMarineLocator,
      notify,
      undo,
      togglePause,
      cycleAiSpeed,
      skipAiTurn,
      requestEndTurn,
      requestToggleDoor,
      openDoorPicker,
      closeDoorPicker,
      selectDoorFromPicker,
      abandonMission,
      setTimerEnabled,
      setTimerSeconds,
      setCleanModePref,
      toggleAudio,
      goHome,
      resumeGame,
      openOnboarding,
      completeOnboarding,
      openMissions,
      closeMissions,
      openShop,
      closeShop,
      buyShopItem,
      openBooster,
      equipChapterToSquad,
      equipWeaponFinishToSquad,
      openPaint,
      closePaint,
      applyPaintConfig,
      applySquadEditorConfig,
      openRules,
      closeRules,
      openSettings,
      closeSettings,
      openLog,
      closeLog,
      dismissEndModal,
      reopenEndModal,
      startSelectedMission,
      replayMission,
      startTutorialMission,
      startNextTutorialMission,
      startNextProceduralMission,
      openMissionsFromEnd,
    }),
    [
      store.game,
      activeScreen,
      store.visuals,
      progression,
      economy,
      economyMode,
      shopProgression,
      serverEconomy.busy,
      victoryRewardNote,
      purchasedLoadouts,
      lastVictoryReward,
      unlockedLoadouts,
      newlyUnlockedLoadouts,
      paintConfig,
      squadLoadouts,
      paintTargetMission,
      terminatorVariantKeys,
      shopCategory,
      missionsTab,
      missionsProcNumber,
      missionsClassicIdx,
      missionsTutorialIdx,
      toast,
      turnBanner,
      locatorPing,
      audioEnabled,
      showOnboarding,
      showMissions,
      showShop,
      showPaint,
      showRules,
      showSettings,
      showLog,
      showEndModal,
      canReopenEndModal,
      paused,
      halted,
      canUndo,
      aiSpeed,
      skippingAi,
      timerEnabled,
      timerSeconds,
      cleanModePref,
      doorPickerChoices,
      dispatch,
      pingMarineLocator,
      notify,
      undo,
      togglePause,
      cycleAiSpeed,
      skipAiTurn,
      requestEndTurn,
      requestToggleDoor,
      openDoorPicker,
      closeDoorPicker,
      selectDoorFromPicker,
      abandonMission,
      setTimerEnabled,
      setTimerSeconds,
      setCleanModePref,
      toggleAudio,
      goHome,
      resumeGame,
      openOnboarding,
      completeOnboarding,
      openMissions,
      closeMissions,
      openShop,
      closeShop,
      buyShopItem,
      openBooster,
      equipChapterToSquad,
      equipWeaponFinishToSquad,
      openPaint,
      closePaint,
      applyPaintConfig,
      applySquadEditorConfig,
      openRules,
      closeRules,
      openSettings,
      closeSettings,
      openLog,
      closeLog,
      dismissEndModal,
      reopenEndModal,
      startSelectedMission,
      replayMission,
      startTutorialMission,
      startNextTutorialMission,
      startNextProceduralMission,
      openMissionsFromEnd,
    ],
  );

  return createElement(
    GameContext.Provider,
    { value },
    createElement(CloudSyncContext.Provider, { value: cloud }, children),
  );
}

export function useGame(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) {
    throw new Error('useGame must be used inside <GameProvider>');
  }
  return ctx;
}
