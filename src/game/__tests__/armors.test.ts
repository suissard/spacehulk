import { describe, expect, it } from 'vitest';
import {
  ARMOR_CATALOG,
  ARMOR_ORDER,
  getMinArmorForLoadout,
  getSalvagerMaxAp,
  getStepSound,
  isLoadoutCompatibleWithArmor,
} from '../armors';
import {
  applyArmorBudget,
  evaluateArmorPurchase,
  settleArmors,
  type ArmorStock,
} from '../../economy/armors';
import { buildSalvagerSnapshot, D100_ARMORS } from '../d100';
import { createInitialState, startMission } from '../engine';
import { composeSalvagerSvg } from '../../paint/salvagerSvg';
import { DEFAULT_SALVAGE_PALETTE } from '../../paint/palette';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

describe('armor categories, servomotor compatibility, gameplay stats & consumable economy', () => {
  it('defines 4 armor tiers with ascending servomotor capabilities and distinct stats', () => {
    expect(ARMOR_ORDER).toEqual(['LIGHT', 'MEDIUM', 'HEAVY', 'SUPER_HEAVY']);
    expect(ARMOR_CATALOG.LIGHT.ap).toBe(5);
    expect(ARMOR_CATALOG.MEDIUM.ap).toBe(4);
    expect(ARMOR_CATALOG.MEDIUM.price).toBe(0);
    expect(ARMOR_CATALOG.HEAVY.ap).toBe(4);
    expect(ARMOR_CATALOG.HEAVY.meleeBonus).toBe(1);
    expect(ARMOR_CATALOG.SUPER_HEAVY.ap).toBe(4);
    expect(ARMOR_CATALOG.SUPER_HEAVY.meleeBonus).toBe(1);
    expect(ARMOR_CATALOG.SUPER_HEAVY.defenseDiceMod).toBe(-1);
    expect(ARMOR_CATALOG.LIGHT.stabilizerBonus).toBe(10);
    expect(ARMOR_CATALOG.MEDIUM.stabilizerBonus).toBe(10);
    expect(ARMOR_CATALOG.HEAVY.stabilizerBonus).toBe(20);
    expect(ARMOR_CATALOG.SUPER_HEAVY.stabilizerBonus).toBe(20);
    for (const def of Object.values(ARMOR_CATALOG)) {
      expect(def.stabilizerReason.trim().length).toBeGreaterThan(0);
    }
  });

  it('restricts heavy and super-heavy weapons to servo-assisted armors', () => {
    // Arme légère : portable sur toutes les armures
    for (const aid of ARMOR_ORDER) {
      expect(isLoadoutCompatibleWithArmor('HEAVY_RIVETER', aid)).toBe(true);
      expect(isLoadoutCompatibleWithArmor('PULSE_CARBINE', aid)).toBe(true);
    }

    // Arme lourde : refusée sur Légère et Standard, autorisée sur Lourde et Super-Lourde
    expect(getMinArmorForLoadout('ROTARY_AUTOCANNON')).toBe('HEAVY');
    expect(isLoadoutCompatibleWithArmor('ROTARY_AUTOCANNON', 'LIGHT')).toBe(false);
    expect(isLoadoutCompatibleWithArmor('ROTARY_AUTOCANNON', 'MEDIUM')).toBe(false);
    expect(isLoadoutCompatibleWithArmor('ROTARY_AUTOCANNON', 'HEAVY')).toBe(true);
    expect(isLoadoutCompatibleWithArmor('ROTARY_AUTOCANNON', 'SUPER_HEAVY')).toBe(true);

    // Arme super-lourde : réservée exclusivement au Châssis Colosse (SUPER_HEAVY)
    expect(getMinArmorForLoadout('GRAVITY_LANCE')).toBe('SUPER_HEAVY');
    expect(isLoadoutCompatibleWithArmor('GRAVITY_LANCE', 'LIGHT')).toBe(false);
    expect(isLoadoutCompatibleWithArmor('GRAVITY_LANCE', 'MEDIUM')).toBe(false);
    expect(isLoadoutCompatibleWithArmor('GRAVITY_LANCE', 'HEAVY')).toBe(false);
    expect(isLoadoutCompatibleWithArmor('GRAVITY_LANCE', 'SUPER_HEAVY')).toBe(true);
  });

  it('applies armor AP, frontal melee bonus and defensive die reduction in engine & combat', () => {
    const started = startMission(
      createInitialState(0, REFERENCE_MISSIONS[0]),
      1,
      false,
      {},
      undefined,
      undefined,
      undefined,
      {
        L: 'HEAVY_RIVETER',
        Z: 'ROTARY_AUTOCANNON',
        G: 'GRAVITY_LANCE',
      },
      [
        'FOREMAN_CUTTER',
        'HEAVY_RIVETER',
        'ROTARY_AUTOCANNON',
        'GRAVITY_LANCE',
        'DUAL_SHEARS',
        'RAM_SHIELD',
      ],
      {
        L: 'LIGHT',
        Z: 'HEAVY',
        G: 'SUPER_HEAVY',
      },
    ).state;

    expect(started.salvagers).toHaveLength(3);
    expect(started.salvagers[0].armor).toBe('LIGHT');
    expect(started.salvagers[0].ap).toBe(5);
    expect(getSalvagerMaxAp(started.salvagers[0])).toBe(5);

    expect(started.salvagers[1].armor).toBe('HEAVY');
    expect(started.salvagers[1].ap).toBe(4);
    expect(buildSalvagerSnapshot(started.salvagers[1]).armor.maxIntegrity).toBe(
      D100_ARMORS.HEAVY.maxIntegrity,
    );

    expect(started.salvagers[2].armor).toBe('SUPER_HEAVY');
    expect(started.salvagers[2].ap).toBe(4);
    expect(buildSalvagerSnapshot(started.salvagers[2]).armor.fixedReduction).toBe(
      D100_ARMORS.SUPER_HEAVY.fixedReduction,
    );
  });

  it('handles consumable armor purchase, budget downgrade and survivor settlement', () => {
    const stock: ArmorStock = { HEAVY: 1 };
    const buyOk = evaluateArmorPurchase('HEAVY', 2, 100, stock, 0);
    expect(buyOk.ok).toBe(true);
    expect(buyOk.price).toBe(50);

    const buyLocked = evaluateArmorPurchase('SUPER_HEAVY', 1, 200, stock, 1);
    expect(buyLocked.ok).toBe(false);
    expect(buyLocked.errorCode).toBe('LEVEL_LOCKED');

    const budget = applyArmorBudget({ L: 'HEAVY', Z: 'HEAVY', G: 'MEDIUM' }, ['L', 'Z', 'G'], {
      HEAVY: 1,
    });
    expect(budget.deployed).toEqual(['HEAVY']);
    expect(budget.map.L).toBe('HEAVY');
    expect(budget.map.Z).toBe('MEDIUM');
    expect(budget.downgradedCodes).toEqual(['Z']);

    const settled = settleArmors(['HEAVY', 'SUPER_HEAVY'], ['HEAVY'], 1);
    expect(settled.returned).toEqual(['HEAVY']);
    expect(settled.lost).toEqual(['SUPER_HEAVY']);
  });

  it('composes valid brand-new SVGs for all 4 armor categories without unresolved CSS variables', () => {
    const pairs: Array<
      [
        'LIGHT' | 'MEDIUM' | 'HEAVY' | 'SUPER_HEAVY',
        'HEAVY_RIVETER' | 'FOREMAN_CUTTER' | 'ROTARY_AUTOCANNON' | 'SWARM_MISSILES',
        string,
      ]
    > = [
      ['LIGHT', 'HEAVY_RIVETER', 'id="salvager-armor-light"'],
      ['MEDIUM', 'FOREMAN_CUTTER', 'id="salvager-armor-medium"'],
      ['HEAVY', 'ROTARY_AUTOCANNON', 'id="salvager-armor-heavy"'],
      ['SUPER_HEAVY', 'SWARM_MISSILES', 'id="salvager-armor-super-heavy"'],
    ];

    for (const [armorId, loadoutId, expectedMarker] of pairs) {
      const svg = composeSalvagerSvg(loadoutId, DEFAULT_SALVAGE_PALETTE, armorId);
      expect(svg).toContain(expectedMarker);
      expect(svg).not.toContain('var(--couleur-');
      expect(svg).not.toContain('<!-- SLOT:');
    }
  });
});

describe('bruit de pas selon l’armure', () => {
  it('associe un son de pas à chaque catégorie d’armure', () => {
    expect(getStepSound({ armor: 'LIGHT' })).toBe('STEP_LIGHT');
    expect(getStepSound({ armor: 'MEDIUM' })).toBe('STEP');
    expect(getStepSound({ armor: 'HEAVY' })).toBe('STEP_HEAVY');
    expect(getStepSound({ armor: 'SUPER_HEAVY' })).toBe('STEP_SUPER_HEAVY');
  });

  it('déduit l’armure de la dotation quand elle est absente', () => {
    expect(getStepSound({})).toBe('STEP');
    expect(getStepSound({ loadout: 'ROTARY_AUTOCANNON' })).toBe('STEP_HEAVY');
  });
});
