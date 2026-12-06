import { useEffect, useRef, useState } from 'react';
import { useGameState, useUiPreferences } from '../hooks/useGame';
import { haptic } from '../utils/juice';
import { streakLabel } from '../utils/killStreak';

/**
 * Compteur de Sporulés neutralisés (rebondit à chaque élimination) et bannière de série
 * quand plusieurs contaminés tombent d'un coup ou s'enchaînent dans le même tour.
 */
export function KillStreak() {
  const { state } = useGameState();
  const { playSounds } = useUiPreferences();
  const prevKills = useRef(state.kills);
  const turnKey = `${state.mission.id}:${state.turn}`;
  const turnRef = useRef({ key: turnKey, kills: 0 });
  const [bump, setBump] = useState(0);
  const [banner, setBanner] = useState<{ id: number; text: string } | null>(null);

  useEffect(() => {
    const delta = state.kills - prevKills.current;
    prevKills.current = state.kills;
    if (turnRef.current.key !== turnKey) turnRef.current = { key: turnKey, kills: 0 };
    if (delta <= 0) return;
    turnRef.current.kills += delta;
    setBump((n) => n + 1);
    const text = streakLabel(delta, turnRef.current.kills);
    if (!text) return;
    setBanner((b) => ({ id: (b?.id ?? 0) + 1, text }));
    playSounds(['STREAK']);
    haptic([15, 30, 25]);
    const t = window.setTimeout(() => setBanner(null), 1500);
    return () => window.clearTimeout(t);
  }, [state.kills, turnKey, playSounds]);

  if (!state.started || state.gameOver) return null;

  return (
    <>
      <div
        aria-label={`${state.kills} Sporulés neutralisés`}
        className="absolute top-2 right-2 z-20 pointer-events-none px-2 py-1 rounded-md bg-slate-950/85 border border-lime-500/60 font-orbitron text-xs font-black text-lime-300 sh-tabular shadow-lg"
      >
        <span key={bump} className={bump > 0 ? 'sh-kill-counter inline-block' : 'inline-block'}>
          ☣ {state.kills}
        </span>
      </div>
      {banner && (
        <div
          key={banner.id}
          role="status"
          aria-live="polite"
          className="sh-kill-streak absolute top-[22%] left-1/2 z-30 pointer-events-none font-orbitron text-lg sm:text-2xl font-black tracking-wider text-lime-300 whitespace-nowrap"
        >
          {banner.text}
        </div>
      )}
    </>
  );
}
