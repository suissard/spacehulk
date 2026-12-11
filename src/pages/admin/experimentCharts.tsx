/**
 * Graphiques du plan d'expérience : classement d'impact des facteurs, grille des
 * interactions, carte de chaleur d'un couple de facteurs et effets principaux.
 */
import type { ReactNode } from 'react';
import {
  METRIC_HIGHER_IS_BETTER,
  findInteraction,
  type Estimate,
  type ExperimentAnalysis,
  type ExperimentMetric,
  type FactorEffect,
} from '../../game/sim/experiment';
import { pct } from './adminFormat';
import { AdminTableScroll } from './adminUi';
import { formatDelta, formatMetric } from './experimentFormat';
import { useChartTip } from './chartTip';
import { DIVERGING, IMPACT_RAMP, VALUE_RAMP, rampColor } from './simChartColors';
import { TipLayer } from './simCharts';

function estimateTip(title: ReactNode, e: Estimate, metric: ExperimentMetric) {
  return (
    <>
      <div className="font-semibold">{title}</div>
      <div>
        {formatMetric(metric, e.mean)} · IC 95 % {formatMetric(metric, e.low, 0)}–
        {formatMetric(metric, e.high, 0)}
      </div>
      <div className="text-[var(--text-muted)]">{e.n} partie(s)</div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Classement d'impact
// ---------------------------------------------------------------------------

export function ImpactChart({ analysis }: { analysis: ExperimentAnalysis }) {
  const { ref, tip, show, hide } = useChartTip();
  const rows = [...analysis.factors].sort((a, b) => b.eta2 - a.eta2);
  const max = Math.max(0.0001, ...rows.map((r) => r.eta2));
  const better = METRIC_HIGHER_IS_BETTER[analysis.metric];
  return (
    <div ref={ref} className="relative space-y-1">
      <div className="grid grid-cols-[minmax(0,7rem)_1fr_3.5rem_5rem] sm:grid-cols-[minmax(0,12rem)_1fr_5rem_7rem] gap-2 px-1 text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
        <span>Facteur</span>
        <span>Part de variance expliquée (η²)</span>
        <span className="text-right">Écart</span>
        <span className="text-center">Sens (r)</span>
      </div>
      {rows.map((f) => {
        // Sens favorable : la métrique s'améliore quand le niveau augmente.
        const favorable = f.r === null ? null : better ? f.r : -f.r;
        return (
          <div
            key={f.index}
            className="grid grid-cols-[minmax(0,7rem)_1fr_3.5rem_5rem] sm:grid-cols-[minmax(0,12rem)_1fr_5rem_7rem] items-center gap-2 rounded px-1 py-0.5 hover:bg-white/[0.03]"
            onMouseMove={(e) =>
              show(
                e,
                <>
                  <div className="font-semibold">{f.label}</div>
                  <div>
                    η² {pct(f.eta2, 1)} de la variance · écart{' '}
                    {formatDelta(analysis.metric, f.range)}
                  </div>
                  <div>
                    Meilleur : {f.best.label} ({formatMetric(analysis.metric, f.best.mean)}) · pire
                    : {f.worst.label} ({formatMetric(analysis.metric, f.worst.mean)})
                  </div>
                  <div className="text-[var(--text-muted)]">
                    {f.significant
                      ? 'Écart significatif (intervalles disjoints)'
                      : 'Écart non significatif à 95 %'}
                    {f.r !== null && ` · corrélation r = ${f.r.toFixed(2)}`}
                  </div>
                </>,
              )
            }
            onMouseLeave={hide}
          >
            <span className="truncate text-[11px] text-[var(--text-secondary)]" title={f.label}>
              {f.significant && (
                <span className="mr-1 text-[var(--amber-300)]" title="Significatif">
                  ★
                </span>
              )}
              {f.label}
            </span>
            <div className="flex items-center gap-2">
              <div className="h-3.5 flex-1 rounded-sm bg-white/[0.06]">
                <div
                  className="h-full rounded-r"
                  style={{
                    width: `${(f.eta2 / max) * 100}%`,
                    background: rampColor(IMPACT_RAMP, 0.55 + 0.45 * (f.eta2 / max)).fill,
                  }}
                />
              </div>
              <span className="w-12 text-right text-[11px] text-[var(--text-primary)] sh-tabular">
                {pct(f.eta2, 1)}
              </span>
            </div>
            <span className="text-right text-[11px] text-[var(--text-primary)] sh-tabular">
              {formatDelta(analysis.metric, f.range)}
            </span>
            <SignBar value={favorable} raw={f.r} />
          </div>
        );
      })}
      <p className="px-1 pt-1 text-[10px] text-[var(--text-muted)]">
        ★ écart significatif · sens : bleu = monter ce paramètre aide les Ferrailleurs, orange = il
        les pénalise (facteurs numériques uniquement).
      </p>
      <TipLayer tip={tip} width={ref.current?.clientWidth ?? 0} />
    </div>
  );
}

/** Barre divergente de -1 à +1 autour d'un milieu neutre. */
function SignBar({ value, raw }: { value: number | null; raw: number | null }) {
  if (value === null || raw === null)
    return <span className="text-center text-[11px] text-[var(--text-muted)]">qualitatif</span>;
  const w = Math.min(1, Math.abs(value)) * 50;
  return (
    <div className="flex items-center gap-1.5">
      <div className="relative h-3 flex-1 rounded-sm bg-white/[0.06]">
        <span
          aria-hidden
          className="absolute left-1/2 top-0 h-full w-px"
          style={{ background: DIVERGING.neutral }}
        />
        <div
          className="absolute top-0 h-full"
          style={{
            left: value >= 0 ? '50%' : `${50 - w}%`,
            width: `${w}%`,
            background: value >= 0 ? DIVERGING.positive : DIVERGING.negative,
            borderRadius: value >= 0 ? '0 3px 3px 0' : '3px 0 0 3px',
          }}
        />
      </div>
      <span className="w-9 text-right text-[11px] text-[var(--text-primary)] sh-tabular">
        {raw >= 0 ? '+' : '−'}
        {Math.abs(raw).toFixed(2)}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Grille des interactions
// ---------------------------------------------------------------------------

export function InteractionMatrix({
  analysis,
  selected,
  onSelect,
}: {
  analysis: ExperimentAnalysis;
  selected: [number, number] | null;
  onSelect: (pair: [number, number]) => void;
}) {
  const { ref, tip, show, hide } = useChartTip();
  const f = analysis.factors;
  const values = [...f.map((x) => x.eta2), ...analysis.interactions.map((i) => i.eta2)];
  const max = Math.max(0.0001, ...values);
  const short = (s: string) => (s.length > 18 ? `${s.slice(0, 17)}…` : s);
  return (
    <div ref={ref} className="relative">
      <AdminTableScroll>
        <table className="border-separate border-spacing-[2px] text-[11px] sh-tabular">
          <thead>
            <tr>
              <th />
              {f.map((x) => (
                <th
                  key={x.index}
                  className="h-24 w-16 align-bottom font-normal text-[var(--text-secondary)]"
                  title={x.label}
                >
                  <div className="mx-auto w-4 [writing-mode:vertical-rl] rotate-180 whitespace-nowrap text-left">
                    {short(x.label)}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {f.map((row) => (
              <tr key={row.index}>
                <th
                  className="max-w-[11rem] truncate pr-2 text-right font-normal text-[var(--text-secondary)]"
                  title={row.label}
                >
                  {short(row.label)}
                </th>
                {f.map((col) => {
                  const diag = row.index === col.index;
                  const v = diag
                    ? row.eta2
                    : (findInteraction(analysis, row.index, col.index)?.eta2 ?? 0);
                  const { fill, ink } = rampColor(IMPACT_RAMP, v / max);
                  const isSel =
                    selected &&
                    ((selected[0] === row.index && selected[1] === col.index) ||
                      (selected[1] === row.index && selected[0] === col.index));
                  return (
                    <td key={col.index} className="p-0">
                      <button
                        type="button"
                        disabled={diag}
                        onClick={() => onSelect([row.index, col.index])}
                        onMouseMove={(e) =>
                          show(
                            e,
                            diag ? (
                              <>
                                <div className="font-semibold">{row.label}</div>
                                <div>Effet principal : η² {pct(v, 1)}</div>
                              </>
                            ) : (
                              <>
                                <div className="font-semibold">
                                  {row.label} × {col.label}
                                </div>
                                <div>Interaction : η² {pct(v, 1)}</div>
                                <div className="text-[var(--text-muted)]">
                                  Cliquer pour la carte de chaleur
                                </div>
                              </>
                            ),
                          )
                        }
                        onMouseLeave={hide}
                        className={`flex h-10 w-16 items-center justify-center rounded-[3px] ${
                          diag
                            ? 'cursor-default'
                            : 'cursor-pointer hover:ring-1 hover:ring-white/50'
                        } ${isSel ? 'ring-2 ring-[var(--text-primary)]' : ''} ${
                          diag ? 'border border-dashed border-white/25' : ''
                        }`}
                        style={{ background: fill, color: ink }}
                        aria-label={`${row.label}${diag ? '' : ` × ${col.label}`} : ${pct(v, 1)}`}
                      >
                        {pct(v, v < 0.1 ? 1 : 0)}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </AdminTableScroll>
      <div className="mt-2 flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
        <span>0 %</span>
        <div
          className="h-2 w-32 rounded-sm"
          style={{ background: `linear-gradient(90deg, ${IMPACT_RAMP.join(',')})` }}
        />
        <span>{pct(max, 0)}</span>
        <span className="ml-2">
          diagonale (pointillés) : effet propre du facteur · hors diagonale : interaction
        </span>
      </div>
      <TipLayer tip={tip} width={ref.current?.clientWidth ?? 0} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Carte de chaleur d'un couple de facteurs
// ---------------------------------------------------------------------------

export function PairHeatmap({
  analysis,
  a,
  b,
}: {
  analysis: ExperimentAnalysis;
  a: number;
  b: number;
}) {
  const { ref, tip, show, hide } = useChartTip();
  const inter = findInteraction(analysis, a, b);
  if (!inter) return null;
  const [fa, fb] = [analysis.factors[a], analysis.factors[b]];
  // La grille est stockée [plus petit index][plus grand index].
  const cell = (la: number, lb: number) => (a < b ? inter.grid[la][lb] : inter.grid[lb][la]);
  const all = inter.grid.flat().filter((e) => e.n > 0);
  const metric = analysis.metric;
  const lo = metric === 'win' ? 0 : Math.min(...all.map((e) => e.mean));
  const hi = metric === 'win' ? 1 : Math.max(...all.map((e) => e.mean));
  const better = METRIC_HIGHER_IS_BETTER[metric];
  const t = (v: number) => {
    const x = hi > lo ? (v - lo) / (hi - lo) : 0.5;
    return better ? x : 1 - x;
  };
  return (
    <div ref={ref} className="relative space-y-2">
      <div className="text-xs font-semibold text-[var(--text-primary)]">
        {fa.label} × {fb.label}
        <span className="ml-2 font-normal text-[var(--text-muted)]">
          interaction η² {pct(inter.eta2, 1)}
        </span>
      </div>
      <AdminTableScroll>
        <table className="border-separate border-spacing-[2px] text-[11px] sh-tabular">
          <thead>
            <tr>
              <th className="pr-2 text-right font-normal text-[10px] text-[var(--text-muted)]">
                {fa.label} ↓ · {fb.label} →
              </th>
              {fb.levels.map((l) => (
                <th
                  key={l.label}
                  className="min-w-[4.5rem] font-normal text-[var(--text-secondary)]"
                >
                  {l.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fa.levels.map((ra, la) => (
              <tr key={ra.label}>
                <th className="pr-2 text-right font-normal text-[var(--text-secondary)]">
                  {ra.label}
                </th>
                {fb.levels.map((rb, lb) => {
                  const e = cell(la, lb);
                  const { fill, ink } = rampColor(VALUE_RAMP, t(e.mean));
                  return (
                    <td key={rb.label} className="p-0">
                      <div
                        className="flex h-10 items-center justify-center rounded-[3px] font-semibold"
                        style={{ background: e.n ? fill : 'transparent', color: ink }}
                        onMouseMove={(ev) =>
                          show(
                            ev,
                            estimateTip(
                              `${fa.label} = ${ra.label} · ${fb.label} = ${rb.label}`,
                              e,
                              metric,
                            ),
                          )
                        }
                        onMouseLeave={hide}
                      >
                        {e.n ? formatMetric(metric, e.mean, 0) : '—'}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </AdminTableScroll>
      <div className="flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
        <span>{better ? 'défavorable' : 'favorable'}</span>
        <div
          className="h-2 w-32 rounded-sm"
          style={{
            background: `linear-gradient(90deg, ${(better ? VALUE_RAMP : [...VALUE_RAMP].reverse()).join(',')})`,
          }}
        />
        <span>{better ? 'favorable' : 'défavorable'}</span>
        <span className="ml-2">
          Si les lignes sont parallèles, les facteurs agissent indépendamment ; sinon, l’effet de
          l’un dépend de l’autre.
        </span>
      </div>
      <TipLayer tip={tip} width={ref.current?.clientWidth ?? 0} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Effets principaux (petits multiples, échelle commune)
// ---------------------------------------------------------------------------

function EffectPlot({
  factor,
  metric,
  lo,
  hi,
  overall,
}: {
  factor: FactorEffect;
  metric: ExperimentMetric;
  lo: number;
  hi: number;
  overall: number;
}) {
  const { ref, tip, show, hide } = useChartTip();
  const W = 220;
  const H = 110;
  const padX = 18;
  const padY = 10;
  const n = factor.levels.length;
  const x = (i: number) => padX + (n === 1 ? (W - 2 * padX) / 2 : (i * (W - 2 * padX)) / (n - 1));
  const y = (v: number) => padY + (1 - (hi > lo ? (v - lo) / (hi - lo) : 0.5)) * (H - 2 * padY);
  const pts = factor.levels.map((l, i) => ({ l, i, cx: x(i), cy: y(l.mean) }));
  return (
    <figure
      ref={ref}
      className="relative min-w-0 rounded-xl border border-[var(--border-subtle)] bg-slate-950/40 p-2"
    >
      <figcaption className="mb-1 flex items-baseline justify-between gap-2">
        <span
          className="truncate text-[11px] font-semibold text-[var(--text-primary)]"
          title={factor.label}
        >
          {factor.label}
        </span>
        <span className="shrink-0 text-[10px] text-[var(--text-muted)] sh-tabular">
          η² {pct(factor.eta2, 1)}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + 14}`} className="w-full" role="img" aria-label={factor.label}>
        <line
          x1={padX / 2}
          x2={W - padX / 2}
          y1={y(overall)}
          y2={y(overall)}
          stroke="var(--border-strong)"
          strokeDasharray="3 3"
          strokeWidth={1}
        />
        <polyline
          points={pts
            .filter((p) => p.l.n)
            .map((p) => `${p.cx},${p.cy}`)
            .join(' ')}
          fill="none"
          stroke={DIVERGING.positive}
          strokeWidth={2}
        />
        {pts.map((p) =>
          p.l.n ? (
            <g
              key={p.i}
              onMouseMove={(e) =>
                show(e, estimateTip(`${factor.label} = ${p.l.label}`, p.l, metric))
              }
              onMouseLeave={hide}
            >
              <rect x={p.cx - 14} y={0} width={28} height={H} fill="transparent" />
              <line
                x1={p.cx}
                x2={p.cx}
                y1={y(p.l.high)}
                y2={y(p.l.low)}
                stroke="var(--text-secondary)"
                strokeWidth={1.5}
              />
              <circle
                cx={p.cx}
                cy={p.cy}
                r={4.5}
                fill={DIVERGING.positive}
                stroke="var(--surface-panel)"
                strokeWidth={2}
              />
            </g>
          ) : null,
        )}
        {pts.map((p) => (
          <text
            key={`t${p.i}`}
            x={p.cx}
            y={H + 11}
            textAnchor="middle"
            fontSize="9"
            fill="var(--text-muted)"
          >
            {p.l.label.length > 9 ? `${p.l.label.slice(0, 8)}…` : p.l.label}
          </text>
        ))}
      </svg>
      <TipLayer tip={tip} width={ref.current?.clientWidth ?? 0} />
    </figure>
  );
}

export function MainEffects({ analysis }: { analysis: ExperimentAnalysis }) {
  const metric = analysis.metric;
  const all = analysis.factors.flatMap((f) => f.levels.filter((l) => l.n > 0));
  const lo = metric === 'win' ? 0 : Math.min(...all.map((l) => l.low));
  const hi = metric === 'win' ? 1 : Math.max(...all.map((l) => l.high));
  const sorted = [...analysis.factors].sort((a, b) => b.eta2 - a.eta2);
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((f) => (
          <EffectPlot
            key={f.index}
            factor={f}
            metric={metric}
            lo={lo}
            hi={hi}
            overall={analysis.overall.mean}
          />
        ))}
      </div>
      <p className="text-[10px] text-[var(--text-muted)]">
        Échelle verticale commune ({formatMetric(metric, lo, 0)} – {formatMetric(metric, hi, 0)}) ·
        point : moyenne du niveau · trait : IC 95 % · pointillés : moyenne générale.
      </p>
    </div>
  );
}
