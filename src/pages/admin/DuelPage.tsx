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
  DUEL_MAX_MONSTERS,
  DUEL_MIN_DISTANCE,
  DUEL_MIN_MONSTERS,
  DUEL_MONSTROSITY_IDS,
  type DuelMonstrosityId,
} from '../../game/sim/duel';
import {
  DEFAULT_DUEL_DISTANCES,
  DEFAULT_DUEL_MONSTER_COUNTS,
  buildDuelSliceMatrix,
  duelCellKey,
  type DuelMatrix,
  type DuelMatrixCell,
  type DuelMatrixViewMode,
  type DuelSliceMatrix,
  type DuelUnitDef,
} from '../../game/sim/duelMatrix';
import type { DuelUnitModifier } from '../../game/sim/duelModifiers';
import {
  resolveSalvagerEffectivePreview,
  resolveSporedEffectivePreview,
} from '../../game/sim/duelModifierPreview';
import { LOADOUT_CATALOG, LOADOUT_ORDER } from '../../game/squad';
import type { ArmorId, LoadoutId } from '../../game/types';
import { useDuelRunner } from '../../hooks/useDuelRunner';
import { DuelHistogram } from './DuelHistogram';
import { DuelModifierPanel } from './DuelModifierPanel';
import { num, parseIntIn, pct } from './adminFormat';
import {
  AdminField,
  AdminNav,
  AdminPanel,
  AdminTableScroll,
  StatTile,
  adminInputClass,
} from './adminUi';

const MAX_DUEL_ITERATIONS = 200;
const ALL_DISTANCES = Array.from(
  { length: DUEL_MAX_DISTANCE - DUEL_MIN_DISTANCE + 1 },
  (_, i) => DUEL_MIN_DISTANCE + i,
);
const ALL_MONSTER_COUNTS = Array.from(
  { length: DUEL_MAX_MONSTERS - DUEL_MIN_MONSTERS + 1 },
  (_, i) => DUEL_MIN_MONSTERS + i,
);

const DISTANCE_PRESETS: ReadonlyArray<{ label: string; distances: readonly number[] }> = [
  { label: 'Défaut (2, 4, 6, 8)', distances: DEFAULT_DUEL_DISTANCES },
  { label: 'Échelle large (1, 2, 3, 4, 6, 8, 10, 12)', distances: [1, 2, 3, 4, 6, 8, 10, 12] },
  { label: 'Contact & Tir (1, 2, 6, 10)', distances: [1, 2, 6, 10] },
];

const MONSTER_COUNT_PRESETS: ReadonlyArray<{ label: string; counts: readonly number[] }> = [
  { label: '1 seul (classique)', counts: [1] },
  { label: '1 à 3 (défaut)', counts: DEFAULT_DUEL_MONSTER_COUNTS },
  { label: '1, 2, 4, 6 (montée en charge)', counts: [1, 2, 4, 6] },
  { label: 'Tous (1 à 6)', counts: ALL_MONSTER_COUNTS },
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
      modifiers: base.modifiers ? base.modifiers.map((m) => ({ ...m })) : [],
    };
  }
  return {
    id,
    label: index === 1 ? 'Ferrailleur standard' : `Ferrailleur ${index}`,
    modifiers: [],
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

function toSliceMatrix(matrix: DuelSliceMatrix | DuelMatrix): DuelSliceMatrix {
  if ('mode' in matrix) return matrix;
  return {
    unit: matrix.unit,
    mode: 'BY_DISTANCE',
    sliceLabel: 'Effectif : 1 monstre',
    monstrosities: matrix.monstrosities,
    rows: matrix.rows.map((cells, idx) => {
      const dist = matrix.distances[idx];
      return {
        key: `d${dist}`,
        label: `${dist} case${dist > 1 ? 's' : ''}`,
        sublabel: dist <= 2 ? 'Contact / CàC' : 'Tir / Alerte',
        cells,
      };
    }),
    summaryByMonstrosity: matrix.summaryByMonstrosity,
    byCellKey: matrix.byCellKey,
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
          <div className="mt-1 text-[11px] opacity-85 sh-tabular">
            PV {num(cell.avgSalvagerHp)}/{num(cell.avgSalvagerHpMax, 0)} (
            {pct(cell.avgSalvagerHpPct)})
          </div>
          <div className="text-[11px] opacity-75 sh-tabular">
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
  matrix: DuelSliceMatrix | DuelMatrix;
  selectedKey: string | null;
  onSelectCell: (key: string) => void;
}) {
  const slice = toSliceMatrix(matrix);
  const profile = resolveUnitProfile(slice.unit);
  const allCells = [...slice.rows.flatMap((r) => r.cells), ...slice.summaryByMonstrosity];
  const selectedCell = selectedKey
    ? (slice.byCellKey[selectedKey] ??
      allCells.find(
        (c) => duelCellKey(c.unitId, c.distance, c.monstrosity, c.monsterCount) === selectedKey,
      ) ??
      null)
    : null;

  const cornerHeader =
    slice.mode === 'BY_COUNT' ? 'Nombre \\ Monstruosité' : 'Distance \\ Monstruosité';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-slate-950/50 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-orbitron font-bold text-[var(--amber-300)]">
            {slice.unit.label}
          </span>
          <span className="text-[var(--text-secondary)]">
            {profile.loadout.icon} {profile.loadout.weaponLabel} · {profile.armor.icon}{' '}
            {profile.armor.shortName} ({profile.armor.ap} PA)
          </span>
          {slice.unit.modifiers && slice.unit.modifiers.length > 0 && (
            <span className="rounded bg-[var(--amber-500)]/15 px-1.5 py-0.5 text-[11px] text-[var(--amber-200)]">
              {slice.unit.modifiers.length} modificateur(s)
            </span>
          )}
        </div>
        <span className="text-[var(--text-muted)]">
          {slice.sliceLabel} · Ligne de vue dégagée · Probabilité de victoire du Ferrailleur
        </span>
      </div>

      <AdminTableScroll>
        <table className="w-full border-separate border-spacing-1.5 text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-[var(--surface-panel)] px-2 py-1.5 text-left font-semibold text-[var(--text-muted)]">
                {cornerHeader}
              </th>
              {slice.monstrosities.map((mId) => (
                <th
                  key={mId}
                  className="min-w-[144px] px-2 py-1.5 text-center font-semibold text-[var(--text-primary)]"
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
            {slice.rows.map((row) => (
              <tr key={row.key}>
                <th className="sticky left-0 z-10 bg-[var(--surface-panel)] px-2 py-2 text-left font-semibold text-[var(--text-primary)] whitespace-nowrap align-middle">
                  <span>{row.label}</span>
                  <div className="text-[10px] font-normal text-[var(--text-muted)]">
                    {row.sublabel}
                  </div>
                </th>
                {row.cells.map((cell) => {
                  const key = duelCellKey(
                    cell.unitId,
                    cell.distance,
                    cell.monstrosity,
                    cell.monsterCount,
                  );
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
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th className="sticky left-0 z-10 bg-[var(--surface-panel)] px-2 py-2 text-left font-semibold text-[var(--amber-300)] whitespace-nowrap align-middle border-t border-[var(--border-subtle)]">
                Synthèse
                <div className="text-[10px] font-normal text-[var(--text-muted)]">
                  Moy. sur {slice.rows.length} ligne{slice.rows.length > 1 ? 's' : ''}
                </div>
              </th>
              {slice.summaryByMonstrosity.map((cell) => {
                const key = duelCellKey(
                  cell.unitId,
                  cell.distance,
                  cell.monstrosity,
                  cell.monsterCount,
                );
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
      </AdminTableScroll>

      {!selectedCell ? (
        <p className="text-xs text-[var(--text-muted)]">
          Cliquez sur une cellule du tableau pour afficher son récapitulatif complet (PV restants,
          issues, pertes) et son histogramme avec écart type σ.
        </p>
      ) : (
        <div
          className="rounded-xl border border-[var(--amber-500)]/40 bg-slate-950/60 p-3 space-y-3"
          aria-label="Détail de la cellule"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-orbitron text-sm font-bold text-[var(--amber-300)]">
              {slice.unit.label} (
              {selectedCell.distance === 0
                ? 'Toutes distances'
                : `${selectedCell.distance} case${selectedCell.distance > 1 ? 's' : ''}`}
              {' · '}
              {selectedCell.monsterCount === 0
                ? 'Tous effectifs'
                : `${selectedCell.monsterCount} monstre${selectedCell.monsterCount > 1 ? 's' : ''}`}
              ) vs {MONSTROSITY_ICONS[selectedCell.monstrosity]}{' '}
              {monstrosityLabel(selectedCell.monstrosity)}
            </div>
            <div className="text-xs text-[var(--text-muted)] sh-tabular">
              {selectedCell.wins} Victoire{selectedCell.wins > 1 ? 's' : ''} · {selectedCell.losses}{' '}
              Défaite{selectedCell.losses > 1 ? 's' : ''} · {selectedCell.draws} Match
              {selectedCell.draws > 1 ? 's' : ''} nul
              {selectedCell.draws > 1 ? 's' : ''} / {selectedCell.games} duels
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <StatTile
              label="Taux de victoire"
              value={pct(selectedCell.win.rate)}
              detail={`IC 95 % : ${pct(selectedCell.win.low)}–${pct(selectedCell.win.high)}`}
            />
            <StatTile
              label="Issues (V / D / Nul)"
              value={`${selectedCell.wins} / ${selectedCell.losses} / ${selectedCell.draws}`}
              detail={`sur ${selectedCell.games} itérations`}
            />
            <StatTile
              label="Durée moyenne"
              value={`${num(selectedCell.avgTurns)} tours`}
              detail={`sur ${selectedCell.wins + selectedCell.losses} duels conclus`}
            />
            <StatTile
              label="PV restants Ferrailleur"
              value={`${num(selectedCell.avgSalvagerHp)} / ${num(selectedCell.avgSalvagerHpMax, 0)} PV`}
              detail={`${pct(selectedCell.avgSalvagerHpPct)} moy. · ${num(selectedCell.avgSalvagerHpOnWin)} PV (${pct(selectedCell.avgSalvagerHpOnWinPct)}) sur V`}
            />
            <StatTile
              label="PV restants Monstre (si survit)"
              value={
                selectedCell.monstrositySurvivals > 0
                  ? `${num(selectedCell.avgMonstrosityHpWhenSurvives)} / ${num(selectedCell.avgMonstrosityHpMax, 0)} PV`
                  : `0 / ${num(selectedCell.avgMonstrosityHpMax, 0)} PV`
              }
              detail={
                selectedCell.monstrositySurvivals > 0
                  ? `${pct(selectedCell.avgMonstrosityHpWhenSurvivesPct)} sur ${selectedCell.monstrositySurvivals} survie(s) · global ${pct(selectedCell.avgMonstrosityHpPct)}`
                  : `aucune survie sur ${selectedCell.games} duels`
              }
            />
            <StatTile
              label="Pertes moyennes"
              value={`${pct(selectedCell.avgSalvagersLost)} Ferrailleur`}
              detail={`Monstres abattus : ${num(selectedCell.avgMonstrosityLost)} (${pct(selectedCell.avgMonstrosityLostPct)})`}
            />
            <StatTile
              label="Tirs moyens"
              value={num(selectedCell.avgShots)}
              detail={`dont ${num(selectedCell.avgOverwatchShots)} en Alerte (${num(selectedCell.avgOverwatchEntered)} mises)`}
            />
            <StatTile
              label="Mêlées moyennes"
              value={num(selectedCell.avgMeleeFights)}
              detail="assauts au contact"
            />
          </div>

          <DuelHistogram cell={selectedCell} />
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
  const preview = useMemo(
    () =>
      resolveSalvagerEffectivePreview({
        loadout: unit.loadout,
        armor: unit.armor,
        modifiers: unit.modifiers,
      }),
    [unit.loadout, unit.armor, unit.modifiers],
  );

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
            <option value="">
              — par défaut ({LOADOUT_CATALOG[DEFAULT_SQUAD_LOADOUT.L].shortLabel}) —
            </option>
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

      <DuelModifierPanel
        camp="SALVAGER"
        title={`Modificateurs Ferrailleur — ${unit.label}`}
        modifiers={unit.modifiers ?? []}
        preview={preview}
        previewLabel={`${profile.loadout.shortLabel} · ${profile.armor.shortName}`}
        onChange={(nextMods) => onChange({ modifiers: nextMods })}
      />
    </div>
  );
}

export function DuelPage() {
  const [units, setUnits] = useState<DuelUnitDef[]>(() => [createUnit(1)]);
  const [activeUnitId, setActiveUnitId] = useState<string | null>(null);
  const [targetMonstrosity, setTargetMonstrosity] = useState<'ALL' | DuelMonstrosityId>('ALL');
  const [sporedPreviewMonster, setSporedPreviewMonster] = useState<DuelMonstrosityId>('spored');
  const [sporedModifiers, setSporedModifiers] = useState<DuelUnitModifier[]>([]);
  const [distances, setDistances] = useState<number[]>(() => [...DEFAULT_DUEL_DISTANCES]);
  const [monsterCounts, setMonsterCounts] = useState<number[]>(() => [
    ...DEFAULT_DUEL_MONSTER_COUNTS,
  ]);
  const [iterations, setIterations] = useState<number>(20);
  const [viewMode, setViewMode] = useState<DuelMatrixViewMode>('BY_COUNT');
  const [fixedDistance, setFixedDistance] = useState<number>(DEFAULT_DUEL_DISTANCES[0]);
  const [fixedMonsterCount, setFixedMonsterCount] = useState<number>(
    DEFAULT_DUEL_MONSTER_COUNTS[0],
  );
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

  const sortedMonsterCounts = useMemo(
    () => Array.from(new Set(monsterCounts)).sort((a, b) => a - b),
    [monsterCounts],
  );

  const effectiveFixedDistance = useMemo(() => {
    if (fixedDistance === 0) return 0;
    return sortedDistances.includes(fixedDistance) ? fixedDistance : (sortedDistances[0] ?? 0);
  }, [fixedDistance, sortedDistances]);

  const effectiveFixedMonsterCount = useMemo(() => {
    if (fixedMonsterCount === 0) return 0;
    return sortedMonsterCounts.includes(fixedMonsterCount)
      ? fixedMonsterCount
      : (sortedMonsterCounts[0] ?? 0);
  }, [fixedMonsterCount, sortedMonsterCounts]);

  const displayedUnit = useMemo(
    () => units.find((u) => u.id === activeUnitId) ?? units[0] ?? null,
    [units, activeUnitId],
  );

  const previewMonsterId: DuelMonstrosityId =
    targetMonstrosity === 'ALL' ? sporedPreviewMonster : targetMonstrosity;
  const sporedPreview = useMemo(
    () =>
      resolveSporedEffectivePreview({
        monstrosity: previewMonsterId,
        modifiers: sporedModifiers,
      }),
    [previewMonsterId, sporedModifiers],
  );

  const validationError = useMemo(() => {
    if (units.length === 0) {
      return 'Aucune unité configurée. Ajoutez un Ferrailleur pour lancer le duel.';
    }
    if (sortedDistances.length === 0) {
      return 'Sélectionnez au moins une distance (1 à 12 cases).';
    }
    if (sortedMonsterCounts.length === 0) {
      return 'Sélectionnez au moins un nombre de monstres (1 à 6).';
    }
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_DUEL_ITERATIONS) {
      return `Nombre d’itérations invalide (${iterations}) : attendu entre 1 et ${MAX_DUEL_ITERATIONS}.`;
    }
    return null;
  }, [units.length, sortedDistances.length, sortedMonsterCounts.length, iterations]);

  const sliceMatrix = useMemo(() => {
    if (
      run.entries.length === 0 ||
      !displayedUnit ||
      sortedDistances.length === 0 ||
      sortedMonsterCounts.length === 0
    ) {
      return null;
    }
    return buildDuelSliceMatrix({
      unit: displayedUnit,
      mode: viewMode,
      distances: sortedDistances,
      monsterCounts: sortedMonsterCounts,
      monstrosities,
      entries: run.entries,
      fixedDistance: effectiveFixedDistance,
      fixedMonsterCount: effectiveFixedMonsterCount,
    });
  }, [
    displayedUnit,
    viewMode,
    sortedDistances,
    sortedMonsterCounts,
    monstrosities,
    run.entries,
    effectiveFixedDistance,
    effectiveFixedMonsterCount,
  ]);

  const toggleDistance = (d: number) => {
    setDistances((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b),
    );
  };

  const toggleMonsterCount = (m: number) => {
    setMonsterCounts((prev) =>
      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m].sort((a, b) => a - b),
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
      monsterCounts: sortedMonsterCounts,
      sporedModifiers,
      iterations,
    });
  };

  const running = run.status === 'running';
  const progressPct = run.total > 0 ? Math.round((run.completed / run.total) * 100) : 0;
  const totalDuels =
    units.length *
    sortedDistances.length *
    sortedMonsterCounts.length *
    monstrosities.length *
    iterations;

  return (
    <div className="space-y-4">
      <AdminNav />
      <AdminPanel
        title="Banc de duel — Puissance, modificateurs et nombre"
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
            hint={`Graines 1..N (défaut 20, max ${MAX_DUEL_ITERATIONS})`}
          >
            <input
              type="number"
              min={1}
              max={MAX_DUEL_ITERATIONS}
              value={iterations}
              onChange={(e) =>
                setIterations(parseIntIn(e.target.value, 1, MAX_DUEL_ITERATIONS, 20))
              }
              aria-label="Itérations"
              className={`${adminInputClass} w-full text-right sh-tabular`}
            />
          </AdminField>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Nombre de monstres simultanés ({sortedMonsterCounts.length} sélectionné
              {sortedMonsterCounts.length > 1 ? 's' : ''})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {MONSTER_COUNT_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setMonsterCounts([...preset.counts])}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-subtle)] bg-slate-950/60 px-3 py-1 text-xs text-[var(--text-secondary)] hover:border-[var(--amber-500)]/60 hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Nombre de monstres simultanés"
          >
            {ALL_MONSTER_COUNTS.map((m) => {
              const checked = sortedMonsterCounts.includes(m);
              return (
                <label
                  key={m}
                  className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg border px-3 py-1 text-sm cursor-pointer transition sh-tabular ${
                    checked
                      ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/15 text-[var(--amber-200)] font-semibold'
                      : 'border-[var(--border-subtle)] bg-slate-950/40 text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleMonsterCount(m)}
                    className="h-6 w-6 shrink-0 accent-[var(--amber-500)]"
                    aria-label={`${m} monstre${m > 1 ? 's' : ''}`}
                  />
                  <span>{m}</span>
                </label>
              );
            })}
          </div>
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
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-subtle)] bg-slate-950/60 px-3 py-1 text-xs text-[var(--text-secondary)] hover:border-[var(--amber-500)]/60 hover:text-[var(--text-primary)] cursor-pointer"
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
                  className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg border px-3 py-1 text-sm cursor-pointer transition sh-tabular ${
                    checked
                      ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/15 text-[var(--amber-200)] font-semibold'
                      : 'border-[var(--border-subtle)] bg-slate-950/40 text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleDistance(d)}
                    className="h-6 w-6 shrink-0 accent-[var(--amber-500)]"
                    aria-label={`Distance ${d}`}
                  />
                  <span>{d}</span>
                </label>
              );
            })}
          </div>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Couloir droit dégagé : 1 Ferrailleur affronte M monstruosité(s) présente(s) ensemble dans
          le même tour. À 1–2 cases : corps à corps / tir immédiat ; au-delà de 2 cases : mise en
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
        title={`Camp Ferrailleur (${units.length} configuration${units.length > 1 ? 's' : ''})`}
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
        title="Camp Sporulé — Modificateurs des monstruosités"
        actions={
          targetMonstrosity === 'ALL' ? (
            <select
              className={`${adminInputClass} text-xs`}
              value={sporedPreviewMonster}
              onChange={(e) => setSporedPreviewMonster(e.target.value as DuelMonstrosityId)}
              aria-label="Monstruosité de référence pour l'aperçu"
            >
              {DUEL_MONSTROSITY_IDS.map((id) => (
                <option key={id} value={id}>
                  Aperçu : {MONSTROSITY_ICONS[id]} {monstrosityLabel(id)}
                </option>
              ))}
            </select>
          ) : undefined
        }
      >
        <DuelModifierPanel
          camp="SPORED"
          title="Modificateurs Sporulé (appliqués à chaque monstre présent)"
          modifiers={sporedModifiers}
          preview={sporedPreview}
          previewLabel={`${MONSTROSITY_ICONS[previewMonsterId]} ${monstrosityLabel(previewMonsterId)}`}
          onChange={setSporedModifiers}
        />
      </AdminPanel>

      <AdminPanel
        title="Tableau croisé (Monstres × Nombre / Distances)"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1" role="tablist" aria-label="Axes du tableau">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'BY_COUNT'}
                onClick={() => {
                  setViewMode('BY_COUNT');
                  setSelectedCellKey(null);
                }}
                className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 py-1 text-sm cursor-pointer transition ${
                  viewMode === 'BY_COUNT'
                    ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/20 text-[var(--amber-200)] font-semibold'
                    : 'border-[var(--border-subtle)] bg-slate-950/50 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Monstres × Nombre
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'BY_DISTANCE'}
                onClick={() => {
                  setViewMode('BY_DISTANCE');
                  setSelectedCellKey(null);
                }}
                className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 py-1 text-sm cursor-pointer transition ${
                  viewMode === 'BY_DISTANCE'
                    ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/20 text-[var(--amber-200)] font-semibold'
                    : 'border-[var(--border-subtle)] bg-slate-950/50 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Monstres × Distances
              </button>
            </div>

            {units.length > 1 && displayedUnit && (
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
                      className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 py-1 text-sm cursor-pointer transition ${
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
            )}
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[var(--text-muted)]">
            {viewMode === 'BY_COUNT' ? 'Distance fixée :' : 'Effectif fixé :'}
          </span>
          {viewMode === 'BY_COUNT'
            ? [
                ...sortedDistances.map((d) => ({
                  value: d,
                  label: `${d} case${d > 1 ? 's' : ''}`,
                })),
                ...(sortedDistances.length > 1 ? [{ value: 0, label: 'Toutes distances' }] : []),
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setFixedDistance(opt.value);
                    setSelectedCellKey(null);
                  }}
                  className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 py-1 text-xs cursor-pointer transition sh-tabular ${
                    effectiveFixedDistance === opt.value
                      ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/20 text-[var(--amber-200)] font-semibold'
                      : 'border-[var(--border-subtle)] bg-slate-950/50 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))
            : [
                ...sortedMonsterCounts.map((m) => ({
                  value: m,
                  label: `${m} monstre${m > 1 ? 's' : ''}`,
                })),
                ...(sortedMonsterCounts.length > 1 ? [{ value: 0, label: 'Tous effectifs' }] : []),
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setFixedMonsterCount(opt.value);
                    setSelectedCellKey(null);
                  }}
                  className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 py-1 text-xs cursor-pointer transition sh-tabular ${
                    effectiveFixedMonsterCount === opt.value
                      ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/20 text-[var(--amber-200)] font-semibold'
                      : 'border-[var(--border-subtle)] bg-slate-950/50 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
        </div>

        {!sliceMatrix ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
            Configurez vos unités, modificateurs, distances et nombres de monstres, puis cliquez sur
            « Lancer » pour afficher la matrice et les histogrammes.
          </div>
        ) : (
          <DuelCrossTable
            matrix={sliceMatrix}
            selectedKey={selectedCellKey}
            onSelectCell={(key) => setSelectedCellKey((prev) => (prev === key ? null : key))}
          />
        )}
      </AdminPanel>
    </div>
  );
}
