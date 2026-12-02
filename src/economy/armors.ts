/**
 * Armures consommables des Ferrailleurs (partagé front ⇄ serveur, bundlé dans `economy.cjs`).
 *
 * Modèle identique aux dotations d'outils (`kits.ts`) :
 * - le Scaphandre Standard (`MEDIUM`) est gratuit et illimité (aucune spirale de faillite) ;
 * - les armures Légère (`LIGHT`), Lourde (`HEAVY`) et Super-Lourde (`SUPER_HEAVY`)
 *   s'achètent à l'unité en boutique, sont réservées au lancement d'un contrat,
 *   reviennent au stock pour les survivants, et sont PERDUES si le porteur tombe ;
 * - si un contrat impose une arme lourde prêtée (ex. Chalumeau Purgeur en Purge),
 *   l'armure minimale requise (`HEAVY`) est également prêtée pour cet emplacement.
 */
import type { ArmorId } from '../game/types';

export const ARMOR_LIMITS = {
  /** Stock maximal par catégorie d'armure. */
  maxStockPerArmor: 10,
  /** Quantité maximale par achat. */
  maxPerPurchase: 5,
  /** Taille maximale d'équipe déployée. */
  maxDeployed: 5,
} as const;

export interface ArmorKitDef {
  armorId: ArmorId;
  /** Clé de stockage dans le JSON `wallet.kits` côté serveur (évite toute migration DB). */
  storageKey: `armor:${ArmorId}`;
  name: string;
  price: number;
  requiredLevels: number;
}

/** Armures consommables achetables en boutique (hors `MEDIUM`, gratuit et illimité). */
export const ARMOR_KIT_CATALOG: readonly ArmorKitDef[] = [
  {
    armorId: 'LIGHT',
    storageKey: 'armor:LIGHT',
    name: 'Combinaison « Pétrel » (Légère)',
    price: 15,
    requiredLevels: 0,
  },
  {
    armorId: 'HEAVY',
    storageKey: 'armor:HEAVY',
    name: 'Exosquelette « Cargo MK-IV » (Lourde)',
    price: 25,
    requiredLevels: 0,
  },
  {
    armorId: 'SUPER_HEAVY',
    storageKey: 'armor:SUPER_HEAVY',
    name: 'Châssis « Colosse » (Super-Lourde)',
    price: 40,
    requiredLevels: 2,
  },
];

const ARMOR_KIT_BY_ID: ReadonlyMap<string, ArmorKitDef> = new Map(
  ARMOR_KIT_CATALOG.map((a) => [a.armorId, a]),
);

const ARMOR_KIT_BY_STORAGE_KEY: ReadonlyMap<string, ArmorKitDef> = new Map(
  ARMOR_KIT_CATALOG.map((a) => [a.storageKey, a]),
);

/** Stock d'armures consommables par catégorie (clés absentes = 0). */
export type ArmorStock = Partial<Record<ArmorId, number>>;

export function getArmorKitDef(id: unknown): ArmorKitDef | null {
  if (typeof id !== 'string') return null;
  return ARMOR_KIT_BY_ID.get(id) ?? ARMOR_KIT_BY_STORAGE_KEY.get(id) ?? null;
}

export function isConsumableArmor(id: unknown): id is ArmorId {
  return getArmorKitDef(id) !== null;
}

export function armorCount(stock: ArmorStock | null | undefined, id: ArmorId): number {
  const n = stock?.[id];
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * Assainit un stock d'armures depuis un objet brut (accepte les clés `LIGHT` ou `armor:LIGHT`,
 * ce qui permet de partager le champ JSON `wallet.kits` côté PocketBase).
 */
export function sanitizeArmorStock(raw: unknown): ArmorStock {
  const out: ArmorStock = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const o = raw as Record<string, unknown>;
  for (const def of ARMOR_KIT_CATALOG) {
    const direct = o[def.armorId];
    const prefixed = o[def.storageKey];
    const n = typeof direct === 'number' ? direct : prefixed;
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) {
      out[def.armorId] = Math.floor(n);
    }
  }
  return out;
}

/** Convertit un `ArmorStock` en entrées `armor:<id>` pour stockage dans `wallet.kits`. */
export function armorStockToStorageEntries(stock: ArmorStock): Record<string, number> {
  const out: Record<string, number> = {};
  for (const def of ARMOR_KIT_CATALOG) {
    const n = armorCount(stock, def.armorId);
    if (n > 0) out[def.storageKey] = n;
  }
  return out;
}

export function sanitizeArmorList(raw: unknown, max: number = ARMOR_LIMITS.maxDeployed): ArmorId[] {
  if (!Array.isArray(raw)) return [];
  const out: ArmorId[] = [];
  for (const id of raw) {
    if (out.length >= max) break;
    const def = getArmorKitDef(id);
    if (def) out.push(def.armorId);
  }
  return out;
}

function countArmorList(list: readonly ArmorId[]): Map<ArmorId, number> {
  const counts = new Map<ArmorId, number>();
  for (const id of list) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

export function missingArmors(stock: ArmorStock, list: readonly ArmorId[]): ArmorId[] {
  const missing: ArmorId[] = [];
  for (const [id, need] of countArmorList(list)) {
    const lack = need - armorCount(stock, id);
    for (let i = 0; i < lack; i += 1) missing.push(id);
  }
  return missing;
}

export function withdrawArmors(stock: ArmorStock, list: readonly ArmorId[]): ArmorStock {
  const next: ArmorStock = { ...sanitizeArmorStock(stock) };
  for (const [id, n] of countArmorList(list)) {
    next[id] = Math.max(0, armorCount(next, id) - n);
  }
  return sanitizeArmorStock(next);
}

export function depositArmors(stock: ArmorStock, list: readonly ArmorId[]): ArmorStock {
  const next: ArmorStock = { ...sanitizeArmorStock(stock) };
  for (const [id, n] of countArmorList(list)) {
    next[id] = armorCount(next, id) + n;
  }
  return sanitizeArmorStock(next);
}

export interface ArmorSettlement {
  returned: ArmorId[];
  lost: ArmorId[];
}

export function settleArmors(
  deployedRaw: unknown,
  survivorsRaw: unknown,
  salvagersAlive: number,
): ArmorSettlement {
  const deployed = sanitizeArmorList(deployedRaw);
  const survivors = sanitizeArmorList(survivorsRaw);
  const available = countArmorList(deployed);
  const cap = Math.max(0, Math.floor(Number.isFinite(salvagersAlive) ? salvagersAlive : 0));
  const returned: ArmorId[] = [];
  for (const id of survivors) {
    if (returned.length >= cap) break;
    const left = available.get(id) ?? 0;
    if (left <= 0) continue;
    available.set(id, left - 1);
    returned.push(id);
  }
  const lost: ArmorId[] = [];
  for (const [id, n] of available) {
    for (let i = 0; i < n; i += 1) lost.push(id);
  }
  return { returned, lost };
}

export type ArmorPurchaseErrorCode =
  | 'UNKNOWN_ARMOR'
  | 'LEVEL_LOCKED'
  | 'INVALID_QUANTITY'
  | 'STOCK_FULL'
  | 'INSUFFICIENT_FUNDS';

export interface ArmorPurchaseDecision {
  ok: boolean;
  armor: ArmorKitDef | null;
  quantity: number;
  price: number;
  errorCode?: ArmorPurchaseErrorCode;
  message: string;
}

export function evaluateArmorPurchase(
  armorId: unknown,
  quantityRaw: unknown,
  balance: number,
  stock: ArmorStock,
  completedLevels: number,
): ArmorPurchaseDecision {
  const armor = getArmorKitDef(armorId);
  const fail = (errorCode: ArmorPurchaseErrorCode, message: string, quantity = 0) => ({
    ok: false,
    armor,
    quantity,
    price: 0,
    errorCode,
    message,
  });
  if (!armor) return fail('UNKNOWN_ARMOR', 'Armure inconnue.');
  const quantity = typeof quantityRaw === 'number' ? quantityRaw : Number.NaN;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > ARMOR_LIMITS.maxPerPurchase) {
    return fail('INVALID_QUANTITY', `Quantité invalide (1 à ${ARMOR_LIMITS.maxPerPurchase}).`);
  }
  if (completedLevels < armor.requiredLevels) {
    return fail(
      'LEVEL_LOCKED',
      `Prérequis : ${armor.requiredLevels} contrat${armor.requiredLevels > 1 ? 's' : ''} rempli${armor.requiredLevels > 1 ? 's' : ''} (${completedLevels}/${armor.requiredLevels}).`,
      quantity,
    );
  }
  const owned = armorCount(stock, armor.armorId);
  if (owned + quantity > ARMOR_LIMITS.maxStockPerArmor) {
    return fail(
      'STOCK_FULL',
      `Stock plein : ${owned}/${ARMOR_LIMITS.maxStockPerArmor} ${armor.name}.`,
      quantity,
    );
  }
  const price = armor.price * quantity;
  if (balance < price) {
    return fail(
      'INSUFFICIENT_FUNDS',
      `Solde insuffisant : il manque ${price - balance} ¤ (${balance}/${price}).`,
      quantity,
    );
  }
  return {
    ok: true,
    armor,
    quantity,
    price,
    message: `${quantity} × ${armor.name} ajouté${quantity > 1 ? 's' : ''} à l’armurerie pour ${price} ¤.`,
  };
}

export interface ArmorBudgetResult {
  map: Record<string, ArmorId>;
  deployed: ArmorId[];
  lentCodes: string[];
  downgradedCodes: string[];
}

export function applyArmorBudget(
  desired: Record<string, ArmorId>,
  activeCodes: readonly string[],
  stock: ArmorStock,
  lent: ArmorStock = {},
): ArmorBudgetResult {
  const remStock: ArmorStock = { ...sanitizeArmorStock(stock) };
  const remLent: ArmorStock = { ...sanitizeArmorStock(lent) };
  const map: Record<string, ArmorId> = { ...desired };
  const deployed: ArmorId[] = [];
  const lentCodes: string[] = [];
  const downgradedCodes: string[] = [];

  for (const code of activeCodes) {
    const id = desired[code] ?? 'MEDIUM';
    if (!isConsumableArmor(id)) continue;
    if (armorCount(remLent, id) > 0) {
      remLent[id] = armorCount(remLent, id) - 1;
      lentCodes.push(code);
    } else if (armorCount(remStock, id) > 0) {
      remStock[id] = armorCount(remStock, id) - 1;
      deployed.push(id);
    } else {
      map[code] = 'MEDIUM';
      downgradedCodes.push(code);
    }
  }
  return { map, deployed, lentCodes, downgradedCodes };
}

export function armorsValue(list: readonly ArmorId[]): number {
  return list.reduce((sum, id) => sum + (getArmorKitDef(id)?.price ?? 0), 0);
}
