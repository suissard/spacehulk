/**
 * Plan de déploiement d'une équipe en tenant compte des dotations d'outils
 * consommables (voir `src/economy/kits.ts`).
 */
import {
  applyArmorBudget,
  isConsumableArmor,
  type ArmorStock,
} from './armors';
import {
  applyKitBudget,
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
