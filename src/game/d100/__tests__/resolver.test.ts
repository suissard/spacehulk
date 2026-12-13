import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENERGY_SETTINGS } from '../energy';
import { createRng } from '../../rng';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_LAUNCHERS,
  D100_MELEE_WEAPONS,
  computeEffectiveStats,
  getHitPreview,
  resolveAttack,
  type Ammunition,
  type AttackInput,
  type CharacterBody,
  type CombatantSnapshot,
  type MeleeAttackInput,
  type MeleeWeapon,
  type PoweredArmor,
  type RangedAttackInput,
  type RangedLauncher,
} from '../index';

const RAW_D100_FILES = import.meta.glob<string>('../*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function seqRng(values: readonly number[]): () => number {
  let idx = 0;
  return () => {
    const v = values[idx];
    if (v === undefined) {
      throw new Error(`Séquence RNG épuisée à l'index ${idx}`);
    }
    idx++;
    return v;
  };
}

/** Convertit un entier d100 souhaité [1..100] en flottant dans [0, 1) pour `rollD100`. */
function d100Float(roll: number): number {
  return (roll - 0.5) / 100;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) deepFreeze(v);
  }
  return value;
}

function makeBody(overrides: Partial<CharacterBody> = {}): CharacterBody {
  return {
    id: 'test_body',
    name: 'Combattant Test',
    maxHP: 100,
    currentHP: 100,
    rangedSkill: 70,
    meleeSkill: 65,
    baseDodge: 10,
    baseStrength: 20,
    baseAP: 4,
    initiative: 50,
    statusResistances: {},
    ...overrides,
  };
}

function makeArmor(overrides: Partial<PoweredArmor> = {}): PoweredArmor {
  return {
    id: 'test_armor',
    name: 'Armure Test',
    maxIntegrity: 100,
    currentIntegrity: 100,
    fixedReduction: 0,
    absorptionPercent: 0,
    typeResistances: {},
    maxEnergy: 100,
    currentEnergy: 100,
    energyDrainPerTurn: 0,
    servoStrengthBonus: 10,
    servoDodgeBonus: 5,
    unpoweredPenalty: 20,
    ...overrides,
  };
}

function makeLauncher(overrides: Partial<RangedLauncher> = {}): RangedLauncher {
  return {
    id: 'test_launcher',
    name: 'Lanceur Test',
    compatibleAmmoCategory: 'BALLISTIC_RIFLE',
    accuracyMod: 0,
    optimalRange: 10,
    maxRange: 20,
    rangeFalloffPerTile: 5,
    burstCount: 1,
    apCost: 1,
    magazineSize: 10,
    currentAmmoCount: 10,
    reloadApCost: 1,
    damageMultiplier: 1.0,
    critBonus: 0,
    ...overrides,
  };
}

function makeAmmo(overrides: Partial<Ammunition> = {}): Ammunition {
  return {
    id: 'test_ammo',
    name: 'Munition Test',
    ammoCategory: 'BALLISTIC_RIFLE',
    damageType: 'KINETIC',
    minDamage: 20,
    maxDamage: 20,
    armorPenetration: 0,
    armorWearMultiplier: 0,
    energyDrainMultiplier: 0,
    accuracyMod: 0,
    rangeMod: 0,
    critChance: 5,
    statusEffect: null,
    ...overrides,
  };
}

function makeMelee(overrides: Partial<MeleeWeapon> = {}): MeleeWeapon {
  return {
    id: 'test_melee',
    name: 'Lame Test',
    handlingMod: 0,
    damageType: 'KINETIC',
    minDamage: 15,
    maxDamage: 15,
    strengthScaling: 0,
    armorPenetration: 0,
    armorWearMultiplier: 0,
    energyDrainMultiplier: 0,
    parryBonus: 0,
    apCost: 1,
    energyCostPerSwing: 0,
    critChance: 5,
    statusEffect: null,
    ...overrides,
  };
}

// Couvre la mécanique de batterie dormante : l'énergie illimitée est coupée le temps du fichier.
beforeAll(() => {
  ENERGY_SETTINGS.unlimited = false;
});
afterAll(() => {
  ENERGY_SETTINGS.unlimited = true;
});

describe('résolveur d100 — conformité mathématique à la spécification', () => {
  it('borne S_touche entre [5, 95] et respecte la frontière R <= S_touche', () => {
    const attacker: CombatantSnapshot = {
      body: makeBody({ rangedSkill: 10 }),
      armor: makeArmor(),
    };
    const defender: CombatantSnapshot = {
      body: makeBody({ baseDodge: 80 }),
      armor: makeArmor({ servoDodgeBonus: 15 }), // Esquive_eff = 95
    };
    const lowInput: RangedAttackInput = {
      kind: 'RANGED',
      attacker,
      defender,
      launcher: makeLauncher({ accuracyMod: -30 }),
      ammo: makeAmmo(),
      distance: 15, // -25 portée => brut < -100, borné à 5
    };
    expect(getHitPreview(lowInput).hitThreshold).toBe(5);
    expect(resolveAttack(lowInput, seqRng([d100Float(5), 0])).hits).toBe(1);
    expect(resolveAttack(lowInput, seqRng([d100Float(6)])).hits).toBe(0);

    const highInput: RangedAttackInput = {
      kind: 'RANGED',
      attacker: { body: makeBody({ rangedSkill: 95 }), armor: makeArmor() },
      defender: { body: makeBody({ baseDodge: 0 }), armor: makeArmor({ servoDodgeBonus: 0 }) },
      launcher: makeLauncher({ accuracyMod: 30 }),
      ammo: makeAmmo({ accuracyMod: 15 }),
      distance: 1,
    };
    expect(getHitPreview(highInput).hitThreshold).toBe(95);
    expect(resolveAttack(highInput, seqRng([d100Float(95), 0])).hits).toBe(1);
  });

  it('déclenche un échec critique à R >= 96 même si S_touche vaut 95', () => {
    const input: RangedAttackInput = {
      kind: 'RANGED',
      attacker: { body: makeBody({ rangedSkill: 100 }), armor: makeArmor() },
      defender: { body: makeBody({ baseDodge: 0 }), armor: makeArmor({ servoDodgeBonus: 0 }) },
      launcher: makeLauncher({ accuracyMod: 20 }),
      ammo: makeAmmo(),
      distance: 1,
    };
    expect(getHitPreview(input).hitThreshold).toBe(95);

    const roll95 = resolveAttack(input, seqRng([d100Float(95), 0]));
    expect(roll95.hits).toBe(1);
    expect(roll95.criticalFailures).toBe(0);

    const roll96 = resolveAttack(input, seqRng([d100Float(96)]));
    expect(roll96.hits).toBe(0);
    expect(roll96.criticalFailures).toBe(1);
    expect(roll96.projectiles[0].isCriticalFailure).toBe(true);

    const roll100 = resolveAttack(input, seqRng([d100Float(100)]));
    expect(roll100.hits).toBe(0);
    expect(roll100.criticalFailures).toBe(1);
    expect(roll100.projectiles[0].isCriticalFailure).toBe(true);
  });

  it('applique ×1,5 dégâts et +25 points de pénétration (plafonné à 100) sur coup critique', () => {
    const input: RangedAttackInput = {
      kind: 'RANGED',
      attacker: { body: makeBody({ rangedSkill: 80 }), armor: makeArmor() },
      defender: {
        body: makeBody({ baseDodge: 0 }),
        armor: makeArmor({
          servoDodgeBonus: 0,
          fixedReduction: 20,
          absorptionPercent: 50,
        }),
      },
      launcher: makeLauncher({ damageMultiplier: 1.0, critBonus: 5 }),
      ammo: makeAmmo({
        minDamage: 40,
        maxDamage: 40,
        armorPenetration: 60,
        critChance: 10, // Seuil_crit = 15
      }),
      distance: 1,
    };

    // R = 15 (critique) :
    // D_brut = 40 * 1.5 = 60
    // P_eff = min(100, 60 + 25) = 85
    // RD_eff = 20 * 1 * (1 - 0.85) = 3
    // A_eff = 50 * 1 * (1 - 0.85) = 7.5
    // D_1 = 60 - 3 = 57
    // D_PV = 57 * (1 - 0.075) = 52.725
    const critRes = resolveAttack(input, seqRng([d100Float(15), 0]));
    expect(critRes.criticalHits).toBe(1);
    expect(critRes.projectiles[0].rawDamage).toBeCloseTo(60, 6);
    expect(critRes.projectiles[0].effectivePenetration).toBe(85);
    expect(critRes.projectiles[0].effectiveFixedReduction).toBeCloseTo(3, 6);
    expect(critRes.projectiles[0].effectiveAbsorptionPercent).toBeCloseTo(7.5, 6);
    expect(critRes.projectiles[0].hpDamage).toBeCloseTo(52.725, 6);

    // Plafonnement P_eff à 100 (85 + 25 -> 100)
    const capRes = resolveAttack(
      { ...input, ammo: makeAmmo({ minDamage: 40, maxDamage: 40, armorPenetration: 85, critChance: 15 }) },
      seqRng([d100Float(1), 0]),
    );
    expect(capRes.projectiles[0].effectivePenetration).toBe(100);
    expect(capRes.projectiles[0].hpDamage).toBeCloseTo(60, 6);

    // Un jet > S_touche n'est jamais critique même si Seuil_crit > S_touche
    const lowHitHighCrit: RangedAttackInput = {
      ...input,
      attacker: { body: makeBody({ rangedSkill: 5 }), armor: makeArmor() },
      defender: { body: makeBody({ baseDodge: 50 }), armor: makeArmor({ servoDodgeBonus: 0 }) },
      ammo: makeAmmo({ critChance: 25 }),
    };
    const miss = resolveAttack(lowHitHighCrit, seqRng([d100Float(10)]));
    expect(miss.hits).toBe(0);
    expect(miss.criticalHits).toBe(0);
  });

  it('calcule M_portée avec rangeMod de la munition, le couvert M_couvert et signale outOfRange', () => {
    const input: RangedAttackInput = {
      kind: 'RANGED',
      attacker: { body: makeBody({ rangedSkill: 80 }), armor: makeArmor() },
      defender: { body: makeBody({ baseDodge: 10 }), armor: makeArmor({ servoDodgeBonus: 0 }) },
      launcher: makeLauncher({ optimalRange: 8, maxRange: 12, rangeFalloffPerTile: 4, accuracyMod: 5 }),
      ammo: makeAmmo({ rangeMod: 2, accuracyMod: -5 }),
      distance: 14, // portée optimale effective = 8 + 2 = 10 => (14 - 10) * 4 = 16
      coverPenalty: 12,
    };
    const preview = getHitPreview(input);
    expect(preview.rangePenalty).toBe(16);
    expect(preview.coverPenalty).toBe(12);
    // 80 + 5 - 5 - 10 - 16 - 12 = 42
    expect(preview.hitThreshold).toBe(42);
    expect(preview.outOfRange).toBe(true);
  });

  it('résout le corps-à-corps avec handlingMod, Parade, Force_eff * strengthScaling et energyCostPerSwing', () => {
    const baseMelee: MeleeAttackInput = {
      kind: 'MELEE',
      attacker: {
        body: makeBody({ meleeSkill: 70, baseStrength: 20 }),
        armor: makeArmor({ currentEnergy: 50, servoStrengthBonus: 10 }), // Force_eff = 30
      },
      defender: {
        body: makeBody({ baseDodge: 10 }),
        armor: makeArmor({ servoDodgeBonus: 5 }), // Esquive_eff = 15
      },
      weapon: makeMelee({
        handlingMod: 5,
        minDamage: 12,
        maxDamage: 12,
        strengthScaling: 0.5, // +15 => D_brut = 27
        parryBonus: 10,
        energyCostPerSwing: 6,
      }),
      defenderWeapon: makeMelee({ parryBonus: 15 }),
    };

    const previewWithParry = getHitPreview(baseMelee);
    expect(previewWithParry.parryBonus).toBe(15);
    // 70 + 5 - 15 - 15 = 45
    expect(previewWithParry.hitThreshold).toBe(45);
    expect(previewWithParry.minRawDamage).toBeCloseTo(27, 6);

    const previewWithoutWeapon = getHitPreview({ ...baseMelee, defenderWeapon: null });
    expect(previewWithoutWeapon.parryBonus).toBe(0);
    // 70 + 5 - 15 - 0 = 60
    expect(previewWithoutWeapon.hitThreshold).toBe(60);

    const res = resolveAttack(baseMelee, seqRng([d100Float(30), 0]));
    expect(res.hits).toBe(1);
    expect(res.totalHpDamage).toBeCloseTo(27, 6);
    expect(res.attackerEnergySpent).toBe(6);
    expect(res.finalAttackerEnergy).toBe(44);
  });

  it('applique exactement F_int, RD_eff, A_eff et protège contre maxIntegrity <= 0', () => {
    const input: RangedAttackInput = {
      kind: 'RANGED',
      attacker: { body: makeBody({ rangedSkill: 90 }), armor: makeArmor() },
      defender: {
        body: makeBody({ baseDodge: 0 }),
        armor: makeArmor({
          servoDodgeBonus: 0,
          maxIntegrity: 100,
          currentIntegrity: 50, // F_int = 0.5
          fixedReduction: 20,
          absorptionPercent: 40,
        }),
      },
      launcher: makeLauncher(),
      ammo: makeAmmo({ minDamage: 50, maxDamage: 50, armorPenetration: 50, critChance: 0 }),
      distance: 1,
    };

    // P_eff = 50, F_int = 0.5 => RD_eff = 20 * 0.5 * 0.5 = 5, A_eff = 40 * 0.5 * 0.5 = 10
    // D_1 = 50 - 5 = 45 => D_PV = 45 * (1 - 0.10) = 40.5
    const res = resolveAttack(input, seqRng([d100Float(50), 0]));
    expect(res.projectiles[0].integrityFactor).toBeCloseTo(0.5, 6);
    expect(res.projectiles[0].effectiveFixedReduction).toBeCloseTo(5, 6);
    expect(res.projectiles[0].effectiveAbsorptionPercent).toBeCloseTo(10, 6);
    expect(res.projectiles[0].damageAfterFixedReduction).toBeCloseTo(45, 6);
    expect(res.projectiles[0].hpDamage).toBeCloseTo(40.5, 6);

    // maxIntegrity = 0 => F_int = 0, aucun NaN
    const zeroMax = resolveAttack(
      {
        ...input,
        defender: {
          body: makeBody({ baseDodge: 0 }),
          armor: makeArmor({ maxIntegrity: 0, currentIntegrity: 0, fixedReduction: 20, absorptionPercent: 40 }),
        },
      },
      seqRng([d100Float(50), 0]),
    );
    expect(zeroMax.projectiles[0].integrityFactor).toBe(0);
    expect(zeroMax.projectiles[0].hpDamage).toBeCloseTo(50, 6);
  });

  it('applique les résistances de type (positif = résistance, négatif = vulnérabilité, >= 100 = immunité)', () => {
    const base: RangedAttackInput = {
      kind: 'RANGED',
      attacker: { body: makeBody({ rangedSkill: 90 }), armor: makeArmor() },
      defender: {
        body: makeBody({ baseDodge: 0 }),
        armor: makeArmor({ servoDodgeBonus: 0, typeResistances: { FIRE: 25, PLASMA: -50, ELECTRIC: 100 } }),
      },
      launcher: makeLauncher(),
      ammo: makeAmmo({ damageType: 'FIRE', minDamage: 40, maxDamage: 40, critChance: 0 }),
      distance: 1,
    };

    expect(
      resolveAttack(base, seqRng([d100Float(50), 0])).totalHpDamage,
    ).toBeCloseTo(30, 6);

    expect(
      resolveAttack(
        { ...base, ammo: makeAmmo({ damageType: 'PLASMA', minDamage: 40, maxDamage: 40, critChance: 0 }) },
        seqRng([d100Float(50), 0]),
      ).totalHpDamage,
    ).toBeCloseTo(60, 6);

    expect(
      resolveAttack(
        { ...base, ammo: makeAmmo({ damageType: 'ELECTRIC', minDamage: 40, maxDamage: 40, critChance: 0 }) },
        seqRng([d100Float(50), 0]),
      ).totalHpDamage,
    ).toBe(0);
  });

  it('respecte la règle optionnelle du minimum 1 dégât résiduel (désactivée par défaut)', () => {
    const blockedInput: RangedAttackInput = {
      kind: 'RANGED',
      attacker: { body: makeBody({ rangedSkill: 90 }), armor: makeArmor() },
      defender: {
        body: makeBody({ baseDodge: 0 }),
        armor: makeArmor({ servoDodgeBonus: 0, fixedReduction: 30 }),
      },
      launcher: makeLauncher(),
      ammo: makeAmmo({ damageType: 'PLASMA', minDamage: 10, maxDamage: 10, critChance: 0 }),
      distance: 1,
    };

    expect(resolveAttack(blockedInput, seqRng([d100Float(50), 0])).totalHpDamage).toBe(0);
    expect(
      resolveAttack(
        { ...blockedInput, rules: { minResidualDamage: true } },
        seqRng([d100Float(50), 0]),
      ).totalHpDamage,
    ).toBe(1);
  });

  it('applique l’usure d’armure et le drain d’énergie sur D_brut même si D_PV vaut 0', () => {
    const input: RangedAttackInput = {
      kind: 'RANGED',
      attacker: { body: makeBody({ rangedSkill: 90 }), armor: makeArmor() },
      defender: {
        body: makeBody({ currentHP: 100, baseDodge: 0 }),
        armor: makeArmor({
          servoDodgeBonus: 0,
          currentIntegrity: 50,
          currentEnergy: 30,
          fixedReduction: 100, // Bloque totalement les PV
        }),
      },
      launcher: makeLauncher(),
      ammo: makeAmmo({
        damageType: 'ELECTRIC',
        minDamage: 20,
        maxDamage: 20,
        armorWearMultiplier: 0.5, // 20 * 0.5 = 10
        energyDrainMultiplier: 2.0, // 20 * 2.0 = 40 -> clamp à 0
        critChance: 0,
      }),
      distance: 1,
    };

    const res = resolveAttack(input, seqRng([d100Float(40), 0]));
    expect(res.hits).toBe(1);
    expect(res.totalHpDamage).toBe(0);
    expect(res.finalDefenderHP).toBe(100);
    expect(res.totalArmorWear).toBeCloseTo(10, 6);
    expect(res.finalDefenderIntegrity).toBeCloseTo(40, 6);
    expect(res.totalEnergyDrain).toBeCloseTo(40, 6);
    expect(res.finalDefenderEnergy).toBe(0);
  });

  it('gère la panne de servomoteurs (currentEnergy = 0) et la désactivation IEM (empDisabled)', () => {
    const body = makeBody({ baseStrength: 20, baseDodge: 15, initiative: 50 });
    const powered = computeEffectiveStats(
      body,
      makeArmor({ currentEnergy: 10, servoStrengthBonus: 12, servoDodgeBonus: 8, unpoweredPenalty: 20 }),
    );
    expect(powered).toEqual({
      isPowered: true,
      effectiveStrength: 32,
      effectiveDodge: 23,
      effectiveInitiative: 50,
    });

    const outOfBattery = computeEffectiveStats(
      body,
      makeArmor({ currentEnergy: 0, servoStrengthBonus: 12, servoDodgeBonus: 8, unpoweredPenalty: 20 }),
    );
    expect(outOfBattery).toEqual({
      isPowered: false,
      effectiveStrength: 20,
      effectiveDodge: 0, // max(0, 15 - 20)
      effectiveInitiative: 30,
    });

    const empHit = computeEffectiveStats(
      body,
      makeArmor({
        currentEnergy: 90,
        empDisabled: true,
        servoStrengthBonus: 12,
        servoDodgeBonus: 8,
        unpoweredPenalty: 10,
      }),
    );
    expect(empHit).toEqual({
      isPowered: false,
      effectiveStrength: 20,
      effectiveDodge: 5,
      effectiveInitiative: 40,
    });
  });

  it('applique les jets de statut et bloque si applyChance <= résistance de la cible', () => {
    const base: RangedAttackInput = {
      kind: 'RANGED',
      attacker: { body: makeBody({ rangedSkill: 90 }), armor: makeArmor() },
      defender: {
        body: makeBody({ baseDodge: 0, statusResistances: { SERVO_LOCK: 25 } }),
        armor: makeArmor({ servoDodgeBonus: 0 }),
      },
      launcher: makeLauncher(),
      ammo: makeAmmo({
        damageType: 'ELECTRIC',
        critChance: 0,
        statusEffect: { type: 'SERVO_LOCK', applyChance: 60 }, // seuil = 60 - 25 = 35
      }),
      distance: 1,
    };

    const applied = resolveAttack(base, seqRng([d100Float(50), 0, d100Float(35)]));
    expect(applied.projectiles[0].statusAttempt).toEqual({
      type: 'SERVO_LOCK',
      applyChance: 60,
      targetResistance: 25,
      effectiveThreshold: 35,
      roll: 35,
      applied: true,
    });
    expect(applied.appliedStatuses).toEqual(['SERVO_LOCK']);

    const resistedRoll = resolveAttack(base, seqRng([d100Float(50), 0, d100Float(36)]));
    expect(resistedRoll.projectiles[0].statusAttempt?.applied).toBe(false);
    expect(resistedRoll.appliedStatuses).toEqual([]);

    // applyChance <= resistance => jamais appliqué, aucun tirage RNG consommé pour le statut
    const fullyImmune: RangedAttackInput = {
      ...base,
      defender: {
        body: makeBody({ baseDodge: 0, statusResistances: { SERVO_LOCK: 60 } }),
        armor: makeArmor({ servoDodgeBonus: 0 }),
      },
    };
    const immuneRes = resolveAttack(fullyImmune, seqRng([d100Float(50), 0]));
    expect(immuneRes.projectiles[0].statusAttempt).toEqual({
      type: 'SERVO_LOCK',
      applyChance: 60,
      targetResistance: 60,
      effectiveThreshold: 0,
      roll: null,
      applied: false,
    });
    expect(immuneRes.appliedStatuses).toEqual([]);
  });

  it('résout burstCount > 1 avec N jets indépendants et cumul d’usure d’armure entre projectiles', () => {
    const input: RangedAttackInput = {
      kind: 'RANGED',
      attacker: { body: makeBody({ rangedSkill: 80 }), armor: makeArmor() },
      defender: {
        body: makeBody({ baseDodge: 0 }),
        armor: makeArmor({
          servoDodgeBonus: 0,
          maxIntegrity: 100,
          currentIntegrity: 100,
          fixedReduction: 10,
          absorptionPercent: 0,
        }),
      },
      launcher: makeLauncher({ burstCount: 3 }),
      ammo: makeAmmo({
        minDamage: 20,
        maxDamage: 20,
        armorWearMultiplier: 2.5, // 20 * 2.5 = 50 usure par impact
        critChance: 0,
      }),
      distance: 1,
    };

    // Projectile 0 touche (roll 20), Projectile 1 rate (roll 90), Projectile 2 touche (roll 20)
    const res = resolveAttack(input, seqRng([d100Float(20), 0, d100Float(90), d100Float(20), 0]));
    expect(res.projectiles).toHaveLength(3);
    expect(res.hits).toBe(2);
    // Projectile 0 : F_int = 1.0 => RD_eff = 10 => D_PV = 10, intégrité -> 50
    expect(res.projectiles[0].hpDamage).toBeCloseTo(10, 6);
    expect(res.projectiles[0].defenderIntegrityAfter).toBeCloseTo(50, 6);
    // Projectile 1 : raté, intégrité reste à 50
    expect(res.projectiles[1].hit).toBe(false);
    expect(res.projectiles[1].defenderIntegrityAfter).toBeCloseTo(50, 6);
    // Projectile 2 : F_int = 0.5 => RD_eff = 5 => D_PV = 15, intégrité -> 0
    expect(res.projectiles[2].integrityFactor).toBeCloseTo(0.5, 6);
    expect(res.projectiles[2].hpDamage).toBeCloseTo(15, 6);
    expect(res.finalDefenderIntegrity).toBe(0);
    expect(res.totalHpDamage).toBeCloseTo(25, 6);
  });

  it('refuse une munition incompatible et ne mute jamais les objets en entrée', () => {
    const frozenInput = deepFreeze<RangedAttackInput>({
      kind: 'RANGED',
      attacker: { body: D100_BODIES.salvager_standard, armor: D100_ARMORS.MEDIUM },
      defender: { body: D100_BODIES.spored_host, armor: D100_ARMORS.LIGHT },
      launcher: D100_LAUNCHERS.heavy_riveter,
      ammo: D100_AMMUNITIONS.ammo_rivet_tungsten_ap,
      distance: 5,
    });
    const res = resolveAttack(frozenInput, () => 0.1);
    expect(res.hits).toBeGreaterThan(0);

    expect(() =>
      getHitPreview({
        ...frozenInput,
        ammo: D100_AMMUNITIONS.ammo_thermal_gel,
      }),
    ).toThrow(/Munition incompatible/);
  });
});

describe('résolveur d100 — propriétés et déterminisme (>= 500 tirages)', () => {
  it('garantit les invariants sur 600 tirages avec une graine fixe (bornes, monotonie, cohérence preview)', () => {
    const rng = createRng(20261206);
    const bodyList = Object.values(D100_BODIES);
    const armorList = Object.values(D100_ARMORS);
    const launchers = Object.values(D100_LAUNCHERS);
    const ammos = Object.values(D100_AMMUNITIONS);
    const melees = Object.values(D100_MELEE_WEAPONS);

    for (let i = 0; i < 600; i++) {
      const attacker: CombatantSnapshot = {
        body: rng.pick(bodyList),
        armor: {
          ...rng.pick(armorList),
          currentEnergy: rng.int(0, 100),
          empDisabled: rng.chance(0.2),
        },
      };
      const baseDefArmor = rng.pick(armorList);
      const defender: CombatantSnapshot = {
        body: rng.pick(bodyList),
        armor: {
          ...baseDefArmor,
          currentIntegrity: rng.int(0, baseDefArmor.maxIntegrity),
          currentEnergy: rng.int(0, baseDefArmor.maxEnergy),
          empDisabled: rng.chance(0.2),
        },
      };

      const input: AttackInput =
        i % 2 === 0
          ? (() => {
              const launcher = rng.pick(launchers);
              const compatible = ammos.filter((a) => a.ammoCategory === launcher.compatibleAmmoCategory);
              return {
                kind: 'RANGED' as const,
                attacker,
                defender,
                launcher,
                ammo: rng.pick(compatible),
                distance: rng.int(1, 20),
                coverPenalty: rng.int(0, 20),
              };
            })()
          : {
              kind: 'MELEE' as const,
              attacker,
              defender,
              weapon: rng.pick(melees),
              defenderWeapon: rng.chance(0.5) ? rng.pick(melees) : null,
            };

      const preview = getHitPreview(input);
      const res = resolveAttack(input, () => rng.next());

      expect(res.preview).toEqual(preview);
      expect(preview.hitThreshold).toBeGreaterThanOrEqual(5);
      expect(preview.hitThreshold).toBeLessThanOrEqual(95);

      expect(res.finalDefenderHP).toBeGreaterThanOrEqual(0);
      expect(res.finalDefenderIntegrity).toBeGreaterThanOrEqual(0);
      expect(res.finalDefenderEnergy).toBeGreaterThanOrEqual(0);
      expect(res.finalAttackerEnergy).toBeGreaterThanOrEqual(0);
      expect(res.totalHpDamage).toBeGreaterThanOrEqual(0);

      for (const p of res.projectiles) {
        expect(p.roll).toBeGreaterThanOrEqual(1);
        expect(p.roll).toBeLessThanOrEqual(100);
        expect(p.hpDamage).toBeGreaterThanOrEqual(0);
        if (p.typeResistancePercent >= 0) {
          expect(p.hpDamage).toBeLessThanOrEqual(p.rawDamage + 1e-9);
        } else {
          expect(p.hpDamage).toBeLessThanOrEqual(
            p.rawDamage * (1 - p.typeResistancePercent / 100) + 1e-9,
          );
        }
      }
    }
  });

  it('respecte la monotonie en pénétration (P_élevée >= P_basse => D_PV >=) sur 500 tirages', () => {
    const baseRng = createRng(991177);
    for (let i = 0; i < 500; i++) {
      const pLow = baseRng.int(0, 50);
      const pHigh = pLow + baseRng.int(0, 50);
      const common: Omit<RangedAttackInput, 'ammo'> = {
        kind: 'RANGED',
        attacker: { body: D100_BODIES.salvager_standard, armor: D100_ARMORS.MEDIUM },
        defender: {
          body: D100_BODIES.spored_brute,
          armor: makeArmor({
            fixedReduction: baseRng.int(0, 25),
            absorptionPercent: baseRng.int(0, 70),
            typeResistances: { KINETIC: baseRng.int(-25, 50) },
          }),
        },
        launcher: makeLauncher({ burstCount: 2 }),
        distance: baseRng.int(1, 14),
      };

      const seed = baseRng.int(1, 1_000_000);
      const rLow = createRng(seed);
      const rHigh = createRng(seed);

      const resLow = resolveAttack(
        { ...common, ammo: makeAmmo({ minDamage: 12, maxDamage: 28, armorPenetration: pLow }) },
        () => rLow.next(),
      );
      const resHigh = resolveAttack(
        { ...common, ammo: makeAmmo({ minDamage: 12, maxDamage: 28, armorPenetration: pHigh }) },
        () => rHigh.next(),
      );

      expect(resHigh.totalHpDamage).toBeGreaterThanOrEqual(resLow.totalHpDamage - 1e-9);
    }
  });

  it('est strictement déterministe à graine et entrée identiques (y compris burstCount > 1)', () => {
    const input: RangedAttackInput = {
      kind: 'RANGED',
      attacker: { body: D100_BODIES.salvager_foreman, armor: D100_ARMORS.HEAVY },
      defender: { body: D100_BODIES.mycelium_mother, armor: D100_ARMORS.SUPER_HEAVY },
      launcher: { ...D100_LAUNCHERS.heavy_riveter, burstCount: 4 },
      ammo: D100_AMMUNITIONS.ammo_rivet_iem_capacitor,
      distance: 10,
      coverPenalty: 10,
    };

    const runA = resolveAttack(input, () => createRng(777).next());
    // Note : on conserve une instance PRNG réutilisée sur plusieurs salves
    const rng1 = createRng(424242);
    const rng2 = createRng(424242);
    const trace1 = Array.from({ length: 10 }, () => resolveAttack(input, () => rng1.next()));
    const trace2 = Array.from({ length: 10 }, () => resolveAttack(input, () => rng2.next()));

    expect(runA.projectiles).toHaveLength(4);
    expect(trace1).toEqual(trace2);
  });

  it('applique exactement +20 pts de précision aux Ferrailleurs (distance, mêlée, tir en mouvement) et cumule la stabilisation armure', () => {
    const neutralAttacker = {
      body: { ...D100_BODIES.salvager_standard, faction: undefined, rangedSkill: 50, meleeSkill: 50 },
      armor: D100_ARMORS.MEDIUM,
    };
    const salvagerAttacker = {
      body: { ...D100_BODIES.salvager_standard, rangedSkill: 50, meleeSkill: 50 },
      armor: D100_ARMORS.MEDIUM,
    };
    const salvagerHeavyAttacker = {
      body: { ...D100_BODIES.salvager_standard, rangedSkill: 50, meleeSkill: 50 },
      armor: D100_ARMORS.HEAVY,
    };
    const salvagerSuperHeavyAttacker = {
      body: { ...D100_BODIES.salvager_standard, rangedSkill: 50, meleeSkill: 50 },
      armor: D100_ARMORS.SUPER_HEAVY,
    };
    const sporedDefender = {
      body: { ...D100_BODIES.spored_host, baseDodge: 10 },
      armor: D100_ARMORS.MEDIUM,
    };

    const neutralRanged = getHitPreview({
      kind: 'RANGED',
      attacker: neutralAttacker,
      defender: sporedDefender,
      launcher: makeLauncher({ accuracyMod: 0 }),
      ammo: makeAmmo({ accuracyMod: 0 }),
      distance: 1,
    });
    const salvagerRanged = getHitPreview({
      kind: 'RANGED',
      attacker: salvagerAttacker,
      defender: sporedDefender,
      launcher: makeLauncher({ accuracyMod: 0 }),
      ammo: makeAmmo({ accuracyMod: 0 }),
      distance: 1,
    });
    expect(salvagerAttacker.body.faction).toBe('SALVAGER');
    expect(D100_ARMORS.LIGHT.stabilizerAccuracyBonus).toBe(10);
    expect(D100_ARMORS.MEDIUM.stabilizerAccuracyBonus).toBe(10);
    expect(D100_ARMORS.HEAVY.stabilizerAccuracyBonus).toBe(20);
    expect(D100_ARMORS.SUPER_HEAVY.stabilizerAccuracyBonus).toBe(20);
    expect(salvagerRanged.hitThreshold - neutralRanged.hitThreshold).toBe(20);

    // Cumul Ferrailleur (+20) + stabilisateur lourd/super-lourd (+20 vs +10 standard = +10 d'écart)
    const salvagerHeavyRanged = getHitPreview({
      kind: 'RANGED',
      attacker: salvagerHeavyAttacker,
      defender: sporedDefender,
      launcher: makeLauncher({ accuracyMod: 0 }),
      ammo: makeAmmo({ accuracyMod: 0 }),
      distance: 1,
    });
    const salvagerSuperHeavyRanged = getHitPreview({
      kind: 'RANGED',
      attacker: salvagerSuperHeavyAttacker,
      defender: sporedDefender,
      launcher: makeLauncher({ accuracyMod: 0 }),
      ammo: makeAmmo({ accuracyMod: 0 }),
      distance: 1,
    });
    expect(salvagerHeavyRanged.hitThreshold - salvagerRanged.hitThreshold).toBe(10);
    expect(salvagerSuperHeavyRanged.hitThreshold).toBe(salvagerHeavyRanged.hitThreshold);

    // Tir en mouvement (×0.5) : applique les bonus dans la somme avant le multiplicateur
    const salvagerMoveAndShoot = getHitPreview({
      kind: 'RANGED',
      attacker: salvagerAttacker,
      defender: sporedDefender,
      launcher: makeLauncher({ accuracyMod: 0 }),
      ammo: makeAmmo({ accuracyMod: 0 }),
      distance: 1,
      accuracyMultiplier: 0.5,
    });
    expect(salvagerMoveAndShoot.hitThreshold).toBe(
      (50 + 20 + 10 - (10 + D100_ARMORS.MEDIUM.servoDodgeBonus)) * 0.5,
    );

    // Corps-à-corps : +20 pts aussi sur les Ferrailleurs uniquement
    const neutralMelee = getHitPreview({
      kind: 'MELEE',
      attacker: neutralAttacker,
      defender: sporedDefender,
      weapon: makeMelee({ handlingMod: 0 }),
      defenderWeapon: null,
    });
    const salvagerMelee = getHitPreview({
      kind: 'MELEE',
      attacker: salvagerAttacker,
      defender: sporedDefender,
      weapon: makeMelee({ handlingMod: 0 }),
      defenderWeapon: null,
    });
    expect(salvagerMelee.hitThreshold - neutralMelee.hitThreshold).toBe(20);

    // Les Sporulés ne reçoivent pas le bonus Ferrailleur
    const sporedAttacker = { body: { ...D100_BODIES.spored_host, meleeSkill: 50 }, armor: D100_ARMORS.MEDIUM };
    const sporedMelee = getHitPreview({
      kind: 'MELEE',
      attacker: sporedAttacker,
      defender: sporedDefender,
      weapon: makeMelee({ handlingMod: 0 }),
      defenderWeapon: null,
    });
    expect(sporedMelee.hitThreshold).toBe(neutralMelee.hitThreshold);
  });

  it('reste un module pur (aucun Math.random, DOM, localStorage ni import React)', () => {
    for (const [path, content] of Object.entries(RAW_D100_FILES)) {
      const stripped = content
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      expect(stripped, path).not.toMatch(/\bMath\.random\b/);
      expect(stripped, path).not.toMatch(/\blocalStorage\b/);
      expect(stripped, path).not.toMatch(/\bwindow\b/);
      expect(stripped, path).not.toMatch(/\bdocument\b/);
      expect(stripped, path).not.toMatch(/from\s+['"]react['"]/);
    }
  });
});
