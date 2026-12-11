import { useMemo, useState } from 'react';
import {
  METRIC_LABELS,
  analyzeExperiment,
  factorLabel,
  type ExperimentMetric,
  type ExperimentSample,
  type FactorDef,
} from '../../game/sim/experiment';
import type { WinType } from '../../game/types';
import { pct } from './adminFormat';
import { AdminField, AdminPanel, DataTable, StatTile, adminInputClass } from './adminUi';
import { ImpactChart, InteractionMatrix, MainEffects, PairHeatmap } from './experimentCharts';
import { formatDelta, formatMetric } from './experimentFormat';
import { TableToggle } from './simCharts';

const WIN_TYPE_LABELS: Readonly<Record<WinType, string>> = {
  PURGE_ROOM: 'Purge de la Baie',
  BOX_RETRIEVAL: 'Boîte Noire',
  KILL_COUNT: 'Abattages',
  SURVIVE_TURNS: 'Survie',
  REACH_EXIT: 'Sortie',
  ASSASSINATION: 'Assassinat',
  SECURE: 'Sécurisation',
};

/** Panneau d'analyse statistique d'un plan d'expérience. */
export function ExperimentResultsPanel({
  factors,
  samples,
}: {
  factors: FactorDef[];
  samples: ExperimentSample[];
}) {
  const [metric, setMetric] = useState<ExperimentMetric>('win');
  const [winType, setWinType] = useState<WinType | 'ALL'>('ALL');
  const [pair, setPair] = useState<[number, number] | null>(null);
  const winTypes = useMemo(() => [...new Set(samples.map((s) => s.winType))], [samples]);
  const filtered = useMemo(
    () => (winType === 'ALL' ? samples : samples.filter((s) => s.winType === winType)),
    [samples, winType],
  );
  const analysis = useMemo(
    () => analyzeExperiment(factors, filtered, metric),
    [factors, filtered, metric],
  );
  const ranked = [...analysis.factors].sort((a, b) => b.eta2 - a.eta2);
  const top = ranked[0];
  const topPair =
    analysis.interactions.length > 0
      ? ([...analysis.interactions].sort((a, b) => b.eta2 - a.eta2)[0] ?? null)
      : null;
  const activePair: [number, number] | null =
    pair ?? (ranked.length >= 2 ? [ranked[0].index, ranked[1].index] : null);
  const best = analysis.cells[0];
  const worst = analysis.cells[analysis.cells.length - 1];

  if (analysis.samples === 0)
    return <p className="text-sm text-[var(--text-muted)]">Aucune partie pour ce filtre.</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <AdminField label="Métrique analysée">
          <select
            className={adminInputClass}
            value={metric}
            onChange={(e) => setMetric(e.target.value as ExperimentMetric)}
          >
            {(Object.keys(METRIC_LABELS) as ExperimentMetric[]).map((m) => (
              <option key={m} value={m}>
                {METRIC_LABELS[m]}
              </option>
            ))}
          </select>
        </AdminField>
        {winTypes.length > 1 && (
          <AdminField label="Type de contrat">
            <select
              className={adminInputClass}
              value={winType}
              onChange={(e) => setWinType(e.target.value as WinType | 'ALL')}
            >
              <option value="ALL">Tous ({samples.length})</option>
              {winTypes.map((w) => (
                <option key={w} value={w}>
                  {WIN_TYPE_LABELS[w]} ({samples.filter((s) => s.winType === w).length})
                </option>
              ))}
            </select>
          </AdminField>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatTile
          label="Parties analysées"
          value={analysis.samples}
          detail={`${analysis.cells.length} combinaison(s)`}
        />
        <StatTile
          label={METRIC_LABELS[metric]}
          value={formatMetric(metric, analysis.overall.mean)}
          detail={`IC 95 % : ${formatMetric(metric, analysis.overall.low, 0)}–${formatMetric(metric, analysis.overall.high, 0)}`}
        />
        <StatTile
          label="Facteur le plus influent"
          value={<span className="text-base">{top ? top.label : '—'}</span>}
          detail={
            top ? `η² ${pct(top.eta2, 1)} · écart ${formatDelta(metric, top.range)}` : undefined
          }
        />
        <StatTile
          label="Meilleure combinaison"
          value={best ? formatMetric(metric, best.mean) : '—'}
          detail={best ? best.labels.join(' · ') : undefined}
        />
      </div>

      <AdminPanel title="Impact des facteurs" className="!bg-slate-950/40">
        <ImpactChart analysis={analysis} />
      </AdminPanel>

      {factors.length >= 2 && (
        <AdminPanel title="Grille des interactions" className="!bg-slate-950/40">
          <p className="text-[11px] text-[var(--text-muted)]">
            Part de la variance de « {METRIC_LABELS[metric].toLowerCase()} » expliquée par chaque
            facteur (diagonale) et par chaque couple au-delà de leurs effets propres. Cliquez une
            case pour voir le détail du couple.
            {topPair && topPair.eta2 > 0.02 && (
              <>
                {' '}
                Interaction la plus forte : {analysis.factors[topPair.a].label} ×{' '}
                {analysis.factors[topPair.b].label} ({pct(topPair.eta2, 1)}).
              </>
            )}
          </p>
          <div className="grid gap-4 xl:grid-cols-[auto_1fr]">
            <InteractionMatrix analysis={analysis} selected={activePair} onSelect={setPair} />
            {activePair && <PairHeatmap analysis={analysis} a={activePair[0]} b={activePair[1]} />}
          </div>
        </AdminPanel>
      )}

      <AdminPanel title="Effet de chaque niveau" className="!bg-slate-950/40">
        <MainEffects analysis={analysis} />
      </AdminPanel>

      <AdminPanel title="Combinaisons" className="!bg-slate-950/40">
        <p className="text-[11px] text-[var(--text-muted)]">
          Écart entre la meilleure et la pire combinaison :{' '}
          {best && worst ? formatDelta(metric, Math.abs(best.mean - worst.mean)) : '—'}. Les petites
          cellules ont des intervalles larges : augmentez les parties par carte pour trancher.
        </p>
        <DataTable
          rows={analysis.cells.slice(0, 10)}
          columns={[
            ...factors.map((f, i) => ({
              key: `f${i}`,
              label: factorLabel(f.target),
              render: (c: (typeof analysis.cells)[number]) => c.labels[i],
            })),
            {
              key: 'value',
              label: METRIC_LABELS[metric],
              align: 'right' as const,
              render: (c) => formatMetric(metric, c.mean),
            },
            {
              key: 'ci',
              label: 'IC 95 %',
              align: 'right' as const,
              render: (c) => `${formatMetric(metric, c.low, 0)}–${formatMetric(metric, c.high, 0)}`,
            },
            { key: 'n', label: 'Parties', align: 'right' as const, render: (c) => c.n },
          ]}
        />
        <TableToggle>
          <DataTable
            rows={analysis.cells}
            columns={[
              ...factors.map((f, i) => ({
                key: `f${i}`,
                label: factorLabel(f.target),
                render: (c: (typeof analysis.cells)[number]) => c.labels[i],
              })),
              {
                key: 'value',
                label: METRIC_LABELS[metric],
                align: 'right' as const,
                render: (c) => formatMetric(metric, c.mean),
              },
              { key: 'n', label: 'Parties', align: 'right' as const, render: (c) => c.n },
            ]}
          />
        </TableToggle>
      </AdminPanel>
    </div>
  );
}
