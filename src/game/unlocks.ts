import type { LoadoutId } from './types';
import {
  getCompletedLevelsCount,
  getTutorialProgressKey,
  type ProgressionData,
} from '../domain/progression';

export interface RoleUnlockRule {
  loadoutId: LoadoutId;
  /** Nombre minimal de contrats réussis (hors chantier d'instruction) pour débloquer ce rôle. */
  minLevelsCompleted: number;
  /** Module d'instruction dont la réussite débloque également ce rôle (ex. `tuto4` -> Chalumeau). */
  altTutorialId?: string;
  /** Résumé court affiché sur le badge verrouillé. */
  shortRequirement: string;
}

/**
 * Calendrier progressif de certification des équipements de Ferrailleur :
 * - Départ (0 contrat) : Ferrailleur (Rivetier) + Chef d'équipe
 * - Fin du Chantier IV ou 1 contrat réussi : Opérateur Thermique (aussi prêté d'office sur PURGE_ROOM)
 * - Puis 1 qualification débloquée tous les 1 à 2 contrats réussis jusqu'à l'Opérateur CEM ;
 * - Arsenal expérimental : de 2 à 14 contrats réussis (voir `weapons.ts`).
 */
export const ROLE_UNLOCK_SCHEDULE: readonly RoleUnlockRule[] = [
  {
    loadoutId: 'HEAVY_RIVETER',
    minLevelsCompleted: 0,
    shortRequirement: 'Départ',
  },
  {
    loadoutId: 'FOREMAN_CUTTER',
    minLevelsCompleted: 0,
    shortRequirement: 'Départ',
  },
  {
    loadoutId: 'TORCH_PURGER',
    minLevelsCompleted: 1,
    altTutorialId: 'tuto4',
    shortRequirement: 'Tuto IV ou 1 niv.',
  },
  {
    loadoutId: 'BREACH_SAW',
    minLevelsCompleted: 2,
    shortRequirement: '2 niv.',
  },
  {
    loadoutId: 'ROTARY_AUTOCANNON',
    minLevelsCompleted: 3,
    shortRequirement: '3 niv.',
  },
  {
    loadoutId: 'DUAL_SHEARS',
    minLevelsCompleted: 5,
    shortRequirement: '5 niv.',
  },
  {
    loadoutId: 'RAM_SHIELD',
    minLevelsCompleted: 7,
    shortRequirement: '7 niv.',
  },
  {
    loadoutId: 'CEM_OPERATOR',
    minLevelsCompleted: 9,
    shortRequirement: '9 niv.',
  },
  {
    loadoutId: 'PULSE_CARBINE',
    minLevelsCompleted: 2,
    shortRequirement: '2 niv.',
  },
  {
    loadoutId: 'ARC_PROJECTOR',
    minLevelsCompleted: 4,
    shortRequirement: '4 niv.',
  },
  {
    loadoutId: 'CRYO_FLECHETTE',
    minLevelsCompleted: 4,
    shortRequirement: '4 niv.',
  },
  {
    loadoutId: 'COHERENT_BEAM',
    minLevelsCompleted: 6,
    shortRequirement: '6 niv.',
  },
  {
    loadoutId: 'SONIC_CANNON',
    minLevelsCompleted: 6,
    shortRequirement: '6 niv.',
  },
  {
    loadoutId: 'HELIO_PLASMA',
    minLevelsCompleted: 8,
    shortRequirement: '8 niv.',
  },
  {
    loadoutId: 'THERMAL_LANCE',
    minLevelsCompleted: 8,
    shortRequirement: '8 niv.',
  },
  {
    loadoutId: 'SWARM_MISSILES',
    minLevelsCompleted: 10,
    shortRequirement: '10 niv.',
  },
  {
    loadoutId: 'MAG_RAIL',
    minLevelsCompleted: 12,
    shortRequirement: '12 niv.',
  },
  {
    loadoutId: 'GRAVITY_LANCE',
    minLevelsCompleted: 14,
    shortRequirement: '14 niv.',
  },
];

const RULE_BY_LOADOUT: Readonly<Record<LoadoutId, RoleUnlockRule>> = Object.fromEntries(
  ROLE_UNLOCK_SCHEDULE.map((r) => [r.loadoutId, r]),
) as Record<LoadoutId, RoleUnlockRule>;

export function getRoleUnlockRule(loadoutId: LoadoutId): RoleUnlockRule {
  return RULE_BY_LOADOUT[loadoutId];
}

function toPurchasedSet(
  purchasedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): ReadonlySet<LoadoutId> | null {
  if (!purchasedLoadouts) return null;
  return purchasedLoadouts instanceof Set ? purchasedLoadouts : new Set(purchasedLoadouts);
}

export function isLoadoutUnlocked(
  loadoutId: LoadoutId,
  progression: ProgressionData,
  purchasedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): boolean {
  const rule = RULE_BY_LOADOUT[loadoutId];
  if (!rule) return true;
  if (rule.minLevelsCompleted <= 0) return true;
  const purchased = toPurchasedSet(purchasedLoadouts);
  if (purchased?.has(loadoutId)) {
    return true;
  }
  if (
    rule.altTutorialId &&
    Boolean(progression.completed[getTutorialProgressKey(rule.altTutorialId)])
  ) {
    return true;
  }
  return getCompletedLevelsCount(progression) >= rule.minLevelsCompleted;
}

export function getUnlockedLoadouts(
  progression: ProgressionData,
  purchasedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): Set<LoadoutId> {
  const set = new Set<LoadoutId>();
  for (const rule of ROLE_UNLOCK_SCHEDULE) {
    if (isLoadoutUnlocked(rule.loadoutId, progression, purchasedLoadouts)) {
      set.add(rule.loadoutId);
    }
  }
  return set;
}

export function getUnlockedLoadoutList(
  progression: ProgressionData,
  purchasedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): LoadoutId[] {
  return ROLE_UNLOCK_SCHEDULE.filter((r) =>
    isLoadoutUnlocked(r.loadoutId, progression, purchasedLoadouts),
  ).map((r) => r.loadoutId);
}

export interface NextUnlockInfo {
  loadoutId: LoadoutId;
  levelsCompleted: number;
  targetLevels: number;
  remainingLevels: number;
  altTutorialId?: string;
}

/** Prochain rôle verrouillé dans l'ordre de progression, ou `null` si tout est débloqué. */
export function getNextRoleUnlock(
  progression: ProgressionData,
  purchasedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): NextUnlockInfo | null {
  const levelsCompleted = getCompletedLevelsCount(progression);
  for (const rule of ROLE_UNLOCK_SCHEDULE) {
    if (!isLoadoutUnlocked(rule.loadoutId, progression, purchasedLoadouts)) {
      return {
        loadoutId: rule.loadoutId,
        levelsCompleted,
        targetLevels: rule.minLevelsCompleted,
        remainingLevels: Math.max(1, rule.minLevelsCompleted - levelsCompleted),
        altTutorialId: rule.altTutorialId,
      };
    }
  }
  return null;
}

/** Retourne les rôles nouvellement débloqués entre deux états de progression (ex. après un contrat). */
export function getNewlyUnlockedLoadouts(
  before: ProgressionData,
  after: ProgressionData,
  purchasedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): LoadoutId[] {
  const unlockedBefore = getUnlockedLoadouts(before, purchasedLoadouts);
  const newly: LoadoutId[] = [];
  for (const rule of ROLE_UNLOCK_SCHEDULE) {
    if (
      !unlockedBefore.has(rule.loadoutId) &&
      isLoadoutUnlocked(rule.loadoutId, after, purchasedLoadouts)
    ) {
      newly.push(rule.loadoutId);
    }
  }
  return newly;
}

/** Texte explicatif détaillé pour l'UI lorsqu'un rôle est verrouillé. */
export function describeLoadoutUnlockRequirement(
  loadoutId: LoadoutId,
  progression: ProgressionData,
  purchasedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): string {
  const rule = RULE_BY_LOADOUT[loadoutId];
  if (!rule || rule.minLevelsCompleted <= 0) return 'Disponible dès le début.';
  if (toPurchasedSet(purchasedLoadouts)?.has(loadoutId)) {
    return 'Acquis au comptoir.';
  }
  const done = getCompletedLevelsCount(progression);
  if (rule.altTutorialId) {
    return `Débloqué en terminant le Chantier IV, après ${rule.minLevelsCompleted} contrat réussi (${done}/${rule.minLevelsCompleted}), ou au comptoir.`;
  }
  return `Débloqué après ${rule.minLevelsCompleted} contrats réussis hors chantier (${done}/${rule.minLevelsCompleted}), ou au comptoir.`;
}
