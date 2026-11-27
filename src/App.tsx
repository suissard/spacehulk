import { Board } from './components/Board';
import { EndDialog } from './components/EndDialog';
import { Hud } from './components/Hud';
import { LogDialog } from './components/LogDialog';
import { MissionsDialog } from './components/MissionsDialog';
import { MobileControls } from './components/MobileControls';
import { RulesDialog } from './components/RulesDialog';
import { SquadBar } from './components/SquadBar';
import { GameProvider, useGame } from './hooks/useGame';
import { useKeyboard } from './hooks/useKeyboard';

function SpaceHulkShell() {
  const { state, dispatch, showMissions, showRules, showLog, showEndModal, openLog } = useGame();

  useKeyboard({
    phase: state.phase,
    isAnimating: state.isAnimating,
    disabled: showMissions || showRules || showLog || showEndModal,
    dispatch,
  });

  const lastLogMsg = state.logs[0]?.msg ?? 'Prêt au déploiement.';

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-slate-950 text-slate-100">
      <Hud />

      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden relative">
        <Board />

        <aside className="shrink-0 lg:w-80 flex flex-col bg-slate-900/95 border-t lg:border-t-0 lg:border-l border-slate-700/90 z-10">
          <button
            type="button"
            onClick={openLog}
            className="lg:hidden w-full flex items-center justify-between gap-2 px-2.5 py-1 bg-black/60 border-b border-slate-800 text-left"
          >
            <span className="text-[10px] font-orbitron text-emerald-400 shrink-0">AUSPEX ▸</span>
            <span className="text-[11px] text-slate-300 truncate flex-1">{lastLogMsg}</span>
            <span className="text-[10px] text-slate-500 shrink-0">📜</span>
          </button>
          <SquadBar />
          <MobileControls />
        </aside>
      </main>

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
