import { useState, type CSSProperties } from 'react';
import { ARMOR_LIMITS, armorCount, isConsumableArmor, type ArmorStock } from '../../economy/armors';
import { KIT_LIMITS, getKitDef, isConsumableKit, kitCount, type KitStock } from '../../economy/kits';
import type { ProgressionData } from '../../domain/progression';
import {
  ARMOR_CATALOG,
  ARMOR_ORDER,
  getArmorIncompatibilityReason,
  getMinArmorForLoadout,
  isLoadoutCompatibleWithArmor,
} from '../../game/armors';
import {
  formatAffinityEffect,
  getIndividualAffinity,
  type Individual,
  type SquadIndividualsState,
} from '../../game/individuals';
import { SQUAD_SLOTS } from '../../game/missions';
import type { WeaponFinishDef } from '../../game/shop';
import { LOADOUT_CATALOG, LOADOUT_ORDER } from '../../game/squad';
import type { ArmorId, LoadoutId } from '../../game/types';
import { describeLoadoutUnlockRequirement, getRoleUnlockRule, isLoadoutUnlocked } from '../../game/unlocks';
import type { ConsortiumPreset, PaintPalette } from '../../paint/palette';
import { ROLE_WEAPON_ACCENT } from '../../utils/uxHelpers';
import { ActionButton } from '../ActionButton';
import { RoleWeaponIcon } from '../RoleWeaponIcon';
import { ArmorDetailModal } from './ArmorDetailModal';
import { WeaponDetailModal } from './WeaponDetailModal';
import { getArmorPreviewUri, getLoadoutCardBadges } from './equipmentStats';

export interface SquadArmorySectionProps {
  salvagerCode: string;
  salvagerName: string;
  activeLoadoutId: LoadoutId;
  activeArmorId: ArmorId;
  activeIndividual: Individual | null | undefined;
  individualsState: SquadIndividualsState;
  progression: ProgressionData;
  purchasedLoadouts: readonly LoadoutId[];
  completedLevels: number;
  mandatoryIds: ReadonlySet<LoadoutId>;
  kitStock: KitStock;
  kitsEnforced: boolean;
  armorStock: ArmorStock;
  armorsEnforced: boolean;
  availableConsortiums: readonly ConsortiumPreset[];
  availableWeaponFinishes: readonly WeaponFinishDef[];
  activeConsortium: ConsortiumPreset | null;
  showConsortiumOptions: boolean;
  onToggleConsortiumOptions: () => void;
  onEquipArmor: (armorId: ArmorId) => void;
  onEquipLoadout: (loadoutId: LoadoutId, overrideArmorId?: ArmorId) => void;
  onOpenArmorShop: () => void;
  onOpenShop: () => void;
  onApplyConsortium: (palette: Readonly<PaintPalette>) => void;
  onApplyWeaponFinish: (finish: WeaponFinishDef) => void;
  onApplyPaletteToSquad: () => void;
  onResetCurrentPaint: () => void;
}

export function SquadArmorySection({
  salvagerCode,
  salvagerName,
  activeLoadoutId,
  activeArmorId,
  activeIndividual,
  individualsState,
  progression,
  purchasedLoadouts,
  completedLevels,
  mandatoryIds,
  kitStock,
  kitsEnforced,
  armorStock,
  armorsEnforced,
  availableConsortiums,
  availableWeaponFinishes,
  activeConsortium,
  showConsortiumOptions,
  onToggleConsortiumOptions,
  onEquipArmor,
  onEquipLoadout,
  onOpenArmorShop,
  onOpenShop,
  onApplyConsortium,
  onApplyWeaponFinish,
  onApplyPaletteToSquad,
  onResetCurrentPaint,
}: SquadArmorySectionProps) {
  const [detailArmorId, setDetailArmorId] = useState<ArmorId | null>(null);
  const [detailLoadoutId, setDetailLoadoutId] = useState<LoadoutId | null>(null);

  const activeArmorDef = ARMOR_CATALOG[activeArmorId];

  // Données de la modale armure ouverte
  const detailArmorDef = detailArmorId ? ARMOR_CATALOG[detailArmorId] : null;
  const detailArmorStock = detailArmorId ? armorCount(armorStock, detailArmorId) : 0;
  const detailArmorEquipped = detailArmorId === activeArmorId;
  const detailArmorWillResetWeapon =
    detailArmorId !== null && !isLoadoutCompatibleWithArmor(activeLoadoutId, detailArmorId);

  // Données de la modale arme ouverte
  const detailMeta = detailLoadoutId ? LOADOUT_CATALOG[detailLoadoutId] : null;
  const detailUnlocked = detailLoadoutId
    ? isLoadoutUnlocked(detailLoadoutId, progression, purchasedLoadouts)
    : false;
  const detailMandatory = detailLoadoutId ? mandatoryIds.has(detailLoadoutId) : false;
  const detailArmorIncompat = detailLoadoutId
    ? getArmorIncompatibilityReason(detailLoadoutId, activeArmorId)
    : null;
  const detailMinArmor = detailLoadoutId ? ARMOR_CATALOG[getMinArmorForLoadout(detailLoadoutId)] : null;
  const detailCanEquipDirectly =
    detailLoadoutId !== null &&
    (detailUnlocked || detailMandatory) &&
    detailArmorIncompat === null;
  const detailIsEquipped = detailLoadoutId === activeLoadoutId;

  const squadAffinities = SQUAD_SLOTS.map((s) => ({
    code: s.code,
    name: s.name,
    individual: individualsState.assignedByCode[s.code],
  }));

  return (
    <div className="space-y-4">
      {/* 4A. Armures & Servomoteurs */}
      <section aria-label="Armurerie des châssis et armures" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-xs sm:text-sm font-orbitron font-bold text-[var(--amber-300)] uppercase tracking-wider">
              3. Armurerie de {salvagerName} — Châssis
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Touchez une armure pour consulter ses statistiques et l’équiper.
            </p>
          </div>
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={onOpenArmorShop}
            className="font-orbitron"
          >
            🛡️ Boutique d&apos;Armures
          </ActionButton>
        </div>

        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-2"
          aria-label="Catégories d'armure"
        >
          {ARMOR_ORDER.map((aid) => {
            const def = ARMOR_CATALOG[aid];
            const selected = aid === activeArmorId;
            const stockQty = armorCount(armorStock, aid);
            const isFree = def.price === 0;
            return (
              <button
                key={aid}
                type="button"
                data-armor-card={aid}
                aria-pressed={selected}
                onClick={() => setDetailArmorId(aid)}
                className={`sh-menu-card min-h-[68px] p-3 rounded-xl border text-left cursor-pointer flex items-center gap-3 transition ${
                  selected
                    ? 'bg-cyan-950/75 border-cyan-400 shadow'
                    : 'bg-slate-900/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="w-12 h-12 rounded-lg bg-slate-950 border border-slate-700 shrink-0 flex items-center justify-center p-1 overflow-hidden">
                  <img
                    src={getArmorPreviewUri(aid)}
                    alt=""
                    aria-hidden="true"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-orbitron text-xs sm:text-sm font-bold text-white leading-tight break-words">
                      {def.icon} {def.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-bold shrink-0 sh-tabular ${
                        selected
                          ? 'bg-cyan-900 border-cyan-300 text-white'
                          : isFree
                            ? 'bg-emerald-950 border-emerald-500/70 text-emerald-200'
                            : !armorsEnforced || stockQty > 0
                              ? 'bg-cyan-950 border-cyan-500/70 text-cyan-200'
                              : 'bg-orange-950 border-orange-500/70 text-orange-200'
                      }`}
                    >
                      {selected ? 'Équipée' : isFree ? 'Illimité' : `Stock ×${stockQty}`}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                    <span className="px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-700">
                      ⚡ {def.ap} PA
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-700">
                      ⚙ {def.servoLabel}
                    </span>
                    {def.meleeBonus > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-950/75 border border-amber-600/60 text-amber-200">
                        +{def.meleeBonus} Mêlée
                      </span>
                    )}
                    {def.defenseDiceMod < 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-950/75 border border-cyan-600/60 text-cyan-200">
                        {def.defenseDiceMod} dé ennemi
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {armorsEnforced && isConsumableArmor(activeArmorId) && armorCount(armorStock, activeArmorId) === 0 && (
          <div className="p-3 rounded-xl bg-orange-950/75 border border-orange-500/65 text-xs text-orange-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              ⚠️ Aucun châssis <strong>{activeArmorDef.shortName}</strong> en stock : ce
              Ferrailleur sera déployé en Scaphandre Standard (sauf prêt de contrat).
            </span>
            <ActionButton variant="valider" size="sm" onClick={onOpenArmorShop} className="shrink-0">
              Acheter au Comptoir
            </ActionButton>
          </div>
        )}
      </section>

      {/* 4B. Armement / Rôles */}
      <section aria-label="Armurerie des armes et rôles" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-xs sm:text-sm font-orbitron font-bold text-[var(--amber-300)] uppercase tracking-wider">
              Armement de {salvagerName}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Touchez une carte pour voir les statistiques complètes, l’affinité et équiper.
            </p>
          </div>
        </div>

        <div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2"
          aria-label="Rôles et armements"
        >
          {LOADOUT_ORDER.map((id, idx) => {
            const meta = LOADOUT_CATALOG[id];
            const rule = getRoleUnlockRule(id);
            const unlocked = isLoadoutUnlocked(id, progression, purchasedLoadouts);
            const armorCompatible = isLoadoutCompatibleWithArmor(id, activeArmorId);
            const reqArmor = ARMOR_CATALOG[getMinArmorForLoadout(id)];
            const equipped = id === activeLoadoutId;
            const isMandatory = mandatoryIds.has(id);
            const badges = getLoadoutCardBadges(id);
            const aff = getIndividualAffinity(activeIndividual, id);
            const affPositive = aff ? aff.rangedHitMod > 0 || aff.meleeMod > 0 : false;

            return (
              <button
                key={id}
                type="button"
                data-weapon-card={id}
                aria-pressed={equipped}
                onClick={() => setDetailLoadoutId(id)}
                style={{ '--stagger-index': idx } as CSSProperties}
                className={`sh-stagger-item sh-menu-card min-h-[76px] p-3 rounded-xl border text-left cursor-pointer flex flex-col justify-between gap-2 ${
                  equipped
                    ? 'bg-amber-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                    : unlocked && armorCompatible
                      ? 'bg-slate-900/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                      : 'bg-slate-900/60 border-[var(--border-subtle)] opacity-85 hover:opacity-100'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`w-9 h-9 rounded-lg border border-[var(--border-default)] bg-slate-950 flex items-center justify-center shrink-0 ${ROLE_WEAPON_ACCENT[id]}`}
                    >
                      <RoleWeaponIcon loadout={id} className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] leading-tight break-words">
                        {!unlocked ? '🔒 ' : !armorCompatible ? '⚙ ' : ''}
                        {meta.roleLabel}
                      </div>
                      <div className="text-xs text-[var(--amber-300)] font-semibold leading-snug break-words">
                        {meta.weaponLabel}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    {equipped ? (
                      <span className="px-2 py-0.5 rounded bg-amber-900 border border-amber-300 text-[11px] font-bold text-white">
                        Équipé
                      </span>
                    ) : !armorCompatible && unlocked ? (
                      <span className="px-2 py-0.5 rounded bg-amber-950/90 border border-amber-500/70 text-[10px] font-bold text-amber-200">
                        {reqArmor.shortName} req.
                      </span>
                    ) : !unlocked && isMandatory ? (
                      <span className="px-2 py-0.5 rounded bg-orange-950 border border-orange-500/80 text-[10px] font-bold text-orange-200 uppercase">
                        Prêt
                      </span>
                    ) : !unlocked ? (
                      <span className="px-2 py-0.5 rounded bg-slate-950 border border-[var(--border-default)] text-[10px] font-bold text-amber-300 sh-tabular">
                        {rule.shortRequirement}
                      </span>
                    ) : isMandatory ? (
                      <span className="px-2 py-0.5 rounded bg-orange-950 border border-orange-500/80 text-[10px] font-bold text-orange-200 uppercase">
                        Requis
                      </span>
                    ) : kitsEnforced && isConsumableKit(id) ? (
                      <span
                        aria-label={`${kitCount(kitStock, id)} dotation(s) en stock`}
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold sh-tabular ${
                          kitCount(kitStock, id) > 0
                            ? 'bg-cyan-950 border-cyan-500/70 text-cyan-200'
                            : 'bg-orange-950 border-orange-500/70 text-orange-200'
                        }`}
                      >
                        Stock ×{kitCount(kitStock, id)}
                      </span>
                    ) : null}

                    {aff && (
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-bold sh-tabular ${
                          affPositive
                            ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200'
                            : 'bg-orange-950/80 border-orange-500/60 text-orange-200'
                        }`}
                      >
                        {formatAffinityEffect(aff)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                  {badges.map((badge) => (
                    <span
                      key={badge}
                      className="px-1.5 py-0.5 rounded bg-slate-950/85 border border-slate-800 sh-tabular"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. Livrée Consortium (optionnel, dépliable) */}
      <section
        aria-label="Choix de la livrée Consortium (optionnel)"
        className="rounded-xl bg-slate-900/75 border border-[var(--border-default)] overflow-hidden"
      >
        <button
          type="button"
          aria-expanded={showConsortiumOptions}
          aria-controls="squad-consortium-options-panel"
          onClick={onToggleConsortiumOptions}
          className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left bg-slate-900 hover:bg-slate-800/90 cursor-pointer transition"
        >
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span aria-hidden="true" className="text-base leading-none">
              🎨
            </span>
            <span className="font-orbitron text-xs font-bold text-[var(--amber-300)] tracking-wide">
              LIVRÉE CONSORTIUM (OPTIONNEL)
            </span>
            <span className="text-xs text-[var(--text-muted)] sh-tabular">
              {activeConsortium ? `${activeConsortium.name} · ` : ''}
              {availableConsortiums.length} disponibles
            </span>
          </div>
          <span className="text-xs font-bold text-[var(--text-secondary)] shrink-0">
            {showConsortiumOptions ? '▾ Masquer' : '▸ Choisir Livrée'}
          </span>
        </button>

        {showConsortiumOptions && (
          <div
            id="squad-consortium-options-panel"
            className="p-3 border-t border-[var(--border-subtle)] space-y-3"
          >
            <div
              className="grid grid-cols-1 sm:grid-cols-2 gap-2"
              role="radiogroup"
              aria-label="Consortiums de Salvage"
            >
              {availableConsortiums.map((preset) => {
                const isCurrent = activeConsortium?.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={isCurrent}
                    onClick={() => onApplyConsortium(preset.palette)}
                    className={`min-h-[48px] px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-left cursor-pointer transition ${
                      isCurrent
                        ? 'bg-amber-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                        : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-5 h-5 rounded-full border-2 shrink-0 shadow-xs"
                        style={{
                          backgroundColor: preset.swatch,
                          borderColor: preset.accent,
                        }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--text-primary)] break-words">
                          {preset.name}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] break-words">
                          {preset.subtitle}
                        </div>
                      </div>
                    </div>
                    {isCurrent && (
                      <span className="text-xs font-bold text-[var(--amber-300)] shrink-0">
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {availableWeaponFinishes.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                <div className="text-xs font-orbitron font-bold text-[var(--amber-200)] uppercase">
                  ✨ Finitions d&apos;armes acquises
                </div>
                <div className="flex flex-wrap gap-2">
                  {availableWeaponFinishes.map((finish) => (
                    <ActionButton
                      key={finish.id}
                      variant="deplacement"
                      size="sm"
                      onClick={() => onApplyWeaponFinish(finish)}
                    >
                      <span
                        aria-hidden="true"
                        className="w-3 h-3 rounded-full border shrink-0"
                        style={{ backgroundColor: finish.swatch, borderColor: finish.accent }}
                      />
                      <span>{finish.name}</span>
                    </ActionButton>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <ActionButton variant="deplacement" size="sm" onClick={onApplyPaletteToSquad}>
                Appliquer cette livrée aux 5 Ferrailleurs
              </ActionButton>
              <ActionButton variant="neutre" size="sm" onClick={onResetCurrentPaint}>
                Rétablir {salvagerCode}
              </ActionButton>
            </div>
          </div>
        )}
      </section>

      {/* Modale détail Armure (contexte Escouade) */}
      <ArmorDetailModal
        open={detailArmorId !== null}
        armorId={detailArmorId}
        onClose={() => setDetailArmorId(null)}
        previewUrl={detailArmorId ? getArmorPreviewUri(detailArmorId) : undefined}
        statusBadge={
          detailArmorId
            ? {
                label: detailArmorEquipped
                  ? 'Équipée'
                  : detailArmorDef?.price === 0
                    ? 'Illimité'
                    : `Stock ×${detailArmorStock}`,
                className: detailArmorEquipped
                  ? 'bg-cyan-900 border-cyan-300 text-white'
                  : 'bg-slate-900 border-slate-700 text-slate-200',
              }
            : null
        }
        stockInfo={
          detailArmorDef
            ? {
                isFree: detailArmorDef.price === 0,
                owned: detailArmorStock,
                maxStock: ARMOR_LIMITS.maxStockPerArmor,
                enforced: armorsEnforced,
              }
            : null
        }
        priceInfo={
          detailArmorDef
            ? {
                price: detailArmorDef.price,
                requiredLevels: detailArmorDef.requiredLevels,
                completedLevels,
              }
            : null
        }
        alertBanner={
          detailArmorWillResetWeapon && detailArmorDef
            ? {
                tone: 'warn',
                text: `L’arme actuelle (${LOADOUT_CATALOG[activeLoadoutId].weaponLabel}) nécessite des servomoteurs plus puissants : équiper ${detailArmorDef.shortName} repassera ${salvagerName} au Rivetier Lourd.`,
              }
            : null
        }
        footer={
          detailArmorId && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              {armorsEnforced && isConsumableArmor(detailArmorId) && detailArmorStock === 0 && (
                <ActionButton
                  variant="neutre"
                  size="md"
                  onClick={() => {
                    setDetailArmorId(null);
                    onOpenArmorShop();
                  }}
                >
                  🛒 Acheter au Comptoir
                </ActionButton>
              )}
              <ActionButton
                variant={detailArmorEquipped ? 'neutre' : 'valider'}
                size="lg"
                disabled={detailArmorEquipped}
                onClick={() => {
                  onEquipArmor(detailArmorId);
                  setDetailArmorId(null);
                }}
                className="font-orbitron flex-1"
              >
                {detailArmorEquipped
                  ? `✓ Déjà équipée sur ${salvagerName}`
                  : `Équiper sur ${salvagerName}`}
              </ActionButton>
            </div>
          )
        }
      />

      {/* Modale détail Arme (contexte Escouade) */}
      <WeaponDetailModal
        open={detailLoadoutId !== null}
        loadoutId={detailLoadoutId}
        onClose={() => setDetailLoadoutId(null)}
        statusBadge={
          detailLoadoutId
            ? {
                label: detailIsEquipped
                  ? 'Équipé'
                  : detailUnlocked
                    ? 'Certifié'
                    : detailMandatory
                      ? 'Prêt contrat'
                      : 'Verrouillé',
                className: detailIsEquipped
                  ? 'bg-amber-900 border-amber-300 text-white'
                  : detailUnlocked
                    ? 'bg-cyan-950 border-cyan-500/70 text-cyan-200'
                    : 'bg-amber-950 border-amber-500/80 text-amber-200',
              }
            : null
        }
        activeMember={{
          code: salvagerCode,
          name: salvagerName,
          individual: activeIndividual,
          armorId: activeArmorId,
        }}
        squadAffinities={squadAffinities}
        unlockInfo={
          detailLoadoutId
            ? {
                unlocked: detailUnlocked,
                requirementText: describeLoadoutUnlockRequirement(
                  detailLoadoutId,
                  progression,
                  purchasedLoadouts,
                ),
                isMandatoryLoan: !detailUnlocked && detailMandatory,
              }
            : null
        }
        stockInfo={
          detailLoadoutId
            ? {
                enforced: kitsEnforced,
                stock: kitCount(kitStock, detailLoadoutId),
                maxStock: KIT_LIMITS.maxStockPerKit,
                isConsumable: isConsumableKit(detailLoadoutId),
                unitPrice: getKitDef(detailLoadoutId)?.price,
              }
            : null
        }
        alertBanner={
          detailArmorIncompat
            ? {
                tone: 'warn',
                text: `${detailArmorIncompat} (Armure actuelle : ${activeArmorDef.shortName}).`,
              }
            : null
        }
        footer={
          detailLoadoutId && detailMeta && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              {!detailUnlocked && !detailMandatory ? (
                <>
                  <ActionButton
                    variant="valider"
                    size="lg"
                    onClick={() => {
                      setDetailLoadoutId(null);
                      onOpenShop();
                    }}
                    className="font-orbitron flex-1"
                  >
                    🛒 Débloquer au Comptoir
                  </ActionButton>
                </>
              ) : detailArmorIncompat && detailMinArmor ? (
                <>
                  <ActionButton
                    variant="neutre"
                    size="md"
                    disabled
                    ariaDisabled
                    className="flex-1"
                  >
                    Requiert {detailMinArmor.shortName}
                  </ActionButton>
                  <ActionButton
                    variant="valider"
                    size="lg"
                    onClick={() => {
                      onEquipLoadout(detailLoadoutId, detailMinArmor.id);
                      setDetailLoadoutId(null);
                    }}
                    className="font-orbitron flex-1"
                  >
                    Passer en {detailMinArmor.shortName} et équiper
                  </ActionButton>
                </>
              ) : (
                <ActionButton
                  variant={detailIsEquipped ? 'neutre' : 'valider'}
                  size="lg"
                  disabled={detailIsEquipped || !detailCanEquipDirectly}
                  onClick={() => {
                    onEquipLoadout(detailLoadoutId);
                    setDetailLoadoutId(null);
                  }}
                  className="font-orbitron flex-1"
                >
                  {detailIsEquipped
                    ? `✓ Déjà équipé sur ${salvagerName}`
                    : detailMandatory && !detailUnlocked
                      ? `Équiper en prêt sur ${salvagerName}`
                      : `Équiper sur ${salvagerName}`}
                </ActionButton>
              )}
            </div>
          )
        }
      />
    </div>
  );
}
