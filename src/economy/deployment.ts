/**
 * Plan de déploiement d'une escouade en tenant compte des dotations d'armes
 * consommables (voir `src/economy/kits.ts`).
 */
import {
  applyKitBudget,
  isConsumableKit,
  type KitStock,
} from './kits';
import { SQUAD_SLOTS } from '../game/missions';
import {
  enforceMissionSquadRequirements,
  getMissionSquadConstraints,
  type SquadLoadoutMap,
} from '../game/squad';
import type { LoadoutId, Marine, MissionDef } from '../game/types';

type DeployableMission = Pick<
  MissionDef,
  'winType' | 'broodlord' | 'squad' | 'isTutorial' | 'marines'
>;

export interface DeploymentPlan {
  /** Composition à transmettre au moteur (`customLoadouts`). */
  loadouts: SquadLoadoutMap | null;
  /** Dotations du stock engagées (réservées par le serveur au lancement). */
  deployedKits: LoadoutId[];
  /** Emplacements armés par un prêt de mission (jamais facturés ni perdus). */
  lentCodes: string[];
  /** Emplacements repassés au Fulgurant faute de dotation. */
  downgradedCodes: string[];
}

/** Codes des emplacements réellement déployés pour cette mission. */
export function getActiveSlotCodes(mission?: Pick<MissionDef, 'marines'>): string[] {
  const limit =
    mission?.marines && mission.marines.length > 0 && mission.marines.length < SQUAD_SLOTS.length
      ? mission.marines.length
      : SQUAD_SLOTS.length;
  return SQUAD_SLOTS.slice(0, limit).map((s) => s.code);
}

/** Armes imposées par la mission, prêtées par le Chapitre pour le minimum requis. */
export function getMissionLentKits(mission: Pick<MissionDef, 'winType' | 'broodlord' | 'squad'>): KitStock {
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
 * - `stock === null` (mode sans économie serveur, tutoriel) : composition inchangée,
 *   aucune dotation engagée ;
 * - sinon chaque spécialiste consomme un prêt de mission ou une dotation du stock,
 *   et repasse au Fulgurant si aucune n'est disponible.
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

/** Dotations portées par les Terminators survivants (hors prêts de mission). */
export function survivingKitsOf(
  marines: readonly Pick<Marine, 'alive' | 'loadout' | 'code'>[],
  lentCodes: readonly string[] = [],
): LoadoutId[] {
  const lent = new Set(lentCodes);
  return marines
    .filter((m) => m.alive && !lent.has(m.code) && isConsumableKit(m.loadout))
    .map((m) => m.loadout as LoadoutId);
}
