import { useTurnTimer } from '../hooks/useTurnTimer';

/**
 * Pastille autonome du sablier : abonnée uniquement à `useTurnTimer()` pour que
 * les tics à 1 Hz ne déclenchent aucun re-rendu de `Hud` ni du plateau.
 */
export function TurnTimerBadge() {
  const { timeLeft, timerEnabled, phase } = useTurnTimer();
  if (!timerEnabled) return null;

  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;
  const timerLabel = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const timerUrgent = timeLeft <= 15 && phase === 'SALVAGERS';

  return (
    <div
      role="timer"
      aria-label={`Sablier ${timerLabel}`}
      className={`min-h-[40px] px-2 py-1 rounded-md border text-center min-w-[62px] whitespace-nowrap flex flex-col justify-center ${
        timerUrgent
          ? 'bg-orange-950/85 border-orange-400'
          : 'bg-slate-800 border-[var(--border-default)]'
      }`}
    >
      <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase leading-none">
        Temps
      </div>
      <div
        className={`font-orbitron text-sm font-bold leading-tight sh-tabular ${
          timerUrgent ? 'text-orange-300 animate-pulse' : 'text-[var(--lidar-400)]'
        }`}
      >
        {timerLabel}
      </div>
    </div>
  );
}
