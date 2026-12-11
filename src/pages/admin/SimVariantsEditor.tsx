import { useState } from 'react';
import { ActionButton } from '../../components/ActionButton';
import {
  ARMOR_CATALOG,
  ARMOR_ORDER,
  getArmorIncompatibilityReason,
  resolveDefaultArmorForLoadout,
} from '../../game/armors';
import { DEFAULT_SQUAD_LOADOUT, SQUAD_SLOTS } from '../../game/missions';
import { LOADOUT_CATALOG, LOADOUT_ORDER } from '../../game/squad';
import {
  ARMOR_STAT_KEYS,
  ARMOR_STAT_LABELS,
  WEAPON_STAT_KEYS,
  WEAPON_STAT_LABELS,
  countStatOverrides,
  type SimVariant,
  type StatOverrides,
} from '../../game/sim/variants';
import { RANGED_WEAPONS } from '../../game/weapons';
import type { ArmorId, LoadoutId, RangedWeaponId } from '../../game/types';
import { AdminTableScroll, adminInputClass } from './adminUi';
import { MAX_SERIES, SERIES_COLORS } from './simChartColors';

const cellInput =
  'w-16 min-h-[40px] rounded-md border bg-slate-950/70 px-1.5 text-right text-xs text-[var(--text-primary)] sh-tabular focus:outline-none focus:ring-2 focus:ring-[var(--amber-500)]';

const WEAPON_IDS = Object.keys(RANGED_WEAPONS) as RangedWeaponId[];

function setStat<K extends 'armors' | 'weapons'>(
  stats: StatOverrides | undefined,
  group: K,
  id: string,
  key: string,
  value: number | undefined,
): StatOverrides {
  const next: StatOverrides = {
    armors: { ...stats?.armors },
    weapons: { ...stats?.weapons },
  };
  const table = next[group] as Record<string, Record<string, number> | undefined>;
  const row = { ...table[id] };
  if (value === undefined) delete row[key];
  else row[key] = value;
  if (Object.keys(row).length) table[id] = row;
  else delete table[id];
  return next;
}

function StatCell({
  base,
  value,
  onChange,
  label,
}: {
  base: number | null | undefined;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  label: string;
}) {
  const changed = value !== undefined && value !== base;
  return (
    <input
      type="number"
      aria-label={label}
      className={`${cellInput} ${changed ? 'border-[var(--amber-500)] text-[var(--amber-200)]' : 'border-[var(--border-default)]'}`}
      placeholder={base === null ? '∞' : base === undefined ? '—' : String(base)}
      value={value ?? ''}
      onChange={(e) => {
        const raw = e.target.value.trim();
        const n = Number.parseInt(raw, 10);
        onChange(raw === '' || !Number.isFinite(n) ? undefined : n);
      }}
    />
  );
}

export function CompositionTable({
  variant,
  onChange,
}: {
  variant: SimVariant;
  onChange: (v: SimVariant) => void;
}) {
  const setSlot = (code: string, loadout: LoadoutId | '', armor: ArmorId | '') => {
    const squad = { ...variant.squad };
    const squadArmors = { ...variant.squadArmors };
    if (loadout) squad[code] = loadout;
    else delete squad[code];
    if (armor) squadArmors[code] = armor;
    else delete squadArmors[code];
    onChange({ ...variant, squad, squadArmors });
  };

  const rows = SQUAD_SLOTS.map((slot) => {
    const loadout = (variant.squad?.[slot.code] ?? '') as LoadoutId | '';
    const armor = (variant.squadArmors?.[slot.code] ?? '') as ArmorId | '';
    const effLoadout = (loadout || DEFAULT_SQUAD_LOADOUT[slot.code]) as LoadoutId;
    const effArmor = (armor || resolveDefaultArmorForLoadout(effLoadout)) as ArmorId;
    return {
      slot,
      loadout,
      armor,
      warning: armor ? getArmorIncompatibilityReason(effLoadout, armor) : null,
      a: ARMOR_CATALOG[effArmor],
      w: LOADOUT_CATALOG[effLoadout],
    };
  });

  const loadoutSelect = (r: (typeof rows)[number]) => (
    <select
      className={`${adminInputClass} w-full`}
      value={r.loadout}
      onChange={(e) => setSlot(r.slot.code, e.target.value as LoadoutId | '', r.armor)}
      aria-label={`Dotation ${r.slot.name}`}
    >
      <option value="">— du contrat —</option>
      {LOADOUT_ORDER.map((id) => (
        <option key={id} value={id}>
          {LOADOUT_CATALOG[id].icon} {LOADOUT_CATALOG[id].roleLabel} ·{' '}
          {LOADOUT_CATALOG[id].shortLabel}
        </option>
      ))}
    </select>
  );

  const armorSelect = (r: (typeof rows)[number]) => (
    <select
      className={`${adminInputClass} w-full`}
      value={r.armor}
      onChange={(e) => setSlot(r.slot.code, r.loadout, e.target.value as ArmorId | '')}
      aria-label={`Armure ${r.slot.name}`}
    >
      <option value="">— automatique —</option>
      {ARMOR_ORDER.map((id) => (
        <option key={id} value={id}>
          {ARMOR_CATALOG[id].icon} {ARMOR_CATALOG[id].shortName}
        </option>
      ))}
    </select>
  );

  const profile = (r: (typeof rows)[number]) => (
    <>
      {r.loadout || r.armor ? (
        <>
          {r.loadout ? `${r.w.icon} ${r.w.shortLabel}` : 'dotation du contrat'}
          {' · '}
          {r.a.icon} {r.a.ap} PA
          {r.a.meleeBonus ? ` · CàC +${r.a.meleeBonus}` : ''}
          {r.a.defenseDiceMod ? ` · déf. ${r.a.defenseDiceMod}` : ''}
        </>
      ) : (
        <span className="text-[var(--text-muted)]">selon le contrat</span>
      )}
      {r.warning && (
        <div className="text-[var(--rust-400)]" title={r.warning}>
          ⚠ hors règlement (simulé quand même)
        </div>
      )}
    </>
  );

  return (
    <>
      {/* Mobile : une carte par emplacement, libellés des selects lisibles en entier.
          Le tableau 4 colonnes tronquait « — du contrat — » en « — du cont ». */}
      <div className="space-y-2 sm:hidden">
        {rows.map((r) => (
          <div
            key={r.slot.code}
            className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/40 p-3 space-y-2"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-[var(--text-primary)]">
                <span className="font-orbitron text-[var(--amber-300)]">{r.slot.code}</span>{' '}
                {r.slot.name}
              </span>
              <span className="text-xs text-[var(--text-secondary)]">{profile(r)}</span>
            </div>
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-xs text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">Dotation</span>
                {loadoutSelect(r)}
              </label>
              <label className="flex flex-col gap-1 text-xs text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">Armure</span>
                {armorSelect(r)}
              </label>
            </div>
          </div>
        ))}
      </div>

      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[var(--text-muted)]">
              <th className="py-1 pr-2 font-semibold">Emplacement</th>
              <th className="py-1 pr-2 font-semibold">Dotation</th>
              <th className="py-1 pr-2 font-semibold">Armure</th>
              <th className="py-1 font-semibold">Profil effectif</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.slot.code} className="border-t border-[var(--border-subtle)]/50">
                <td className="py-1 pr-2 whitespace-nowrap text-[var(--text-primary)]">
                  <span className="font-orbitron text-[var(--amber-300)]">{r.slot.code}</span>{' '}
                  {r.slot.name}
                </td>
                <td className="py-1 pr-2">{loadoutSelect(r)}</td>
                <td className="py-1 pr-2">{armorSelect(r)}</td>
                <td className="py-1 text-[11px] text-[var(--text-secondary)]">{profile(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function StatsTables({
  stats,
  onChange,
}: {
  stats: StatOverrides | undefined;
  onChange: (s: StatOverrides) => void;
}) {
  return (
    <div className="grid gap-4 xl:grid-cols-[auto_1fr]">
      <div className="min-w-0">
        <div className="mb-1 text-xs font-semibold text-[var(--text-primary)]">Armures</div>
        <AdminTableScroll>
          <table className="text-xs">
            <thead>
              <tr className="text-[var(--text-muted)]">
                <th className="sticky left-0 z-10 bg-[var(--surface-panel)] py-1 pr-2 text-left font-semibold shadow-[8px_0_8px_-8px_rgba(0,0,0,0.9)]">
                  Châssis
                </th>
                {ARMOR_STAT_KEYS.map((k) => (
                  <th key={k} className="py-1 px-1 text-right font-semibold">
                    {ARMOR_STAT_LABELS[k]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ARMOR_ORDER.map((id) => (
                <tr key={id}>
                  <td className="sticky left-0 z-10 bg-[var(--surface-panel)] py-0.5 pr-2 whitespace-nowrap text-[var(--text-primary)] shadow-[8px_0_8px_-8px_rgba(0,0,0,0.9)]">
                    {ARMOR_CATALOG[id].icon} {ARMOR_CATALOG[id].shortName}
                  </td>
                  {ARMOR_STAT_KEYS.map((k) => (
                    <td key={k} className="py-0.5 px-1 text-right">
                      <StatCell
                        label={`${ARMOR_CATALOG[id].shortName} ${ARMOR_STAT_LABELS[k]}`}
                        base={ARMOR_CATALOG[id][k]}
                        value={stats?.armors?.[id]?.[k]}
                        onChange={(v) => onChange(setStat(stats, 'armors', id, k, v))}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTableScroll>
      </div>
      <div className="min-w-0">
        <div className="mb-1 text-xs font-semibold text-[var(--text-primary)]">Armes de tir</div>
        <AdminTableScroll>
          <table className="text-xs">
            <thead>
              <tr className="text-[var(--text-muted)]">
                <th className="sticky left-0 z-10 bg-[var(--surface-panel)] py-1 pr-2 text-left font-semibold shadow-[8px_0_8px_-8px_rgba(0,0,0,0.9)]">
                  Arme
                </th>
                {WEAPON_STAT_KEYS.map((k) => (
                  <th key={k} className="py-1 px-1 text-right font-semibold">
                    {WEAPON_STAT_LABELS[k]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {WEAPON_IDS.map((id) => {
                const def = RANGED_WEAPONS[id];
                return (
                  <tr key={id}>
                    <td
                      className="sticky left-0 z-10 bg-[var(--surface-panel)] py-0.5 pr-2 whitespace-nowrap text-[var(--text-primary)] shadow-[8px_0_8px_-8px_rgba(0,0,0,0.9)]"
                      title={def.name}
                    >
                      {def.shortName}
                      <span className="ml-1 text-[10px] text-[var(--text-muted)]">
                        {def.mode === 'AREA' ? 'zone' : ''}
                      </span>
                    </td>
                    {WEAPON_STAT_KEYS.map((k) => {
                      const base = def[k];
                      const applicable = !(def.mode === 'AREA'
                        ? k === 'dice' || k === 'hit' || k === 'sustainedHit'
                        : k === 'areaKill');
                      return (
                        <td key={k} className="py-0.5 px-1 text-right">
                          {applicable ? (
                            <StatCell
                              label={`${def.shortName} ${WEAPON_STAT_LABELS[k]}`}
                              base={base}
                              value={stats?.weapons?.[id]?.[k]}
                              onChange={(v) => onChange(setStat(stats, 'weapons', id, k, v))}
                            />
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </AdminTableScroll>
      </div>
    </div>
  );
}

/**
 * Éditeur des variantes comparées : composition d'équipe par emplacement et surcharges des
 * statistiques d'armures / d'armes. Champ vide = valeur du jeu (affichée en filigrane).
 */
export function SimVariantsEditor({
  variants,
  onChange,
}: {
  variants: SimVariant[];
  onChange: (v: SimVariant[]) => void;
}) {
  const [active, setActive] = useState(0);
  const index = Math.min(active, variants.length - 1);
  const current = variants[index];
  const update = (v: SimVariant) => onChange(variants.map((x, i) => (i === index ? v : x)));
  const duplicate = () => {
    if (variants.length >= MAX_SERIES) return;
    const copy: SimVariant = structuredClone({ ...current, label: `${current.label} (copie)` });
    onChange([...variants, copy]);
    setActive(variants.length);
  };
  const remove = () => {
    if (variants.length <= 1) return;
    onChange(variants.filter((_, i) => i !== index));
    setActive(Math.max(0, index - 1));
  };
  const overrides = countStatOverrides(current.stats);
  const squadCount =
    Object.keys(current.squad ?? {}).length + Object.keys(current.squadArmors ?? {}).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Variantes">
        {variants.map((v, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={i === index}
            onClick={() => setActive(i)}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 text-xs transition-colors sm:min-h-[32px] sm:px-2.5 ${
              i === index
                ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/10 text-[var(--text-primary)]'
                : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <span
              aria-hidden
              className="h-2.5 w-2.5 rounded-sm"
              style={{ background: SERIES_COLORS[i] }}
            />
            {v.label || `Variante ${i + 1}`}
          </button>
        ))}
        <ActionButton
          variant="neutre"
          size="sm"
          onClick={duplicate}
          disabled={variants.length >= MAX_SERIES}
        >
          + Dupliquer
        </ActionButton>
        {variants.length > 1 && (
          <ActionButton variant="defense" size="sm" onClick={remove}>
            Supprimer
          </ActionButton>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-semibold text-[var(--text-primary)]">Nom de la variante</span>
          <input
            className={adminInputClass}
            value={current.label}
            maxLength={40}
            onChange={(e) => update({ ...current, label: e.target.value })}
          />
        </label>
        <p className="pb-2 text-[11px] text-[var(--text-muted)]">
          {squadCount} choix d’équipe · {overrides} stat(s) modifiée(s)
          {variants.length > 1 &&
            ' — chaque partie est rejouée pour chaque variante avec les mêmes graines.'}
        </p>
      </div>

      <CompositionTable variant={current} onChange={update} />

      <details
        className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/30 p-3"
        open={overrides > 0}
      >
        <summary className="flex min-h-[44px] cursor-pointer select-none items-center text-sm font-semibold text-[var(--text-primary)]">
          Statistiques des armures et armes{' '}
          {overrides > 0 && (
            <span className="text-[var(--amber-300)]">({overrides} modifiée(s))</span>
          )}
          <span className="ml-2 font-normal text-[var(--text-muted)]">
            champ vide = valeur du jeu
          </span>
        </summary>
        <div className="pt-3 space-y-2">
          <StatsTables stats={current.stats} onChange={(stats) => update({ ...current, stats })} />
          {overrides > 0 && (
            <ActionButton
              variant="neutre"
              size="sm"
              onClick={() => update({ ...current, stats: undefined })}
            >
              Réinitialiser les statistiques
            </ActionButton>
          )}
        </div>
      </details>
    </div>
  );
}
