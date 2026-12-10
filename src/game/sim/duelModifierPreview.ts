/**
 * Aperçu des valeurs de base et des valeurs effectives bornées pour les panneaux
 * de modificateurs de `/admin/duel`.
 */
import { getSalvagerMaxAp, resolveDefaultArmorForLoadout } from '../armors';
import {
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  resolveMeleeWeaponForSalvager,
  resolveMeleeWeaponForSpored,
  resolveRangedPairForSalvager,
} from '../d100';
import { enemyCompositionOf, getEnemyProfileOf, getSporedMaxAp } from '../enemyProfile';
import { DEFAULT_SQUAD_LOADOUT, LOADOUTS } from '../missions';
import type { ArmorId, LoadoutId } from '../types';
import {
  DUEL_MODIFIER_PROPERTIES,
  applyDuelModifier,
  getPropertyBounds,
  type DuelCamp,
  type DuelModifierCategory,
  type DuelModifierProperty,
  type DuelUnitModifier,
} from './duelModifiers';

export interface EffectiveStatPreview {
  readonly key: DuelModifierProperty;
  readonly label: string;
  readonly category: DuelModifierCategory;
  readonly unit: string;
  readonly applicable: boolean;
  readonly base: number;
  readonly effective: number;
  readonly baseRangeMax?: number;
  readonly effectiveRangeMax?: number;
  readonly min: number;
  readonly max: number;
  readonly changed: boolean;
  readonly clamped: boolean;
}

function buildPreviewRow(
  key: DuelModifierProperty,
  camp: DuelCamp,
  base: number,
  applicable: boolean,
  modifiers: readonly DuelUnitModifier[] | undefined,
  baseRangeMax?: number,
): EffectiveStatPreview {
  const meta = DUEL_MODIFIER_PROPERTIES.find((p) => p.key === key)!;
  const { min, max } = getPropertyBounds(key, camp);
  if (!applicable) {
    return {
      key,
      label: meta.label,
      category: meta.category,
      unit: meta.unit,
      applicable: false,
      base,
      effective: base,
      min,
      max,
      changed: false,
      clamped: false,
    };
  }

  let sumFlat = 0;
  let sumPct = 0;
  let touched = false;
  for (const mod of modifiers ?? []) {
    if (mod.property !== key || !Number.isFinite(mod.value)) continue;
    touched = true;
    if (mod.op === 'PERCENT') sumPct += mod.value;
    else sumFlat += mod.value;
  }
  const rawRounded = touched ? Math.round(base * (1 + sumPct / 100) + sumFlat) : base;
  const effective = applyDuelModifier(base, key, modifiers, camp);
  const effectiveRangeMax =
    baseRangeMax !== undefined
      ? Math.max(effective, applyDuelModifier(baseRangeMax, key, modifiers, camp))
      : undefined;

  return {
    key,
    label: meta.label,
    category: meta.category,
    unit: meta.unit,
    applicable: true,
    base,
    effective,
    ...(baseRangeMax !== undefined ? { baseRangeMax, effectiveRangeMax } : {}),
    min,
    max,
    changed: touched && (effective !== base || effectiveRangeMax !== baseRangeMax),
    clamped: touched && (rawRounded < min || rawRounded > max),
  };
}

export function resolveSalvagerEffectivePreview(options: {
  loadout?: LoadoutId;
  armor?: ArmorId;
  modifiers?: readonly DuelUnitModifier[];
}): EffectiveStatPreview[] {
  const loadoutId = (options.loadout ?? DEFAULT_SQUAD_LOADOUT.L) as LoadoutId;
  const loadout = LOADOUTS[loadoutId];
  const armorId = (options.armor ?? resolveDefaultArmorForLoadout(loadoutId)) as ArmorId;
  const body = loadout.role === 'FOREMAN' ? D100_BODIES.salvager_foreman : D100_BODIES.salvager_standard;
  const armor = D100_ARMORS[armorId];
  const hasRanged = loadout.ranged !== null;
  const rangedPair = hasRanged
    ? resolveRangedPairForSalvager({ ranged: loadout.ranged, isTorch: loadout.ranged === 'TORCH_PURGER' })
    : null;
  const meleeWeapon = resolveMeleeWeaponForSalvager({ melee: loadout.melee, guard: false });
  const baseAp = getSalvagerMaxAp({ armor: armorId });
  const mods = options.modifiers;

  return [
    buildPreviewRow('rangedSkill', 'SALVAGER', body.rangedSkill, hasRanged, mods),
    buildPreviewRow('meleeSkill', 'SALVAGER', body.meleeSkill, true, mods),
    buildPreviewRow(
      'damage',
      'SALVAGER',
      rangedPair ? rangedPair.ammo.minDamage : meleeWeapon.minDamage,
      true,
      mods,
      rangedPair ? rangedPair.ammo.maxDamage : meleeWeapon.maxDamage,
    ),
    buildPreviewRow(
      'armorPenetration',
      'SALVAGER',
      rangedPair ? rangedPair.ammo.armorPenetration : meleeWeapon.armorPenetration,
      true,
      mods,
    ),
    buildPreviewRow(
      'burstCount',
      'SALVAGER',
      rangedPair ? rangedPair.launcher.burstCount : 1,
      hasRanged,
      mods,
    ),
    buildPreviewRow(
      'optimalRange',
      'SALVAGER',
      rangedPair ? rangedPair.launcher.optimalRange : 1,
      hasRanged,
      mods,
    ),
    buildPreviewRow(
      'accuracyMod',
      'SALVAGER',
      rangedPair ? rangedPair.launcher.accuracyMod : meleeWeapon.handlingMod,
      true,
      mods,
    ),
    buildPreviewRow('maxHP', 'SALVAGER', body.maxHP, true, mods),
    buildPreviewRow('fixedReduction', 'SALVAGER', armor.fixedReduction, true, mods),
    buildPreviewRow('absorptionPercent', 'SALVAGER', armor.absorptionPercent, true, mods),
    buildPreviewRow('baseDodge', 'SALVAGER', body.baseDodge, true, mods),
    buildPreviewRow('initiative', 'SALVAGER', body.initiative, true, mods),
    buildPreviewRow('baseAP', 'SALVAGER', baseAp, true, mods),
  ];
}

export function resolveSporedEffectivePreview(options: {
  monstrosity: string;
  modifiers?: readonly DuelUnitModifier[];
}): EffectiveStatPreview[] {
  const composition = enemyCompositionOf(options.monstrosity);
  const profile = getEnemyProfileOf(composition);
  const body = D100_BODIES[profile.bodyId] ?? D100_BODIES.spored_host;
  const armor = D100_ENEMY_ARMORS[profile.bodyId] ?? D100_ENEMY_ARMORS.spored_host;
  const meleeWeapon = resolveMeleeWeaponForSpored({ composition });
  const baseAp = getSporedMaxAp({ composition });
  const mods = options.modifiers;

  return [
    buildPreviewRow('rangedSkill', 'SPORED', body.rangedSkill, false, mods),
    buildPreviewRow('meleeSkill', 'SPORED', body.meleeSkill, true, mods),
    buildPreviewRow(
      'damage',
      'SPORED',
      meleeWeapon.minDamage,
      true,
      mods,
      meleeWeapon.maxDamage,
    ),
    buildPreviewRow('armorPenetration', 'SPORED', meleeWeapon.armorPenetration, true, mods),
    buildPreviewRow('burstCount', 'SPORED', 1, false, mods),
    buildPreviewRow('optimalRange', 'SPORED', 1, false, mods),
    buildPreviewRow('accuracyMod', 'SPORED', meleeWeapon.handlingMod, true, mods),
    buildPreviewRow('maxHP', 'SPORED', body.maxHP, true, mods),
    buildPreviewRow('fixedReduction', 'SPORED', armor.fixedReduction, true, mods),
    buildPreviewRow('absorptionPercent', 'SPORED', armor.absorptionPercent, true, mods),
    buildPreviewRow('baseDodge', 'SPORED', body.baseDodge, true, mods),
    buildPreviewRow('initiative', 'SPORED', body.initiative, true, mods),
    buildPreviewRow('baseAP', 'SPORED', baseAp, true, mods),
  ];
}
