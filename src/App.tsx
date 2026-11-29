import { Board } from './components/Board';
import { ButtonTooltips } from './components/ButtonTooltips';
import { EndDialog } from './components/EndDialog';
import { HomeScreen } from './components/HomeScreen';
import { Hud } from './components/Hud';
import { LogDialog } from './components/LogDialog';
import { MissionsDialog } from './components/MissionsDialog';
import { MobileControls } from './components/MobileControls';
import { OnboardingDialog } from './components/OnboardingDialog';
import { PaintWorkshopDialog } from './components/PaintWorkshopDialog';
import { RulesDialog } from './components/RulesDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { ShopDialog } from './components/ShopDialog';
import { SquadBar } from './components/SquadBar';
import { TerminatorLocatorOverlay } from './components/TerminatorLocatorOverlay';
import { GameProvider, useGame } from './hooks/useGame';
import { useKeyboard } from './hooks/useKeyboard';
import { PwaProvider } from './pwa/usePwa';

function SpaceHulkShell() {
  const {
    state,
    activeScreen,
    dispatch,
    showOnboarding,
    showMissions,
    showShop,
    showPaint,
    showRules,
    showSettings,
    showLog,
    showEndModal,
    doorPickerChoices,
    undo,
    togglePause,
    requestEndTurn,
    requestToggleDoor,
    selectDoorFromPicker,
    closeDoorPicker,
  } = useGame();

  useKeyboard({
    phase: state.phase,
    isAnimating: state.isAnimating,
    prompt: state.placement
      ? 'PLACEMENT'
      : state.reaction
        ? state.reaction.stage === 'CP'
          ? 'REACTION_CP'
          : 'REACTION_OVERWATCH'
        : null,
    disabled:
      activeScreen === 'home' ||
      showOnboarding ||
      showMissions ||
      showShop ||
      showPaint ||
      showRules ||
      showSettings ||
      showLog ||
      showEndModal,
    targetMode: state.targetMode,
    marines: state.marines,
    selectedMarineId: state.selectedMarineId,
    doorPickerChoices,
    dispatch,
    onUndo: undo,
    onTogglePause: togglePause,
    onEndTurn: requestEndTurn,
    onRequestToggleDoor: requestToggleDoor,
    onSelectDoorFromPicker: selectDoorFromPicker,
    onCloseDoorPicker: closeDoorPicker,
  });

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[var(--surface-base)] text-[var(--text-primary)]">
      {activeScreen === 'home' ? (
        <HomeScreen />
      ) : (
        <>
          <Hud />

          <main className="sh-workspace">
            <Board />

            <aside aria-label="Commandes tactiques" className="sh-sidebar safe-bottom">
              <SquadBar />
              <MobileControls />
            </aside>
          </main>

          <TerminatorLocatorOverlay />
        </>
      )}

      <OnboardingDialog />
      <MissionsDialog />
      <ShopDialog />
      <PaintWorkshopDialog />
      <RulesDialog />
      <SettingsDialog />
      <LogDialog />
      <EndDialog />
      <ButtonTooltips />
    </div>
  );
}

export function App() {
  return (
    <PwaProvider>
      <GameProvider>
        <SpaceHulkShell />
      </GameProvider>
    </PwaProvider>
  );
}

export default App;
