import { createElement, useMemo, useState, type ReactNode } from 'react';
import type { ConsortiumPreset } from '../domain/paintPalette';
import type { ProgressionData } from '../domain/progression';
import type { ActionableDoor } from '../game/board';
import type { EconomyData, MissionRewardBreakdown, WeaponFinishDef } from '../game/shop';
import type { SquadArmorMap } from '../game/armors';
import type { SquadIndividualsState } from '../game/individuals';
import type { SquadLoadoutMap } from '../game/squad';
import { TUTORIAL_MISSIONS } from '../game/tutorial';
import type {
  GameAction,
  GameState,
  LoadoutId,
  MissionDef,
  ToastTone,
} from '../game/types';
import type { BoosterResult } from '../net/economyApi';
import type { SquadPaintConfig } from '../paint/storage';
import type { VisualTimeline } from '../render/effects';
import type { AiSpeed, CleanModePref } from '../utils/preferences';
import { loadSavedSession, type SavedSession } from '../utils/savegame';
import { EconomyProvider, useEconomy } from './useEconomyContext';
import { GameSessionProvider, useGameDispatch, useGameState } from './useGameSession';
import {
  PreferencesProvider,
  usePlayerProfile,
  usePreferences,
  useUiPreferences,
} from './usePreferencesContext';
import type { EconomyMode } from './useServerEconomy';
import { useTurnTimer } from './useTurnTimer';
import {
  UiOverlayProvider,
  useUiOverlay,
  type AppScreen,
  type LocatorPing,
  type MissionsTab,
  type WorkshopCategory,
  type ToastMessage,
  type TurnBannerInfo,
  type UiOverlayInitialTabs,
} from './useUiOverlayContext';

export type {
  AppScreen,
  LocatorPing,
  MissionsTab,
  WorkshopCategory,
  ToastMessage,
  ToastTone,
  TurnBannerInfo,
};

export {
  useEconomy,
  useGameDispatch,
  useGameState,
  usePlayerProfile,
  usePreferences,
  useTurnTimer,
  useUiOverlay,
  useUiPreferences,
};

export interface GameContextValue {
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
  squadArmors: SquadArmorMap | null;
  individualsState: SquadIndividualsState;
  setIndividualsState: (next: SquadIndividualsState) => void;
  rotateIndividualsPool: () => void;
  assignIndividualToSlot: (slotCode: string, recruitId: string) => void;
  squadEditorMission: MissionDef;
  salvagerVariantKeys: Readonly<Record<string, string | null>>;
  workshopCategory: WorkshopCategory;
  setWorkshopCategory: (cat: WorkshopCategory) => void;
  missionsTab: MissionsTab;
  setMissionsTab: (tab: MissionsTab) => void;
  missionsProcNumber: number;
  setMissionsProcNumber: (num: number) => void;
  missionsTutorialIdx: number;
  setMissionsTutorialIdx: (idx: number) => void;
  toast: ToastMessage | null;
  turnBanner: TurnBannerInfo | null;
  locatorPing: LocatorPing | null;
  audioEnabled: boolean;
  showOnboarding: boolean;
  showMissions: boolean;
  showWorkshop: boolean;
  showPaint: boolean;
  showRules: boolean;
  showSettings: boolean;
  showLog: boolean;
  showEndModal: boolean;
  canReopenEndModal: boolean;
  abandonConfirmOpen: boolean;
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
  pingSalvagerLocator: (salvagerId: string) => void;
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
  confirmAbandonMission: () => void;
  cancelAbandonMission: () => void;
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
  openWorkshop: () => void;
  closeWorkshop: () => void;
  buyShopItem: (itemId: string) => Promise<{ ok: boolean; message: string }>;
  openBooster: (
    boosterId: string,
  ) => Promise<{ ok: boolean; message: string; data?: BoosterResult }>;
  equipConsortiumToSquad: (preset: ConsortiumPreset) => void;
  equipWeaponFinishToSquad: (finish: WeaponFinishDef) => void;
  openPaint: (
    returnTo?: 'missions' | 'onboarding' | 'workshop' | null,
    targetMission?: MissionDef | null,
  ) => void;
  closePaint: () => void;
  applyPaintConfig: (next: SquadPaintConfig) => void;
  applySquadEditorConfig: (
    nextPaint: SquadPaintConfig,
    nextLoadouts: SquadLoadoutMap | null,
    nextArmors?: SquadArmorMap | null,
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

function deriveInitialTabs(saved: GameState | null): UiOverlayInitialTabs {
  if (!saved) {
    return {
      missionsTab: 'procedural',
      missionsProcNumber: 1,
      missionsTutorialIdx: 0,
    };
  }
  const missionsTab: MissionsTab =
    saved.started && saved.mission.isTutorial ? 'tutorial' : 'procedural';
  const missionsProcNumber =
    saved.started && saved.mission.isProcedural && saved.mission.missionNumber
      ? saved.mission.missionNumber
      : 1;
  const missionsTutorialIdx =
    saved.mission.isTutorial && saved.mission.tutorialStep
      ? Math.max(0, Math.min(TUTORIAL_MISSIONS.length - 1, saved.mission.tutorialStep - 1))
      : 0;
  return { missionsTab, missionsProcNumber, missionsTutorialIdx };
}

export function GameProvider({ children }: { children: ReactNode }) {
  // Lecture unique au montage : partie sauvegardée + prêts de mission associés.
  const [initialSession] = useState<SavedSession | null>(() => loadSavedSession());
  const initialSave = initialSession?.game ?? null;
  const [initialTabs] = useState<UiOverlayInitialTabs>(() => deriveInitialTabs(initialSave));

  return createElement(
    UiOverlayProvider,
    { initialTabs, children: createElement(
      PreferencesProvider,
      null,
      createElement(
        EconomyProvider,
        null,
        createElement(GameSessionProvider, {
          initialSave,
          initialLentCodes: initialSession?.lentCodes,
          initialLentArmorCodes: initialSession?.lentArmorCodes,
          initialKillDecals: initialSession?.killDecals,
          children,
        }),
      ),
    ) },
  );
}

/**
 * @deprecated Façade de compatibilité conservée uniquement pour la rétrocompatibilité des tests
 * d'intégration (`useGameContexts.test.ts`). Tous les composants et pages de l'application
 * consomment directement les hooks granulaires (`useUiOverlay`, `usePreferences`, `useEconomy`,
 * `useGameState`, `useGameDispatch`, `useTurnTimer`).
 */
export function useGame(): GameContextValue {
  const ui = useUiOverlay();
  const uiPrefs = useUiPreferences();
  const profile = usePlayerProfile();
  const eco = useEconomy();
  const gameState = useGameState();
  const gameDispatch = useGameDispatch();

  return useMemo<GameContextValue>(
    () => ({
      state: gameState.state,
      activeScreen: ui.activeScreen,
      visuals: gameState.visuals,
      progression: profile.progression,
      economy: eco.economy,
      economyMode: eco.economyMode,
      shopProgression: eco.shopProgression,
      economyBusy: eco.economyBusy,
      victoryRewardNote: eco.victoryRewardNote,
      purchasedLoadouts: eco.purchasedLoadouts,
      lastVictoryReward: eco.lastVictoryReward,
      unlockedLoadouts: eco.unlockedLoadouts,
      newlyUnlockedLoadouts: eco.newlyUnlockedLoadouts,
      paintConfig: profile.paintConfig,
      squadLoadouts: profile.squadLoadouts,
      squadArmors: profile.squadArmors,
      individualsState: profile.individualsState,
      setIndividualsState: profile.setIndividualsState,
      rotateIndividualsPool: profile.rotateIndividualsPool,
      assignIndividualToSlot: profile.assignIndividualToSlot,
      squadEditorMission: gameState.squadEditorMission,
      salvagerVariantKeys: gameState.salvagerVariantKeys,
      workshopCategory: ui.workshopCategory,
      setWorkshopCategory: ui.setWorkshopCategory,
      missionsTab: ui.missionsTab,
      setMissionsTab: ui.setMissionsTab,
      missionsProcNumber: ui.missionsProcNumber,
      setMissionsProcNumber: ui.setMissionsProcNumber,
      missionsTutorialIdx: ui.missionsTutorialIdx,
      setMissionsTutorialIdx: ui.setMissionsTutorialIdx,
      toast: ui.toast,
      turnBanner: ui.turnBanner,
      locatorPing: ui.locatorPing,
      audioEnabled: uiPrefs.audioEnabled,
      showOnboarding: ui.showOnboarding,
      showMissions: ui.showMissions,
      showWorkshop: ui.showWorkshop,
      showPaint: ui.showPaint,
      showRules: ui.showRules,
      showSettings: ui.showSettings,
      showLog: ui.showLog,
      showEndModal: gameState.showEndModal,
      canReopenEndModal: gameState.canReopenEndModal,
      abandonConfirmOpen: gameState.abandonConfirmOpen,
      paused: ui.paused,
      halted: gameState.halted,
      canUndo: gameState.canUndo,
      aiSpeed: uiPrefs.aiSpeed,
      skippingAi: gameState.skippingAi,
      timerEnabled: uiPrefs.timerEnabled,
      timerSeconds: uiPrefs.timerSeconds,
      cleanModePref: uiPrefs.cleanModePref,
      doorPickerChoices: gameState.doorPickerChoices,
      dispatch: gameDispatch.dispatch,
      pingSalvagerLocator: ui.pingSalvagerLocator,
      notify: ui.notify,
      undo: gameDispatch.undo,
      togglePause: ui.togglePause,
      cycleAiSpeed: uiPrefs.cycleAiSpeed,
      skipAiTurn: gameDispatch.skipAiTurn,
      requestEndTurn: gameDispatch.requestEndTurn,
      requestToggleDoor: gameDispatch.requestToggleDoor,
      openDoorPicker: gameDispatch.openDoorPicker,
      closeDoorPicker: gameDispatch.closeDoorPicker,
      selectDoorFromPicker: gameDispatch.selectDoorFromPicker,
      abandonMission: gameDispatch.abandonMission,
      confirmAbandonMission: gameDispatch.confirmAbandonMission,
      cancelAbandonMission: gameDispatch.cancelAbandonMission,
      setTimerEnabled: uiPrefs.setTimerEnabled,
      setTimerSeconds: uiPrefs.setTimerSeconds,
      setCleanModePref: uiPrefs.setCleanModePref,
      toggleAudio: uiPrefs.toggleAudio,
      goHome: ui.goHome,
      resumeGame: ui.resumeGame,
      openOnboarding: ui.openOnboarding,
      completeOnboarding: ui.completeOnboarding,
      openMissions: ui.openMissions,
      closeMissions: ui.closeMissions,
      openWorkshop: ui.openWorkshop,
      closeWorkshop: ui.closeWorkshop,
      buyShopItem: eco.buyShopItem,
      openBooster: eco.openBooster,
      equipConsortiumToSquad: profile.equipConsortiumToSquad,
      equipWeaponFinishToSquad: profile.equipWeaponFinishToSquad,
      openPaint: ui.openPaint,
      closePaint: ui.closePaint,
      applyPaintConfig: profile.applyPaintConfig,
      applySquadEditorConfig: profile.applySquadEditorConfig,
      openRules: ui.openRules,
      closeRules: ui.closeRules,
      openSettings: ui.openSettings,
      closeSettings: ui.closeSettings,
      openLog: ui.openLog,
      closeLog: ui.closeLog,
      dismissEndModal: ui.dismissEndModal,
      reopenEndModal: ui.reopenEndModal,
      startSelectedMission: gameDispatch.startSelectedMission,
      replayMission: gameDispatch.replayMission,
      startTutorialMission: gameDispatch.startTutorialMission,
      startNextTutorialMission: gameDispatch.startNextTutorialMission,
      startNextProceduralMission: gameDispatch.startNextProceduralMission,
      openMissionsFromEnd: ui.openMissionsFromEnd,
    }),
    [ui, uiPrefs, profile, eco, gameState, gameDispatch],
  );
}
