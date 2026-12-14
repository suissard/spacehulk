import { ARMOR_CATALOG, ARMOR_ORDER } from '../game/armors';
import type { ArmorId, LoadoutId } from '../game/types';
import { describeLoadoutUnlockRequirement, isLoadoutUnlocked } from '../game/unlocks';
import { getCompletedLevelsCount, type ProgressionData } from '../utils/progression';
import { ARMOR_LIMITS, armorCount, getArmorKitDef, type ArmorStock } from './armors';
import { getLoadoutRoleLabel, getShopItemMetaState, type ShopItemMeta } from './catalogMeta';
import { KIT_LIMITS, getKitDef, isConsumableKit, kitCount, type KitStock } from './kits';
import {
  computeConsumableUnlockState,
  formatContractUnlockRequirement,
  progressionFromKeys,
  type ConsumableUnlockErrorCode,
} from '../game/unlockCore';

export type EquipmentVisibilityStatus = 'owned' | 'unlocked' | 'locked';

export type EquipmentUnlockTarget =
  | { kind: 'armor'; armorId: unknown; quantity?: unknown }
  | { kind: 'kit'; loadoutId: unknown; quantity?: unknown }
  | { kind: 'shop'; item: ShopItemMeta | null | undefined };

export interface EquipmentUnlockContext {
  /** Progression canonique (`shopProgression` : validée serveur en ligne, locale hors serveur). */
  progression?: ProgressionData | null;
  /** Contrats validés alternatifs sous forme de clés. */
  validatedKeys?: readonly string[];
  /** Surcharge directe du compteur de contrats remplis (utile pour tests purs armures). */
  completedLevels?: number;
  balance: number;
  canTransact?: boolean;
  transactBlockedReason?: string;
  armorStock?: ArmorStock;
  kitStock?: KitStock;
  purchasedIds?: readonly string[];
  /** Palier global armures (utile pour le sélecteur d'équipement avant le contrat 4). */
  armorsSystemUnlocked?: boolean;
  /** True si l'équipement est prêté gratuitement pour un contrat obligatoire. */
  isMandatoryLoan?: boolean;
}

export interface EquipmentUnlockState {
  status: EquipmentVisibilityStatus;
  owned: boolean;
  unlocked: boolean;
  canBuy: boolean;
  unitPrice: number;
  totalPrice: number;
  quantity: number;
  reason: string;
  unlockRequirementText: string | null;
  errorCode?:
    | ConsumableUnlockErrorCode
    | 'ALREADY_OWNED'
    | 'PREREQUISITE_MISSING'
    | 'UNKNOWN_ITEM';
}

function resolveProgression(ctx: EquipmentUnlockContext): ProgressionData {
  if (ctx.progression) return ctx.progression;
  if (ctx.validatedKeys) return progressionFromKeys(ctx.validatedKeys);
  return { version: 1, completed: {} };
}

/**
 * Source de vérité unique pour l'état de déblocage et d'éligibilité à l'achat
 * d'un équipement (armure, dotation de réserve ou article d'atelier).
 * Utilisée à l'identique pour l'affichage UI et pour la validation d'achat.
 */
export function getEquipmentUnlockState(
  target: EquipmentUnlockTarget,
  ctx: EquipmentUnlockContext,
): EquipmentUnlockState {
  const progression = resolveProgression(ctx);
  const completedLevels = ctx.completedLevels ?? getCompletedLevelsCount(progression);
  const canTransact = ctx.canTransact ?? true;

  if (target.kind === 'armor') {
    if (target.armorId === 'MEDIUM') {
      return {
        status: 'owned',
        owned: true,
        unlocked: true,
        canBuy: false,
        unitPrice: 0,
        totalPrice: 0,
        quantity: 0,
        reason: 'Dotation standard gratuite et illimitée.',
        unlockRequirementText: 'Disponible dès le début (dotation standard).',
        errorCode: 'FREE_STANDARD',
      };
    }

    const armor = getArmorKitDef(target.armorId);
    const armorsSystemUnlocked = ctx.armorsSystemUnlocked ?? true;
    const isStandard = armor ? armor.price === 0 : false;
    const levelUnlocked = armor ? completedLevels >= armor.requiredLevels : false;
    const unlocked = isStandard || (armorsSystemUnlocked && levelUnlocked);
    const reqText = !armor
      ? null
      : isStandard
        ? 'Disponible dès le début (dotation standard).'
        : !armorsSystemUnlocked
          ? 'Débloqué au contrat 4 — remplissez 4 contrats (Palier 2 · Escarmouche).'
          : formatContractUnlockRequirement(armor.requiredLevels, completedLevels);

    const decision = computeConsumableUnlockState({
      spec: armor
        ? {
            id: armor.armorId,
            name: armor.name,
            price: armor.price,
            maxStock: ARMOR_LIMITS.maxStockPerArmor,
            maxPerPurchase: ARMOR_LIMITS.maxPerPurchase,
            isFreeStandard: isStandard,
            unlocked,
            lockedErrorCode: 'LEVEL_LOCKED',
            lockedMessage: reqText ?? 'Armure verrouillée.',
            unlockRequirementText: reqText ?? '',
            unitLabelPlural: armor.name,
          }
        : null,
      unknownCode: 'UNKNOWN_ARMOR',
      unknownMessage: 'Armure inconnue.',
      quantityRaw: target.quantity ?? 1,
      balance: ctx.balance,
      ownedCount: armor ? armorCount(ctx.armorStock ?? {}, armor.armorId) : 0,
      canTransact,
      transactBlockedReason:
        ctx.transactBlockedReason ?? 'Connexion requise pour acheter des armures.',
    });

    return {
      status: decision.status,
      owned: decision.owned,
      unlocked: decision.unlocked,
      canBuy: decision.canBuy,
      unitPrice: decision.unitPrice,
      totalPrice: decision.price,
      quantity: decision.quantity,
      reason: decision.message,
      unlockRequirementText: decision.unlockRequirementText,
      errorCode: decision.errorCode,
    };
  }

  if (target.kind === 'kit') {
    const loadoutId = typeof target.loadoutId === 'string' ? (target.loadoutId as LoadoutId) : null;
    const roleUnlocked = loadoutId ? isLoadoutUnlocked(loadoutId, progression) : false;
    const reqText = loadoutId ? describeLoadoutUnlockRequirement(loadoutId, progression) : null;

    if (loadoutId && !isConsumableKit(loadoutId)) {
      const accessible = roleUnlocked || Boolean(ctx.isMandatoryLoan);
      return {
        status: accessible ? 'owned' : 'locked',
        owned: accessible,
        unlocked: roleUnlocked,
        canBuy: false,
        unitPrice: 0,
        totalPrice: 0,
        quantity: 0,
        reason: accessible
          ? 'Dotation standard gratuite et illimitée.'
          : reqText ?? 'Qualification verrouillée.',
        unlockRequirementText: reqText,
        errorCode: accessible ? 'FREE_STANDARD' : 'ROLE_LOCKED',
      };
    }

    const kit = getKitDef(loadoutId);
    const decision = computeConsumableUnlockState({
      spec: kit
        ? {
            id: kit.loadoutId,
            name: kit.name,
            price: kit.price,
            maxStock: KIT_LIMITS.maxStockPerKit,
            maxPerPurchase: KIT_LIMITS.maxPerPurchase,
            unlocked: roleUnlocked,
            lockedErrorCode: 'ROLE_LOCKED',
            lockedMessage: reqText
              ? `Qualification verrouillée : ${reqText}`
              : `Qualification verrouillée : terminez les contrats requis avant d’acheter des ${kit.name}.`,
            unlockRequirementText: reqText ?? '',
            unitLabelPlural: kit.name,
          }
        : null,
      unknownCode: 'UNKNOWN_KIT',
      unknownMessage: 'Dotation inconnue.',
      quantityRaw: target.quantity ?? 1,
      balance: ctx.balance,
      ownedCount: kit ? kitCount(ctx.kitStock ?? {}, kit.loadoutId) : 0,
      canTransact,
      transactBlockedReason:
        ctx.transactBlockedReason ?? 'Connexion requise pour acheter des dotations.',
    });

    if (ctx.isMandatoryLoan && !decision.unlocked) {
      return {
        status: 'owned',
        owned: true,
        unlocked: false,
        canBuy: false,
        unitPrice: 0,
        totalPrice: 0,
        quantity: 0,
        reason: 'Prêt obligatoire de contrat (gratuit pour cette mission).',
        unlockRequirementText: reqText,
        errorCode: 'ROLE_LOCKED',
      };
    }

    return {
      status: decision.status,
      owned: decision.owned,
      unlocked: decision.unlocked,
      canBuy: decision.canBuy,
      unitPrice: decision.unitPrice,
      totalPrice: decision.price,
      quantity: decision.quantity,
      reason: decision.message,
      unlockRequirementText: decision.unlockRequirementText,
      errorCode: decision.errorCode,
    };
  }

  if (!target.item) {
    return {
      status: 'locked',
      owned: false,
      unlocked: false,
      canBuy: false,
      unitPrice: 0,
      totalPrice: 0,
      quantity: 0,
      reason: 'Article introuvable dans le catalogue.',
      unlockRequirementText: null,
      errorCode: 'UNKNOWN_ITEM',
    };
  }

  const evalShop = getShopItemMetaState(
    target.item,
    {
      version: 1,
      balance: ctx.balance,
      totalEarned: ctx.balance,
      purchasedIds: [...(ctx.purchasedIds ?? [])],
    },
    progression,
    canTransact,
    ctx.transactBlockedReason,
  );

  const status: EquipmentVisibilityStatus =
    evalShop.status === 'owned'
      ? 'owned'
      : evalShop.status === 'locked'
        ? 'locked'
        : 'unlocked';

  return {
    status,
    owned: evalShop.status === 'owned',
    unlocked: evalShop.status !== 'locked',
    canBuy: evalShop.canBuy,
    unitPrice: target.item.price,
    totalPrice: target.item.price,
    quantity: 1,
    reason: evalShop.reason,
    unlockRequirementText:
      evalShop.status === 'locked' ? evalShop.reason : null,
    errorCode:
      evalShop.status === 'owned'
        ? 'ALREADY_OWNED'
        : evalShop.status === 'locked'
          ? 'PREREQUISITE_MISSING'
          : evalShop.status === 'insufficient_funds'
            ? 'INSUFFICIENT_FUNDS'
            : !evalShop.canBuy
              ? 'CANNOT_TRANSACT'
              : undefined,
  };
}

export function getArmorUnlockReqLabel(armorId: ArmorId, completedLevels: number): string {
  const armor = getArmorKitDef(armorId);
  if (!armor || armor.price === 0) return 'Disponible dès le début.';
  return formatContractUnlockRequirement(armor.requiredLevels, completedLevels);
}

export function getShopLoadoutRoleLabel(loadoutId: LoadoutId): string {
  return getLoadoutRoleLabel(loadoutId);
}

/**
 * Liste canonique des armures débloquées pour une progression donnée
 * (source unique partagée entre la chronologie des récompenses, l'Escouade et l'Armurerie).
 */
export function getUnlockedArmorList(progression: ProgressionData): ArmorId[] {
  const completedLevels = getCompletedLevelsCount(progression);
  return ARMOR_ORDER.filter((id) => completedLevels >= ARMOR_CATALOG[id].requiredLevels);
}
