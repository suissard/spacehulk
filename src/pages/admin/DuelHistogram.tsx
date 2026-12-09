import { useMemo, useState } from 'react';
import type { DistributionStats, DuelMatrixCell } from '../../game/sim/duelMatrix';
import { num, pct } from './adminFormat';
import { buildHistogramBins, type HistogramMetric } from './duelHistogramBins';

export function DuelHistogram({ cell }: { cell: DuelMatrixCell }) {
  const [metric, setMetric] = useState<HistogramMetric>('SALVAGER_HP');

  const stats: DistributionStats =
    metric === 'SALVAGER_HP' ? cell.salvagerHpStats : cell.turnsStats;
  const unitLabel = metric === 'SALVAGER_HP' ? 'PV' : 'tours';

  const rawAxisMax =
    metric === 'SALVAGER_HP'
      ? Math.max(cell.avgSalvagerHpMax, stats.max, 1)
      : Math.max(stats.max, 1);

  const { bins, axisMax } = useMemo(
    () => buildHistogramBins(stats.values, rawAxisMax, 10),
    [stats.values, rawAxisMax],
  );

  const maxCount = Math.max(1, ...bins.map((b) => b.count));

  // Coordonnées SVG (sans dépendance)
  const width = 640;
  const height = 220;
  const padLeft = 42;
  const padRight = 18;
  const padTop = 34;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const toX = (value: number) => {
    const clamped = Math.max(0, Math.min(axisMax, value));
    return padLeft + (clamped / axisMax) * plotW;
  };

  const sigmaLow = Math.max(0, stats.mean - stats.stdDev);
  const sigmaHigh = Math.min(axisMax, stats.mean + stats.stdDev);
  const bandX = toX(sigmaLow);
  const bandW = Math.max(1, toX(sigmaHigh) - bandX);
  const meanX = toX(stats.mean);

  const winWidthPct = Math.round((cell.win.high - cell.win.low) * 100);

  return (
    <div
      className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/70 p-3 space-y-3"
      aria-label="Histogramme de distribution"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-orbitron text-xs font-bold text-[var(--amber-300)]">
            Distribution des itérations (histogramme &amp; écart type σ)
          </h3>
          <p className="text-[11px] text-[var(--text-muted)] sh-tabular">
            Calculé sur les {stats.n} valeurs brutes · Écart type d’échantillon (n−1)
          </p>
        </div>

        <div className="flex items-center gap-1.5" role="tablist" aria-label="Grandeur affichée">
          <button
            type="button"
            role="tab"
            aria-selected={metric === 'SALVAGER_HP'}
            onClick={() => setMetric('SALVAGER_HP')}
            className={`rounded-lg border px-2.5 py-1 text-xs cursor-pointer transition ${
              metric === 'SALVAGER_HP'
                ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/20 text-[var(--amber-200)] font-semibold'
                : 'border-[var(--border-subtle)] bg-slate-900/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            PV restants Ferrailleur
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={metric === 'TURNS'}
            onClick={() => setMetric('TURNS')}
            className={`rounded-lg border px-2.5 py-1 text-xs cursor-pointer transition ${
              metric === 'TURNS'
                ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/20 text-[var(--amber-200)] font-semibold'
                : 'border-[var(--border-subtle)] bg-slate-900/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Nombre de tours
          </button>
        </div>
      </div>

      {stats.n === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">
          Aucune valeur brute disponible pour cette grandeur.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs sh-tabular">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-slate-900/60 px-2.5 py-1.5">
              <div className="text-[10px] uppercase text-[var(--text-muted)]">Itérations (N)</div>
              <div className="font-orbitron font-bold text-[var(--text-primary)]">{stats.n}</div>
            </div>
            <div className="rounded-lg border border-[var(--amber-500)]/40 bg-[var(--amber-500)]/10 px-2.5 py-1.5">
              <div className="text-[10px] uppercase text-[var(--amber-200)]">Moyenne (μ)</div>
              <div className="font-orbitron font-bold text-[var(--amber-200)]">
                {num(stats.mean)} {unitLabel}
              </div>
            </div>
            <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/30 px-2.5 py-1.5">
              <div className="text-[10px] uppercase text-cyan-200">Écart type (σ)</div>
              <div className="font-orbitron font-bold text-cyan-100">
                ± {num(stats.stdDev)} {unitLabel}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-slate-900/60 px-2.5 py-1.5">
              <div className="text-[10px] uppercase text-[var(--text-muted)]">Bande μ ± σ</div>
              <div className="font-semibold text-[var(--text-primary)]">
                [{num(stats.mean - stats.stdDev)} ; {num(stats.mean + stats.stdDev)}]
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-slate-900/60 px-2.5 py-1.5">
              <div className="text-[10px] uppercase text-[var(--text-muted)]">Min / Max</div>
              <div className="font-semibold text-[var(--text-primary)]">
                {num(stats.min, 0)} / {num(stats.max, 0)} {unitLabel}
              </div>
            </div>
          </div>

          <figure className="space-y-2">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto max-h-[260px]"
              role="img"
              aria-label={`Histogramme ${metric === 'SALVAGER_HP' ? 'PV restants' : 'tours'} : moyenne ${num(stats.mean)}, écart type ${num(stats.stdDev)}, N=${stats.n}`}
            >
              {/* Grille horizontale */}
              {[0, 0.5, 1].map((frac) => {
                const y = padTop + plotH * (1 - frac);
                const tickVal = Math.round(maxCount * frac);
                return (
                  <g key={frac}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={width - padRight}
                      y2={y}
                      stroke="rgba(148,163,184,0.2)"
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="10"
                      fill="#94a3b8"
                    >
                      {tickVal}
                    </text>
                  </g>
                );
              })}

              {/* Bande ± σ */}
              <rect
                x={bandX}
                y={padTop}
                width={bandW}
                height={plotH}
                fill="rgba(34, 211, 238, 0.14)"
                stroke="rgba(34, 211, 238, 0.45)"
                strokeDasharray="4 3"
                strokeWidth="1"
              >
                <title>{`Bande μ ± σ : [${num(sigmaLow)} ; ${num(sigmaHigh)}] ${unitLabel}`}</title>
              </rect>

              {/* Barres d'histogramme */}
              {bins.map((bin) => {
                const x0 = toX(bin.from);
                const x1 = toX(bin.to + 1);
                const barW = Math.max(2, x1 - x0 - 3);
                const barH = (bin.count / maxCount) * plotH;
                const y = padTop + plotH - barH;
                return (
                  <g key={bin.index}>
                    <rect
                      x={x0 + 1.5}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={2}
                      fill="rgba(251, 191, 36, 0.8)"
                      stroke="rgba(251, 191, 36, 0.95)"
                      strokeWidth="0.75"
                    >
                      <title>{`${bin.label} ${unitLabel} : ${bin.count} / ${stats.n}`}</title>
                    </rect>
                    {bin.count > 0 && (
                      <text
                        x={x0 + 1.5 + barW / 2}
                        y={Math.max(padTop + 10, y - 3)}
                        textAnchor="middle"
                        fontSize="10"
                        fill="#fde68a"
                      >
                        {bin.count}
                      </text>
                    )}
                    <text
                      x={x0 + 1.5 + barW / 2}
                      y={height - 14}
                      textAnchor="middle"
                      fontSize="9"
                      fill="#94a3b8"
                    >
                      {bin.label}
                    </text>
                  </g>
                );
              })}

              {/* Barre d'erreur horizontale ± σ en haut du graphe */}
              <line
                x1={bandX}
                y1={padTop - 12}
                x2={bandX + bandW}
                y2={padTop - 12}
                stroke="#22d3ee"
                strokeWidth="2"
              />
              <line
                x1={bandX}
                y1={padTop - 17}
                x2={bandX}
                y2={padTop - 7}
                stroke="#22d3ee"
                strokeWidth="2"
              />
              <line
                x1={bandX + bandW}
                y1={padTop - 17}
                x2={bandX + bandW}
                y2={padTop - 7}
                stroke="#22d3ee"
                strokeWidth="2"
              />
              <circle cx={meanX} cy={padTop - 12} r="3.5" fill="#fbbf24" />

              {/* Ligne verticale de la moyenne μ */}
              <line
                x1={meanX}
                y1={padTop}
                x2={meanX}
                y2={padTop + plotH}
                stroke="#fbbf24"
                strokeWidth="2"
                strokeDasharray="5 3"
              />
              <text
                x={Math.min(width - padRight - 4, Math.max(padLeft + 4, meanX))}
                y={padTop - 21}
                textAnchor="middle"
                fontSize="10"
                fontWeight="bold"
                fill="#fde68a"
              >
                {`μ=${num(stats.mean)} · σ=${num(stats.stdDev)}`}
              </text>

              {/* Axe X */}
              <line
                x1={padLeft}
                y1={padTop + plotH}
                x2={width - padRight}
                y2={padTop + plotH}
                stroke="#475569"
                strokeWidth="1.2"
              />
            </svg>

            <div className="flex flex-wrap gap-1.5 text-[11px] text-[var(--text-secondary)] sh-tabular">
              {bins
                .filter((b) => b.count > 0)
                .map((b) => (
                  <span
                    key={b.index}
                    className="rounded border border-[var(--border-subtle)] bg-slate-900/70 px-2 py-0.5"
                  >
                    {b.label} {unitLabel} : <strong>{b.count}</strong>
                  </span>
                ))}
            </div>

            <p className="text-[11px] text-[var(--text-muted)]">
              Limite statistique : avec <strong>N = {cell.games}</strong> itération
              {cell.games > 1 ? 's' : ''}, l’intervalle de confiance de Wilson à 95 % sur le taux de
              victoire couvre <strong>{pct(cell.win.low)}–{pct(cell.win.high)}</strong> (largeur{' '}
              {winWidthPct} pts). La bande ± σ ({num(stats.stdDev)} {unitLabel}) décrit la
              dispersion observée sur ces {stats.n} duels, et non une précision fine lorsque N est
              modeste (ex. N = 20).
            </p>
          </figure>
        </>
      )}
    </div>
  );
}
