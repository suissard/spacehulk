import { Board } from './components/Board';
import { ButtonTooltips } from './components/ButtonTooltips';
import { EndDialog } from './components/EndDialog';
import { Hud } from './components/Hud';
import { LogDialog } from './components/LogDialog';
import { MissionsDialog } from './components/MissionsDialog';
import { MobileControls } from './components/MobileControls';
import { OnboardingDialog } from './components/OnboardingDialog';
import { PaintWorkshopDialog } from './components/PaintWorkshopDialog';
import { RulesDialog } from './components/RulesDialog';
import { SquadBar } from './components/SquadBar';
import { GameProvider, useGame } from './hooks/useGame';
import { useKeyboard } from './hooks/useKeyboard';

function SpaceHulkShell() {
  const {
    state,
    dispatch,
    showOnboarding,
    showMissions,
    showPaint,
    showRules,
    showLog,
    showEndModal,
    undo,
    togglePause,
    requestEndTurn,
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
    disabled: showOnboarding || showMissions || showPaint || showRules || showLog || showEndModal,
    targetMode: state.targetMode,
    marines: state.marines,
    selectedMarineId: state.selectedMarineId,
    dispatch,
    onUndo: undo,
    onTogglePause: togglePause,
    onEndTurn: requestEndTurn,
  });

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[var(--surface-base)] text-[var(--text-primary)]">
      <Hud />

      <main className="sh-workspace">
        <Board />

        <aside aria-label="Commandes tactiques" className="sh-sidebar safe-bottom">
          <SquadBar />
          <MobileControls />
        </aside>
      </main>

      <OnboardingDialog />
      <MissionsDialog />
      <PaintWorkshopDialog />
      <RulesDialog />
      <LogDialog />
      <EndDialog />
      <ButtonTooltips />
    </div>
  );
}

export function App() {
  return (
    <GameProvider>
      <SpaceHulkShell />
    </GameProvider>
  );
}

export default App;
