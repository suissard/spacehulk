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
import {
  getActiveSlotCodes,
  getMissionLentKits,
  planSquadDeployment,
  survivingKitsOf,
} from '../deployment';
import { computeDifficultyProfile } from '../../game/generator/difficulty';

import { getRoleUnlockRule } from '../../game/unlocks';
import type { LoadoutId, MissionDef } from '../../game/types';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';

describe('dotations : catalogue', () => {
  it("l'équipement standard n'est jamais consommable", () => {
    for (const id of STANDARD_ISSUE_LOADOUTS) expect(isConsumableKit(id)).toBe(false);
    expect(isConsumableKit('TORCH_PURGER')).toBe(true);
    expect(isConsumableKit('nope')).toBe(false);
  });

  it('assainit stock et listes (clés inconnues, négatifs, flottants, longueur)', () => {
    expect(
      sanitizeKitStock({
        TORCH_PURGER: 2.7,
        BREACH_SAW: -1,
        HEAVY_RIVETER: 4,
        X: 9,
        CEM_OPERATOR: '3',
      }),
    ).toEqual({ TORCH_PURGER: 2 });
    expect(sanitizeKitStock(null)).toEqual({});
    expect(sanitizeKitList(['TORCH_PURGER', 'HEAVY_RIVETER', 42, 'BREACH_SAW'])).toEqual([
      'TORCH_PURGER',
      'BREACH_SAW',
    ]);
    expect(sanitizeKitList(Array(9).fill('BREACH_SAW'))).toHaveLength(KIT_LIMITS.maxDeployed);
  });

  it('retrait / dépôt / manquants', () => {
    const stock = { TORCH_PURGER: 2, BREACH_SAW: 1 };
    expect(missingKits(stock, ['TORCH_PURGER', 'BREACH_SAW', 'BREACH_SAW'])).toEqual([
      'BREACH_SAW',
    ]);
    expect(withdrawKits(stock, ['TORCH_PURGER', 'BREACH_SAW'])).toEqual({ TORCH_PURGER: 1 });
    expect(depositKits({}, ['CEM_OPERATOR', 'CEM_OPERATOR'])).toEqual({ CEM_OPERATOR: 2 });
  });
});

describe('dotations : bilan de fin de mission', () => {
  it('rend les survivants, perd les morts', () => {
    expect(settleKits(['TORCH_PURGER', 'BREACH_SAW'], ['TORCH_PURGER'], 4)).toEqual({
      returned: ['TORCH_PURGER'],
      lost: ['BREACH_SAW'],
    });
  });

  it("ne rend jamais plus que ce qui a été engagé, ni plus d'une par survivant", () => {
    expect(
      settleKits(['TORCH_PURGER'], ['TORCH_PURGER', 'TORCH_PURGER', 'CEM_OPERATOR'], 5).returned,
    ).toEqual(['TORCH_PURGER']);
    expect(settleKits(['BREACH_SAW', 'CEM_OPERATOR'], ['BREACH_SAW', 'CEM_OPERATOR'], 1)).toEqual({
      returned: ['BREACH_SAW'],
      lost: ['CEM_OPERATOR'],
    });
    expect(settleKits(null, ['BREACH_SAW'], 5)).toEqual({ returned: [], lost: [] });
  });
});

describe('dotations : achat', () => {
  const ok = (q: number, balance = 1000, stock = {}) =>
    evaluateKitPurchase('TORCH_PURGER', q, balance, stock, true);

  it('prix serveur = prix unitaire × quantité', () => {
    const d = ok(3);
    expect(d.ok).toBe(true);
    expect(d.price).toBe(45);
  });

  it('refuse rôle verrouillé, quantité invalide, soute pleine, solde insuffisant', () => {
    expect(evaluateKitPurchase('CEM_OPERATOR', 1, 1000, {}, false).errorCode).toBe('ROLE_LOCKED');
    expect(ok(0).errorCode).toBe('INVALID_QUANTITY');
    expect(ok(1.5).errorCode).toBe('INVALID_QUANTITY');
    expect(ok(KIT_LIMITS.maxPerPurchase + 1).errorCode).toBe('INVALID_QUANTITY');
    expect(ok(2, 1000, { TORCH_PURGER: 9 }).errorCode).toBe('STOCK_FULL');
    expect(ok(1, 14).errorCode).toBe('INSUFFICIENT_FUNDS');
    expect(evaluateKitPurchase('HEAVY_RIVETER', 1, 1000, {}, true).errorCode).toBe('UNKNOWN_KIT');
  });

  it('rôle débloqué uniquement par contrats validés ou Chantier IV (A4 : plus de licence boutique)', () => {
    expect(isRoleUnlockedForKits('BREACH_SAW', [], [])).toBe(false);
    expect(isRoleUnlockedForKits('BREACH_SAW', ['role:BREACH_SAW'], [])).toBe(false);
    expect(isRoleUnlockedForKits('BREACH_SAW', [], ['proc:1', 'proc:2'])).toBe(true);
    expect(isRoleUnlockedForKits('TORCH_PURGER', [], ['tuto:tuto4'])).toBe(true);
  });
});

describe('dotations : équilibrage', () => {
  const rewards = {
    replayTier1: calculateMissionReward({
      isProcedural: true,
      tier: 1,
      isFirstClear: false,
      kills: 8,
      salvagersAlive: 4,
      squadTotal: 5,
    }).total,
    firstClearTier3: calculateMissionReward({
      isProcedural: true,
      tier: 3,
      isFirstClear: true,
      kills: 10,
      salvagersAlive: 4,
      squadTotal: 5,
    }).total,
  };

  /** Gain d'une victoire rejouée (8 éliminations, 1 perte) au palier où le rôle se débloque. */
  const replayIncomeAtUnlock = (id: LoadoutId) => {
    const levels = getRoleUnlockRule(id).minLevelsCompleted;
    return calculateMissionReward({
      isProcedural: true,
      tier: computeDifficultyProfile(Math.max(1, levels)).tier,
      isFirstClear: false,
      kills: 8,
      salvagersAlive: 4,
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

  it("déroute de l'équipe la plus chère ≈ 1 première victoire de palier 3", () => {
    const priciest = [...KIT_CATALOG].sort((a, b) => b.price - a.price).slice(0, 5);
    const wipe = kitsValue(priciest.map((k) => k.loadoutId));
    expect(wipe).toBeLessThanOrEqual(1.25 * rewards.firstClearTier3);
  });
});

describe('dotations : déploiement', () => {
  const mission = REFERENCE_MISSIONS.find(
    (m) => !m.isTutorial && m.winType !== 'PURGE_ROOM',
  ) as MissionDef;
  const purge = REFERENCE_MISSIONS.find((m) => m.winType === 'PURGE_ROOM') as
    MissionDef | undefined;
  const all: LoadoutId[] = [...STANDARD_ISSUE_LOADOUTS, ...KIT_CATALOG.map((k) => k.loadoutId)];
  const codes = getActiveSlotCodes(mission);
  const squad = Object.fromEntries(
    codes.map((c, i) => [c, i === 0 ? 'FOREMAN_CUTTER' : 'BREACH_SAW']),
  ) as Record<string, LoadoutId>;

  it('sans dotations exigées (stock null) : composition inchangée, rien engagé', () => {
    const plan = planSquadDeployment(mission, squad, all, null);
    expect(plan.loadouts).toBe(squad);
    expect(plan.deployedKits).toEqual([]);
  });

  it('stock partiel : les premiers emplacements sont équipés, les autres au Rivetier Lourd', () => {
    const plan = planSquadDeployment(mission, squad, all, { BREACH_SAW: 2 });
    expect(plan.deployedKits).toEqual(['BREACH_SAW', 'BREACH_SAW']);
    expect(plan.downgradedCodes).toHaveLength(codes.length - 3);
    for (const code of plan.downgradedCodes) expect(plan.loadouts?.[code]).toBe('HEAVY_RIVETER');
    expect(plan.loadouts?.[codes[0]]).toBe('FOREMAN_CUTTER');
  });

  it('applyKitBudget consomme le prêt avant le stock', () => {
    const r = applyKitBudget(
      { A: 'TORCH_PURGER', B: 'BREACH_SAW' },
      ['A', 'B'],
      { BREACH_SAW: 1, TORCH_PURGER: 3 },
      { TORCH_PURGER: 1 },
    );
    expect(r.lentCodes).toEqual(['A']);
    expect(r.deployed).toEqual(['BREACH_SAW']);
  });

  it.runIf(purge !== undefined)(
    'contrat Purge : le Chalumeau Purgeur imposé est prêté, même sans stock',
    () => {
      const p = purge as MissionDef;
      expect(getMissionLentKits(p)).toEqual({ TORCH_PURGER: 1 });
      const plan = planSquadDeployment(p, null, all, {});
      const torchCodes = Object.entries(plan.loadouts ?? {}).filter(
        ([, id]) => id === 'TORCH_PURGER',
      );
      expect(torchCodes).toHaveLength(1);
      expect(plan.lentCodes).toEqual([torchCodes[0][0]]);
      expect(plan.deployedKits).not.toContain('TORCH_PURGER');
    },
  );

  it('survivants : exclut morts, prêts et équipement standard', () => {
    expect(
      survivingKitsOf(
        [
          { code: 'L', alive: true, loadout: 'FOREMAN_CUTTER' },
          { code: 'Z', alive: true, loadout: 'TORCH_PURGER' },
          { code: 'G', alive: false, loadout: 'BREACH_SAW' },
          { code: 'D', alive: true, loadout: 'CEM_OPERATOR' },
        ],
        ['Z'],
      ),
    ).toEqual(['CEM_OPERATOR']);
  });
});
