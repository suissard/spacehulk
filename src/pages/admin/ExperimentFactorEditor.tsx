import { useMemo, useState } from 'react';
import { ActionButton } from '../../components/ActionButton';
import {
  GENERATION_KEEPS_LAYOUT,
  baseValue,
  categoricalOptions,
  factorCatalog,
  factorKey,
  factorLabel,
  isCategorical,
  levelLabel,
  slotsWearingArmor,
  type BaseSquad,
} from '../../game/sim/experiment';
import type { ArmorId } from '../../game/types';
import { AdminField, adminInputClass } from './adminUi';
import { makeFactorRow, rowToFactor, type FactorRow } from './experimentPresets';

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

/** Éditeur de facteurs et niveaux pour le plan d'expérience. */
export function ExperimentFactorEditor({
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
            className={`${adminInputClass} w-full sm:min-w-[18rem]`}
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
            if (opt) onChange([...rows, makeFactorRow(opt.target)]);
            setPick('');
          }}
        >
          + Ajouter
        </ActionButton>
      </div>
    </div>
  );
}
