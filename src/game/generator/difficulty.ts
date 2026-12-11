import type { MissionBalanceConfig } from '../types';

/** Bornes documentées de la taille de carte (plafond mobile lisible). */
export const MAP_BOUNDS = {
  MIN_COLS: 13,
  MAX_COLS: 20,
  MIN_ROWS: 10,
  MAX_ROWS: 15,
} as const;

/** Bornes de taille des cartes à tronçons (en cases). */
export const SEGMENT_MAP_BOUNDS = {
  MIN_COLS: 14,
  MAX_COLS: 42,
  MIN_ROWS: 14,
  MAX_ROWS: 35,
} as const;

/** Bornes documentées de géométrie des couloirs. */
export const CORRIDOR_BOUNDS = {
  /** Aucun couloir dégénéré d'une case (embranchement cul-de-sac de longueur 1). */
  MIN_BRANCH_LEN: 2,
  /** Aucune ligne droite ininterrompue sans porte dépassant 8 cases. */
  MAX_UNBROKEN_STRAIGHT: 8,
} as const;

/** Bornes du budget de difficulté (croissance asymptotique plafonnée). */
export const DIFFICULTY_BOUNDS = {
  MIN_BUDGET: 18,
  MAX_BUDGET: 100,
  MAX_INITIAL_BLIPS: 5,
  MAX_ENTRY_POINTS: 6,
  MAX_ACTIVE_SPORED: 16,
  MAX_REINFORCE_PER_TURN: 2,
  MAX_KILL_TARGET: 18,
  MAX_SURVIVE_TURNS: 9,
} as const;

export const MAX_GEN_ATTEMPTS = 40;

/**
 * Poids d'apparition des compositions de la Verdure par palier (identifiant de preset du
 * catalogue → poids relatif). Tirées à la révélation de chaque Sporulé (`enemyRoster.ts`).
 * Palier 1 et contrats sans équilibrage : uniquement le Sporulé ordinaire.
 */
export const ENEMY_ROSTER_WEIGHTS: Readonly<Record<number, Readonly<Record<string, number>>>> = {
  1: { spored: 1 },
  2: { spored: 8, spored_creeper: 1, spored_grappler: 1 },
  3: { spored: 6, spored_creeper: 2, spored_grappler: 1, spored_brute: 1 },
  4: {
    spored: 5,
    spored_creeper: 2,
    spored_creeper_veiled: 1,
    spored_grappler: 1,
    spored_brute: 1,
  },
  5: {
    spored: 4,
    spored_creeper: 2,
    spored_creeper_veiled: 2,
    spored_grappler: 1,
    spored_brute: 2,
  },
};

export interface DifficultyProfile extends MissionBalanceConfig {
  colsRange: readonly [number, number];
  rowsRange: readonly [number, number];
  initialBlipCount: number;
  entryPointCount: number;
  extraLoops: number;
  roomBudget: number;
  killTarget: number;
  surviveTarget: number;
  defendTarget: number;
  tierLabel: string;
}

export interface MissionValidationResult {
  valid: boolean;
  violations: string[];
  metrics: {
    cols: number;
    rows: number;
    walkableTiles: number;
    doorCount: number;
    entryCount: number;
    initialBlipCount: number;
    minEntryBfsDist: number;
    minBlipBfsDist: number;
    maxUnbrokenStraight: number;
    stubCount: number;
    elbowCount: number;
    tJunctionCount: number;
    crossroadCount: number;
    paOpt?: number;
    paMaxMission?: number;
  };
}

/** Réglages du profil modifiables à la génération (banc d'équilibrage). */
export type GenerationOverrides = Partial<
  Pick<DifficultyProfile, 'minSpawnDistance' | 'initialBlipCount' | 'entryPointCount'>
>;

/** Bornes appliquées aux surcharges (au-delà, le générateur ne peut plus placer). */
export const GENERATION_OVERRIDE_BOUNDS = {
  minSpawnDistance: [2, 24],
  initialBlipCount: [0, DIFFICULTY_BOUNDS.MAX_INITIAL_BLIPS],
  entryPointCount: [1, DIFFICULTY_BOUNDS.MAX_ENTRY_POINTS],
} as const;

/** Applique des surcharges bornées à un profil (pur ; sans surcharge, renvoie le profil). */
export function applyGenerationOverrides(
  profile: DifficultyProfile,
  overrides?: GenerationOverrides,
): DifficultyProfile {
  if (!overrides) return profile;
  const out = { ...profile };
  for (const key of Object.keys(GENERATION_OVERRIDE_BOUNDS) as (keyof GenerationOverrides)[]) {
    const v = overrides[key];
    if (v === undefined || !Number.isFinite(v)) continue;
    const [lo, hi] = GENERATION_OVERRIDE_BOUNDS[key];
    out[key] = Math.max(lo, Math.min(hi, Math.round(v)));
  }
  return out;
}

/** Vrai si au moins une surcharge de génération est renseignée. */
export function hasGenerationOverrides(o?: GenerationOverrides): o is GenerationOverrides {
  return !!o && Object.values(o).some((v) => v !== undefined && Number.isFinite(v));
}

/**
 * Calcule le profil d'équilibrage déterministe et monotone par paliers pour un
 * numéro de mission (>= 1). La courbe est asymptotiquement bornée afin que le
 * niveau 50 ou 500 reste tactiquement exigeant mais mathématiquement jouable.
 */
export function computeDifficultyProfile(missionNumber: number): DifficultyProfile {
  const n = Math.max(1, Math.floor(missionNumber));

  // Budget monotone borné [18..100] : croissance progressive puis saturation douce
  const rawBudget = 18 + 82 * (1 - Math.exp(-(n - 1) / 22));
  const difficultyBudget = Math.min(
    DIFFICULTY_BOUNDS.MAX_BUDGET,
    Math.max(DIFFICULTY_BOUNDS.MIN_BUDGET, Math.round(rawBudget)),
  );

  // 5 paliers lisibles
  let tier: number;
  let tierLabel: string;
  let colsRange: readonly [number, number];
  let rowsRange: readonly [number, number];
  let entryPointCount: number;
  let extraLoops: number;
  let roomBudget: number;

  if (n <= 3) {
    tier = 1;
    tierLabel = 'Initiation';
    colsRange = [13, 15];
    rowsRange = [10, 11];
    entryPointCount = 3;
    extraLoops = 1;
    roomBudget = 1;
  } else if (n <= 8) {
    tier = 2;
    tierLabel = 'Escarmouche';
    colsRange = [15, 17];
    rowsRange = [11, 13];
    entryPointCount = 4;
    extraLoops = 2;
    roomBudget = 2;
  } else if (n <= 18) {
    tier = 3;
    tierLabel = 'Incursion';
    colsRange = [17, 19];
    rowsRange = [12, 14];
    entryPointCount = 4;
    extraLoops = 2;
    roomBudget = 2;
  } else if (n <= 34) {
    tier = 4;
    tierLabel = 'Assaut';
    colsRange = [18, 20];
    rowsRange = [13, 15];
    entryPointCount = 5;
    extraLoops = 3;
    roomBudget = 3;
  } else {
    tier = 5;
    tierLabel = 'Cauchemar';
    colsRange = [19, 20];
    rowsRange = [14, 15];
    entryPointCount = 6;
    extraLoops = 3;
    roomBudget = 3;
  }

  // Distance minimale BFS (cases à travers murs) entre déploiement et tout spawn/blip :
  // croît au début pour laisser de la marge de manœuvre, puis se stabilise à 11 cases.
  const minSpawnDistance = n <= 2 ? 8 : n <= 5 ? 9 : n <= 12 ? 10 : 11;

  // Nombre de blips initiaux (2..5)
  const initialBlipCount =
    difficultyBudget < 30 ? 2 : difficultyBudget < 55 ? 3 : difficultyBudget < 80 ? 4 : 5;

  // Taille max d'un écho (2 aux premiers niveaux, 3 ensuite selon les règles du secteur)
  const maxBlipSize = difficultyBudget < 28 ? 2 : 3;

  // Renforts bornés (jamais plus de 2 échos/tour)
  const reinforcePerTurn = difficultyBudget >= 85 ? 2 : 1;
  const reinforceRampTurn =
    difficultyBudget < 30 ? 4 : difficultyBudget < 55 ? 3 : difficultyBudget < 85 ? 2 : 1;

  // Plafond souple d'ennemis actifs pour empêcher l'impossibilité mathématique
  const maxActiveSpored = Math.min(
    DIFFICULTY_BOUNDS.MAX_ACTIVE_SPORED,
    Math.round(8 + ((difficultyBudget - 18) / 82) * 8),
  );

  // Points de Commandement : tirage 1..6 au début, +1/+2 aux paliers élevés
  const cpBonus = tier >= 5 ? 2 : tier >= 3 ? 1 : 0;

  // Objectifs progressifs et bornés
  const killTarget = Math.min(
    DIFFICULTY_BOUNDS.MAX_KILL_TARGET,
    Math.round(6 + ((difficultyBudget - 18) / 82) * 11),
  );
  const surviveTarget = Math.min(
    DIFFICULTY_BOUNDS.MAX_SURVIVE_TURNS,
    Math.round(5 + ((difficultyBudget - 18) / 82) * 4),
  );
  const defendTarget = Math.min(
    5,
    Math.max(3, Math.round(3 + ((difficultyBudget - 18) / 82) * 2)),
  );

  return {
    difficultyBudget,
    tier,
    tierLabel,
    maxTurns: null,
    cpBonus,
    reinforcePerTurn,
    reinforceRampTurn,
    maxBlipSize,
    maxActiveSpored,
    minSpawnDistance,
    colsRange,
    rowsRange,
    initialBlipCount,
    entryPointCount,
    extraLoops,
    roomBudget,
    killTarget,
    surviveTarget,
    defendTarget,
  };
}
