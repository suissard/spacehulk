import { describe, expect, it } from 'vitest';
import {
  KIT_CATALOG,
  KIT_LIMITS,
  STANDARD_ISSUE_LOADOUTS,
  applyKitBudget,
  depositKits,
  evaluateKitPurchase,
  isConsumableKit,
  kitsValue,
  missingKits,
  sanitizeKitList,
  sanitizeKitStock,
  settleKits,
  withdrawKits,
} from '../kits';
import { calculateMissionReward } from '../catalogMeta';
import { isRoleUnlockedForKits } from '../rules';
import { getActiveSlotCodes, getMissionLentKits, planSquadDeployment, survivingKitsOf } from '../deployment';
import { computeDifficultyProfile } from '../../game/generator/difficulty';
import { MISSIONS } from '../../game/missions';
import { getRoleUnlockRule } from '../../game/unlocks';
import type { LoadoutId, MissionDef } from '../../game/types';

describe('dotations : catalogue', () => {
  it("l'équipement réglementaire n'est jamais consommable", () => {
    for (const id of STANDARD_ISSUE_LOADOUTS) expect(isConsumableKit(id)).toBe(false);
    expect(isConsumableKit('HEAVY_FLAMER')).toBe(true);
    expect(isConsumableKit('nope')).toBe(false);
  });

  it('assainit stock et listes (clés inconnues, négatifs, flottants, longueur)', () => {
    expect(
      sanitizeKitStock({ HEAVY_FLAMER: 2.7, CHAINFIST: -1, STORM_BOLTER: 4, X: 9, LIBRARIAN: '3' }),
    ).toEqual({ HEAVY_FLAMER: 2 });
    expect(sanitizeKitStock(null)).toEqual({});
    expect(sanitizeKitList(['HEAVY_FLAMER', 'STORM_BOLTER', 42, 'CHAINFIST'])).toEqual([
      'HEAVY_FLAMER',
      'CHAINFIST',
    ]);
    expect(sanitizeKitList(Array(9).fill('CHAINFIST'))).toHaveLength(KIT_LIMITS.maxDeployed);
  });

  it('retrait / dépôt / manquants', () => {
    const stock = { HEAVY_FLAMER: 2, CHAINFIST: 1 };
    expect(missingKits(stock, ['HEAVY_FLAMER', 'CHAINFIST', 'CHAINFIST'])).toEqual(['CHAINFIST']);
    expect(withdrawKits(stock, ['HEAVY_FLAMER', 'CHAINFIST'])).toEqual({ HEAVY_FLAMER: 1 });
    expect(depositKits({}, ['LIBRARIAN', 'LIBRARIAN'])).toEqual({ LIBRARIAN: 2 });
  });
});

describe('dotations : bilan de fin de mission', () => {
  it('rend les survivants, perd les morts', () => {
    expect(settleKits(['HEAVY_FLAMER', 'CHAINFIST'], ['HEAVY_FLAMER'], 4)).toEqual({
      returned: ['HEAVY_FLAMER'],
      lost: ['CHAINFIST'],
    });
  });

  it("ne rend jamais plus que ce qui a été engagé, ni plus d'une par survivant", () => {
    expect(
      settleKits(['HEAVY_FLAMER'], ['HEAVY_FLAMER', 'HEAVY_FLAMER', 'LIBRARIAN'], 5).returned,
    ).toEqual(['HEAVY_FLAMER']);
    expect(settleKits(['CHAINFIST', 'LIBRARIAN'], ['CHAINFIST', 'LIBRARIAN'], 1)).toEqual({
      returned: ['CHAINFIST'],
      lost: ['LIBRARIAN'],
    });
    expect(settleKits(null, ['CHAINFIST'], 5)).toEqual({ returned: [], lost: [] });
  });
});

describe('dotations : achat', () => {
  const ok = (q: number, balance = 1000, stock = {}) =>
    evaluateKitPurchase('HEAVY_FLAMER', q, balance, stock, true);

  it('prix serveur = prix unitaire × quantité', () => {
    const d = ok(3);
    expect(d.ok).toBe(true);
    expect(d.price).toBe(45);
  });

  it('refuse rôle verrouillé, quantité invalide, arsenal plein, solde insuffisant', () => {
    expect(evaluateKitPurchase('LIBRARIAN', 1, 1000, {}, false).errorCode).toBe('ROLE_LOCKED');
    expect(ok(0).errorCode).toBe('INVALID_QUANTITY');
    expect(ok(1.5).errorCode).toBe('INVALID_QUANTITY');
    expect(ok(KIT_LIMITS.maxPerPurchase + 1).errorCode).toBe('INVALID_QUANTITY');
    expect(ok(2, 1000, { HEAVY_FLAMER: 9 }).errorCode).toBe('STOCK_FULL');
    expect(ok(1, 14).errorCode).toBe('INSUFFICIENT_FUNDS');
    expect(evaluateKitPurchase('STORM_BOLTER', 1, 1000, {}, true).errorCode).toBe('UNKNOWN_KIT');
  });

  it('rôle débloqué par missions validées ou licence achetée', () => {
    expect(isRoleUnlockedForKits('CHAINFIST', [], [])).toBe(false);
    expect(isRoleUnlockedForKits('CHAINFIST', ['role:CHAINFIST'], [])).toBe(true);
    expect(isRoleUnlockedForKits('CHAINFIST', [], ['proc:1', 'proc:2'])).toBe(true);
  });
});

describe('dotations : équilibrage', () => {
  const rewards = {
    replayTier1: calculateMissionReward({
      isProcedural: true,
      tier: 1,
      isFirstClear: false,
      kills: 8,
      marinesAlive: 4,
      squadTotal: 5,
    }).total,
    firstClearTier3: calculateMissionReward({
      isProcedural: true,
      tier: 3,
      isFirstClear: true,
      kills: 10,
      marinesAlive: 4,
      squadTotal: 5,
    }).total,
  };

  /** Gain d'une victoire rejouée (8 éliminations, 1 mort) au palier où le rôle se débloque. */
  const replayIncomeAtUnlock = (id: LoadoutId) => {
    const levels = getRoleUnlockRule(id).minLevelsCompleted;
    return calculateMissionReward({
      isProcedural: true,
      tier: computeDifficultyProfile(Math.max(1, levels)).tier,
      isFirstClear: false,
      kills: 8,
      marinesAlive: 4,
      squadTotal: 5,
    }).total;
  };

  it('perte moyenne (2 spécialistes, 25 % de pertes) ≤ ⅓ d’un rejeu au palier de déblocage', () => {
    for (const kit of KIT_CATALOG) {
      const expectedLoss = 2 * 0.25 * kit.price;
      expect(expectedLoss / replayIncomeAtUnlock(kit.loadoutId)).toBeLessThanOrEqual(1 / 3);
    }
  });

  it('une dotation reste un vrai coût : au moins ⅓ d’un rejeu de palier 1', () => {
    for (const kit of KIT_CATALOG) {
      expect(kit.price * 3).toBeGreaterThanOrEqual(rewards.replayTier1);
    }
  });

  it("déroute de l'escouade la plus chère ≈ 1 première victoire de palier 3", () => {
    const priciest = [...KIT_CATALOG].sort((a, b) => b.price - a.price).slice(0, 5);
    const wipe = kitsValue(priciest.map((k) => k.loadoutId));
    expect(wipe).toBeLessThanOrEqual(1.25 * rewards.firstClearTier3);
  });
});

describe('dotations : déploiement', () => {
  const mission = MISSIONS.find((m) => !m.isTutorial && m.winType !== 'PURGE_ROOM') as MissionDef;
  const purge = MISSIONS.find((m) => m.winType === 'PURGE_ROOM') as MissionDef | undefined;
  const all: LoadoutId[] = [...STANDARD_ISSUE_LOADOUTS, ...KIT_CATALOG.map((k) => k.loadoutId)];
  const codes = getActiveSlotCodes(mission);
  const squad = Object.fromEntries(
    codes.map((c, i) => [c, i === 0 ? 'SERGEANT_SWORD' : 'CHAINFIST']),
  ) as Record<string, LoadoutId>;

  it('sans dotations exigées (stock null) : composition inchangée, rien engagé', () => {
    const plan = planSquadDeployment(mission, squad, all, null);
    expect(plan.loadouts).toBe(squad);
    expect(plan.deployedKits).toEqual([]);
  });

  it('stock partiel : les premiers emplacements sont équipés, les autres au Fulgurant', () => {
    const plan = planSquadDeployment(mission, squad, all, { CHAINFIST: 2 });
    expect(plan.deployedKits).toEqual(['CHAINFIST', 'CHAINFIST']);
    expect(plan.downgradedCodes).toHaveLength(codes.length - 3);
    for (const code of plan.downgradedCodes) expect(plan.loadouts?.[code]).toBe('STORM_BOLTER');
    expect(plan.loadouts?.[codes[0]]).toBe('SERGEANT_SWORD');
  });

  it('applyKitBudget consomme le prêt avant le stock', () => {
    const r = applyKitBudget({ A: 'HEAVY_FLAMER', B: 'CHAINFIST' }, ['A', 'B'], { CHAINFIST: 1, HEAVY_FLAMER: 3 }, { HEAVY_FLAMER: 1 });
    expect(r.lentCodes).toEqual(['A']);
    expect(r.deployed).toEqual(['CHAINFIST']);
  });

  it.runIf(purge !== undefined)('mission Purge : le Lance-Flammes imposé est prêté, même sans stock', () => {
    const p = purge as MissionDef;
    expect(getMissionLentKits(p)).toEqual({ HEAVY_FLAMER: 1 });
    const plan = planSquadDeployment(p, null, all, {});
    const flamerCodes = Object.entries(plan.loadouts ?? {}).filter(([, id]) => id === 'HEAVY_FLAMER');
    expect(flamerCodes).toHaveLength(1);
    expect(plan.lentCodes).toEqual([flamerCodes[0][0]]);
    expect(plan.deployedKits).not.toContain('HEAVY_FLAMER');
  });

  it('survivants : exclut morts, prêts et équipement réglementaire', () => {
    expect(
      survivingKitsOf(
        [
          { code: 'L', alive: true, loadout: 'SERGEANT_SWORD' },
          { code: 'Z', alive: true, loadout: 'HEAVY_FLAMER' },
          { code: 'G', alive: false, loadout: 'CHAINFIST' },
          { code: 'D', alive: true, loadout: 'LIBRARIAN' },
        ],
        ['Z'],
      ),
    ).toEqual(['LIBRARIAN']);
  });
});
