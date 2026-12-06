import { useMemo, useState } from 'react';
import { ActionButton } from '../../components/ActionButton';
import { getUnitPreset } from '../../game/catalog/units';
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
import type { SimVariant } from '../../game/sim/variants';
import { useDuelRunner } from '../../hooks/useDuelRunner';
import { num, parseIntIn, pct } from './adminFormat';
import { AdminField, AdminPanel, StatTile, adminInputClass } from './adminUi';
import { CompositionTable } from './SimVariantsEditor';

const MAX_DUEL_ITERATIONS = 200;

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

export function DuelCrossTable({
  matrix,
  selectedKey,
  onSelectCell,
}: {
  matrix: DuelMatrix;
  selectedKey: string | null;
  onSelectCell: (key: string) => void;
}) {
  const selectedCell = selectedKey ? matrix.byCellKey[selectedKey] ?? null : null;
  const selectedUnit = selectedCell ? matrix.unit : null;

  return (
    <div className="space-y-4">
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
                    {dist} case{dist > 1 ? 's' : ''}
                  </th>
                  {row.map((cell) => {
                    const key = duelCellKey(cell.unitId, cell.distance, cell.monstrosity);
                    const isSelected = key === selectedKey;
                    return (
                      <td key={cell.monstrosity} className="align-top">
                        <button
                          type="button"
                          onClick={() => onSelectCell(key)}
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
                                <span className="text-[11px] opacity-80 sh-tabular">
                                  n={cell.games}
                                </span>
                              </div>
                              <div className="text-[11px] opacity-90 sh-tabular">
                                IC 95 % : {pct(cell.win.low)}–{pct(cell.win.high)}
                              </div>
                              <div className="mt-1 text-[11px] opacity-80 sh-tabular">
                                {num(cell.avgTurns)} t. · {num(cell.avgSalvagersLost)} Ferr. ·{' '}
                                {num(cell.avgMonstrosityLost)} Monstr.
                              </div>
                            </>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selectedCell && selectedUnit && (
        <div
          className="rounded-xl border border-[var(--amber-500)]/40 bg-slate-950/60 p-3 space-y-3"
          aria-label="Détail de la cellule"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-orbitron text-sm font-bold text-[var(--amber-300)]">
              {selectedUnit.label} (d={selectedCell.distance}) vs {MONSTROSITY_ICONS[selectedCell.monstrosity]}{' '}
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
              label="Pertes Ferrailleurs"
              value={num(selectedCell.avgSalvagersLost)}
              detail="moy. par duel"
            />
            <StatTile
              label="Pertes Monstruosité"
              value={num(selectedCell.avgMonstrosityLost)}
              detail="moy. par duel"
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

export function DuelPage() {
  const [troops, setTroops] = useState<DuelUnitDef[]>(() => [createUnit(1)]);
  const [targetMonstrosity, setTargetMonstrosity] = useState<'ALL' | DuelMonstrosityId>('ALL');
  const [distance, setDistance] = useState<number>(DEFAULT_DUEL_DISTANCES[2]);
  const [iterations, setIterations] = useState<number>(40);
  const [selectedCellKey, setSelectedCellKey] = useState<string | null>(null);
  const { run, start, cancel } = useDuelRunner();

  const monstrosities = useMemo<readonly DuelMonstrosityId[]>(
    () => (targetMonstrosity === 'ALL' ? DUEL_MONSTROSITY_IDS : [targetMonstrosity]),
    [targetMonstrosity],
  );

  const validationError = useMemo(() => {
    if (troops.length === 0) {
      return 'Aucune troupe configurée. Ajoutez au moins une troupe pour lancer le duel.';
    }
    if (!Number.isInteger(distance) || distance < DUEL_MIN_DISTANCE || distance > DUEL_MAX_DISTANCE) {
      return `Distance invalide (${distance}) : choisissez une valeur entre ${DUEL_MIN_DISTANCE} et ${DUEL_MAX_DISTANCE}.`;
    }
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_DUEL_ITERATIONS) {
      return `Nombre d’itérations invalide (${iterations}) : attendu entre 1 et ${MAX_DUEL_ITERATIONS}.`;
    }
    return null;
  }, [troops.length, distance, iterations]);

  const matrix = useMemo(() => {
    if (run.entries.length === 0 || troops.length === 0) return null;
    return buildDuelMatrix(troops[0], [distance], monstrosities, run.entries);
  }, [troops, distance, monstrosities, run.entries]);

  const addTroop = () => {
    setTroops((prev) => [...prev, createUnit(prev.length + 1)]);
  };

  const duplicateTroop = (troop: DuelUnitDef) => {
    setTroops((prev) => [...prev, createUnit(prev.length + 1, troop)]);
  };

  const removeTroop = (id: string) => {
    setTroops((prev) => prev.filter((t) => t.id !== id));
  };

  const updateTroop = (id: string, patch: Partial<DuelUnitDef>) => {
    setTroops((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const launch = () => {
    if (validationError) return;
    setSelectedCellKey(null);
    start({
      units: troops,
      monstrosities,
      distances: [distance],
      iterations,
    });
  };

  const running = run.status === 'running';
  const progressPct = run.total > 0 ? Math.round((run.completed / run.total) * 100) : 0;

  return (
    <div className="space-y-4">
      <AdminPanel
        title="Paramètres du duel en couloir"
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
              Lancer ({troops.length * monstrosities.length * iterations} duels)
            </ActionButton>
          )
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
            label={`Distance de départ : ${distance} case${distance > 1 ? 's' : ''}`}
            hint="Cases séparant la tête de colonne de la monstruosité (1 à 12)"
          >
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={DUEL_MIN_DISTANCE}
                max={DUEL_MAX_DISTANCE}
                value={distance}
                onChange={(e) =>
                  setDistance(parseIntIn(e.target.value, DUEL_MIN_DISTANCE, DUEL_MAX_DISTANCE, 6))
                }
                aria-label="Curseur distance de départ"
                className="flex-1 accent-[var(--amber-500)]"
              />
              <input
                type="number"
                min={DUEL_MIN_DISTANCE}
                max={DUEL_MAX_DISTANCE}
                value={distance}
                onChange={(e) =>
                  setDistance(parseIntIn(e.target.value, DUEL_MIN_DISTANCE, DUEL_MAX_DISTANCE, 6))
                }
                aria-label="Distance de départ"
                className={`${adminInputClass} w-16 text-right sh-tabular`}
              />
            </div>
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

        <p className="text-xs text-[var(--text-muted)]">
          Rencontre frontale en couloir droit de largeur 1 case, sans couvert ni renfort. Politique
          du banc : Alerte systématique si l’ennemi est à plus de 2 cases, tir et mêlée sans Alerte
          à 2 cases ou moins.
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
        title={`Troupes (${troops.length})`}
        actions={
          <ActionButton variant="defense" size="sm" onClick={addTroop}>
            + Ajouter une troupe
          </ActionButton>
        }
      >
        {troops.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
            Aucune troupe définie. Cliquez sur « + Ajouter une troupe » pour commencer.
          </div>
        ) : (
          <div className="space-y-4">
            {troops.map((troop) => {
              const variantView: SimVariant = {
                label: troop.label,
                squad: troop.loadout ? { L: troop.loadout } : {},
                squadArmors: troop.armor ? { L: troop.armor } : {},
              };
              return (
                <div
                  key={troop.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/40 p-3 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      className={`${adminInputClass} flex-1 min-w-[200px] font-semibold`}
                      value={troop.label}
                      onChange={(e) => updateTroop(troop.id, { label: e.target.value })}
                      aria-label={`Nom de la troupe ${troop.label}`}
                    />
                    <div className="flex items-center gap-2">
                      <ActionButton
                        variant="neutre"
                        size="sm"
                        onClick={() => duplicateTroop(troop)}
                      >
                        Dupliquer
                      </ActionButton>
                      <ActionButton
                        variant="combat"
                        size="sm"
                        onClick={() => removeTroop(troop.id)}
                      >
                        Supprimer
                      </ActionButton>
                    </div>
                  </div>

                  <CompositionTable
                    variant={variantView}
                    onChange={(next) =>
                      updateTroop(troop.id, {
                        loadout: next.squad?.L,
                        armor: next.squadArmors?.L,
                      })
                    }
                  />
                </div>
              );
            })}
          </div>
        )}
      </AdminPanel>

      <AdminPanel title="Tableau croisé">
        {!matrix ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
            Configurez vos troupes et cliquez sur « Lancer » pour afficher le tableau croisé.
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
