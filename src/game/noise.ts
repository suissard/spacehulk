/**
 * Modèle de bruit, jauge qualitative et courbe d'apparition en cloche.
 * Module pur, déterministe et sans effet de bord.
 *
 * Le système de vivier global (`creaturePool`) est retiré : les renforts restent pilotés par
 * la courbe acoustique et la cadence par tour (`reinforcePerTurn`). Les types et utilitaires
 * historiques liés au vivier sont conservés neutralisés pour la compatibilité des sauvegardes.
 */
import { DEFAULT_ENEMY_PRESET_ID, MOTHER_ENEMY_PRESET_ID } from './enemyProfile';
import { ENEMY_ROSTER_WEIGHTS } from './generator/difficulty';
import type {
  ArmorId,
  CreaturePoolSpec,
  CreaturePoolState,
  GameState,
  MissionDef,
  NoiseTierId,
  RangedWeapon,
} from './types';
import { getWeaponDef } from './weapons';

export const NOISE_MIN = 0;
export const NOISE_MAX = 100;
export const NOISE_DECAY_PER_TURN = 15;

export interface NoiseTierInfo {
  id: NoiseTierId;
  label: 'Calme' | 'Bruyant' | 'Assourdissant';
  min: number;
  max: number;
}

export const NOISE_TIERS: readonly NoiseTierInfo[] = [
  { id: 'CALM', label: 'Calme', min: 0, max: 29 },
  { id: 'NOISY', label: 'Bruyant', min: 30, max: 69 },
  { id: 'DEAFENING', label: 'Assourdissant', min: 70, max: 100 },
] as const;

export const NOISE_EMISSIONS = {
  stepStandard: 1,
  stepHeavy: 2,
  sprintBonus: 2,
  sprintMinSteps: 3,
  doorToggle: 2,
  doorWeld: 10,
  sealSpawn: 10,
  doorBashHit: 6,
  doorBreach: 14,
  doorBreachSaw: 10,
  doorBreakBySpored: 16,
  doorShotDestroyedBonus: 10,
  shotStandard: 8,
  shotArea: 12,
  shotAutocannon: 14,
  shotHeavy: 18,
  cemSurgeSingle: 12,
  cemSurgeSection: 18,
  explosion: 28,
} as const;

export interface NoiseSpawnParams {
  /** Niveau de bruit où la courbe en cloche atteint son maximum. */
  peakNoise: number;
  /** Largeur (écart-type) de la cloche en unités de bruit. */
  sigma: number;
  /** Taux de base à bruit nul lorsque le vivier est plein. */
  baseRate: number;
  /** Taux maximal au pic de bruit lorsque le vivier est plein. */
  peakRate: number;
  /** Exposant appliqué au ratio d'épuisement du vivier (`remaining / total`). */
  depletionExponent: number;
}

export const NOISE_SPAWN_PARAMS: Readonly<NoiseSpawnParams> = {
  peakNoise: 55,
  sigma: 26,
  baseRate: 0.15,
  peakRate: 0.95,
  depletionExponent: 0.5,
};

/** Borne strictement le niveau de bruit dans `[0, 100]` (protège contre NaN / ±Infinity). */
export function clampNoise(value: number): number {
  if (!Number.isFinite(value)) return NOISE_MIN;
  return Math.max(NOISE_MIN, Math.min(NOISE_MAX, Math.round(value)));
}

/** Ajoute `delta` unités de bruit à l'état de mission, bornées dans `[0, 100]`. */
export function addNoise(state: GameState, delta: number): GameState {
  if (!Number.isFinite(delta) || delta <= 0) return state;
  const nextNoise = clampNoise((state.noise ?? NOISE_MIN) + delta);
  if (nextNoise === state.noise) return state;
  return { ...state, noise: nextNoise };
}

/** Applique la décroissance par tour au niveau de bruit, bornée dans `[0, 100]`. */
export function decayNoise(noise: number, decay: number = NOISE_DECAY_PER_TURN): number {
  const safeDecay = Number.isFinite(decay) ? Math.max(0, decay) : NOISE_DECAY_PER_TURN;
  return clampNoise(clampNoise(noise) - safeDecay);
}

/** Retourne le palier qualitatif (`Calme` / `Bruyant` / `Assourdissant`) pour un niveau de bruit. */
export function getNoiseTier(noise: number): NoiseTierInfo {
  const clamped = clampNoise(noise);
  for (const tier of NOISE_TIERS) {
    if (clamped >= tier.min && clamped <= tier.max) return tier;
  }
  return NOISE_TIERS[NOISE_TIERS.length - 1];
}

/** Bruit d'un pas de Ferrailleur selon la masse de son armure. */
export function getStepNoise(armor: ArmorId | undefined): number {
  return armor === 'HEAVY' || armor === 'SUPER_HEAVY'
    ? NOISE_EMISSIONS.stepHeavy
    : NOISE_EMISSIONS.stepStandard;
}

/** Bruit généré par un tir selon l'arme utilisée. */
export function getWeaponShotNoise(weapon: RangedWeapon | undefined): number {
  const def = getWeaponDef(weapon);
  if (!def) return 0;
  if (def.id === 'SONIC_CANNON' || def.special === 'BLAST') return NOISE_EMISSIONS.shotHeavy;
  if (def.id === 'ROTARY_AUTOCANNON') return NOISE_EMISSIONS.shotAutocannon;
  if (def.mode === 'AREA') return NOISE_EMISSIONS.shotArea;
  return NOISE_EMISSIONS.shotStandard;
}

/** Facteur purement acoustique de la courbe en cloche dans `[baseRate, peakRate]`. */
export function computeBellCurveFactor(
  noise: number,
  params: NoiseSpawnParams = NOISE_SPAWN_PARAMS,
): number {
  const n = clampNoise(noise);
  const sigma = Math.max(1, params.sigma);
  const exponent = -((n - params.peakNoise) ** 2) / (2 * sigma * sigma);
  const gaussian = Math.exp(exponent);
  const raw = params.baseRate + (params.peakRate - params.baseRate) * gaussian;
  return Math.max(0, Math.min(1, raw));
}

/**
 * @deprecated Le système de vivier est retiré : ce facteur est neutralisé et vaut toujours `1`.
 */
export function computePoolDepletionFactor(
  _remaining: number,
  _total: number,
  _exponent: number = NOISE_SPAWN_PARAMS.depletionExponent,
): number {
  void _remaining;
  void _total;
  void _exponent;
  return 1;
}

/**
 * Probabilité explicite d'apparition par emplacement et par tour en fonction du bruit
 * courant uniquement. Monte jusqu'au pic (`peakNoise`), redescend à bruit extrême
 * (saturation acoustique). Le paramètre historique `pool` est conservé pour compatibilité
 * de signature mais n'a plus aucun effet.
 */
export function computeSpawnProbability(
  noise: number,
  _pool?: Pick<CreaturePoolState, 'remaining' | 'total'> | null,
  params: NoiseSpawnParams = NOISE_SPAWN_PARAMS,
): number {
  void _pool;
  return computeBellCurveFactor(noise, params);
}

/**
 * Tire `count` presets d'ennemis pour un Écho de renfort de manière déterministe via `rng`
 * à partir des poids du palier du contrat (sans aucun vivier ni réserve globale).
 */
export function drawReinforcementPresets(
  mission: Pick<MissionDef, 'id' | 'balance' | 'isTutorial'>,
  count: number,
  rng: () => number,
  allowMother: boolean,
): string[] {
  if (count <= 0 || mission.id.startsWith('duel_')) return [];
  if (allowMother) return [MOTHER_ENEMY_PRESET_ID];

  const tier = mission.balance?.tier ?? 1;
  const clampedTier = Math.min(5, Math.max(1, Math.round(tier)));
  const weights: Readonly<Record<string, number>> = mission.isTutorial
    ? { [DEFAULT_ENEMY_PRESET_ID]: 1 }
    : ENEMY_ROSTER_WEIGHTS[clampedTier] ?? { [DEFAULT_ENEMY_PRESET_ID]: 1 };

  const entries = Object.entries(weights)
    .filter(([id, w]) => id !== MOTHER_ENEMY_PRESET_ID && w > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  const totalWeight = entries.reduce((acc, [, w]) => acc + w, 0);
  if (entries.length === 0 || totalWeight <= 0) {
    return Array.from({ length: count }, () => DEFAULT_ENEMY_PRESET_ID);
  }

  const presets: string[] = [];
  for (let i = 0; i < count; i++) {
    let roll = Math.min(totalWeight - 1e-9, Math.max(0, rng()) * totalWeight);
    let chosen = entries[entries.length - 1][0];
    for (const [id, w] of entries) {
      if (roll < w) {
        chosen = id;
        break;
      }
      roll -= w;
    }
    presets.push(chosen);
  }
  return presets;
}

/**
 * @deprecated Le système de vivier est retiré : retourne toujours une spécification vide
 * neutralisée (`total: 0`, `counts: {}`) sans contrôle sur la génération de mission.
 */
export function computeMissionCreaturePoolSpec(
  _mission?: Pick<
    MissionDef,
    | 'id'
    | 'map'
    | 'winType'
    | 'winTarget'
    | 'balance'
    | 'myceliumMother'
    | 'isTutorial'
    | 'boss'
    | 'infestedSectors'
  >,
): CreaturePoolSpec {
  void _mission;
  return { total: 0, counts: {} };
}

/**
 * @deprecated Le système de vivier est retiré : retourne un état neutralisé vide
 * conservé sur `GameState.creaturePool` uniquement pour la compatibilité des sauvegardes.
 */
export function buildCreaturePoolForMission(_mission?: MissionDef): CreaturePoolState {
  void _mission;
  return { total: 0, remaining: 0, counts: {} };
}

/**
 * Normalise un `CreaturePoolState` provenant d'une sauvegarde potentiellement partielle
 * ou ancienne, afin d'assurer la rétrocompatibilité sans jamais influencer le gameplay.
 */
export function normalizeCreaturePoolState(
  raw: Partial<CreaturePoolState> | undefined,
  _mission?: MissionDef,
): CreaturePoolState {
  void _mission;
  if (!raw || typeof raw.total !== 'number' || !raw.counts || typeof raw.counts !== 'object') {
    return { total: 0, remaining: 0, counts: {} };
  }
  const counts: Record<string, number> = {};
  let remaining = 0;
  for (const [id, v] of Object.entries(raw.counts)) {
    const n = typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
    if (n > 0) {
      counts[id] = n;
      remaining += n;
    }
  }
  const total = Math.max(remaining, Math.max(0, Math.floor(raw.total)));
  return { total, remaining, counts };
}

/**
 * @deprecated Le système de vivier est retiré : conservé neutralisé pour compatibilité
 * d'import uniquement (ne consomme plus le vivier).
 */
export function drawCreaturesFromPool(
  pool: CreaturePoolState,
  count: number,
  _rng: () => number,
  allowMother: boolean,
): { pool: CreaturePoolState; presets: string[] } {
  void _rng;
  if (count <= 0) return { pool, presets: [] };
  if (allowMother) return { pool, presets: [MOTHER_ENEMY_PRESET_ID] };
  return {
    pool,
    presets: Array.from({ length: count }, () => DEFAULT_ENEMY_PRESET_ID),
  };
}
