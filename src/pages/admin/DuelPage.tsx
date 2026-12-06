import { useMemo, useState } from 'react';
import { ActionButton } from '../../components/ActionButton';
import {
  ARMOR_CATALOG,
  ARMOR_ORDER,
  getArmorIncompatibilityReason,
  resolveDefaultArmorForLoadout,
} from '../../game/armors';
import { getUnitPreset } from '../../game/catalog/units';
import { DEFAULT_SQUAD_LOADOUT } from '../../game/missions';
import {
  DUEL_MAX_DISTANCE,
  DUEL_MIN_DISTANCE,
  DUEL_MONSTROSITY_IDS,
  type DuelMonstrosityId,
} from '../../game/sim/duel';
import {
  DEFAULT_DUEL_DISTANCES,
  buildDuelMatrix,
  duelCellKey,
  type DuelMatrix,
  type DuelMatrixCell,
  type DuelUnitDef,
} from '../../game/sim/duelMatrix';
import { LOADOUT_CATALOG, LOADOUT_ORDER } from '../../game/squad';
import type { ArmorId, LoadoutId } from '../../game/types';
import { useDuelRunner } from '../../hooks/useDuelRunner';
import { num, parseIntIn, pct } from './adminFormat';
import { AdminField, AdminPanel, StatTile, adminInputClass } from './adminUi';

const MAX_DUEL_ITERATIONS = 200;
const ALL_DISTANCES = Array.from(
  { length: DUEL_MAX_DISTANCE - DUEL_MIN_DISTANCE + 1 },
  (_, i) => DUEL_MIN_DISTANCE + i,
);

const DISTANCE_PRESETS: ReadonlyArray<{ label: string; distances: readonly number[] }> = [
  { label: 'Défaut (2, 4, 6, 8)', distances: DEFAULT_DUEL_DISTANCES },
  { label: 'Échelle large (1, 2, 3, 4, 6, 8, 10, 12)', distances: [1, 2, 3, 4, 6, 8, 10, 12] },
  { label: 'Contact & Tir (1, 2, 6, 10)', distances: [1, 2, 6, 10] },
];

const MONSTROSITY_ICONS: Readonly<Record<DuelMonstrosityId, string>> = {
  spored: '🦠',
  spored_grappler: '🕸️',
  spored_creeper: '🕷️',
  spored_creeper_veiled: '🌫️',
  spored_brute: '🪵',
  mycelium_mother: '👑',
};

function monstrosityLabel(id: DuelMonstrosityId): string {
  return getUnitPreset(id)?.name ?? id;
}

function createUnit(index: number, base?: DuelUnitDef): DuelUnitDef {
  const id = `unit_${Date.now().toString(36)}_${index}_${Math.random().toString(36).slice(2, 6)}`;
  if (base) {
    return {
      id,
      label: `${base.label} (copie)`,
      loadout: base.loadout,
      armor: base.armor,
    };
  }
  return {
    id,
    label: index === 1 ? 'Ferrailleur standard' : `Ferrailleur ${index}`,
  };
}

function resolveUnitProfile(unit: DuelUnitDef) {
  const effLoadout = (unit.loadout ?? DEFAULT_SQUAD_LOADOUT.L) as LoadoutId;
  const effArmor = (unit.armor ?? resolveDefaultArmorForLoadout(effLoadout)) as ArmorId;
  return {
    loadout: LOADOUT_CATALOG[effLoadout],
    armor: ARMOR_CATALOG[effArmor],
    warning: unit.armor ? getArmorIncompatibilityReason(effLoadout, unit.armor) : null,
  };
}

function cellToneClass(cell: DuelMatrixCell): string {
  if (cell.games === 0) {
    return 'border-[var(--border-subtle)] bg-slate-950/40 text-[var(--text-muted)]';
  }
  if (cell.win.rate < 0.4) {
    return 'border-red-500/50 bg-red-950/35 text-red-100 hover:border-red-400';
  }
  if (cell.win.rate <= 0.6) {
    return 'border-amber-500/50 bg-amber-950/35 text-amber-100 hover:border-amber-400';
  }
  return 'border-emerald-500/50 bg-emerald-950/35 text-emerald-100 hover:border-emerald-400';
}

function DuelCellButton({
  cell,
  isSelected,
  onSelect,
}: {
  cell: DuelMatrixCell;
  isSelected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${cellToneClass(cell)} ${
        isSelected ? 'ring-2 ring-[var(--amber-400)]' : ''
      }`}
    >
      {cell.games === 0 ? (
        <div className="text-center text-[11px] opacity-75">En attente…</div>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-orbitron text-base font-bold sh-tabular">
              {pct(cell.win.rate)}
            </span>
            <span className="text-[11px] opacity-80 sh-tabular">n={cell.games}</span>
          </div>
          <div className="text-[11px] opacity-90 sh-tabular">
            IC 95 % : {pct(cell.win.low)}–{pct(cell.win.high)}
          </div>
          <div className="mt-1 text-[11px] opacity-80 sh-tabular">
            {num(cell.avgTurns)} t. · {num(cell.avgShots)} tir · {num(cell.avgMeleeFights)} CàC
          </div>
        </>
      )}
    </button>
  );
}

export function DuelCrossTable({
  matrix,
  selectedKey,
  onSelectCell,
}: {
  matrix: DuelMatrix;
  selectedKey: string | null;
  onSelectCell: (key: string) => void;
}) {
  const profile = resolveUnitProfile(matrix.unit);
  const allCells = [...matrix.rows.flat(), ...matrix.summaryByMonstrosity];
  const selectedCell = selectedKey
    ? matrix.byCellKey[selectedKey] ??
      allCells.find(
        (c) => duelCellKey(c.unitId, c.distance, c.monstrosity) === selectedKey,
      ) ??
      null
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-slate-950/50 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-orbitron font-bold text-[var(--amber-300)]">
            {matrix.unit.label}
          </span>
          <span className="text-[var(--text-secondary)]">
            {profile.loadout.icon} {profile.loadout.weaponLabel} · {profile.armor.icon}{' '}
            {profile.armor.shortName} ({profile.armor.ap} PA)
          </span>
        </div>
        <span className="text-[var(--text-muted)]">
          Duel 1 vs 1 · Ligne de vue dégagée · Probabilité de victoire du Ferrailleur
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1.5 text-xs">
          <thead>
            <tr>
              <th className="px-2 py-1.5 text-left font-semibold text-[var(--text-muted)]">
                Distance \ Monstruosité
              </th>
              {matrix.monstrosities.map((mId) => (
                <th
                  key={mId}
                  className="min-w-[138px] px-2 py-1.5 text-center font-semibold text-[var(--text-primary)]"
                >
                  <span className="inline-flex items-center justify-center gap-1.5">
                    <span aria-hidden="true">{MONSTROSITY_ICONS[mId]}</span>
                    <span>{monstrosityLabel(mId)}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row, rIdx) => {
              const dist = matrix.distances[rIdx];
              return (
                <tr key={dist}>
                  <th className="px-2 py-2 text-left font-semibold text-[var(--text-primary)] whitespace-nowrap align-middle">
                    <span>
                      {dist} case{dist > 1 ? 's' : ''}
                    </span>
                    <div className="text-[10px] font-normal text-[var(--text-muted)]">
                      {dist <= 2 ? 'Contact / CàC' : 'Tir / Alerte'}
                    </div>
                  </th>
                  {row.map((cell) => {
                    const key = duelCellKey(cell.unitId, cell.distance, cell.monstrosity);
                    return (
                      <td key={cell.monstrosity} className="align-top">
                        <DuelCellButton
                          cell={cell}
                          isSelected={key === selectedKey}
                          onSelect={() => onSelectCell(key)}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th className="px-2 py-2 text-left font-semibold text-[var(--amber-300)] whitespace-nowrap align-middle border-t border-[var(--border-subtle)]">
                Synthèse
                <div className="text-[10px] font-normal text-[var(--text-muted)]">
                  Moy. sur {matrix.distances.length} distance{matrix.distances.length > 1 ? 's' : ''}
                </div>
              </th>
              {matrix.summaryByMonstrosity.map((cell) => {
                const key = duelCellKey(cell.unitId, cell.distance, cell.monstrosity);
                return (
                  <td
                    key={cell.monstrosity}
                    className="align-top border-t border-[var(--border-subtle)] pt-1.5"
                  >
                    <DuelCellButton
                      cell={cell}
                      isSelected={key === selectedKey}
                      onSelect={() => onSelectCell(key)}
                    />
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>

      {selectedCell && (
        <div
          className="rounded-xl border border-[var(--amber-500)]/40 bg-slate-950/60 p-3 space-y-3"
          aria-label="Détail de la cellule"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-orbitron text-sm font-bold text-[var(--amber-300)]">
              {matrix.unit.label} (
              {selectedCell.distance === 0
                ? 'Synthèse toutes distances'
                : `${selectedCell.distance} case${selectedCell.distance > 1 ? 's' : ''}`}
              ) vs {MONSTROSITY_ICONS[selectedCell.monstrosity]}{' '}
              {monstrosityLabel(selectedCell.monstrosity)}
            </div>
            <div className="text-xs text-[var(--text-muted)] sh-tabular">
              {selectedCell.wins} V · {selectedCell.losses} D · {selectedCell.aborted} int. /{' '}
              {selectedCell.games} duels
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <StatTile
              label="Taux de victoire"
              value={pct(selectedCell.win.rate)}
              detail={`IC 95 % : ${pct(selectedCell.win.low)}–${pct(selectedCell.win.high)}`}
            />
            <StatTile
              label="Tours moyens"
              value={num(selectedCell.avgTurns)}
              detail="sur duels terminés"
            />
            <StatTile
              label="Morts Ferrailleur"
              value={pct(selectedCell.avgSalvagersLost)}
              detail="taux de perte unité"
            />
            <StatTile
              label="Morts Monstruosité"
              value={pct(selectedCell.avgMonstrosityLost)}
              detail="taux d'élimination"
            />
            <StatTile
              label="Tirs moyens"
              value={num(selectedCell.avgShots)}
              detail={`dont ${num(selectedCell.avgOverwatchShots)} en Alerte`}
            />
            <StatTile
              label="Mises en Alerte"
              value={num(selectedCell.avgOverwatchEntered)}
              detail="moy. par duel"
            />
            <StatTile
              label="Mêlées moyennes"
              value={num(selectedCell.avgMeleeFights)}
              detail="assauts CàC"
            />
            <StatTile
              label="Interruptions"
              value={selectedCell.aborted}
              detail="garde-fou atteint"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function SingleUnitEditor({
  unit,
  canRemove,
  onChange,
  onDuplicate,
  onRemove,
}: {
  unit: DuelUnitDef;
  canRemove: boolean;
  onChange: (patch: Partial<DuelUnitDef>) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const profile = resolveUnitProfile(unit);
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/40 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          type="text"
          className={`${adminInputClass} flex-1 min-w-[200px] font-semibold`}
          value={unit.label}
          onChange={(e) => onChange({ label: e.target.value })}
          aria-label={`Nom de l'unité ${unit.label}`}
        />
        <div className="flex items-center gap-2">
          <ActionButton variant="neutre" size="sm" onClick={onDuplicate}>
            Dupliquer
          </ActionButton>
          {canRemove && (
            <ActionButton variant="combat" size="sm" onClick={onRemove}>
              Supprimer
            </ActionButton>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <AdminField label="Dotation (arme)">
          <select
            className={`${adminInputClass} w-full text-xs`}
            value={unit.loadout ?? ''}
            onChange={(e) =>
              onChange({ loadout: (e.target.value || undefined) as LoadoutId | undefined })
            }
            aria-label={`Dotation ${unit.label}`}
          >
            <option value="">— par défaut ({LOADOUT_CATALOG[DEFAULT_SQUAD_LOADOUT.L].shortLabel}) —</option>
            {LOADOUT_ORDER.map((id) => (
              <option key={id} value={id}>
                {LOADOUT_CATALOG[id].icon} {LOADOUT_CATALOG[id].roleLabel} ·{' '}
                {LOADOUT_CATALOG[id].weaponLabel}
              </option>
            ))}
          </select>
        </AdminField>

        <AdminField label="Armure">
          <select
            className={`${adminInputClass} w-full text-xs`}
            value={unit.armor ?? ''}
            onChange={(e) =>
              onChange({ armor: (e.target.value || undefined) as ArmorId | undefined })
            }
            aria-label={`Armure ${unit.label}`}
          >
            <option value="">— automatique —</option>
            {ARMOR_ORDER.map((id) => (
              <option key={id} value={id}>
                {ARMOR_CATALOG[id].icon} {ARMOR_CATALOG[id].shortName}
              </option>
            ))}
          </select>
        </AdminField>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
        <span>
          Profil effectif : {profile.loadout.icon} {profile.loadout.weaponLabel} ·{' '}
          {profile.armor.icon} {profile.armor.ap} PA
          {profile.armor.meleeBonus ? ` · CàC +${profile.armor.meleeBonus}` : ''}
          {profile.armor.defenseDiceMod ? ` · déf. ${profile.armor.defenseDiceMod}` : ''}
        </span>
        {profile.warning && (
          <span className="text-[var(--rust-400)]" title={profile.warning}>
            ⚠ hors règlement (simulé quand même)
          </span>
        )}
      </div>
    </div>
  );
}

export function DuelPage() {
  const [units, setUnits] = useState<DuelUnitDef[]>(() => [createUnit(1)]);
  const [activeUnitId, setActiveUnitId] = useState<string | null>(null);
  const [targetMonstrosity, setTargetMonstrosity] = useState<'ALL' | DuelMonstrosityId>('ALL');
  const [distances, setDistances] = useState<number[]>(() => [...DEFAULT_DUEL_DISTANCES]);
  const [iterations, setIterations] = useState<number>(40);
  const [selectedCellKey, setSelectedCellKey] = useState<string | null>(null);
  const { run, start, cancel } = useDuelRunner();

  const monstrosities = useMemo<readonly DuelMonstrosityId[]>(
    () => (targetMonstrosity === 'ALL' ? DUEL_MONSTROSITY_IDS : [targetMonstrosity]),
    [targetMonstrosity],
  );

  const sortedDistances = useMemo(
    () => Array.from(new Set(distances)).sort((a, b) => a - b),
    [distances],
  );

  const displayedUnit = useMemo(
    () => units.find((u) => u.id === activeUnitId) ?? units[0] ?? null,
    [units, activeUnitId],
  );

  const validationError = useMemo(() => {
    if (units.length === 0) {
      return 'Aucune unité configurée. Ajoutez un Ferrailleur pour lancer le duel.';
    }
    if (sortedDistances.length === 0) {
      return 'Sélectionnez au moins une distance (1 à 12 cases).';
    }
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_DUEL_ITERATIONS) {
      return `Nombre d’itérations invalide (${iterations}) : attendu entre 1 et ${MAX_DUEL_ITERATIONS}.`;
    }
    return null;
  }, [units.length, sortedDistances.length, iterations]);

  const matrix = useMemo(() => {
    if (run.entries.length === 0 || !displayedUnit || sortedDistances.length === 0) return null;
    return buildDuelMatrix(displayedUnit, sortedDistances, monstrosities, run.entries);
  }, [displayedUnit, sortedDistances, monstrosities, run.entries]);

  const toggleDistance = (d: number) => {
    setDistances((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b),
    );
  };

  const addUnit = () => {
    const next = createUnit(units.length + 1);
    setUnits((prev) => [...prev, next]);
    setActiveUnitId(next.id);
  };

  const duplicateUnit = (unit: DuelUnitDef) => {
    const next = createUnit(units.length + 1, unit);
    setUnits((prev) => [...prev, next]);
    setActiveUnitId(next.id);
  };

  const removeUnit = (id: string) => {
    setUnits((prev) => prev.filter((u) => u.id !== id));
    if (activeUnitId === id) setActiveUnitId(null);
  };

  const updateUnit = (id: string, patch: Partial<DuelUnitDef>) => {
    setUnits((prev) => prev.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  };

  const launch = () => {
    if (validationError) return;
    setSelectedCellKey(null);
    start({
      units,
      monstrosities,
      distances: sortedDistances,
      iterations,
    });
  };

  const running = run.status === 'running';
  const progressPct = run.total > 0 ? Math.round((run.completed / run.total) * 100) : 0;
  const totalDuels = units.length * sortedDistances.length * monstrosities.length * iterations;

  return (
    <div className="space-y-4">
      <AdminPanel
        title="Comparateur de puissance des monstruosités (1v1)"
        actions={
          running ? (
            <ActionButton variant="combat" size="sm" onClick={cancel}>
              Annuler ({run.completed}/{run.total})
            </ActionButton>
          ) : (
            <ActionButton
              variant="valider"
              size="sm"
              disabled={Boolean(validationError)}
              onClick={launch}
            >
              Lancer ({totalDuels} duels)
            </ActionButton>
          )
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <AdminField label="Monstruosité">
            <select
              className={adminInputClass}
              value={targetMonstrosity}
              onChange={(e) => setTargetMonstrosity(e.target.value as 'ALL' | DuelMonstrosityId)}
              aria-label="Monstruosité"
            >
              <option value="ALL">Les 6 monstruosités</option>
              {DUEL_MONSTROSITY_IDS.map((id) => (
                <option key={id} value={id}>
                  {MONSTROSITY_ICONS[id]} {monstrosityLabel(id)}
                </option>
              ))}
            </select>
          </AdminField>

          <AdminField
            label="Itérations par cellule"
            hint={`Graines 1..N (défaut 40, max ${MAX_DUEL_ITERATIONS})`}
          >
            <input
              type="number"
              min={1}
              max={MAX_DUEL_ITERATIONS}
              value={iterations}
              onChange={(e) =>
                setIterations(parseIntIn(e.target.value, 1, MAX_DUEL_ITERATIONS, 40))
              }
              aria-label="Itérations"
              className={`${adminInputClass} w-full text-right sh-tabular`}
            />
          </AdminField>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Distances testées ({sortedDistances.length} sélectionnée
              {sortedDistances.length > 1 ? 's' : ''})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {DISTANCE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setDistances([...preset.distances])}
                  className="rounded-lg border border-[var(--border-subtle)] bg-slate-950/60 px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:border-[var(--amber-500)]/60 hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Distances de duel">
            {ALL_DISTANCES.map((d) => {
              const checked = sortedDistances.includes(d);
              return (
                <label
                  key={d}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs cursor-pointer transition sh-tabular ${
                    checked
                      ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/15 text-[var(--amber-200)] font-semibold'
                      : 'border-[var(--border-subtle)] bg-slate-950/40 text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleDistance(d)}
                    className="accent-[var(--amber-500)]"
                    aria-label={`Distance ${d}`}
                  />
                  <span>{d}</span>
                </label>
              );
            })}
          </div>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Duel individuel (1 Ferrailleur vs 1 monstruosité) en couloir droit dégagé, sans couvert
          ni renfort. À 1–2 cases : corps à corps / tir immédiat ; au-delà de 2 cases : mise en
          Alerte systématique.
        </p>

        {validationError && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/50 bg-red-950/40 px-3 py-2 text-xs text-red-200"
          >
            {validationError}
          </div>
        )}

        {run.errors.length > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/50 bg-red-950/40 px-3 py-2 text-xs text-red-200 space-y-1"
          >
            <div className="font-semibold">Erreurs pendant la simulation :</div>
            {run.errors.slice(0, 5).map((err, i) => (
              <div key={i}>{err}</div>
            ))}
          </div>
        )}

        {(running || run.completed > 0) && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] sh-tabular">
              <span>
                {running
                  ? `Calcul en cours (${run.workers > 0 ? `${run.workers} workers` : 'lots async'})…`
                  : run.status === 'cancelled'
                    ? 'Simulation interrompue'
                    : 'Simulation terminée'}
              </span>
              <span>
                {run.completed} / {run.total} ({progressPct} %)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900">
              <div
                className="h-full bg-[var(--amber-500)] transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}
      </AdminPanel>

      <AdminPanel
        title={`Ferrailleur testé (${units.length} configuration${units.length > 1 ? 's' : ''})`}
        actions={
          <ActionButton variant="defense" size="sm" onClick={addUnit}>
            + Ajouter une configuration
          </ActionButton>
        }
      >
        <div className="space-y-3">
          {units.map((unit) => (
            <SingleUnitEditor
              key={unit.id}
              unit={unit}
              canRemove={units.length > 1}
              onChange={(patch) => updateUnit(unit.id, patch)}
              onDuplicate={() => duplicateUnit(unit)}
              onRemove={() => removeUnit(unit.id)}
            />
          ))}
        </div>
      </AdminPanel>

      <AdminPanel
        title="Tableau croisé (Distances × Monstruosités)"
        actions={
          units.length > 1 && displayedUnit ? (
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Unité affichée">
              {units.map((u) => {
                const active = u.id === displayedUnit.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setActiveUnitId(u.id);
                      setSelectedCellKey(null);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs cursor-pointer transition ${
                      active
                        ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/20 text-[var(--amber-200)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-slate-950/50 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {u.label}
                  </button>
                );
              })}
            </div>
          ) : undefined
        }
      >
        {!matrix ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
            Configurez votre Ferrailleur, sélectionnez vos distances et cliquez sur « Lancer » pour
            comparer la puissance des monstruosités.
          </div>
        ) : (
          <DuelCrossTable
            matrix={matrix}
            selectedKey={selectedCellKey}
            onSelectCell={(key) => setSelectedCellKey((prev) => (prev === key ? null : key))}
          />
        )}
      </AdminPanel>
    </div>
  );
}
