import terminatorBaseSvg from '../../paint/terminatorParts/base.svg?raw';
import genestealerSvg from '../../../public/sprites/genestealer.svg?raw';
import scoutBodySvg from './assets/body-scout.svg?raw';
import broodlordBodySvg from './assets/body-broodlord.svg?raw';
import type { BodyDef } from './types';

/**
 * Registre des châssis/corps jouables et ennemis.
 * Chaque corps expose deux points d'ancrage normalisés (main droite, main gauche)
 * permettant d'assembler des armes rapportées sans jamais déformer le corps.
 */
export const BODY_CATALOG: Readonly<Record<string, BodyDef>> = {
  terminator_indomitus: {
    id: 'terminator_indomitus',
    name: 'Armure Terminator Indomitus',
    shortName: 'Terminator',
    faction: 'imperium',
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
    compatibilityTags: ['imperium', 'terminator', 'heavy', 'psi-capable'],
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
    svgAsset: terminatorBaseSvg,
    fallbackVisual: {
      primaryColor: '#b91c1c',
      accentColor: '#fbbf24',
      shape: 'armored',
    },
  },
  veteran_scout: {
    id: 'veteran_scout',
    name: 'Éclaireur Astartes Recon',
    shortName: 'Éclaireur',
    faction: 'imperium',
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
    compatibilityTags: ['imperium', 'light', 'recon'],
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
      primaryColor: '#991b1b',
      accentColor: '#38bdf8',
      shape: 'scout',
    },
  },
  genestealer_purestrain: {
    id: 'genestealer_purestrain',
    name: 'Genestealer Purestrain',
    shortName: 'Genestealer',
    faction: 'xenos',
    playable: false,
    scale: 1,
    baseStats: {
      ap: 6,
      meleeDice: 3,
      meleeBonus: 0,
      wounds: 1,
    },
    allowedSlots: ['left', 'right'],
    compatibilityTags: ['xenos', 'tyranid', 'purestrain'],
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
    svgAsset: genestealerSvg,
    fallbackVisual: {
      primaryColor: '#581c87',
      accentColor: '#c084fc',
      shape: 'xenos',
    },
  },
  broodlord_alpha: {
    id: 'broodlord_alpha',
    name: 'Genestealer Alpha (Patriarche)',
    shortName: 'Alpha',
    faction: 'xenos',
    playable: false,
    scale: 1.06,
    baseStats: {
      ap: 6,
      meleeDice: 3,
      meleeBonus: 2,
      wounds: 2,
    },
    allowedSlots: ['left', 'right'],
    compatibilityTags: ['xenos', 'tyranid', 'alpha', 'heavy-xenos'],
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
    svgAsset: broodlordBodySvg,
    fallbackVisual: {
      primaryColor: '#4c1d95',
      accentColor: '#facc15',
      shape: 'alpha',
    },
  },
};

export const BODY_LIST: readonly BodyDef[] = Object.values(BODY_CATALOG);

export function getBodyDef(bodyId: string): BodyDef | undefined {
  return BODY_CATALOG[bodyId];
}
