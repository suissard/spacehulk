import armorLightSvg from '../../paint/units/armor-light.svg?raw';
import armorMediumSvg from '../../paint/units/armor-medium.svg?raw';
import armorHeavySvg from '../../paint/units/armor-heavy.svg?raw';
import armorSuperHeavySvg from '../../paint/units/armor-super-heavy.svg?raw';
import enemySporedSvg from '../../paint/units/enemy-spored.svg?raw';
import enemyMyceliumMotherSvg from '../../paint/units/enemy-mycelium-mother.svg?raw';
import type { BodyDef } from './types';

/**
 * Registre des châssis/corps jouables (4 catégories d'armures Ferrailleurs) et contaminés.
 * Chaque corps expose deux points d'ancrage normalisés (main droite, main gauche)
 * permettant d'assembler des outils rapportés sans jamais déformer le châssis.
 */
export const BODY_CATALOG: Readonly<Record<string, BodyDef>> = {
  armor_light: {
    id: 'armor_light',
    name: 'Combinaison de Coque « Pétrel »',
    shortName: 'Pétrel',
    faction: 'salvage',
    playable: true,
    scale: 0.92,
    baseStats: {
      ap: 5,
      armorSave: 4,
      meleeDice: 1,
      meleeBonus: 0,
      wounds: 1,
    },
    allowedSlots: ['left', 'right', 'backpack', 'overlay'],
    compatibilityTags: ['salvage', 'servo-0', 'light', 'recon'],
    anchors: {
      right: { x: 0.315, y: 0.615, scale: 0.9 },
      left: { x: 0.685, y: 0.615, scale: 0.9 },
      backpack: { x: 0.5, y: 0.31, scale: 0.85 },
      overlay: { x: 0.5, y: 0.45, scale: 0.9 },
    },
    contentBounds: {
      viewBoxSize: 400,
      minX: 102,
      minY: 112,
      maxX: 298,
      maxY: 325,
    },
    svgAsset: armorLightSvg,
    fallbackVisual: {
      primaryColor: '#7c2d12',
      accentColor: '#22d3ee',
      shape: 'scout',
    },
  },
  armor_medium: {
    id: 'armor_medium',
    name: 'Scaphandre de Chantier « Bastion »',
    shortName: 'Bastion',
    faction: 'salvage',
    playable: true,
    scale: 0.98,
    baseStats: {
      ap: 4,
      armorSave: 3,
      meleeDice: 1,
      meleeBonus: 0,
      wounds: 1,
    },
    allowedSlots: ['left', 'right', 'backpack', 'overlay'],
    compatibilityTags: ['salvage', 'servo-0', 'servo-1', 'medium'],
    anchors: {
      right: { x: 0.29, y: 0.625 },
      left: { x: 0.71, y: 0.625 },
      backpack: { x: 0.5, y: 0.3 },
      overlay: { x: 0.5, y: 0.45 },
    },
    contentBounds: {
      viewBoxSize: 400,
      minX: 88,
      minY: 108,
      maxX: 312,
      maxY: 332,
    },
    svgAsset: armorMediumSvg,
    fallbackVisual: {
      primaryColor: '#9a4219',
      accentColor: '#f59e0b',
      shape: 'armored',
    },
  },
  armor_heavy: {
    id: 'armor_heavy',
    name: 'Exosquelette Servo « Cargo MK-IV »',
    shortName: 'Cargo MK-IV',
    faction: 'salvage',
    playable: true,
    scale: 1.02,
    baseStats: {
      ap: 4,
      armorSave: 2,
      meleeDice: 1,
      meleeBonus: 1,
      wounds: 1,
    },
    allowedSlots: ['left', 'right', 'backpack', 'overlay'],
    compatibilityTags: ['salvage', 'servo-0', 'servo-1', 'servo-2', 'exo-heavy', 'heavy', 'cem-capable'],
    anchors: {
      right: { x: 0.265, y: 0.635, scale: 1.04 },
      left: { x: 0.735, y: 0.635, scale: 1.04 },
      backpack: { x: 0.5, y: 0.28, scale: 1.04 },
      overlay: { x: 0.5, y: 0.45, scale: 1.02 },
    },
    contentBounds: {
      viewBoxSize: 400,
      minX: 72,
      minY: 96,
      maxX: 328,
      maxY: 342,
    },
    svgAsset: armorHeavySvg,
    fallbackVisual: {
      primaryColor: '#9a4219',
      accentColor: '#22d3ee',
      shape: 'armored',
    },
  },
  armor_super_heavy: {
    id: 'armor_super_heavy',
    name: 'Châssis de Démantèlement « Colosse »',
    shortName: 'Colosse',
    faction: 'salvage',
    playable: true,
    scale: 1.08,
    baseStats: {
      ap: 3,
      armorSave: 1,
      meleeDice: 1,
      meleeBonus: 1,
      wounds: 1,
    },
    allowedSlots: ['left', 'right', 'backpack', 'overlay'],
    compatibilityTags: [
      'salvage',
      'servo-0',
      'servo-1',
      'servo-2',
      'servo-3',
      'exo-heavy',
      'heavy',
      'super-heavy',
      'cem-capable',
    ],
    anchors: {
      right: { x: 0.24, y: 0.65, scale: 1.1 },
      left: { x: 0.76, y: 0.65, scale: 1.1 },
      backpack: { x: 0.5, y: 0.25, scale: 1.1 },
      overlay: { x: 0.5, y: 0.44, scale: 1.06 },
    },
    contentBounds: {
      viewBoxSize: 400,
      minX: 58,
      minY: 84,
      maxX: 342,
      maxY: 352,
    },
    svgAsset: armorSuperHeavySvg,
    fallbackVisual: {
      primaryColor: '#7c2d12',
      accentColor: '#38bdf8',
      shape: 'armored',
    },
  },
  // Alias historiques maintenus pour rétrocompatibilité des anciens presets/tests
  exo_rig_heavy: {
    id: 'exo_rig_heavy',
    name: 'Exosquelette Servo « Cargo MK-IV »',
    shortName: 'Ferrailleur',
    faction: 'salvage',
    playable: true,
    scale: 1.02,
    baseStats: {
      ap: 4,
      armorSave: 2,
      meleeDice: 1,
      meleeBonus: 1,
      wounds: 1,
    },
    allowedSlots: ['left', 'right', 'backpack', 'overlay'],
    compatibilityTags: [
      'salvage',
      'servo-0',
      'servo-1',
      'servo-2',
      'servo-3',
      'exo-heavy',
      'heavy',
      'super-heavy',
      'cem-capable',
    ],
    anchors: {
      right: { x: 0.265, y: 0.635, scale: 1.04 },
      left: { x: 0.735, y: 0.635, scale: 1.04 },
      backpack: { x: 0.5, y: 0.28, scale: 1.04 },
      overlay: { x: 0.5, y: 0.45, scale: 1.02 },
    },
    contentBounds: {
      viewBoxSize: 400,
      minX: 72,
      minY: 96,
      maxX: 328,
      maxY: 342,
    },
    svgAsset: armorHeavySvg,
    fallbackVisual: {
      primaryColor: '#9a4219',
      accentColor: '#22d3ee',
      shape: 'armored',
    },
  },
  salvager_scout: {
    id: 'salvager_scout',
    name: 'Éclaireur de Coque « Pétrel »',
    shortName: 'Éclaireur',
    faction: 'salvage',
    playable: true,
    scale: 0.92,
    baseStats: {
      ap: 5,
      armorSave: 4,
      meleeDice: 1,
      meleeBonus: 0,
      wounds: 1,
    },
    allowedSlots: ['left', 'right'],
    compatibilityTags: ['salvage', 'servo-0', 'light', 'recon'],
    anchors: {
      right: { x: 0.315, y: 0.615, scale: 0.9 },
      left: { x: 0.685, y: 0.615, scale: 0.9 },
    },
    contentBounds: {
      viewBoxSize: 400,
      minX: 102,
      minY: 112,
      maxX: 298,
      maxY: 325,
    },
    svgAsset: armorLightSvg,
    fallbackVisual: {
      primaryColor: '#7c2d12',
      accentColor: '#22d3ee',
      shape: 'scout',
    },
  },
  spored_host: {
    id: 'spored_host',
    name: 'Sporulé Infesté',
    shortName: 'Sporulé',
    faction: 'fungal',
    playable: false,
    scale: 1,
    baseStats: {
      ap: 6,
      meleeDice: 3,
      meleeBonus: 0,
      wounds: 1,
    },
    allowedSlots: ['left', 'right'],
    compatibilityTags: ['fungal', 'mycelium', 'spored'],
    anchors: {
      right: { x: 0.28, y: 0.68 },
      left: { x: 0.72, y: 0.68 },
    },
    contentBounds: {
      viewBoxSize: 400,
      minX: 74,
      minY: 98,
      maxX: 326,
      maxY: 342,
    },
    svgAsset: enemySporedSvg,
    fallbackVisual: {
      primaryColor: '#3f6212',
      accentColor: '#84cc16',
      shape: 'fungal',
    },
  },
  mycelium_mother: {
    id: 'mycelium_mother',
    name: 'Mycète-Mère',
    shortName: 'Mycète-Mère',
    faction: 'fungal',
    playable: false,
    scale: 1.08,
    baseStats: {
      ap: 6,
      meleeDice: 3,
      meleeBonus: 2,
      wounds: 2,
    },
    allowedSlots: ['left', 'right'],
    compatibilityTags: ['fungal', 'mycelium', 'mother', 'heavy-fungal'],
    anchors: {
      right: { x: 0.24, y: 0.66 },
      left: { x: 0.76, y: 0.66 },
    },
    contentBounds: {
      viewBoxSize: 400,
      minX: 64,
      minY: 78,
      maxX: 336,
      maxY: 354,
    },
    svgAsset: enemyMyceliumMotherSvg,
    fallbackVisual: {
      primaryColor: '#1a2e05',
      accentColor: '#bef264',
      shape: 'mother',
    },
  },
};

export const BODY_LIST: readonly BodyDef[] = Object.values(BODY_CATALOG);

export function getBodyDef(bodyId: string): BodyDef | undefined {
  return BODY_CATALOG[bodyId];
}
