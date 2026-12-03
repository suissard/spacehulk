import { describeEnemyStats, describeEnemyTraits, getEnemyProfile } from '../game/enemyProfile';
import type { Spored } from '../game/types';

/** Infobulle de l'unité de la Verdure survolée : nom, statistiques et particularités. */
export function EnemyInfoCard({ spored }: { spored: Pick<Spored, 'composition'> }) {
  const profile = getEnemyProfile(spored);
  const traits = describeEnemyTraits(profile);
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute bottom-2 left-2 z-20 max-w-[260px] rounded-xl border border-lime-500/60 bg-slate-950/95 px-3 py-2 text-xs shadow-lg"
    >
      <div className="font-orbitron font-bold text-lime-200">{profile.name}</div>
      <div className="sh-tabular text-[11px] text-[var(--text-secondary)]">{describeEnemyStats(profile)}</div>
      {traits.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-[11px] text-[var(--text-muted)]">
          {traits.map((t) => (
            <li key={t}>• {t}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
