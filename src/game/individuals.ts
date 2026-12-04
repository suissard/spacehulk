import {
  DEFAULT_SALVAGE_PALETTE,
  type PaintPalette,
} from '../domain/paintPalette';
import { createRng, hashString, mixSeed } from './rng';
import type { LoadoutId } from './types';

export type AffinityDelta = -1 | 0 | 1;

export interface WeaponAffinity {
  loadoutId: LoadoutId;
  /** Modificateur au jet de tir (+1 = touche 1 point plus facilement, -1 = 1 point plus difficile). */
  rangedHitMod: AffinityDelta;
  /** Modificateur au score de corps-à-corps (+1 ou -1). */
  meleeMod: AffinityDelta;
}

export interface Individual {
  id: string;
  seed: number;
  name: string;
  callsign: string;
  trait: string;
  palette: PaintPalette;
  preferredLoadoutId: LoadoutId;
  affinities: readonly WeaponAffinity[];
}

export const ALL_LOADOUT_IDS: readonly LoadoutId[] = [
  'HEAVY_RIVETER',
  'FOREMAN_CUTTER',
  'TORCH_PURGER',
  'ROTARY_AUTOCANNON',
  'BREACH_SAW',
  'DUAL_SHEARS',
  'RAM_SHIELD',
  'CEM_OPERATOR',
  'PULSE_CARBINE',
  'ARC_PROJECTOR',
  'CRYO_FLECHETTE',
  'COHERENT_BEAM',
  'SONIC_CANNON',
  'HELIO_PLASMA',
  'THERMAL_LANCE',
  'SWARM_MISSILES',
  'MAG_RAIL',
  'GRAVITY_LANCE',
];

const MELEE_ONLY_LOADOUTS: ReadonlySet<LoadoutId> = new Set([
  'DUAL_SHEARS',
  'RAM_SHIELD',
  'CEM_OPERATOR',
]);

const HYBRID_MELEE_LOADOUTS: ReadonlySet<LoadoutId> = new Set([
  'FOREMAN_CUTTER',
  'BREACH_SAW',
  'THERMAL_LANCE',
]);

const FIRST_NAMES = [
  'Kael',
  'Mara',
  'Orin',
  'Lyra',
  'Tarek',
  'Vex',
  'Soren',
  'Nala',
  'Brann',
  'Yael',
  'Dax',
  'Kora',
  'Jorin',
  'Zia',
  'Hal',
  'Rina',
  'Vance',
  'Tess',
  'Torin',
  'Mira',
  'Garret',
  'Cleo',
  'Fenn',
  'Asha',
] as const;

const SURNAMES = [
  'Lask',
  'Korr',
  'Solis',
  'Drak',
  'Maren',
  'Tolen',
  'Rask',
  'Vane',
  'Okafor',
  'Lind',
  'Kest',
  'Brel',
  'Tann',
  'Voss',
  'Hald',
  'Sarek',
  'Pryce',
  'Nord',
  'Marek',
  'Ryl',
  'Dorn',
  'Falk',
  'Corin',
  'Wren',
] as const;

const TRAITS = [
  'Soudeur de coque',
  'Éclaireur de coursive',
  'Chef de sas',
  'Grutier de démantèlement',
  'Opérateur de brèche',
  'Calibreur d’optique',
  'Mécanicien de vérin',
  'Cartographe de soute',
  'Récupérateur de baie',
  'Technicien haute pression',
  'Vigie de ponton',
  'Armurier de bord',
  'Pilote d’exosquelette',
  'Monteur de cloison',
  'Sondeur de carlingue',
  'Régleur de turbine',
] as const;

const HULL_SWATCHES = [
  '#9a4219',
  '#475569',
  '#3f6212',
  '#7c2d12',
  '#1e3a8a',
  '#581c87',
  '#78350f',
  '#334155',
] as const;

const ACCENT_SWATCHES = [
  '#f59e0b',
  '#22d3ee',
  '#84cc16',
  '#fb7185',
  '#38bdf8',
  '#fbbf24',
  '#a78bfa',
  '#34d399',
] as const;

const VISOR_SWATCHES = [
  '#38bdf8',
  '#22d3ee',
  '#fbbf24',
  '#a3e635',
  '#f472b6',
  '#60a5fa',
] as const;

function makeAffinity(loadoutId: LoadoutId, delta: -1 | 1, rng: ReturnType<typeof createRng>): WeaponAffinity {
  if (MELEE_ONLY_LOADOUTS.has(loadoutId)) {
    return { loadoutId, rangedHitMod: 0, meleeMod: delta };
  }
  if (HYBRID_MELEE_LOADOUTS.has(loadoutId) && rng.chance(0.45)) {
    return { loadoutId, rangedHitMod: 0, meleeMod: delta };
  }
  return { loadoutId, rangedHitMod: delta, meleeMod: 0 };
}

/**
 * Génère un individu complet de manière 100 % déterministe à partir d'une graine.
 * Même graine ⇒ même nom, même apparence et mêmes affinités.
 */
export function generateIndividual(
  rawSeed: number,
  candidateLoadouts: readonly LoadoutId[] = ALL_LOADOUT_IDS,
): Individual {
  const seed = mixSeed(rawSeed, 0x41c64e6d) >>> 0;
  const rng = createRng(seed);

  const first = rng.pick(FIRST_NAMES);
  const last = rng.pick(SURNAMES);
  const name = `${first} ${last}`;
  const callsign = `${first.slice(0, 1)}${last.slice(0, 2)}`.toUpperCase();
  const trait = rng.pick(TRAITS);

  const armor = rng.pick(HULL_SWATCHES);
  const accent = rng.pick(ACCENT_SWATCHES);
  const visor = rng.pick(VISOR_SWATCHES);
  const palette: PaintPalette = {
    ...DEFAULT_SALVAGE_PALETTE,
    armor,
    pauldrons: armor,
    helmet: armor,
    trim: accent,
    visor,
  };

  const pool = candidateLoadouts.length > 0 ? candidateLoadouts : ALL_LOADOUT_IDS;
  const shuffled = rng.shuffle(pool);
  const primaryId = shuffled[0];
  const secondaryId = shuffled[1] ?? shuffled[0];
  const tertiaryId = shuffled[2] ?? shuffled[0];

  const affinities: WeaponAffinity[] = [makeAffinity(primaryId, 1, rng)];
  if (secondaryId !== primaryId) {
    const secondPositive = rng.chance(0.5);
    affinities.push(makeAffinity(secondaryId, secondPositive ? 1 : -1, rng));
    if (secondPositive && tertiaryId !== primaryId && tertiaryId !== secondaryId) {
      affinities.push(makeAffinity(tertiaryId, -1, rng));
    }
  }

  return {
    id: `ind-${seed.toString(16).padStart(8, '0')}`,
    seed,
    name,
    callsign,
    trait,
    palette,
    preferredLoadoutId: primaryId,
    affinities,
  };
}

/** Génère l'équipe initiale de 5 individus pour une graine de profil donnée. */
export function generateInitialSquadIndividuals(baseSeed: number): Individual[] {
  const starterPool: readonly LoadoutId[] = [
    'FOREMAN_CUTTER',
    'HEAVY_RIVETER',
    'TORCH_PURGER',
    'BREACH_SAW',
    'ROTARY_AUTOCANNON',
  ];
  return starterPool.map((preferred, index) => {
    const seed = mixSeed(baseSeed, 100 + index);
    const ind = generateIndividual(seed, ALL_LOADOUT_IDS);
    // Garantit que chaque titulaire initial a au moins une affinité positive lisible
    if (ind.affinities.some((a) => a.loadoutId === preferred)) return ind;
    const rng = createRng(mixSeed(seed, 777));
    const adjusted: WeaponAffinity[] = [
      makeAffinity(preferred, 1, rng),
      ...ind.affinities.slice(1),
    ];
    return {
      ...ind,
      preferredLoadoutId: preferred,
      affinities: adjusted,
    };
  });
}

/** Dérive la graine du vivier pour un cycle de renouvellement donné. */
export function derivePoolSeed(baseSeed: number, rotationEpoch: number): number {
  return mixSeed(baseSeed, 0x9e3779b9 + Math.max(0, Math.floor(rotationEpoch)) * 7919);
}

/** Génère un vivier renouvelable de `count` recrues déterministes. */
export function generateRecruitPool(
  baseSeed: number,
  rotationEpoch: number,
  count = 6,
): Individual[] {
  const poolSeed = derivePoolSeed(baseSeed, rotationEpoch);
  const out: Individual[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(generateIndividual(mixSeed(poolSeed, i + 1)));
  }
  return out;
}

export function getIndividualAffinity(
  individual: Individual | null | undefined,
  loadoutId: LoadoutId,
): WeaponAffinity | null {
  if (!individual) return null;
  return individual.affinities.find((a) => a.loadoutId === loadoutId) ?? null;
}

export function getIndividualLoadoutBonus(
  individual: Individual | null | undefined,
  loadoutId: LoadoutId,
): { rangedHitMod: AffinityDelta; meleeMod: AffinityDelta } {
  const aff = getIndividualAffinity(individual, loadoutId);
  if (!aff) return { rangedHitMod: 0, meleeMod: 0 };
  return { rangedHitMod: aff.rangedHitMod, meleeMod: aff.meleeMod };
}

/**
 * Applique un modificateur d'affinité au seuil de touche sur 1D6.
 * Borné dans [2, 6] : un 1 reste toujours un échec et un 6 reste toujours une touche.
 */
export function applyRangedAffinityHit(baseHit: number, rangedHitMod: number): number {
  const mod = Math.max(-1, Math.min(1, Math.trunc(rangedHitMod || 0)));
  return Math.max(2, Math.min(6, baseHit - mod));
}

export function formatAffinityEffect(aff: WeaponAffinity): string {
  const parts: string[] = [];
  if (aff.rangedHitMod !== 0) {
    parts.push(`${aff.rangedHitMod > 0 ? '+1' : '-1'} Tir`);
  }
  if (aff.meleeMod !== 0) {
    parts.push(`${aff.meleeMod > 0 ? '+1' : '-1'} Mêlée`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Neutre';
}

export function describeIndividualAffinities(
  individual: Individual,
  labelOf: (id: LoadoutId) => string,
): string[] {
  return individual.affinities.map((aff) => `${labelOf(aff.loadoutId)} : ${formatAffinityEffect(aff)}`);
}

export function compareIndividuals(
  a: Individual,
  b: Individual,
  loadoutId: LoadoutId,
): { rangedDiff: number; meleeDiff: number; summary: string } {
  const ba = getIndividualLoadoutBonus(a, loadoutId);
  const bb = getIndividualLoadoutBonus(b, loadoutId);
  const rangedDiff = ba.rangedHitMod - bb.rangedHitMod;
  const meleeDiff = ba.meleeMod - bb.meleeMod;
  const parts: string[] = [];
  if (rangedDiff !== 0) {
    parts.push(`${rangedDiff > 0 ? '+' : ''}${rangedDiff} Tir`);
  }
  if (meleeDiff !== 0) {
    parts.push(`${meleeDiff > 0 ? '+' : ''}${meleeDiff} Mêlée`);
  }
  return {
    rangedDiff,
    meleeDiff,
    summary: parts.length > 0 ? parts.join(' · ') : 'Équivalents sur cette arme',
  };
}

export function seedFromString(value: string): number {
  return hashString(value) || 0x1a2b3c4d;
}
