import { formatD100DamageRange, type D100TargetPreviewInfo } from '../game/d100';

export interface D100TargetPreviewProps {
  info: D100TargetPreviewInfo;
  /** Mode flottant sous le HUD pour éviter tout décalage vertical du plateau. */
  floating?: boolean;
}

/**
 * Bandeau compact d'aperçu tactique d100 dans le HUD :
 * chance de toucher, critique et plage de dégâts PV estimée sur la cible active.
 * Conçu pour rester lisible à 390 px sans troncature des valeurs numériques ni animation.
 */
export function D100TargetPreview({ info, floating = false }: D100TargetPreviewProps) {
  const hitPct = Math.round(info.preview.hitThreshold);
  const critPct = Math.round(info.preview.critThreshold);
  const dmgRange = formatD100DamageRange(info.preview);
  const modeLabel = info.mode === 'MELEE' ? 'Mêlée' : `Tir · ${info.distance} case${info.distance > 1 ? 's' : ''}`;

  return (
    <div
      data-d100-preview="true"
      role="status"
      aria-live="polite"
      className={
        floating
          ? 'pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-1.5 z-20 w-[min(96%,38rem)] px-2.5 py-1.5 rounded-lg border border-cyan-500/55 bg-slate-950/92 backdrop-blur-md shadow-xl flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs leading-snug'
          : 'mt-1.5 px-2.5 py-1.5 rounded-lg border border-cyan-500/45 bg-slate-900/90 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs leading-snug'
      }
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
        <span className="px-1.5 py-0.5 rounded bg-cyan-950 border border-cyan-500/60 font-orbitron text-[11px] font-bold text-cyan-200 shrink-0">
          d100
        </span>
        <span className="font-semibold text-[var(--text-primary)]">
          {info.targetName}
        </span>
        <span className="text-[11px] text-[var(--text-muted)]">
          {modeLabel}
        </span>
        {!info.converted && (
          <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-500/50 text-amber-200">
            profil générique
          </span>
        )}
        {info.preview.outOfRange && (
          <span className="text-[11px] px-1.5 py-0.5 rounded bg-orange-950/85 border border-orange-400/70 text-orange-200">
            hors portée
          </span>
        )}
        {info.mode === 'RANGED' && info.cover.level !== 'NONE' && (
          <span
            data-d100-cover={info.cover.level}
            className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 border border-amber-500/50 text-amber-200 whitespace-nowrap"
          >
            {info.cover.level === 'FULL'
              ? `Couvert lourd -${info.cover.penalty}%`
              : `Couvert -${info.cover.penalty}%`}
          </span>
        )}
        {info.targetStatuses.map((s) => (
          <span
            key={s.key}
            className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-slate-800 border border-[var(--border-subtle)] text-[var(--text-secondary)] whitespace-nowrap"
          >
            <span
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: s.color }}
            />
            {s.label}
          </span>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 sh-tabular">
        <span className="font-orbitron font-bold text-[var(--lidar-300)] whitespace-nowrap">
          Touche {hitPct}%
        </span>
        <span className="font-semibold text-[var(--amber-200)] whitespace-nowrap">
          Dégâts {dmgRange}
        </span>
        <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap">
          Crit {critPct}%
        </span>
      </div>
    </div>
  );
}
