import { createRng, hashString, mixSeed } from './rng';
import { SQUAD_SLOTS } from './missions';
import {
  clampSkillBonus,
  clampVeteranLevel,
  getVeteranRecruitSkillBonus,
} from './veterans';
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
  preferredLoadoutId: LoadoutId;
  affinities: readonly WeaponAffinity[];
  /** Niveau de base vétéran appliqué à la génération de cette recrue (non rétroactif). */
  veteranLevel?: number;
  /** Bonus de compétence de tir (points d100, borné). */
  rangedSkillBonus?: number;
  /** Bonus de compétence de mêlée (points d100, borné). */
  meleeSkillBonus?: number;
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
 * Génère un individu complet de manière 100 % déterministe à partir d'une graine
 * et du niveau de base vétéran courant (`baseLevel`, non rétroactif sur les recrues déjà générées).
 * Même graine et même niveau ⇒ même nom, même trait, mêmes affinités et mêmes bonus.
 */
export function generateIndividual(
  rawSeed: number,
  candidateLoadouts: readonly LoadoutId[] = ALL_LOADOUT_IDS,
  baseLevel = 0,
): Individual {
  const seed = mixSeed(rawSeed, 0x41c64e6d) >>> 0;
  const rng = createRng(seed);

  const first = rng.pick(FIRST_NAMES);
  const last = rng.pick(SURNAMES);
  const name = `${first} ${last}`;
  const callsign = `${first.slice(0, 1)}${last.slice(0, 2)}`.toUpperCase();
  const trait = rng.pick(TRAITS);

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

  const veteranLevel = clampVeteranLevel(baseLevel);
  const { rangedSkillBonus, meleeSkillBonus } = getVeteranRecruitSkillBonus(veteranLevel);

  return {
    id: `ind-${seed.toString(16).padStart(8, '0')}`,
    seed,
    name,
    callsign,
    trait,
    preferredLoadoutId: primaryId,
    affinities,
    ...(veteranLevel > 0 ? { veteranLevel, rangedSkillBonus, meleeSkillBonus } : {}),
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

/** Génère un vivier renouvelable de `count` recrues déterministes intégrant `veteranLevel`. */
export function generateRecruitPool(
  baseSeed: number,
  rotationEpoch: number,
  count = 6,
  veteranLevel = 0,
): Individual[] {
  const poolSeed = derivePoolSeed(baseSeed, rotationEpoch);
  const out: Individual[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(generateIndividual(mixSeed(poolSeed, i + 1), ALL_LOADOUT_IDS, veteranLevel));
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
 * Applique un modificateur d'affinité borné dans [2, 6] (converti en ±5 % en d100).
 */
export function applyRangedAffinityHit(baseHit: number, rangedHitMod: number): number {
  const mod = Math.max(-1, Math.min(1, Math.trunc(rangedHitMod || 0)));
  if (mod === 0) return baseHit;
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

export const INDIVIDUAL_ROSTER_VERSION = 2;
export const INDIVIDUAL_ROSTER_STORAGE_KEY = 'terranullius_individuals_v1';
export const DEFAULT_ROSTER_BASE_SEED = 0x544e3233;
export const DEFAULT_SLOT_CODES: readonly string[] = SQUAD_SLOTS.map((slot) => slot.code);

/** Correspondance de migration v1 → v2 : les codes fantômes `A`/`C` sont réaffectés à `D`/`N`. */
const LEGACY_V1_SLOT_FALLBACK: Readonly<Record<string, string>> = {
  D: 'A',
  N: 'C',
};

export interface SquadIndividualsState {
  version: number;
  baseSeed: number;
  rotationEpoch: number;
  /** Individus titulaires affectés par code d'emplacement ('L', 'Z', 'G', 'D', 'N'). */
  assignedByCode: Record<string, Individual>;
  /** Vivier de recrues disponibles pour le cycle courant. */
  pool: Individual[];
}

const VALID_LOADOUT_SET: ReadonlySet<string> = new Set(ALL_LOADOUT_IDS);

function sanitizeAffinity(raw: unknown): WeaponAffinity | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.loadoutId !== 'string' || !VALID_LOADOUT_SET.has(o.loadoutId)) return null;
  const clampMod = (v: unknown): AffinityDelta =>
    v === 1 ? 1 : v === -1 ? -1 : 0;
  const rangedHitMod = clampMod(o.rangedHitMod);
  const meleeMod = clampMod(o.meleeMod);
  if (rangedHitMod === 0 && meleeMod === 0) return null;
  return {
    loadoutId: o.loadoutId as LoadoutId,
    rangedHitMod,
    meleeMod,
  };
}

function sanitizeIndividual(raw: unknown, fallbackSeed: number): Individual {
  if (!raw || typeof raw !== 'object') return generateIndividual(fallbackSeed);
  const o = raw as Record<string, unknown>;
  const seed =
    typeof o.seed === 'number' && Number.isFinite(o.seed) ? (o.seed >>> 0) : (fallbackSeed >>> 0);
  const base = generateIndividual(seed);
  const name =
    typeof o.name === 'string' && o.name.trim().length > 0 ? o.name.trim().slice(0, 32) : base.name;
  const callsign =
    typeof o.callsign === 'string' && o.callsign.trim().length > 0
      ? o.callsign.trim().slice(0, 4).toUpperCase()
      : base.callsign;
  const trait =
    typeof o.trait === 'string' && o.trait.trim().length > 0 ? o.trait.trim() : base.trait;
  const preferredLoadoutId =
    typeof o.preferredLoadoutId === 'string' && VALID_LOADOUT_SET.has(o.preferredLoadoutId)
      ? (o.preferredLoadoutId as LoadoutId)
      : base.preferredLoadoutId;
  const rawAffinities = Array.isArray(o.affinities)
    ? o.affinities.map(sanitizeAffinity).filter((a): a is WeaponAffinity => a !== null)
    : [];
  const affinities = rawAffinities.length > 0 ? rawAffinities : base.affinities;
  const veteranLevel = clampVeteranLevel(o.veteranLevel);
  const derivedBonus = getVeteranRecruitSkillBonus(veteranLevel);
  const rangedSkillBonus =
    o.rangedSkillBonus !== undefined ? clampSkillBonus(o.rangedSkillBonus) : derivedBonus.rangedSkillBonus;
  const meleeSkillBonus =
    o.meleeSkillBonus !== undefined ? clampSkillBonus(o.meleeSkillBonus) : derivedBonus.meleeSkillBonus;

  return {
    id: typeof o.id === 'string' && o.id.trim().length > 0 ? o.id : base.id,
    seed,
    name,
    callsign,
    trait,
    preferredLoadoutId,
    affinities,
    ...(veteranLevel > 0 || rangedSkillBonus > 0 || meleeSkillBonus > 0
      ? { veteranLevel, rangedSkillBonus, meleeSkillBonus }
      : {}),
  };
}

/** Crée l'état initial déterministe des individus (5 titulaires + vivier de 6 recrues). */
export function createDefaultIndividualsState(
  baseSeed: number = DEFAULT_ROSTER_BASE_SEED,
  slotCodes: readonly string[] = DEFAULT_SLOT_CODES,
): SquadIndividualsState {
  const starters = generateInitialSquadIndividuals(baseSeed);
  const assignedByCode: Record<string, Individual> = {};
  slotCodes.forEach((code, idx) => {
    assignedByCode[code] = starters[idx] ?? generateIndividual(mixSeed(baseSeed, 200 + idx));
  });
  return {
    version: INDIVIDUAL_ROSTER_VERSION,
    baseSeed: baseSeed >>> 0,
    rotationEpoch: 0,
    assignedByCode,
    pool: generateRecruitPool(baseSeed, 0, 6),
  };
}

/**
 * Dérive un vivier déterministe à partir de l'identifiant de compte et du compteur de contrats,
 * en appliquant d'éventuels noms personnalisés hérités de `paintConfig`.
 */
export function deriveAccountIndividualsState(
  userId: string,
  contractCount = 0,
  legacyNamesByCode?: Readonly<Record<string, string>>,
  veteranLevel = 0,
): SquadIndividualsState {
  const baseSeed = seedFromString(userId);
  const rotationEpoch = Number.isFinite(contractCount) && contractCount > 0 ? Math.floor(contractCount) : 0;
  const starters = generateInitialSquadIndividuals(baseSeed);
  const assignedByCode: Record<string, Individual> = {};
  DEFAULT_SLOT_CODES.forEach((code, idx) => {
    const baseInd = starters[idx] ?? generateIndividual(mixSeed(baseSeed, 200 + idx));
    const customName = legacyNamesByCode?.[code]?.trim();
    assignedByCode[code] = customName
      ? { ...baseInd, name: customName.slice(0, 32) }
      : baseInd;
  });
  return {
    version: INDIVIDUAL_ROSTER_VERSION,
    baseSeed,
    rotationEpoch,
    assignedByCode,
    pool: generateRecruitPool(baseSeed, rotationEpoch, 6, veteranLevel),
  };
}

/** Aligne les noms des titulaires sur `namesByCode` sans cloner inutilement si rien n'a changé. */
export function syncIndividualNamesFromPaint(
  state: SquadIndividualsState,
  namesByCode: Readonly<Record<string, string>>,
): SquadIndividualsState {
  let changed = false;
  const nextAssigned: Record<string, Individual> = { ...state.assignedByCode };
  for (const [code, ind] of Object.entries(state.assignedByCode)) {
    const nextName = namesByCode[code]?.trim().slice(0, 32);
    if (nextName && nextName !== ind.name) {
      nextAssigned[code] = { ...ind, name: nextName };
      changed = true;
    }
  }
  return changed ? { ...state, assignedByCode: nextAssigned } : state;
}

/**
 * Migre et assainit une sauvegarde d'individus (ou génère un état initial
 * tolérant si la sauvegarde est absente/corrompue, en préservant d'éventuels
 * noms personnalisés hérités de `paintConfig`).
 */
export function parseAndMigrateIndividualsState(
  raw: unknown,
  slotCodes: readonly string[] = DEFAULT_SLOT_CODES,
  legacyNamesByCode?: Readonly<Record<string, string>>,
): SquadIndividualsState {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  const fallback = createDefaultIndividualsState(DEFAULT_ROSTER_BASE_SEED, slotCodes);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    if (legacyNamesByCode) {
      for (const code of slotCodes) {
        const legacyName = legacyNamesByCode[code]?.trim();
        if (legacyName) {
          fallback.assignedByCode[code] = {
            ...fallback.assignedByCode[code],
            name: legacyName.slice(0, 32),
          };
        }
      }
    }
    return fallback;
  }

  const o = parsed as Record<string, unknown>;
  const baseSeed =
    typeof o.baseSeed === 'number' && Number.isFinite(o.baseSeed)
      ? (o.baseSeed >>> 0)
      : fallback.baseSeed;
  const rotationEpoch =
    typeof o.rotationEpoch === 'number' && Number.isFinite(o.rotationEpoch) && o.rotationEpoch >= 0
      ? Math.floor(o.rotationEpoch)
      : 0;

  const rawVersion =
    typeof o.version === 'number' && Number.isFinite(o.version) ? Math.floor(o.version) : 1;
  const rawAssigned =
    o.assignedByCode && typeof o.assignedByCode === 'object' && !Array.isArray(o.assignedByCode)
      ? (o.assignedByCode as Record<string, unknown>)
      : {};
  const assignedByCode: Record<string, Individual> = {};
  slotCodes.forEach((code, idx) => {
    const direct = rawAssigned[code];
    const legacyKey = rawVersion < 2 ? LEGACY_V1_SLOT_FALLBACK[code] : undefined;
    const entry = direct ?? (legacyKey ? rawAssigned[legacyKey] : undefined);
    assignedByCode[code] = entry
      ? sanitizeIndividual(entry, mixSeed(baseSeed, 100 + idx))
      : fallback.assignedByCode[code];
  });

  const rawPool = Array.isArray(o.pool) ? o.pool : null;
  const pool =
    rawPool && rawPool.length > 0
      ? rawPool.map((item, idx) => sanitizeIndividual(item, mixSeed(baseSeed, 500 + idx)))
      : generateRecruitPool(baseSeed, rotationEpoch, 6);

  return {
    version: INDIVIDUAL_ROSTER_VERSION,
    baseSeed,
    rotationEpoch,
    assignedByCode,
    pool,
  };
}

/**
 * Fait tourner le vivier vers le cycle suivant de manière déterministe :
 * seuls les nouveaux profils générés dans le vivier intègrent `veteranLevel`,
 * les titulaires et recrues déjà en place restent inchangés.
 */
export function rotateIndividualPool(
  state: SquadIndividualsState,
  count = 6,
  veteranLevel = 0,
): SquadIndividualsState {
  const nextEpoch = state.rotationEpoch + 1;
  return {
    ...state,
    rotationEpoch: nextEpoch,
    pool: generateRecruitPool(state.baseSeed, nextEpoch, count, veteranLevel),
  };
}

/**
 * Affecte une recrue du vivier à un emplacement d'équipe (échange avec le titulaire
 * précédent qui rejoint le vivier pour ne jamais être perdu).
 */
export function assignPoolIndividualToSlot(
  state: SquadIndividualsState,
  slotCode: string,
  recruitId: string,
): SquadIndividualsState {
  const recruitIndex = state.pool.findIndex((ind) => ind.id === recruitId);
  if (recruitIndex < 0) return state;
  const recruit = state.pool[recruitIndex];
  const previous = state.assignedByCode[slotCode];
  const nextPool = [...state.pool];
  if (previous) {
    nextPool[recruitIndex] = previous;
  } else {
    nextPool.splice(recruitIndex, 1);
  }
  return {
    ...state,
    assignedByCode: {
      ...state.assignedByCode,
      [slotCode]: recruit,
    },
    pool: nextPool,
  };
}

export interface SlotAffinitySnapshot {
  individualId: string;
  hitMod: number;
  meleeMod: number;
  rangedSkillBonus?: number;
  meleeSkillBonus?: number;
}

/** Calcule les modificateurs d'affinité et bonus vétérans par emplacement pour les dotations effectives. */
export function buildAffinitiesByCode(
  state: SquadIndividualsState,
  loadoutsByCode: Readonly<Record<string, LoadoutId>>,
): Record<string, SlotAffinitySnapshot> {
  const out: Record<string, SlotAffinitySnapshot> = {};
  for (const [code, ind] of Object.entries(state.assignedByCode)) {
    const lid = loadoutsByCode[code];
    if (!lid) continue;
    const bonus = getIndividualLoadoutBonus(ind, lid);
    const rangedSkillBonus = clampSkillBonus(ind.rangedSkillBonus);
    const meleeSkillBonus = clampSkillBonus(ind.meleeSkillBonus);
    out[code] = {
      individualId: ind.id,
      hitMod: bonus.rangedHitMod,
      meleeMod: bonus.meleeMod,
      ...(rangedSkillBonus > 0 ? { rangedSkillBonus } : {}),
      ...(meleeSkillBonus > 0 ? { meleeSkillBonus } : {}),
    };
  }
  return out;
}
