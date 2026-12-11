/**
 * Générateur procédural de contrats, découpé en modules :
 * - `difficulty` : bornes et profil de difficulté ;
 * - `naming` : objectif et titre de contrat ;
 * - `gridAnalysis` : analyses de grille (BFS, lignes droites, sas) ;
 * - `segments` : assemblage de tronçons (seul générateur des contrats du jeu) ;
 * - `validation` : invariants de jouabilité ;
 * - `fallback` : contrat de secours garanti.
 */
import { createRng, mixSeed } from '../rng';
import type { LoadoutId, MissionDef } from '../types';
import type { LevelBlueprint } from './blueprint';
import { computeDifficultyProfile, type GenerationOverrides } from './difficulty';
import { chooseWinType, type ProceduralWinType } from './naming';
import { generateSegmentMap } from './segments';

/** Version du générateur procédural (à incrémenter si la géométrie générée change). */
export const GENERATOR_VERSION = '1.0.0';

/** Type de contrat du numéro `n` (4 types de découverte sur 1..4, puis tirage pondéré par palier sur les 6 types). */
export function proceduralWinType(missionNumber: number): ProceduralWinType {
  const n = Math.max(1, Math.floor(missionNumber));
  return chooseWinType(n, createRng(mixSeed(n, 0x77a1)));
}

/**
 * Construit un contrat procédural complet avec son `LevelBlueprint` intermédiaire
 * (`getProceduralMission(n)` produit strictement la même `MissionDef`).
 */
export function buildProceduralMissionWithBlueprint(
  missionNumber: number,
  overrides?: GenerationOverrides,
): { mission: MissionDef; blueprint: LevelBlueprint; attempts: number; fallback: boolean } {
  const n = Math.max(1, Math.floor(missionNumber));
  const tier = computeDifficultyProfile(n).tier;
  const r = generateSegmentMap({
    seed: n,
    level: n,
    winType: proceduralWinType(n),
    profileOverrides: overrides,
  });
  const { generator: _generator, ...base } = r.mission;
  void _generator;
  const mission: MissionDef = {
    ...base,
    id: `proc-${n}`,
    code: `CONTRAT #${n}`,
    seed: n,
    missionNumber: n,
    isProcedural: true,
  };
  return {
    mission: withProceduralSquad(mission, n, tier),
    blueprint: r.blueprint,
    attempts: r.attempts,
    fallback: r.fallback,
  };
}

/**
 * Contrat procédural du jeu pour `missionNumber` (>= 1) : carte à tronçons de niveau `n`,
 * déterministe et validée (ou contrat de secours). Clé de progression et d'économie :
 * `proc:<n>`. `overrides` modifie le profil de génération (banc d'équilibrage).
 */
export function buildProceduralMissionDetailed(
  missionNumber: number,
  overrides?: GenerationOverrides,
): { mission: MissionDef; attempts: number; fallback: boolean } {
  const { mission, attempts, fallback } = buildProceduralMissionWithBlueprint(
    missionNumber,
    overrides,
  );
  return { mission, attempts, fallback };
}

export function buildProceduralMission(
  missionNumber: number,
  overrides?: GenerationOverrides,
): MissionDef {
  return buildProceduralMissionDetailed(missionNumber, overrides).mission;
}

/** Variantes d'équipement tournantes des emplacements G, D et N (déterministes par contrat). */
const PROCEDURAL_SQUADS: readonly Partial<Record<string, LoadoutId>>[] = [
  {},
  { D: 'DUAL_SHEARS' },
  { N: 'CEM_OPERATOR' },
  { D: 'RAM_SHIELD', N: 'CEM_OPERATOR' },
  { G: 'HEAVY_RIVETER', D: 'DUAL_SHEARS', N: 'RAM_SHIELD' },
];

/**
 * Équipe le contrat procédural (rotation des variantes) et active le Mycète-Mère
 * à partir du palier 3. Le Chalumeau Purgeur (emplacement Z) n'est jamais remplacé.
 */
export function withProceduralSquad(mission: MissionDef, n: number, tier: number): MissionDef {
  return {
    ...mission,
    squad: PROCEDURAL_SQUADS[(n - 1) % PROCEDURAL_SQUADS.length],
    myceliumMother: tier >= 3,
  };
}

export {
  ALL_PROCEDURAL_WIN_TYPES,
  WIN_TYPE_WEIGHTS_BY_TIER,
  chooseWinType,
  chooseWinTypeByTier,
  type ProceduralWinType,
} from './naming';
export {
  CORRIDOR_BOUNDS,
  DIFFICULTY_BOUNDS,
  ENEMY_ROSTER_WEIGHTS,
  MAP_BOUNDS,
  MAX_GEN_ATTEMPTS,
  PURGE_MULTI_SECTOR_PACING,
  SEGMENT_MAP_BOUNDS,
  GENERATION_OVERRIDE_BOUNDS,
  applyGenerationOverrides,
  computeDifficultyProfile,
  hasGenerationOverrides,
  resolveMissionReinforceBalance,
  resolvePurgeMultiSectorPoolCap,
  type DifficultyProfile,
  type GenerationOverrides,
  type MissionValidationResult,
  type PurgeMultiSectorPacingTier,
  type ResolvedReinforceBalance,
} from './difficulty';
export {
  REWARD_DETOUR_BOUNDS,
  computeCriticalPathDetours,
  hashBlueprint,
  makeBlueprintDoorEdge,
  selectBlueprintRewards,
  type BlueprintDoorEdge,
  type BlueprintDoorKind,
  type BlueprintReward,
  type LevelBlueprint,
} from './blueprint';
export {
  GameLevelAdapter,
  adaptBlueprintToMissionDef,
  type AdaptBlueprintOptions,
} from './adapter';
export { computeBfsDistances, findLongestUnbrokenRun, getDoorBounds } from './gridAnalysis';
export {
  MAX_LOCAL_REPAIRS,
  PA_OPT_MAX_RATIO,
  computeMissionOptimalAp,
  repairBlueprint,
  validateBlueprint,
  validateGeneratedMission,
  type BlueprintRepairResult,
  type MissionValidationOptions,
} from './validation';
export * from './segments';
