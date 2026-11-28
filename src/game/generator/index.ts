/**
 * Générateur procédural de missions, découpé en modules :
 * - `difficulty` : bornes et profil de difficulté ;
 * - `naming` : objectif et titre de mission ;
 * - `gridAnalysis` : analyses de grille (BFS, lignes droites, portes) ;
 * - `synthesis` : construction d'une carte candidate ;
 * - `validation` : invariants de jouabilité ;
 * - `fallback` : mission de secours garantie.
 */
import { createRng, deriveSeed } from '../rng';
import type { LoadoutId, MissionDef } from '../types';
import { computeDifficultyProfile, MAX_GEN_ATTEMPTS } from './difficulty';
import { buildGuaranteedFallbackMission } from './fallback';
import { synthesizeCandidate } from './synthesis';
import { validateGeneratedMission } from './validation';

/**
 * Génère une mission complète, déterministe et validée pour `seed = missionNumber` (>= 1).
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

/** Variantes d'équipement tournantes des emplacements G, D et N (déterministes par mission). */
const PROCEDURAL_SQUADS: readonly Partial<Record<string, LoadoutId>>[] = [
  {},
  { D: 'LIGHTNING_CLAWS' },
  { N: 'LIBRARIAN' },
  { D: 'THUNDER_HAMMER', N: 'LIBRARIAN' },
  { G: 'STORM_BOLTER', D: 'LIGHTNING_CLAWS', N: 'THUNDER_HAMMER' },
];

/**
 * Équipe la mission procédurale (rotation des variantes) et active le Genestealer Alpha
 * à partir du palier 3. Le Lance-Flammes (emplacement Z) n'est jamais remplacé.
 */
export function withProceduralSquad(mission: MissionDef, n: number, tier: number): MissionDef {
  return {
    ...mission,
    squad: PROCEDURAL_SQUADS[(n - 1) % PROCEDURAL_SQUADS.length],
    broodlord: tier >= 3,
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
export { validateGeneratedMission } from './validation';
