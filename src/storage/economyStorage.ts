import {
  ECONOMY_SCHEMA_VERSION,
  ECONOMY_STORAGE_KEY,
  createEmptyEconomy,
  getShopItemById,
  parseEconomy,
  type EconomyData,
} from '../game/shop';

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
    storage.setItem(
      ECONOMY_STORAGE_KEY,
      JSON.stringify({
        version: ECONOMY_SCHEMA_VERSION,
        balance: cleanBalance,
        totalEarned: cleanTotal,
        purchasedIds: cleanIds,
      }),
    );
    return true;
  } catch {
    return false;
  }
}
