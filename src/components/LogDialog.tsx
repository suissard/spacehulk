import { useGame } from '../hooks/useGame';

export function LogDialog() {
  const { state, showLog, closeLog } = useGame();
  if (!showLog) return null;

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 z-50">
      <div className="w-full max-w-md max-h-[80dvh] flex flex-col bg-slate-900 border border-emerald-700/70 rounded-xl shadow-2xl overflow-hidden">
        <div className="p-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <span className="font-orbitron text-xs font-bold text-emerald-400">
            HISTORIQUE AUSPEX
          </span>
          <button
            type="button"
            onClick={closeLog}
            className="w-7 h-7 rounded bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
        <div className="p-3 overflow-y-auto space-y-1.5 text-xs flex-1">
          {state.logs.map((l) => (
            <div key={l.id} className={l.colorClass}>
              {l.msg}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
