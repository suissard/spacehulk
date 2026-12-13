import { armorsValue, type ArmorStock } from '../../economy/armors';
import {
  computeMissingSupplies,
  planSquadFullDeployment,
  type FullDeploymentPlan,
  type MissingSupplies,
} from '../../economy/deployment';
import { kitsValue, type KitStock } from '../../economy/kits';
import {
  ARMOR_CATALOG,
  getMinArmorForLoadout,
  isLoadoutCompatibleWithArmor,
  type SquadArmorMap,
} from '../../game/armors';
import { LOADOUT_CATALOG, type SquadLoadoutMap } from '../../game/squad';
import type { ArmorId, LoadoutId, MissionDef } from '../../game/types';

export interface SquadLiveSummary {
  fullPlan: FullDeploymentPlan;
  missingSupplies: MissingSupplies;
  engagedKitsCost: number;
  engagedArmorsCost: number;
  engagedTotalCost: number;
  missingTotalCost: number;
  balance: number;
  canAffordMissing: boolean;
  downgradedCount: number;
  tone: 'ok' | 'warn' | 'error';
  consequenceText: string;
}

export interface ComputeSquadLiveSummaryInput {
  targetMission: MissionDef;
  loadoutDraft: SquadLoadoutMap;
  armorDraft: SquadArmorMap;
  unlockedLoadouts: readonly LoadoutId[];
  kitStock: KitStock | null;
  armorStock: ArmorStock | null;
  balance: number;
  validation: { valid: boolean; warnings: readonly string[] };
}

/**
 * Calcule en direct le coût engagé, les achats manquants et les conséquences immédiates
 * de la composition en cours d'édition (affichés en permanence dans la barre d'action collante).
 */
export function computeSquadLiveSummary({
  targetMission,
  loadoutDraft,
  armorDraft,
  unlockedLoadouts,
  kitStock,
  armorStock,
  balance,
  validation,
}: ComputeSquadLiveSummaryInput): SquadLiveSummary {
  const fullPlan = planSquadFullDeployment(
    targetMission,
    loadoutDraft,
    armorDraft,
    unlockedLoadouts,
    kitStock,
    armorStock,
  );
  const missingSupplies = computeMissingSupplies(
    targetMission,
    loadoutDraft,
    armorDraft,
    unlockedLoadouts,
    kitStock,
    armorStock,
  );
  const engagedKitsCost = kitsValue(fullPlan.deployedKits);
  const engagedArmorsCost = armorsValue(fullPlan.deployedArmors);
  const engagedTotalCost = engagedKitsCost + engagedArmorsCost;
  const missingTotalCost = missingSupplies.total;
  const canAffordMissing = balance >= missingTotalCost;
  const downgradedCount =
    fullPlan.downgradedKitCodes.length + fullPlan.downgradedArmorCodes.length;

  let tone: 'ok' | 'warn' | 'error' = 'ok';
  let consequenceText = 'Dotation standard (0 ¤ engagé).';

  if (!validation.valid) {
    tone = 'error';
    consequenceText = validation.warnings[0] ?? 'Composition invalide pour ce contrat.';
  } else if (missingSupplies.count > 0) {
    tone = 'warn';
    consequenceText = `${missingSupplies.count} équipement${missingSupplies.count > 1 ? 's' : ''} manquant${missingSupplies.count > 1 ? 's' : ''} (${missingTotalCost} ¤) — rétrogradation en standard sans achat.`;
  } else if (engagedTotalCost > 0) {
    const itemsCount = fullPlan.deployedKits.length + fullPlan.deployedArmors.length;
    consequenceText = `${itemsCount} équipement${itemsCount > 1 ? 's' : ''} engagé${itemsCount > 1 ? 's' : ''} (${engagedTotalCost} ¤) — perdu${itemsCount > 1 ? 's' : ''} si le porteur tombe.`;
  }

  return {
    fullPlan,
    missingSupplies,
    engagedKitsCost,
    engagedArmorsCost,
    engagedTotalCost,
    missingTotalCost,
    balance,
    canAffordMissing,
    downgradedCount,
    tone,
    consequenceText,
  };
}

export interface ArmorEquipResolution {
  armorId: ArmorId;
  resetWeaponToStandard: boolean;
  notice: string | null;
}

/** Résout un clic direct sur une armure (sans modale) et explique l'effet immédiat. */
export function resolveDirectArmorEquip(
  armorId: ArmorId,
  currentLoadoutId: LoadoutId,
  salvagerName: string,
): ArmorEquipResolution {
  const armorDef = ARMOR_CATALOG[armorId];
  const compatible = isLoadoutCompatibleWithArmor(currentLoadoutId, armorId);
  if (!compatible) {
    return {
      armorId,
      resetWeaponToStandard: true,
      notice: `${armorDef.shortName} équipé sur ${salvagerName} : arme repassée au Rivetier Lourd (servos insuffisants pour ${LOADOUT_CATALOG[currentLoadoutId].shortLabel}).`,
    };
  }
  return {
    armorId,
    resetWeaponToStandard: false,
    notice: null,
  };
}

export interface WeaponEquipResolution {
  allowed: boolean;
  loadoutId: LoadoutId;
  overrideArmorId?: ArmorId;
  notice: string | null;
}

/**
 * Résout un clic direct sur une arme (sans modale) :
 * - respecte strictement les verrous de déblocage (hors prêt obligatoire) ;
 * - adapte automatiquement le châssis minimal requis avec un retour immédiat.
 */
export function resolveDirectWeaponEquip(
  loadoutId: LoadoutId,
  currentArmorId: ArmorId,
  unlocked: boolean,
  isMandatory: boolean,
  salvagerName: string,
  requirementText: string,
): WeaponEquipResolution {
  if (!unlocked && !isMandatory) {
    return {
      allowed: false,
      loadoutId,
      notice: `🔒 ${LOADOUT_CATALOG[loadoutId].weaponLabel} verrouillé : ${requirementText}.`,
    };
  }
  if (!isLoadoutCompatibleWithArmor(loadoutId, currentArmorId)) {
    const minArmorId = getMinArmorForLoadout(loadoutId);
    const minArmor = ARMOR_CATALOG[minArmorId];
    return {
      allowed: true,
      loadoutId,
      overrideArmorId: minArmorId,
      notice: `${LOADOUT_CATALOG[loadoutId].weaponLabel} équipé sur ${salvagerName} (châssis passé en ${minArmor.shortName}).`,
    };
  }
  return {
    allowed: true,
    loadoutId,
    notice: null,
  };
}
