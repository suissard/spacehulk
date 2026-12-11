/**
 * Modèle de bruit, jauge qualitative, vivier limité de créatures par carte et courbe
 * d'apparition en cloche. Module pur, déterministe et sans effet de bord.
 *
 * Voir `docs/bruit-et-vivier.md` pour la justification mathématique et les paramètres.
 */
import { DEFAULT_ENEMY_PRESET_ID, MOTHER_ENEMY_PRESET_ID } from './enemyProfile';
import { ENEMY_ROSTER_WEIGHTS, resolvePurgeMultiSectorPoolCap } from './generator/difficulty';
import type {
  ArmorId,
  CreaturePoolSpec,
  CreaturePoolState,
  GameState,
  MissionDef,
  NoiseTierId,
  RangedWeapon,
  TileType,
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

/** Facteur d'épuisement du vivier dans `[0, 1]` (strictement 0 lorsque `remaining <= 0`). */
export function computePoolDepletionFactor(
  remaining: number,
  total: number,
  exponent: number = NOISE_SPAWN_PARAMS.depletionExponent,
): number {
  if (!Number.isFinite(remaining) || !Number.isFinite(total) || total <= 0 || remaining <= 0) {
    return 0;
  }
  const ratio = Math.max(0, Math.min(1, remaining / total));
  return Math.max(0, Math.min(1, ratio ** Math.max(0.05, exponent)));
}

/**
 * Probabilité explicite d'apparition par emplacement et par tour en fonction du bruit
 * courant et du vivier restant. Monte jusqu'au pic (`peakNoise`), redescend à bruit
 * extrême (saturation acoustique) et s'annule quand le vivier est épuisé.
 */
export function computeSpawnProbability(
  noise: number,
  pool: Pick<CreaturePoolState, 'remaining' | 'total'>,
  params: NoiseSpawnParams = NOISE_SPAWN_PARAMS,
): number {
  const depletion = computePoolDepletionFactor(
    pool.remaining,
    pool.total,
    params.depletionExponent,
  );
  if (depletion <= 0) return 0;
  const bell = computeBellCurveFactor(noise, params);
  return Math.max(0, Math.min(1, bell * depletion));
}

function distributeByLargestRemainder(
  total: number,
  weights: Readonly<Record<string, number>>,
): Record<string, number> {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  if (total <= 0 || entries.length === 0) return {};
  const weightSum = entries.reduce((acc, [, w]) => acc + w, 0);
  if (weightSum <= 0) return { [DEFAULT_ENEMY_PRESET_ID]: total };

  const counts: Record<string, number> = {};
  const remainders: { id: string; rem: number }[] = [];
  let assigned = 0;

  for (const [id, w] of entries) {
    const exact = (total * w) / weightSum;
    const base = Math.floor(exact);
    if (base > 0) counts[id] = base;
    assigned += base;
    remainders.push({ id, rem: exact - base });
  }

  remainders.sort((a, b) => b.rem - a.rem || a.id.localeCompare(b.id));
  for (let i = 0; i < total - assigned; i++) {
    const id = remainders[i % remainders.length].id;
    counts[id] = (counts[id] ?? 0) + 1;
  }
  return counts;
}

/**
 * Calcule un vivier cohérent avec la taille de la carte (`walkableTiles`), le palier
 * et le type de contrat. Les tutoriels sans renfort et les arènes de duel ont un vivier nul.
 */
export function computeMissionCreaturePoolSpec(
  mission: Pick<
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
  if (mission.id.startsWith('duel_')) return { total: 0, counts: {} };
  if (mission.isTutorial && mission.balance?.reinforcePerTurn === 0) {
    return { total: 0, counts: {} };
  }

  let walkableTiles = 0;
  let entryCount = 0;
  for (const row of mission.map) {
    for (const tile of row) {
      if (tile !== 0) walkableTiles++;
      if ((tile as TileType) === 5) entryCount++;
    }
  }
  if (entryCount === 0) return { total: 0, counts: {} };

  const tier = mission.balance?.tier ?? 1;
  const clampedTier = Math.min(5, Math.max(1, Math.round(tier)));
  let total = Math.round(walkableTiles * 0.24) + (clampedTier - 1) * 2;

  if (mission.winType === 'PURGE_ROOM') {
    const sectorCount = Math.max(1, mission.infestedSectors?.length ?? 1);
    total += 4 + (sectorCount - 1) * 2;
    const poolCap = resolvePurgeMultiSectorPoolCap(clampedTier, sectorCount);
    if (poolCap !== null) {
      total = Math.min(total, poolCap);
    }
  } else if (mission.winType === 'BOX_RETRIEVAL') {
    total += 4;
  } else if (mission.winType === 'ASSASSINATION') {
    total += 2;
  } else if (mission.winType === 'SECURE') {
    total += 4;
  } else if (mission.winType === 'DEFEND') {
    total += Math.round(mission.winTarget * 1.2) + 2;
  } else if (mission.winType === 'SURVIVE_TURNS') {
    total += Math.round(mission.winTarget * 0.8);
  } else if (mission.winType === 'KILL_COUNT') {
    total = Math.max(total, mission.winTarget + 6);
  }

  const floor = mission.isTutorial ? 6 : 12;
  total = Math.max(floor, total);

  const bossIsMother =
    mission.winType === 'ASSASSINATION' && mission.boss?.presetId === MOTHER_ENEMY_PRESET_ID;
  const motherSlot = mission.myceliumMother && !bossIsMother && total >= 2 ? 1 : 0;
  const weights = mission.isTutorial
    ? { [DEFAULT_ENEMY_PRESET_ID]: 1 }
    : ENEMY_ROSTER_WEIGHTS[clampedTier] ?? { [DEFAULT_ENEMY_PRESET_ID]: 1 };

  const counts = distributeByLargestRemainder(total - motherSlot, weights);
  if (motherSlot > 0) {
    counts[MOTHER_ENEMY_PRESET_ID] = motherSlot;
  }

  return { total, counts };
}

/** Construit l'état initial du vivier pour un contrat (utilise la spec déclarée ou la dérive). */
export function buildCreaturePoolForMission(mission: MissionDef): CreaturePoolState {
  const spec = mission.creaturePool ?? computeMissionCreaturePoolSpec(mission);
  const counts: Record<string, number> = {};
  let total = 0;
  for (const [id, rawCount] of Object.entries(spec.counts)) {
    const n = Number.isFinite(rawCount) ? Math.max(0, Math.floor(rawCount)) : 0;
    if (n > 0) {
      counts[id] = n;
      total += n;
    }
  }
  return { total, remaining: total, counts };
}

/**
 * Normalise un `CreaturePoolState` provenant d'une sauvegarde potentiellement partielle
 * ou ancienne, en garantissant la cohérence `remaining === sum(counts)`.
 */
export function normalizeCreaturePoolState(
  raw: Partial<CreaturePoolState> | undefined,
  mission: MissionDef,
): CreaturePoolState {
  if (!raw || typeof raw.total !== 'number' || !raw.counts || typeof raw.counts !== 'object') {
    return buildCreaturePoolForMission(mission);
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
 * Tire jusqu'à `count` créatures du vivier de manière déterministe via `rng`.
 * Si `allowMother` est vrai et qu'un `mycelium_mother` est disponible, déploie l'Alpha
 * comme entité unique (consommant 1 emplacement dans le vivier).
 */
export function drawCreaturesFromPool(
  pool: CreaturePoolState,
  count: number,
  rng: () => number,
  allowMother: boolean,
): { pool: CreaturePoolState; presets: string[] } {
  if (pool.remaining <= 0 || count <= 0) {
    return { pool, presets: [] };
  }

  const nextCounts = { ...pool.counts };
  let remaining = pool.remaining;

  if (allowMother && (nextCounts[MOTHER_ENEMY_PRESET_ID] ?? 0) > 0) {
    nextCounts[MOTHER_ENEMY_PRESET_ID] -= 1;
    if (nextCounts[MOTHER_ENEMY_PRESET_ID] <= 0) delete nextCounts[MOTHER_ENEMY_PRESET_ID];
    remaining -= 1;
    return {
      pool: { total: pool.total, remaining, counts: nextCounts },
      presets: [MOTHER_ENEMY_PRESET_ID],
    };
  }

  const targetCount = Math.min(count, remaining);
  const presets: string[] = [];

  for (let i = 0; i < targetCount; i++) {
    const nonMotherEntries = Object.entries(nextCounts)
      .filter(([id, n]) => id !== MOTHER_ENEMY_PRESET_ID && n > 0)
      .sort(([a], [b]) => a.localeCompare(b));

    if (nonMotherEntries.length === 0) {
      if ((nextCounts[MOTHER_ENEMY_PRESET_ID] ?? 0) > 0) {
        nextCounts[MOTHER_ENEMY_PRESET_ID] -= 1;
        if (nextCounts[MOTHER_ENEMY_PRESET_ID] <= 0) delete nextCounts[MOTHER_ENEMY_PRESET_ID];
        remaining -= 1;
        presets.push(DEFAULT_ENEMY_PRESET_ID);
      }
      break;
    }

    const totalAvail = nonMotherEntries.reduce((acc, [, n]) => acc + n, 0);
    let roll = Math.min(totalAvail - 1e-9, Math.max(0, rng()) * totalAvail);
    let chosen = nonMotherEntries[nonMotherEntries.length - 1][0];
    for (const [id, n] of nonMotherEntries) {
      if (roll < n) {
        chosen = id;
        break;
      }
      roll -= n;
    }
    nextCounts[chosen] -= 1;
    if (nextCounts[chosen] <= 0) delete nextCounts[chosen];
    remaining -= 1;
    presets.push(chosen);
  }

  return {
    pool: { total: pool.total, remaining, counts: nextCounts },
    presets,
  };
}
