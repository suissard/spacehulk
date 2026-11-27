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
    openLog,
  } = useGame();

  useKeyboard({
    phase: state.phase,
    isAnimating: state.isAnimating,
    disabled: showOnboarding || showMissions || showRules || showLog || showEndModal,
    targetMode: state.targetMode,
    marines: state.marines,
    dispatch,
  });

  const lastLogMsg = state.logs[0]?.msg ?? 'Prêt au déploiement.';

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[var(--surface-base)] text-[var(--text-primary)]">
      <Hud />

      <main className="sh-workspace">
        <Board />

        <aside
          aria-label="Commandes tactiques"
          className="sh-sidebar safe-bottom"
        >
          <button
            type="button"
            onClick={openLog}
            aria-label={`Ouvrir l'historique Auspex. Dernier message : ${lastLogMsg}`}
            className="lg:hidden w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-950/90 hover:bg-slate-900 border-b border-[var(--border-subtle)] text-left cursor-pointer"
          >
            <span className="text-[11px] font-orbitron font-bold text-[var(--auspex-400)] shrink-0">
              AUSPEX ▸
            </span>
            <span className="text-xs text-[var(--text-secondary)] truncate flex-1">
              {lastLogMsg}
            </span>
            <span
              className="text-xs text-[var(--text-muted)] shrink-0 font-semibold"
              aria-hidden="true"
            >
              📜
            </span>
          </button>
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
