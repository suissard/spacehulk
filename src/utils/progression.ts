import {
  PROGRESSION_SCHEMA_VERSION,
  PROGRESSION_STORAGE_KEY,
  clearProgressionStats,
  countCompletedContracts,
  createEmptyProgression,
  getClassicProgressKey,
  getCompletedLevelsCount,
  getCompletedTutorialsCount,
  getMissionProgressKey,
  getNextUncompletedMission,
  getProceduralProgressKey,
  getTutorialProgressKey,
  parseProgression,
  recordMissionVictory,
  type MissionCompletionRecord,
  type MissionKeyLike,
  type ProgressionData,
  type RecordVictoryParams,
} from '../domain/progression';

export {
  PROGRESSION_SCHEMA_VERSION,
  PROGRESSION_STORAGE_KEY,
  clearProgressionStats,
  countCompletedContracts,
  createEmptyProgression,
  getClassicProgressKey,
  getCompletedLevelsCount,
  getCompletedTutorialsCount,
  getMissionProgressKey,
  getNextUncompletedMission,
  getProceduralProgressKey,
  getTutorialProgressKey,
  parseProgression,
  recordMissionVictory,
  type MissionCompletionRecord,
  type MissionKeyLike,
  type ProgressionData,
  type RecordVictoryParams,
};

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

export interface ContractRecordRow {
  missionNumber: number;
  record: MissionCompletionRecord;
}

/**
 * Records des contrats procéduraux remplis, du plus récent au plus ancien
 * (onglet Carrière des Archives).
 */
export function listContractRecords(
  progression: ProgressionData,
  limit = Number.POSITIVE_INFINITY,
): ContractRecordRow[] {
  const rows: ContractRecordRow[] = [];
  for (const [key, record] of Object.entries(progression.completed)) {
    const match = /^proc:(\d+)$/.exec(key);
    if (!match) continue;
    if (record.completions <= 0 || record.bestTurns <= 0) continue;
    rows.push({ missionNumber: Number(match[1]), record });
  }
  rows.sort(
    (a, b) =>
      (Date.parse(b.record.lastCompletedAt) || 0) - (Date.parse(a.record.lastCompletedAt) || 0) ||
      b.missionNumber - a.missionNumber,
  );
  return rows.slice(0, limit);
}
