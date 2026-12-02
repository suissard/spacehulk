import { ARMOR_CATALOG } from '../armors';
import type { ArmorId, LoadoutId } from '../types';
import { getBodyDef } from './bodies';
import { EQUIPMENT_LIST, getEquipmentDef } from './equipment';
import type {
  BodyDef,
  EquipmentCompatibilityResult,
  EquipmentDef,
  EquipmentSlot,
  ResolvedUnitComposition,
  UnitSpec,
} from './types';
import { getUnitPreset, LOADOUT_TO_UNIT_ID } from './units';

/**
 * Vérifie qu'une pièce d'équipement est compatible avec un corps et un slot précis :
 * 1. Le corps autorise cet emplacement (`allowedSlots`).
 * 2. L'équipement est conçu pour cet emplacement (`compatibleSlots`).
 * 3. La faction correspond (`salvage` vs `fungal`).
 * 4. Tous les `requiredBodyTags` de l'arme sont portés par `body.compatibilityTags`.
 */
export function checkEquipmentCompatibility(
  body: BodyDef,
  equip: EquipmentDef,
  slot: EquipmentSlot,
): EquipmentCompatibilityResult {
  if (!body.allowedSlots.includes(slot)) {
    return {
      compatible: false,
      reason: `Le châssis « ${body.shortName} » ne dispose pas de l'emplacement ${slot}.`,
    };
  }
  if (!equip.compatibleSlots.includes(slot)) {
    return {
      compatible: false,
      reason: `« ${equip.name} » ne peut pas être équipé dans l'emplacement ${slot}.`,
    };
  }
  if (equip.faction !== body.faction) {
    return {
      compatible: false,
      reason: `Faction incompatible : « ${equip.name} » (${equip.faction}) sur « ${body.shortName} » (${body.faction}).`,
    };
  }
  const missingTag = equip.requiredBodyTags.find(
    (tag) => !body.compatibilityTags.includes(tag),
  );
  if (missingTag) {
    return {
      compatible: false,
      reason: `« ${equip.name} » exige le tag « ${missingTag} » absent sur « ${body.shortName} ».`,
    };
  }
  return { compatible: true };
}

const SLOTS_ORDER: readonly EquipmentSlot[] = ['right', 'left', 'backpack', 'overlay'];

/**
 * Résout et valide une spécification déclarative d'unité (`UnitSpec`).
 * Refuse toute arme inconnue ou incompatible avec le corps choisi.
 */
export function composeUnitSpec(spec: UnitSpec): ResolvedUnitComposition {
  const body = getBodyDef(spec.bodyId);
  if (!body) {
    return { ok: false, errors: [`Châssis inconnu : ${spec.bodyId}`] };
  }

  const errors: string[] = [];
  const resolvedEquipment: {
    right: EquipmentDef | null;
    left: EquipmentDef | null;
    backpack: EquipmentDef | null;
    overlay: EquipmentDef | null;
  } = {
    right: null,
    left: null,
    backpack: null,
    overlay: null,
  };

  for (const slot of SLOTS_ORDER) {
    const equipId = spec.equipment[slot];
    if (!equipId) continue;
    const equip = getEquipmentDef(equipId);
    if (!equip) {
      errors.push(`Équipement inconnu pour ${slot} : ${equipId}`);
      continue;
    }
    const check = checkEquipmentCompatibility(body, equip, slot);
    if (!check.compatible) {
      errors.push(check.reason ?? `Équipement incompatible pour ${slot} : ${equipId}`);
      continue;
    }
    resolvedEquipment[slot] = equip;
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const mergedStats = {
    ...body.baseStats,
    ...resolvedEquipment.right?.stats,
    ...resolvedEquipment.left?.stats,
    ...resolvedEquipment.backpack?.stats,
    ...resolvedEquipment.overlay?.stats,
    meleeBonus:
      body.baseStats.meleeBonus +
      (resolvedEquipment.right?.stats.meleeBonus ?? 0) +
      (resolvedEquipment.left?.stats.meleeBonus ?? 0),
  };

  return {
    ok: true,
    body,
    equipment: resolvedEquipment,
    roleId: spec.roleId,
    stats: mergedStats,
  };
}

export function resolveLoadoutToUnitSpec(
  loadoutId: LoadoutId,
  armorId?: ArmorId | null,
): UnitSpec {
  const presetId = LOADOUT_TO_UNIT_ID[loadoutId] ?? LOADOUT_TO_UNIT_ID.HEAVY_RIVETER;
  const preset = getUnitPreset(presetId)!;
  const bodyId = armorId ? ARMOR_CATALOG[armorId].bodyId : preset.bodyId;
  return {
    bodyId,
    equipment: { ...preset.equipment },
    roleId: preset.roleId,
  };
}

export function resolveUnitPreset(unitId: string): ResolvedUnitComposition {
  const preset = getUnitPreset(unitId);
  if (!preset) {
    return { ok: false, errors: [`Unité inconnue : ${unitId}`] };
  }
  return composeUnitSpec(preset);
}

export function listCompatibleEquipmentForBody(
  bodyId: string,
  slot: EquipmentSlot,
): EquipmentDef[] {
  const body = getBodyDef(bodyId);
  if (!body) return [];
  return EQUIPMENT_LIST.filter(
    (equip) => checkEquipmentCompatibility(body, equip, slot).compatible,
  );
}
