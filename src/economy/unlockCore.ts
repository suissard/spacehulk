import type { LoadoutId } from '../game/types';
import {
  describeLoadoutUnlockRequirement,
  getRoleUnlockRule,
  isLoadoutUnlocked,
} from '../game/unlocks';
import {
  PROGRESSION_SCHEMA_VERSION,
  getCompletedLevelsCount,
  type ProgressionData,
} from '../utils/progression';

export function progressionFromKeys(keys: readonly string[]): ProgressionData {
  const completed: ProgressionData['completed'] = {};
  for (const key of keys) {
    completed[key] = {
      missionKey: key,
      bestTurns: 1,
      bestKills: 0,
      bestSalvagersAlive: 0,
      completions: 1,
      lastCompletedAt: '1970-01-01T00:00:00.000Z',
    };
  }
  return { version: PROGRESSION_SCHEMA_VERSION, completed };
}

export type ConsumableLockedCode = 'LEVEL_LOCKED' | 'ROLE_LOCKED';
export type ConsumableUnknownCode = 'UNKNOWN_ARMOR' | 'UNKNOWN_KIT';
export type ConsumableUnlockErrorCode =
  | ConsumableUnknownCode
  | 'INVALID_QUANTITY'
  | ConsumableLockedCode
  | 'STOCK_FULL'
  | 'INSUFFICIENT_FUNDS'
  | 'CANNOT_TRANSACT'
  | 'FREE_STANDARD';

export interface ConsumableUnlockSpec {
  id: string;
  name: string;
  price: number;
  maxStock: number;
  maxPerPurchase: number;
  /** True pour les dotations gratuites illimitées (ex. armure MEDIUM). */
  isFreeStandard?: boolean;
  unlocked: boolean;
  lockedErrorCode: ConsumableLockedCode;
  lockedMessage: string;
  unlockRequirementText: string;
  unitLabelPlural: string;
}

export interface ConsumableUnlockParams {
  spec: ConsumableUnlockSpec | null;
  unknownCode: ConsumableUnknownCode;
  unknownMessage: string;
  quantityRaw: unknown;
  balance: number;
  ownedCount: number;
  currencySymbol?: string;
  canTransact?: boolean;
  transactBlockedReason?: string;
}

export interface ConsumableUnlockDecision {
  ok: boolean;
  status: 'owned' | 'unlocked' | 'locked';
  owned: boolean;
  unlocked: boolean;
  canBuy: boolean;
  quantity: number;
  unitPrice: number;
  price: number;
  errorCode?: ConsumableUnlockErrorCode;
  message: string;
  unlockRequirementText: string | null;
}

export function isConsumableRoleUnlocked(
  loadoutId: LoadoutId,
  progression: ProgressionData,
): boolean {
  return isLoadoutUnlocked(loadoutId, progression);
}

/**
 * Formate de façon homogène le jalon de contrat requis pour débloquer un équipement.
 * Conserve l'indication explicite « Débloqué au contrat N » et l'avancement courant.
 */
export function formatContractUnlockRequirement(
  requiredContracts: number,
  completedContracts: number,
): string {
  if (requiredContracts <= 0) return 'Disponible dès le début.';
  return `Débloqué au contrat ${requiredContracts} — Prérequis : ${requiredContracts} contrat${requiredContracts > 1 ? 's' : ''} rempli${requiredContracts > 1 ? 's' : ''} (${completedContracts}/${requiredContracts}).`;
}

/**
 * Moteur unique d'évaluation (affichage ET achat) pour tout équipement consommable
 * (armures consommables et dotations de réserve).
 */
export function computeConsumableUnlockState(
  params: ConsumableUnlockParams,
): ConsumableUnlockDecision {
  const {
    spec,
    unknownCode,
    unknownMessage,
    quantityRaw,
    balance,
    ownedCount,
    currencySymbol = '¤',
    canTransact = true,
    transactBlockedReason = 'Connexion requise pour acheter cet équipement.',
  } = params;

  if (!spec) {
    return {
      ok: false,
      status: 'locked',
      owned: false,
      unlocked: false,
      canBuy: false,
      quantity: 0,
      unitPrice: 0,
      price: 0,
      errorCode: unknownCode,
      message: unknownMessage,
      unlockRequirementText: null,
    };
  }

  const quantity = typeof quantityRaw === 'number' ? quantityRaw : Number.NaN;
  const maxQ = spec.maxPerPurchase;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxQ) {
    return {
      ok: false,
      status: !spec.unlocked ? 'locked' : ownedCount > 0 ? 'owned' : 'unlocked',
      owned: ownedCount > 0,
      unlocked: spec.unlocked,
      canBuy: false,
      quantity: 0,
      unitPrice: spec.price,
      price: 0,
      errorCode: 'INVALID_QUANTITY',
      message: `Quantité invalide (1 à ${maxQ}).`,
      unlockRequirementText: spec.unlockRequirementText,
    };
  }

  if (!spec.unlocked) {
    return {
      ok: false,
      status: 'locked',
      owned: false,
      unlocked: false,
      canBuy: false,
      quantity,
      unitPrice: spec.price,
      price: 0,
      errorCode: spec.lockedErrorCode,
      message: spec.lockedMessage,
      unlockRequirementText: spec.unlockRequirementText,
    };
  }

  if (spec.isFreeStandard) {
    return {
      ok: false,
      status: 'owned',
      owned: true,
      unlocked: true,
      canBuy: false,
      quantity,
      unitPrice: 0,
      price: 0,
      errorCode: 'FREE_STANDARD',
      message: 'Dotation standard gratuite et illimitée.',
      unlockRequirementText: spec.unlockRequirementText,
    };
  }

  const owned = ownedCount > 0;
  const status: 'owned' | 'unlocked' = owned ? 'owned' : 'unlocked';

  if (ownedCount >= spec.maxStock) {
    return {
      ok: false,
      status: 'owned',
      owned: true,
      unlocked: true,
      canBuy: false,
      quantity,
      unitPrice: spec.price,
      price: 0,
      errorCode: 'STOCK_FULL',
      message: `Stock maximal atteint (${ownedCount}/${spec.maxStock} ${spec.name}).`,
      unlockRequirementText: spec.unlockRequirementText,
    };
  }

  if (ownedCount + quantity > spec.maxStock) {
    const room = spec.maxStock - ownedCount;
    return {
      ok: false,
      status,
      owned,
      unlocked: true,
      canBuy: false,
      quantity,
      unitPrice: spec.price,
      price: 0,
      errorCode: 'STOCK_FULL',
      message: `Plafond de réserve dépassé : ${room} emplacement${room > 1 ? 's' : ''} libre${room > 1 ? 's' : ''} sur ${spec.maxStock}.`,
      unlockRequirementText: spec.unlockRequirementText,
    };
  }

  const totalPrice = spec.price * quantity;
  if (!canTransact) {
    return {
      ok: false,
      status,
      owned,
      unlocked: true,
      canBuy: false,
      quantity,
      unitPrice: spec.price,
      price: totalPrice,
      errorCode: 'CANNOT_TRANSACT',
      message: transactBlockedReason,
      unlockRequirementText: spec.unlockRequirementText,
    };
  }

  if (balance < totalPrice) {
    return {
      ok: false,
      status,
      owned,
      unlocked: true,
      canBuy: false,
      quantity,
      unitPrice: spec.price,
      price: totalPrice,
      errorCode: 'INSUFFICIENT_FUNDS',
      message: `Solde insuffisant : ${totalPrice} ${currencySymbol} requis (${balance} ${currencySymbol} disponibles).`,
      unlockRequirementText: spec.unlockRequirementText,
    };
  }

  return {
    ok: true,
    status,
    owned,
    unlocked: true,
    canBuy: true,
    quantity,
    unitPrice: spec.price,
    price: totalPrice,
    message: `${quantity} × ${spec.unitLabelPlural} acheté${quantity > 1 ? 's' : ''} (${totalPrice} ${currencySymbol}).`,
    unlockRequirementText: spec.unlockRequirementText,
  };
}

export interface ShopUnlockItemSpec {
  id: string;
  price: number;
  requiredLevels?: number;
  requiredLoadout?: LoadoutId;
}

export type ShopItemStatus = 'owned' | 'available' | 'locked' | 'insufficient_funds';

export interface ShopUnlockEvaluation {
  status: ShopItemStatus;
  ownedViaProgression: boolean;
  canBuy: boolean;
  reason: string;
  unlockRequirementText: string | null;
}

/**
 * Moteur unique d'évaluation (affichage ET achat) pour les articles d'atelier / boutique.
 */
export function computeShopUnlockState(
  item: ShopUnlockItemSpec,
  purchasedIds: readonly string[],
  balance: number,
  progression: ProgressionData,
  roleLabelOf: (loadoutId: LoadoutId) => string,
  currencySymbol = '¤',
  canTransact = true,
  transactBlockedReason = 'Connexion requise pour acheter cet article.',
): ShopUnlockEvaluation {
  if (purchasedIds.includes(item.id)) {
    return {
      status: 'owned',
      ownedViaProgression: false,
      canBuy: false,
      reason: 'Déjà acquis dans votre inventaire.',
      unlockRequirementText: null,
    };
  }

  const completedLevels = getCompletedLevelsCount(progression);
  if (item.requiredLevels !== undefined && completedLevels < item.requiredLevels) {
    const reqText = formatContractUnlockRequirement(item.requiredLevels, completedLevels);
    return {
      status: 'locked',
      ownedViaProgression: false,
      canBuy: false,
      reason: reqText,
      unlockRequirementText: reqText,
    };
  }

  if (item.requiredLoadout && !isLoadoutUnlocked(item.requiredLoadout, progression)) {
    const rule = getRoleUnlockRule(item.requiredLoadout);
    const reqDetail = describeLoadoutUnlockRequirement(item.requiredLoadout, progression);
    const roleLabel = roleLabelOf(item.requiredLoadout);
    const contractText = rule
      ? `Débloqué au contrat ${rule.minLevelsCompleted} (requiert ${roleLabel})`
      : `Requiert ${roleLabel}`;
    return {
      status: 'locked',
      ownedViaProgression: false,
      canBuy: false,
      reason: `Requiert le rôle « ${roleLabel} » — ${reqDetail}`,
      unlockRequirementText: contractText,
    };
  }

  if (!canTransact) {
    return {
      status: 'available',
      ownedViaProgression: false,
      canBuy: false,
      reason: transactBlockedReason,
      unlockRequirementText: null,
    };
  }

  if (balance < item.price) {
    return {
      status: 'insufficient_funds',
      ownedViaProgression: false,
      canBuy: false,
      reason: `Solde insuffisant (${item.price} ${currencySymbol} requis, ${balance} ${currencySymbol} disponibles).`,
      unlockRequirementText: null,
    };
  }

  return {
    status: 'available',
    ownedViaProgression: false,
    canBuy: true,
    reason: `Achetable pour ${item.price} ${currencySymbol}.`,
    unlockRequirementText: null,
  };
}
