import { useGame } from '../hooks/useGame';

export function Hud() {
  const {
    state,
    audioEnabled,
    dispatch,
    toggleAudio,
    openMissions,
    openRules,
  } = useGame();

  let objText = state.mission.shortObj;
  if (state.mission.winType === 'KILL_COUNT') {
    objText = `Xenos : ${state.kills}/${state.mission.winTarget}`;
  } else if (state.mission.winType === 'SURVIVE_TURNS') {
    objText = `Tour : ${state.turn}/${state.mission.winTarget}`;
  }

  const mins = Math.floor(state.timeLeft / 60);
  const secs = state.timeLeft % 60;
  const timerLabel = state.timerEnabled
    ? `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : '∞';
  const timerColor =
    state.timerEnabled && state.timeLeft <= 30
      ? 'text-red-400 animate-pulse'
      : 'text-emerald-400';

  return (
    <header className="shrink-0 flex items-center justify-between gap-1.5 px-2 py-1.5 bg-slate-900/95 border-b border-slate-700/80 z-20">
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="px-1.5 py-0.5 rounded bg-red-900/80 border border-red-600/70 font-orbitron text-[10px] sm:text-xs font-bold text-red-100 tracking-wider shrink-0">
          SH
        </span>
        <div className="truncate">
          <div className="font-orbitron text-[10px] sm:text-xs font-bold text-amber-400 leading-tight truncate">
            {state.mission.code}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-300 leading-tight truncate">
            {objText}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        <div className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-center">
          <div className="text-[9px] text-slate-400 uppercase leading-none">Tour</div>
          <div className="font-orbitron text-xs font-bold text-white leading-tight">
            {state.turn}
          </div>
        </div>

        <div className="px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-600/60 text-center">
          <div className="text-[9px] text-amber-300 uppercase leading-none">PC</div>
          <div className="font-orbitron text-xs font-bold text-amber-400 leading-tight">
            {state.cp}
          </div>
        </div>

        <div className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-center">
          <div className="text-[9px] text-slate-400 uppercase leading-none">⏱</div>
          <div className={`font-orbitron text-xs font-bold leading-tight ${timerColor}`}>
            {timerLabel}
          </div>
        </div>

        <button
          type="button"
          onClick={() => dispatch({ type: 'TOGGLE_ENEMY_RANGE' })}
          title="Afficher/Masquer portées Xenos"
          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg border flex items-center justify-center text-sm ${
            state.showEnemyRange
              ? 'bg-purple-950/80 hover:bg-purple-900 border-purple-500'
              : 'bg-slate-800 hover:bg-slate-700 border-slate-600'
          }`}
        >
          📡
        </button>
        <button
          type="button"
          onClick={openMissions}
          title="Missions"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center text-sm"
        >
          🗺️
        </button>
        <button
          type="button"
          onClick={toggleAudio}
          title="Audio"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center text-sm"
        >
          {audioEnabled ? '🔊' : '🔇'}
        </button>
        <button
          type="button"
          onClick={openRules}
          title="Règles"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center text-sm"
        >
          📖
        </button>
      </div>
    </header>
  );
}
