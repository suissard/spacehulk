import type { LoadoutId } from './types';
import {
  getCompletedLevelsCount,
  getTutorialProgressKey,
  type ProgressionData,
} from '../domain/progression';

export interface RoleUnlockRule {
  loadoutId: LoadoutId;
  /** Nombre minimal de missions réussies (hors tutoriel) pour débloquer ce rôle. */
  minLevelsCompleted: number;
  /** Chapitre de tutoriel dont la réussite débloque également ce rôle (ex. `tuto4` -> Flamme). */
  altTutorialId?: string;
  /** Résumé court affiché sur le badge verrouillé. */
  shortRequirement: string;
}

/**
 * Calendrier progressif de déblocage des 8 rôles de Terminator :
 * - Départ (0 victoire) : Tactique (Fulgurant) + Sergent
 * - Fin du Tutoriel IV ou 1 mission réussie : Spécialiste Flamme (aussi prêté d'office sur PURGE_ROOM)
 * - Puis 1 rôle débloqué toutes les 1 à 2 missions réussies jusqu'à l'Archiviste.
 */
export const ROLE_UNLOCK_SCHEDULE: readonly RoleUnlockRule[] = [
  {
    loadoutId: 'STORM_BOLTER',
    minLevelsCompleted: 0,
    shortRequirement: 'Départ',
  },
  {
    loadoutId: 'SERGEANT_SWORD',
    minLevelsCompleted: 0,
    shortRequirement: 'Départ',
  },
  {
    loadoutId: 'HEAVY_FLAMER',
    minLevelsCompleted: 1,
    altTutorialId: 'tuto4',
    shortRequirement: 'Tuto IV ou 1 niv.',
  },
  {
    loadoutId: 'CHAINFIST',
    minLevelsCompleted: 2,
    shortRequirement: '2 niv.',
  },
  {
    loadoutId: 'ASSAULT_CANNON',
    minLevelsCompleted: 3,
    shortRequirement: '3 niv.',
  },
  {
    loadoutId: 'LIGHTNING_CLAWS',
    minLevelsCompleted: 5,
    shortRequirement: '5 niv.',
  },
  {
    loadoutId: 'THUNDER_HAMMER',
    minLevelsCompleted: 7,
    shortRequirement: '7 niv.',
  },
  {
    loadoutId: 'LIBRARIAN',
    minLevelsCompleted: 9,
    shortRequirement: '9 niv.',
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

/** Retourne les rôles nouvellement débloqués entre deux états de progression (ex. après une victoire). */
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
    return 'Acquis en boutique.';
  }
  const done = getCompletedLevelsCount(progression);
  if (rule.altTutorialId) {
    return `Débloqué en terminant le Tutoriel IV, après ${rule.minLevelsCompleted} niveau réussi (${done}/${rule.minLevelsCompleted}), ou en boutique.`;
  }
  return `Débloqué après ${rule.minLevelsCompleted} niveaux réussis hors tutoriel (${done}/${rule.minLevelsCompleted}), ou en boutique.`;
}
