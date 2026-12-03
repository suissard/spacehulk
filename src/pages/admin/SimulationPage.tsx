import { useEffect, useMemo, useState } from 'react';
import { ActionButton } from '../../components/ActionButton';
import {
  aggregateResults,
  resultsToCsv,
  type GroupStats,
  type SimAggregate,
} from '../../game/sim/aggregate';
import {
  describeMapSource,
  MAX_TASKS_PER_JOB,
  resolveMap,
  type MapSource,
  type SimJob,
} from '../../game/sim/jobs';
import type { MatchResult } from '../../game/sim/runMatch';
import { SALVAGER_AI_PROFILES, type SalvagerAiProfileId } from '../../game/salvagerAi';
import type { SegmentDef } from '../../game/generator';
import { CLASSIC_MISSIONS } from '../../game/missions';
import type { MissionDef, WinType } from '../../game/types';
import { useSimulationRunner } from '../../hooks/useSimulationRunner';
import {
  describeDevError,
  listDevRecords,
  saveDevRecord,
  type DevRecord,
} from '../../net/devTools';
import {
  AdminCheck,
  AdminField,
  AdminPanel,
  BarChart,
  DataTable,
  StatTile,
  adminInputClass,
  type Column,
} from './adminUi';
import { downloadText, num, parseIntIn, pct } from './adminFormat';
import { MatchViewer } from './MatchViewer';

type SegWinType = Exclude<WinType, 'REACH_EXIT'> | 'ANY';

interface SimForm {
  classic: number[];
  campaignOn: boolean;
  campaignFrom: number;
  campaignTo: number;
  segmentsOn: boolean;
  segFrom: number;
  segTo: number;
  segLevel: number;
  segCellsAuto: boolean;
  segCols: number;
  segRows: number;
  segWinType: SegWinType;
  segWide: number;
  useCustomSegments: boolean;
  editorMaps: string[];
  gamesPerMap: number;
  policies: SalvagerAiProfileId[];
  reactions: boolean;
  baseSeed: number;
  turnLimit: number;
}

const DEFAULT_FORM: SimForm = {
  classic: [],
  campaignOn: true,
  campaignFrom: 1,
  campaignTo: 6,
  segmentsOn: true,
  segFrom: 1,
  segTo: 6,
  segLevel: 6,
  segCellsAuto: true,
  segCols: 3,
  segRows: 2,
  segWinType: 'ANY',
  segWide: 35,
  useCustomSegments: true,
  editorMaps: [],
  gamesPerMap: 4,
  policies: ['prudent'],
  reactions: true,
  baseSeed: 2300,
  turnLimit: 40,
};

const WIN_TYPE_OPTIONS: readonly { value: SegWinType; label: string }[] = [
  { value: 'ANY', label: 'Tiré par la graine' },
  { value: 'PURGE_ROOM', label: 'Purge de la Baie' },
  { value: 'BOX_RETRIEVAL', label: 'Boîte Noire' },
  { value: 'KILL_COUNT', label: 'Abattages' },
  { value: 'SURVIVE_TURNS', label: 'Survie' },
];

function buildMaps(form: SimForm, editorMaps: DevRecord<MissionDef>[]): MapSource[] {
  const maps: MapSource[] = form.classic.map((index) => ({ kind: 'classic', index }));
  if (form.campaignOn) {
    for (let n = form.campaignFrom; n <= form.campaignTo; n++)
      maps.push({ kind: 'campaign', number: n });
  }
  if (form.segmentsOn) {
    for (let seed = form.segFrom; seed <= form.segTo; seed++) {
      maps.push({
        kind: 'segments',
        seed,
        level: form.segLevel,
        ...(form.segCellsAuto ? {} : { cells: { cols: form.segCols, rows: form.segRows } }),
        ...(form.segWinType === 'ANY' ? {} : { winType: form.segWinType }),
        wideChance: form.segWide / 100,
      });
    }
  }
  for (const rec of editorMaps) {
    if (form.editorMaps.includes(rec.id))
      maps.push({ kind: 'mission', mission: { ...rec.data, generator: 'editor' } });
  }
  return maps;
}

const groupColumns: Column<GroupStats>[] = [
  { key: 'label', label: 'Groupe', render: (r) => r.label },
  { key: 'games', label: 'Parties', align: 'right', render: (r) => r.games },
  {
    key: 'win',
    label: 'Victoires (IC 95 %)',
    align: 'right',
    render: (r) => `${pct(r.win.rate)} (${pct(r.win.low)}–${pct(r.win.high)})`,
  },
  { key: 'turns', label: 'Tours moy.', align: 'right', render: (r) => num(r.avgTurns) },
  { key: 'losses', label: 'Pertes moy.', align: 'right', render: (r) => num(r.avgLosses) },
  { key: 'kills', label: 'Abattages moy.', align: 'right', render: (r) => num(r.avgKills) },
  { key: 'aborted', label: 'Interrompues', align: 'right', render: (r) => r.aborted },
];

function Results({ agg }: { agg: SimAggregate }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <StatTile
          label="Parties"
          value={agg.games}
          detail={agg.aborted ? `${agg.aborted} interrompue(s)` : 'toutes terminées'}
        />
        <StatTile
          label="Victoires"
          value={pct(agg.win.rate, 1)}
          detail={`IC 95 % : ${pct(agg.win.low)}–${pct(agg.win.high)}`}
        />
        <StatTile
          label="Durée moyenne"
          value={`${num(agg.avgTurns)} t.`}
          detail={`V ${num(agg.avgTurnsVictory)} · D ${num(agg.avgTurnsDefeat)}`}
        />
        <StatTile
          label="Pertes moyennes"
          value={num(agg.avgLosses)}
          detail="Ferrailleurs / partie"
        />
        <StatTile label="Abattages moyens" value={num(agg.avgKills)} detail="Sporulés / partie" />
        <StatTile label="Refus du moteur" value={agg.refusals} detail="doit rester à 0" />
      </div>
      {agg.turnsHistogram.length > 1 && (
        <BarChart
          values={agg.turnsHistogram}
          labelOf={(i) => `${i} t.`}
          title="Durée des parties (tours)"
        />
      )}
      <AdminPanel title="Par origine de carte">
        <DataTable rows={agg.byOrigin} columns={groupColumns} />
      </AdminPanel>
      <AdminPanel title="Par type de contrat">
        <DataTable rows={agg.byWinType} columns={groupColumns} />
      </AdminPanel>
      <AdminPanel title="Par carte">
        <DataTable rows={agg.byMap} columns={groupColumns} />
      </AdminPanel>
      <AdminPanel title="Efficacité des armes de tir">
        <DataTable
          rows={agg.weapons}
          columns={[
            { key: 'label', label: 'Arme', render: (w) => w.label },
            { key: 'carriers', label: 'Porteurs', align: 'right', render: (w) => w.carriers },
            { key: 'shots', label: 'Tirs', align: 'right', render: (w) => w.shots },
            { key: 'kills', label: 'Abattages', align: 'right', render: (w) => w.kills },
            {
              key: 'kps',
              label: 'Abattages / tir',
              align: 'right',
              render: (w) => pct(w.killsPerShot),
            },
            {
              key: 'kpc',
              label: 'Abattages / porteur',
              align: 'right',
              render: (w) => num(w.killsPerCarrier, 2),
            },
            {
              key: 'ow',
              label: 'Alerte (tirs → abattages)',
              align: 'right',
              render: (w) => `${w.overwatchShots} → ${w.overwatchKills}`,
            },
            {
              key: 'jam',
              label: 'Enrayements',
              align: 'right',
              render: (w) => `${w.jams} (${pct(w.jamRate)})`,
            },
            {
              key: 'ff',
              label: 'Tirs fratricides',
              align: 'right',
              render: (w) => w.friendlyKills,
            },
          ]}
        />
      </AdminPanel>
      <div className="grid gap-3 lg:grid-cols-2">
        <AdminPanel title="Corps-à-corps">
          <DataTable
            rows={agg.melee}
            columns={[
              { key: 'label', label: 'Outil', render: (m) => m.label },
              { key: 'fights', label: 'Duels', align: 'right', render: (m) => m.fights },
              { key: 'wins', label: 'Gagnés', align: 'right', render: (m) => m.wins },
              { key: 'losses', label: 'Perdus', align: 'right', render: (m) => m.losses },
              { key: 'rate', label: 'Taux', align: 'right', render: (m) => pct(m.winRate) },
            ]}
          />
        </AdminPanel>
        <AdminPanel title="Survie par dotation">
          <DataTable
            rows={agg.loadouts}
            columns={[
              { key: 'label', label: 'Dotation', render: (l) => l.label },
              { key: 'carriers', label: 'Engagés', align: 'right', render: (l) => l.carriers },
              { key: 'surv', label: 'Survie', align: 'right', render: (l) => pct(l.survival.rate) },
              {
                key: 'kills',
                label: 'Abattages moy.',
                align: 'right',
                render: (l) => num(l.avgKills, 2),
              },
            ]}
          />
        </AdminPanel>
      </div>
      <AdminPanel title="Par type d’ennemi">
        <DataTable
          rows={agg.enemies ?? []}
          empty="Aucune donnée (rapport antérieur aux compositions ennemies)."
          columns={[
            { key: 'label', label: 'Ennemi', render: (e) => e.label },
            { key: 'spawned', label: 'Apparus', align: 'right', render: (e) => e.spawned },
            { key: 'perGame', label: 'Par partie', align: 'right', render: (e) => num(e.perGame, 2) },
            { key: 'killed', label: 'Abattus', align: 'right', render: (e) => e.killed },
            {
              key: 'killRate',
              label: 'Abattus / apparus',
              align: 'right',
              render: (e) => pct(e.spawned ? e.killed / e.spawned : 0),
            },
            { key: 'melee', label: 'Duels', align: 'right', render: (e) => e.meleeFights },
            {
              key: 'victims',
              label: 'Ferrailleurs tués',
              align: 'right',
              render: (e) => e.salvagersKilled,
            },
            {
              key: 'lethality',
              label: 'Duels gagnés',
              align: 'right',
              render: (e) => pct(e.meleeLethality),
            },
          ]}
        />
      </AdminPanel>
      <AdminPanel title="Causes de perte des Ferrailleurs">
        <DataTable
          rows={agg.lossCauses}
          columns={[
            { key: 'cause', label: 'Cause', render: (c) => c.cause },
            { key: 'count', label: 'Pertes', align: 'right', render: (c) => c.count },
          ]}
        />
      </AdminPanel>
    </div>
  );
}

export function SimulationPage() {
  const [form, setForm] = useState<SimForm>(DEFAULT_FORM);
  const [editorMaps, setEditorMaps] = useState<DevRecord<MissionDef>[]>([]);
  const [segments, setSegments] = useState<DevRecord<SegmentDef>[]>([]);
  const [reports, setReports] = useState<DevRecord<{ results: MatchResult[] }>[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [reportName, setReportName] = useState('');
  const [watch, setWatch] = useState<{ mapIndex: number; seed: number } | null>(null);
  const { run, start, cancel, load } = useSimulationRunner();
  const set = <K extends keyof SimForm>(k: K, v: SimForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    let alive = true;
    Promise.all([
      listDevRecords<MissionDef>('dev_maps'),
      listDevRecords<SegmentDef>('dev_segments'),
      listDevRecords<{ results: MatchResult[] }>('dev_sim_reports', 30),
    ])
      .then(([m, s, r]) => {
        if (!alive) return;
        setEditorMaps(m);
        setSegments(s);
        setReports(r);
      })
      .catch((err) => alive && setMessage(describeDevError(err)));
    return () => {
      alive = false;
    };
  }, []);

  const maps = useMemo(() => buildMaps(form, editorMaps), [form, editorMaps]);
  const job: SimJob = useMemo(
    () => ({
      maps,
      gamesPerMap: form.gamesPerMap,
      baseSeed: form.baseSeed,
      policies: form.policies,
      reactions: form.reactions,
      turnLimit: form.turnLimit,
      customSegments: form.useCustomSegments ? segments.map((s) => ({ ...s.data, id: s.id })) : [],
    }),
    [maps, form, segments],
  );
  const taskCount = maps.length * form.policies.length * Math.max(1, form.gamesPerMap);
  const agg = useMemo(
    () => (run.results.length ? aggregateResults(run.results) : null),
    [run.results],
  );
  const elapsed = run.startedAt ? ((run.finishedAt ?? Date.now()) - run.startedAt) / 1000 : 0;
  const running = run.status === 'running';

  const watchConfig = useMemo(() => {
    if (!watch || !maps[watch.mapIndex]) return null;
    return {
      mission: resolveMap(maps[watch.mapIndex], job.customSegments),
      seed: watch.seed,
      policy: SALVAGER_AI_PROFILES[form.policies[0] ?? 'prudent'],
      reactions: form.reactions,
      turnLimit: form.turnLimit,
    };
  }, [watch, maps, job.customSegments, form.policies, form.reactions, form.turnLimit]);

  const saveReport = async () => {
    if (!agg) return;
    try {
      const name = reportName.trim() || `Lot du ${new Date().toLocaleString('fr-FR')}`;
      await saveDevRecord('dev_sim_reports', {
        name,
        description: `${agg.games} parties · ${pct(agg.win.rate, 1)} de victoires`,
        data: { results: run.results },
        config: { ...job, customSegments: job.customSegments?.map((s) => s.id) },
      });
      setMessage(`Rapport « ${name} » enregistré sur le serveur.`);
      setReports(await listDevRecords('dev_sim_reports', 30));
    } catch (err) {
      setMessage(describeDevError(err));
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

      <AdminPanel title="Cartes à simuler">
        <div className="grid gap-4 lg:grid-cols-2">
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-[var(--text-primary)]">
              Contrats classiques
            </legend>
            <div className="flex flex-wrap gap-x-4">
              {CLASSIC_MISSIONS.map((m, i) => (
                <AdminCheck
                  key={m.id}
                  checked={form.classic.includes(i)}
                  onChange={(v) =>
                    set('classic', v ? [...form.classic, i] : form.classic.filter((x) => x !== i))
                  }
                >
                  {m.code}
                </AdminCheck>
              ))}
            </div>
            <AdminCheck checked={form.campaignOn} onChange={(v) => set('campaignOn', v)}>
              Campagne procédurale
            </AdminCheck>
            {form.campaignOn && (
              <div className="grid grid-cols-2 gap-2">
                <AdminField label="Du contrat n°">
                  <input
                    className={adminInputClass}
                    type="number"
                    min={1}
                    max={500}
                    value={form.campaignFrom}
                    onChange={(e) => set('campaignFrom', parseIntIn(e.target.value, 1, 500, 1))}
                  />
                </AdminField>
                <AdminField label="Au contrat n°">
                  <input
                    className={adminInputClass}
                    type="number"
                    min={1}
                    max={500}
                    value={form.campaignTo}
                    onChange={(e) =>
                      set(
                        'campaignTo',
                        parseIntIn(e.target.value, form.campaignFrom, 500, form.campaignFrom),
                      )
                    }
                  />
                </AdminField>
              </div>
            )}
            {editorMaps.length > 0 && (
              <>
                <div className="text-xs font-semibold text-[var(--text-primary)] pt-1">
                  Cartes de l’éditeur
                </div>
                <div className="flex flex-wrap gap-x-4">
                  {editorMaps.map((m) => (
                    <AdminCheck
                      key={m.id}
                      checked={form.editorMaps.includes(m.id)}
                      onChange={(v) =>
                        set(
                          'editorMaps',
                          v
                            ? [...form.editorMaps, m.id]
                            : form.editorMaps.filter((x) => x !== m.id),
                        )
                      }
                    >
                      {m.name}
                    </AdminCheck>
                  ))}
                </div>
              </>
            )}
          </fieldset>
          <fieldset className="space-y-2">
            <AdminCheck checked={form.segmentsOn} onChange={(v) => set('segmentsOn', v)}>
              Générateur à tronçons
            </AdminCheck>
            {form.segmentsOn && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <AdminField label="Graine de">
                  <input
                    className={adminInputClass}
                    type="number"
                    value={form.segFrom}
                    onChange={(e) => set('segFrom', parseIntIn(e.target.value, 0, 2 ** 31, 1))}
                  />
                </AdminField>
                <AdminField label="à">
                  <input
                    className={adminInputClass}
                    type="number"
                    value={form.segTo}
                    onChange={(e) =>
                      set(
                        'segTo',
                        parseIntIn(e.target.value, form.segFrom, form.segFrom + 999, form.segFrom),
                      )
                    }
                  />
                </AdminField>
                <AdminField label="Niveau" hint="équivalent n° de contrat">
                  <input
                    className={adminInputClass}
                    type="number"
                    min={1}
                    max={200}
                    value={form.segLevel}
                    onChange={(e) => set('segLevel', parseIntIn(e.target.value, 1, 200, 6))}
                  />
                </AdminField>
                <AdminField label="Type de contrat">
                  <select
                    className={adminInputClass}
                    value={form.segWinType}
                    onChange={(e) => set('segWinType', e.target.value as SegWinType)}
                  >
                    {WIN_TYPE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </AdminField>
                <AdminField label="Raccords larges (%)">
                  <input
                    className={adminInputClass}
                    type="number"
                    min={0}
                    max={100}
                    value={form.segWide}
                    onChange={(e) => set('segWide', parseIntIn(e.target.value, 0, 100, 35))}
                  />
                </AdminField>
                <div className="flex flex-col justify-end gap-1">
                  <AdminCheck checked={form.segCellsAuto} onChange={(v) => set('segCellsAuto', v)}>
                    Taille auto
                  </AdminCheck>
                  <AdminCheck
                    checked={form.useCustomSegments}
                    onChange={(v) => set('useCustomSegments', v)}
                  >
                    Tronçons de l’éditeur ({segments.length})
                  </AdminCheck>
                </div>
                {!form.segCellsAuto && (
                  <>
                    <AdminField label="Tronçons en largeur">
                      <input
                        className={adminInputClass}
                        type="number"
                        min={2}
                        max={6}
                        value={form.segCols}
                        onChange={(e) => set('segCols', parseIntIn(e.target.value, 2, 6, 3))}
                      />
                    </AdminField>
                    <AdminField label="Tronçons en hauteur">
                      <input
                        className={adminInputClass}
                        type="number"
                        min={2}
                        max={5}
                        value={form.segRows}
                        onChange={(e) => set('segRows', parseIntIn(e.target.value, 2, 5, 2))}
                      />
                    </AdminField>
                  </>
                )}
              </div>
            )}
          </fieldset>
        </div>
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
              disabled={taskCount === 0 || form.policies.length === 0}
              onClick={() => {
                setWatch(null);
                start(job);
              }}
            >
              ▶ Lancer {Math.min(taskCount, MAX_TASKS_PER_JOB)} partie(s)
            </ActionButton>
          )
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 items-end">
          <AdminField label="Parties par carte">
            <input
              className={adminInputClass}
              type="number"
              min={1}
              max={500}
              value={form.gamesPerMap}
              onChange={(e) => set('gamesPerMap', parseIntIn(e.target.value, 1, 500, 4))}
            />
          </AdminField>
          <AdminField label="Graine des dés">
            <input
              className={adminInputClass}
              type="number"
              value={form.baseSeed}
              onChange={(e) => set('baseSeed', parseIntIn(e.target.value, 0, 2 ** 31, 2300))}
            />
          </AdminField>
          <AdminField label="Limite de tours">
            <input
              className={adminInputClass}
              type="number"
              min={5}
              max={100}
              value={form.turnLimit}
              onChange={(e) => set('turnLimit', parseIntIn(e.target.value, 5, 100, 40))}
            />
          </AdminField>
          <div className="flex flex-col gap-0.5">
            {(Object.keys(SALVAGER_AI_PROFILES) as SalvagerAiProfileId[]).map((id) => (
              <AdminCheck
                key={id}
                checked={form.policies.includes(id)}
                onChange={(v) =>
                  set(
                    'policies',
                    v ? [...form.policies, id] : form.policies.filter((p) => p !== id),
                  )
                }
              >
                IA {SALVAGER_AI_PROFILES[id].label}
              </AdminCheck>
            ))}
          </div>
          <AdminCheck checked={form.reactions} onChange={(v) => set('reactions', v)}>
            Réactions (PC, Alertes)
          </AdminCheck>
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          {maps.length} carte(s) · {form.policies.length} profil(s) · {taskCount} partie(s) — mode
          rapide : sans animation, réparti sur plusieurs cœurs.
        </p>
        {run.status !== 'idle' && (
          <div className="space-y-1">
            <div
              className="h-2 rounded-full bg-slate-800 overflow-hidden"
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
              {elapsed > 0 && ` · ${num(run.completed / elapsed)} parties/s`} · {run.workers}{' '}
              worker(s)
              {run.status === 'cancelled' && ' · annulé'}
              {run.errors.length > 0 && ` · ${run.errors.length} erreur(s) : ${run.errors[0]}`}
            </div>
          </div>
        )}
      </AdminPanel>

      <AdminPanel title="Visionner une partie">
        <div className="flex flex-wrap items-end gap-2">
          <AdminField label="Carte">
            <select
              className={adminInputClass}
              value={watch?.mapIndex ?? 0}
              onChange={(e) =>
                setWatch({ mapIndex: Number(e.target.value), seed: watch?.seed ?? form.baseSeed })
              }
            >
              {maps.map((m, i) => (
                <option key={i} value={i}>
                  {describeMapSource(m)}
                </option>
              ))}
            </select>
          </AdminField>
          <AdminField label="Graine des dés">
            <input
              className={adminInputClass}
              type="number"
              value={watch?.seed ?? form.baseSeed}
              onChange={(e) =>
                setWatch({
                  mapIndex: watch?.mapIndex ?? 0,
                  seed: parseIntIn(e.target.value, 0, 2 ** 31, 1),
                })
              }
            />
          </AdminField>
          <ActionButton
            variant="special"
            size="sm"
            disabled={maps.length === 0}
            onClick={() =>
              setWatch({ mapIndex: watch?.mapIndex ?? 0, seed: watch?.seed ?? form.baseSeed })
            }
          >
            👁 Visionner
          </ActionButton>
        </div>
        {watchConfig && <MatchViewer config={watchConfig} />}
      </AdminPanel>

      {agg && (
        <AdminPanel
          title="Résultats"
          actions={
            <>
              <input
                className={adminInputClass}
                placeholder="Nom du rapport"
                value={reportName}
                onChange={(e) => setReportName(e.target.value)}
                aria-label="Nom du rapport"
              />
              <ActionButton
                variant="valider"
                size="sm"
                onClick={() => void saveReport()}
                disabled={running}
              >
                Enregistrer
              </ActionButton>
              <ActionButton
                variant="neutre"
                size="sm"
                onClick={() =>
                  downloadText(
                    'simulation.json',
                    JSON.stringify({ job, results: run.results }, null, 1),
                  )
                }
              >
                JSON
              </ActionButton>
              <ActionButton
                variant="neutre"
                size="sm"
                onClick={() =>
                  downloadText('simulation.csv', resultsToCsv(run.results), 'text/csv')
                }
              >
                CSV
              </ActionButton>
            </>
          }
        >
          <Results agg={agg} />
        </AdminPanel>
      )}

      {reports.length > 0 && (
        <AdminPanel title="Rapports enregistrés">
          <DataTable
            rows={reports}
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
                    onClick={() => load(r.data.results ?? [])}
                  >
                    Ouvrir
                  </button>
                ),
              },
            ]}
          />
        </AdminPanel>
      )}
    </div>
  );
}
