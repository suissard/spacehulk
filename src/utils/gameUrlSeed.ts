import {
  computeDifficultyProfile,
  generateSegmentMap,
  withProceduralSquad,
} from '../game/generator';
import { formatSeedLabel, getProceduralMission } from '../game/missions';
import type { MissionDef, WinType } from '../game/types';

export interface UrlSeedParams {
  seed: number;
  level: number;
  winType?: Exclude<WinType, 'REACH_EXIT'>;
  isExtractionAtEntry?: boolean;
  /** Vrai si la requête correspond au contrat procédural standard (`getProceduralMission(seed)`). */
  useCampaignContract: boolean;
}

const WIN_TYPE_ALIASES: Readonly<
  Record<string, { winType: Exclude<WinType, 'REACH_EXIT'>; defaultAtEntry: boolean }>
> = {
  RETRIEVAL: { winType: 'BOX_RETRIEVAL', defaultAtEntry: false },
  BOX_RETRIEVAL: { winType: 'BOX_RETRIEVAL', defaultAtEntry: true },
  PURGE: { winType: 'PURGE_ROOM', defaultAtEntry: false },
  PURGE_ROOM: { winType: 'PURGE_ROOM', defaultAtEntry: true },
  ELIMINATION: { winType: 'KILL_COUNT', defaultAtEntry: false },
  KILL_COUNT: { winType: 'KILL_COUNT', defaultAtEntry: true },
  DEFEND: { winType: 'DEFEND', defaultAtEntry: false },
  SURVIVE_TURNS: { winType: 'SURVIVE_TURNS', defaultAtEntry: true },
  ASSASSINATION: { winType: 'ASSASSINATION', defaultAtEntry: true },
  ASSASSINAT: { winType: 'ASSASSINATION', defaultAtEntry: true },
  SECURE: { winType: 'SECURE', defaultAtEntry: true },
  SECURISATION: { winType: 'SECURE', defaultAtEntry: true },
};

function parsePositiveInt(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 0x7fffffff) return null;
  return parsed;
}

/**
 * Analyse les paramètres d'URL sur `/jeu` (`?seed=42&type=RETRIEVAL&extraction=distant&level=6`).
 * Retourne `null` lorsque `seed` est absent ou invalide afin de laisser le flux normal intact.
 */
export function parseGameSeedParams(search: string): UrlSeedParams | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const seed = parsePositiveInt(params.get('seed'));
  if (seed === null) return null;

  const typeKey = params.get('type')?.trim().toUpperCase();
  const alias = typeKey ? WIN_TYPE_ALIASES[typeKey] : undefined;

  const extRaw = (params.get('extraction') ?? params.get('isExtractionAtEntry'))
    ?.trim()
    .toLowerCase();
  let isExtractionAtEntry: boolean | undefined = alias?.defaultAtEntry;
  if (extRaw === 'distant' || extRaw === 'false' || extRaw === '0') {
    isExtractionAtEntry = false;
  } else if (extRaw === 'entry' || extRaw === 'true' || extRaw === '1') {
    isExtractionAtEntry = true;
  }

  const levelParam = parsePositiveInt(params.get('level'));
  const level = levelParam ?? seed;
  const useCampaignContract =
    !alias && isExtractionAtEntry === undefined && levelParam === null;

  return {
    seed,
    level,
    ...(alias ? { winType: alias.winType } : {}),
    ...(isExtractionAtEntry !== undefined ? { isExtractionAtEntry } : {}),
    useCampaignContract,
  };
}

/**
 * Construit de façon déterministe le contrat correspondant aux paramètres d'URL `/jeu?seed=...`.
 */
export function resolveUrlSeedMission(params: UrlSeedParams): {
  missionIndex: number;
  mission: MissionDef;
} {
  if (params.useCampaignContract) {
    return {
      missionIndex: params.seed - 1,
      mission: getProceduralMission(params.seed),
    };
  }
  const tier = computeDifficultyProfile(params.level).tier;
  const generated = generateSegmentMap({
    seed: params.seed,
    level: params.level,
    ...(params.winType ? { winType: params.winType } : {}),
    isExtractionAtEntry: params.isExtractionAtEntry ?? true,
  });
  const mission = withProceduralSquad(
    {
      ...generated.mission,
      id: `url-${params.seed}-${params.level}-${generated.mission.winType}-${generated.mission.isExtractionAtEntry === false ? 'ext' : 'ent'}`,
      code: formatSeedLabel(params.seed),
      seed: params.seed,
      missionNumber: params.seed,
    },
    params.seed,
    tier,
  );
  return {
    missionIndex: params.seed - 1,
    mission,
  };
}
