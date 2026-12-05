import { describe, expect, it } from 'vitest';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  D100_LAUNCHERS,
  D100_MELEE_WEAPONS,
  DAMAGE_TYPES,
  isAmmoCompatible,
  validateAllCatalogs,
  validateAmmunition,
  validateArmor,
  validateBody,
  validateLauncher,
  validateMeleeWeapon,
} from '../index';

describe('catalogues d100 — validation et cohérence des données', () => {
  it('expose les 5 DamageType exacts de la spécification', () => {
    expect(DAMAGE_TYPES).toEqual(['KINETIC', 'FIRE', 'ELECTRIC', 'PLASMA', 'ANTIMATTER']);
  });

  it('valide toutes les entrées des catalogues sans champ manquant ni valeur hors bornes', () => {
    expect(validateAllCatalogs()).toEqual([]);
  });

  it('contient au moins 3 armes converties, 2 armures (Pétrel et Bastion) et 2 munitions (cinétique perforante et IEM)', () => {
    expect(Object.keys(D100_LAUNCHERS).length).toBeGreaterThanOrEqual(3);
    expect(D100_LAUNCHERS.heavy_riveter).toBeDefined();
    expect(D100_LAUNCHERS.torch_purger).toBeDefined();
    expect(D100_LAUNCHERS.helio_plasma).toBeDefined();
    expect(D100_MELEE_WEAPONS.plasma_cutter).toBeDefined();

    expect(D100_ARMORS.LIGHT.name).toContain('Pétrel');
    expect(D100_ARMORS.LIGHT.maxEnergy).toBe(0);
    expect(D100_ARMORS.MEDIUM.name).toContain('Bastion');
    expect(D100_ARMORS.MEDIUM.maxEnergy).toBeGreaterThan(0);

    expect(D100_AMMUNITIONS.ammo_rivet_tungsten_ap.damageType).toBe('KINETIC');
    expect(D100_AMMUNITIONS.ammo_rivet_tungsten_ap.armorPenetration).toBeGreaterThan(0);
    expect(D100_AMMUNITIONS.ammo_rivet_iem_capacitor.damageType).toBe('ELECTRIC');
    expect(D100_AMMUNITIONS.ammo_rivet_iem_capacitor.energyDrainMultiplier).toBeGreaterThan(1);
    expect(D100_AMMUNITIONS.ammo_rivet_iem_capacitor.statusEffect?.type).toBe('SERVO_LOCK');

    expect(Object.keys(D100_BODIES).length).toBeGreaterThanOrEqual(4);
    expect(Object.keys(D100_ENEMY_ARMORS).length).toBeGreaterThanOrEqual(4);
  });

  it('vérifie la compatibilité stricte entre lanceur et catégorie de munition', () => {
    const riveter = D100_LAUNCHERS.heavy_riveter;
    expect(isAmmoCompatible(riveter, D100_AMMUNITIONS.ammo_rivet_tungsten_ap)).toBe(true);
    expect(isAmmoCompatible(riveter, D100_AMMUNITIONS.ammo_rivet_iem_capacitor)).toBe(true);
    expect(isAmmoCompatible(riveter, D100_AMMUNITIONS.ammo_thermal_gel)).toBe(false);
    expect(isAmmoCompatible(riveter, D100_AMMUNITIONS.ammo_plasma_cell)).toBe(false);

    const torch = D100_LAUNCHERS.torch_purger;
    expect(isAmmoCompatible(torch, D100_AMMUNITIONS.ammo_thermal_gel)).toBe(true);
    expect(isAmmoCompatible(torch, D100_AMMUNITIONS.ammo_rivet_tungsten_ap)).toBe(false);

    const plasma = D100_LAUNCHERS.helio_plasma;
    expect(isAmmoCompatible(plasma, D100_AMMUNITIONS.ammo_plasma_cell)).toBe(true);
    expect(isAmmoCompatible(plasma, D100_AMMUNITIONS.ammo_arc_cell)).toBe(true);
  });

  it('rejette les entrées mal bornées ou incohérentes dans chaque validateur', () => {
    expect(
      validateBody({ ...D100_BODIES.salvager_standard, rangedSkill: 105 }),
    ).not.toEqual([]);
    expect(
      validateBody({ ...D100_BODIES.salvager_standard, currentHP: -1 }),
    ).not.toEqual([]);

    expect(
      validateArmor({ ...D100_ARMORS.MEDIUM, absorptionPercent: 101 }),
    ).not.toEqual([]);
    expect(
      validateArmor({ ...D100_ARMORS.MEDIUM, currentIntegrity: 200 }),
    ).not.toEqual([]);

    expect(
      validateLauncher({ ...D100_LAUNCHERS.heavy_riveter, burstCount: 0 }),
    ).not.toEqual([]);
    expect(
      validateLauncher({ ...D100_LAUNCHERS.heavy_riveter, maxRange: 2 }),
    ).not.toEqual([]);

    expect(
      validateAmmunition({ ...D100_AMMUNITIONS.ammo_rivet_tungsten_ap, minDamage: 30, maxDamage: 10 }),
    ).not.toEqual([]);
    expect(
      validateAmmunition({ ...D100_AMMUNITIONS.ammo_rivet_tungsten_ap, armorPenetration: 120 }),
    ).not.toEqual([]);

    expect(
      validateMeleeWeapon({ ...D100_MELEE_WEAPONS.plasma_cutter, minDamage: 25, maxDamage: 10 }),
    ).not.toEqual([]);
    expect(
      validateMeleeWeapon({ ...D100_MELEE_WEAPONS.plasma_cutter, parryBonus: 150 }),
    ).not.toEqual([]);
  });
});
