import { useState } from 'react';
import { MISSIONS } from '../game/missions';
import { useGame } from '../hooks/useGame';
import { ModalDialog } from './ModalDialog';

export function MissionsDialog() {
  const { state, showMissions, closeMissions, openOnboarding, dispatch, startSelectedMission } =
    useGame();
  const [selectedIdx, setSelectedIdx] = useState(state.missionIndex);
  const [timerChecked, setTimerChecked] = useState(state.timerEnabled);

  const cur = MISSIONS[selectedIdx] ?? MISSIONS[0];

  const handleSelectMission = (idx: number) => {
    setSelectedIdx(idx);
    if (!state.started) {
      dispatch({ type: 'PREVIEW_MISSION', missionIndex: idx });
    }
  };

  return (
    <ModalDialog
      open={showMissions}
      onClose={state.started ? closeMissions : undefined}
      titleId="missions-dialog-title"
      borderClass="border-[var(--blood-700)]"
    >
      <div className="p-3 sm:p-4 bg-gradient-to-r from-red-950 via-slate-900 to-slate-900 border-b border-red-900/60 flex items-center justify-between gap-2">
        <div>
          <h1
            id="missions-dialog-title"
            className="font-orbitron text-base sm:text-lg font-black text-[var(--text-primary)] tracking-wider"
          >
            SPACE HULK
          </h1>
          <p className="text-xs text-[var(--amber-300)] font-semibold">
            Édition Tactique Stricte — Blood Angels
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              closeMissions();
              openOnboarding();
            }}
            className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
          >
            ? Guide
          </button>
          {state.started && (
            <button
              type="button"
              onClick={closeMissions}
              aria-label="Fermer la sélection des missions"
              className="hud-icon-btn text-sm font-bold"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      <div className="p-3 sm:p-4 overflow-y-auto space-y-3">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Choisir une mission">
          {MISSIONS.map((mis, idx) => {
            const active = idx === selectedIdx;
            return (
              <button
                key={mis.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleSelectMission(idx)}
                className={`min-h-[56px] p-2.5 rounded-lg border text-left transition cursor-pointer ${
                  active
                    ? 'bg-red-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                    : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div
                  className={`font-orbitron text-[11px] font-bold ${
                    active ? 'text-[var(--amber-300)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {mis.code}
                </div>
                <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                  {mis.title}
                </div>
              </button>
            );
          })}
        </div>

        <div className="p-3 rounded-lg bg-slate-950/90 border border-[var(--border-default)] space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-orbitron text-xs font-bold text-[var(--amber-300)]">
              {cur.code}
            </span>
            <span className="text-xs px-2 py-0.5 rounded bg-red-950 border border-red-700 text-red-100 font-semibold">
              {cur.shortObj}
            </span>
          </div>
          <h2 className="font-orbitron text-sm font-bold text-[var(--text-primary)]">
            {cur.title}
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{cur.desc}</p>
        </div>

        <label className="flex items-center justify-between gap-3 min-h-[52px] p-3 rounded-lg bg-slate-800/75 border border-[var(--border-default)] cursor-pointer">
          <div>
            <div className="text-sm font-bold text-[var(--text-primary)]">
              ⏱ Sablier Strict (3 min / tour)
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              Fin automatique du tour Marine si le temps expire
            </div>
          </div>
          <input
            type="checkbox"
            checked={timerChecked}
            onChange={(e) => setTimerChecked(e.target.checked)}
            className="w-5 h-5 accent-amber-500 shrink-0"
          />
        </label>

        <button
          type="button"
          onClick={() => startSelectedMission(selectedIdx, timerChecked)}
          className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-r from-red-700 to-red-900 hover:from-red-600 hover:to-red-800 border border-red-400/80 font-orbitron text-sm font-bold text-white tracking-wider shadow-lg active:scale-[0.98] transition cursor-pointer"
        >
          ⚔️ DÉPLOYER L&apos;ESCOUADE
        </button>
      </div>
    </ModalDialog>
  );
}
