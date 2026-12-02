import {
  LOADOUT_TO_UNIT_ID,
  UNIT_PRESETS,
  composeUnitSpec,
  getEquipmentDef,
  resolveLoadoutToUnitSpec,
} from '../game/catalog';
import { mapExperimental } from '../game/weapons';
import type { LoadoutId, Salvager } from '../game/types';
import { composeUnitSvg } from './unitComposer';
import { DEFAULT_SALVAGE_PALETTE, type PaintPalette } from './palette';
import backpackAutocannonSvg from './salvagerParts/backpack-autocannon.svg?raw';
import backpackTorchSvg from './salvagerParts/backpack-torch.svg?raw';
import leftBreachSawSvg from './salvagerParts/left-breach-saw.svg?raw';
import leftCemPikeSvg from './salvagerParts/left-cem-pike.svg?raw';
import leftDualShearSvg from './salvagerParts/left-dual-shear.svg?raw';
import leftHullShieldSvg from './salvagerParts/left-hull-shield.svg?raw';
import leftHydraulicClawSvg from './salvagerParts/left-hydraulic-claw.svg?raw';
import leftPlasmaCutterSvg from './salvagerParts/left-plasma-cutter.svg?raw';
import rightDualShearSvg from './salvagerParts/right-dual-shear.svg?raw';
import rightHeavyRiveterSvg from './salvagerParts/right-heavy-riveter.svg?raw';
import rightPneumaticRamSvg from './salvagerParts/right-pneumatic-ram.svg?raw';
import rightRotaryAutocannonSvg from './salvagerParts/right-rotary-autocannon.svg?raw';
import rightTorchPurgerSvg from './salvagerParts/right-torch-purger.svg?raw';
import roleCemOperatorSvg from './salvagerParts/role-cem-operator.svg?raw';
import roleForemanSvg from './salvagerParts/role-foreman.svg?raw';

export interface SalvagerLoadoutParts {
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

export const LOADOUT_SVG_PARTS: Readonly<Record<LoadoutId, SalvagerLoadoutParts>> = {
  FOREMAN_CUTTER: {
    rightWeapon: extractSvgInner(rightHeavyRiveterSvg),
    leftWeapon: extractSvgInner(leftPlasmaCutterSvg),
    roleOverlay: extractSvgInner(roleForemanSvg),
  },
  TORCH_PURGER: {
    rightWeapon: extractSvgInner(rightTorchPurgerSvg),
    leftWeapon: extractSvgInner(leftHydraulicClawSvg),
    backpack: extractSvgInner(backpackTorchSvg),
  },
  ROTARY_AUTOCANNON: {
    rightWeapon: extractSvgInner(rightRotaryAutocannonSvg),
    leftWeapon: extractSvgInner(leftHydraulicClawSvg),
    backpack: extractSvgInner(backpackAutocannonSvg),
  },
  HEAVY_RIVETER: {
    rightWeapon: extractSvgInner(rightHeavyRiveterSvg),
    leftWeapon: extractSvgInner(leftHydraulicClawSvg),
  },
  BREACH_SAW: {
    rightWeapon: extractSvgInner(rightHeavyRiveterSvg),
    leftWeapon: extractSvgInner(leftBreachSawSvg),
  },
  DUAL_SHEARS: {
    rightWeapon: extractSvgInner(rightDualShearSvg),
    leftWeapon: extractSvgInner(leftDualShearSvg),
  },
  RAM_SHIELD: {
    rightWeapon: extractSvgInner(rightPneumaticRamSvg),
    leftWeapon: extractSvgInner(leftHullShieldSvg),
  },
  CEM_OPERATOR: {
    rightWeapon: extractSvgInner(rightHeavyRiveterSvg),
    leftWeapon: extractSvgInner(leftCemPikeSvg),
    roleOverlay: extractSvgInner(roleCemOperatorSvg),
  },
  // Arsenal expérimental : pièces lues dans le catalogue d'équipement.
  ...mapExperimental((id) => {
    const preset = UNIT_PRESETS[LOADOUT_TO_UNIT_ID[id]];
    const part = (equipId: string | null | undefined) => {
      const svg = equipId ? getEquipmentDef(equipId)?.svgAsset : null;
      return svg ? extractSvgInner(svg) : undefined;
    };
    return {
      rightWeapon: part(preset.equipment.right) ?? extractSvgInner(rightHeavyRiveterSvg),
      leftWeapon: extractSvgInner(leftHydraulicClawSvg),
      ...(part(preset.equipment.backpack) ? { backpack: part(preset.equipment.backpack) } : {}),
    };
  }),
};

/** Déduit l'équipement (`LoadoutId`) d'un Ferrailleur même s'il provient d'une ancienne sauvegarde sans `loadout`. */
export function getSalvagerLoadoutId(
  salvager: Pick<Salvager, 'role' | 'isTorch' | 'ranged' | 'melee' | 'loadout'>,
): LoadoutId {
  if (salvager.loadout && salvager.loadout in LOADOUT_SVG_PARTS) {
    return salvager.loadout;
  }
  if (salvager.role === 'CEM_OP' || salvager.melee === 'CEM_PIKE') return 'CEM_OPERATOR';
  if (salvager.role === 'FOREMAN' || salvager.melee === 'PLASMA_CUTTER') return 'FOREMAN_CUTTER';
  if (salvager.role === 'TORCH' || salvager.isTorch || salvager.ranged === 'TORCH_PURGER') {
    return 'TORCH_PURGER';
  }
  if (salvager.role === 'AUTOCANNON' || salvager.ranged === 'ROTARY_AUTOCANNON') {
    return 'ROTARY_AUTOCANNON';
  }
  if (salvager.role === 'SHEARS' || salvager.melee === 'DUAL_SHEARS') return 'DUAL_SHEARS';
  if (salvager.role === 'RAM' || salvager.melee === 'PNEUMATIC_RAM') return 'RAM_SHIELD';
  if (salvager.melee === 'BREACH_SAW') return 'BREACH_SAW';
  return 'HEAVY_RIVETER';
}

/**
 * Assemble un SVG complet de Ferrailleur vue du dessus pour un `LoadoutId` donné
 * et applique la palette de couleurs du Consortium choisi.
 * Délègue directement au registre extensible (`src/game/catalog/`) et au compositeur en couches.
 */
export function composeSalvagerSvg(
  loadoutId: LoadoutId = 'HEAVY_RIVETER',
  palette: PaintPalette = DEFAULT_SALVAGE_PALETTE,
): string {
  const composition = composeUnitSpec(resolveLoadoutToUnitSpec(loadoutId));
  return composeUnitSvg(composition, palette);
}
