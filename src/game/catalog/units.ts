import type { LoadoutId } from '../types';
import type { UnitPresetDef } from './types';

/**
 * Unités déclaratives = { bodyId, equipment: { right, left, backpack?, overlay? }, roleId }.
 * Ajouter un personnage jouable ou un ennemi revient à ajouter une entrée de données ici.
 */
export const UNIT_PRESETS: Readonly<Record<string, UnitPresetDef>> = {
  terminator_sergeant: {
    id: 'terminator_sergeant',
    name: 'Terminator Sergent',
    faction: 'imperium',
    loadoutId: 'SERGEANT_SWORD',
    marineRole: 'SERGEANT',
    bodyId: 'terminator_indomitus',
    roleId: 'SERGEANT_SWORD',
    equipment: {
      right: 'storm_bolter',
      left: 'power_sword',
      overlay: 'overlay_sergeant',
    },
  },
  terminator_flamer: {
    id: 'terminator_flamer',
    name: 'Terminator Lance-Flammes Lourd',
    faction: 'imperium',
    loadoutId: 'HEAVY_FLAMER',
    marineRole: 'FLAMER',
    bodyId: 'terminator_indomitus',
    roleId: 'HEAVY_FLAMER',
    equipment: {
      right: 'heavy_flamer',
      left: 'power_fist',
      backpack: 'backpack_flamer',
    },
  },
  terminator_assault_cannon: {
    id: 'terminator_assault_cannon',
    name: "Terminator Canon d'Assaut",
    faction: 'imperium',
    loadoutId: 'ASSAULT_CANNON',
    marineRole: 'ASSAULT_CANNON',
    bodyId: 'terminator_indomitus',
    roleId: 'ASSAULT_CANNON',
    equipment: {
      right: 'assault_cannon',
      left: 'power_fist',
      backpack: 'backpack_assault_cannon',
    },
  },
  terminator_tactical: {
    id: 'terminator_tactical',
    name: 'Terminator Fulgurant',
    faction: 'imperium',
    loadoutId: 'STORM_BOLTER',
    marineRole: 'MARINE',
    bodyId: 'terminator_indomitus',
    roleId: 'STORM_BOLTER',
    equipment: {
      right: 'storm_bolter',
      left: 'power_fist',
    },
  },
  terminator_chainfist: {
    id: 'terminator_chainfist',
    name: 'Terminator Poing Tronçonneur',
    faction: 'imperium',
    loadoutId: 'CHAINFIST',
    marineRole: 'MARINE',
    bodyId: 'terminator_indomitus',
    roleId: 'CHAINFIST',
    equipment: {
      right: 'storm_bolter',
      left: 'chainfist',
    },
  },
  terminator_claws: {
    id: 'terminator_claws',
    name: 'Terminator Griffes Éclair',
    faction: 'imperium',
    loadoutId: 'LIGHTNING_CLAWS',
    marineRole: 'CLAWS',
    bodyId: 'terminator_indomitus',
    roleId: 'LIGHTNING_CLAWS',
    equipment: {
      right: 'lightning_claw_right',
      left: 'lightning_claw_left',
    },
  },
  terminator_hammer: {
    id: 'terminator_hammer',
    name: 'Terminator Marteau & Bouclier',
    faction: 'imperium',
    loadoutId: 'THUNDER_HAMMER',
    marineRole: 'HAMMER',
    bodyId: 'terminator_indomitus',
    roleId: 'THUNDER_HAMMER',
    equipment: {
      right: 'thunder_hammer',
      left: 'storm_shield',
    },
  },
  terminator_librarian: {
    id: 'terminator_librarian',
    name: 'Terminator Archiviste',
    faction: 'imperium',
    loadoutId: 'LIBRARIAN',
    marineRole: 'LIBRARIAN',
    bodyId: 'terminator_indomitus',
    roleId: 'LIBRARIAN',
    equipment: {
      right: 'storm_bolter',
      left: 'force_axe',
      overlay: 'overlay_librarian',
    },
  },
  scout_recon: {
    id: 'scout_recon',
    name: 'Éclaireur Recon',
    faction: 'imperium',
    bodyId: 'veteran_scout',
    roleId: 'RECON_SCOUT',
    equipment: {
      right: 'bolt_carbine',
      left: 'combat_blade',
    },
  },
  genestealer: {
    id: 'genestealer',
    name: 'Genestealer Purestrain',
    faction: 'xenos',
    bodyId: 'genestealer_purestrain',
    roleId: 'GENESTEALER',
    equipment: {
      right: 'rending_claws_right',
      left: 'rending_claws_left',
    },
  },
  broodlord: {
    id: 'broodlord',
    name: 'Genestealer Alpha',
    faction: 'xenos',
    isBroodlord: true,
    bodyId: 'broodlord_alpha',
    roleId: 'BROODLORD',
    equipment: {
      right: 'scything_talons_right',
      left: 'scything_talons_left',
    },
  },
};

export const LOADOUT_TO_UNIT_ID: Readonly<Record<LoadoutId, string>> = {
  SERGEANT_SWORD: 'terminator_sergeant',
  HEAVY_FLAMER: 'terminator_flamer',
  ASSAULT_CANNON: 'terminator_assault_cannon',
  STORM_BOLTER: 'terminator_tactical',
  CHAINFIST: 'terminator_chainfist',
  LIGHTNING_CLAWS: 'terminator_claws',
  THUNDER_HAMMER: 'terminator_hammer',
  LIBRARIAN: 'terminator_librarian',
};

export const UNIT_PRESET_LIST: readonly UnitPresetDef[] = Object.values(UNIT_PRESETS);

export function getUnitPreset(unitId: string): UnitPresetDef | undefined {
  return UNIT_PRESETS[unitId];
}
