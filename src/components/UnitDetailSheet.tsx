import { ARMOR_CATALOG, resolveSalvagerArmor } from '../game/armors';
import { getRangedWeapon } from '../game/combat';
import { isEnergyUnlimited } from '../game/d100';
import { LOOT_CATALOG } from '../game/lootCatalog';
import { RARITY_DEFS, getLootRarity } from '../game/resources';
import {
  D100_ARMORS,
  getSalvagerPrecisionSummary,
  getVisibleStatusBadges,
  resolveMeleeWeaponForSalvager,
  resolveRangedPairForSalvager,
} from '../game/d100';
import type { GameState, Salvager } from '../game/types';
import { getWeaponDef, isAutoMoveFireWeapon, weaponRangeLabel } from '../game/weapons';
import { RULES } from '../game/rules';
import { getSalvagerContextualPreview, getSalvagerStatusInfo } from '../utils/uxHelpers';
import { D100TargetPreview } from './D100TargetPreview';
import { ModalDialog } from './ModalDialog';
import { RoleWeaponIcon } from './RoleWeaponIcon';

export interface UnitDetailSheetProps {
  state: GameState;
  salvager: Salvager | null;
  onClose: () => void;
}

function ratioPercent(current: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((current / max) * 100)));
}

function hpFillClass(pct: number): string {
  if (pct > 50) return 'bg-emerald-500';
  if (pct > 25) return 'bg-amber-500';
  return 'bg-red-500';
}

/**
 * Feuille mobile consultative présentant l'état vital, le blindage, les statuts,
 * l'armement et l'aperçu d100 du Ferrailleur sélectionné.
 */
export function UnitDetailSheet({ state, salvager, onClose }: UnitDetailSheetProps) {
  const open = Boolean(salvager && salvager.alive && !state.gameOver);
  if (!open || !salvager) {
    return (
      <ModalDialog
        open={false}
        onClose={onClose}
        titleId="unit-detail-sheet-title"
        presentation="sheet"
      />
    );
  }

  const armorId = resolveSalvagerArmor(salvager);
  const armorDef = ARMOR_CATALOG[armorId];
  const d100Armor = D100_ARMORS[armorId];
  const d100 = salvager.d100;
  const hp = Math.ceil(d100?.hp ?? 0);
  const maxHp = Math.ceil(d100?.maxHp ?? 0);
  const hpPct = ratioPercent(hp, maxHp);

  const integrity = Math.ceil(d100?.integrity ?? d100Armor.maxIntegrity);
  const maxIntegrity = Math.ceil(d100?.maxIntegrity ?? d100Armor.maxIntegrity);
  const integrityPct = ratioPercent(integrity, maxIntegrity);

  const energy = Math.round(d100?.energy ?? 0);
  const maxEnergy = Math.round(d100?.maxEnergy ?? 0);
  const energyPct = ratioPercent(energy, maxEnergy);

  const statusInfo = getSalvagerStatusInfo(salvager);
  const activeStatuses = getVisibleStatusBadges(d100);
  const rangedId = getRangedWeapon(salvager);
  const rangedDef = getWeaponDef(rangedId);
  const rangedPair = rangedDef ? resolveRangedPairForSalvager(salvager) : null;
  const meleeWeapon = resolveMeleeWeaponForSalvager(salvager, { guarding: salvager.guard });
  const precisionSummary = getSalvagerPrecisionSummary(salvager);
  const contextualPreview = getSalvagerContextualPreview(state, salvager);

  return (
    <ModalDialog
      open={true}
      onClose={onClose}
      titleId="unit-detail-sheet-title"
      descriptionId="unit-detail-sheet-subtitle"
      presentation="sheet"
      maxWidthClass="max-w-lg"
      borderClass="border-amber-500/60"
      closeLabel="Fermer la fiche de l’unité"
      headerIcon={
        <div className="w-11 h-11 rounded-xl bg-slate-900 border border-amber-500/50 flex items-center justify-center text-amber-300">
          <RoleWeaponIcon loadout={salvager.loadout ?? 'HEAVY_RIVETER'} className="w-6 h-6" />
        </div>
      }
      title={salvager.name}
      subtitle={`${salvager.code} · ${armorDef.shortName} · ${salvager.ap} PA restant${salvager.ap > 1 ? 's' : ''}`}
      headerBadge={
        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-800 border border-[var(--border-default)] text-[var(--text-primary)] whitespace-nowrap">
          {statusInfo.label}
        </span>
      }
    >
      <div className="space-y-3 text-xs min-w-0">
        {/* Jauges vitales : PV, blindage et batterie éventuelle */}
        <section
          aria-label="État vital et blindage"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2"
        >
          <div className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/75 p-2.5 space-y-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-secondary)]">Points de vie</span>
              <span className="sh-tabular font-orbitron font-bold text-[var(--text-primary)]">
                {hp} / {maxHp} PV
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
              <div
                className={`h-full transition-all ${hpFillClass(hpPct)}`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/75 p-2.5 space-y-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-secondary)] truncate">
                {armorDef.shortName}
              </span>
              <span className="sh-tabular font-orbitron font-bold text-sky-300 shrink-0">
                {integrity} / {maxIntegrity}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
              <div
                className="h-full bg-sky-400 transition-all"
                style={{ width: `${integrityPct}%` }}
              />
            </div>
            <div className="sh-tabular text-[11px] text-[var(--text-muted)]">
              Réduction {d100Armor.fixedReduction} · Absorption {d100Armor.absorptionPercent}%
            </div>
          </div>

          {/* Batterie masquée tant que l'énergie est illimitée (mécanique en sommeil). */}
          {maxEnergy > 0 && !isEnergyUnlimited() && (
            <div className="sm:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-slate-950/75 p-2.5 space-y-1.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-secondary)]">Batterie dorsale</span>
                <span className="sh-tabular font-orbitron font-bold text-cyan-300">
                  {energy} / {maxEnergy} EN
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-cyan-400 transition-all"
                  style={{ width: `${energyPct}%` }}
                />
              </div>
            </div>
          )}
        </section>

        {/* Statuts actifs */}
        <section
          aria-label="Statuts actifs"
          className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/75 p-2.5 space-y-1.5 min-w-0"
        >
          <h3 className="font-orbitron text-[11px] font-bold uppercase tracking-wider text-amber-300">
            Statuts actifs
          </h3>
          {activeStatuses.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {activeStatuses.map((badge) => (
                <span
                  key={badge.key}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-[var(--border-default)] text-[var(--text-primary)]"
                >
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: badge.color }}
                  />
                  <span className="font-semibold">{badge.label}</span>
                  {badge.remainingTurns !== null && badge.remainingTurns > 0 && (
                    <span className="sh-tabular text-[11px] text-[var(--text-muted)]">
                      ({badge.remainingTurns} t)
                    </span>
                  )}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[var(--text-muted)]">Aucun statut critique actif.</p>
          )}
        </section>

        {/* Armement équipé */}
        <section
          aria-label="Armement équipé"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2"
        >
          <div className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/75 p-2.5 space-y-1 min-w-0">
            <div className="font-orbitron text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              Tir
            </div>
            {rangedDef && rangedPair ? (
              <>
                <div className="font-semibold text-[var(--text-primary)] break-words">
                  {rangedDef.name}
                </div>
                <div className="sh-tabular text-[11px] text-[var(--text-secondary)]">
                  {rangedPair.ammo.minDamage}–{rangedPair.ammo.maxDamage} PV
                  {rangedPair.launcher.burstCount > 1
                    ? ` ×${rangedPair.launcher.burstCount}`
                    : ''}{' '}
                  · {weaponRangeLabel(rangedDef.id)}
                </div>
                <div className="sh-tabular text-[11px] text-cyan-200">
                  Touche nominale {precisionSummary.rangedHitChance ?? '—'} % (+
                  {precisionSummary.salvagerBonus} % Ferrailleur
                  {precisionSummary.armorStabilizerBonus > 0
                    ? ` · +${precisionSummary.armorStabilizerBonus} % ${armorDef.shortName}`
                    : ''}
                  )
                </div>
                <div className="sh-tabular text-[11px] text-[var(--text-muted)]">
                  {rangedDef.ammo === null
                    ? 'Munitions illimitées'
                    : `Munitions : ${salvager.ammo} / ${rangedDef.ammo}`}
                </div>
                {isAutoMoveFireWeapon(rangedDef.id) && (
                  <div className="text-[11px] font-semibold text-amber-300">
                    Arme lourde · Tir auto en avançant (1 tir/case, 0 PA, ×{RULES.moveAndShoot.accuracyMultiplier} préc.)
                  </div>
                )}
              </>
            ) : (
              <div className="text-[var(--text-muted)]">Aucune arme à distance (corps-à-corps)</div>
            )}
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/75 p-2.5 space-y-1 min-w-0">
            <div className="font-orbitron text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Corps-à-corps
            </div>
            <div className="font-semibold text-[var(--text-primary)] break-words">
              {meleeWeapon.name}
            </div>
            <div className="sh-tabular text-[11px] text-[var(--text-secondary)]">
              {meleeWeapon.minDamage}–{meleeWeapon.maxDamage} PV · Crit {meleeWeapon.critChance}%
            </div>
            <div className="sh-tabular text-[11px] text-amber-200">
              Touche nominale {precisionSummary.meleeHitChance} % (+{precisionSummary.salvagerBonus}{' '}
              % Ferrailleur)
            </div>
            <div className="sh-tabular text-[11px] text-[var(--text-muted)]">
              Parade +{meleeWeapon.parryBonus}%
              {salvager.guard ? ' (Garde active)' : ''}
            </div>
          </div>
        </section>

        {/* Butin récupéré (transporté jusqu'à l'extraction) */}
        {(salvager.carriedLoot?.length ?? 0) > 0 && (
          <section
            aria-label="Butin transporté"
            className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-2.5 space-y-1.5 min-w-0"
          >
            <h3 className="font-orbitron text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              Butin transporté ({salvager.carriedLoot!.length})
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {salvager.carriedLoot!.map((item) => {
                const def = LOOT_CATALOG[item.kind];
                return (
                  <span
                    key={item.id}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-900 border border-emerald-500/50 text-emerald-100"
                  >
                    <span style={{ color: def.accentColor }}>◆</span>
                    <span className="font-semibold">{def.name}</span>
                    <span className={`text-[11px] font-bold ${RARITY_DEFS[getLootRarity(item)].textClass}`}>
                      {RARITY_DEFS[getLootRarity(item)].label}
                    </span>
                    <span className="sh-tabular text-[11px] text-amber-300">+{item.value} ¤</span>
                  </span>
                );
              })}
            </div>
          </section>
        )}

        {/* Aperçu d100 en contexte si une cible est engagée ou en ligne de vue */}
        {contextualPreview && (
          <section aria-label="Aperçu tactique d100" className="min-w-0">
            <D100TargetPreview info={contextualPreview} />
          </section>
        )}
      </div>
    </ModalDialog>
  );
}
