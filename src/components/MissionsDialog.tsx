import { useState } from 'react';
import { MISSIONS } from '../game/missions';
import { useGame } from '../hooks/useGame';

export function MissionsDialog() {
  const { state, showMissions, closeMissions, dispatch, startSelectedMission } = useGame();
  const [selectedIdx, setSelectedIdx] = useState(state.missionIndex);
  const [timerChecked, setTimerChecked] = useState(state.timerEnabled);

  if (!showMissions) return null;

  const cur = MISSIONS[selectedIdx] ?? MISSIONS[0];

  const handleSelectMission = (idx: number) => {
    setSelectedIdx(idx);
    if (!state.started) {
      dispatch({ type: 'PREVIEW_MISSION', missionIndex: idx });
    }
  };

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 z-50">
      <div className="w-full max-w-lg max-h-[92dvh] flex flex-col bg-slate-900 border border-red-800/80 rounded-xl shadow-2xl overflow-hidden">
        <div className="p-3 sm:p-4 bg-gradient-to-r from-red-950 via-slate-900 to-slate-900 border-b border-red-900/60 flex items-center justify-between">
          <div>
            <h1 className="font-orbitron text-base sm:text-lg font-black text-white tracking-wider">
              SPACE HULK
            </h1>
            <p className="text-xs text-amber-400 font-semibold">
              Édition Tactique Stricte — Blood Angels
            </p>
          </div>
          {state.started && (
            <button
              type="button"
              onClick={closeMissions}
              className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-600 text-slate-300 text-sm font-bold cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>

        <div className="p-3 sm:p-4 overflow-y-auto space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {MISSIONS.map((mis, idx) => {
              const active = idx === selectedIdx;
              return (
                <button
                  key={mis.id}
                  type="button"
                  onClick={() => handleSelectMission(idx)}
                  className={`p-2 rounded-lg border text-left transition cursor-pointer ${
                    active
                      ? 'bg-red-950/80 border-amber-400'
                      : 'bg-slate-800/80 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  <div
                    className={`font-orbitron text-[10px] font-bold ${
                      active ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  >
                    {mis.code}
                  </div>
                  <div className="text-xs font-bold text-white truncate">{mis.title}</div>
                </button>
              );
            })}
          </div>

          <div className="p-3 rounded-lg bg-slate-950/90 border border-slate-700/80">
            <div className="flex items-center justify-between mb-1">
              <span className="font-orbitron text-xs font-bold text-amber-400">{cur.code}</span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-red-900/60 border border-red-700/60 text-red-200 font-semibold">
                {cur.shortObj}
              </span>
            </div>
            <h2 className="font-orbitron text-sm font-bold text-white mb-1">{cur.title}</h2>
            <p className="text-xs text-slate-300 leading-relaxed">{cur.desc}</p>
          </div>

          <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-800/70 border border-slate-700 cursor-pointer">
            <div>
              <div className="text-xs font-bold text-white">⏱ Sablier Strict (3 min / tour)</div>
              <div className="text-[11px] text-slate-400">
                Fin automatique du tour Marine si le temps expire
              </div>
            </div>
            <input
              type="checkbox"
              checked={timerChecked}
              onChange={(e) => setTimerChecked(e.target.checked)}
              className="w-4 h-4 accent-amber-500"
            />
          </label>

          <button
            type="button"
            onClick={() => startSelectedMission(selectedIdx, timerChecked)}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-red-700 to-red-900 hover:from-red-600 hover:to-red-800 border border-red-500 font-orbitron text-sm font-bold text-white tracking-wider shadow-lg active:scale-[0.98] transition cursor-pointer"
          >
            ⚔️ DÉPLOYER L&apos;ESCOUADE
          </button>
        </div>
      </div>
    </div>
  );
}
