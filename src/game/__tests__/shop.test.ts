import { describe, expect, it } from 'vitest';
import { CHAPTER_PRESETS, createDefaultPalette, hashPalette, isValidHexColor } from '../../paint/palette';
import {
  createEmptyProgression,
  recordMissionVictory,
  type ProgressionData,
} from '../../utils/progression';
import { loadEconomy, saveEconomy } from '../../storage/economyStorage';
import {
  ECONOMY_SCHEMA_VERSION,
  ECONOMY_STORAGE_KEY,
  SHOP_CATALOG,
  SHOP_CHAPTER_PRESETS,
  WEAPON_FINISHES,
  applyWeaponFinishToPalette,
  calculateMissionReward,
  createEmptyEconomy,
  creditCurrency,
  getPurchasedChapterPresets,
  getPurchasedLoadoutIds,
  getPurchasedWeaponFinishes,
  getShopItemById,
  getShopItemState,
  parseEconomy,
  purchaseShopItem,
  selectBuyableCount,
} from '../shop';
import { getNextRoleUnlock, getUnlockedLoadoutList, isLoadoutUnlocked } from '../unlocks';

function progressionWithLevels(count: number): ProgressionData {
  let prog = createEmptyProgression();
  for (let i = 1; i <= count; i++) {
    prog = recordMissionVictory(prog, {
      missionKey: `proc:${i}`,
      missionNumber: i,
      turns: 6,
      kills: 8,
      marinesAlive: 5,
    });
  }
  return prog;
}

describe('economy rewards and persistence (localStorage)', () => {
  it('computes tutorial, classic, and procedural rewards with intact and capped kill bonuses', () => {
    const tutoFirst = calculateMissionReward({
      isTutorial: true,
      isFirstClear: true,
      kills: 5,
      marinesAlive: 3,
      squadTotal: 3,
    });
    expect(tutoFirst).toEqual({
      base: 25,
      intactBonus: 0,
      killsBonus: 0,
      total: 25,
      isFirstClear: true,
    });

    const tutoReplay = calculateMissionReward({
      isTutorial: true,
      isFirstClear: false,
      kills: 5,
      marinesAlive: 3,
      squadTotal: 3,
    });
    expect(tutoReplay.total).toBe(5);

    const classicFirst = calculateMissionReward({
      isTutorial: false,
      isProcedural: false,
      isFirstClear: true,
      kills: 20, // 20*2 = 40 -> plafonné à 30
      marinesAlive: 5,
      squadTotal: 5,
    });
    expect(classicFirst).toEqual({
      base: 60,
      intactBonus: 15,
      killsBonus: 30,
      total: 105,
      isFirstClear: true,
    });

    const classicReplay = calculateMissionReward({
      isTutorial: false,
      isProcedural: false,
      isFirstClear: false,
      kills: 4,
      marinesAlive: 4,
      squadTotal: 5,
    });
    expect(classicReplay).toEqual({
      base: 21,
      intactBonus: 0,
      killsBonus: 8,
      total: 29,
      isFirstClear: false,
    });

    const procTier1 = calculateMissionReward({
      isProcedural: true,
      tier: 1,
      isFirstClear: true,
      kills: 0,
      marinesAlive: 3,
      squadTotal: 5,
    });
    expect(procTier1.base).toBe(55);

    const procTier5 = calculateMissionReward({
      isProcedural: true,
      tier: 5,
      isFirstClear: true,
      kills: 0,
      marinesAlive: 3,
      squadTotal: 5,
    });
    expect(procTier5.base).toBe(115);
  });

  it('persists economy to localStorage and recovers cleanly from corrupted or hostile storage', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    let econ = createEmptyEconomy();
    econ = creditCurrency(econ, 180);
    econ = creditCurrency(econ, -50);
    econ = creditCurrency(econ, Number.NaN);
    expect(econ.balance).toBe(180);
    expect(econ.totalEarned).toBe(180);

    const buy = purchaseShopItem(econ, 'role:HEAVY_FLAMER', createEmptyProgression());
    expect(buy.ok).toBe(true);
    expect(saveEconomy(buy.economy, storage)).toBe(true);
    expect(store.has(ECONOMY_STORAGE_KEY)).toBe(true);
    expect(loadEconomy(storage)).toEqual(buy.economy);

    // Corrupted inputs
    expect(parseEconomy(null)).toEqual(createEmptyEconomy());
    expect(parseEconomy('{broken')).toEqual(createEmptyEconomy());
    expect(parseEconomy('[]')).toEqual(createEmptyEconomy());
    expect(parseEconomy(JSON.stringify({ version: 99, balance: 500 }))).toEqual(createEmptyEconomy());

    // Negative / unknown / duplicated fields sanitized
    const sanitized = parseEconomy(
      JSON.stringify({
        version: ECONOMY_SCHEMA_VERSION,
        balance: -10,
        totalEarned: 25,
        purchasedIds: ['role:HEAVY_FLAMER', 'role:HEAVY_FLAMER', 'unknown:item', 42],
      }),
    );
    expect(sanitized.balance).toBe(0);
    expect(sanitized.totalEarned).toBe(25);
    expect(sanitized.purchasedIds).toEqual(['role:HEAVY_FLAMER']);

    // Storage throwing quota / security error
    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadEconomy(throwingStorage)).toEqual(createEmptyEconomy());
    expect(saveEconomy(econ, throwingStorage)).toBe(false);
  });
});

describe('shop purchases, prerequisites, and unlocks coherence', () => {
  it('handles valid purchase, insufficient funds, duplicate purchase, and missing prerequisites', () => {
    const emptyProg = createEmptyProgression();

    // Solde insuffisant
    const poor = creditCurrency(createEmptyEconomy(), 40);
    const failFunds = purchaseShopItem(poor, 'role:HEAVY_FLAMER', emptyProg);
    expect(failFunds.ok).toBe(false);
    expect(failFunds.errorCode).toBe('INSUFFICIENT_FUNDS');
    expect(failFunds.economy.balance).toBe(40);

    // Prérequis de niveaux manquant (ASSAULT_CANNON exige 1 niveau)
    const rich = creditCurrency(createEmptyEconomy(), 500);
    const failLevel = purchaseShopItem(rich, 'role:ASSAULT_CANNON', emptyProg);
    expect(failLevel.ok).toBe(false);
    expect(failLevel.errorCode).toBe('PREREQUISITE_MISSING');
    expect(failLevel.economy.balance).toBe(500);

    // Prérequis de rôle manquant (weapon:pyro-forge exige HEAVY_FLAMER)
    const failRoleReq = purchaseShopItem(rich, 'weapon:pyro-forge', emptyProg);
    expect(failRoleReq.ok).toBe(false);
    expect(failRoleReq.errorCode).toBe('PREREQUISITE_MISSING');

    // Achat valide de HEAVY_FLAMER puis déblocage de weapon:pyro-forge
    const buyFlamer = purchaseShopItem(rich, 'role:HEAVY_FLAMER', emptyProg);
    expect(buyFlamer.ok).toBe(true);
    expect(buyFlamer.economy.balance).toBe(500 - 75);
    expect(buyFlamer.economy.purchasedIds).toContain('role:HEAVY_FLAMER');

    // Achat en doublon refusé
    const buyDuplicate = purchaseShopItem(buyFlamer.economy, 'role:HEAVY_FLAMER', emptyProg);
    expect(buyDuplicate.ok).toBe(false);
    expect(buyDuplicate.errorCode).toBe('ALREADY_OWNED');
    expect(buyDuplicate.economy.balance).toBe(425);

    // Maintenant weapon:pyro-forge devient achetable grâce au rôle acheté
    const buyPyro = purchaseShopItem(buyFlamer.economy, 'weapon:pyro-forge', emptyProg);
    expect(buyPyro.ok).toBe(true);
    expect(buyPyro.economy.balance).toBe(425 - 120);

    // Article inconnu
    const unknown = purchaseShopItem(rich, 'does:not:exist', emptyProg);
    expect(unknown.ok).toBe(false);
    expect(unknown.errorCode).toBe('UNKNOWN_ITEM');
  });

  it('marks progression-unlocked roles as already owned and keeps unlocks.ts coherent', () => {
    const prog1 = progressionWithLevels(1); // débloque HEAVY_FLAMER gratuitement
    const rich = creditCurrency(createEmptyEconomy(), 500);
    const flamerItem = getShopItemById('role:HEAVY_FLAMER')!;
    const evalFlamer = getShopItemState(flamerItem, rich, prog1);
    expect(evalFlamer.status).toBe('owned');
    expect(evalFlamer.ownedViaProgression).toBe(true);
    expect(evalFlamer.canBuy).toBe(false);

    const buyAttempt = purchaseShopItem(rich, 'role:HEAVY_FLAMER', prog1);
    expect(buyAttempt.ok).toBe(false);
    expect(buyAttempt.errorCode).toBe('ALREADY_OWNED');

    // Un rôle acheté en boutique complète unlocks.ts sans casser l'API existante
    const emptyProg = createEmptyProgression();
    const bought = purchaseShopItem(rich, 'role:CHAINFIST', emptyProg);
    expect(bought.ok).toBe(true);
    const purchasedLoadouts = getPurchasedLoadoutIds(bought.economy);
    expect(purchasedLoadouts).toEqual(['CHAINFIST']);

    expect(isLoadoutUnlocked('CHAINFIST', emptyProg)).toBe(false);
    expect(isLoadoutUnlocked('CHAINFIST', emptyProg, purchasedLoadouts)).toBe(true);
    expect(getUnlockedLoadoutList(emptyProg, purchasedLoadouts)).toContain('CHAINFIST');
    expect(getNextRoleUnlock(emptyProg, purchasedLoadouts)?.loadoutId).toBe('HEAVY_FLAMER');
  });

  it('verifies catalog integrity, unique chapter hashes, and cosmetic weapon finishes', () => {
    const ids = SHOP_CATALOG.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of SHOP_CATALOG) {
      expect(item.price).toBeGreaterThan(0);
      expect(Number.isInteger(item.price)).toBe(true);
    }

    const baseHashes = new Set(CHAPTER_PRESETS.map((c) => hashPalette(c.palette)));
    const shopHashes = new Set(SHOP_CHAPTER_PRESETS.map((c) => hashPalette(c.palette)));
    expect(shopHashes.size).toBe(SHOP_CHAPTER_PRESETS.length);
    for (const h of shopHashes) {
      expect(baseHashes.has(h)).toBe(false);
    }

    const basePalette = createDefaultPalette();
    for (const finish of WEAPON_FINISHES) {
      const updated = applyWeaponFinishToPalette(basePalette, finish);
      expect(updated.tronc).toBe(basePalette.tronc);
      expect(updated.casque).toBe(basePalette.casque);
      expect(isValidHexColor(updated.armeDroite)).toBe(true);
      expect(isValidHexColor(updated.armeGaucheEnergie)).toBe(true);
    }

    let econ = creditCurrency(createEmptyEconomy(), 500);
    const prog3 = progressionWithLevels(3);
    econ = purchaseShopItem(econ, 'skin:sanguinary-gold', prog3).economy;
    econ = purchaseShopItem(econ, 'weapon:bolter-or', prog3).economy;
    expect(getPurchasedChapterPresets(econ).map((c) => c.id)).toEqual(['sanguinary-gold']);
    expect(getPurchasedWeaponFinishes(econ).map((w) => w.id)).toEqual(['bolter-or']);
  });

  it('returns 0 buyable items in guest/offline modes and counts accurately in online/local modes (M3)', () => {
    const rich = creditCurrency(createEmptyEconomy(), 500);
    const prog = progressionWithLevels(5);
    expect(selectBuyableCount(rich, prog, 'guest')).toBe(0);
    expect(selectBuyableCount(rich, prog, 'offline')).toBe(0);
    const onlineCount = selectBuyableCount(rich, prog, 'online');
    const localCount = selectBuyableCount(rich, prog, 'local');
    expect(onlineCount).toBeGreaterThan(0);
    expect(onlineCount).toBe(localCount);
    expect(selectBuyableCount(createEmptyEconomy(), prog, 'online')).toBe(0);
  });
});
