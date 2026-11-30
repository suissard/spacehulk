import backpackAssaultCannonSvg from '../../paint/terminatorParts/backpack-assault-cannon.svg?raw';
import backpackFlamerSvg from '../../paint/terminatorParts/backpack-flamer.svg?raw';
import leftChainfistSvg from '../../paint/terminatorParts/left-chainfist.svg?raw';
import leftForceAxeSvg from '../../paint/terminatorParts/left-force-axe.svg?raw';
import leftLightningClawSvg from '../../paint/terminatorParts/left-lightning-claw.svg?raw';
import leftPowerFistSvg from '../../paint/terminatorParts/left-power-fist.svg?raw';
import leftPowerSwordSvg from '../../paint/terminatorParts/left-power-sword.svg?raw';
import leftStormShieldSvg from '../../paint/terminatorParts/left-storm-shield.svg?raw';
import rightAssaultCannonSvg from '../../paint/terminatorParts/right-assault-cannon.svg?raw';
import rightHeavyFlamerSvg from '../../paint/terminatorParts/right-heavy-flamer.svg?raw';
import rightLightningClawSvg from '../../paint/terminatorParts/right-lightning-claw.svg?raw';
import rightStormBolterSvg from '../../paint/terminatorParts/right-storm-bolter.svg?raw';
import rightThunderHammerSvg from '../../paint/terminatorParts/right-thunder-hammer.svg?raw';
import roleLibrarianSvg from '../../paint/terminatorParts/role-librarian.svg?raw';
import roleSergeantSvg from '../../paint/terminatorParts/role-sergeant.svg?raw';
import boltCarbineSvg from './assets/weapon-bolt-carbine.svg?raw';
import combatBladeSvg from './assets/weapon-combat-blade.svg?raw';
import scythingTalonsLeftSvg from './assets/weapon-scything-talons-left.svg?raw';
import scythingTalonsRightSvg from './assets/weapon-scything-talons-right.svg?raw';
import type { EquipmentDef } from './types';

/**
 * Registre extensible d'armes, gantelets, boucliers, paquetages et insignes.
 * Chaque pièce porte son point d'ancrage de compatibilité et ses tags requis.
 */
export const EQUIPMENT_CATALOG: Readonly<Record<string, EquipmentDef>> = {
  // --- Armes main droite (Imperium) ---
  storm_bolter: {
    id: 'storm_bolter',
    name: 'Fulgurant Jumelé',
    shortName: 'Fulgurant',
    faction: 'imperium',
    compatibleSlots: ['right'],
    requiredBodyTags: ['imperium'],
    anchorPoint: { x: 0.29, y: 0.63 },
    svgAsset: rightStormBolterSvg,
    fallbackShape: 'gun',
    fallbackColor: '#94a3b8',
    stats: {
      rangedWeapon: 'STORM_BOLTER',
      range: 12,
      dice: 2,
      hitOn: 6,
      grantsOverwatch: true,
    },
  },
  heavy_flamer: {
    id: 'heavy_flamer',
    name: 'Lance-Flammes Lourd',
    shortName: 'Lance-Flammes',
    faction: 'imperium',
    compatibleSlots: ['right'],
    requiredBodyTags: ['imperium', 'terminator', 'heavy'],
    prerequisite: { loadoutId: 'HEAVY_FLAMER' },
    anchorPoint: { x: 0.29, y: 0.63 },
    svgAsset: rightHeavyFlamerSvg,
    fallbackShape: 'gun',
    fallbackColor: '#f97316',
    stats: {
      rangedWeapon: 'HEAVY_FLAMER',
      range: 12,
      dice: 1,
      hitOn: 2,
      ammo: 6,
      grantsOverwatch: false,
    },
  },
  assault_cannon: {
    id: 'assault_cannon',
    name: "Canon d'Assaut",
    shortName: "Canon d'Assaut",
    faction: 'imperium',
    compatibleSlots: ['right'],
    requiredBodyTags: ['imperium', 'terminator', 'heavy'],
    prerequisite: { loadoutId: 'ASSAULT_CANNON', minLevels: 1 },
    anchorPoint: { x: 0.29, y: 0.63 },
    svgAsset: rightAssaultCannonSvg,
    fallbackShape: 'gun',
    fallbackColor: '#38bdf8',
    stats: {
      rangedWeapon: 'ASSAULT_CANNON',
      range: 12,
      dice: 3,
      hitOn: 5,
      ammo: 10,
      grantsOverwatch: true,
    },
  },
  thunder_hammer: {
    id: 'thunder_hammer',
    name: 'Marteau Tonnerre',
    shortName: 'Marteau',
    faction: 'imperium',
    compatibleSlots: ['right'],
    requiredBodyTags: ['imperium', 'terminator'],
    prerequisite: { loadoutId: 'THUNDER_HAMMER', minLevels: 4 },
    anchorPoint: { x: 0.29, y: 0.63 },
    svgAsset: rightThunderHammerSvg,
    fallbackShape: 'hammer',
    fallbackColor: '#818cf8',
    stats: {
      rangedWeapon: null,
      meleeWeapon: 'THUNDER_HAMMER',
      meleeBonus: 1,
      grantsOverwatch: false,
    },
  },
  lightning_claw_right: {
    id: 'lightning_claw_right',
    name: 'Griffe Éclair (droite)',
    shortName: 'Griffe D',
    faction: 'imperium',
    compatibleSlots: ['right'],
    requiredBodyTags: ['imperium', 'terminator'],
    prerequisite: { loadoutId: 'LIGHTNING_CLAWS', minLevels: 3 },
    anchorPoint: { x: 0.29, y: 0.63 },
    svgAsset: rightLightningClawSvg,
    fallbackShape: 'claws',
    fallbackColor: '#22d3ee',
    stats: {
      rangedWeapon: null,
      meleeWeapon: 'LIGHTNING_CLAWS',
      meleeBonus: 1,
      grantsOverwatch: false,
    },
  },
  bolt_carbine: {
    id: 'bolt_carbine',
    name: 'Carabine Bolter Recon',
    shortName: 'Carabine',
    faction: 'imperium',
    compatibleSlots: ['right'],
    requiredBodyTags: ['imperium', 'recon'],
    anchorPoint: { x: 0.32, y: 0.61 },
    svgAsset: boltCarbineSvg,
    fallbackShape: 'gun',
    fallbackColor: '#cbd5e1',
    stats: {
      rangedWeapon: 'STORM_BOLTER',
      range: 10,
      dice: 2,
      hitOn: 6,
      grantsOverwatch: true,
    },
  },

  // --- Armes main gauche (Imperium) ---
  power_fist: {
    id: 'power_fist',
    name: 'Gantelet Énergétique',
    shortName: 'Gantelet',
    faction: 'imperium',
    compatibleSlots: ['left'],
    requiredBodyTags: ['imperium', 'terminator'],
    anchorPoint: { x: 0.71, y: 0.625 },
    svgAsset: leftPowerFistSvg,
    fallbackShape: 'fist',
    fallbackColor: '#dc2626',
    stats: {
      meleeWeapon: 'POWER_FIST',
      meleeBonus: 0,
    },
  },
  power_sword: {
    id: 'power_sword',
    name: 'Épée Énergétique',
    shortName: 'Épée',
    faction: 'imperium',
    compatibleSlots: ['left'],
    requiredBodyTags: ['imperium'],
    anchorPoint: { x: 0.71, y: 0.625 },
    svgAsset: leftPowerSwordSvg,
    fallbackShape: 'blade',
    fallbackColor: '#fbbf24',
    stats: {
      meleeWeapon: 'POWER_SWORD',
      meleeBonus: 1,
    },
  },
  chainfist: {
    id: 'chainfist',
    name: 'Poing Tronçonneur',
    shortName: 'Tronçonneur',
    faction: 'imperium',
    compatibleSlots: ['left'],
    requiredBodyTags: ['imperium', 'terminator'],
    prerequisite: { loadoutId: 'CHAINFIST' },
    anchorPoint: { x: 0.71, y: 0.625 },
    svgAsset: leftChainfistSvg,
    fallbackShape: 'fist',
    fallbackColor: '#06b6d4',
    stats: {
      meleeWeapon: 'CHAINFIST',
      meleeBonus: 0,
    },
  },
  lightning_claw_left: {
    id: 'lightning_claw_left',
    name: 'Griffe Éclair (gauche)',
    shortName: 'Griffe G',
    faction: 'imperium',
    compatibleSlots: ['left'],
    requiredBodyTags: ['imperium', 'terminator'],
    prerequisite: { loadoutId: 'LIGHTNING_CLAWS', minLevels: 3 },
    anchorPoint: { x: 0.71, y: 0.625 },
    svgAsset: leftLightningClawSvg,
    fallbackShape: 'claws',
    fallbackColor: '#22d3ee',
    stats: {
      meleeWeapon: 'LIGHTNING_CLAWS',
    },
  },
  storm_shield: {
    id: 'storm_shield',
    name: 'Bouclier Tempête',
    shortName: 'Bouclier',
    faction: 'imperium',
    compatibleSlots: ['left'],
    requiredBodyTags: ['imperium', 'terminator'],
    prerequisite: { loadoutId: 'THUNDER_HAMMER', minLevels: 4 },
    anchorPoint: { x: 0.71, y: 0.625 },
    svgAsset: leftStormShieldSvg,
    fallbackShape: 'shield',
    fallbackColor: '#6366f1',
    stats: {
      meleeWeapon: 'THUNDER_HAMMER',
    },
  },
  force_axe: {
    id: 'force_axe',
    name: 'Hache de Force',
    shortName: 'Hache Force',
    faction: 'imperium',
    compatibleSlots: ['left'],
    requiredBodyTags: ['imperium', 'psi-capable'],
    prerequisite: { loadoutId: 'LIBRARIAN', minLevels: 5 },
    anchorPoint: { x: 0.71, y: 0.625 },
    svgAsset: leftForceAxeSvg,
    fallbackShape: 'blade',
    fallbackColor: '#c084fc',
    stats: {
      meleeWeapon: 'FORCE_AXE',
      meleeBonus: 1,
      psiMax: 20,
    },
  },
  combat_blade: {
    id: 'combat_blade',
    name: 'Lame de Combat Astartes',
    shortName: 'Lame Recon',
    faction: 'imperium',
    compatibleSlots: ['left'],
    requiredBodyTags: ['imperium', 'recon'],
    anchorPoint: { x: 0.68, y: 0.61 },
    svgAsset: combatBladeSvg,
    fallbackShape: 'blade',
    fallbackColor: '#38bdf8',
    stats: {
      meleeWeapon: 'POWER_SWORD',
      meleeBonus: 0,
    },
  },

  // --- Paquetages dorsaux & insignes de rôle ---
  backpack_flamer: {
    id: 'backpack_flamer',
    name: 'Réservoir Prométhium',
    shortName: 'Prométhium',
    faction: 'imperium',
    compatibleSlots: ['backpack'],
    requiredBodyTags: ['imperium', 'terminator'],
    anchorPoint: { x: 0.5, y: 0.3 },
    svgAsset: backpackFlamerSvg,
    fallbackShape: 'pack',
    fallbackColor: '#ea580c',
    stats: {},
  },
  backpack_assault_cannon: {
    id: 'backpack_assault_cannon',
    name: 'Tambour de Munitions',
    shortName: 'Tambour',
    faction: 'imperium',
    compatibleSlots: ['backpack'],
    requiredBodyTags: ['imperium', 'terminator'],
    anchorPoint: { x: 0.5, y: 0.3 },
    svgAsset: backpackAssaultCannonSvg,
    fallbackShape: 'pack',
    fallbackColor: '#0ea5e9',
    stats: {},
  },
  overlay_sergeant: {
    id: 'overlay_sergeant',
    name: 'Cimier de Sergent',
    shortName: 'Cimier',
    faction: 'imperium',
    compatibleSlots: ['overlay'],
    requiredBodyTags: ['imperium', 'terminator'],
    anchorPoint: { x: 0.5, y: 0.45 },
    svgAsset: roleSergeantSvg,
    fallbackShape: 'crest',
    fallbackColor: '#fbbf24',
    stats: {},
  },
  overlay_librarian: {
    id: 'overlay_librarian',
    name: 'Coiffe Psychique',
    shortName: 'Coiffe Psi',
    faction: 'imperium',
    compatibleSlots: ['overlay'],
    requiredBodyTags: ['imperium', 'psi-capable'],
    anchorPoint: { x: 0.5, y: 0.45 },
    svgAsset: roleLibrarianSvg,
    fallbackShape: 'crest',
    fallbackColor: '#c084fc',
    stats: {},
  },

  // --- Armes naturelles Xenos ---
  rending_claws_right: {
    id: 'rending_claws_right',
    name: 'Serres Perforantes (droite)',
    shortName: 'Serres D',
    faction: 'xenos',
    compatibleSlots: ['right'],
    requiredBodyTags: ['xenos', 'purestrain'],
    anchorPoint: { x: 0.28, y: 0.68 },
    svgAsset: null,
    fallbackShape: 'claws',
    fallbackColor: '#be185d',
    stats: {
      dice: 3,
    },
  },
  rending_claws_left: {
    id: 'rending_claws_left',
    name: 'Serres Perforantes (gauche)',
    shortName: 'Serres G',
    faction: 'xenos',
    compatibleSlots: ['left'],
    requiredBodyTags: ['xenos', 'purestrain'],
    anchorPoint: { x: 0.72, y: 0.68 },
    svgAsset: null,
    fallbackShape: 'claws',
    fallbackColor: '#be185d',
    stats: {
      dice: 3,
    },
  },
  scything_talons_right: {
    id: 'scything_talons_right',
    name: 'Griffes Tranchantes Alpha (droite)',
    shortName: 'Griffes Alpha D',
    faction: 'xenos',
    compatibleSlots: ['right'],
    requiredBodyTags: ['xenos', 'alpha'],
    anchorPoint: { x: 0.24, y: 0.66 },
    svgAsset: scythingTalonsRightSvg,
    fallbackShape: 'claws',
    fallbackColor: '#f43f5e',
    stats: {
      dice: 3,
      meleeBonus: 1,
    },
  },
  scything_talons_left: {
    id: 'scything_talons_left',
    name: 'Griffes Tranchantes Alpha (gauche)',
    shortName: 'Griffes Alpha G',
    faction: 'xenos',
    compatibleSlots: ['left'],
    requiredBodyTags: ['xenos', 'alpha'],
    anchorPoint: { x: 0.76, y: 0.66 },
    svgAsset: scythingTalonsLeftSvg,
    fallbackShape: 'claws',
    fallbackColor: '#f43f5e',
    stats: {
      dice: 3,
      meleeBonus: 1,
    },
  },
};

export const EQUIPMENT_LIST: readonly EquipmentDef[] = Object.values(EQUIPMENT_CATALOG);

export function getEquipmentDef(equipmentId: string): EquipmentDef | undefined {
  return EQUIPMENT_CATALOG[equipmentId];
}
