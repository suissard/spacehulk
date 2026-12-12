/**
 * Modèle de données et validation de l'échelle de difficulté dynamique (`DifficultyLadder`).
 *
 * Renversement fondamental par rapport au Jalon 5 :
 * - L'échelle de difficulté est une donnée réglable (liste ordonnée de 3 à 9 paliers),
 *   chacun défini par une clé stable, un libellé et une borne basse inclusive de `dangerScore`.
 * - Un palier `i` couvre `[bornes[i], bornes[i+1])`, et le dernier palier est ouvert vers le haut
 *   (`[bornes[N-1], +∞)`).
 * - Le palier d'une carte est recalculé à l'exécution à partir de son `dangerScore` avec
 *   l'échelle courante ; le champ `difficultyTier` stocké dans `seed_catalog.json` devient une
 *   information de baking qui ne sert que de repli si `dangerScore` est absent ou invalide.
 *
 * Module pur sans accès DOM/stockage.
 */

export const MIN_DIFFICULTY_LADDER_LENGTH = 3;
export const MAX_DIFFICULTY_LADDER_LENGTH = 9;

export interface DifficultyTierStep {
  /** Clé stable identifiant le palier (non vide, unique dans l'échelle). */
  readonly key: string;
  /** Libellé lisible affiché au joueur (non vide après trim). */
  readonly label: string;
  /** Borne basse inclusive de `dangerScore` pour ce palier. */
  readonly minDanger: number;
}

export type DifficultyLadder = readonly DifficultyTierStep[];

/**
 * Échelle par défaut : strictement équivalente à l'échelle historique à 5 paliers
 * (`1 Recrue [15,30[`, `2 Standard [30,45[`, `3 Vétéran [45,62[`,
 * `4 Critique [62,78[`, `5 Suicidaire [78,+∞)`).
 */
export const DEFAULT_DIFFICULTY_LADDER: DifficultyLadder = [
  { key: 'recrue', label: 'Recrue', minDanger: 15 },
  { key: 'standard', label: 'Standard', minDanger: 30 },
  { key: 'veteran', label: 'Vétéran', minDanger: 45 },
  { key: 'critique', label: 'Critique', minDanger: 62 },
  { key: 'suicidaire', label: 'Suicidaire', minDanger: 78 },
] as const;

export type DifficultyLadderErrorCode =
  | 'NOT_AN_ARRAY'
  | 'INVALID_LENGTH'
  | 'INVALID_STEP'
  | 'EMPTY_KEY'
  | 'DUPLICATE_KEY'
  | 'EMPTY_LABEL'
  | 'INVALID_BOUND'
  | 'NON_INCREASING_BOUNDS';

export interface DifficultyLadderValidationResult {
  valid: boolean;
  errors: string[];
  codes: DifficultyLadderErrorCode[];
  invalidIndices: number[];
  message: string | null;
}

export interface EntryTierResolution {
  /** Numéro de palier 1-based (`1..ladder.length`). */
  tier: number;
  /** Index 0-based dans `ladder` (`0..ladder.length - 1`). */
  index: number;
  /** Vrai si le palier provient du champ `difficultyTier` de baking (score absent/invalide). */
  usedBakingFallback: boolean;
}

/** Retourne une copie indépendante de l'échelle par défaut. */
export function cloneDefaultDifficultyLadder(): DifficultyTierStep[] {
  return DEFAULT_DIFFICULTY_LADDER.map((step) => ({ ...step }));
}

/**
 * Valide strictement une échelle candidate :
 * - tableau de longueur comprise entre 3 et 9 ;
 * - clés non vides et uniques ;
 * - libellés non vides ;
 * - bornes basses finies (`>= 0`) et strictement croissantes.
 */
export function validateDifficultyLadder(raw: unknown): DifficultyLadderValidationResult {
  if (!Array.isArray(raw)) {
    const msg = "L'échelle de difficulté doit être une liste ordonnée de paliers.";
    return {
      valid: false,
      errors: [msg],
      codes: ['NOT_AN_ARRAY'],
      invalidIndices: [],
      message: msg,
    };
  }

  const errors: string[] = [];
  const codes = new Set<DifficultyLadderErrorCode>();
  const invalidSet = new Set<number>();

  if (raw.length < MIN_DIFFICULTY_LADDER_LENGTH || raw.length > MAX_DIFFICULTY_LADDER_LENGTH) {
    codes.add('INVALID_LENGTH');
    errors.push(
      `L'échelle doit contenir entre ${MIN_DIFFICULTY_LADDER_LENGTH} et ${MAX_DIFFICULTY_LADDER_LENGTH} paliers (reçu ${raw.length}).`,
    );
  }

  const seenKeys = new Map<string, number>();
  let prevMinDanger: number | null = null;
  let prevValidIndex = -1;

  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      codes.add('INVALID_STEP');
      invalidSet.add(i);
      errors.push(`Palier ${i + 1} : structure invalide.`);
      continue;
    }

    const step = item as Record<string, unknown>;
    const rawLabel = typeof step.label === 'string' ? step.label.trim() : '';
    const rawKey = typeof step.key === 'string' ? step.key.trim() : '';
    const stepName = rawLabel ? `« ${rawLabel} »` : rawKey ? `(${rawKey})` : '';
    const prefix = stepName ? `Palier ${i + 1} ${stepName}` : `Palier ${i + 1}`;

    if (!rawKey) {
      codes.add('EMPTY_KEY');
      invalidSet.add(i);
      errors.push(`${prefix} : la clé du palier ne peut pas être vide.`);
    } else {
      const firstIndex = seenKeys.get(rawKey);
      if (firstIndex !== undefined) {
        codes.add('DUPLICATE_KEY');
        invalidSet.add(firstIndex);
        invalidSet.add(i);
        errors.push(
          `${prefix} : la clé « ${rawKey} » est en doublon avec le palier ${firstIndex + 1}.`,
        );
      } else {
        seenKeys.set(rawKey, i);
      }
    }

    if (!rawLabel) {
      codes.add('EMPTY_LABEL');
      invalidSet.add(i);
      errors.push(`${prefix} : le libellé ne peut pas être vide.`);
    }

    const minDanger = step.minDanger;
    if (typeof minDanger !== 'number' || !Number.isFinite(minDanger) || minDanger < 0) {
      codes.add('INVALID_BOUND');
      invalidSet.add(i);
      errors.push(`${prefix} : la borne basse doit être un nombre fini supérieur ou égal à 0.`);
      continue;
    }

    if (prevMinDanger !== null && minDanger <= prevMinDanger) {
      codes.add('NON_INCREASING_BOUNDS');
      invalidSet.add(i);
      if (prevValidIndex >= 0) invalidSet.add(prevValidIndex);
      errors.push(
        `${prefix} : sa borne (${minDanger}) doit être strictement supérieure à celle du palier ${prevValidIndex + 1} (${prevMinDanger}).`,
      );
    } else {
      prevMinDanger = minDanger;
      prevValidIndex = i;
    }
  }

  const valid = errors.length === 0;
  return {
    valid,
    errors,
    codes: Array.from(codes),
    invalidIndices: Array.from(invalidSet).sort((a, b) => a - b),
    message: valid ? null : errors.join(' '),
  };
}

/** Valide strictement l'échelle et lève une erreur explicite si elle est invalide. */
export function assertValidDifficultyLadder(raw: unknown): DifficultyTierStep[] {
  const check = validateDifficultyLadder(raw);
  if (!check.valid) {
    throw new Error(check.message ?? 'Échelle de difficulté invalide.');
  }
  return (raw as readonly DifficultyTierStep[]).map((s) => ({
    key: s.key.trim(),
    label: s.label.trim(),
    minDanger: s.minDanger,
  }));
}

/**
 * Normalise une échelle issue d'un stockage ou d'une préférence :
 * retourne une copie propre si valide, sinon l'échelle par défaut (jamais une échelle invalide).
 */
export function sanitizeDifficultyLadder(raw: unknown): DifficultyTierStep[] {
  const check = validateDifficultyLadder(raw);
  if (!check.valid) {
    return cloneDefaultDifficultyLadder();
  }
  return (raw as readonly DifficultyTierStep[]).map((s) => ({
    key: s.key.trim(),
    label: s.label.trim(),
    minDanger: s.minDanger,
  }));
}

/**
 * Classe un `dangerScore` sur l'échelle fournie (retourne le palier 1-based `1..ladder.length`,
 * ou `null` si le score est non fini ou strictement inférieur à `ladder[0].minDanger`).
 *
 * Chaque palier `i` couvre `[bornes[i], bornes[i+1])`, et le dernier est ouvert vers le haut.
 */
export function classifyDangerScoreWithLadder(
  dangerScore: number,
  ladder: DifficultyLadder = DEFAULT_DIFFICULTY_LADDER,
): number | null {
  if (!Number.isFinite(dangerScore) || ladder.length === 0) return null;
  if (dangerScore < ladder[0].minDanger) return null;
  for (let i = ladder.length - 1; i >= 0; i -= 1) {
    if (dangerScore >= ladder[i].minDanger) {
      return i + 1;
    }
  }
  return null;
}

/**
 * Calcule le palier effectif d'une entrée de catalogue à l'exécution selon l'échelle courante :
 * - recalcul systématique à partir de `entry.dangerScore` lorsque le score est présent et fini ;
 * - repli sur `entry.difficultyTier` (information de baking) uniquement si le score est absent/non fini.
 *
 * Retourne `null` si le score est présent mais strictement inférieur à `ladder[0].minDanger`.
 */
export function resolveEntryTier(
  entry: { dangerScore?: number | null; difficultyTier?: number | null },
  ladder: DifficultyLadder = DEFAULT_DIFFICULTY_LADDER,
): EntryTierResolution | null {
  if (ladder.length === 0) return null;

  if (typeof entry.dangerScore === 'number' && Number.isFinite(entry.dangerScore)) {
    const tier = classifyDangerScoreWithLadder(entry.dangerScore, ladder);
    if (tier === null) return null;
    return {
      tier,
      index: tier - 1,
      usedBakingFallback: false,
    };
  }

  if (typeof entry.difficultyTier === 'number' && Number.isFinite(entry.difficultyTier)) {
    const clamped = Math.max(1, Math.min(ladder.length, Math.round(entry.difficultyTier)));
    return {
      tier: clamped,
      index: clamped - 1,
      usedBakingFallback: true,
    };
  }

  return null;
}

/** Retourne le libellé d'un palier 1-based dans l'échelle fournie. */
export function getDifficultyLadderLabel(
  tier: number,
  ladder: DifficultyLadder = DEFAULT_DIFFICULTY_LADDER,
): string {
  const step = ladder[tier - 1];
  return step ? step.label : `Palier ${tier}`;
}

/** Formate la plage de `dangerScore` couverte par le palier 0-based `index` dans `ladder`. */
export function getLadderTierRangeLabel(ladder: DifficultyLadder, index: number): string {
  const step = ladder[index];
  if (!step) return '';
  const next = ladder[index + 1];
  return next ? `[${step.minDanger}, ${next.minDanger}[` : `[${step.minDanger}, +∞[`;
}

/** Génère une nouvelle étape valide à ajouter à la fin d'une échelle existante. */
export function createNextLadderStep(ladder: DifficultyLadder): DifficultyTierStep {
  const existingKeys = new Set(ladder.map((s) => s.key.trim()));
  let suffix = ladder.length + 1;
  while (existingKeys.has(`palier-${suffix}`)) {
    suffix += 1;
  }
  const lastBound = ladder.length > 0 ? ladder[ladder.length - 1].minDanger : 0;
  const nextBound = Math.round((lastBound + 8) * 10) / 10;
  return {
    key: `palier-${suffix}`,
    label: `Palier ${suffix}`,
    minDanger: nextBound,
  };
}

export interface LadderCatalogDistribution {
  /** Nombre d'entrées classées par palier (1-based `1..ladder.length`). */
  byTier: Record<number, number>;
  /** Nombre d'entrées dont le `dangerScore` est inférieur à `ladder[0].minDanger`. */
  belowMinCount: number;
  /** Nombre d'entrées classées en repli via `difficultyTier` faute de `dangerScore`. */
  fallbackCount: number;
}

/** Compte la répartition d'un ensemble d'entrées selon l'échelle courante. */
export function countEntriesByLadder(
  entries: readonly { dangerScore?: number | null; difficultyTier?: number | null }[],
  ladder: DifficultyLadder = DEFAULT_DIFFICULTY_LADDER,
): LadderCatalogDistribution {
  const byTier: Record<number, number> = {};
  for (let i = 1; i <= ladder.length; i += 1) {
    byTier[i] = 0;
  }
  let belowMinCount = 0;
  let fallbackCount = 0;

  for (const entry of entries) {
    const resolved = resolveEntryTier(entry, ladder);
    if (!resolved) {
      belowMinCount += 1;
      continue;
    }
    if (resolved.usedBakingFallback) {
      fallbackCount += 1;
    }
    byTier[resolved.tier] = (byTier[resolved.tier] ?? 0) + 1;
  }

  return { byTier, belowMinCount, fallbackCount };
}
