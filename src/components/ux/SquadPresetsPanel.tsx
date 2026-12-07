import { useState } from 'react';
import { ARMOR_CATALOG } from '../../game/armors';
import { SQUAD_SLOTS } from '../../game/missions';
import { LOADOUT_CATALOG } from '../../game/squad';
import {
  MAX_PRESET_NAME_LENGTH,
  MAX_SQUAD_PRESETS,
  type SquadPreset,
} from '../../game/squadPresets';
import { ROLE_WEAPON_ACCENT } from '../../utils/uxHelpers';
import { ActionButton } from '../ActionButton';
import { RoleWeaponIcon } from '../RoleWeaponIcon';

export interface SquadPresetsPanelProps {
  presets: readonly SquadPreset[];
  feedback: string | null;
  onSave: (name: string) => void;
  onApply: (preset: SquadPreset) => void;
  onDelete: (preset: SquadPreset) => void;
}

/** Modèles d'équipement : enregistrer la composition courante et la réappliquer en un geste. */
export function SquadPresetsPanel({
  presets,
  feedback,
  onSave,
  onApply,
  onDelete,
}: SquadPresetsPanelProps) {
  const [name, setName] = useState('');
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  return (
    <section
      aria-label="Modèles d'équipement"
      className="p-3 rounded-xl bg-slate-950/80 border border-[var(--border-default)] space-y-2.5"
    >
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h2 className="text-xs sm:text-sm font-orbitron font-bold text-[var(--amber-300)] uppercase tracking-wider">
          📋 Modèles d’équipement
        </h2>
        <span className="text-[11px] text-[var(--text-muted)] sh-tabular">
          {presets.length}/{MAX_SQUAD_PRESETS}
        </span>
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(name);
          setName('');
        }}
      >
        <label htmlFor="squad-preset-name" className="sr-only">
          Nom du modèle
        </label>
        <input
          id="squad-preset-name"
          type="text"
          value={name}
          maxLength={MAX_PRESET_NAME_LENGTH}
          placeholder="Nom du modèle (ex. Purge thermique)"
          onChange={(e) => setName(e.target.value)}
          className="flex-1 min-w-0 min-h-[44px] px-2.5 rounded-lg bg-slate-900 border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
        <ActionButton type="submit" variant="valider" size="sm" className="shrink-0">
          💾 Enregistrer
        </ActionButton>
      </form>

      <p role="status" aria-live="polite" className="min-h-[16px] text-[11px] text-cyan-200">
        {feedback ??
          (presets.length === 0
            ? 'Enregistrez la composition actuelle (armes et armures) pour la réutiliser.'
            : '')}
      </p>

      {presets.length > 0 && (
        <ul className="space-y-1.5">
          {presets.map((preset) => (
            <li
              key={preset.id}
              className="p-2 rounded-lg bg-slate-900/85 border border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap"
            >
              <div className="min-w-0 space-y-1">
                <div className="font-orbitron text-xs font-bold text-[var(--text-primary)] break-words">
                  {preset.name}
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  {SQUAD_SLOTS.map((slot) => {
                    const lid = preset.loadouts[slot.code];
                    if (!lid) return null;
                    const armor = preset.armors[slot.code];
                    return (
                      <span
                        key={slot.code}
                        title={`${slot.code} : ${LOADOUT_CATALOG[lid].shortLabel}${armor ? ` · ${ARMOR_CATALOG[armor].shortName}` : ''}`}
                        className={`inline-flex items-center px-1 py-0.5 rounded bg-slate-950 border border-[var(--border-subtle)] ${ROLE_WEAPON_ACCENT[lid]}`}
                      >
                        <RoleWeaponIcon loadout={lid} className="w-3.5 h-3.5" />
                      </span>
                    );
                  })}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {pendingDelete === preset.id ? (
                  <>
                    <ActionButton
                      variant="combat"
                      size="sm"
                      onClick={() => {
                        onDelete(preset);
                        setPendingDelete(null);
                      }}
                    >
                      Confirmer
                    </ActionButton>
                    <ActionButton variant="neutre" size="sm" onClick={() => setPendingDelete(null)}>
                      Annuler
                    </ActionButton>
                  </>
                ) : (
                  <>
                    <ActionButton variant="deplacement" size="sm" onClick={() => onApply(preset)}>
                      Appliquer
                    </ActionButton>
                    <ActionButton
                      variant="neutre"
                      size="sm"
                      aria-label={`Supprimer le modèle ${preset.name}`}
                      onClick={() => setPendingDelete(preset.id)}
                    >
                      🗑
                    </ActionButton>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
