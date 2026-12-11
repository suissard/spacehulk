import { useMemo } from 'react';
import { ActionButton } from '../../components/ActionButton';
import {
  DUEL_ATTACK_PROPERTIES,
  DUEL_DEFENSE_PROPERTIES,
  DUEL_MODIFIER_META,
  DUEL_MODIFIER_PRESETS,
  instantiateModifierPreset,
  type DuelCamp,
  type DuelModifierOp,
  type DuelModifierProperty,
  type DuelUnitModifier,
} from '../../game/sim/duelModifiers';
import type { EffectiveStatPreview } from '../../game/sim/duelModifierPreview';
import { adminInputClass } from './adminUi';

function nextRowId(): string {
  return `mod_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function formatPreviewValue(row: EffectiveStatPreview, useEffective: boolean): string {
  const val = useEffective ? row.effective : row.base;
  const maxVal = useEffective ? row.effectiveRangeMax : row.baseRangeMax;
  const unit = row.unit ? ` ${row.unit}` : '';
  if (maxVal !== undefined && maxVal !== val) {
    return `${val}–${maxVal}${unit}`;
  }
  return `${val}${unit}`;
}

export function DuelModifierPanel({
  camp,
  title,
  modifiers,
  preview,
  previewLabel,
  onChange,
}: {
  camp: DuelCamp;
  title: string;
  modifiers: readonly DuelUnitModifier[];
  preview: readonly EffectiveStatPreview[];
  previewLabel: string;
  onChange: (next: DuelUnitModifier[]) => void;
}) {
  const presets = useMemo(
    () => DUEL_MODIFIER_PRESETS.filter((p) => p.camp === camp),
    [camp],
  );
  const previewByKey = useMemo(
    () => new Map(preview.map((p) => [p.key, p])),
    [preview],
  );
  const changedStats = useMemo(
    () => preview.filter((p) => p.applicable && p.changed),
    [preview],
  );

  const addRow = () => {
    onChange([
      ...modifiers,
      {
        id: nextRowId(),
        property: 'maxHP',
        op: 'PERCENT',
        value: 20,
      },
    ]);
  };

  const updateRow = (id: string, patch: Partial<DuelUnitModifier>) => {
    onChange(modifiers.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const removeRow = (id: string) => {
    onChange(modifiers.filter((m) => m.id !== id));
  };

  const resetAll = () => {
    onChange([]);
  };

  return (
    <div
      className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/50 p-3 space-y-2.5"
      aria-label={title}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-[var(--amber-300)]">{title}</div>
          <div className="text-[11px] text-[var(--text-muted)]">
            Aperçu borné sur : {previewLabel}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <ActionButton variant="defense" size="sm" onClick={addRow}>
            + Ajouter un modificateur
          </ActionButton>
          <ActionButton
            variant="neutre"
            size="sm"
            disabled={modifiers.length === 0}
            onClick={resetAll}
          >
            Réinitialiser
          </ActionButton>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-[var(--text-muted)]">Presets :</span>
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            title={preset.description}
            onClick={() => onChange(instantiateModifierPreset(preset))}
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-lg border border-[var(--border-subtle)] bg-slate-900/70 px-3 py-1 text-xs text-[var(--text-secondary)] hover:border-[var(--amber-500)]/60 hover:text-[var(--text-primary)] sm:min-h-[28px] sm:px-2 sm:text-[11px]"
          >
            {preset.label}
          </button>
        ))}
      </div>

      {modifiers.length === 0 ? (
        <p className="text-[11px] text-[var(--text-muted)] italic">
          Aucun modificateur actif (valeurs d’origine du moteur d100).
        </p>
      ) : (
        <div className="space-y-2">
          {modifiers.map((mod, idx) => {
            const meta = DUEL_MODIFIER_META[mod.property];
            const stat = previewByKey.get(mod.property);
            const isAttack = meta.category === 'ATTACK';
            return (
              <div
                key={mod.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-subtle)]/70 bg-slate-900/50 px-2.5 py-2 text-xs"
              >
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                    isAttack
                      ? 'bg-orange-950/70 text-orange-200 border border-orange-500/40'
                      : 'bg-cyan-950/70 text-cyan-200 border border-cyan-500/40'
                  }`}
                >
                  {isAttack ? 'Attaque' : 'Défense'}
                </span>

                <select
                  className={`${adminInputClass} w-full sm:min-w-[170px]`}
                  value={mod.property}
                  onChange={(e) =>
                    updateRow(mod.id, { property: e.target.value as DuelModifierProperty })
                  }
                  aria-label={`Propriété du modificateur ${idx + 1} (${title})`}
                >
                  <optgroup label="Attaque">
                    {DUEL_ATTACK_PROPERTIES.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Défense">
                    {DUEL_DEFENSE_PROPERTIES.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                </select>

                <select
                  className={`${adminInputClass} text-xs`}
                  value={mod.op}
                  onChange={(e) => updateRow(mod.id, { op: e.target.value as DuelModifierOp })}
                  aria-label={`Opération du modificateur ${idx + 1} (${title})`}
                >
                  <option value="FLAT">+ / − plat</option>
                  <option value="PERCENT">% pourcentage</option>
                </select>

                <input
                  type="number"
                  step={1}
                  value={Number.isFinite(mod.value) ? mod.value : 0}
                  onChange={(e) => {
                    const parsed = Number.parseFloat(e.target.value);
                    updateRow(mod.id, { value: Number.isFinite(parsed) ? parsed : 0 });
                  }}
                  aria-label={`Valeur du modificateur ${idx + 1} (${title})`}
                  className={`${adminInputClass} w-24 text-right text-xs sh-tabular`}
                />
                <span className="text-[11px] text-[var(--text-muted)] w-5">
                  {mod.op === 'PERCENT' ? '%' : meta.unit || 'pt'}
                </span>

                {stat && (
                  <span className="text-[11px] text-[var(--text-secondary)] sh-tabular flex-1 min-w-0">
                    {stat.applicable ? (
                      <>
                        {formatPreviewValue(stat, false)} →{' '}
                        <strong className="text-[var(--text-primary)]">
                          {formatPreviewValue(stat, true)}
                        </strong>
                        {stat.clamped && (
                          <span className="ml-1 text-amber-300">
                            (borné [{stat.min}..{stat.max}])
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-[var(--text-muted)]">Non utilisé par cette unité</span>
                    )}
                  </span>
                )}

                <ActionButton variant="combat" size="sm" onClick={() => removeRow(mod.id)}>
                  Supprimer
                </ActionButton>
              </div>
            );
          })}
        </div>
      )}

      {changedStats.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] sh-tabular">
          {changedStats.map((s) => (
            <span
              key={s.key}
              className="rounded-md border border-[var(--amber-500)]/40 bg-[var(--amber-500)]/10 px-2 py-0.5 text-[var(--amber-200)]"
            >
              {s.label} : {formatPreviewValue(s, false)} → {formatPreviewValue(s, true)}
              {s.clamped ? ' (borné)' : ''}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
