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
import { LOADOUT_CATALOG, LOADOUT_ORDER } from '../../game/squad';
import type { ArmorId, LoadoutId } from '../../game/types';
import {
  describeLoadoutUnlockRequirement,
  getRoleUnlockRule,
  isLoadoutUnlocked,
} from '../../game/unlocks';
import type { ConsortiumPreset } from '../../paint/palette';
import { resolveDirectArmorEquip, resolveDirectWeaponEquip } from './squadUx';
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
  activeConsortium: ConsortiumPreset | null;
  showArmors?: boolean;
  /** Ouvre l'Atelier, où se choisissent les livrées et finitions par Ferrailleur. */
  onOpenWorkshop: () => void;
  onEquipArmor: (armorId: ArmorId) => void;
  onEquipLoadout: (loadoutId: LoadoutId, overrideArmorId?: ArmorId) => void;
  onOpenArmorShop: () => void;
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
  activeConsortium,
  showArmors = true,
  onOpenWorkshop,
  onEquipArmor,
  onEquipLoadout,
  onOpenArmorShop,
}: SquadArmorySectionProps) {
  const [detailArmorId, setDetailArmorId] = useState<ArmorId | null>(null);
  const [detailLoadoutId, setDetailLoadoutId] = useState<LoadoutId | null>(null);
  const [inlineNotice, setInlineNotice] = useState<{
    text: string;
    tone: 'info' | 'warn';
  } | null>(null);

  const activeArmorDef = ARMOR_CATALOG[activeArmorId];

  // Données de la modale armure (optionnelle, sur clic du bouton ⓘ uniquement)
  const detailArmorDef = detailArmorId ? ARMOR_CATALOG[detailArmorId] : null;
  const detailArmorStock = detailArmorId ? armorCount(armorStock, detailArmorId) : 0;
  const detailArmorEquipped = detailArmorId === activeArmorId;
  const detailArmorWillResetWeapon =
    detailArmorId !== null && !isLoadoutCompatibleWithArmor(activeLoadoutId, detailArmorId);

  // Données de la modale arme (optionnelle, sur clic du bouton ⓘ uniquement)
  const detailMeta = detailLoadoutId ? LOADOUT_CATALOG[detailLoadoutId] : null;
  const detailUnlocked = detailLoadoutId
    ? isLoadoutUnlocked(detailLoadoutId, progression, purchasedLoadouts)
    : false;
  const detailMandatory = detailLoadoutId ? mandatoryIds.has(detailLoadoutId) : false;
  const detailArmorIncompat = detailLoadoutId
    ? getArmorIncompatibilityReason(detailLoadoutId, activeArmorId)
    : null;
  const detailMinArmor = detailLoadoutId
    ? ARMOR_CATALOG[getMinArmorForLoadout(detailLoadoutId)]
    : null;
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

  const handleDirectArmorClick = (aid: ArmorId) => {
    if (aid === activeArmorId) {
      setInlineNotice(null);
      return;
    }
    const res = resolveDirectArmorEquip(aid, activeLoadoutId, salvagerName);
    onEquipArmor(res.armorId);
    setInlineNotice(res.notice ? { text: res.notice, tone: 'warn' } : null);
  };

  const handleDirectWeaponClick = (id: LoadoutId) => {
    const unlocked = isLoadoutUnlocked(id, progression, purchasedLoadouts);
    const isMandatory = mandatoryIds.has(id);
    const requirementText = describeLoadoutUnlockRequirement(id, progression, purchasedLoadouts);
    const res = resolveDirectWeaponEquip(
      id,
      activeArmorId,
      unlocked,
      isMandatory,
      salvagerName,
      requirementText,
    );
    if (!res.allowed) {
      setInlineNotice(res.notice ? { text: res.notice, tone: 'warn' } : null);
      return;
    }
    onEquipLoadout(res.loadoutId, res.overrideArmorId);
    setInlineNotice(res.notice ? { text: res.notice, tone: 'info' } : null);
  };

  return (
    <div className="space-y-3" data-direct-equip-armory="true">
      {inlineNotice && (
        <div
          role="status"
          aria-live="polite"
          className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
            inlineNotice.tone === 'warn'
              ? 'bg-amber-950/75 border-amber-500/70 text-amber-100'
              : 'bg-cyan-950/75 border-cyan-500/70 text-cyan-100'
          }`}
        >
          {inlineNotice.text}
        </div>
      )}

      {/* Armures & Servomoteurs — sélection directe 1 clic (débloqué au contrat #4) */}
      {showArmors && (
        <section aria-label="Armurerie des châssis et armures" className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-xs font-orbitron font-bold text-[var(--amber-300)] uppercase tracking-wider">
              3. Armurerie de {salvagerName} — Châssis
            </h2>
            <ActionButton
              variant="neutre"
              size="sm"
              onClick={onOpenArmorShop}
              className="font-orbitron"
            >
              🛡️ Acheter
            </ActionButton>
          </div>

          <div
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-1.5"
            aria-label="Catégories d'armure"
          >
            {ARMOR_ORDER.map((aid) => {
              const def = ARMOR_CATALOG[aid];
              const selected = aid === activeArmorId;
              const stockQty = armorCount(armorStock, aid);
              const isFree = def.price === 0;
              return (
                <div
                  key={aid}
                  className={`rounded-xl border transition flex items-stretch ${
                    selected
                      ? 'bg-cyan-950/75 border-cyan-400 shadow'
                      : 'bg-slate-900/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <button
                    type="button"
                    data-armor-card={aid}
                    data-direct-equip="true"
                    aria-pressed={selected}
                    onClick={() => handleDirectArmorClick(aid)}
                    className="min-h-[58px] p-2 text-left cursor-pointer flex-1 min-w-0 flex items-center gap-2"
                  >
                    <div className="w-9 h-9 rounded-lg bg-slate-950 border border-slate-700 shrink-0 flex items-center justify-center p-0.5 overflow-hidden">
                      <img
                        src={getArmorPreviewUri(aid)}
                        alt=""
                        aria-hidden="true"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-1 flex-wrap">
                        <span className="font-orbitron text-xs font-bold text-white leading-tight break-words">
                          {def.icon} {def.shortName}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 sh-tabular ${
                            selected
                              ? 'bg-cyan-900 border-cyan-300 text-white'
                              : isFree
                                ? 'bg-emerald-950 border-emerald-500/70 text-emerald-200'
                                : !armorsEnforced || stockQty > 0
                                  ? 'bg-cyan-950 border-cyan-500/70 text-cyan-200'
                                  : 'bg-orange-950 border-orange-500/70 text-orange-200'
                          }`}
                        >
                          {selected ? 'Équipée' : isFree ? 'Libre' : `×${stockQty}`}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                        <span>⚡ {def.ap} PA</span>
                        <span className="text-emerald-200" title={def.stabilizerReason}>
                          🎯 +{def.stabilizerBonus}% Préc.
                        </span>
                        {def.meleeBonus > 0 && (
                          <span className="text-amber-200">+{def.meleeBonus} Mêl.</span>
                        )}
                        {def.defenseDiceMod < 0 && (
                          <span className="text-cyan-200">{def.defenseDiceMod} dé</span>
                        )}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Détails de l'armure ${def.name}`}
                    onClick={() => setDetailArmorId(aid)}
                    className="min-w-[44px] min-h-[44px] px-2 border-l border-[var(--border-subtle)] text-xs font-bold text-[var(--text-muted)] hover:text-cyan-200 hover:bg-slate-800/60 rounded-r-xl cursor-pointer shrink-0 flex items-center justify-center"
                  >
                    ⓘ
                  </button>
                </div>
              );
            })}
          </div>

          {armorsEnforced &&
            isConsumableArmor(activeArmorId) &&
            armorCount(armorStock, activeArmorId) === 0 && (
              <div className="px-2.5 py-2 rounded-lg bg-orange-950/75 border border-orange-500/65 text-xs text-orange-100 flex flex-wrap items-center justify-between gap-2">
                <span>
                  ⚠️ Aucun châssis <strong>{activeArmorDef.shortName}</strong> en stock :
                  déploiement en Scaphandre Standard (sauf prêt de contrat).
                </span>
                <ActionButton
                  variant="valider"
                  size="sm"
                  onClick={onOpenArmorShop}
                  className="shrink-0"
                >
                  Acheter
                </ActionButton>
              </div>
            )}
        </section>
      )}

      {/* Armement / Rôles — équipement direct 1 clic (sans modale obligatoire) */}
      <section aria-label="Armurerie des armes et rôles" className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-xs font-orbitron font-bold text-[var(--amber-300)] uppercase tracking-wider">
            Armement de {salvagerName}
          </h2>
          <span className="text-[11px] text-[var(--text-muted)]">
            1 clic pour équiper · ⓘ pour la fiche complète
          </span>
        </div>

        <div
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-1.5"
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
            const locked = !unlocked && !isMandatory;

            return (
              <div
                key={id}
                style={{ '--stagger-index': idx } as CSSProperties}
                className={`sh-stagger-item rounded-xl border transition flex items-stretch ${
                  equipped
                    ? 'bg-amber-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                    : unlocked && armorCompatible
                      ? 'bg-slate-900/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                      : 'bg-slate-900/60 border-[var(--border-subtle)] opacity-85 hover:opacity-100'
                }`}
              >
                <button
                  type="button"
                  data-weapon-card={id}
                  data-direct-equip="true"
                  aria-pressed={equipped}
                  aria-disabled={locked || undefined}
                  onClick={() => handleDirectWeaponClick(id)}
                  className="min-h-[64px] p-2 text-left cursor-pointer flex-1 min-w-0 flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="flex items-start gap-2 min-w-0">
                      <span
                        aria-hidden="true"
                        className={`w-7 h-7 rounded-lg border border-[var(--border-default)] bg-slate-950 flex items-center justify-center shrink-0 ${ROLE_WEAPON_ACCENT[id]}`}
                      >
                        <RoleWeaponIcon loadout={id} className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-orbitron text-xs font-bold text-[var(--text-primary)] leading-tight break-words">
                          {locked ? '🔒 ' : !armorCompatible ? '⚙ ' : ''}
                          {meta.roleLabel}
                        </div>
                        <div className="text-[11px] text-[var(--amber-300)] font-semibold leading-snug break-words">
                          {meta.weaponLabel}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-0.5 shrink-0">
                      {equipped ? (
                        <span className="px-1.5 py-0.5 rounded bg-amber-900 border border-amber-300 text-[10px] font-bold text-white">
                          Équipé
                        </span>
                      ) : !armorCompatible && unlocked ? (
                        <span className="px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-500/70 text-[10px] font-bold text-amber-200">
                          {reqArmor.shortName}
                        </span>
                      ) : !unlocked && isMandatory ? (
                        <span className="px-1.5 py-0.5 rounded bg-orange-950 border border-orange-500/80 text-[10px] font-bold text-orange-200 uppercase">
                          Prêt
                        </span>
                      ) : !unlocked ? (
                        <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-[var(--border-default)] text-[10px] font-bold text-amber-300 sh-tabular">
                          {rule.shortRequirement}
                        </span>
                      ) : isMandatory ? (
                        <span className="px-1.5 py-0.5 rounded bg-orange-950 border border-orange-500/80 text-[10px] font-bold text-orange-200 uppercase">
                          Requis
                        </span>
                      ) : kitsEnforced && isConsumableKit(id) ? (
                        <span
                          aria-label={`${kitCount(kitStock, id)} dotation(s) en stock`}
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold sh-tabular ${
                            kitCount(kitStock, id) > 0
                              ? 'bg-cyan-950 border-cyan-500/70 text-cyan-200'
                              : 'bg-orange-950 border-orange-500/70 text-orange-200'
                          }`}
                        >
                          ×{kitCount(kitStock, id)}
                        </span>
                      ) : null}

                      {aff && (
                        <span
                          className={`px-1 py-0.5 rounded border text-[10px] font-bold sh-tabular ${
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

                  <div className="flex flex-wrap gap-1 text-[10px] font-semibold text-[var(--text-secondary)]">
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
                <button
                  type="button"
                  aria-label={`Détails de ${meta.weaponLabel}`}
                  onClick={() => setDetailLoadoutId(id)}
                  className="min-w-[44px] min-h-[44px] px-2 border-l border-[var(--border-subtle)] text-xs font-bold text-[var(--text-muted)] hover:text-cyan-200 hover:bg-slate-800/60 rounded-r-xl cursor-pointer shrink-0 flex items-center justify-center"
                >
                  ⓘ
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Lien discret vers l'Atelier */}
      <div className="px-2.5 py-1.5 rounded-xl bg-slate-950/80 border border-[var(--border-default)] flex items-center justify-between gap-2 text-xs">
        <span className="text-[var(--text-secondary)] min-w-0">
          🎨 Livrée de {salvagerName} :{' '}
          <strong className="text-[var(--text-primary)]">
            {activeConsortium?.name ?? 'personnalisée'}
          </strong>
        </span>
        <ActionButton variant="neutre" size="sm" onClick={onOpenWorkshop} className="shrink-0">
          Atelier →
        </ActionButton>
      </div>

      {/* Modale détail Armure (uniquement sur demande via ⓘ) */}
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
                  🛒 Acheter une armure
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

      {/* Modale détail Arme (uniquement sur demande via ⓘ) */}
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
          detailLoadoutId &&
          detailMeta && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              {!detailUnlocked && !detailMandatory ? (
                <ActionButton
                  variant="neutre"
                  size="lg"
                  disabled
                  ariaDisabled
                  className="font-orbitron flex-1"
                >
                  🔒 Verrouillé (contrats requis)
                </ActionButton>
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
