import { clampNoise, getNoiseTier } from '../game/noise';
import type { CreaturePoolState, NoiseTierId } from '../game/types';
import { formatTabularCounter } from '../utils/layoutStability';

interface NoiseTierVisual {
  containerCls: string;
  labelCls: string;
  barCls: string;
}

const NOISE_TIER_VISUALS: Readonly<Record<NoiseTierId, NoiseTierVisual>> = {
  CALM: {
    containerCls: 'bg-emerald-950/60 border-emerald-500/60',
    labelCls: 'text-emerald-300',
    barCls: 'bg-emerald-400',
  },
  NOISY: {
    containerCls: 'bg-amber-950/75 border-amber-500/80',
    labelCls: 'text-amber-300',
    barCls: 'bg-amber-400',
  },
  DEAFENING: {
    containerCls: 'bg-rose-950/85 border-rose-500/90',
    labelCls: 'text-rose-300',
    barCls: 'bg-rose-500',
  },
};

export interface NoiseGaugeProps {
  noise: number;
  creaturePool?: Pick<CreaturePoolState, 'remaining' | 'total'>;
}

/** Jauge acoustique du HUD : valeur tabulaire, barre de niveau, palier qualitatif et vivier. */
export function NoiseGauge({ noise, creaturePool }: NoiseGaugeProps) {
  const value = clampNoise(noise);
  const tier = getNoiseTier(value);
  const visual = NOISE_TIER_VISUALS[tier.id];
  const remaining = creaturePool?.remaining ?? 0;
  const total = creaturePool?.total ?? 0;
  const poolText =
    total > 0
      ? remaining > 0
        ? `Vivier : ${remaining}/${total} créatures`
        : 'Vivier épuisé (0 renfort)'
      : 'Secteur sans vivier de renforts';
  const ariaLabel = `Bruit ${value} sur 100 — ${tier.label}. ${poolText}`;
  const tooltip = `Niveau de bruit : ${value}/100 (${tier.label}) — ${poolText}`;

  return (
    <div
      role="status"
      tabIndex={0}
      aria-label={ariaLabel}
      data-tooltip={tooltip}
      data-noise-gauge="true"
      data-noise-tier={tier.id}
      data-noise-value={value}
      data-pool-remaining={remaining}
      data-pool-total={total}
      className={`min-h-[40px] px-2 py-1 rounded-md border min-w-[96px] whitespace-nowrap flex flex-col justify-center gap-0.5 ${visual.containerCls}`}
    >
      <div className="flex items-center justify-between gap-2 leading-none">
        <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">
          Bruit
        </span>
        <span className={`font-orbitron text-[11px] font-bold ${visual.labelCls}`}>
          {tier.label}
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <div
          aria-hidden="true"
          className="h-1.5 flex-1 min-w-[44px] rounded-full bg-slate-900/90 overflow-hidden"
        >
          <div
            className={`h-full transition-all duration-200 ${visual.barCls}`}
            style={{ width: `${value}%` }}
          />
        </div>
        <span className={`font-orbitron text-xs font-bold leading-none sh-tabular ${visual.labelCls}`}>
          {formatTabularCounter(value)}
        </span>
        {total > 0 && (
          <span
            aria-hidden="true"
            className="text-[11px] font-semibold text-[var(--text-muted)] leading-none sh-tabular"
          >
            · {remaining}/{total}
          </span>
        )}
      </div>
    </div>
  );
}
