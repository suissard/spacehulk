import { sanitizeArmorStock, type ArmorStock } from '../economy/rules';
import {
  ECONOMY_SCHEMA_VERSION,
  ECONOMY_STORAGE_KEY,
  createEmptyEconomy,
  getShopItemById,
  parseEconomy,
  sanitizeLocalLedger,
  type EconomyData,
} from '../game/shop';
import { LOCAL_ARMOR_STOCK_KEY } from '../net/syncMerge';

function isFiniteNonNegInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function getDefaultStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadEconomy(
  storage: Pick<Storage, 'getItem'> | null | undefined = getDefaultStorage(),
): EconomyData {
  if (!storage) return createEmptyEconomy();
  try {
    return parseEconomy(storage.getItem(ECONOMY_STORAGE_KEY));
  } catch {
    return createEmptyEconomy();
  }
}

export function saveEconomy(
  data: EconomyData,
  storage: Pick<Storage, 'setItem'> | null | undefined = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    const cleanBalance = isFiniteNonNegInt(data.balance) ? Math.floor(data.balance) : 0;
    const cleanTotal = Math.max(
      cleanBalance,
      isFiniteNonNegInt(data.totalEarned) ? Math.floor(data.totalEarned) : cleanBalance,
    );
    const cleanIds = Array.from(
      new Set(data.purchasedIds.filter((id) => typeof id === 'string' && getShopItemById(id) !== null)),
    );
    const cleanLedger = sanitizeLocalLedger(data.ledger);
    storage.setItem(
      ECONOMY_STORAGE_KEY,
      JSON.stringify({
        version: ECONOMY_SCHEMA_VERSION,
        balance: cleanBalance,
        totalEarned: cleanTotal,
        purchasedIds: cleanIds,
        ...(cleanLedger.length > 0 ? { ledger: cleanLedger } : {}),
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/** Charge le stock local d'armures consommables (mode sans serveur). */
export function loadLocalArmorStock(
  storage: Pick<Storage, 'getItem'> | null | undefined = getDefaultStorage(),
): ArmorStock {
  if (!storage) return {};
  try {
    const raw = storage.getItem(LOCAL_ARMOR_STOCK_KEY);
    return raw ? sanitizeArmorStock(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

/** Enregistre le stock local d'armures consommables (mode sans serveur). */
export function saveLocalArmorStock(
  stock: ArmorStock,
  storage: Pick<Storage, 'setItem'> | null | undefined = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(LOCAL_ARMOR_STOCK_KEY, JSON.stringify(sanitizeArmorStock(stock)));
    return true;
  } catch {
    return false;
  }
}
