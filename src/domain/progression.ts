/**
 * Module de domaine pur : modèle et fonctions pures de progression (aucun accès localStorage).
 */
export const PROGRESSION_STORAGE_KEY = 'terranullius_progression_v1';
export const PROGRESSION_SCHEMA_VERSION = 1 as const;

export interface MissionCompletionRecord {
  missionKey: string;
  missionNumber?: number;
  bestTurns: number;
  bestKills: number;
  bestSalvagersAlive: number;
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
  salvagersAlive: number;
  completedAt?: string;
}

export interface MissionKeyLike {
  id: string;
  isProcedural?: boolean;
  isTutorial?: boolean;
  missionNumber?: number;
}

export function createEmptyProgression(): ProgressionData {
  return {
    version: PROGRESSION_SCHEMA_VERSION,
    completed: {},
  };
}

export function getMissionProgressKey(mission: MissionKeyLike): string {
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

/** Compte les contrats validés hors tutoriels (`tuto:*`), partagé client ⇄ serveur (A3). */
export function countCompletedContracts(keys: readonly string[]): number {
  let count = 0;
  for (const key of keys) {
    if (!key.startsWith('tuto:')) count += 1;
  }
  return count;
}

export function getCompletedLevelsCount(data: ProgressionData): number {
  return countCompletedContracts(Object.keys(data.completed));
}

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
      const rawAlive = isFiniteNonNegInt(rec.bestSalvagersAlive) ? rec.bestSalvagersAlive : null;
      if (
        typeof rec.missionKey !== 'string' ||
        !isFiniteNonNegInt(rec.bestTurns) ||
        !isFiniteNonNegInt(rec.bestKills) ||
        rawAlive === null ||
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
        bestTurns: Math.floor(rec.bestTurns),
        bestKills: Math.floor(rec.bestKills),
        bestSalvagersAlive: Math.min(5, Math.floor(rawAlive)),
        completions: Math.floor(rec.completions),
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

export function recordMissionVictory(
  data: ProgressionData,
  params: RecordVictoryParams,
): ProgressionData {
  const prev = data.completed[params.missionKey];
  const turns = Math.max(1, Math.floor(params.turns));
  const kills = Math.max(0, Math.floor(params.kills));
  const salvagersAlive = Math.max(0, Math.min(5, Math.floor(params.salvagersAlive)));
  const completedAt = params.completedAt ?? new Date().toISOString();

  const hasExistingRecord = Boolean(prev && prev.completions > 0 && prev.bestTurns > 0);
  const nextRecord: MissionCompletionRecord = hasExistingRecord && prev
    ? {
        missionKey: params.missionKey,
        missionNumber: params.missionNumber ?? prev.missionNumber,
        bestTurns: Math.min(prev.bestTurns, turns),
        bestKills: Math.max(prev.bestKills, kills),
        bestSalvagersAlive: Math.max(prev.bestSalvagersAlive, salvagersAlive),
        completions: prev.completions + 1,
        lastCompletedAt: completedAt,
      }
    : {
        missionKey: params.missionKey,
        missionNumber: params.missionNumber ?? prev?.missionNumber,
        bestTurns: turns,
        bestKills: kills,
        bestSalvagersAlive: salvagersAlive,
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

/**
 * Efface uniquement les compteurs de parties et records dans la progression
 * tout en conservant les clés complétées (jalons et déblocages intacts).
 */
export function clearProgressionStats(data: ProgressionData): ProgressionData {
  const completed: Record<string, MissionCompletionRecord> = {};
  for (const [key, rec] of Object.entries(data.completed)) {
    completed[key] = {
      missionKey: rec.missionKey,
      missionNumber: rec.missionNumber,
      bestTurns: 0,
      bestKills: 0,
      bestSalvagersAlive: 0,
      completions: 0,
      lastCompletedAt: '',
    };
  }
  return {
    version: PROGRESSION_SCHEMA_VERSION,
    completed,
  };
}

export function getNextUncompletedMission(progression: ProgressionData): number {
  let n = 1;
  while (progression.completed[getProceduralProgressKey(n)]) {
    n += 1;
  }
  return n;
}
