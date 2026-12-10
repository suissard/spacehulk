import { useUiPreferences } from '../hooks/useGame';
import { TIMER_PRESETS, formatTimerPreset } from '../utils/preferences';

/** Préférence « Durée du tour Ferrailleur » (appliquée aux contrats, jamais à la Formation). */
export function TurnTimerSetting() {
  const { timerEnabled, setTimerEnabled, timerSeconds, setTimerSeconds } = useUiPreferences();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 min-h-[52px] p-3 rounded-lg bg-slate-900/80 border border-[var(--border-subtle)]">
      <label htmlFor="turn-timer-select" className="flex-1">
        <div className="text-sm font-bold text-[var(--text-primary)]">
          ⏱ Durée du tour Ferrailleur
        </div>
        <div className="text-xs text-[var(--text-muted)]">
          {timerEnabled
            ? `Fin automatique du tour après ${formatTimerPreset(timerSeconds)}`
            : 'Sans limite de temps (par défaut)'}
        </div>
      </label>
      <select
        id="turn-timer-select"
        aria-label="Durée du tour Ferrailleur"
        value={timerEnabled ? String(timerSeconds) : 'unlimited'}
        onChange={(e) => {
          const val = e.target.value;
          if (val === 'unlimited') {
            setTimerEnabled(false);
          } else {
            setTimerEnabled(true);
            setTimerSeconds(Number(val));
          }
        }}
        className="min-h-[44px] rounded-md bg-slate-900 border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] px-2.5 cursor-pointer"
      >
        <option value="unlimited">Illimité (∞)</option>
        {TIMER_PRESETS.map((sec) => (
          <option key={sec} value={String(sec)}>
            {formatTimerPreset(sec)}
          </option>
        ))}
      </select>
    </div>
  );
}
