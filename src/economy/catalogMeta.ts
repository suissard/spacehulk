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
export const CURRENCY_SYMBOL = '¤';

export type ShopCategory = 'armes' | 'apparences';

export interface ShopItemMeta {
  id: string;
  category: ShopCategory;
  name: string;
  price: number;
  requiredLevels?: number;
  requiredLoadout?: LoadoutId;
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
  salvagersAlive: number;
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
  FOREMAN_CUTTER: { roleLabel: "Chef d'équipe", weaponLabel: 'Rivetier + Découpeur Plasma' },
  HEAVY_RIVETER: { roleLabel: 'Ferrailleur', weaponLabel: 'Rivetier + Pince Hydraulique' },
  TORCH_PURGER: { roleLabel: 'Opérateur Thermique', weaponLabel: 'Chalumeau Purgeur' },
  ROTARY_AUTOCANNON: { roleLabel: 'Arme Lourde', weaponLabel: 'Autocanon Rotatif' },
  BREACH_SAW: { roleLabel: 'Brèche', weaponLabel: 'Rivetier + Scie de Brèche' },
  DUAL_SHEARS: { roleLabel: 'Découpeur', weaponLabel: 'Doubles Cisailles' },
  RAM_SHIELD: { roleLabel: 'Bouclier', weaponLabel: 'Bélier Pneumatique + Bouclier de Coque' },
  CEM_OPERATOR: { roleLabel: 'Opérateur CEM', weaponLabel: 'Rivetier + Pique CEM' },
  PULSE_CARBINE: { roleLabel: 'Opérateur Lyre', weaponLabel: 'Carabine à Impulsions « Lyre »' },
  ARC_PROJECTOR: { roleLabel: 'Électro-Soudeur', weaponLabel: 'Projecteur à Arc « Voltigeur »' },
  CRYO_FLECHETTE: { roleLabel: 'Cryo-Tireur', weaponLabel: 'Fusil à Fléchettes Cryo' },
  COHERENT_BEAM: { roleLabel: 'Pointeur Laser', weaponLabel: 'Faisceau Cohérent L-9' },
  SONIC_CANNON: { roleLabel: 'Sonicien', weaponLabel: 'Canon Sonique « Glas »' },
  HELIO_PLASMA: { roleLabel: 'Plasmiste', weaponLabel: 'Torche Plasma Héliaque' },
  THERMAL_LANCE: { roleLabel: 'Thermiste Arc', weaponLabel: 'Projecteur Thermique « Arc-Bleu »' },
  SWARM_MISSILES: { roleLabel: 'Artilleur Frelon', weaponLabel: 'Nuée de Micro-Missiles « Frelon »' },
  MAG_RAIL: { roleLabel: 'Tireur Magnétique', weaponLabel: 'Fusil Magnétique « Aiguillon »' },
  GRAVITY_LANCE: { roleLabel: 'Gravitiste', weaponLabel: 'Lance à Singularité' },
};

export const SHOP_CATALOG_META: readonly ShopItemMeta[] = [
  { id: 'weapon:cuivre-usine', category: 'armes', name: 'Cuivre Usiné', price: 60, requiredLevels: 0 },
  { id: 'weapon:neon-cyan', category: 'armes', name: 'Arc Lidar Cyan', price: 90, requiredLevels: 1 },
  { id: 'weapon:chalumeau-forge', category: 'armes', name: 'Forge Industrielle', price: 120, requiredLoadout: 'TORCH_PURGER' },
  { id: 'weapon:bobine-cem', category: 'armes', name: 'Bobinage CEM', price: 160, requiredLoadout: 'CEM_OPERATOR' },
  { id: 'skin:laiton-lourd', category: 'apparences', name: 'Directoire Laiton', price: 80, requiredLevels: 0 },
  { id: 'skin:noir-carbone', category: 'apparences', name: 'Équipe Nuit-Zéro', price: 110, requiredLevels: 1 },
  { id: 'skin:braise-soudure', category: 'apparences', name: 'Syndicat Pyro-Soudure', price: 150, requiredLevels: 3 },
  { id: 'skin:chrome-directoire', category: 'apparences', name: 'Corps Inspecteur', price: 220, requiredLevels: 5 },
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
  const salvagersAlive = Math.max(0, Math.min(squadTotal, Math.floor(params.salvagersAlive)));
  const intactBonus = salvagersAlive === squadTotal ? 15 : 0;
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

export function getShopItemMetaState(
  item: ShopItemMeta,
  economy: EconomyData,
  progression: ProgressionData,
): ShopItemEvaluation {
  const purchasedSet = new Set(economy.purchasedIds);

  if (purchasedSet.has(item.id)) {
    return {
      status: 'owned',
      ownedViaProgression: false,
      canBuy: false,
      reason: 'Déjà acquis dans votre inventaire.',
    };
  }

  const completedLevels = getCompletedLevelsCount(progression);
  if (item.requiredLevels !== undefined && completedLevels < item.requiredLevels) {
    return {
      status: 'locked',
      ownedViaProgression: false,
      canBuy: false,
      reason: `Prérequis : ${item.requiredLevels} contrat${item.requiredLevels > 1 ? 's' : ''} rempli${item.requiredLevels > 1 ? 's' : ''} (${completedLevels}/${item.requiredLevels}).`,
    };
  }

  if (
    item.requiredLoadout &&
    !isLoadoutUnlocked(item.requiredLoadout, progression)
  ) {
    const reqMeta = LOADOUT_LABELS[item.requiredLoadout];
    return {
      status: 'locked',
      ownedViaProgression: false,
      canBuy: false,
      reason: `Prérequis : débloquer la qualification ${reqMeta.roleLabel} (${reqMeta.weaponLabel}).`,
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
