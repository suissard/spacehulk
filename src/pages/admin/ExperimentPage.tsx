import { useEffect, useMemo, useRef, useState } from 'react';
import { ActionButton } from '../../components/ActionButton';
import type { SegmentDef } from '../../game/generator';
import {
  GENERATION_KEEPS_LAYOUT,
  MAX_EXPERIMENT_TASKS,
  METRIC_LABELS,
  analyzeExperiment,
  baseValue,
  categoricalOptions,
  countCells,
  experimentVariants,
  slotsWearingArmor,
  type BaseSquad,
  factorCatalog,
  factorKey,
  factorLabel,
  isCategorical,
  levelLabel,
  packSamples,
  suggestedLevels,
  toSamples,
  unpackSamples,
  validateFactors,
  type ExperimentMetric,
  type ExperimentSample,
  type FactorDef,
  type FactorTarget,
  type PackedSamples,
} from '../../game/sim/experiment';
import {
  describeMapSource,
  isGeneratedSource,
  mapSimilarity,
  resolveMapDetailed,
  spawnMetrics,
  type MapSource,
  type SimJob,
} from '../../game/sim/jobs';
import { SALVAGER_AI_PROFILES, type SalvagerAiProfileId } from '../../game/salvagerAi';
import type { ArmorId, MissionDef, WinType } from '../../game/types';
import { ARMOR_CATALOG, ARMOR_ORDER } from '../../game/armors';
import { SQUAD_SLOTS } from '../../game/missions';
import type { SimVariant } from '../../game/sim/variants';
import { useSimulationRunner } from '../../hooks/useSimulationRunner';
import {
  describeDevError,
  listDevRecords,
  saveDevRecord,
  type DevRecord,
} from '../../net/devTools';
import { downloadText, num, parseIntIn, pct } from './adminFormat';
import {
  AdminCheck,
  AdminField,
  AdminPanel,
  DataTable,
  StatTile,
  adminInputClass,
} from './adminUi';
import { ImpactChart, InteractionMatrix, MainEffects, PairHeatmap } from './experimentCharts';
import { formatDelta, formatMetric } from './experimentFormat';
import { MapPicker } from './SimMapPicker';
import { CompositionTable } from './SimVariantsEditor';
import { DEFAULT_MAP_FORM, buildMaps, type MapForm } from './simMapForm';
import { TableToggle } from './simCharts';

/** Ligne de l'éditeur : le texte des niveaux numériques est conservé tel que saisi. */
interface FactorRow {
  id: number;
  target: FactorTarget;
  text: string;
  picks: string[];
}

interface SavedExperiment {
  experiment: { name: string; factors: FactorDef[]; base?: BaseSquad };
  samples: PackedSamples;
}

interface ExperimentRun {
  name: string;
  factors: FactorDef[];
  base?: BaseSquad;
}

const BASE_LABEL = 'Escouade de base';

const WIN_TYPE_LABELS: Readonly<Record<WinType, string>> = {
  PURGE_ROOM: 'Purge de la Baie',
  BOX_RETRIEVAL: 'Boîte Noire',
  KILL_COUNT: 'Abattages',
  SURVIVE_TURNS: 'Survie',
  REACH_EXIT: 'Sortie',
};

/** Débit indicatif du mode rapide (parties / s) pour estimer la durée. */
const EST_GAMES_PER_SECOND = 20;

/** Escouade de base sans entrées vides (sérialisable, comparée entre lancements). */
function baseSquad(v: SimVariant): BaseSquad {
  const clean = (o?: Record<string, unknown>) =>
    o && Object.keys(o).length ? (o as Record<string, never>) : undefined;
  return { squad: clean(v.squad), squadArmors: clean(v.squadArmors) };
}

let nextRowId = 1;

function makeRow(target: FactorTarget, levels = suggestedLevels(target)): FactorRow {
  return {
    id: nextRowId++,
    target,
    text: isCategorical(target) ? '' : levels.join(', '),
    picks: isCategorical(target) ? levels.map(String) : [],
  };
}

function parseLevels(text: string): number[] {
  const seen = new Set<number>();
  for (const part of text.split(/[,;\s]+/)) {
    if (!part) continue;
    const n = Number(part.replace(',', '.'));
    if (Number.isFinite(n)) seen.add(Math.round(n));
  }
  return [...seen];
}

function rowToFactor(row: FactorRow): FactorDef {
  return {
    target: row.target,
    levels: isCategorical(row.target) ? [...row.picks] : parseLevels(row.text),
  };
}

const PRESETS: readonly {
  id: string;
  label: string;
  name: string;
  maps: Partial<MapForm>;
  factors: [FactorTarget, (number | string)[]][];
}[] = [
  {
    id: 'purge',
    label: 'Hypothèse Purge',
    name: 'Rendre la Purge plus accessible',
    maps: { campaignOn: false, segmentsOn: true, segWinType: 'PURGE_ROOM', segFrom: 1, segTo: 8 },
    factors: [
      [{ kind: 'turns' }, [0, 4, 8]],
      [{ kind: 'balance', key: 'reinforcePerTurn' }, [0, 1, 2]],
      [{ kind: 'weapon', id: 'TORCH_PURGER', key: 'range' }, [8, 12, 16]],
      [{ kind: 'generation', key: 'minSpawnDistance' }, [8, 11, 14]],
    ],
  },
  {
    id: 'box',
    label: 'Hypothèse Boîte Noire',
    name: 'Rendre la Boîte Noire plus accessible',
    maps: {
      campaignOn: false,
      segmentsOn: true,
      segWinType: 'BOX_RETRIEVAL',
      segFrom: 1,
      segTo: 8,
    },
    factors: [
      [{ kind: 'turns' }, [0, 4, 8]],
      [{ kind: 'balance', key: 'reinforcePerTurn' }, [0, 1, 2]],
      [{ kind: 'balance', key: 'cpBonus' }, [0, 1, 2]],
      [{ kind: 'generation', key: 'minSpawnDistance' }, [8, 11, 14]],
    ],
  },
];

/** Qui porte le châssis visé par un facteur d'armure, selon l'escouade de base. */
function ArmorCoverage({ armor, base }: { armor: ArmorId; base: BaseSquad }) {
  const { wearing, unknown } = slotsWearingArmor(armor, base);
  if (wearing.length === 0 && unknown.length === 0) {
    return (
      <div className="text-[11px] text-[var(--rust-400)]">
        ⚠ Aucun Ferrailleur de l’escouade de base ne porte ce châssis : ce facteur sera sans effet.
        Équipez-en au moins un dans « Escouade ».
      </div>
    );
  }
  return (
    <div className="text-[11px] text-[var(--lidar-300)]">
      {wearing.length > 0
        ? `Porté par : ${wearing.join(', ')}`
        : 'Porté par aucun emplacement fixé'}
      {unknown.length > 0 && ` · ${unknown.join(', ')} : selon le contrat`}
    </div>
  );
}

function FactorEditor({
  rows,
  onChange,
  base,
}: {
  rows: FactorRow[];
  onChange: (rows: FactorRow[]) => void;
  base: BaseSquad;
}) {
  const catalog = useMemo(() => factorCatalog(), []);
  const groups = useMemo(() => [...new Set(catalog.map((o) => o.group))], [catalog]);
  const used = new Set(rows.map((r) => factorKey(r.target)));
  const [pick, setPick] = useState('');
  const update = (id: number, patch: Partial<FactorRow>) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <div className="space-y-3">
      {rows.length === 0 && (
        <p className="text-sm text-[var(--text-muted)]">
          Aucun facteur. Ajoutez les paramètres à moduler, ou partez d’une hypothèse prête.
        </p>
      )}
      {rows.map((row) => {
        const factor = rowToFactor(row);
        const categorical = isCategorical(row.target);
        return (
          <div
            key={row.id}
            className="grid gap-2 rounded-xl border border-[var(--border-subtle)] bg-slate-950/40 p-3 md:grid-cols-[minmax(0,16rem)_1fr_auto] md:items-start"
          >
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                {factorLabel(row.target)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Valeur du jeu : {baseValue(row.target)}
              </div>
              {row.target.kind === 'armor' && <ArmorCoverage armor={row.target.id} base={base} />}
              {row.target.kind === 'generation' && (
                <div className="text-[11px] text-[var(--lidar-300)]">
                  {GENERATION_KEEPS_LAYOUT[row.target.key]
                    ? 'Régénère la carte : même disposition sur les tronçons, seuls les Échos bougent.'
                    : 'Régénère la carte : la disposition change.'}
                </div>
              )}
            </div>
            <div className="min-w-0 space-y-1">
              {categorical ? (
                <div className="flex flex-wrap gap-1">
                  {categoricalOptions(row.target).map((opt) => {
                    const on = row.picks.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          update(row.id, {
                            picks: on ? row.picks.filter((p) => p !== opt) : [...row.picks, opt],
                          })
                        }
                        className={`min-h-[28px] rounded-md border px-2 text-[11px] ${
                          on
                            ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/15 text-[var(--text-primary)]'
                            : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {levelLabel(row.target, opt)}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <input
                  className={`${adminInputClass} w-full`}
                  value={row.text}
                  onChange={(e) => update(row.id, { text: e.target.value })}
                  placeholder="ex. 0, 2, 4"
                  aria-label={`Niveaux de ${factorLabel(row.target)}`}
                />
              )}
              <div className="text-[11px] text-[var(--text-secondary)] sh-tabular">
                {factor.levels.length} niveau(x) :{' '}
                {factor.levels.map((l) => levelLabel(row.target, l)).join(' · ') || '—'}
              </div>
            </div>
            <ActionButton
              variant="defense"
              size="sm"
              onClick={() => onChange(rows.filter((r) => r.id !== row.id))}
            >
              Retirer
            </ActionButton>
          </div>
        );
      })}
      <div className="flex flex-wrap items-end gap-2">
        <AdminField label="Ajouter un facteur">
          <select
            className={`${adminInputClass} min-w-[18rem]`}
            value={pick}
            onChange={(e) => setPick(e.target.value)}
          >
            <option value="">— choisir un paramètre —</option>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {catalog
                  .filter((o) => o.group === g)
                  .map((o) => {
                    const key = factorKey(o.target);
                    return (
                      <option key={key} value={key} disabled={used.has(key)}>
                        {o.label}
                      </option>
                    );
                  })}
              </optgroup>
            ))}
          </select>
        </AdminField>
        <ActionButton
          variant="neutre"
          size="sm"
          disabled={!pick || used.has(pick)}
          onClick={() => {
            const opt = catalog.find((o) => factorKey(o.target) === pick);
            if (opt) onChange([...rows, makeRow(opt.target)]);
            setPick('');
          }}
        >
          + Ajouter
        </ActionButton>
      </div>
    </div>
  );
}

interface PreviewRow {
  map: string;
  setting: string;
  similarity: number;
  fallback: boolean;
  blips: number;
  minBlip: number | null;
  breaches: number;
  minBreach: number | null;
}

/** Nombre maximal de cartes régénérées dans l'aperçu (coût de génération). */
const PREVIEW_MAX_MAPS = 8;

/**
 * Aperçu des facteurs de génération : régénère chaque carte pour chaque combinaison de
 * réglages et la compare à la carte d'origine (disposition, Échos, distances réelles).
 */
function GenerationPreview({
  factors,
  maps,
  customSegments,
}: {
  factors: FactorDef[];
  maps: MapSource[];
  customSegments: readonly SegmentDef[];
}) {
  const [rows, setRows] = useState<PreviewRow[] | null>(null);
  const gen = factors.filter((f) => f.target.kind === 'generation');
  const signature = JSON.stringify([gen, maps.length]);
  const [computedFor, setComputedFor] = useState('');
  const generated = maps.filter(isGeneratedSource);

  const compute = () => {
    const combos = experimentVariants(gen);
    const out: PreviewRow[] = [];
    for (const source of generated.slice(0, PREVIEW_MAX_MAPS)) {
      const base = resolveMapDetailed(source, customSegments).mission;
      for (const v of combos) {
        const r = resolveMapDetailed(source, customSegments, v.generation);
        const m = spawnMetrics(r.mission);
        out.push({
          map: describeMapSource(source),
          setting: v.label,
          similarity: mapSimilarity(base, r.mission),
          fallback: r.fallback,
          blips: m.blips,
          minBlip: m.minBlipDistance,
          breaches: m.breaches,
          minBreach: m.minBreachDistance,
        });
      }
    }
    setRows(out);
    setComputedFor(signature);
  };

  const identical = rows?.filter((r) => r.similarity === 1).length ?? 0;
  const fallbacks = rows?.filter((r) => r.fallback).length ?? 0;
  const stale = rows && computedFor !== signature;

  return (
    <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-slate-950/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-[var(--text-primary)]">
          Effet sur les cartes
          <span className="ml-2 font-normal text-[var(--text-muted)]">
            {generated.length === 0
              ? 'aucune carte générée : les facteurs de génération seront sans effet'
              : `régénération de ${Math.min(generated.length, PREVIEW_MAX_MAPS)} carte(s) sur ${generated.length}`}
          </span>
        </div>
        <ActionButton
          variant="neutre"
          size="sm"
          disabled={generated.length === 0}
          onClick={compute}
        >
          {rows ? 'Revérifier' : 'Vérifier les cartes'}
        </ActionButton>
      </div>
      {rows && (
        <>
          <p
            className={`text-[11px] ${stale ? 'text-[var(--amber-300)]' : 'text-[var(--text-secondary)]'}`}
          >
            {stale && 'Réglages modifiés depuis la vérification. '}
            {identical}/{rows.length} carte(s) à disposition identique
            {fallbacks > 0 && ` · ${fallbacks} contrat(s) de secours (aucune carte valide)`} ·
            distance réelle = plus courte distance (en cases) entre le déploiement et un Écho ou une
            brèche.
          </p>
          <TableToggle>
            <DataTable
              rows={rows}
              columns={[
                { key: 'map', label: 'Carte', render: (r) => r.map },
                { key: 'set', label: 'Réglages', render: (r) => r.setting },
                {
                  key: 'same',
                  label: 'Disposition',
                  render: (r) =>
                    r.fallback ? (
                      <span className="text-[var(--rust-400)]">secours</span>
                    ) : r.similarity === 1 ? (
                      'identique'
                    ) : (
                      <span className="text-[var(--amber-300)]">
                        {r.similarity ? `${pct(r.similarity)} des cases` : 'autre taille'}
                      </span>
                    ),
                },
                { key: 'blips', label: 'Échos', align: 'right', render: (r) => r.blips },
                {
                  key: 'dblip',
                  label: 'Dist. min. Échos',
                  align: 'right',
                  render: (r) => r.minBlip ?? '—',
                },
                { key: 'br', label: 'Brèches', align: 'right', render: (r) => r.breaches },
                {
                  key: 'dbr',
                  label: 'Dist. min. brèches',
                  align: 'right',
                  render: (r) => r.minBreach ?? '—',
                },
              ]}
            />
          </TableToggle>
        </>
      )}
    </div>
  );
}

function ExperimentResults({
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

export function ExperimentPage() {
  const [name, setName] = useState('');
  const [mapForm, setMapForm] = useState<MapForm>({
    ...DEFAULT_MAP_FORM,
    campaignOn: false,
    segWinType: 'PURGE_ROOM',
  });
  const [rows, setRows] = useState<FactorRow[]>([]);
  const [base, setBase] = useState<SimVariant>({ label: BASE_LABEL });
  const [gamesPerMap, setGamesPerMap] = useState(3);
  const [baseSeed, setBaseSeed] = useState(4100);
  const [policies, setPolicies] = useState<SalvagerAiProfileId[]>(['prudent']);
  const [reactions, setReactions] = useState(true);
  const [turnLimit, setTurnLimit] = useState(60);
  const [editorMaps, setEditorMaps] = useState<DevRecord<MissionDef>[]>([]);
  const [segments, setSegments] = useState<DevRecord<SegmentDef>[]>([]);
  const [reports, setReports] = useState<DevRecord<SavedExperiment>[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [ran, setRan] = useState<ExperimentRun | null>(null);
  const [loaded, setLoaded] = useState<(ExperimentRun & { samples: ExperimentSample[] }) | null>(
    null,
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const { run, start, cancel } = useSimulationRunner();

  const refreshReports = async () => {
    const all = await listDevRecords<Partial<SavedExperiment>>('dev_sim_reports', 50);
    setReports(all.filter((r): r is DevRecord<SavedExperiment> => !!r.data?.experiment));
  };

  useEffect(() => {
    let alive = true;
    Promise.all([
      listDevRecords<MissionDef>('dev_maps'),
      listDevRecords<SegmentDef>('dev_segments'),
      listDevRecords<Partial<SavedExperiment>>('dev_sim_reports', 50),
    ])
      .then(([m, s, r]) => {
        if (!alive) return;
        setEditorMaps(m);
        setSegments(s);
        setReports(r.filter((x): x is DevRecord<SavedExperiment> => !!x.data?.experiment));
      })
      .catch((err) => alive && setMessage(describeDevError(err)));
    return () => {
      alive = false;
    };
  }, []);

  const factors = useMemo(() => rows.map(rowToFactor), [rows]);
  const issues = useMemo(() => validateFactors(factors), [factors]);
  const maps = useMemo(() => buildMaps(mapForm, editorMaps), [mapForm, editorMaps]);
  const cells = countCells(factors);
  const taskCount = cells * maps.length * policies.length * Math.max(1, gamesPerMap);
  const tooMany = taskCount > MAX_EXPERIMENT_TASKS;
  const running = run.status === 'running';
  const elapsed = run.startedAt ? ((run.finishedAt ?? Date.now()) - run.startedAt) / 1000 : 0;

  const job: SimJob = useMemo(
    () => ({
      maps,
      gamesPerMap,
      baseSeed,
      policies,
      reactions,
      turnLimit,
      maxTasks: MAX_EXPERIMENT_TASKS,
      variants: issues.length ? [] : experimentVariants(factors, baseSquad(base)),
      customSegments: mapForm.useCustomSegments
        ? segments.map((s) => ({ ...s.data, id: s.id }))
        : [],
    }),
    [
      maps,
      gamesPerMap,
      baseSeed,
      policies,
      reactions,
      turnLimit,
      issues,
      factors,
      base,
      mapForm,
      segments,
    ],
  );

  const liveSamples = useMemo(() => toSamples(run.results), [run.results]);
  const current = loaded ?? (ran && liveSamples.length ? { ...ran, samples: liveSamples } : null);

  const applyPreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    setName(p.name);
    setMapForm((f) => ({ ...f, ...p.maps }));
    setRows(p.factors.map(([t, levels]) => makeRow(t, levels)));
  };

  const launch = () => {
    setLoaded(null);
    setRan({ name: name.trim() || 'Hypothèse sans titre', factors, base: baseSquad(base) });
    start(job);
  };

  const exportData = (): SavedExperiment | null =>
    current
      ? {
          experiment: { name: current.name, factors: current.factors, base: current.base },
          samples: packSamples(current.samples),
        }
      : null;

  const save = async () => {
    const data = exportData();
    if (!data || !current) return;
    try {
      const analysis = analyzeExperiment(current.factors, current.samples);
      const top = [...analysis.factors].sort((a, b) => b.eta2 - a.eta2)[0];
      await saveDevRecord('dev_sim_reports', {
        name: current.name,
        description: `Plan d’expérience · ${current.factors.length} facteur(s) · ${current.samples.length} parties · ${pct(analysis.overall.mean, 1)} de victoires${top ? ` · facteur clé : ${top.label}` : ''}`,
        data,
        config: {
          ...job,
          variants: undefined,
          customSegments: job.customSegments?.map((s) => s.id),
        },
      });
      setMessage(`Plan « ${current.name} » enregistré sur le serveur.`);
      await refreshReports();
    } catch (err) {
      setMessage(describeDevError(err));
    }
  };

  const openSaved = (data: SavedExperiment) => {
    const { experiment, samples } = data;
    setLoaded({ ...experiment, samples: unpackSamples(samples) });
    setName(experiment.name);
    setRows(experiment.factors.map((f) => makeRow(f.target, f.levels)));
    setBase({ label: BASE_LABEL, ...experiment.base });
  };

  const importFile = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as SavedExperiment;
      if (!data?.experiment?.factors || !data.samples?.rows) throw new Error('format');
      openSaved(data);
      setMessage(`Plan « ${data.experiment.name} » importé (${data.samples.rows.length} parties).`);
    } catch {
      setMessage('Fichier non reconnu : exportez un plan depuis cette page.');
    }
  };

  return (
    <div className="space-y-3">
      {message && (
        <p
          role="status"
          className="rounded-lg border border-[var(--border-default)] bg-slate-900/80 px-3 py-2 text-sm text-[var(--text-secondary)]"
        >
          {message}
        </p>
      )}

      <AdminPanel
        title="Hypothèse"
        actions={PRESETS.map((p) => (
          <ActionButton key={p.id} variant="neutre" size="sm" onClick={() => applyPreset(p.id)}>
            {p.label}
          </ActionButton>
        ))}
      >
        <p className="text-xs text-[var(--text-secondary)]">
          Choisissez les paramètres à moduler et les valeurs à tester. Toutes les combinaisons sont
          jouées sur les mêmes cartes et les mêmes graines, puis l’analyse classe les facteurs selon
          leur influence sur la victoire.
        </p>
        <AdminField label="Nom de l’hypothèse">
          <input
            className={`${adminInputClass} max-w-xl`}
            value={name}
            maxLength={80}
            placeholder="ex. Moins de renforts et plus de tours rendent la Purge jouable"
            onChange={(e) => setName(e.target.value)}
          />
        </AdminField>
      </AdminPanel>

      <AdminPanel
        title="Escouade"
        actions={
          <>
            <select
              className={adminInputClass}
              value=""
              aria-label="Armure pour toute l’escouade"
              onChange={(e) => {
                const armor = e.target.value as ArmorId;
                if (!armor) return;
                setBase((b) => ({
                  ...b,
                  squadArmors: Object.fromEntries(SQUAD_SLOTS.map((sl) => [sl.code, armor])),
                }));
              }}
            >
              <option value="">Armure pour tous…</option>
              {ARMOR_ORDER.map((id) => (
                <option key={id} value={id}>
                  {ARMOR_CATALOG[id].icon} {ARMOR_CATALOG[id].shortName}
                </option>
              ))}
            </select>
            <ActionButton
              variant="neutre"
              size="sm"
              disabled={!baseSquad(base).squad && !baseSquad(base).squadArmors}
              onClick={() => setBase({ label: BASE_LABEL })}
            >
              Selon le contrat
            </ActionButton>
          </>
        }
      >
        <p className="text-xs text-[var(--text-secondary)]">
          Composition appliquée à toutes les combinaisons (vide = celle du contrat). Les facteurs «
          Dotation » / « Armure » d’un emplacement priment sur elle.
        </p>
        <CompositionTable variant={base} onChange={setBase} />
      </AdminPanel>

      <AdminPanel title="Facteurs et niveaux">
        <FactorEditor rows={rows} onChange={setRows} base={baseSquad(base)} />
        <p className="text-[11px] text-[var(--text-muted)]">
          Les réglages « Contrat » ne s’appliquent qu’aux cartes générées (campagne, tronçons) ; les
          tours supplémentaires, qu’aux contrats à limite de tours.
        </p>
      </AdminPanel>

      <AdminPanel title="Cartes">
        <MapPicker
          form={mapForm}
          set={(k, v) => setMapForm((f) => ({ ...f, [k]: v }))}
          editorMaps={editorMaps}
          segments={segments}
        />
        {factors.some((f) => f.target.kind === 'generation') && issues.length === 0 && (
          <GenerationPreview
            factors={factors}
            maps={maps}
            customSegments={job.customSegments ?? []}
          />
        )}
      </AdminPanel>

      <AdminPanel
        title="Lancement"
        actions={
          running ? (
            <ActionButton variant="defense" size="sm" onClick={cancel}>
              Annuler
            </ActionButton>
          ) : (
            <ActionButton
              variant="valider"
              size="sm"
              disabled={issues.length > 0 || tooMany || maps.length === 0 || policies.length === 0}
              onClick={launch}
            >
              ▶ Lancer {taskCount} partie(s)
            </ActionButton>
          )
        }
      >
        <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4 lg:grid-cols-6">
          <AdminField label="Parties par carte" hint="et par combinaison">
            <input
              className={adminInputClass}
              type="number"
              min={1}
              max={200}
              value={gamesPerMap}
              onChange={(e) => setGamesPerMap(parseIntIn(e.target.value, 1, 200, 3))}
            />
          </AdminField>
          <AdminField label="Graine des dés">
            <input
              className={adminInputClass}
              type="number"
              value={baseSeed}
              onChange={(e) => setBaseSeed(parseIntIn(e.target.value, 0, 2 ** 31, 4100))}
            />
          </AdminField>
          <AdminField label="Garde-fou (tours)" hint="au-delà : partie interrompue">
            <input
              className={adminInputClass}
              type="number"
              min={5}
              max={120}
              value={turnLimit}
              onChange={(e) => setTurnLimit(parseIntIn(e.target.value, 5, 120, 60))}
            />
          </AdminField>
          <div className="flex flex-col gap-0.5">
            {(Object.keys(SALVAGER_AI_PROFILES) as SalvagerAiProfileId[]).map((id) => (
              <AdminCheck
                key={id}
                checked={policies.includes(id)}
                onChange={(v) =>
                  setPolicies(v ? [...policies, id] : policies.filter((p) => p !== id))
                }
              >
                IA {SALVAGER_AI_PROFILES[id].label}
              </AdminCheck>
            ))}
          </div>
          <AdminCheck checked={reactions} onChange={setReactions}>
            Réactions (PC, Alertes)
          </AdminCheck>
        </div>
        <p className="text-xs text-[var(--text-secondary)] sh-tabular">
          {cells} combinaison(s) × {maps.length} carte(s) × {policies.length} profil(s) ×{' '}
          {gamesPerMap} partie(s) ={' '}
          <strong className="text-[var(--text-primary)]">{taskCount}</strong> parties · ≈{' '}
          {num(taskCount / EST_GAMES_PER_SECOND / 60, 1)} min
          {cells > 0 && ` · ${maps.length * policies.length * gamesPerMap} parties par combinaison`}
        </p>
        {(issues.length > 0 || tooMany) && (
          <ul className="space-y-0.5 text-xs text-[var(--rust-400)]">
            {issues.map((i) => (
              <li key={i}>⚠ {i}</li>
            ))}
            {tooMany && (
              <li>
                ⚠ Trop de parties ({taskCount} &gt; {MAX_EXPERIMENT_TASKS}) : retirez un niveau ou
                réduisez les cartes.
              </li>
            )}
          </ul>
        )}
        {run.status !== 'idle' && (
          <div className="space-y-1">
            <div
              className="h-2 overflow-hidden rounded-full bg-slate-800"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={run.total}
              aria-valuenow={run.completed}
            >
              <div
                className="h-full bg-[var(--amber-400)] transition-all"
                style={{ width: `${run.total ? (run.completed / run.total) * 100 : 0}%` }}
              />
            </div>
            <div className="text-xs text-[var(--text-secondary)] sh-tabular">
              {run.completed}/{run.total} parties · {num(elapsed)} s
              {elapsed > 0 &&
                run.completed > 0 &&
                running &&
                ` · reste ≈ ${num(((run.total - run.completed) * elapsed) / run.completed / 60, 1)} min`}
              {run.status === 'cancelled' && ' · annulé (analyse sur les parties jouées)'}
              {run.errors.length > 0 && ` · ${run.errors.length} erreur(s) : ${run.errors[0]}`}
            </div>
          </div>
        )}
      </AdminPanel>

      {current && (
        <AdminPanel
          title={`Résultats · ${current.name}`}
          actions={
            <>
              <ActionButton
                variant="valider"
                size="sm"
                disabled={running}
                onClick={() => void save()}
              >
                Enregistrer
              </ActionButton>
              <ActionButton
                variant="neutre"
                size="sm"
                onClick={() => {
                  const data = exportData();
                  if (data) downloadText('plan-experience.json', JSON.stringify(data));
                }}
              >
                JSON
              </ActionButton>
            </>
          }
        >
          {running && (
            <p className="text-[11px] text-[var(--amber-300)]">
              Analyse provisoire : elle se met à jour au fil des parties.
            </p>
          )}
          <ExperimentResults factors={current.factors} samples={current.samples} />
        </AdminPanel>
      )}

      <AdminPanel
        title="Plans enregistrés"
        actions={
          <>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFile(f);
                e.target.value = '';
              }}
            />
            <ActionButton variant="neutre" size="sm" onClick={() => fileRef.current?.click()}>
              Importer un JSON
            </ActionButton>
          </>
        }
      >
        <DataTable
          rows={reports}
          empty="Aucun plan enregistré."
          columns={[
            { key: 'name', label: 'Nom', render: (r) => r.name },
            { key: 'desc', label: 'Résumé', render: (r) => r.description },
            {
              key: 'updated',
              label: 'Date',
              render: (r) => new Date(r.updated).toLocaleString('fr-FR'),
            },
            {
              key: 'open',
              label: '',
              align: 'right',
              render: (r) => (
                <button
                  type="button"
                  className="sh-btn sh-btn--neutre sh-btn--sm"
                  onClick={() => openSaved(r.data)}
                >
                  Ouvrir
                </button>
              ),
            },
          ]}
        />
      </AdminPanel>
    </div>
  );
}
