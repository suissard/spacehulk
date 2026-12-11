import { describeEnemyStats, describeEnemyTraits, getEnemyProfile } from '../game/enemyProfile';
import type { Spored } from '../game/types';

export interface EnemyInfoCardProps {
  spored: Pick<Spored, 'composition'>;
  isBoss?: boolean;
  onClose?: () => void;
}

/** Infobulle de l'unité de la Verdure survolée ou inspectée : nom, statistiques et particularités. */
export function EnemyInfoCard({ spored, isBoss = false, onClose }: EnemyInfoCardProps) {
  const profile = getEnemyProfile(spored);
  const traits = describeEnemyTraits(profile);
  return (
    <div
      role="status"
      aria-live="polite"
      className={`${onClose ? 'pointer-events-auto' : 'pointer-events-none'} absolute bottom-16 left-2 z-20 max-w-[260px] rounded-xl border ${isBoss ? 'border-amber-400/80' : 'border-lime-500/60'} bg-slate-950/95 px-3 py-2 text-xs shadow-lg`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {isBoss && (
            <span className="rounded bg-red-900/90 border border-amber-400/70 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
              Cible
            </span>
          )}
          <div className="font-orbitron font-bold text-lime-200">{profile.name}</div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fiche ennemie"
            className="-mt-1 -mr-1 min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-md text-slate-300 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        )}
      </div>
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
