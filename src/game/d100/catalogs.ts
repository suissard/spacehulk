import type { ArmorId } from '../types';
import {
  AMMO_CATEGORIES,
  DAMAGE_TYPES,
  STATUS_EFFECT_TYPES,
  type Ammunition,
  type CharacterBody,
  type DamageResistanceMap,
  type MeleeWeapon,
  type PoweredArmor,
  type RangedLauncher,
  type StatusEffectSpec,
  type StatusResistanceMap,
} from './types';

/** Corps de référence (Ferrailleurs et unités de la Verdure). */
export const D100_BODIES: Readonly<Record<string, CharacterBody>> = {
  salvager_standard: {
    id: 'salvager_standard',
    name: 'Ferrailleur Standard',
    maxHP: 40,
    currentHP: 40,
    rangedSkill: 65,
    meleeSkill: 60,
    baseDodge: 10,
    baseStrength: 20,
    baseAP: 4,
    initiative: 50,
    statusResistances: { BLEED: 10, BURN: 10, STUN: 15 },
  },
  salvager_foreman: {
    id: 'salvager_foreman',
    name: "Chef d'Équipe",
    maxHP: 45,
    currentHP: 45,
    rangedSkill: 70,
    meleeSkill: 70,
    baseDodge: 12,
    baseStrength: 24,
    baseAP: 4,
    initiative: 55,
    statusResistances: { BLEED: 15, BURN: 15, STUN: 25 },
  },
  spored_host: {
    id: 'spored_host',
    name: 'Sporulé Infesté',
    maxHP: 28,
    currentHP: 28,
    rangedSkill: 0,
    meleeSkill: 65,
    baseDodge: 12,
    baseStrength: 22,
    baseAP: 6,
    initiative: 45,
    statusResistances: { SERVO_LOCK: 100, STUN: 10 },
  },
  spored_creeper: {
    id: 'spored_creeper',
    name: 'Rampant Filandreux',
    maxHP: 20,
    currentHP: 20,
    rangedSkill: 0,
    meleeSkill: 55,
    baseDodge: 24,
    baseStrength: 16,
    baseAP: 8,
    initiative: 65,
    statusResistances: { SERVO_LOCK: 100, STUN: 5 },
  },
  spored_brute: {
    id: 'spored_brute',
    name: 'Souche Noueuse',
    maxHP: 65,
    currentHP: 65,
    rangedSkill: 0,
    meleeSkill: 70,
    baseDodge: 4,
    baseStrength: 34,
    baseAP: 4,
    initiative: 30,
    statusResistances: { SERVO_LOCK: 100, BLEED: 40, STUN: 50 },
  },
  mycelium_mother: {
    id: 'mycelium_mother',
    name: 'Mycète-Mère',
    maxHP: 90,
    currentHP: 90,
    rangedSkill: 0,
    meleeSkill: 80,
    baseDodge: 5,
    baseStrength: 40,
    baseAP: 6,
    initiative: 50,
    statusResistances: { SERVO_LOCK: 100, BURN: 100, SEVERE_BURN: 100, STUN: 80, BLEED: 50 },
  },
};

/** Armures Ferrailleurs converties depuis `src/game/armors.ts`. */
export const D100_ARMORS: Readonly<Record<ArmorId, PoweredArmor>> = {
  LIGHT: {
    id: 'armor_light',
    name: 'Combinaison de Coque « Pétrel »',
    maxIntegrity: 60,
    currentIntegrity: 60,
    fixedReduction: 2,
    absorptionPercent: 10,
    typeResistances: {
      KINETIC: 0,
      FIRE: 5,
      ELECTRIC: 10,
      PLASMA: -10,
      ANTIMATTER: -20,
    },
    maxEnergy: 0,
    currentEnergy: 0,
    energyDrainPerTurn: 0,
    servoStrengthBonus: 0,
    servoDodgeBonus: 0,
    unpoweredPenalty: 0,
  },
  MEDIUM: {
    id: 'armor_medium',
    name: 'Scaphandre de Chantier « Bastion »',
    maxIntegrity: 100,
    currentIntegrity: 100,
    fixedReduction: 6,
    absorptionPercent: 25,
    typeResistances: {
      KINETIC: 10,
      FIRE: 15,
      ELECTRIC: -10,
      PLASMA: 0,
      ANTIMATTER: -15,
    },
    maxEnergy: 100,
    currentEnergy: 100,
    energyDrainPerTurn: 2,
    servoStrengthBonus: 10,
    servoDodgeBonus: 5,
    unpoweredPenalty: 20,
  },
  HEAVY: {
    id: 'armor_heavy',
    name: 'Exosquelette Servo « Cargo MK-IV »',
    maxIntegrity: 150,
    currentIntegrity: 150,
    fixedReduction: 10,
    absorptionPercent: 35,
    typeResistances: {
      KINETIC: 20,
      FIRE: 25,
      ELECTRIC: -20,
      PLASMA: 5,
      ANTIMATTER: -10,
    },
    maxEnergy: 140,
    currentEnergy: 140,
    energyDrainPerTurn: 4,
    servoStrengthBonus: 20,
    servoDodgeBonus: 0,
    unpoweredPenalty: 30,
  },
  SUPER_HEAVY: {
    id: 'armor_super_heavy',
    name: 'Châssis de Démantèlement « Colosse »',
    maxIntegrity: 220,
    currentIntegrity: 220,
    fixedReduction: 14,
    absorptionPercent: 45,
    typeResistances: {
      KINETIC: 30,
      FIRE: 35,
      ELECTRIC: -25,
      PLASMA: 10,
      ANTIMATTER: 0,
    },
    maxEnergy: 180,
    currentEnergy: 180,
    energyDrainPerTurn: 6,
    servoStrengthBonus: 30,
    servoDodgeBonus: -5,
    unpoweredPenalty: 40,
  },
};

/** Carapaces organiques correspondant aux corps de la Verdure. */
export const D100_ENEMY_ARMORS: Readonly<Record<string, PoweredArmor>> = {
  spored_host: {
    id: 'carapace_spored_host',
    name: 'Tissu Fongique',
    maxIntegrity: 30,
    currentIntegrity: 30,
    fixedReduction: 2,
    absorptionPercent: 10,
    typeResistances: {
      KINETIC: 0,
      FIRE: -15,
      ELECTRIC: 0,
      PLASMA: 0,
      ANTIMATTER: -10,
    },
    maxEnergy: 0,
    currentEnergy: 0,
    energyDrainPerTurn: 0,
    servoStrengthBonus: 0,
    servoDodgeBonus: 0,
    unpoweredPenalty: 0,
  },
  spored_creeper: {
    id: 'carapace_spored_creeper',
    name: 'Membrane Souple',
    maxIntegrity: 20,
    currentIntegrity: 20,
    fixedReduction: 1,
    absorptionPercent: 5,
    typeResistances: {
      KINETIC: 0,
      FIRE: -20,
      ELECTRIC: 0,
      PLASMA: 0,
      ANTIMATTER: -10,
    },
    maxEnergy: 0,
    currentEnergy: 0,
    energyDrainPerTurn: 0,
    servoStrengthBonus: 0,
    servoDodgeBonus: 0,
    unpoweredPenalty: 0,
  },
  spored_brute: {
    id: 'carapace_spored_brute',
    name: 'Écorce Ligneuse',
    maxIntegrity: 80,
    currentIntegrity: 80,
    fixedReduction: 7,
    absorptionPercent: 30,
    typeResistances: {
      KINETIC: 15,
      FIRE: -10,
      ELECTRIC: 10,
      PLASMA: 0,
      ANTIMATTER: 0,
    },
    maxEnergy: 0,
    currentEnergy: 0,
    energyDrainPerTurn: 0,
    servoStrengthBonus: 0,
    servoDodgeBonus: 0,
    unpoweredPenalty: 0,
  },
  mycelium_mother: {
    id: 'carapace_mycelium_mother',
    name: 'Chitine Alpha',
    maxIntegrity: 120,
    currentIntegrity: 120,
    fixedReduction: 9,
    absorptionPercent: 35,
    typeResistances: {
      KINETIC: 20,
      FIRE: 100,
      ELECTRIC: 80,
      PLASMA: 10,
      ANTIMATTER: 0,
    },
    maxEnergy: 0,
    currentEnergy: 0,
    energyDrainPerTurn: 0,
    servoStrengthBonus: 0,
    servoDodgeBonus: 0,
    unpoweredPenalty: 0,
  },
};

/** Lanceurs à distance convertis depuis `src/game/weapons.ts`. */
export const D100_LAUNCHERS: Readonly<Record<string, RangedLauncher>> = {
  heavy_riveter: {
    id: 'heavy_riveter',
    name: 'Rivetier Lourd',
    compatibleAmmoCategory: 'BALLISTIC_RIFLE',
    accuracyMod: 0,
    optimalRange: 8,
    maxRange: 16,
    rangeFalloffPerTile: 3.5,
    burstCount: 2,
    apCost: 1,
    magazineSize: 20,
    currentAmmoCount: 20,
    reloadApCost: 2,
    damageMultiplier: 1.0,
    critBonus: 2,
  },
  torch_purger: {
    id: 'torch_purger',
    name: 'Chalumeau Purgeur',
    compatibleAmmoCategory: 'THERMAL_FUEL',
    accuracyMod: 10,
    optimalRange: 6,
    maxRange: 12,
    rangeFalloffPerTile: 5.0,
    burstCount: 1,
    apCost: 2,
    magazineSize: 6,
    currentAmmoCount: 6,
    reloadApCost: 3,
    damageMultiplier: 1.1,
    critBonus: 0,
  },
  helio_plasma: {
    id: 'helio_plasma',
    name: 'Torche Plasma Héliaque',
    compatibleAmmoCategory: 'ENERGY_CELL',
    accuracyMod: 5,
    optimalRange: 8,
    maxRange: 12,
    rangeFalloffPerTile: 4.0,
    burstCount: 2,
    apCost: 1,
    magazineSize: 8,
    currentAmmoCount: 8,
    reloadApCost: 2,
    damageMultiplier: 1.2,
    critBonus: 5,
  },
  arc_projector: {
    id: 'arc_projector',
    name: 'Projecteur à Arc « Voltigeur »',
    compatibleAmmoCategory: 'ENERGY_CELL',
    accuracyMod: 0,
    optimalRange: 6,
    maxRange: 8,
    rangeFalloffPerTile: 5.0,
    burstCount: 2,
    apCost: 1,
    magazineSize: 12,
    currentAmmoCount: 12,
    reloadApCost: 2,
    damageMultiplier: 1.0,
    critBonus: 3,
  },
};

/** Munitions d100 (dont 2 munitions alternatives pour `BALLISTIC_RIFLE`). */
export const D100_AMMUNITIONS: Readonly<Record<string, Ammunition>> = {
  ammo_rivet_tungsten_ap: {
    id: 'ammo_rivet_tungsten_ap',
    name: 'Rivet Tungstène Perforant',
    ammoCategory: 'BALLISTIC_RIFLE',
    damageType: 'KINETIC',
    minDamage: 14,
    maxDamage: 20,
    armorPenetration: 40,
    armorWearMultiplier: 0.4,
    energyDrainMultiplier: 0.0,
    accuracyMod: 0,
    rangeMod: 2,
    critChance: 8,
    statusEffect: null,
  },
  ammo_rivet_iem_capacitor: {
    id: 'ammo_rivet_iem_capacitor',
    name: 'Cartouche à Condensateur IEM',
    ammoCategory: 'BALLISTIC_RIFLE',
    damageType: 'ELECTRIC',
    minDamage: 6,
    maxDamage: 10,
    armorPenetration: 10,
    armorWearMultiplier: 0.1,
    energyDrainMultiplier: 2.5,
    accuracyMod: -5,
    rangeMod: -2,
    critChance: 5,
    statusEffect: { type: 'SERVO_LOCK', applyChance: 40 },
  },
  ammo_thermal_gel: {
    id: 'ammo_thermal_gel',
    name: 'Gel Thermique Pressurisé',
    ammoCategory: 'THERMAL_FUEL',
    damageType: 'FIRE',
    minDamage: 18,
    maxDamage: 26,
    armorPenetration: 15,
    armorWearMultiplier: 0.5,
    energyDrainMultiplier: 0.8,
    accuracyMod: 5,
    rangeMod: 0,
    critChance: 4,
    statusEffect: { type: 'BURN', applyChance: 55 },
  },
  ammo_plasma_cell: {
    id: 'ammo_plasma_cell',
    name: 'Cellule Plasma Héliaque',
    ammoCategory: 'ENERGY_CELL',
    damageType: 'PLASMA',
    minDamage: 16,
    maxDamage: 24,
    armorPenetration: 55,
    armorWearMultiplier: 1.8,
    energyDrainMultiplier: 0.4,
    accuracyMod: 0,
    rangeMod: 0,
    critChance: 8,
    statusEffect: { type: 'SEVERE_BURN', applyChance: 35 },
  },
  ammo_arc_cell: {
    id: 'ammo_arc_cell',
    name: "Condensateur d'Arc Voltaïque",
    ammoCategory: 'ENERGY_CELL',
    damageType: 'ELECTRIC',
    minDamage: 10,
    maxDamage: 15,
    armorPenetration: 15,
    armorWearMultiplier: 0.2,
    energyDrainMultiplier: 2.2,
    accuracyMod: 5,
    rangeMod: -1,
    critChance: 6,
    statusEffect: { type: 'SERVO_LOCK', applyChance: 45 },
  },
};

/** Armes de corps à corps converties. */
export const D100_MELEE_WEAPONS: Readonly<Record<string, MeleeWeapon>> = {
  plasma_cutter: {
    id: 'plasma_cutter',
    name: 'Découpeur Plasma',
    handlingMod: 5,
    damageType: 'PLASMA',
    minDamage: 14,
    maxDamage: 22,
    strengthScaling: 0.35,
    armorPenetration: 45,
    armorWearMultiplier: 1.6,
    energyDrainMultiplier: 0.2,
    parryBonus: 15,
    apCost: 1,
    energyCostPerSwing: 4,
    critChance: 10,
    statusEffect: { type: 'SEVERE_BURN', applyChance: 25 },
  },
  hydraulic_claw: {
    id: 'hydraulic_claw',
    name: 'Pince Hydraulique',
    handlingMod: 0,
    damageType: 'KINETIC',
    minDamage: 10,
    maxDamage: 16,
    strengthScaling: 0.5,
    armorPenetration: 20,
    armorWearMultiplier: 0.6,
    energyDrainMultiplier: 0,
    parryBonus: 5,
    apCost: 1,
    energyCostPerSwing: 0,
    critChance: 5,
    statusEffect: { type: 'BLEED', applyChance: 20 },
  },
};

export function isAmmoCompatible(launcher: RangedLauncher, ammo: Ammunition): boolean {
  return launcher.compatibleAmmoCategory === ammo.ammoCategory;
}

function isFiniteInRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

function isNonNegativeFinite(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function checkStatusEffect(
  label: string,
  effect: StatusEffectSpec | null | undefined,
  errors: string[],
): void {
  if (!effect) return;
  if (!(STATUS_EFFECT_TYPES as readonly string[]).includes(effect.type)) {
    errors.push(`${label}: statut inconnu "${String(effect.type)}"`);
  }
  if (!isFiniteInRange(effect.applyChance, 0, 100)) {
    errors.push(`${label}: applyChance hors bornes [0, 100] (${effect.applyChance})`);
  }
}

function checkTypeResistances(
  label: string,
  resistances: DamageResistanceMap,
  errors: string[],
): void {
  for (const [k, v] of Object.entries(resistances)) {
    if (!(DAMAGE_TYPES as readonly string[]).includes(k)) {
      errors.push(`${label}: DamageType inconnu "${k}"`);
    }
    if (typeof v !== 'number' || !isFiniteInRange(v, -100, 100)) {
      errors.push(`${label}: résistance ${k} hors bornes [-100, 100] (${String(v)})`);
    }
  }
}

function checkStatusResistances(
  label: string,
  resistances: StatusResistanceMap,
  errors: string[],
): void {
  for (const [k, v] of Object.entries(resistances)) {
    if (!(STATUS_EFFECT_TYPES as readonly string[]).includes(k)) {
      errors.push(`${label}: StatusEffectType inconnu "${k}"`);
    }
    if (typeof v !== 'number' || !isFiniteInRange(v, 0, 100)) {
      errors.push(`${label}: résistance statut ${k} hors bornes [0, 100] (${String(v)})`);
    }
  }
}

export function validateBody(body: CharacterBody): string[] {
  const errors: string[] = [];
  const label = `body:${body.id}`;
  if (!body.id.trim() || !body.name.trim()) errors.push(`${label}: id ou nom vide`);
  if (!Number.isFinite(body.maxHP) || body.maxHP <= 0) errors.push(`${label}: maxHP <= 0`);
  if (!isFiniteInRange(body.currentHP, 0, body.maxHP)) errors.push(`${label}: currentHP hors [0, maxHP]`);
  if (!isFiniteInRange(body.rangedSkill, 0, 100)) errors.push(`${label}: rangedSkill hors [0, 100]`);
  if (!isFiniteInRange(body.meleeSkill, 0, 100)) errors.push(`${label}: meleeSkill hors [0, 100]`);
  if (!isFiniteInRange(body.baseDodge, 0, 100)) errors.push(`${label}: baseDodge hors [0, 100]`);
  if (!isNonNegativeFinite(body.baseStrength)) errors.push(`${label}: baseStrength < 0`);
  if (!Number.isInteger(body.baseAP) || body.baseAP < 1) errors.push(`${label}: baseAP < 1`);
  if (!isNonNegativeFinite(body.initiative)) errors.push(`${label}: initiative < 0`);
  checkStatusResistances(label, body.statusResistances, errors);
  return errors;
}

export function validateArmor(armor: PoweredArmor): string[] {
  const errors: string[] = [];
  const label = `armor:${armor.id}`;
  if (!armor.id.trim() || !armor.name.trim()) errors.push(`${label}: id ou nom vide`);
  if (!isNonNegativeFinite(armor.maxIntegrity)) errors.push(`${label}: maxIntegrity < 0`);
  if (!isFiniteInRange(armor.currentIntegrity, 0, armor.maxIntegrity)) {
    errors.push(`${label}: currentIntegrity hors [0, maxIntegrity]`);
  }
  if (!isNonNegativeFinite(armor.fixedReduction)) errors.push(`${label}: fixedReduction < 0`);
  if (!isFiniteInRange(armor.absorptionPercent, 0, 100)) {
    errors.push(`${label}: absorptionPercent hors [0, 100]`);
  }
  if (!isNonNegativeFinite(armor.maxEnergy)) errors.push(`${label}: maxEnergy < 0`);
  if (!isFiniteInRange(armor.currentEnergy, 0, armor.maxEnergy)) {
    errors.push(`${label}: currentEnergy hors [0, maxEnergy]`);
  }
  if (!isNonNegativeFinite(armor.energyDrainPerTurn)) errors.push(`${label}: energyDrainPerTurn < 0`);
  if (!Number.isFinite(armor.servoStrengthBonus)) errors.push(`${label}: servoStrengthBonus invalide`);
  if (!Number.isFinite(armor.servoDodgeBonus)) errors.push(`${label}: servoDodgeBonus invalide`);
  if (!isFiniteInRange(armor.unpoweredPenalty, 0, 100)) {
    errors.push(`${label}: unpoweredPenalty hors [0, 100]`);
  }
  checkTypeResistances(label, armor.typeResistances, errors);
  return errors;
}

export function validateLauncher(launcher: RangedLauncher): string[] {
  const errors: string[] = [];
  const label = `launcher:${launcher.id}`;
  if (!launcher.id.trim() || !launcher.name.trim()) errors.push(`${label}: id ou nom vide`);
  if (!(AMMO_CATEGORIES as readonly string[]).includes(launcher.compatibleAmmoCategory)) {
    errors.push(`${label}: catégorie de munition inconnue`);
  }
  if (!isFiniteInRange(launcher.accuracyMod, -100, 100)) errors.push(`${label}: accuracyMod hors [-100, 100]`);
  if (!isNonNegativeFinite(launcher.optimalRange)) errors.push(`${label}: optimalRange < 0`);
  if (!Number.isFinite(launcher.maxRange) || launcher.maxRange < launcher.optimalRange) {
    errors.push(`${label}: maxRange < optimalRange`);
  }
  if (!isNonNegativeFinite(launcher.rangeFalloffPerTile)) {
    errors.push(`${label}: rangeFalloffPerTile < 0`);
  }
  if (!Number.isInteger(launcher.burstCount) || launcher.burstCount < 1) {
    errors.push(`${label}: burstCount < 1`);
  }
  if (!Number.isInteger(launcher.apCost) || launcher.apCost < 1) errors.push(`${label}: apCost < 1`);
  if (!Number.isInteger(launcher.magazineSize) || launcher.magazineSize < 1) {
    errors.push(`${label}: magazineSize < 1`);
  }
  if (!isFiniteInRange(launcher.currentAmmoCount, 0, launcher.magazineSize)) {
    errors.push(`${label}: currentAmmoCount hors [0, magazineSize]`);
  }
  if (!Number.isInteger(launcher.reloadApCost) || launcher.reloadApCost < 0) {
    errors.push(`${label}: reloadApCost < 0`);
  }
  if (!Number.isFinite(launcher.damageMultiplier) || launcher.damageMultiplier <= 0) {
    errors.push(`${label}: damageMultiplier <= 0`);
  }
  if (!isFiniteInRange(launcher.critBonus, -100, 100)) errors.push(`${label}: critBonus hors [-100, 100]`);
  return errors;
}

export function validateAmmunition(ammo: Ammunition): string[] {
  const errors: string[] = [];
  const label = `ammo:${ammo.id}`;
  if (!ammo.id.trim() || !ammo.name.trim()) errors.push(`${label}: id ou nom vide`);
  if (!(AMMO_CATEGORIES as readonly string[]).includes(ammo.ammoCategory)) {
    errors.push(`${label}: ammoCategory inconnue`);
  }
  if (!(DAMAGE_TYPES as readonly string[]).includes(ammo.damageType)) {
    errors.push(`${label}: damageType inconnu`);
  }
  if (!isNonNegativeFinite(ammo.minDamage) || !isNonNegativeFinite(ammo.maxDamage)) {
    errors.push(`${label}: plage de dégâts négative`);
  } else if (ammo.minDamage > ammo.maxDamage) {
    errors.push(`${label}: minDamage > maxDamage`);
  }
  if (!isFiniteInRange(ammo.armorPenetration, 0, 100)) {
    errors.push(`${label}: armorPenetration hors [0, 100]`);
  }
  if (!isNonNegativeFinite(ammo.armorWearMultiplier)) {
    errors.push(`${label}: armorWearMultiplier < 0`);
  }
  if (!isNonNegativeFinite(ammo.energyDrainMultiplier)) {
    errors.push(`${label}: energyDrainMultiplier < 0`);
  }
  if (!isFiniteInRange(ammo.accuracyMod, -100, 100)) errors.push(`${label}: accuracyMod hors [-100, 100]`);
  if (!Number.isFinite(ammo.rangeMod)) errors.push(`${label}: rangeMod invalide`);
  if (!isFiniteInRange(ammo.critChance, 0, 100)) errors.push(`${label}: critChance hors [0, 100]`);
  checkStatusEffect(label, ammo.statusEffect, errors);
  return errors;
}

export function validateMeleeWeapon(weapon: MeleeWeapon): string[] {
  const errors: string[] = [];
  const label = `melee:${weapon.id}`;
  if (!weapon.id.trim() || !weapon.name.trim()) errors.push(`${label}: id ou nom vide`);
  if (!(DAMAGE_TYPES as readonly string[]).includes(weapon.damageType)) {
    errors.push(`${label}: damageType inconnu`);
  }
  if (!isFiniteInRange(weapon.handlingMod, -100, 100)) errors.push(`${label}: handlingMod hors [-100, 100]`);
  if (!isNonNegativeFinite(weapon.minDamage) || !isNonNegativeFinite(weapon.maxDamage)) {
    errors.push(`${label}: plage de dégâts négative`);
  } else if (weapon.minDamage > weapon.maxDamage) {
    errors.push(`${label}: minDamage > maxDamage`);
  }
  if (!isNonNegativeFinite(weapon.strengthScaling)) errors.push(`${label}: strengthScaling < 0`);
  if (!isFiniteInRange(weapon.armorPenetration, 0, 100)) {
    errors.push(`${label}: armorPenetration hors [0, 100]`);
  }
  if (!isNonNegativeFinite(weapon.armorWearMultiplier)) {
    errors.push(`${label}: armorWearMultiplier < 0`);
  }
  if (weapon.energyDrainMultiplier !== undefined && !isNonNegativeFinite(weapon.energyDrainMultiplier)) {
    errors.push(`${label}: energyDrainMultiplier < 0`);
  }
  if (!isFiniteInRange(weapon.parryBonus, 0, 100)) errors.push(`${label}: parryBonus hors [0, 100]`);
  if (!Number.isInteger(weapon.apCost) || weapon.apCost < 1) errors.push(`${label}: apCost < 1`);
  if (weapon.energyCostPerSwing !== undefined && !isNonNegativeFinite(weapon.energyCostPerSwing)) {
    errors.push(`${label}: energyCostPerSwing < 0`);
  }
  if (weapon.critChance !== undefined && !isFiniteInRange(weapon.critChance, 0, 100)) {
    errors.push(`${label}: critChance hors [0, 100]`);
  }
  checkStatusEffect(label, weapon.statusEffect, errors);
  return errors;
}

/** Valide l'ensemble des catalogues d100 et retourne la liste des anomalies (vide si sain). */
export function validateAllCatalogs(): string[] {
  const errors: string[] = [];
  for (const body of Object.values(D100_BODIES)) errors.push(...validateBody(body));
  for (const armor of Object.values(D100_ARMORS)) errors.push(...validateArmor(armor));
  for (const armor of Object.values(D100_ENEMY_ARMORS)) errors.push(...validateArmor(armor));
  for (const launcher of Object.values(D100_LAUNCHERS)) {
    errors.push(...validateLauncher(launcher));
    const hasCompatibleAmmo = Object.values(D100_AMMUNITIONS).some((a) =>
      isAmmoCompatible(launcher, a),
    );
    if (!hasCompatibleAmmo) {
      errors.push(`launcher:${launcher.id}: aucune munition compatible dans D100_AMMUNITIONS`);
    }
  }
  for (const ammo of Object.values(D100_AMMUNITIONS)) errors.push(...validateAmmunition(ammo));
  for (const melee of Object.values(D100_MELEE_WEAPONS)) errors.push(...validateMeleeWeapon(melee));
  return errors;
}
