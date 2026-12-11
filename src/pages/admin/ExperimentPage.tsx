import { useEffect, useMemo, useRef, useState } from 'react';
import { ActionButton } from '../../components/ActionButton';
import { ARMOR_CATALOG, ARMOR_ORDER } from '../../game/armors';
import type { SegmentDef } from '../../game/generator';
import { SQUAD_SLOTS } from '../../game/missions';
import { SALVAGER_AI_PROFILES, type SalvagerAiProfileId } from '../../game/salvagerAi';
import {
  MAX_EXPERIMENT_TASKS,
  analyzeExperiment,
  countCells,
  experimentVariants,
  packSamples,
  toSamples,
  unpackSamples,
  validateFactors,
  type ExperimentSample,
} from '../../game/sim/experiment';
import type { SimJob } from '../../game/sim/jobs';
import type { SimVariant } from '../../game/sim/variants';
import type { ArmorId, MissionDef } from '../../game/types';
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
  AdminNav,
  AdminPanel,
  DataTable,
  adminInputClass,
} from './adminUi';
import { ExperimentFactorEditor } from './ExperimentFactorEditor';
import { ExperimentGenerationPreview } from './ExperimentGenerationPreview';
import { ExperimentResultsPanel } from './ExperimentResultsPanel';
import {
  BASE_LABEL,
  EST_GAMES_PER_SECOND,
  EXPERIMENT_PRESETS,
  baseSquad,
  makeFactorRow,
  rowToFactor,
  type ExperimentRun,
  type FactorRow,
  type SavedExperiment,
} from './experimentPresets';
import { MapPicker } from './SimMapPicker';
import { CompositionTable } from './SimVariantsEditor';
import { DEFAULT_MAP_FORM, buildMaps, type MapForm } from './simMapForm';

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
    const p = EXPERIMENT_PRESETS.find((x) => x.id === id);
    if (!p) return;
    setName(p.name);
    setMapForm((f) => ({ ...f, ...p.maps }));
    setRows(p.factors.map(([t, levels]) => makeFactorRow(t, levels)));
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
    setRows(experiment.factors.map((f) => makeFactorRow(f.target, f.levels)));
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
      <AdminNav />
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
        actions={EXPERIMENT_PRESETS.map((p) => (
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
        <ExperimentFactorEditor rows={rows} onChange={setRows} base={baseSquad(base)} />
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
          <ExperimentGenerationPreview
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
          <ExperimentResultsPanel factors={current.factors} samples={current.samples} />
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
