import { useGame } from '../hooks/useGame';

export function EndDialog() {
  const { state, showEndModal, replayMission, openMissionsFromEnd } = useGame();
  if (!showEndModal || !state.gameOver) return null;

  const { victory, message } = state.gameOver;
  const aliveCount = state.marines.filter((u) => u.alive).length;

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 z-50">
      <div className="w-full max-w-sm bg-slate-900 border-2 border-amber-500 rounded-xl p-5 text-center shadow-2xl space-y-3">
        <div className="text-4xl">{victory ? '🏆' : '☠️'}</div>
        <h2
          className={`font-orbitron text-lg font-black ${
            victory ? 'text-amber-400' : 'text-red-500'
          }`}
        >
          {victory ? 'VICTOIRE IMPÉRIALE' : 'ESCOUADE ANÉANTIE'}
        </h2>
        <p className="text-xs text-slate-300 leading-relaxed">{message}</p>
        <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-300">
          Tours : {state.turn} &nbsp;|&nbsp; Xenos éliminés : {state.kills} &nbsp;|&nbsp; Marines
          survivants : {aliveCount}/5
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={replayMission}
            className="py-2.5 rounded-lg bg-red-700 hover:bg-red-600 font-orbitron text-xs font-bold text-white cursor-pointer"
          >
            REJOUER
          </button>
          <button
            type="button"
            onClick={openMissionsFromEnd}
            className="py-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 font-orbitron text-xs font-bold text-white cursor-pointer"
          >
            MISSIONS
          </button>
        </div>
      </div>
    </div>
  );
}
