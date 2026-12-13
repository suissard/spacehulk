import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArmorArmory } from '../../components/ArmorArmory';
import { KitArmory } from '../../components/KitArmory';
import {
  getFilteredMemberArmors,
  getFilteredMemberWeapons,
} from '../../components/ux/memberEquipmentFilter';
import { MemberEquipmentPickerModal } from '../../components/ux/MemberEquipmentPickerModal';
import { ARMOR_ORDER } from '../../game/armors';
import { createEmptyEconomy, purchaseShopItem, SHOP_CATALOG } from '../../game/shop';
import { LOADOUT_ORDER } from '../../game/squad';
import type { LoadoutId } from '../../game/types';
import * as economyContextModule from '../../hooks/useEconomyContext';
import { UiPreferencesProvider } from '../../hooks/useUiPreferencesContext';
import { ARMOR_LIMITS, evaluateArmorPurchase, isConsumableArmor } from '../armors';
import { evaluateKitPurchase, isConsumableKit, KIT_LIMITS } from '../kits';
import { isRoleUnlockedForKits, progressionFromKeys } from '../rules';
import { getEquipmentUnlockState } from '../unlockState';

describe('Unification déblocage / affichage / achat (fix(deblocage))', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('couvre exactement les 3 états (locked avec Contrat N, unlocked achetable, owned)', () => {
    const emptyProg = progressionFromKeys([]);
    const richBalance = 1000;

    // 1. Verrouillé : armure SUPER_HEAVY (contrat 2) et kit TORCH_PURGER (contrat 2 / tuto4)
    const lockedArmor = getEquipmentUnlockState(
      { kind: 'armor', armorId: 'SUPER_HEAVY', quantity: 1 },
      { progression: emptyProg, balance: richBalance },
    );
    expect(lockedArmor.status).toBe('locked');
    expect(lockedArmor.unlocked).toBe(false);
    expect(lockedArmor.canBuy).toBe(false);
    expect(lockedArmor.unlockRequirementText).toContain('Débloqué au contrat 2');

    const lockedKit = getEquipmentUnlockState(
      { kind: 'kit', loadoutId: 'TORCH_PURGER', quantity: 1 },
      { progression: emptyProg, balance: richBalance },
    );
    expect(lockedKit.status).toBe('locked');
    expect(lockedKit.unlocked).toBe(false);
    expect(lockedKit.canBuy).toBe(false);
    expect(lockedKit.unlockRequirementText).toContain('Débloqué au contrat 1');

    const lockedBreach = getEquipmentUnlockState(
      { kind: 'kit', loadoutId: 'BREACH_SAW', quantity: 1 },
      { progression: emptyProg, balance: richBalance },
    );
    expect(lockedBreach.unlockRequirementText).toContain('Débloqué au contrat 2');

    // 2. Débloqué (achetable) après 2 contrats remplis
    const twoContracts = progressionFromKeys(['proc:1', 'proc:2']);
    const unlockedArmor = getEquipmentUnlockState(
      { kind: 'armor', armorId: 'SUPER_HEAVY', quantity: 1 },
      { progression: twoContracts, balance: richBalance },
    );
    expect(unlockedArmor.status).toBe('unlocked');
    expect(unlockedArmor.unlocked).toBe(true);
    expect(unlockedArmor.canBuy).toBe(true);

    // 3. Déjà possédé : armure standard gratuite, cosmétique acheté, ou stock consommable plein
    const stdArmor = getEquipmentUnlockState(
      { kind: 'armor', armorId: 'MEDIUM', quantity: 1 },
      { progression: emptyProg, balance: 0 },
    );
    expect(stdArmor.status).toBe('owned');
    expect(stdArmor.owned).toBe(true);
    expect(stdArmor.canBuy).toBe(false);

    const ownedCosmetic = getEquipmentUnlockState(
      { kind: 'shop', item: SHOP_CATALOG[0] },
      {
        progression: twoContracts,
        balance: richBalance,
        purchasedIds: [SHOP_CATALOG[0].id],
      },
    );
    expect(ownedCosmetic.status).toBe('owned');
    expect(ownedCosmetic.owned).toBe(true);
    expect(ownedCosmetic.canBuy).toBe(false);

    const fullStockArmor = getEquipmentUnlockState(
      { kind: 'armor', armorId: 'SUPER_HEAVY', quantity: 1 },
      {
        progression: twoContracts,
        balance: richBalance,
        armorStock: { SUPER_HEAVY: ARMOR_LIMITS.maxStockPerArmor },
      },
    );
    expect(fullStockArmor.status).toBe('owned');
    expect(fullStockArmor.owned).toBe(true);
    expect(fullStockArmor.canBuy).toBe(false);
    expect(fullStockArmor.errorCode).toBe('STOCK_FULL');
  });

  it('non-régression progression réaliste : tout équipement affiché comme débloqué est achetable sans divergence', () => {
    const milestones: readonly string[][] = [
      [],
      ['tuto:tuto1', 'tuto:tuto4', 'proc:1'],
      ['tuto:tuto1', 'tuto:tuto4', 'proc:1', 'proc:2', 'proc:3', 'proc:4'],
      ['tuto:tuto1', 'tuto:tuto4', 'proc:1', 'proc:2', 'proc:3', 'proc:4', 'proc:5', 'proc:6', 'proc:8'],
    ];

    for (const keys of milestones) {
      const progression = progressionFromKeys(keys);
      const economy = { ...createEmptyEconomy(), balance: 1000 };
      const completed = keys.filter((k) => !k.startsWith('tuto:')).length;
      const armorsSystemUnlocked = completed >= 4;

      // Armures : si getEquipmentUnlockState l'affiche débloquée, evaluateArmorPurchase l'accepte
      for (const armorId of ARMOR_ORDER) {
        const uiState = getEquipmentUnlockState(
          { kind: 'armor', armorId, quantity: 1 },
          { progression, balance: 1000, armorStock: {}, armorsSystemUnlocked },
        );
        if (isConsumableArmor(armorId) && uiState.unlocked && uiState.canBuy) {
          const buy = evaluateArmorPurchase(armorId, 1, 1000, {}, completed);
          expect(buy.ok, `${armorId} à ${keys.join(',')}`).toBe(true);
        }
      }

      // Kits / dotations : si visible débloqué, isRoleUnlockedForKits + evaluateKitPurchase acceptent
      for (const loadoutId of LOADOUT_ORDER) {
        const uiState = getEquipmentUnlockState(
          { kind: 'kit', loadoutId, quantity: 1 },
          { progression, balance: 1000, kitStock: {} },
        );
        if (isConsumableKit(loadoutId)) {
          expect(isRoleUnlockedForKits(loadoutId, [], keys)).toBe(uiState.unlocked);
          if (uiState.canBuy) {
            const buy = evaluateKitPurchase(
              loadoutId,
              1,
              1000,
              {},
              isRoleUnlockedForKits(loadoutId, [], keys),
            );
            expect(buy.ok, `${loadoutId} à ${keys.join(',')}`).toBe(true);
          }
        }
      }

      // Cosmétiques / livrées atelier
      for (const item of SHOP_CATALOG) {
        const uiState = getEquipmentUnlockState(
          { kind: 'shop', item },
          { progression, balance: 1000, purchasedIds: [] },
        );
        if (uiState.canBuy) {
          const buy = purchaseShopItem(economy, item.id, progression);
          expect(buy.ok, `${item.id} à ${keys.join(',')}`).toBe(true);
        }
      }

      // Filtre sélecteur Ferrailleur (sur toutes les armures compatibles)
      for (const armorId of ARMOR_ORDER) {
        const weapons = getFilteredMemberWeapons({
          memberArmorId: armorId,
          currentLoadoutId: 'HEAVY_RIVETER',
          individual: null,
          progression,
          mandatoryIds: new Set(),
          kitStock: {},
          kitsEnforced: true,
          balance: 1000,
          canTransact: true,
        });
        for (const opt of weapons.items) {
          if (opt.needsPurchase) {
            expect(opt.canBuyNow, `arme visible ${opt.loadoutId}`).toBe(true);
            const roleOk = isRoleUnlockedForKits(opt.loadoutId, [], keys);
            expect(evaluateKitPurchase(opt.loadoutId, 1, 1000, {}, roleOk).ok).toBe(true);
          }
        }
        const armors = getFilteredMemberArmors({
          memberLoadoutId: 'HEAVY_RIVETER',
          currentArmorId: 'MEDIUM',
          completedLevels: completed,
          armorStock: { LIGHT: 1 },
          armorsEnforced: true,
          armorsSystemUnlocked,
          balance: 1000,
          canTransact: true,
        });
        for (const opt of armors.items) {
          if (opt.needsPurchase) {
            expect(opt.canBuyNow, `armure visible ${opt.armorId}`).toBe(true);
            expect(evaluateArmorPurchase(opt.armorId, 1, 1000, { LIGHT: 1 }, completed).ok).toBe(
              true,
            );
          }
        }
      }
    }

    // Cas limite important : un ancien rôle "role:*" local ne fausse plus l'état débloqué
    const weaponsWithLegacyRole = getFilteredMemberWeapons({
      memberArmorId: 'HEAVY',
      currentLoadoutId: 'HEAVY_RIVETER',
      individual: null,
      progression: progressionFromKeys([]),
      purchasedLoadouts: ['TORCH_PURGER'],
      mandatoryIds: new Set<LoadoutId>(),
      kitStock: {},
      kitsEnforced: true,
      balance: 1000,
      canTransact: true,
    });
    expect(weaponsWithLegacyRole.items.find((o) => o.loadoutId === 'TORCH_PURGER')).toBeUndefined();
    expect(KIT_LIMITS.maxStockPerKit).toBeGreaterThan(0);
  });

  it('explique explicitement le blocage sur les fiches armurerie et sur tout article visible non achetable', () => {
    const prog2 = progressionFromKeys(['proc:1', 'proc:2']);
    vi.spyOn(economyContextModule, 'useEconomy').mockImplementation(
      () =>
        ({
          economy: { ...createEmptyEconomy(), balance: 150 },
          economyMode: 'offline',
          economyBusy: false,
          shopProgression: prog2,
          armorStock: { LIGHT: 2 },
          kitStock: {},
          kitsEnforced: true,
          armorsEnforced: true,
          unlockedLoadouts: ['HEAVY_RIVETER', 'FOREMAN_CUTTER', 'BREACH_SAW'],
          purchasedLoadouts: [],
          buyArmor: vi.fn(),
          buyKit: vi.fn(),
        }) as unknown as ReturnType<typeof economyContextModule.useEconomy>,
    );

    const armorHtml = renderToStaticMarkup(
      createElement(UiPreferencesProvider, null, createElement(ArmorArmory, { onFeedback: vi.fn() })),
    );
    expect(armorHtml).toContain('Cargo MK-IV');
    expect(armorHtml).toContain('Hors ligne');

    const kitHtml = renderToStaticMarkup(
      createElement(UiPreferencesProvider, null, createElement(KitArmory, { onFeedback: vi.fn() })),
    );
    expect(kitHtml).toContain('Verrouillé');
    expect(kitHtml).toContain('Débloqué au contrat');

    const pickerHtml = renderToStaticMarkup(
      createElement(
        UiPreferencesProvider,
        null,
        createElement(MemberEquipmentPickerModal, {
          open: true,
          mode: 'weapon',
          memberCode: 'L',
          memberName: 'Lask',
          currentLoadoutId: 'HEAVY_RIVETER',
          currentArmorId: 'MEDIUM',
          individual: null,
          progression: prog2,
          completedLevels: 2,
          mandatoryIds: new Set<LoadoutId>(),
          armorsSystemUnlocked: true,
          onEquipWeapon: vi.fn(),
          onEquipArmor: vi.fn(),
          onClose: vi.fn(),
        }),
      ),
    );
    expect(pickerHtml).toContain('Hors ligne : achat de dotation indisponible.');
  });
});
