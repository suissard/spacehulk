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
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '../domain/routes';
import { getActionableDoorsForSalvager, getSelectedSalvager, type ActionableDoor } from '../game/board';
import {
  planSquadFullDeployment,
  survivingArmorsOf,
  survivingKitsOf,
} from '../economy/deployment';
import {
  buildCampaignSequenceForContext,
  normalizeCampaignIndex,
  resolveCampaignAdvanceOnVictory,
  resolveCampaignCardMission,
  resolveCurrentCampaignIndex,
  resolvePlayedCampaignCardIndex,
} from '../game/campaign';
import { createInitialState } from '../game/engine';
import { buildAffinitiesByCode } from '../game/individuals';
import { getExtractedLoot } from '../game/loot';
import { computeMissionCombatData } from '../game/veterans';
import { getMissionByIndex, getProceduralMission, SQUAD_SLOTS } from '../game/missions';
import { RULES } from '../game/rules';
import { getPurchasedLoadoutIds } from '../game/shop';
import {
  TUTORIAL_MISSIONS,
  getNextTutorialMission,
  getTutorialMissionByStep,
} from '../game/tutorial';
import type { ArmorId, GameAction, GameState, LoadoutId, MissionDef } from '../game/types';
import { getUnlockedLoadoutList } from '../game/unlocks';
import { getSalvagerConfig, getSalvagerNamesByCode } from '../paint/storage';
import { getSalvagerLoadoutId } from '../paint/salvagerSvg';
import type { VisualTimeline } from '../render/effects';
import type { KillDecal } from '../render/killDecals';
import { makeSalvagerLoadoutVariantKey } from '../render/sprites';
import { parseGameSeedParams, resolveUrlSeedMission } from '../utils/gameUrlSeed';
import { createEmptyProgression, getMissionProgressKey } from '../utils/progression';
import { clearSavedGame, saveGame } from '../utils/savegame';
import { loadSeedCatalogCached } from '../utils/seedCatalogClient';
import {
  canUndo as storeCanUndo,
  createStore,
  isDoorPickerInvalidated,
  isOnlyTimeLeftChanged,
  storeReducer,
} from './gameStore';
import { useEconomy } from './useEconomyContext';
import { usePlayerProfile } from './usePlayerProfileContext';
import { useUiPreferences } from './useUiPreferencesContext';
import { createTurnTimerStore, type TurnTimerStore } from './turnTimerStore';
import { TurnTimerProvider } from './useTurnTimer';
import { useUiOverlay, writeOnboardingSeen } from './useUiOverlayContext';

const END_TURN_CONFIRM_MS = 3000;
const AUTOSAVE_DEBOUNCE_MS = 400;

function newGameSeed(): number {
  try {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  } catch {
    return Math.floor(Math.random() * 0x100000000) >>> 0;
  }
}

function remainingSquadAp(game: GameState): number {
  return game.salvagers.reduce((acc, m) => acc + (m.alive ? m.ap : 0), 0);
}

export interface GameStateContextValue {
  state: GameState;
  visuals: VisualTimeline;
  squadEditorMission: MissionDef;
  salvagerVariantKeys: Readonly<Record<string, string | null>>;
  showEndModal: boolean;
  canReopenEndModal: boolean;
  abandonConfirmOpen: boolean;
  halted: boolean;
  canUndo: boolean;
  skippingAi: boolean;
  doorPickerChoices: ActionableDoor[] | null;
}

export interface GameDispatchContextValue {
  dispatch: (action: GameAction) => void;
  undo: () => void;
  skipAiTurn: () => void;
  requestEndTurn: () => void;
  requestToggleDoor: () => void;
  openDoorPicker: (choices: ActionableDoor[]) => void;
  closeDoorPicker: () => void;
  selectDoorFromPicker: (doorKey: string) => void;
  abandonMission: () => void;
  confirmAbandonMission: () => void;
  cancelAbandonMission: () => void;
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
}

const GameStateContext = createContext<GameStateContextValue | null>(null);
const GameDispatchContext = createContext<GameDispatchContextValue | null>(null);

export function GameSessionProvider({
  initialSave,
  initialLentCodes,
  initialLentArmorCodes,
  initialKillDecals,
  children,
}: {
  initialSave: GameState | null;
  initialLentCodes?: readonly string[];
  initialLentArmorCodes?: readonly string[];
  initialKillDecals?: readonly KillDecal[];
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const {
    cleanPathname,
    locationSearch,
    inGameRoute,
    paused,
    pausedRef,
    setPaused,
    endDismissed,
    setEndDismissed,
    paintTargetMission,
    setPaintTargetMission,
    paintReturnToRef,
    notify,
    flashBanner,
    pingSalvagerLocator,
  } = useUiOverlay();
  const {
    initAudio,
    playSounds,
    updateAmbientTension,
    reducedMotion,
    docVisible,
    aiSpeed,
    timerEnabled,
    timerSeconds,
    useSeedCatalog,
    campaignCurveConfig,
    difficultyLadder,
    campaignIndex,
    setCampaignIndex,
  } = useUiPreferences();
  const {
    paintConfig,
    squadLoadouts,
    squadArmors,
    individualsState,
    progressionRef,
    registerSessionBridge,
    recordMissionCombatData,
    resetCombatDataReport,
    recordExtractedResources,
  } = usePlayerProfile();
  const {
    economyRef,
    roleProgressionRef,
    serverEconomyRef,
    resetVictoryState,
    recordVictory,
    recordDefeat,
    kitStockRef,
    armorStockRef,
    reserveLocalArmors,
  } = useEconomy();
  /** Emplacements armés par un prêt de mission (exclus des dotations rendues). */
  const lentCodesRef = useRef<string[]>([...(initialLentCodes ?? [])]);
  const lentArmorCodesRef = useRef<string[]>([...(initialLentArmorCodes ?? [])]);
  const quotaWarnedRef = useRef(false);
  const lastAutosavedGameRef = useRef<GameState | null>(initialSave);

  const [store, rawDispatch] = useReducer(storeReducer, undefined, () =>
    createStore(initialSave ?? createInitialState(0), initialKillDecals),
  );
  const [turnTimerStore] = useState<TurnTimerStore>(() =>
    createTurnTimerStore({
      timeLeft: store.game.timeLeft,
      timerEnabled: store.game.timerEnabled,
      phase: store.game.phase,
    }),
  );
  const prevTimerResetSeqRef = useRef(store.timerResetSeq);

  const [skippingAi, setSkippingAi] = useState(false);
  const [abandonConfirmOpen, setAbandonConfirmOpen] = useState(false);
  const [doorPickerChoices, setDoorPickerChoices] = useState<ActionableDoor[] | null>(null);
  const endTurnConfirmUntilRef = useRef(0);
  const victoryRecordedRef = useRef(false);
  const campaignAdvancedRef = useRef(false);
  const preVictoryProgressionRef = useRef(createEmptyProgression());
  const prevSelectedSalvagerRef = useRef<string>(store.game.selectedSalvagerId);
  const prevPhaseRef = useRef<string>(store.game.phase);
  const prevTurnRef = useRef<number>(store.game.turn);

  const gameRef = useRef(store.game);
  useEffect(() => {
    gameRef.current = store.game;
  }, [store.game]);

  const visualsRef = useRef(store.visuals);
  useEffect(() => {
    visualsRef.current = store.visuals;
  }, [store.visuals]);

  // Pont léger vers PreferencesProvider pour appliquer les noms sans couplage circulaire
  useEffect(() => {
    registerSessionBridge({
      applyNames: (namesByCode) => {
        rawDispatch({
          kind: 'GAME',
          action: { type: 'APPLY_SALVAGER_NAMES', namesByCode },
          now: Date.now(),
        });
      },
      isInPlay: () => gameRef.current.started && gameRef.current.phase !== 'GAMEOVER',
    });
  }, [registerSessionBridge]);

  const isGameOverState = store.game.phase === 'GAMEOVER' && store.game.gameOver !== null;
  const halted =
    paused ||
    abandonConfirmOpen ||
    cleanPathname !== ROUTES.game ||
    (isGameOverState && !endDismissed) ||
    !docVisible;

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
      campaignAdvancedRef.current = false;
      resetVictoryState();
      resetCombatDataReport?.();
      const unlockedLoadouts = getUnlockedLoadoutList(
        roleProgressionRef.current,
        getPurchasedLoadoutIds(economyRef.current),
      );
      // Dotations & armures : planification conjointe (recalcule les dotations après rétrogradation d'armure).
      const deployment = planSquadFullDeployment(
        targetMission,
        squadLoadouts,
        squadArmors,
        unlockedLoadouts,
        kitStockRef.current,
        armorStockRef.current,
      );
      lentCodesRef.current = deployment.lentCodes;
      lentArmorCodesRef.current = deployment.lentArmorCodes;
      const finalLoadouts = deployment.loadouts;
      if (deployment.downgradedKitCodes.length > 0) {
        notify(
          `⚠️ Dotations insuffisantes : ${deployment.downgradedKitCodes.length} Ferrailleur${deployment.downgradedKitCodes.length > 1 ? 's' : ''} déployé${deployment.downgradedKitCodes.length > 1 ? 's' : ''} à la Riveteuse standard (rachat dans Escouade › Ravitaillement).`,
          'warning',
        );
      }
      if (deployment.downgradedArmorCodes.length > 0) {
        notify(
          `⚠️ Armures insuffisantes : ${deployment.downgradedArmorCodes.length} Ferrailleur${deployment.downgradedArmorCodes.length > 1 ? 's' : ''} déployé${deployment.downgradedArmorCodes.length > 1 ? 's' : ''} en Scaphandre Standard (rachat dans Escouade › Ravitaillement).`,
          'warning',
        );
      }
      reserveLocalArmors(deployment.deployedArmors);
      serverEconomyRef.current.startMission(
        getMissionProgressKey(targetMission),
        deployment.deployedKits,
        deployment.deployedArmors,
      );
      setEndDismissed(false);
      setPaintTargetMission(null);
      setPaused(false);
      paintReturnToRef.current = null;
      const effectiveTimerEnabled =
        useTimer !== undefined ? useTimer : targetMission.isTutorial ? false : timerEnabled;
      const customAffinities = buildAffinitiesByCode(
        individualsState,
        finalLoadouts as Record<string, LoadoutId>,
      );
      rawDispatch({
        kind: 'GAME',
        action: {
          type: 'START_MISSION',
          missionIndex,
          timerEnabled: effectiveTimerEnabled,
          mission,
          customNames: getSalvagerNamesByCode(paintConfig),
          customLoadouts: finalLoadouts,
          customArmors: deployment.armors,
          customAffinities,
          unlockedLoadouts,
          seed: newGameSeed(),
          timerSeconds: seconds ?? timerSeconds,
        },
        now: Date.now(),
      });
      if (options.navigateToGame) {
        navigate(ROUTES.game);
      }
    },
    [
      economyRef,
      initAudio,
      kitStockRef,
      armorStockRef,
      reserveLocalArmors,
      navigate,
      notify,
      paintConfig,
      paintReturnToRef,
      resetCombatDataReport,
      resetVictoryState,
      roleProgressionRef,
      serverEconomyRef,
      setEndDismissed,
      setPaintTargetMission,
      setPaused,
      squadLoadouts,
      squadArmors,
      individualsState,
      timerEnabled,
      timerSeconds,
    ],
  );

  const search = locationSearch ?? '';
  const urlSeedParams = useMemo(() => parseGameSeedParams(search), [search]);

  // Auto-déploiement en cas d'accès direct sur /jeu (ou /jeu?seed=...&type=...)
  const autoStartTriggeredRef = useRef(false);
  const urlSeedLaunchedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!inGameRoute) {
      autoStartTriggeredRef.current = false;
      urlSeedLaunchedRef.current = null;
      return;
    }
    if (urlSeedParams) {
      if (urlSeedLaunchedRef.current === search) return;
      urlSeedLaunchedRef.current = search;
      autoStartTriggeredRef.current = true;
      const { missionIndex, mission } = resolveUrlSeedMission(urlSeedParams);
      launchMission(missionIndex, timerEnabled, mission, timerSeconds);
      return;
    }
    if (store.game.started || store.game.phase !== 'MENU') return;
    if (autoStartTriggeredRef.current) return;
    autoStartTriggeredRef.current = true;
    launchMission(store.game.missionIndex, timerEnabled, undefined, timerSeconds);
  }, [
    inGameRoute,
    search,
    urlSeedParams,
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
    if ((check.status === 'expired' || check.status === 'missing') && check.note) {
      notify(`⏱ ${check.note}`, 'warning');
    }
  }, [inGameRoute, initialSave, notify, serverEconomyRef]);

  // Signature stable (code + équipement + armure) : ne change jamais lors d'un déplacement ou d'une dépense de PA (M4)
  const squadLoadoutSignature = store.game.salvagers
    .map((m) => `${m.code}:${getSalvagerLoadoutId(m)}:${m.armor ?? ''}`)
    .join('|');

  const salvagerVariantKeys = useMemo<Readonly<Record<string, string | null>>>(() => {
    const keys: Record<string, string | null> = {};
    if (!squadLoadoutSignature) return keys;
    for (const triple of squadLoadoutSignature.split('|')) {
      const [code, loadout, armorRaw] = triple.split(':');
      if (!code || !loadout) continue;
      const palette = getSalvagerConfig(paintConfig, code).palette;
      const armor = (armorRaw || undefined) as ArmorId | undefined;
      keys[code] = makeSalvagerLoadoutVariantKey(loadout as LoadoutId, palette, armor);
    }
    return keys;
  }, [paintConfig, squadLoadoutSignature]);

  useEffect(() => {
    const prevId = prevSelectedSalvagerRef.current;
    const nextId = store.game.selectedSalvagerId;
    prevSelectedSalvagerRef.current = nextId;
    if (
      prevId !== nextId &&
      store.game.started &&
      store.game.phase !== 'GAMEOVER' &&
      store.game.phase !== 'MENU'
    ) {
      pingSalvagerLocator(nextId);
    }
  }, [store.game.selectedSalvagerId, store.game.started, store.game.phase, pingSalvagerLocator]);

  useEffect(() => {
    if (initialSave && !urlSeedParams) {
      notify(`💾 Partie reprise : ${initialSave.mission.code}, tour ${initialSave.turn}.`, 'success');
    }
  }, [initialSave, urlSeedParams, notify]);

  useEffect(() => {
    if (store.eventSeq === 0) return;
    if (store.lastSounds.length > 0) {
      playSounds(store.lastSounds);
    }
    if (store.lastToast) {
      notify(store.lastToast, store.lastToastTone);
    }
  }, [
    store.eventSeq,
    store.lastSounds,
    store.lastToast,
    store.lastToastTone,
    playSounds,
    notify,
  ]);

  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    const prevTurn = prevTurnRef.current;
    const { phase, turn, cp, started } = store.game;
    prevPhaseRef.current = phase;
    prevTurnRef.current = turn;
    if (!started) return;

    if (phase === 'SALVAGERS' && (prevPhase !== 'SALVAGERS' || prevTurn !== turn)) {
      flashBanner(
        `TOUR ${turn} — ÉQUIPE SALVAGE`,
        `${RULES.salvagerAp} PA par Ferrailleur · +${cp} PC de Coordination`,
        'salvagers',
      );
    } else if (phase === 'SPORED' && prevPhase !== 'SPORED') {
      flashBanner('PHASE SPORULÉE', 'La Verdure progresse dans les coursives…', 'spored');
    }
  }, [store.game, flashBanner]);

  useEffect(() => {
    if (store.game.phase !== 'SPORED') setSkippingAi(false);
  }, [store.game.phase]);

  const visibleSpored =
    store.game.started && store.game.phase !== 'GAMEOVER'
      ? store.game.spored.filter((s) => s.alive).length
      : 0;
  useEffect(() => {
    updateAmbientTension(visibleSpored, reducedMotion);
  }, [visibleSpored, reducedMotion, updateAmbientTension]);

  const [campaignCatalog, setCampaignCatalog] = useState<unknown | null>(null);
  const [campaignCatalogLoaded, setCampaignCatalogLoaded] = useState<boolean>(() => !useSeedCatalog);
  useEffect(() => {
    if (!useSeedCatalog) {
      setCampaignCatalogLoaded(true);
      return;
    }
    let cancelled = false;
    void loadSeedCatalogCached().then((data) => {
      if (!cancelled) {
        setCampaignCatalog(data);
        setCampaignCatalogLoaded(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [useSeedCatalog]);

  // Enregistrement de victoire (progression + économie)
  useEffect(() => {
    if (store.game.phase !== 'GAMEOVER') {
      victoryRecordedRef.current = false;
      campaignAdvancedRef.current = false;
      return;
    }
    if (!store.game.gameOver) return;
    const victory = Boolean(store.game.gameOver.victory);

    if (!victoryRecordedRef.current) {
      victoryRecordedRef.current = true;
      preVictoryProgressionRef.current = progressionRef?.current ?? createEmptyProgression();
      const params = {
        mission: store.game.mission,
        turns: store.game.turn,
        kills: store.game.kills,
        salvagersAlive: store.game.salvagers.filter((m) => m.alive).length,
        squadTotal: store.game.salvagers.length || SQUAD_SLOTS.length,
        survivingKits: survivingKitsOf(store.game.salvagers, lentCodesRef.current),
        survivingArmors: survivingArmorsOf(store.game.salvagers, lentArmorCodesRef.current),
        loot: victory ? getExtractedLoot(store.game).kinds : [],
      };
      if (victory) {
        recordVictory(params);
        // Ressources durables : seuls les objets ramenés par des survivants comptent.
        recordExtractedResources?.(getExtractedLoot(store.game).items);
        const combatData = computeMissionCombatData(store.game);
        if (combatData.totalData > 0) {
          recordMissionCombatData?.(combatData.totalData, combatData.entries);
        }
      } else {
        recordDefeat(params);
      }
    }

    if (campaignAdvancedRef.current) return;
    if (!victory || !store.game.mission.isProcedural || store.game.mission.isTutorial) {
      campaignAdvancedRef.current = true;
      return;
    }

    // Sans campaignCardNumber explicite, attendre la résolution du catalogue si son chargement est actif
    // afin de ne pas confondre un catalogue encore en vol avec un catalogue absent.
    const hasExplicitCardNumber = typeof store.game.mission.campaignCardNumber === 'number';
    if (!hasExplicitCardNumber && useSeedCatalog && !campaignCatalogLoaded) {
      return;
    }

    campaignAdvancedRef.current = true;
    const { sequence, length } = buildCampaignSequenceForContext({
      catalog: campaignCatalog,
      useSeedCatalog,
      curve: campaignCurveConfig,
      ladder: difficultyLadder,
      campaignIndex,
    });
    const campaignCards =
      useSeedCatalog && sequence.source === 'catalog' && sequence.cards.length > 0
        ? sequence.cards
        : null;
    const currentFrontierIndex = resolveCurrentCampaignIndex(
      campaignCards,
      preVictoryProgressionRef.current,
      campaignIndex ?? null,
      length,
    );
    const resolution = resolveCampaignAdvanceOnVictory({
      mission: store.game.mission,
      currentCampaignIndex: currentFrontierIndex,
      sequence,
      sequenceLength: length,
    });
    if (resolution.advance) {
      setCampaignIndex?.(resolution.nextIndex);
    } else if (resolution.reason === 'UNIDENTIFIABLE' && resolution.warning) {
      console.warn(resolution.warning);
    }
  }, [
    store.game,
    progressionRef,
    recordVictory,
    recordDefeat,
    recordMissionCombatData,
    recordExtractedResources,
    useSeedCatalog,
    campaignCatalog,
    campaignCatalogLoaded,
    campaignIndex,
    campaignCurveConfig,
    difficultyLadder,
    setCampaignIndex,
  ]);

  const persistSession = useCallback(
    (game: GameState) => {
      const liveTimeLeft = turnTimerStore.getSnapshot().timeLeft;
      const gameToSave = game.timeLeft === liveTimeLeft ? game : { ...game, timeLeft: liveTimeLeft };
      const result = saveGame(gameToSave, Date.now(), {
        lentCodes: lentCodesRef.current,
        lentArmorCodes: lentArmorCodesRef.current,
        killDecals: visualsRef.current.killDecals,
      });
      if (result.ok) {
        quotaWarnedRef.current = false;
        lastAutosavedGameRef.current = game;
      } else if (result.reason === 'quota' && !quotaWarnedRef.current) {
        quotaWarnedRef.current = true;
        notify(
          '⚠️ Espace de stockage saturé : la sauvegarde locale de la partie en cours a échoué.',
          'warning',
        );
      }
    },
    [notify, turnTimerStore],
  );

  // Sauvegarde automatique debouncée (ignore les changements purement liés à timeLeft)
  useEffect(() => {
    if (!store.game.started) return;
    if (
      lastAutosavedGameRef.current &&
      isOnlyTimeLeftChanged(lastAutosavedGameRef.current, store.game)
    ) {
      return;
    }
    const id = window.setTimeout(() => persistSession(store.game), AUTOSAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [store.game, persistSession]);
  useEffect(() => {
    const flush = () => {
      if (gameRef.current.started) persistSession(gameRef.current);
    };
    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        flush();
      }
    };
    window.addEventListener('pagehide', flush);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    return () => {
      window.removeEventListener('pagehide', flush);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [persistSession]);

  // Synchronisation du store sablier uniquement sur réinitialisation moteur ou changement de phase/activation
  useEffect(() => {
    if (store.timerResetSeq !== prevTimerResetSeqRef.current) {
      prevTimerResetSeqRef.current = store.timerResetSeq;
      turnTimerStore.sync({
        timeLeft: store.game.timeLeft,
        timerEnabled: store.game.timerEnabled,
        phase: store.game.phase,
      });
      return;
    }
    turnTimerStore.syncMeta({
      timerEnabled: store.game.timerEnabled,
      phase: store.game.phase,
    });
  }, [
    store.timerResetSeq,
    store.game.timeLeft,
    store.game.timerEnabled,
    store.game.phase,
    turnTimerStore,
  ]);

  // Sablier du tour Ferrailleur (1 Hz isolé dans turnTimerStore ; seul l'épuisement dispatche au reducer)
  useEffect(() => {
    if (store.game.phase !== 'SALVAGERS' || !store.game.timerEnabled || halted) return;
    if (store.game.placement) return;
    const id = window.setInterval(() => {
      const nextLeft = turnTimerStore.tick();
      if (nextLeft <= 0) {
        rawDispatch({ kind: 'GAME', action: { type: 'EXPIRE_TIMER' }, now: Date.now() });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [store.game.phase, store.game.timerEnabled, store.game.placement, halted, turnTimerStore]);

  // Boucle pas-à-pas de la phase IA Sporulée
  useEffect(() => {
    if (store.game.phase !== 'SPORED' || !store.game.ai || halted) return;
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

  // Fermeture du sélecteur de portes uniquement si le contexte du choix change
  // (pas à chaque seconde du sablier : `TICK_TIMER` produit un nouvel état).
  const doorPickerGameRef = useRef(store.game);
  useEffect(() => {
    if (isDoorPickerInvalidated(doorPickerGameRef.current, store.game)) {
      setDoorPickerChoices(null);
    }
    doorPickerGameRef.current = store.game;
  }, [store.game]);

  const dispatch = useCallback(
    (action: GameAction) => {
      initAudio();
      if (pausedRef.current && action.type !== 'TOGGLE_ENEMY_RANGE') {
        notify('⏸ Jeu en pause — appuyez sur P pour reprendre.', 'info');
        return;
      }
      if (action.type !== 'END_SALVAGER_TURN') endTurnConfirmUntilRef.current = 0;
      rawDispatch({ kind: 'GAME', action, now: Date.now() });
    },
    [initAudio, notify, pausedRef],
  );

  const undo = useCallback(() => {
    if (pausedRef.current) return;
    rawDispatch({ kind: 'UNDO' });
  }, [pausedRef]);

  const skipAiTurn = useCallback(() => setSkippingAi(true), []);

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
    const sel = getSelectedSalvager(game);
    const doors = getActionableDoorsForSalvager(game, sel);
    if (doors.length > 1) {
      setDoorPickerChoices(doors);
      return;
    }
    setDoorPickerChoices(null);
    dispatch({ type: 'TOGGLE_DOOR', doorKey: doors.length === 1 ? doors[0].key : null });
  }, [dispatch]);

  const requestEndTurn = useCallback(() => {
    const game = gameRef.current;
    if (game.phase !== 'SALVAGERS' || game.isAnimating) return;
    const now = Date.now();
    const ap = remainingSquadAp(game);
    if (ap > 0 && now > endTurnConfirmUntilRef.current) {
      endTurnConfirmUntilRef.current = now + END_TURN_CONFIRM_MS;
      notify(`Il reste ${ap} PA à l'équipe — confirmez pour terminer le tour.`, 'warning');
      return;
    }
    endTurnConfirmUntilRef.current = 0;
    dispatch({ type: 'END_SALVAGER_TURN' });
  }, [dispatch, notify]);

  const abandonMission = useCallback(() => {
    const game = gameRef.current;
    if (!game.started || game.phase === 'GAMEOVER') return;
    setAbandonConfirmOpen(true);
  }, []);

  const cancelAbandonMission = useCallback(() => {
    setAbandonConfirmOpen(false);
  }, []);

  const confirmAbandonMission = useCallback(() => {
    setAbandonConfirmOpen(false);
    const game = gameRef.current;
    if (!game.started || game.phase === 'GAMEOVER') return;
    setPaused(false);
    rawDispatch({ kind: 'GAME', action: { type: 'ABANDON_MISSION' }, now: Date.now() });
    clearSavedGame();
  }, [setPaused]);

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
    const game = gameRef.current;
    startSelectedMission(
      game.missionIndex,
      game.timerEnabled,
      game.mission.isProcedural || game.mission.isTutorial ? game.mission : undefined,
      game.turnTimeLimit,
    );
  }, [startSelectedMission]);

  const startTutorialMission = useCallback(
    (step = 1) => {
      const target = getTutorialMissionByStep(step) ?? TUTORIAL_MISSIONS[0];
      startSelectedMission(0, false, target, timerSeconds);
    },
    [startSelectedMission, timerSeconds],
  );

  const startNextTutorialMission = useCallback(() => {
    const game = gameRef.current;
    const nextTuto = getNextTutorialMission(game.mission.id);
    if (nextTuto) {
      startSelectedMission(0, false, nextTuto, game.turnTimeLimit);
      return;
    }
    const { sequence } = buildCampaignSequenceForContext({
      catalog: campaignCatalog,
      useSeedCatalog,
      curve: campaignCurveConfig,
      ladder: difficultyLadder,
      campaignIndex: 0,
    });
    if (campaignIndex == null) {
      setCampaignIndex?.(0);
    }
    if (useSeedCatalog && sequence.source === 'catalog' && sequence.cards[0]) {
      startSelectedMission(
        sequence.cards[0].seed - 1,
        timerEnabled,
        resolveCampaignCardMission(sequence.cards[0]),
        game.turnTimeLimit,
      );
      return;
    }
    const firstProc = getProceduralMission(1, { cardNumber: 1 });
    startSelectedMission(0, timerEnabled, firstProc, game.turnTimeLimit);
  }, [
    startSelectedMission,
    timerEnabled,
    useSeedCatalog,
    campaignCatalog,
    campaignIndex,
    campaignCurveConfig,
    difficultyLadder,
    setCampaignIndex,
  ]);

  const startNextProceduralMission = useCallback(() => {
    const game = gameRef.current;
    const { sequence, length } = buildCampaignSequenceForContext({
      catalog: campaignCatalog,
      useSeedCatalog,
      curve: campaignCurveConfig,
      ladder: difficultyLadder,
      campaignIndex,
    });
    const baseIdx = normalizeCampaignIndex(campaignIndex);
    const played = resolvePlayedCampaignCardIndex({
      mission: game.mission,
      currentCampaignIndex: baseIdx,
      sequence,
      sequenceLength: length,
    });
    const targetIdx = game.mission.isProcedural
      ? played.playedIndex !== null
        ? played.playedIndex + 1
        : baseIdx
      : 0;

    if (useSeedCatalog && sequence.source === 'catalog' && sequence.cards.length > 0) {
      const clampedIdx = Math.min(sequence.cards.length - 1, Math.max(0, targetIdx));
      const nextCard = sequence.cards[clampedIdx];
      if (nextCard) {
        setCampaignIndex?.(Math.max(baseIdx, nextCard.index));
        const nextMission = resolveCampaignCardMission(nextCard);
        startSelectedMission(
          nextCard.seed - 1,
          game.timerEnabled,
          nextMission,
          game.turnTimeLimit,
        );
        return;
      }
    }

    const nextNumber = Math.max(1, targetIdx + 1);
    setCampaignIndex?.(Math.max(baseIdx, nextNumber - 1));
    const nextMission = getProceduralMission(nextNumber, { cardNumber: nextNumber });
    startSelectedMission(nextNumber - 1, game.timerEnabled, nextMission, game.turnTimeLimit);
  }, [
    startSelectedMission,
    useSeedCatalog,
    campaignCatalog,
    campaignIndex,
    campaignCurveConfig,
    difficultyLadder,
    setCampaignIndex,
  ]);

  const showEndModal = isGameOverState && !endDismissed;
  const canReopenEndModal = isGameOverState && endDismissed;
  const canUndo = storeCanUndo(store) && !paused;

  const stateValue = useMemo<GameStateContextValue>(
    () => ({
      state: store.game,
      visuals: store.visuals,
      squadEditorMission: paintTargetMission ?? store.game.mission,
      salvagerVariantKeys,
      showEndModal,
      canReopenEndModal,
      abandonConfirmOpen,
      halted,
      canUndo,
      skippingAi,
      doorPickerChoices,
    }),
    [
      store.game,
      store.visuals,
      paintTargetMission,
      salvagerVariantKeys,
      showEndModal,
      canReopenEndModal,
      abandonConfirmOpen,
      halted,
      canUndo,
      skippingAi,
      doorPickerChoices,
    ],
  );

  const dispatchValue = useMemo<GameDispatchContextValue>(
    () => ({
      dispatch,
      undo,
      skipAiTurn,
      requestEndTurn,
      requestToggleDoor,
      openDoorPicker,
      closeDoorPicker,
      selectDoorFromPicker,
      abandonMission,
      confirmAbandonMission,
      cancelAbandonMission,
      startSelectedMission,
      replayMission,
      startTutorialMission,
      startNextTutorialMission,
      startNextProceduralMission,
    }),
    [
      dispatch,
      undo,
      skipAiTurn,
      requestEndTurn,
      requestToggleDoor,
      openDoorPicker,
      closeDoorPicker,
      selectDoorFromPicker,
      abandonMission,
      confirmAbandonMission,
      cancelAbandonMission,
      startSelectedMission,
      replayMission,
      startTutorialMission,
      startNextTutorialMission,
      startNextProceduralMission,
    ],
  );

  return createElement(
    TurnTimerProvider,
    { store: turnTimerStore, children: createElement(
      GameDispatchContext.Provider,
      { value: dispatchValue },
      createElement(GameStateContext.Provider, { value: stateValue }, children),
    ) },
  );
}

export function useGameState(): GameStateContextValue {
  const ctx = useContext(GameStateContext);
  if (!ctx) {
    throw new Error('useGameState must be used inside <GameSessionProvider>');
  }
  return ctx;
}

export function useGameDispatch(): GameDispatchContextValue {
  const ctx = useContext(GameDispatchContext);
  if (!ctx) {
    throw new Error('useGameDispatch must be used inside <GameSessionProvider>');
  }
  return ctx;
}
