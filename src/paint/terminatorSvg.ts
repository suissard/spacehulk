import type { LoadoutId, Marine } from '../game/types';
import { DEFAULT_BLOOD_ANGELS_PALETTE, type PaintPalette } from './palette';
import { recolorTerminatorSvg } from './svgRecolor';
import baseSvg from './terminatorParts/base.svg?raw';
import backpackAssaultCannonSvg from './terminatorParts/backpack-assault-cannon.svg?raw';
import backpackFlamerSvg from './terminatorParts/backpack-flamer.svg?raw';
import leftChainfistSvg from './terminatorParts/left-chainfist.svg?raw';
import leftForceAxeSvg from './terminatorParts/left-force-axe.svg?raw';
import leftLightningClawSvg from './terminatorParts/left-lightning-claw.svg?raw';
import leftPowerFistSvg from './terminatorParts/left-power-fist.svg?raw';
import leftPowerSwordSvg from './terminatorParts/left-power-sword.svg?raw';
import leftStormShieldSvg from './terminatorParts/left-storm-shield.svg?raw';
import rightAssaultCannonSvg from './terminatorParts/right-assault-cannon.svg?raw';
import rightHeavyFlamerSvg from './terminatorParts/right-heavy-flamer.svg?raw';
import rightLightningClawSvg from './terminatorParts/right-lightning-claw.svg?raw';
import rightStormBolterSvg from './terminatorParts/right-storm-bolter.svg?raw';
import rightThunderHammerSvg from './terminatorParts/right-thunder-hammer.svg?raw';
import roleLibrarianSvg from './terminatorParts/role-librarian.svg?raw';
import roleSergeantSvg from './terminatorParts/role-sergeant.svg?raw';

export interface TerminatorLoadoutParts {
  rightWeapon: string;
  leftWeapon: string;
  backpack?: string;
  roleOverlay?: string;
}

function extractSvgInner(rawSvg: string): string {
  const openEnd = rawSvg.indexOf('>');
  const closeStart = rawSvg.lastIndexOf('</svg>');
  if (openEnd === -1 || closeStart === -1 || closeStart <= openEnd) {
    return rawSvg;
  }
  return rawSvg.slice(openEnd + 1, closeStart).trim();
}

export const LOADOUT_SVG_PARTS: Readonly<Record<LoadoutId, TerminatorLoadoutParts>> = {
  SERGEANT_SWORD: {
    rightWeapon: extractSvgInner(rightStormBolterSvg),
    leftWeapon: extractSvgInner(leftPowerSwordSvg),
    roleOverlay: extractSvgInner(roleSergeantSvg),
  },
  HEAVY_FLAMER: {
    rightWeapon: extractSvgInner(rightHeavyFlamerSvg),
    leftWeapon: extractSvgInner(leftPowerFistSvg),
    backpack: extractSvgInner(backpackFlamerSvg),
  },
  ASSAULT_CANNON: {
    rightWeapon: extractSvgInner(rightAssaultCannonSvg),
    leftWeapon: extractSvgInner(leftPowerFistSvg),
    backpack: extractSvgInner(backpackAssaultCannonSvg),
  },
  STORM_BOLTER: {
    rightWeapon: extractSvgInner(rightStormBolterSvg),
    leftWeapon: extractSvgInner(leftPowerFistSvg),
  },
  CHAINFIST: {
    rightWeapon: extractSvgInner(rightStormBolterSvg),
    leftWeapon: extractSvgInner(leftChainfistSvg),
  },
  LIGHTNING_CLAWS: {
    rightWeapon: extractSvgInner(rightLightningClawSvg),
    leftWeapon: extractSvgInner(leftLightningClawSvg),
  },
  THUNDER_HAMMER: {
    rightWeapon: extractSvgInner(rightThunderHammerSvg),
    leftWeapon: extractSvgInner(leftStormShieldSvg),
  },
  LIBRARIAN: {
    rightWeapon: extractSvgInner(rightStormBolterSvg),
    leftWeapon: extractSvgInner(leftForceAxeSvg),
    roleOverlay: extractSvgInner(roleLibrarianSvg),
  },
};

/** Déduit l'équipement (`LoadoutId`) d'un Marine même s'il provient d'une ancienne sauvegarde sans `loadout`. */
export function getMarineLoadoutId(
  marine: Pick<Marine, 'role' | 'isFlamer' | 'ranged' | 'melee' | 'loadout'>,
): LoadoutId {
  if (marine.loadout && marine.loadout in LOADOUT_SVG_PARTS) {
    return marine.loadout;
  }
  if (marine.role === 'LIBRARIAN' || marine.melee === 'FORCE_AXE') return 'LIBRARIAN';
  if (marine.role === 'SERGEANT' || marine.melee === 'POWER_SWORD') return 'SERGEANT_SWORD';
  if (marine.role === 'FLAMER' || marine.isFlamer || marine.ranged === 'HEAVY_FLAMER') {
    return 'HEAVY_FLAMER';
  }
  if (marine.role === 'ASSAULT_CANNON' || marine.ranged === 'ASSAULT_CANNON') {
    return 'ASSAULT_CANNON';
  }
  if (marine.role === 'CLAWS' || marine.melee === 'LIGHTNING_CLAWS') return 'LIGHTNING_CLAWS';
  if (marine.role === 'HAMMER' || marine.melee === 'THUNDER_HAMMER') return 'THUNDER_HAMMER';
  if (marine.melee === 'CHAINFIST') return 'CHAINFIST';
  return 'STORM_BOLTER';
}

/**
 * Assemble un SVG complet de Terminator vue du dessus pour un `LoadoutId` donné
 * et applique la palette de couleurs du Chapitre Space Marine choisi.
 */
export function composeTerminatorSvg(
  loadoutId: LoadoutId = 'STORM_BOLTER',
  palette: PaintPalette = DEFAULT_BLOOD_ANGELS_PALETTE,
): string {
  const parts = LOADOUT_SVG_PARTS[loadoutId] ?? LOADOUT_SVG_PARTS.STORM_BOLTER;
  const assembled = baseSvg
    .replace('<!-- SLOT:BACKPACK -->', parts.backpack ?? '')
    .replace('<!-- SLOT:ARME_DROITE -->', parts.rightWeapon)
    .replace('<!-- SLOT:ARME_GAUCHE -->', parts.leftWeapon)
    .replace('<!-- SLOT:ROLE_OVERLAY -->', parts.roleOverlay ?? '');
  return recolorTerminatorSvg(assembled, palette);
}
