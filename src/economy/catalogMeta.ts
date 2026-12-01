import type { LoadoutId } from '../game/types';
import { isLoadoutUnlocked } from '../game/unlocks';
import { getCompletedLevelsCount, type ProgressionData } from '../utils/progression';

/**
 * Catalogue économique léger (sans palettes RGB, sans helpers DOM/localStorage)
 * partagé entre le bundle serveur `economy.cjs` et `src/game/shop.ts`.
 *
 * Un test unitaire vérifie l'alignement strict avec `SHOP_CATALOG` dans `src/game/shop.ts`.
 */
export const ECONOMY_SCHEMA_VERSION = 1 as const;
export const CURRENCY_SYMBOL = '⚜';

export type ShopCategory = 'roles' | 'armes' | 'apparences';

export interface ShopItemMeta {
  id: string;
  category: ShopCategory;
  name: string;
  price: number;
  requiredLevels?: number;
  requiredLoadout?: LoadoutId;
  loadoutId?: LoadoutId;
}

export interface EconomyData {
  version: typeof ECONOMY_SCHEMA_VERSION;
  balance: number;
  totalEarned: number;
  purchasedIds: string[];
}

export interface MissionRewardParams {
  isTutorial?: boolean;
  isProcedural?: boolean;
  tier?: number;
  isFirstClear: boolean;
  kills: number;
  marinesAlive: number;
  squadTotal: number;
}

export interface MissionRewardBreakdown {
  base: number;
  intactBonus: number;
  killsBonus: number;
  total: number;
  isFirstClear: boolean;
}

export type ShopItemStatus = 'owned' | 'available' | 'locked' | 'insufficient_funds';

export interface ShopItemEvaluation {
  status: ShopItemStatus;
  ownedViaProgression: boolean;
  canBuy: boolean;
  reason: string;
}

export type PurchaseErrorCode =
  | 'UNKNOWN_ITEM'
  | 'ALREADY_OWNED'
  | 'PREREQUISITE_MISSING'
  | 'INSUFFICIENT_FUNDS';

export interface PurchaseMetaResult {
  ok: boolean;
  economy: EconomyData;
  item: ShopItemMeta | null;
  errorCode?: PurchaseErrorCode;
  message: string;
}

const LOADOUT_LABELS: Record<LoadoutId, { roleLabel: string; weaponLabel: string }> = {
  SERGEANT_SWORD: { roleLabel: 'Sergent', weaponLabel: 'Fulgurant & Épée Énergétique' },
  STORM_BOLTER: { roleLabel: 'Tactique', weaponLabel: 'Fulgurant & Gantelet Énergétique' },
  HEAVY_FLAMER: { roleLabel: 'Spécialiste Flamme', weaponLabel: 'Lance-Flammes Lourd' },
  ASSAULT_CANNON: { roleLabel: 'Arme Lourde', weaponLabel: 'Canon d’Assaut' },
  CHAINFIST: { roleLabel: 'Brèche', weaponLabel: 'Fulgurant & Poing Tronçonneur' },
  LIGHTNING_CLAWS: { roleLabel: 'Assaut', weaponLabel: 'Griffes Éclair' },
  THUNDER_HAMMER: { roleLabel: 'Bouclier', weaponLabel: 'Marteau Tonnerre & Bouclier Tempête' },
  LIBRARIAN: { roleLabel: 'Archiviste', weaponLabel: 'Hache de Force & Pouvoirs Psi' },
};

export const SHOP_CATALOG_META: readonly ShopItemMeta[] = [
  { id: 'role:HEAVY_FLAMER', category: 'roles', name: 'Spécialiste Flamme', price: 75, requiredLevels: 0, loadoutId: 'HEAVY_FLAMER' },
  { id: 'role:CHAINFIST', category: 'roles', name: 'Brèche', price: 110, requiredLevels: 0, loadoutId: 'CHAINFIST' },
  { id: 'role:ASSAULT_CANNON', category: 'roles', name: 'Arme Lourde', price: 150, requiredLevels: 1, loadoutId: 'ASSAULT_CANNON' },
  { id: 'role:LIGHTNING_CLAWS', category: 'roles', name: 'Assaut', price: 200, requiredLevels: 2, loadoutId: 'LIGHTNING_CLAWS' },
  { id: 'role:THUNDER_HAMMER', category: 'roles', name: 'Bouclier', price: 260, requiredLevels: 3, loadoutId: 'THUNDER_HAMMER' },
  { id: 'role:LIBRARIAN', category: 'roles', name: 'Archiviste', price: 340, requiredLevels: 4, loadoutId: 'LIBRARIAN' },
  { id: 'weapon:bolter-or', category: 'armes', name: 'Dorure Relique', price: 60, requiredLevels: 0 },
  { id: 'weapon:plasma-emeraude', category: 'armes', name: 'Champ Émeraude', price: 90, requiredLevels: 1 },
  { id: 'weapon:pyro-forge', category: 'armes', name: 'Forge Pyroclaste', price: 120, requiredLoadout: 'HEAVY_FLAMER' },
  { id: 'weapon:warp-amethyste', category: 'armes', name: 'Relique Warp', price: 160, requiredLoadout: 'LIBRARIAN' },
  { id: 'skin:sanguinary-gold', category: 'apparences', name: 'Garde Sanguinienne', price: 80, requiredLevels: 0 },
  { id: 'skin:death-company', category: 'apparences', name: 'Compagnie de la Mort', price: 110, requiredLevels: 1 },
  { id: 'skin:legion-damned', category: 'apparences', name: 'Légion des Damnés', price: 150, requiredLevels: 3 },
  { id: 'skin:custodes-auramite', category: 'apparences', name: 'Auramite Impériale', price: 220, requiredLevels: 5 },
] as const;

const META_BY_ID: Readonly<Record<string, ShopItemMeta>> = Object.fromEntries(
  SHOP_CATALOG_META.map((item) => [item.id, item]),
);

export function getShopItemMetaById(id: string): ShopItemMeta | null {
  return META_BY_ID[id] ?? null;
}

export function calculateMissionReward(params: MissionRewardParams): MissionRewardBreakdown {
  if (params.isTutorial) {
    const base = params.isFirstClear ? 25 : 5;
    return {
      base,
      intactBonus: 0,
      killsBonus: 0,
      total: base,
      isFirstClear: params.isFirstClear,
    };
  }

  let firstBase = 60;
  if (params.isProcedural) {
    const tier = Math.max(1, Math.min(5, Math.floor(params.tier ?? 1)));
    firstBase = 40 + tier * 15;
  }

  const base = params.isFirstClear ? firstBase : Math.round(firstBase * 0.35);
  const squadTotal = Math.max(1, Math.floor(params.squadTotal));
  const marinesAlive = Math.max(0, Math.min(squadTotal, Math.floor(params.marinesAlive)));
  const intactBonus = marinesAlive === squadTotal ? 15 : 0;
  const kills = Math.max(0, Math.floor(params.kills));
  const killsBonus = Math.min(30, kills * 2);

  return {
    base,
    intactBonus,
    killsBonus,
    total: base + intactBonus + killsBonus,
    isFirstClear: params.isFirstClear,
  };
}

export function getPurchasedLoadoutIdsFromMeta(economy: EconomyData): LoadoutId[] {
  const result: LoadoutId[] = [];
  for (const id of economy.purchasedIds) {
    const item = META_BY_ID[id];
    if (item?.loadoutId) {
      result.push(item.loadoutId);
    }
  }
  return result;
}

export function getShopItemMetaState(
  item: ShopItemMeta,
  economy: EconomyData,
  progression: ProgressionData,
): ShopItemEvaluation {
  const purchasedSet = new Set(economy.purchasedIds);
  const purchasedLoadouts = getPurchasedLoadoutIdsFromMeta(economy);

  if (purchasedSet.has(item.id)) {
    return {
      status: 'owned',
      ownedViaProgression: false,
      canBuy: false,
      reason: 'Déjà possédé dans votre arsenal.',
    };
  }

  if (item.loadoutId && isLoadoutUnlocked(item.loadoutId, progression)) {
    return {
      status: 'owned',
      ownedViaProgression: true,
      canBuy: false,
      reason: 'Déjà débloqué grâce à vos victoires en mission.',
    };
  }

  const completedLevels = getCompletedLevelsCount(progression);
  if (item.requiredLevels !== undefined && completedLevels < item.requiredLevels) {
    return {
      status: 'locked',
      ownedViaProgression: false,
      canBuy: false,
      reason: `Prérequis : ${item.requiredLevels} mission${item.requiredLevels > 1 ? 's' : ''} réussie${item.requiredLevels > 1 ? 's' : ''} (${completedLevels}/${item.requiredLevels}).`,
    };
  }

  if (
    item.requiredLoadout &&
    !isLoadoutUnlocked(item.requiredLoadout, progression, purchasedLoadouts)
  ) {
    const reqMeta = LOADOUT_LABELS[item.requiredLoadout];
    return {
      status: 'locked',
      ownedViaProgression: false,
      canBuy: false,
      reason: `Prérequis : débloquer le rôle ${reqMeta.roleLabel} (${reqMeta.weaponLabel}).`,
    };
  }

  if (economy.balance < item.price) {
    const missing = item.price - economy.balance;
    return {
      status: 'insufficient_funds',
      ownedViaProgression: false,
      canBuy: false,
      reason: `Solde insuffisant : il manque ${missing} ${CURRENCY_SYMBOL} (${economy.balance}/${item.price}).`,
    };
  }

  return {
    status: 'available',
    ownedViaProgression: false,
    canBuy: true,
    reason: `Disponible pour ${item.price} ${CURRENCY_SYMBOL}.`,
  };
}

export function purchaseShopItemMeta(
  economy: EconomyData,
  itemId: string,
  progression: ProgressionData,
): PurchaseMetaResult {
  const item = getShopItemMetaById(itemId);
  if (!item) {
    return {
      ok: false,
      economy,
      item: null,
      errorCode: 'UNKNOWN_ITEM',
      message: 'Article introuvable dans le catalogue.',
    };
  }

  const evaluation = getShopItemMetaState(item, economy, progression);
  if (evaluation.status === 'owned') {
    return {
      ok: false,
      economy,
      item,
      errorCode: 'ALREADY_OWNED',
      message: evaluation.reason,
    };
  }
  if (evaluation.status === 'locked') {
    return {
      ok: false,
      economy,
      item,
      errorCode: 'PREREQUISITE_MISSING',
      message: evaluation.reason,
    };
  }
  if (evaluation.status === 'insufficient_funds') {
    return {
      ok: false,
      economy,
      item,
      errorCode: 'INSUFFICIENT_FUNDS',
      message: evaluation.reason,
    };
  }

  const nextEconomy: EconomyData = {
    ...economy,
    balance: economy.balance - item.price,
    purchasedIds: [...economy.purchasedIds, item.id],
  };

  return {
    ok: true,
    economy: nextEconomy,
    item,
    message: `${item.name} acquis pour ${item.price} ${CURRENCY_SYMBOL}.`,
  };
}
