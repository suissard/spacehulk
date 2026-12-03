/**
 * Générateur procédural de contrats, découpé en modules :
 * - `difficulty` : bornes et profil de difficulté ;
 * - `naming` : objectif et titre de contrat ;
 * - `gridAnalysis` : analyses de grille (BFS, lignes droites, sas) ;
 * - `synthesis` : construction d'une carte candidate ;
 * - `validation` : invariants de jouabilité ;
 * - `fallback` : contrat de secours garanti.
 */
import { createRng, deriveSeed } from '../rng';
import type { LoadoutId, MissionDef } from '../types';
import { computeDifficultyProfile, MAX_GEN_ATTEMPTS } from './difficulty';
import { buildGuaranteedFallbackMission } from './fallback';
import { synthesizeCandidate } from './synthesis';
import { validateGeneratedMission } from './validation';

/**
 * Génère un contrat complet, déterministe et validé pour `seed = missionNumber` (>= 1).
 * Rejette et régénère avec une graine dérivée (jusqu'à MAX_GEN_ATTEMPTS) si une
 * invariante est violée.
 */
export function generateMission(missionNumber: number): MissionDef {
  const n = Math.max(1, Math.floor(missionNumber));
  const profile = computeDifficultyProfile(n);

  for (let attempt = 0; attempt < MAX_GEN_ATTEMPTS; attempt++) {
    const rng = createRng(deriveSeed(n, attempt));
    const candidate = synthesizeCandidate(n, profile, rng);
    const check = validateGeneratedMission(candidate, profile);
    if (check.valid) {
      return withProceduralSquad(candidate, n, profile.tier);
    }
  }

  return withProceduralSquad(buildGuaranteedFallbackMission(n, profile), n, profile.tier);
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
  CORRIDOR_BOUNDS,
  DIFFICULTY_BOUNDS,
  MAP_BOUNDS,
  MAX_GEN_ATTEMPTS,
  computeDifficultyProfile,
  type DifficultyProfile,
  type MissionValidationResult,
} from './difficulty';
export { computeBfsDistances, findLongestUnbrokenRun, getDoorBounds } from './gridAnalysis';
export { validateGeneratedMission, type MissionValidationOptions } from './validation';
export * from './segments';
