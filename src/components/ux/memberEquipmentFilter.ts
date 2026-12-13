import type { ProgressionData } from '../../domain/progression';
import {
  ARMOR_LIMITS,
  armorCount,
  isConsumableArmor,
  type ArmorStock,
} from '../../economy/armors';
import {
  KIT_LIMITS,
  isConsumableKit,
  kitCount,
  type KitStock,
} from '../../economy/kits';
import { getEquipmentUnlockState } from '../../economy/unlockState';
import {
  ARMOR_CATALOG,
  ARMOR_ORDER,
  getMinArmorForLoadout,
  isLoadoutCompatibleWithArmor,
} from '../../game/armors';
import {
  formatAffinityEffect,
  getIndividualAffinity,
  type Individual,
} from '../../game/individuals';
import { CURRENCY_SYMBOL } from '../../game/shop';
import { LOADOUT_CATALOG, LOADOUT_ORDER } from '../../game/squad';
import type { ArmorId, LoadoutId } from '../../game/types';
import { getArmorPreviewUri, getLoadoutCardBadges } from './equipmentStats';

export interface MemberWeaponOption {
  loadoutId: LoadoutId;
  roleLabel: string;
  weaponLabel: string;
  shortLabel: string;
  icon: string;
  accentClass: string;
  mechanicSummary: string;
  effectBadges: readonly string[];
  affinityLabel: string | null;
  affinityPositive: boolean;
  affinityNegative: boolean;
  equipped: boolean;
  isConsumable: boolean;
  isMandatoryLoan: boolean;
  stock: number;
  unitPrice: number;
  costLabel: string;
  needsPurchase: boolean;
  canBuyNow: boolean;
  purchaseBlockReason: string | null;
  unlockRequirementText: string | null;
  /** Si une arme obligatoire nécessite un châssis plus lourd, l'équipe automatiquement. */
  autoUpgradeArmorId?: ArmorId;
}

export interface FilteredMemberWeaponsResult {
  items: MemberWeaponOption[];
  hiddenIncompatibleCount: number;
  hiddenLockedCount: number;
  hiddenUnaffordableCount: number;
}

export interface FilterMemberWeaponsInput {
  memberArmorId: ArmorId;
  currentLoadoutId: LoadoutId;
  individual: Individual | null | undefined;
  progression: ProgressionData;
  purchasedLoadouts?: readonly LoadoutId[];
  mandatoryIds: ReadonlySet<LoadoutId>;
  kitStock: KitStock;
  kitsEnforced: boolean;
  balance: number;
  canTransact: boolean;
  transactBlockedReason?: string;
}

/**
 * Filtre les armes disponibles pour UN Ferrailleur précis :
 * ne retourne que les armes compatibles avec son châssis, débloquées (ou prêt obligatoire)
 * et abordables (gratuites, déjà en stock ou achetables avec le solde courant).
 */
export function getFilteredMemberWeapons(
  input: FilterMemberWeaponsInput,
): FilteredMemberWeaponsResult {
  const {
    memberArmorId,
    currentLoadoutId,
    individual,
    progression,
    mandatoryIds,
    kitStock,
    kitsEnforced,
    balance,
    canTransact,
    transactBlockedReason,
  } = input;

  const items: MemberWeaponOption[] = [];
  let hiddenIncompatibleCount = 0;
  let hiddenLockedCount = 0;
  let hiddenUnaffordableCount = 0;

  for (const id of LOADOUT_ORDER) {
    const equipped = id === currentLoadoutId;
    const isMandatory = mandatoryIds.has(id);
    const unlockState = getEquipmentUnlockState(
      { kind: 'kit', loadoutId: id, quantity: 1 },
      {
        progression,
        balance,
        canTransact,
        transactBlockedReason,
        kitStock,
        isMandatoryLoan: isMandatory,
      },
    );
    const unlocked = unlockState.unlocked;
    const isMandatoryLoan = isMandatory && !unlocked;
    const compatible = isLoadoutCompatibleWithArmor(id, memberArmorId);

    // 1. Verrou de déblocage : jamais contournable hors prêt obligatoire de mission ou déjà équipé.
    if (!unlocked && !isMandatory && !equipped) {
      hiddenLockedCount += 1;
      continue;
    }

    // 2. Compatibilité châssis : seules les armes compatibles avec l'armure du membre sont proposées
    // (sauf arme déjà équipée ou arme obligatoire de contrat avec passage au châssis minimal).
    if (!compatible && !equipped && !isMandatory) {
      hiddenIncompatibleCount += 1;
      continue;
    }

    const isConsumable = isConsumableKit(id);
    const stock = isConsumable ? kitCount(kitStock, id) : 0;
    const unitPrice = unlockState.unitPrice;
    const coveredByFreeOrStock =
      !isConsumable || !kitsEnforced || stock > 0 || isMandatory;
    const needsPurchase = !coveredByFreeOrStock;
    const affordable =
      equipped ||
      coveredByFreeOrStock ||
      (unitPrice <= balance && stock < KIT_LIMITS.maxStockPerKit);

    // 3. Abordabilité : masque les armes hors budget.
    if (!affordable) {
      hiddenUnaffordableCount += 1;
      continue;
    }

    const meta = LOADOUT_CATALOG[id];
    const aff = getIndividualAffinity(individual, id);
    const affinityLabel = aff ? formatAffinityEffect(aff) : null;
    const affinityPositive = aff ? aff.rangedHitMod > 0 || aff.meleeMod > 0 : false;
    const affinityNegative = aff ? aff.rangedHitMod < 0 || aff.meleeMod < 0 : false;
    const canBuyNow = needsPurchase && unlockState.canBuy;
    const purchaseBlockReason =
      needsPurchase && !unlockState.canBuy ? unlockState.reason : null;

    const costLabel = !isConsumable
      ? 'Gratuit (standard)'
      : isMandatory
        ? 'Prêt contrat (0 ¤)'
        : !kitsEnforced
          ? 'Libre (hors ligne)'
          : stock > 0
            ? `En stock (×${stock})`
            : `${unitPrice} ${CURRENCY_SYMBOL}`;

    items.push({
      loadoutId: id,
      roleLabel: meta.roleLabel,
      weaponLabel: meta.weaponLabel,
      shortLabel: meta.shortLabel,
      icon: meta.icon,
      accentClass: meta.accentClass,
      mechanicSummary: meta.mechanicSummary,
      effectBadges: getLoadoutCardBadges(id),
      affinityLabel,
      affinityPositive,
      affinityNegative,
      equipped,
      isConsumable,
      isMandatoryLoan,
      stock,
      unitPrice,
      costLabel,
      needsPurchase,
      canBuyNow,
      purchaseBlockReason,
      unlockRequirementText: unlockState.unlockRequirementText,
      ...(!compatible && isMandatory ? { autoUpgradeArmorId: getMinArmorForLoadout(id) } : {}),
    });
  }

  return {
    items,
    hiddenIncompatibleCount,
    hiddenLockedCount,
    hiddenUnaffordableCount,
  };
}

export interface MemberArmorOption {
  armorId: ArmorId;
  name: string;
  shortName: string;
  icon: string;
  accentClass: string;
  servoLabel: string;
  previewUrl: string;
  effectSummary: string;
  effectBadges: readonly string[];
  equipped: boolean;
  isFree: boolean;
  stock: number;
  unitPrice: number;
  costLabel: string;
  needsPurchase: boolean;
  canBuyNow: boolean;
  purchaseBlockReason: string | null;
  unlockRequirementText: string | null;
}

export interface FilteredMemberArmorsResult {
  items: MemberArmorOption[];
  hiddenIncompatibleCount: number;
  hiddenLockedCount: number;
  hiddenUnaffordableCount: number;
}

export interface FilterMemberArmorsInput {
  memberLoadoutId: LoadoutId;
  currentArmorId: ArmorId;
  completedLevels: number;
  armorStock: ArmorStock;
  armorsEnforced: boolean;
  armorsSystemUnlocked: boolean;
  balance: number;
  canTransact: boolean;
  transactBlockedReason?: string;
}

/**
 * Filtre les armures disponibles pour UN Ferrailleur précis :
 * ne retourne que les châssis compatibles avec son arme, débloqués et abordables
 * (gratuits, déjà en stock ou achetables avec le solde courant).
 */
export function getFilteredMemberArmors(
  input: FilterMemberArmorsInput,
): FilteredMemberArmorsResult {
  const {
    memberLoadoutId,
    currentArmorId,
    completedLevels,
    armorStock,
    armorsEnforced,
    armorsSystemUnlocked,
    balance,
    canTransact,
    transactBlockedReason,
  } = input;

  const items: MemberArmorOption[] = [];
  let hiddenIncompatibleCount = 0;
  let hiddenLockedCount = 0;
  let hiddenUnaffordableCount = 0;

  for (const armorId of ARMOR_ORDER) {
    const def = ARMOR_CATALOG[armorId];
    const equipped = armorId === currentArmorId;
    const isFree = def.price === 0;
    const unlockState = getEquipmentUnlockState(
      { kind: 'armor', armorId, quantity: 1 },
      {
        completedLevels,
        balance,
        canTransact,
        transactBlockedReason,
        armorStock,
        armorsSystemUnlocked,
      },
    );
    const unlocked = unlockState.unlocked;

    // 1. Verrou de déblocage
    if (!unlocked && !equipped) {
      hiddenLockedCount += 1;
      continue;
    }

    // 2. Compatibilité avec l'arme actuelle du membre
    const compatible = isLoadoutCompatibleWithArmor(memberLoadoutId, armorId);
    if (!compatible && !equipped) {
      hiddenIncompatibleCount += 1;
      continue;
    }

    const stock = isConsumableArmor(armorId) ? armorCount(armorStock, armorId) : 0;
    const coveredByFreeOrStock = isFree || !armorsEnforced || stock > 0;
    const needsPurchase = !coveredByFreeOrStock;
    const affordable =
      equipped ||
      coveredByFreeOrStock ||
      (def.price <= balance && stock < ARMOR_LIMITS.maxStockPerArmor);

    // 3. Abordabilité
    if (!affordable) {
      hiddenUnaffordableCount += 1;
      continue;
    }

    const effectBadges: string[] = [
      `⚡ ${def.ap} PA`,
      `🎯 +${def.stabilizerBonus}% (${def.stabilizerReason})`,
      `⚙ ${def.servoLabel}`,
    ];
    if (def.meleeBonus > 0) effectBadges.push(`+${def.meleeBonus} Mêlée`);
    if (def.defenseDiceMod < 0) effectBadges.push(`${def.defenseDiceMod} dé ennemi`);

    const canBuyNow = needsPurchase && unlockState.canBuy;
    const purchaseBlockReason =
      needsPurchase && !unlockState.canBuy ? unlockState.reason : null;

    const costLabel = isFree
      ? 'Gratuit (illimité)'
      : !armorsEnforced
        ? 'Libre'
        : stock > 0
          ? `En stock (×${stock})`
          : `${def.price} ${CURRENCY_SYMBOL}`;

    items.push({
      armorId,
      name: def.name,
      shortName: def.shortName,
      icon: def.icon,
      accentClass: def.accentClass,
      servoLabel: def.servoLabel,
      previewUrl: getArmorPreviewUri(armorId),
      effectSummary: def.description,
      effectBadges,
      equipped,
      isFree,
      stock,
      unitPrice: def.price,
      costLabel,
      needsPurchase,
      canBuyNow,
      purchaseBlockReason,
      unlockRequirementText: unlockState.unlockRequirementText,
    });
  }

  return {
    items,
    hiddenIncompatibleCount,
    hiddenLockedCount,
    hiddenUnaffordableCount,
  };
}
