/**
 * Plan de déploiement d'une équipe en tenant compte des dotations d'outils
 * consommables (voir `src/economy/kits.ts`).
 */
import {
  applyArmorBudget,
  getArmorKitDef,
  isConsumableArmor,
  type ArmorStock,
} from './armors';
import {
  applyKitBudget,
  getKitDef,
  isConsumableKit,
  type KitStock,
} from './kits';
import {
  getMinArmorForLoadout,
  isLoadoutCompatibleWithArmor,
  resolveDefaultArmorForLoadout,
  type SquadArmorMap,
} from '../game/armors';
import { SQUAD_SLOTS } from '../game/missions';
import {
  enforceMissionSquadRequirements,
  getMissionSquadConstraints,
  type SquadLoadoutMap,
} from '../game/squad';
import type { ArmorId, LoadoutId, MissionDef, Salvager } from '../game/types';

type DeployableMission = Pick<
  MissionDef,
  'winType' | 'myceliumMother' | 'squad' | 'isTutorial' | 'salvagers'
>;

export interface DeploymentPlan {
  /** Composition à transmettre au moteur (`customLoadouts`). */
  loadouts: SquadLoadoutMap | null;
  /** Dotations du stock engagées (réservées par le serveur au lancement). */
  deployedKits: LoadoutId[];
  /** Emplacements armés par un prêt de contrat (jamais facturés ni perdus). */
  lentCodes: string[];
  /** Emplacements repassés au Rivetier Lourd faute de dotation. */
  downgradedCodes: string[];
}

/** Codes des emplacements réellement déployés pour ce contrat. */
export function getActiveSlotCodes(mission?: Pick<MissionDef, 'salvagers'>): string[] {
  const limit =
    mission?.salvagers && mission.salvagers.length > 0 && mission.salvagers.length < SQUAD_SLOTS.length
      ? mission.salvagers.length
      : SQUAD_SLOTS.length;
  return SQUAD_SLOTS.slice(0, limit).map((s) => s.code);
}

/** Outils imposés par le contrat, prêtés par le consortium pour le minimum requis. */
export function getMissionLentKits(mission: Pick<MissionDef, 'winType' | 'myceliumMother' | 'squad'>): KitStock {
  const lent: KitStock = {};
  for (const req of getMissionSquadConstraints(mission).requirements) {
    if (req.mandatory && isConsumableKit(req.loadoutId)) {
      lent[req.loadoutId] = Math.max(lent[req.loadoutId] ?? 0, req.minCount);
    }
  }
  return lent;
}

/**
 * Prépare le déploiement :
 * - `stock === null` (mode sans économie serveur, chantier) : composition inchangée,
 *   aucune dotation engagée ;
 * - sinon chaque spécialiste consomme un prêt de contrat ou une dotation du stock,
 *   et repasse au Rivetier Lourd si aucune n'est disponible.
 */
export function planSquadDeployment(
  mission: DeployableMission,
  customLoadouts: SquadLoadoutMap | null | undefined,
  unlockedLoadouts: readonly LoadoutId[],
  stock: KitStock | null,
): DeploymentPlan {
  if (mission.isTutorial || stock === null) {
    return {
      loadouts: customLoadouts ?? null,
      deployedKits: [],
      lentCodes: [],
      downgradedCodes: [],
    };
  }
  const resolved = enforceMissionSquadRequirements(customLoadouts, mission, unlockedLoadouts);
  const budget = applyKitBudget(
    resolved,
    getActiveSlotCodes(mission),
    stock,
    getMissionLentKits(mission),
  );
  return {
    loadouts: budget.map,
    deployedKits: budget.deployed,
    lentCodes: budget.lentCodes,
    downgradedCodes: budget.downgradedCodes,
  };
}

/** Dotations portées par les Ferrailleurs survivants (hors prêts de contrat). */
export function survivingKitsOf(
  salvagers: readonly Pick<Salvager, 'alive' | 'loadout' | 'code'>[],
  lentCodes: readonly string[] = [],
): LoadoutId[] {
  const lent = new Set(lentCodes);
  return salvagers
    .filter((m) => m.alive && !lent.has(m.code) && isConsumableKit(m.loadout))
    .map((m) => m.loadout as LoadoutId);
}

/** Armures imposées par un contrat (prêtées gratuitement pour les outils obligatoires lourds). */
export function getMissionLentArmors(
  mission: Pick<MissionDef, 'winType' | 'myceliumMother' | 'squad'>,
): ArmorStock {
  const lent: ArmorStock = {};
  for (const req of getMissionSquadConstraints(mission).requirements) {
    if (req.mandatory) {
      const minArmor = getMinArmorForLoadout(req.loadoutId);
      if (isConsumableArmor(minArmor)) {
        lent[minArmor] = Math.max(lent[minArmor] ?? 0, req.minCount);
      }
    }
  }
  return lent;
}

export interface ArmorDeploymentPlan {
  armors: Record<string, ArmorId>;
  deployedArmors: ArmorId[];
  lentArmorCodes: string[];
  downgradedArmorCodes: string[];
}

export function planSquadArmorDeployment(
  mission: DeployableMission,
  resolvedLoadouts: Partial<Record<string, LoadoutId>>,
  customArmors: SquadArmorMap | null | undefined,
  stock: ArmorStock | null,
): ArmorDeploymentPlan {
  const activeCodes = getActiveSlotCodes(mission);
  const desired: Record<string, ArmorId> = {};
  for (const code of activeCodes) {
    const loadoutId = resolvedLoadouts[code] ?? 'HEAVY_RIVETER';
    const chosen = customArmors?.[code];
    desired[code] =
      chosen && isLoadoutCompatibleWithArmor(loadoutId, chosen)
        ? chosen
        : resolveDefaultArmorForLoadout(loadoutId);
  }
  if (mission.isTutorial || stock === null) {
    return {
      armors: desired,
      deployedArmors: [],
      lentArmorCodes: [],
      downgradedArmorCodes: [],
    };
  }
  const budget = applyArmorBudget(desired, activeCodes, stock, getMissionLentArmors(mission));
  return {
    armors: budget.map,
    deployedArmors: budget.deployed,
    lentArmorCodes: budget.lentCodes,
    downgradedArmorCodes: budget.downgradedCodes,
  };
}

export interface FullDeploymentPlan {
  loadouts: Partial<Record<string, LoadoutId>>;
  armors: Record<string, ArmorId>;
  deployedKits: LoadoutId[];
  deployedArmors: ArmorId[];
  lentCodes: string[];
  lentArmorCodes: string[];
  downgradedKitCodes: string[];
  downgradedArmorCodes: string[];
}

/**
 * Planifie conjointement dotations et armures d'une mission (A6) :
 * si une armure manquante rétrograde une arme lourde en `HEAVY_RIVETER`, les dotations
 * engagées et les prêts de mission sont recalculés sur les dotations finales afin de
 * ne jamais débiter une arme qui n'a pas été déployée.
 */
export function planSquadFullDeployment(
  mission: DeployableMission,
  customLoadouts: SquadLoadoutMap | null | undefined,
  customArmors: SquadArmorMap | null | undefined,
  unlockedLoadouts: readonly LoadoutId[],
  kitStock: KitStock | null,
  armorStock: ArmorStock | null,
): FullDeploymentPlan {
  const kitPlan = planSquadDeployment(mission, customLoadouts, unlockedLoadouts, kitStock);
  const effectiveLoadouts =
    kitPlan.loadouts ??
    enforceMissionSquadRequirements(customLoadouts, mission, unlockedLoadouts);
  const armorPlan = planSquadArmorDeployment(mission, effectiveLoadouts, customArmors, armorStock);

  const finalLoadouts: Record<string, LoadoutId> = {};
  for (const [code, lid] of Object.entries(effectiveLoadouts)) {
    if (lid) finalLoadouts[code] = lid;
  }
  let weaponDowngradedByArmor = false;
  for (const code of armorPlan.downgradedArmorCodes) {
    const lid = finalLoadouts[code] ?? 'HEAVY_RIVETER';
    if (!isLoadoutCompatibleWithArmor(lid, armorPlan.armors[code])) {
      finalLoadouts[code] = 'HEAVY_RIVETER';
      weaponDowngradedByArmor = true;
    }
  }

  let deployedKits = kitPlan.deployedKits;
  let lentCodes = kitPlan.lentCodes;
  if (weaponDowngradedByArmor && !mission.isTutorial && kitStock !== null) {
    const finalKitBudget = applyKitBudget(
      finalLoadouts,
      getActiveSlotCodes(mission),
      kitStock,
      getMissionLentKits(mission),
    );
    deployedKits = finalKitBudget.deployed;
    lentCodes = finalKitBudget.lentCodes;
  }

  return {
    loadouts: finalLoadouts,
    armors: armorPlan.armors,
    deployedKits,
    deployedArmors: armorPlan.deployedArmors,
    lentCodes,
    lentArmorCodes: armorPlan.lentArmorCodes,
    downgradedKitCodes: kitPlan.downgradedCodes,
    downgradedArmorCodes: armorPlan.downgradedArmorCodes,
  };
}

/** Armures consommables portées par les Ferrailleurs survivants (hors prêts de contrat). */
export function survivingArmorsOf(
  salvagers: readonly Pick<Salvager, 'alive' | 'armor' | 'code'>[],
  lentArmorCodes: readonly string[] = [],
): ArmorId[] {
  const lent = new Set(lentArmorCodes);
  return salvagers
    .filter((m) => m.alive && !lent.has(m.code) && isConsumableArmor(m.armor))
    .map((m) => m.armor as ArmorId);
}

export interface MissingSupplyLine<Id extends string> {
  id: Id;
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface MissingSupplies {
  kits: MissingSupplyLine<LoadoutId>[];
  armors: MissingSupplyLine<ArmorId>[];
  /** Coût total en Crédits pour tout acheter. */
  total: number;
  /** Nombre total d'unités manquantes. */
  count: number;
}

/**
 * Ce qu'il faut acheter pour déployer l'escouade **telle que composée** sans aucune
 * rétrogradation : dotations absentes du stock et armures manquantes, une fois les prêts
 * de contrat pris en compte. Un stock `null` (mécanique non appliquée) ne manque jamais.
 */
export function computeMissingSupplies(
  mission: DeployableMission,
  customLoadouts: SquadLoadoutMap | null | undefined,
  customArmors: SquadArmorMap | null | undefined,
  unlockedLoadouts: readonly LoadoutId[],
  kitStock: KitStock | null,
  armorStock: ArmorStock | null,
): MissingSupplies {
  const kitNeeds = new Map<LoadoutId, number>();
  const armorNeeds = new Map<ArmorId, number>();
  if (!mission.isTutorial) {
    const desiredLoadouts = enforceMissionSquadRequirements(customLoadouts, mission, unlockedLoadouts);
    if (kitStock !== null) {
      const kitPlan = planSquadDeployment(mission, customLoadouts, unlockedLoadouts, kitStock);
      for (const code of kitPlan.downgradedCodes) {
        const lid = desiredLoadouts[code];
        if (lid && isConsumableKit(lid)) kitNeeds.set(lid, (kitNeeds.get(lid) ?? 0) + 1);
      }
    }
    if (armorStock !== null) {
      // Armures voulues en supposant les dotations achetées (aucune rétrogradation d'arme).
      const desiredArmors = planSquadArmorDeployment(mission, desiredLoadouts, customArmors, null).armors;
      const armorPlan = planSquadArmorDeployment(mission, desiredLoadouts, customArmors, armorStock);
      for (const code of armorPlan.downgradedArmorCodes) {
        const aid = desiredArmors[code];
        if (aid && isConsumableArmor(aid)) armorNeeds.set(aid, (armorNeeds.get(aid) ?? 0) + 1);
      }
    }
  }
  const kits = [...kitNeeds].flatMap(([id, quantity]) => {
    const def = getKitDef(id);
    return def ? [{ id, name: def.name, quantity, unitPrice: def.price }] : [];
  });
  const armors = [...armorNeeds].flatMap(([id, quantity]) => {
    const def = getArmorKitDef(id);
    return def ? [{ id, name: def.name, quantity, unitPrice: def.price }] : [];
  });
  const lines = [...kits, ...armors];
  return {
    kits,
    armors,
    total: lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0),
    count: lines.reduce((s, l) => s + l.quantity, 0),
  };
}
