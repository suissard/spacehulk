import { Board } from './components/Board';
import { EndDialog } from './components/EndDialog';
import { Hud } from './components/Hud';
import { LogDialog } from './components/LogDialog';
import { MissionsDialog } from './components/MissionsDialog';
import { MobileControls } from './components/MobileControls';
import { OnboardingDialog } from './components/OnboardingDialog';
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
    showRules,
    showLog,
    showEndModal,
  } = useGame();

  useKeyboard({
    phase: state.phase,
    isAnimating: state.isAnimating,
    disabled: showOnboarding || showMissions || showRules || showLog || showEndModal,
    targetMode: state.targetMode,
    marines: state.marines,
    dispatch,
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
      <RulesDialog />
      <LogDialog />
      <EndDialog />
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
