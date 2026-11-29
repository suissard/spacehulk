import type { MissionDef } from '../game/types';

export const PROGRESSION_STORAGE_KEY = 'spacehulk_progression_v1';
export const PROGRESSION_SCHEMA_VERSION = 1 as const;

export interface MissionCompletionRecord {
  missionKey: string;
  missionNumber?: number;
  bestTurns: number;
  bestKills: number;
  bestMarinesAlive: number;
  completions: number;
  lastCompletedAt: string;
}

export interface ProgressionData {
  version: typeof PROGRESSION_SCHEMA_VERSION;
  completed: Record<string, MissionCompletionRecord>;
}

export interface RecordVictoryParams {
  missionKey: string;
  missionNumber?: number;
  turns: number;
  kills: number;
  marinesAlive: number;
  completedAt?: string;
}

export function createEmptyProgression(): ProgressionData {
  return {
    version: PROGRESSION_SCHEMA_VERSION,
    completed: {},
  };
}

export function getMissionProgressKey(
  mission: Pick<MissionDef, 'id' | 'isProcedural' | 'isTutorial' | 'missionNumber'>,
): string {
  if (mission.isTutorial) {
    return `tuto:${mission.id}`;
  }
  if (mission.isProcedural && typeof mission.missionNumber === 'number') {
    return `proc:${mission.missionNumber}`;
  }
  return `classic:${mission.id}`;
}

export function getTutorialProgressKey(tutorialId: string): string {
  return `tuto:${tutorialId}`;
}

export function getProceduralProgressKey(missionNumber: number): string {
  return `proc:${Math.max(1, Math.floor(missionNumber))}`;
}

export function getClassicProgressKey(missionId: string): string {
  return `classic:${missionId}`;
}

/** Nombre de niveaux uniques réussis hors chapitres de tutoriel (classiques + procédurales). */
export function getCompletedLevelsCount(data: ProgressionData): number {
  let count = 0;
  for (const key of Object.keys(data.completed)) {
    if (!key.startsWith('tuto:')) count += 1;
  }
  return count;
}

/** Nombre de chapitres de tutoriel uniques réussis. */
export function getCompletedTutorialsCount(data: ProgressionData): number {
  let count = 0;
  for (const key of Object.keys(data.completed)) {
    if (key.startsWith('tuto:')) count += 1;
  }
  return count;
}

function isFiniteNonNegInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

/**
 * Parse et assainit une chaîne JSON de progression versionnée.
 * En cas d'absence, corruption, format invalide ou version inconnue,
 * repart proprement sur une progression vide sans jamais lever d'exception.
 */
export function parseProgression(raw: string | null): ProgressionData {
  if (!raw || typeof raw !== 'string') {
    return createEmptyProgression();
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createEmptyProgression();
    }
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== PROGRESSION_SCHEMA_VERSION) {
      return createEmptyProgression();
    }
    if (!obj.completed || typeof obj.completed !== 'object' || Array.isArray(obj.completed)) {
      return createEmptyProgression();
    }

    const completed: Record<string, MissionCompletionRecord> = {};
    for (const [key, entry] of Object.entries(obj.completed as Record<string, unknown>)) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const rec = entry as Record<string, unknown>;
      if (
        typeof rec.missionKey !== 'string' ||
        !isFiniteNonNegInt(rec.bestTurns) ||
        !isFiniteNonNegInt(rec.bestKills) ||
        !isFiniteNonNegInt(rec.bestMarinesAlive) ||
        !isFiniteNonNegInt(rec.completions) ||
        typeof rec.lastCompletedAt !== 'string'
      ) {
        continue;
      }
      completed[key] = {
        missionKey: rec.missionKey,
        missionNumber: isFiniteNonNegInt(rec.missionNumber)
          ? Math.floor(rec.missionNumber)
          : undefined,
        bestTurns: Math.max(1, Math.floor(rec.bestTurns)),
        bestKills: Math.floor(rec.bestKills),
        bestMarinesAlive: Math.min(5, Math.floor(rec.bestMarinesAlive)),
        completions: Math.max(1, Math.floor(rec.completions)),
        lastCompletedAt: rec.lastCompletedAt,
      };
    }

    return {
      version: PROGRESSION_SCHEMA_VERSION,
      completed,
    };
  } catch {
    return createEmptyProgression();
  }
}

function getDefaultStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadProgression(
  storage: Pick<Storage, 'getItem'> | null | undefined = getDefaultStorage(),
): ProgressionData {
  if (!storage) return createEmptyProgression();
  try {
    return parseProgression(storage.getItem(PROGRESSION_STORAGE_KEY));
  } catch {
    return createEmptyProgression();
  }
}

export function saveProgression(
  data: ProgressionData,
  storage: Pick<Storage, 'setItem'> | null | undefined = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    const serialized = JSON.stringify({
      version: PROGRESSION_SCHEMA_VERSION,
      completed: data.completed,
    });
    storage.setItem(PROGRESSION_STORAGE_KEY, serialized);
    return true;
  } catch {
    // QuotaExceededError, navigation privée ou stockage indisponible : échec silencieux sans crash
    return false;
  }
}

export function recordMissionVictory(
  data: ProgressionData,
  params: RecordVictoryParams,
): ProgressionData {
  const prev = data.completed[params.missionKey];
  const turns = Math.max(1, Math.floor(params.turns));
  const kills = Math.max(0, Math.floor(params.kills));
  const marinesAlive = Math.max(0, Math.min(5, Math.floor(params.marinesAlive)));
  const completedAt = params.completedAt ?? new Date().toISOString();

  const nextRecord: MissionCompletionRecord = prev
    ? {
        missionKey: params.missionKey,
        missionNumber: params.missionNumber ?? prev.missionNumber,
        bestTurns: Math.min(prev.bestTurns, turns),
        bestKills: Math.max(prev.bestKills, kills),
        bestMarinesAlive: Math.max(prev.bestMarinesAlive, marinesAlive),
        completions: prev.completions + 1,
        lastCompletedAt: completedAt,
      }
    : {
        missionKey: params.missionKey,
        missionNumber: params.missionNumber,
        bestTurns: turns,
        bestKills: kills,
        bestMarinesAlive: marinesAlive,
        completions: 1,
        lastCompletedAt: completedAt,
      };

  return {
    version: PROGRESSION_SCHEMA_VERSION,
    completed: {
      ...data.completed,
      [params.missionKey]: nextRecord,
    },
  };
}

export function formatCompletionDate(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return '';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(parsed));
  } catch {
    return iso.slice(0, 10);
  }
}

/**
 * Retourne le plus petit numéro de mission procédurale (>= 1) non présent dans `progression.completed`.
 * Ignore les missions classiques (`classic:*`).
 */
export function getNextUncompletedMission(progression: ProgressionData): number {
  let n = 1;
  while (progression.completed[getProceduralProgressKey(n)]) {
    n += 1;
  }
  return n;
}

export interface ProceduralDropdownOption {
  missionNumber: number;
  completed: boolean;
  isNextUncompleted: boolean;
}

/**
 * Construit la liste triée (ordre croissant, sans doublon) des options du menu déroulant
 * des missions procédurales : inclut les missions de base, toutes les missions déjà réussies,
 * la prochaine non terminée, et l'éventuelle mission actuellement sélectionnée.
 */
export function buildProceduralMissionDropdownOptions(
  progression: ProgressionData,
  currentSelected?: number,
  minBaseCount = 10,
): ProceduralDropdownOption[] {
  const nextUncompleted = getNextUncompletedMission(progression);
  const numbers = new Set<number>();

  const baseMax = Math.max(minBaseCount, nextUncompleted);
  for (let n = 1; n <= baseMax; n++) {
    numbers.add(n);
  }

  for (const [key, rec] of Object.entries(progression.completed)) {
    if (!key.startsWith('proc:')) continue;
    const parsed = rec.missionNumber ?? Number.parseInt(key.slice(5), 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      numbers.add(Math.floor(parsed));
    }
  }

  if (
    currentSelected !== undefined &&
    Number.isFinite(currentSelected) &&
    currentSelected >= 1
  ) {
    numbers.add(Math.floor(currentSelected));
  }

  return Array.from(numbers)
    .sort((a, b) => a - b)
    .map((missionNumber) => ({
      missionNumber,
      completed: Boolean(progression.completed[getProceduralProgressKey(missionNumber)]),
      isNextUncompleted: missionNumber === nextUncompleted,
    }));
}
