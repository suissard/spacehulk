import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionButton } from '../../components/ActionButton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  applyTool,
  commit,
  createBlankMap,
  createBlankSegment,
  fromMission,
  initHistory,
  paintSegment,
  pickEdge,
  redo,
  resizeMap,
  segmentFromDef,
  segmentToDef,
  toMission,
  undo,
  validateEditorMap,
  validateEditorSegment,
  TILE_LABELS,
  type EditorMap,
  type EditorSegment,
  type EditorTool,
  type EditorWinType,
  type History,
} from '../../editor/mapEditor';
import {
  deriveSockets,
  generateSegmentMap,
  SEGMENT_KIND_LABELS,
  SEGMENT_SIZE,
  type SegmentDef,
  type SegmentKind,
} from '../../game/generator';
import { aggregateResults } from '../../game/sim/aggregate';
import { getProceduralMission } from '../../game/missions';
import type { Direction, MissionDef, Point, TileType } from '../../game/types';
import { useSimulationRunner } from '../../hooks/useSimulationRunner';
import {
  deleteDevRecord,
  describeDevError,
  listDevRecords,
  saveDevRecord,
  type DevRecord,
} from '../../net/devTools';
import { downloadText, num, parseIntIn, pct } from './adminFormat';
import { AdminField, AdminNav, AdminPanel, StatTile, adminInputClass } from './adminUi';
import { drawBlackBox, drawEditorMap, drawTiles } from './editorCanvas';
import { GridCanvas, type GridPointerPhase } from './GridCanvas';
import { MatchViewer } from './MatchViewer';

const TILE_TOOLS: readonly TileType[] = [0, 1, 3, 4, 5];
const DIRS: readonly { dir: Direction; label: string }[] = [
  { dir: 0, label: '▲ Nord' },
  { dir: 1, label: '▶ Est' },
  { dir: 2, label: '▼ Sud' },
  { dir: 3, label: '◀ Ouest' },
];
const WIN_TYPES: readonly { value: EditorWinType; label: string }[] = [
  { value: 'KILL_COUNT', label: 'Abattages' },
  { value: 'PURGE_ROOM', label: 'Purge de la Baie' },
  { value: 'BOX_RETRIEVAL', label: 'Boîte Noire' },
  { value: 'SURVIVE_TURNS', label: 'Survie' },
  { value: 'ASSASSINATION', label: 'Assassinat' },
  { value: 'SECURE', label: 'Sécurisation' },
  { value: 'DEFEND', label: 'Défense de zone' },
];

type ToolId = 'tile' | 'door' | 'wideDoor' | 'spawn' | 'blip' | 'blackBox';

function ToolButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`sh-btn sh-btn--sm ${active ? 'sh-btn--special sh-btn--active' : 'sh-btn--neutre'}`}
    >
      {children}
    </button>
  );
}

function ViolationList({ violations }: { violations: readonly string[] }) {
  if (violations.length === 0) {
    return (
      <p className="text-sm text-lime-300">✔ Carte jouable : tous les invariants sont respectés.</p>
    );
  }
  return (
    <ul className="max-h-40 overflow-y-auto text-xs text-orange-200 list-disc pl-5 space-y-0.5">
      {violations.map((v, i) => (
        <li key={i}>{v}</li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Éditeur de carte
// ---------------------------------------------------------------------------

function MapEditor({
  notify,
  initial,
}: {
  notify: (msg: string) => void;
  initial?: MissionDef | null;
}) {
  const [history, setHistory] = useState<History<EditorMap>>(() =>
    initHistory(initial ? fromMission(initial) : createBlankMap()),
  );
  const [draft, setDraft] = useState<EditorMap | null>(null);
  const [toolId, setToolId] = useState<ToolId>('tile');
  const [tile, setTile] = useState<TileType>(1);
  const [spawnDir, setSpawnDir] = useState<Direction>(1);
  const [hover, setHover] = useState<{
    tile: Point | null;
    edge: [number, number, number, number] | null;
  }>({ tile: null, edge: null });
  const [zoom, setZoom] = useState(22);
  const [size, setSize] = useState(() => ({
    cols: initial?.map[0]?.length ?? 20,
    rows: initial?.map.length ?? 14,
  }));
  const [gen, setGen] = useState({ seed: 1, level: 6, cols: 3, rows: 2 });
  const [saved, setSaved] = useState<DevRecord<MissionDef>[]>([]);
  const [pendingDeleteMap, setPendingDeleteMap] = useState<DevRecord<MissionDef> | null>(null);
  const [current, setCurrent] = useState<{ id: string | null; name: string }>(() => ({
    id: null,
    name: initial?.title ?? '',
  }));
  const [watching, setWatching] = useState<number | null>(null);
  const [simGames, setSimGames] = useState(20);
  const { run, start, cancel } = useSimulationRunner();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const map = draft ?? history.present;
  const cols = map.map[0]?.length ?? 0;
  const rows = map.map.length;
  const tool: EditorTool = useMemo(() => {
    switch (toolId) {
      case 'tile':
        return { kind: 'tile', tile };
      case 'spawn':
        return { kind: 'spawn', dir: spawnDir };
      default:
        return { kind: toolId };
    }
  }, [toolId, tile, spawnDir]);
  const violations = useMemo(() => validateEditorMap(history.present), [history.present]);
  const mission = useMemo(
    () => toMission(history.present, current.id ?? 'brouillon'),
    [history.present, current.id],
  );

  const refresh = useCallback(() => {
    listDevRecords<MissionDef>('dev_maps')
      .then(setSaved)
      .catch((err) => notify(describeDevError(err)));
  }, [notify]);
  useEffect(refresh, [refresh]);

  const replace = (next: EditorMap) => {
    setDraft(null);
    setHistory((h) => commit(h, next));
    setSize({ cols: next.map[0]?.length ?? 0, rows: next.map.length });
  };
  const loadMission = (m: MissionDef, record?: DevRecord<MissionDef>) => {
    setHistory(initHistory(fromMission(m, gen.level)));
    setDraft(null);
    setSize({ cols: m.map[0]?.length ?? 0, rows: m.map.length });
    setCurrent({ id: record?.id ?? null, name: record?.name ?? m.title });
    setWatching(null);
  };

  const onPointer = (fx: number, fy: number, phase: GridPointerPhase) => {
    const isEdgeTool = toolId === 'door' || toolId === 'wideDoor';
    if (phase === 'hover' || phase === 'move') {
      setHover({
        tile: isEdgeTool ? null : { x: Math.floor(fx), y: Math.floor(fy) },
        edge: isEdgeTool ? pickEdge(fx, fy) : null,
      });
    }
    if (phase === 'leave') setHover({ tile: null, edge: null });
    if (phase === 'down') setDraft(applyTool(history.present, tool, fx, fy));
    else if (phase === 'move' && toolId === 'tile')
      setDraft((d) => (d ? applyTool(d, tool, fx, fy) : d));
    else if (phase === 'up' && draft) {
      setHistory((h) => commit(h, draft));
      setDraft(null);
    }
  };

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, t: number) =>
      drawEditorMap(ctx, map, t, { hoverEdge: hover.edge, hoverTile: hover.tile }),
    [map, hover],
  );

  const save = async (asNew: boolean) => {
    const name = current.name.trim() || history.present.title;
    try {
      const id = await saveDevRecord('dev_maps', {
        id: asNew ? undefined : (current.id ?? undefined),
        name,
        description: `${cols}×${rows} · ${history.present.winType} · ${violations.length ? `${violations.length} violation(s)` : 'jouable'}`,
        data: toMission(history.present, current.id ?? 'carte'),
      });
      setCurrent({ id, name });
      notify(`Carte « ${name} » enregistrée sur le serveur.`);
      refresh();
    } catch (err) {
      notify(describeDevError(err));
    }
  };

  const confirmRemoveMap = async () => {
    const rec = pendingDeleteMap;
    if (!rec) return;
    setPendingDeleteMap(null);
    try {
      await deleteDevRecord('dev_maps', rec.id);
      if (current.id === rec.id) setCurrent({ id: null, name: current.name });
      refresh();
    } catch (err) {
      notify(describeDevError(err));
    }
  };

  const importFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as MissionDef;
      if (!Array.isArray(parsed.map) || !Array.isArray(parsed.doors)) throw new Error('format');
      loadMission(parsed);
      notify(`Carte importée depuis ${file.name}.`);
    } catch {
      notify('Fichier invalide : un contrat JSON (map, doors, salvagers…) est attendu.');
    }
  };

  const agg = useMemo(
    () => (run.results.length ? aggregateResults(run.results) : null),
    [run.results],
  );
  const set = <K extends keyof EditorMap>(k: K, v: EditorMap[K]) =>
    replace({ ...history.present, [k]: v });

  return (
    <div className="space-y-3">
      <AdminPanel
        title="Carte"
        actions={
          <>
            <ActionButton
              variant="neutre"
              size="sm"
              onClick={() => setHistory(undo)}
              disabled={!history.past.length}
            >
              ↶ Annuler
            </ActionButton>
            <ActionButton
              variant="neutre"
              size="sm"
              onClick={() => setHistory(redo)}
              disabled={!history.future.length}
            >
              ↷ Rétablir
            </ActionButton>
          </>
        }
      >
        <div
          className="sticky top-[64px] z-20 -mx-1 flex flex-wrap gap-1.5 rounded-lg bg-[var(--surface-panel)]/95 px-1 py-1.5 backdrop-blur"
          role="toolbar"
          aria-label="Outils de l’éditeur"
        >
          {TILE_TOOLS.map((t) => (
            <ToolButton
              key={t}
              active={toolId === 'tile' && tile === t}
              onClick={() => {
                setToolId('tile');
                setTile(t);
              }}
            >
              {TILE_LABELS[t]}
            </ToolButton>
          ))}
          <ToolButton active={toolId === 'door'} onClick={() => setToolId('door')}>
            Sas
          </ToolButton>
          <ToolButton active={toolId === 'wideDoor'} onClick={() => setToolId('wideDoor')}>
            Sas de 2 cases
          </ToolButton>
          <ToolButton active={toolId === 'spawn'} onClick={() => setToolId('spawn')}>
            Ferrailleur ({map.salvagers.length}/5)
          </ToolButton>
          <ToolButton active={toolId === 'blip'} onClick={() => setToolId('blip')}>
            Écho initial
          </ToolButton>
          <ToolButton active={toolId === 'blackBox'} onClick={() => setToolId('blackBox')}>
            Boîte Noire
          </ToolButton>
          {toolId === 'spawn' && (
            <select
              className={adminInputClass}
              value={spawnDir}
              onChange={(e) => setSpawnDir(Number(e.target.value) as Direction)}
              aria-label="Orientation du Ferrailleur"
            >
              {DIRS.map((d) => (
                <option key={d.dir} value={d.dir}>
                  {d.label}
                </option>
              ))}
            </select>
          )}
        </div>
        <p className="text-xs leading-relaxed text-[var(--text-muted)]">
          Toucher-glisser pour peindre. Sur mobile, la carte défile dans son cadre :
          utilisez « Ajuster à l’écran » pour la voir entière, ou zoomez pour peindre
          case par case. Sas : toucher près d’une arête entre deux cases praticables
          (bleu = sas de 2 cases, le second battant est en dessous ou à droite). Ferrailleur : sur
          une case de déploiement ; recliquer change l’orientation ou retire.
        </p>
        <div className="overflow-auto max-h-[70vh] rounded-xl border border-[var(--border-subtle)] bg-black/60 p-1">
          <GridCanvas
            cols={cols}
            rows={rows}
            tile={zoom}
            draw={draw}
            onPointer={onPointer}
            label="Plateau de l’éditeur"
          />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <AdminField label={`Zoom (${zoom} px/case)`}>
            <input
              type="range"
              min={10}
              max={36}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="h-11 w-44 accent-[var(--amber-500)]"
              aria-label="Zoom de la carte, en pixels par case"
            />
          </AdminField>
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={() =>
              setZoom(
                Math.max(10, Math.min(36, Math.floor((window.innerWidth - 72) / cols))),
              )
            }
          >
            Ajuster à l’écran
          </ActionButton>
          <AdminField label="Largeur">
            <input
              className={`${adminInputClass} w-20`}
              type="number"
              value={size.cols}
              onChange={(e) => setSize({ ...size, cols: parseIntIn(e.target.value, 7, 42, 20) })}
            />
          </AdminField>
          <AdminField label="Hauteur">
            <input
              className={`${adminInputClass} w-20`}
              type="number"
              value={size.rows}
              onChange={(e) => setSize({ ...size, rows: parseIntIn(e.target.value, 7, 42, 14) })}
            />
          </AdminField>
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={() => replace(resizeMap(history.present, size.cols, size.rows))}
          >
            Redimensionner
          </ActionButton>
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={() => {
              loadMission(toMission(createBlankMap(size.cols, size.rows)));
              setCurrent({ id: null, name: '' });
            }}
          >
            Nouvelle carte vide
          </ActionButton>
        </div>
      </AdminPanel>

      <div className="grid gap-3 lg:grid-cols-2">
        <AdminPanel title="Contrat">
          <div className="grid grid-cols-2 gap-2">
            <AdminField label="Titre">
              <input
                className={adminInputClass}
                value={history.present.title}
                onChange={(e) => set('title', e.target.value.slice(0, 80))}
              />
            </AdminField>
            <AdminField label="Type de contrat">
              <select
                className={adminInputClass}
                value={history.present.winType}
                onChange={(e) => set('winType', e.target.value as EditorWinType)}
              >
                {WIN_TYPES.map((w) => (
                  <option key={w.value} value={w.value}>
                    {w.label}
                  </option>
                ))}
              </select>
            </AdminField>
            <AdminField label="Objectif chiffré" hint="abattages ou tours à tenir">
              <input
                className={adminInputClass}
                type="number"
                value={history.present.winTarget}
                onChange={(e) => set('winTarget', parseIntIn(e.target.value, 1, 99, 8))}
              />
            </AdminField>
            <AdminField label="Limite de tours" hint="0 = aucune">
              <input
                className={adminInputClass}
                type="number"
                value={history.present.maxTurns ?? 0}
                onChange={(e) => {
                  const v = parseIntIn(e.target.value, 0, 99, 20);
                  set('maxTurns', v === 0 ? null : v);
                }}
              />
            </AdminField>
            <AdminField label="Niveau de difficulté" hint="profil de renforts et de distances">
              <input
                className={adminInputClass}
                type="number"
                value={history.present.level}
                onChange={(e) => set('level', parseIntIn(e.target.value, 1, 200, 6))}
              />
            </AdminField>
          </div>
          <h3 className="text-xs font-semibold text-[var(--text-primary)] pt-1">Validation</h3>
          <ViolationList violations={violations} />
        </AdminPanel>

        <AdminPanel title="Partir d’une base">
          <div className="grid grid-cols-2 gap-2 items-end sm:grid-cols-4">
            <AdminField label="Graine">
              <input
                className={adminInputClass}
                type="number"
                value={gen.seed}
                onChange={(e) =>
                  setGen({ ...gen, seed: parseIntIn(e.target.value, 0, 2 ** 31, 1) })
                }
              />
            </AdminField>
            <AdminField label="Niveau">
              <input
                className={adminInputClass}
                type="number"
                value={gen.level}
                onChange={(e) => setGen({ ...gen, level: parseIntIn(e.target.value, 1, 200, 6) })}
              />
            </AdminField>
            <AdminField label="Tronçons L">
              <input
                className={adminInputClass}
                type="number"
                value={gen.cols}
                onChange={(e) => setGen({ ...gen, cols: parseIntIn(e.target.value, 2, 6, 3) })}
              />
            </AdminField>
            <AdminField label="Tronçons H">
              <input
                className={adminInputClass}
                type="number"
                value={gen.rows}
                onChange={(e) => setGen({ ...gen, rows: parseIntIn(e.target.value, 2, 5, 2) })}
              />
            </AdminField>
          </div>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              variant="special"
              size="sm"
              onClick={() => {
                const res = generateSegmentMap({
                  seed: gen.seed,
                  level: gen.level,
                  cells: { cols: gen.cols, rows: gen.rows },
                });
                loadMission(res.mission);
                notify(
                  `Carte générée (graine ${gen.seed}, ${res.attempts} tentative(s)${res.fallback ? ', contrat de secours' : ''}).`,
                );
              }}
            >
              Générer depuis la graine
            </ActionButton>
            <select
              className={adminInputClass}
              defaultValue=""
              aria-label="Charger un contrat existant"
              onChange={(e) => {
                const v = e.target.value;
                if (v.startsWith('p:')) loadMission(getProceduralMission(Number(v.slice(2))));
                e.target.value = '';
              }}
            >
              <option value="" disabled>
                Charger un contrat…
              </option>
              {[1, 2, 3, 4, 5, 10, 20, 40].map((n) => (
                <option key={n} value={`p:${n}`}>
                  Contrat #{n}
                </option>
              ))}
            </select>
          </div>
          <h3 className="text-xs font-semibold text-[var(--text-primary)] pt-1">Fichier</h3>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              variant="neutre"
              size="sm"
              onClick={() =>
                downloadText(
                  `${(current.name || 'carte').replace(/[^\w-]+/g, '_')}.json`,
                  JSON.stringify(mission, null, 1),
                )
              }
            >
              Exporter JSON
            </ActionButton>
            <ActionButton variant="neutre" size="sm" onClick={() => fileRef.current?.click()}>
              Importer JSON
            </ActionButton>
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
          </div>
        </AdminPanel>
      </div>

      <AdminPanel title="Cartes enregistrées (serveur)">
        <div className="flex flex-wrap items-end gap-2">
          <AdminField label="Nom">
            <input
              className={adminInputClass}
              value={current.name}
              placeholder={history.present.title}
              onChange={(e) => setCurrent({ ...current, name: e.target.value })}
            />
          </AdminField>
          <ActionButton variant="valider" size="sm" onClick={() => void save(false)}>
            {current.id ? 'Mettre à jour' : 'Enregistrer'}
          </ActionButton>
          {current.id && (
            <ActionButton variant="neutre" size="sm" onClick={() => void save(true)}>
              Enregistrer une copie
            </ActionButton>
          )}
        </div>
        {saved.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">Aucune carte enregistrée.</p>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]/50 text-sm">
            {saved.map((rec) => (
              <li key={rec.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span className="min-w-0">
                  <span className="font-semibold text-[var(--text-primary)]">{rec.name}</span>{' '}
                  <span className="text-xs text-[var(--text-muted)]">{rec.description}</span>
                </span>
                <span className="flex gap-1.5">
                  <button
                    type="button"
                    className="sh-btn sh-btn--neutre sh-btn--sm"
                    onClick={() => loadMission(rec.data, rec)}
                  >
                    Ouvrir
                  </button>
                  <button
                    type="button"
                    className="sh-btn sh-btn--defense sh-btn--sm"
                    onClick={() => setPendingDeleteMap(rec)}
                  >
                    Supprimer
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </AdminPanel>

      <AdminPanel title="Tester la carte">
        {violations.length > 0 && (
          <p className="text-xs text-orange-200">
            La carte ne respecte pas tous les invariants : le test reste possible mais peut échouer.
          </p>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <ActionButton
            variant="special"
            size="sm"
            onClick={() => setWatching((w) => (w === null ? 1 : w + 1))}
            disabled={map.salvagers.length === 0}
          >
            👁 Visionner une partie IA contre IA
          </ActionButton>
          <AdminField label="Parties">
            <input
              className={`${adminInputClass} w-20`}
              type="number"
              value={simGames}
              onChange={(e) => setSimGames(parseIntIn(e.target.value, 1, 500, 20))}
            />
          </AdminField>
          {run.status === 'running' ? (
            <ActionButton variant="defense" size="sm" onClick={cancel}>
              Annuler ({run.completed}/{run.total})
            </ActionButton>
          ) : (
            <ActionButton
              variant="valider"
              size="sm"
              disabled={map.salvagers.length === 0}
              onClick={() =>
                start({
                  maps: [{ kind: 'mission', mission }],
                  gamesPerMap: simGames,
                  baseSeed: 2300,
                  policies: ['prudent', 'offensif'],
                })
              }
            >
              Simuler ({simGames * 2} parties, 2 profils)
            </ActionButton>
          )}
        </div>
        {agg && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <StatTile
              label="Victoires"
              value={pct(agg.win.rate, 1)}
              detail={`IC 95 % : ${pct(agg.win.low)}–${pct(agg.win.high)}`}
            />
            <StatTile label="Durée moyenne" value={`${num(agg.avgTurns)} t.`} />
            <StatTile label="Pertes moyennes" value={num(agg.avgLosses)} />
            <StatTile
              label="Parties"
              value={`${agg.games}${run.status === 'running' ? '…' : ''}`}
              detail={agg.aborted ? `${agg.aborted} interrompue(s)` : undefined}
            />
          </div>
        )}
        {watching !== null && (
          <MatchViewer key={watching} config={{ mission, seed: 2300 + watching }} />
        )}
      </AdminPanel>

      <ConfirmDialog
        open={pendingDeleteMap !== null}
        titleId="delete-dev-map-confirm-title"
        title="Supprimer la carte ?"
        message={
          pendingDeleteMap
            ? `Supprimer définitivement la carte « ${pendingDeleteMap.name} » du serveur ?`
            : ''
        }
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        confirmVariant="defense"
        onConfirm={() => void confirmRemoveMap()}
        onCancel={() => setPendingDeleteMap(null)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Éditeur de tronçon
// ---------------------------------------------------------------------------

const SEGMENT_TOOLS: readonly { value: TileType | 'X'; label: string }[] = [
  { value: 0, label: 'Cloison' },
  { value: 1, label: 'Coursive' },
  { value: 3, label: 'Réacteur' },
  { value: 5, label: 'Brèche' },
  { value: 'X', label: 'Boîte Noire' },
];
const SIDE_LABELS = ['Nord', 'Est', 'Sud', 'Ouest'];

function SegmentEditor({
  notify,
  onPreview,
}: {
  notify: (msg: string) => void;
  onPreview: (m: MissionDef) => void;
}) {
  const [history, setHistory] = useState<History<EditorSegment>>(() =>
    initHistory(createBlankSegment()),
  );
  const [draft, setDraft] = useState<EditorSegment | null>(null);
  const [paint, setPaint] = useState<TileType | 'X'>(1);
  const [saved, setSaved] = useState<DevRecord<SegmentDef>[]>([]);
  const [pendingDeleteSegment, setPendingDeleteSegment] = useState<DevRecord<SegmentDef> | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const seg = draft ?? history.present;
  const errors = useMemo(() => validateEditorSegment(history.present), [history.present]);
  const sockets = useMemo(() => deriveSockets(history.present.tiles), [history.present]);
  const tile = 40;

  const refresh = useCallback(() => {
    listDevRecords<SegmentDef>('dev_segments')
      .then(setSaved)
      .catch((err) => notify(describeDevError(err)));
  }, [notify]);
  useEffect(refresh, [refresh]);

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, t: number) => {
      drawTiles(ctx, seg.tiles, t);
      if (seg.blackBox) drawBlackBox(ctx, seg.blackBox, t);
    },
    [seg],
  );

  const onPointer = (fx: number, fy: number, phase: GridPointerPhase) => {
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    if (phase === 'down') setDraft(paintSegment(history.present, x, y, paint));
    else if (phase === 'move' && paint !== 'X')
      setDraft((d) => (d ? paintSegment(d, x, y, paint) : d));
    else if (phase === 'up' && draft) {
      setHistory((h) => commit(h, draft));
      setDraft(null);
    }
  };

  const def = segmentToDef(history.present, currentId ?? 'perso');
  const save = async () => {
    if (errors.length) {
      notify('Tronçon invalide : corrigez les erreurs avant de l’enregistrer.');
      return;
    }
    try {
      const id = await saveDevRecord('dev_segments', {
        id: currentId ?? undefined,
        name: history.present.name,
        description: `${SEGMENT_KIND_LABELS[history.present.kind]}`,
        data: def,
      });
      setCurrentId(id);
      notify(`Tronçon « ${history.present.name} » enregistré sur le serveur.`);
      refresh();
    } catch (err) {
      notify(describeDevError(err));
    }
  };

  const preview = () => {
    for (let seed = 1; seed <= 60; seed++) {
      const res = generateSegmentMap({
        seed,
        customSegments: [def],
        customChance: 1,
        wideChance: 0.35,
      });
      if (res.layout.some((c) => c.sourceId === def.id)) {
        onPreview(res.mission);
        notify(
          `Tronçon placé par le générateur (graine ${seed}) : carte chargée dans l’éditeur de carte.`,
        );
        return;
      }
    }
    notify('Aucune carte générée n’a utilisé ce tronçon (prises trop rares ?).');
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[auto_1fr]">
      <AdminPanel title="Tronçon 7 × 7">
        <div className="flex flex-wrap gap-1.5">
          {SEGMENT_TOOLS.map((t) => (
            <ToolButton
              key={String(t.value)}
              active={paint === t.value}
              onClick={() => setPaint(t.value)}
            >
              {t.label}
            </ToolButton>
          ))}
        </div>
        <div className="inline-block rounded-xl border border-[var(--border-subtle)] bg-black/60 p-1">
          <GridCanvas
            cols={SEGMENT_SIZE}
            rows={SEGMENT_SIZE}
            tile={tile}
            draw={draw}
            onPointer={onPointer}
            label="Grille du tronçon"
          />
        </div>
        <div className="flex gap-2">
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={() => setHistory(undo)}
            disabled={!history.past.length}
          >
            ↶ Annuler
          </ActionButton>
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={() => setHistory(redo)}
            disabled={!history.future.length}
          >
            ↷ Rétablir
          </ActionButton>
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={() => {
              setHistory(initHistory(createBlankSegment()));
              setCurrentId(null);
            }}
          >
            Vider
          </ActionButton>
        </div>
      </AdminPanel>
      <div className="space-y-3">
        <AdminPanel title="Propriétés">
          <div className="grid grid-cols-2 gap-2">
            <AdminField label="Nom">
              <input
                className={adminInputClass}
                value={history.present.name}
                onChange={(e) =>
                  setHistory((h) => commit(h, { ...h.present, name: e.target.value.slice(0, 80) }))
                }
              />
            </AdminField>
            <AdminField label="Famille">
              <select
                className={adminInputClass}
                value={history.present.kind}
                onChange={(e) =>
                  setHistory((h) =>
                    commit(h, { ...h.present, kind: e.target.value as SegmentKind }),
                  )
                }
              >
                {(Object.keys(SEGMENT_KIND_LABELS) as SegmentKind[])
                  .filter((k) => k !== 'deploiement' && k !== 'objectif')
                  .map((k) => (
                    <option key={k} value={k}>
                      {SEGMENT_KIND_LABELS[k]}
                    </option>
                  ))}
              </select>
            </AdminField>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Prises : ouverture centrée sur un bord, 1 case (offset 3) ou 2 cases (offsets 2-3 ou
            3-4). Le générateur essaie les 8 orientations du tronçon.
          </p>
          <p className="text-xs text-[var(--text-primary)] sh-tabular">
            {sockets
              ? SIDE_LABELS.map(
                  (label, s) =>
                    `${label} : ${sockets[s as 0] ? `${sockets[s as 0]!.length} case(s)` : '—'}`,
                ).join(' · ')
              : 'Prises invalides'}
          </p>
          {errors.length ? (
            <ul className="text-xs text-orange-200 list-disc pl-5">
              {errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-lime-300">✔ Tronçon utilisable par le générateur.</p>
          )}
          <pre className="text-[11px] leading-tight font-mono text-[var(--text-secondary)] bg-slate-950/60 rounded-lg p-2 inline-block">
            {def.rows.join('\n')}
          </pre>
          <div className="flex flex-wrap gap-2">
            <ActionButton variant="valider" size="sm" onClick={() => void save()}>
              {currentId ? 'Mettre à jour' : 'Enregistrer'}
            </ActionButton>
            <ActionButton
              variant="special"
              size="sm"
              onClick={preview}
              disabled={errors.length > 0}
            >
              Aperçu dans une carte générée
            </ActionButton>
          </div>
        </AdminPanel>
        <AdminPanel title="Tronçons enregistrés (serveur)">
          {saved.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">Aucun tronçon enregistré.</p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]/50 text-sm">
              {saved.map((rec) => (
                <li
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                >
                  <span>
                    <span className="font-semibold text-[var(--text-primary)]">{rec.name}</span>{' '}
                    <span className="text-xs text-[var(--text-muted)]">{rec.description}</span>
                  </span>
                  <span className="flex gap-1.5">
                    <button
                      type="button"
                      className="sh-btn sh-btn--neutre sh-btn--sm"
                      onClick={() => {
                        setHistory(initHistory(segmentFromDef(rec.data)));
                        setCurrentId(rec.id);
                      }}
                    >
                      Ouvrir
                    </button>
                    <button
                      type="button"
                      className="sh-btn sh-btn--defense sh-btn--sm"
                      onClick={() => setPendingDeleteSegment(rec)}
                    >
                      Supprimer
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </AdminPanel>
      </div>

      <ConfirmDialog
        open={pendingDeleteSegment !== null}
        titleId="delete-dev-segment-confirm-title"
        title="Supprimer le tronçon ?"
        message={
          pendingDeleteSegment
            ? `Supprimer définitivement le tronçon « ${pendingDeleteSegment.name} » du serveur ?`
            : ''
        }
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        confirmVariant="defense"
        onConfirm={() => {
          const rec = pendingDeleteSegment;
          if (!rec) return;
          setPendingDeleteSegment(null);
          deleteDevRecord('dev_segments', rec.id).then(refresh, (err) =>
            notify(describeDevError(err)),
          );
        }}
        onCancel={() => setPendingDeleteSegment(null)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function MapEditorPage() {
  const [mode, setMode] = useState<'map' | 'segment'>('map');
  const [message, setMessage] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [preview, setPreview] = useState<MissionDef | null>(null);
  const notify = useCallback((msg: string) => setMessage(msg), []);

  return (
    <div className="space-y-3">
      <AdminNav />
      <div
        className="flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label="Mode de l’éditeur"
      >
        <ToolButton active={mode === 'map'} onClick={() => setMode('map')}>
          🗺️ Carte
        </ToolButton>
        <ToolButton active={mode === 'segment'} onClick={() => setMode('segment')}>
          🧱 Tronçon
        </ToolButton>
      </div>
      {message && (
        <p
          role="status"
          className="rounded-lg border border-[var(--border-default)] bg-slate-900/80 px-3 py-2 text-sm text-[var(--text-secondary)]"
        >
          {message}
        </p>
      )}
      {mode === 'map' ? (
        <MapEditor key={previewKey} notify={notify} initial={preview} />
      ) : (
        <SegmentEditor
          notify={notify}
          onPreview={(m) => {
            setPreview(m);
            setPreviewKey((k) => k + 1);
            setMode('map');
          }}
        />
      )}
    </div>
  );
}
