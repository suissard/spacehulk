import type { ArmorId } from '../types';
import {
  AMMO_CATEGORIES,
  DAMAGE_TYPES,
  STATUS_EFFECT_TYPES,
  type Ammunition,
  type CharacterBody,
  type DamageResistanceMap,
  type KnockbackSpec,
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
    faction: 'SALVAGER',
    maxHP: 26,
    currentHP: 26,
    rangedSkill: 57,
    meleeSkill: 68,
    baseDodge: 10,
    baseStrength: 20,
    baseAP: 4,
    initiative: 50,
    statusResistances: { BLEED: 10, BURN: 10, STUN: 15 },
    mass: 1.2,
  },
  salvager_foreman: {
    id: 'salvager_foreman',
    name: "Chef d'Équipe",
    faction: 'SALVAGER',
    maxHP: 32,
    currentHP: 32,
    rangedSkill: 62,
    meleeSkill: 78,
    baseDodge: 12,
    baseStrength: 24,
    baseAP: 4,
    initiative: 55,
    statusResistances: { BLEED: 15, BURN: 15, STUN: 25 },
    mass: 1.3,
  },
  spored_host: {
    id: 'spored_host',
    name: 'Sporulé Infesté',
    faction: 'SPORED',
    maxHP: 28,
    currentHP: 28,
    rangedSkill: 0,
    meleeSkill: 78,
    baseDodge: 12,
    baseStrength: 22,
    baseAP: 6,
    initiative: 45,
    statusResistances: { SERVO_LOCK: 100, STUN: 10 },
    mass: 1.0,
  },
  spored_creeper: {
    id: 'spored_creeper',
    name: 'Rampant Filandreux',
    faction: 'SPORED',
    maxHP: 20,
    currentHP: 20,
    rangedSkill: 0,
    meleeSkill: 80,
    baseDodge: 24,
    baseStrength: 16,
    baseAP: 8,
    initiative: 65,
    statusResistances: { SERVO_LOCK: 100, STUN: 5 },
    mass: 0.7,
  },
  spored_brute: {
    id: 'spored_brute',
    name: 'Souche Noueuse',
    faction: 'SPORED',
    maxHP: 65,
    currentHP: 65,
    rangedSkill: 0,
    meleeSkill: 82,
    baseDodge: 4,
    baseStrength: 34,
    baseAP: 4,
    initiative: 30,
    statusResistances: { SERVO_LOCK: 100, BLEED: 40, STUN: 50 },
    mass: 2.6,
  },
  mycelium_mother: {
    id: 'mycelium_mother',
    name: 'Mycète-Mère',
    faction: 'SPORED',
    maxHP: 75,
    currentHP: 75,
    rangedSkill: 0,
    meleeSkill: 88,
    baseDodge: 5,
    baseStrength: 40,
    baseAP: 6,
    initiative: 50,
    statusResistances: { SERVO_LOCK: 100, BURN: 100, SEVERE_BURN: 100, STUN: 80, BLEED: 50 },
    mass: 3.5,
  },
};

/** Armures Ferrailleurs converties depuis `src/game/armors.ts`. */
export const D100_ARMORS: Readonly<Record<ArmorId, PoweredArmor>> = {
  LIGHT: {
    id: 'armor_light',
    name: 'Combinaison de Coque « Pétrel »',
    maxIntegrity: 40,
    currentIntegrity: 40,
    fixedReduction: 1,
    absorptionPercent: 8,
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
    stabilizerAccuracyBonus: 10,
  },
  MEDIUM: {
    id: 'armor_medium',
    name: 'Scaphandre de Chantier « Bastion »',
    maxIntegrity: 60,
    currentIntegrity: 60,
    fixedReduction: 4,
    absorptionPercent: 18,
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
    stabilizerAccuracyBonus: 10,
  },
  HEAVY: {
    id: 'armor_heavy',
    name: 'Exosquelette Servo « Cargo MK-IV »',
    maxIntegrity: 115,
    currentIntegrity: 115,
    fixedReduction: 8,
    absorptionPercent: 28,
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
    stabilizerAccuracyBonus: 20,
  },
  SUPER_HEAVY: {
    id: 'armor_super_heavy',
    name: 'Châssis de Démantèlement « Colosse »',
    maxIntegrity: 140,
    currentIntegrity: 140,
    fixedReduction: 9,
    absorptionPercent: 35,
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
    stabilizerAccuracyBonus: 20,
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
    fixedReduction: 7,
    absorptionPercent: 28,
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
    accuracyMod: 42,
    optimalRange: 12,
    maxRange: 12,
    rangeFalloffPerTile: 4.0,
    burstCount: 1,
    apCost: 2,
    magazineSize: 6,
    currentAmmoCount: 6,
    reloadApCost: 3,
    damageMultiplier: 1.2,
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
  rotary_autocannon: {
    id: 'rotary_autocannon',
    name: 'Autocanon Rotatif',
    compatibleAmmoCategory: 'HEAVY_CANNON',
    accuracyMod: 10,
    optimalRange: 10,
    maxRange: 20,
    rangeFalloffPerTile: 3.0,
    burstCount: 3,
    apCost: 1,
    magazineSize: 10,
    currentAmmoCount: 10,
    reloadApCost: 4,
    damageMultiplier: 1.1,
    critBonus: 4,
  },
  pulse_carbine: {
    id: 'pulse_carbine',
    name: 'Carabine à Impulsions « Lyre »',
    compatibleAmmoCategory: 'ENERGY_CELL',
    accuracyMod: -5,
    optimalRange: 8,
    maxRange: 12,
    rangeFalloffPerTile: 4.0,
    burstCount: 3,
    apCost: 1,
    magazineSize: 24,
    currentAmmoCount: 24,
    reloadApCost: 2,
    damageMultiplier: 0.9,
    critBonus: 2,
  },
  cryo_flechette: {
    id: 'cryo_flechette',
    name: 'Fusil à Fléchettes Cryo',
    compatibleAmmoCategory: 'BALLISTIC_RIFLE',
    accuracyMod: -5,
    optimalRange: 5,
    maxRange: 6,
    rangeFalloffPerTile: 6.0,
    burstCount: 4,
    apCost: 1,
    magazineSize: 24,
    currentAmmoCount: 24,
    reloadApCost: 2,
    damageMultiplier: 0.85,
    critBonus: 2,
  },
  coherent_beam: {
    id: 'coherent_beam',
    name: 'Faisceau Cohérent L-9',
    compatibleAmmoCategory: 'ENERGY_CELL',
    accuracyMod: 15,
    optimalRange: 14,
    maxRange: 24,
    rangeFalloffPerTile: 2.0,
    burstCount: 1,
    apCost: 1,
    magazineSize: 20,
    currentAmmoCount: 20,
    reloadApCost: 2,
    damageMultiplier: 1.3,
    critBonus: 8,
  },
  sonic_cannon: {
    id: 'sonic_cannon',
    name: 'Canon Sonique « Glas »',
    compatibleAmmoCategory: 'HEAVY_CANNON',
    accuracyMod: 5,
    optimalRange: 6,
    maxRange: 8,
    rangeFalloffPerTile: 5.0,
    burstCount: 2,
    apCost: 1,
    magazineSize: 16,
    currentAmmoCount: 16,
    reloadApCost: 2,
    damageMultiplier: 1.0,
    critBonus: 3,
    knockback: { force: 3.2, kind: 'sonic' },
  },
  thermal_lance: {
    id: 'thermal_lance',
    name: 'Projecteur Thermique « Arc-Bleu »',
    compatibleAmmoCategory: 'THERMAL_FUEL',
    accuracyMod: 32,
    optimalRange: 8,
    maxRange: 8,
    rangeFalloffPerTile: 4.0,
    burstCount: 1,
    apCost: 2,
    magazineSize: 4,
    currentAmmoCount: 4,
    reloadApCost: 3,
    damageMultiplier: 1.25,
    critBonus: 2,
  },
  swarm_missiles: {
    id: 'swarm_missiles',
    name: 'Nuée de Micro-Missiles « Frelon »',
    compatibleAmmoCategory: 'HEAVY_CANNON',
    accuracyMod: 15,
    optimalRange: 10,
    maxRange: 12,
    rangeFalloffPerTile: 3.0,
    burstCount: 1,
    apCost: 1,
    magazineSize: 4,
    currentAmmoCount: 4,
    reloadApCost: 3,
    damageMultiplier: 1.3,
    critBonus: 5,
  },
  mag_rail: {
    id: 'mag_rail',
    name: 'Fusil Magnétique « Aiguillon »',
    compatibleAmmoCategory: 'HEAVY_CANNON',
    accuracyMod: 15,
    optimalRange: 16,
    maxRange: 24,
    rangeFalloffPerTile: 1.5,
    burstCount: 1,
    apCost: 1,
    magazineSize: 6,
    currentAmmoCount: 6,
    reloadApCost: 3,
    damageMultiplier: 1.4,
    critBonus: 10,
  },
  gravity_lance: {
    id: 'gravity_lance',
    name: 'Lance à Singularité',
    compatibleAmmoCategory: 'ENERGY_CELL',
    accuracyMod: 15,
    optimalRange: 8,
    maxRange: 10,
    rangeFalloffPerTile: 3.0,
    burstCount: 1,
    apCost: 1,
    magazineSize: 3,
    currentAmmoCount: 3,
    reloadApCost: 3,
    damageMultiplier: 1.5,
    critBonus: 12,
  },
  cem_surge: {
    id: 'cem_surge',
    name: 'Décharge CEM',
    compatibleAmmoCategory: 'ENERGY_CELL',
    accuracyMod: 25,
    optimalRange: 6,
    maxRange: 12,
    rangeFalloffPerTile: 3.0,
    burstCount: 1,
    apCost: 1,
    magazineSize: 20,
    currentAmmoCount: 20,
    reloadApCost: 1,
    damageMultiplier: 1.2,
    critBonus: 5,
  },
};

/** Munitions d100 (dont 2 munitions alternatives pour `BALLISTIC_RIFLE`). */
export const D100_AMMUNITIONS: Readonly<Record<string, Ammunition>> = {
  ammo_rivet_tungsten_ap: {
    id: 'ammo_rivet_tungsten_ap',
    name: 'Rivet Tungstène Perforant',
    ammoCategory: 'BALLISTIC_RIFLE',
    damageType: 'KINETIC',
    minDamage: 13,
    maxDamage: 19,
    armorPenetration: 40,
    armorWearMultiplier: 0.4,
    energyDrainMultiplier: 0.0,
    accuracyMod: 0,
    rangeMod: 2,
    critChance: 8,
    statusEffect: null,
    knockback: { force: 1.0, kind: 'kinetic' },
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
    minDamage: 28,
    maxDamage: 36,
    armorPenetration: 20,
    armorWearMultiplier: 0.6,
    energyDrainMultiplier: 0.8,
    accuracyMod: 5,
    rangeMod: 0,
    critChance: 4,
    statusEffect: { type: 'BURN', applyChance: 55 },
  },
  ammo_thermal_lance_arc: {
    id: 'ammo_thermal_lance_arc',
    name: 'Arc Thermique Arc-Bleu',
    ammoCategory: 'THERMAL_FUEL',
    damageType: 'FIRE',
    minDamage: 24,
    maxDamage: 32,
    armorPenetration: 25,
    armorWearMultiplier: 0.8,
    energyDrainMultiplier: 1.0,
    accuracyMod: 5,
    rangeMod: 0,
    critChance: 5,
    statusEffect: { type: 'SEVERE_BURN', applyChance: 60 },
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
  ammo_pulse_bolt: {
    id: 'ammo_pulse_bolt',
    name: 'Impulsion Cohérente Lyre',
    ammoCategory: 'ENERGY_CELL',
    damageType: 'ELECTRIC',
    minDamage: 10,
    maxDamage: 16,
    armorPenetration: 25,
    armorWearMultiplier: 0.3,
    energyDrainMultiplier: 1.2,
    accuracyMod: 0,
    rangeMod: 0,
    critChance: 6,
    statusEffect: { type: 'SERVO_LOCK', applyChance: 25 },
  },
  ammo_coherent_beam_cell: {
    id: 'ammo_coherent_beam_cell',
    name: 'Batterie Laser L-9',
    ammoCategory: 'ENERGY_CELL',
    damageType: 'PLASMA',
    minDamage: 22,
    maxDamage: 30,
    armorPenetration: 50,
    armorWearMultiplier: 1.2,
    energyDrainMultiplier: 0.3,
    accuracyMod: 5,
    rangeMod: 0,
    critChance: 10,
    statusEffect: { type: 'BURN', applyChance: 30 },
  },
  ammo_singularity_core: {
    id: 'ammo_singularity_core',
    name: 'Noyau à Singularité',
    ammoCategory: 'ENERGY_CELL',
    damageType: 'ANTIMATTER',
    minDamage: 50,
    maxDamage: 70,
    armorPenetration: 90,
    armorWearMultiplier: 2.5,
    energyDrainMultiplier: 1.5,
    accuracyMod: 5,
    rangeMod: 0,
    critChance: 15,
    statusEffect: { type: 'ANNIHILATION', applyChance: 80 },
  },
  ammo_cem_surge: {
    id: 'ammo_cem_surge',
    name: 'Impulsion CEM de Secteur',
    ammoCategory: 'ENERGY_CELL',
    damageType: 'ELECTRIC',
    minDamage: 30,
    maxDamage: 40,
    armorPenetration: 80,
    armorWearMultiplier: 0.4,
    energyDrainMultiplier: 2.5,
    accuracyMod: 10,
    rangeMod: 0,
    critChance: 10,
    statusEffect: { type: 'STUN', applyChance: 70 },
  },
  ammo_cryo_flechette: {
    id: 'ammo_cryo_flechette',
    name: 'Fléchettes Cryogéniques',
    ammoCategory: 'BALLISTIC_RIFLE',
    damageType: 'KINETIC',
    minDamage: 10,
    maxDamage: 15,
    armorPenetration: 30,
    armorWearMultiplier: 0.3,
    energyDrainMultiplier: 0.0,
    accuracyMod: 0,
    rangeMod: 0,
    critChance: 6,
    statusEffect: { type: 'BLEED', applyChance: 25 },
  },
  ammo_autocannon_ap: {
    id: 'ammo_autocannon_ap',
    name: 'Obus Rotatif Perforant 20mm',
    ammoCategory: 'HEAVY_CANNON',
    damageType: 'KINETIC',
    minDamage: 16,
    maxDamage: 24,
    armorPenetration: 50,
    armorWearMultiplier: 0.7,
    energyDrainMultiplier: 0.0,
    accuracyMod: 0,
    rangeMod: 2,
    critChance: 8,
    statusEffect: null,
    knockback: { force: 1.8, kind: 'kinetic' },
  },
  ammo_sonic_wave: {
    id: 'ammo_sonic_wave',
    name: 'Onde de Choc Sonique',
    ammoCategory: 'HEAVY_CANNON',
    damageType: 'KINETIC',
    minDamage: 15,
    maxDamage: 22,
    armorPenetration: 35,
    armorWearMultiplier: 0.6,
    energyDrainMultiplier: 0.2,
    accuracyMod: 5,
    rangeMod: 0,
    critChance: 6,
    statusEffect: { type: 'KNOCKBACK', applyChance: 60 },
    knockback: { force: 3.2, kind: 'sonic' },
  },
  ammo_micro_missile: {
    id: 'ammo_micro_missile',
    name: 'Salve de Micro-Missiles Frelon',
    ammoCategory: 'HEAVY_CANNON',
    damageType: 'FIRE',
    minDamage: 24,
    maxDamage: 34,
    armorPenetration: 40,
    armorWearMultiplier: 1.4,
    energyDrainMultiplier: 0.4,
    accuracyMod: 5,
    rangeMod: 0,
    critChance: 8,
    statusEffect: { type: 'BURN', applyChance: 40 },
    knockback: { force: 2.4, kind: 'kinetic' },
  },
  ammo_mag_slug: {
    id: 'ammo_mag_slug',
    name: 'Pénétrateur Magnétique Aiguillon',
    ammoCategory: 'HEAVY_CANNON',
    damageType: 'KINETIC',
    minDamage: 24,
    maxDamage: 34,
    armorPenetration: 70,
    armorWearMultiplier: 1.0,
    energyDrainMultiplier: 0.0,
    accuracyMod: 5,
    rangeMod: 2,
    critChance: 12,
    statusEffect: null,
    knockback: { force: 2.6, kind: 'kinetic' },
  },
};

/** Armes de corps à corps converties. */
export const D100_MELEE_WEAPONS: Readonly<Record<string, MeleeWeapon>> = {
  plasma_cutter: {
    id: 'plasma_cutter',
    name: 'Découpeur Plasma',
    handlingMod: 5,
    damageType: 'PLASMA',
    minDamage: 20,
    maxDamage: 28,
    strengthScaling: 0.35,
    armorPenetration: 55,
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
    minDamage: 16,
    maxDamage: 24,
    strengthScaling: 0.5,
    armorPenetration: 30,
    armorWearMultiplier: 0.6,
    energyDrainMultiplier: 0,
    parryBonus: 5,
    apCost: 1,
    energyCostPerSwing: 0,
    critChance: 5,
    statusEffect: { type: 'BLEED', applyChance: 20 },
    knockback: { force: 1.2, kind: 'kinetic' },
  },
  breach_saw: {
    id: 'breach_saw',
    name: 'Scie de Brèche',
    handlingMod: -5,
    damageType: 'KINETIC',
    minDamage: 16,
    maxDamage: 24,
    strengthScaling: 0.45,
    armorPenetration: 55,
    armorWearMultiplier: 1.8,
    energyDrainMultiplier: 0,
    parryBonus: 5,
    apCost: 1,
    energyCostPerSwing: 0,
    critChance: 8,
    statusEffect: { type: 'BLEED', applyChance: 30 },
  },
  dual_shears: {
    id: 'dual_shears',
    name: 'Doubles Cisailles',
    handlingMod: 15,
    damageType: 'KINETIC',
    minDamage: 22,
    maxDamage: 32,
    strengthScaling: 0.45,
    armorPenetration: 45,
    armorWearMultiplier: 0.9,
    energyDrainMultiplier: 0,
    parryBonus: 10,
    apCost: 1,
    energyCostPerSwing: 0,
    critChance: 12,
    statusEffect: { type: 'BLEED', applyChance: 35 },
  },
  pneumatic_ram: {
    id: 'pneumatic_ram',
    name: 'Bélier Pneumatique',
    handlingMod: 5,
    damageType: 'KINETIC',
    minDamage: 20,
    maxDamage: 30,
    strengthScaling: 0.65,
    armorPenetration: 45,
    armorWearMultiplier: 1.2,
    energyDrainMultiplier: 0,
    parryBonus: 30,
    apCost: 1,
    energyCostPerSwing: 0,
    critChance: 8,
    statusEffect: { type: 'STUN', applyChance: 35 },
    knockback: { force: 2.8, kind: 'kinetic' },
  },
  cem_pike: {
    id: 'cem_pike',
    name: 'Pique CEM',
    handlingMod: 10,
    damageType: 'ELECTRIC',
    minDamage: 18,
    maxDamage: 26,
    strengthScaling: 0.35,
    armorPenetration: 55,
    armorWearMultiplier: 0.5,
    energyDrainMultiplier: 2.0,
    parryBonus: 15,
    apCost: 1,
    energyCostPerSwing: 4,
    critChance: 10,
    statusEffect: { type: 'STUN', applyChance: 40 },
  },
};

/** Armes naturelles de mêlée des unités de la Verdure. */
export const D100_ENEMY_MELEE_WEAPONS: Readonly<Record<string, MeleeWeapon>> = {
  fungal_claws: {
    id: 'fungal_claws',
    name: 'Griffes Mycéliennes',
    handlingMod: 0,
    damageType: 'KINETIC',
    // Calibré pour qu'un Ferrailleur en armure standard encaisse ~3 coups (7,5 à 10,7 PV par coup).
    minDamage: 7,
    maxDamage: 11,
    strengthScaling: 0.2,
    armorPenetration: 45,
    armorWearMultiplier: 0.8,
    energyDrainMultiplier: 0,
    parryBonus: 5,
    apCost: 1,
    energyCostPerSwing: 0,
    critChance: 8,
    statusEffect: { type: 'BLEED', applyChance: 20 },
  },
  fungal_creeper_claws: {
    id: 'fungal_creeper_claws',
    name: 'Crochets de Rampant',
    handlingMod: -5,
    damageType: 'KINETIC',
    minDamage: 20,
    maxDamage: 28,
    strengthScaling: 0.4,
    armorPenetration: 45,
    armorWearMultiplier: 0.5,
    energyDrainMultiplier: 0,
    parryBonus: 5,
    apCost: 1,
    energyCostPerSwing: 0,
    critChance: 6,
    statusEffect: { type: 'BLEED', applyChance: 15 },
  },
  fungal_thorn_spurs: {
    id: 'fungal_thorn_spurs',
    name: 'Éperons Ligneux',
    handlingMod: 5,
    damageType: 'KINETIC',
    minDamage: 24,
    maxDamage: 34,
    strengthScaling: 0.55,
    armorPenetration: 55,
    armorWearMultiplier: 1.2,
    energyDrainMultiplier: 0,
    parryBonus: 10,
    apCost: 1,
    energyCostPerSwing: 0,
    critChance: 10,
    statusEffect: { type: 'BLEED', applyChance: 30 },
  },
  fungal_scythes: {
    id: 'fungal_scythes',
    name: 'Faux Mycéliennes',
    handlingMod: 10,
    damageType: 'KINETIC',
    minDamage: 28,
    maxDamage: 38,
    strengthScaling: 0.65,
    armorPenetration: 62,
    armorWearMultiplier: 1.5,
    energyDrainMultiplier: 0,
    parryBonus: 15,
    apCost: 1,
    energyCostPerSwing: 0,
    critChance: 15,
    statusEffect: { type: 'BLEED', applyChance: 40 },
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

function checkKnockback(
  label: string,
  kb: KnockbackSpec | undefined,
  errors: string[],
): void {
  if (!kb) return;
  if (!Number.isFinite(kb.force) || kb.force <= 0 || kb.force > 20) {
    errors.push(`${label}: knockback.force hors bornes (0, 20] (${kb.force})`);
  }
  if (kb.kind !== 'kinetic' && kb.kind !== 'sonic') {
    errors.push(`${label}: knockback.kind inconnu "${String(kb.kind)}"`);
  }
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
  if (body.mass !== undefined && (!Number.isFinite(body.mass) || body.mass <= 0)) {
    errors.push(`${label}: mass <= 0`);
  }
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
  if (
    armor.stabilizerAccuracyBonus !== undefined &&
    !isFiniteInRange(armor.stabilizerAccuracyBonus, 0, 100)
  ) {
    errors.push(`${label}: stabilizerAccuracyBonus hors [0, 100]`);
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
  checkKnockback(label, launcher.knockback, errors);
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
  checkKnockback(label, ammo.knockback, errors);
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
  checkKnockback(label, weapon.knockback, errors);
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
  for (const melee of Object.values(D100_ENEMY_MELEE_WEAPONS)) errors.push(...validateMeleeWeapon(melee));
  return errors;
}

/** Retourne la première munition compatible avec un lanceur d100 donné. */
export function getDefaultAmmoForLauncher(launcher: RangedLauncher): Ammunition | null {
  return Object.values(D100_AMMUNITIONS).find((a) => isAmmoCompatible(launcher, a)) ?? null;
}

/** Retourne la masse corporelle d'un corps du catalogue (1.0 par défaut). */
export function getBodyMass(bodyId: string): number {
  const mass = D100_BODIES[bodyId]?.mass;
  return mass !== undefined && Number.isFinite(mass) && mass > 0 ? mass : 1.0;
}

/** Résout l'impulsion effective d'un couple (lanceur, munition). */
export function resolveWeaponKnockback(
  launcher: Pick<RangedLauncher, 'knockback'>,
  ammo: Pick<Ammunition, 'knockback'>,
): KnockbackSpec | null {
  return ammo.knockback ?? launcher.knockback ?? null;
}
