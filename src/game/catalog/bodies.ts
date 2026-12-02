import salvagerBaseSvg from '../../paint/salvagerParts/base.svg?raw';
import sporedSvg from '../../../public/sprites/spored.svg?raw';
import scoutBodySvg from './assets/body-scout.svg?raw';
import motherBodySvg from './assets/body-mycelium-mother.svg?raw';
import type { BodyDef } from './types';

/**
 * Registre des châssis/corps jouables et contaminés.
 * Chaque corps expose deux points d'ancrage normalisés (main droite, main gauche)
 * permettant d'assembler des outils rapportés sans jamais déformer le châssis.
 */
export const BODY_CATALOG: Readonly<Record<string, BodyDef>> = {
  exo_rig_heavy: {
    id: 'exo_rig_heavy',
    name: 'Exosquelette Lourd MK-IV',
    shortName: 'Ferrailleur',
    faction: 'salvage',
    playable: true,
    scale: 1,
    baseStats: {
      ap: 4,
      armorSave: 2,
      meleeDice: 1,
      meleeBonus: 0,
      wounds: 1,
    },
    allowedSlots: ['left', 'right', 'backpack', 'overlay'],
    compatibilityTags: ['salvage', 'exo-heavy', 'heavy', 'cem-capable'],
    anchors: {
      right: { x: 0.29, y: 0.63 },
      left: { x: 0.71, y: 0.625 },
      backpack: { x: 0.5, y: 0.3 },
      overlay: { x: 0.5, y: 0.45 },
    },
    contentBounds: {
      viewBoxSize: 400,
      minX: 77,
      minY: 106.7,
      maxX: 319.6,
      maxY: 337.8,
    },
    svgAsset: salvagerBaseSvg,
    fallbackVisual: {
      primaryColor: '#9a4219',
      accentColor: '#22d3ee',
      shape: 'armored',
    },
  },
  salvager_scout: {
    id: 'salvager_scout',
    name: 'Éclaireur de Coque',
    shortName: 'Éclaireur',
    faction: 'salvage',
    playable: true,
    scale: 0.9,
    baseStats: {
      ap: 5,
      armorSave: 4,
      meleeDice: 1,
      meleeBonus: 0,
      wounds: 1,
    },
    allowedSlots: ['left', 'right'],
    compatibilityTags: ['salvage', 'light', 'recon'],
    anchors: {
      right: { x: 0.32, y: 0.61 },
      left: { x: 0.68, y: 0.61 },
    },
    contentBounds: {
      viewBoxSize: 400,
      minX: 110,
      minY: 118,
      maxX: 290,
      maxY: 328,
    },
    svgAsset: scoutBodySvg,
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
      minX: 67.1,
      minY: 101,
      maxX: 332.9,
      maxY: 343,
    },
    svgAsset: sporedSvg,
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
    scale: 1.06,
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
      minX: 72,
      minY: 84,
      maxX: 328,
      maxY: 338,
    },
    svgAsset: motherBodySvg,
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
