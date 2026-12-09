/**
 * Profil de jeu d'une unité de la Verdure, calculé depuis sa composition (corps + appendices)
 * dans le catalogue. Pur et mémoïsé par clé de composition : le moteur, l'IA, le rendu et les
 * aides UX lisent tous les mêmes valeurs.
 */
import { composeUnitSpec } from './catalog/compose';
import { getUnitPreset, UNIT_PRESET_LIST } from './catalog/units';
import type { EnemyImmunity, MeleeScoring, UnitEquipmentSlots } from './catalog/types';
import { RULES } from './rules';
import { applyDuelModifier } from './sim/duelModifiers';
import type { EnemyComposition, Spored } from './types';

/** Composition par défaut d'un Sporulé (preset `spored` du catalogue). */
export const DEFAULT_ENEMY_PRESET_ID = 'spored';
/** Composition du Mycète-Mère. */
export const MOTHER_ENEMY_PRESET_ID = 'mycelium_mother';

export interface EnemyProfile {
  /** Clé canonique de la composition (`body|r|l|bp`). */
  key: string;
  /** Preset du catalogue correspondant, sinon `null` (composition libre). */
  presetId: string | null;
  /** Nom affiché (preset, sinon corps). */
  name: string;
  bodyId: string;
  ap: number;
  /** Coût d'un pas en arrière. */
  backCost: number;
  meleeDice: number;
  meleeBonus: number;
  meleeScoring: MeleeScoring;
  /** Touches simultanées nécessaires pour l'abattre d'un tir (hors armes anti-Alpha). */
  hitsToKill: number;
  immuneFire: boolean;
  immuneCem: boolean;
  immuneBlast: boolean;
  /** Saisie : un Ferrailleur au contact frontal ne peut plus reculer. */
  grapple: boolean;
  /** Voile de spores : portée maximale à laquelle on peut le viser (`null` = aucune limite). */
  sporeVeilRange: number | null;
  /** Hôte Alpha (Mycète-Mère) : aura, priorité de cible. */
  alpha: boolean;
  /** Peut enfoncer et briser les sas fermés ou soudés (ex. Souche Noueuse). */
  canBreakDoors: boolean;
  /** « le Sporulé » / « un Sporulé ». */
  definite: string;
  indefinite: string;
}

function presetComposition(presetId: string): EnemyComposition {
  const preset = getUnitPreset(presetId)!;
  return { bodyId: preset.bodyId, equipment: { ...preset.equipment } };
}

export const DEFAULT_ENEMY_COMPOSITION: EnemyComposition = presetComposition(DEFAULT_ENEMY_PRESET_ID);

/** Composition d'un preset fongique du catalogue. */
export function enemyCompositionOf(presetId: string): EnemyComposition {
  return presetComposition(presetId);
}

export function enemyCompositionKey(c: EnemyComposition): string {
  const e: UnitEquipmentSlots = c.equipment;
  return `${c.bodyId}|${e.right ?? '-'}|${e.left ?? '-'}|${e.backpack ?? '-'}`;
}

/** Presets fongiques du catalogue (ordre du catalogue). */
export const ENEMY_PRESETS = UNIT_PRESET_LIST.filter((p) => p.faction === 'fungal');

const presetByKey = new Map(
  ENEMY_PRESETS.map((p) => [enemyCompositionKey({ bodyId: p.bodyId, equipment: p.equipment }), p.id]),
);

const memo = new Map<string, EnemyProfile>();

function buildProfile(c: EnemyComposition, key: string): EnemyProfile {
  const resolved = composeUnitSpec({ bodyId: c.bodyId, equipment: c.equipment, roleId: 'SPORED' });
  if (!resolved.ok) {
    // Composition invalide (donnée corrompue) : repli sur le Sporulé par défaut.
    return getEnemyProfileOf(DEFAULT_ENEMY_COMPOSITION);
  }
  const { body, equipment } = resolved;
  const parts = [equipment.right, equipment.left, equipment.backpack, equipment.overlay].filter(
    (p): p is NonNullable<typeof p> => p !== null,
  );
  const stats = body.baseStats;
  const immunities: readonly EnemyImmunity[] = stats.immunities ?? [];
  const veils = parts.map((p) => p.stats.sporeVeilRange).filter((r): r is number => r != null);
  const presetId = presetByKey.get(key) ?? null;
  const preset = presetId ? getUnitPreset(presetId) : undefined;
  const labels = body.labels ?? { definite: `le ${body.shortName}`, indefinite: `un ${body.shortName}` };
  return {
    key,
    presetId,
    name: preset?.name ?? body.name,
    bodyId: body.id,
    ap: stats.ap,
    backCost: stats.backCost ?? RULES.sporedCosts.back,
    meleeDice: stats.meleeDice,
    meleeBonus: stats.meleeBonus + parts.reduce((n, p) => n + (p.stats.meleeBonus ?? 0), 0),
    meleeScoring: parts.some((p) => p.stats.meleeScoring === 'BEST_PLUS_WORST_FRONT')
      ? 'BEST_PLUS_WORST_FRONT'
      : 'BEST',
    hitsToKill: Math.max(1, stats.wounds),
    immuneFire: immunities.includes('FIRE'),
    immuneCem: immunities.includes('CEM'),
    immuneBlast: immunities.includes('BLAST'),
    grapple: parts.some((p) => p.stats.grapple),
    sporeVeilRange: veils.length > 0 ? Math.min(...veils) : null,
    alpha: body.compatibilityTags.includes('mother'),
    canBreakDoors: Boolean(stats.canBreakDoors),
    definite: labels.definite,
    indefinite: labels.indefinite,
  };
}

/** Profil d'une composition (mémoïsé). */
export function getEnemyProfileOf(c: EnemyComposition): EnemyProfile {
  const key = enemyCompositionKey(c);
  let p = memo.get(key);
  if (!p) {
    p = buildProfile(c, key);
    memo.set(key, p);
  }
  return p;
}

/** Profil d'une unité (composition absente = Sporulé par défaut). */
export function getEnemyProfile(st: Pick<Spored, 'composition'>): EnemyProfile {
  return getEnemyProfileOf(st.composition ?? DEFAULT_ENEMY_COMPOSITION);
}

/** PA max d'une unité de la Verdure (avec modificateurs de duel éventuels). */
export function getSporedMaxAp(
  spored: Pick<Spored, 'composition' | 'duelModifiers'>,
): number {
  const base = getEnemyProfile(spored).ap;
  return spored.duelModifiers?.length
    ? applyDuelModifier(base, 'baseAP', spored.duelModifiers, 'SPORED')
    : base;
}

/** Profil du Sporulé par défaut (révélation d'un Écho, aides UX génériques). */
export function getDefaultEnemyProfile(): EnemyProfile {
  return getEnemyProfileOf(DEFAULT_ENEMY_COMPOSITION);
}

/** Identifiant stable pour les statistiques (preset, sinon clé de composition). */
export function enemyStatId(st: Pick<Spored, 'composition'>): string {
  const p = getEnemyProfile(st);
  return p.presetId ?? p.key;
}

/** L'unité est le Mycète-Mère (hôte Alpha). */
export function isAlphaEnemy(st: Pick<Spored, 'composition'>): boolean {
  return getEnemyProfile(st).alpha;
}

/**
 * Migration des états sérialisés avant les compositions : `myceliumMother: true` → composition
 * du Mycète-Mère.
 */
export function normalizeLegacySpored<T extends Spored>(st: T): T {
  const legacy = st as T & { myceliumMother?: boolean };
  if (legacy.myceliumMother === undefined) return st;
  const { myceliumMother, ...rest } = legacy;
  return (
    myceliumMother && !rest.composition
      ? { ...rest, composition: enemyCompositionOf(MOTHER_ENEMY_PRESET_ID) }
      : rest
  ) as T;
}

/** Majuscule initiale (« un Sporulé » → « Un Sporulé »). */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Portée effective pour viser `st` (voile de spores : bornée à `sporeVeilRange`). */
export function targetRangeAgainst(st: Pick<Spored, 'composition'>, range: number): number {
  const veil = getEnemyProfile(st).sporeVeilRange;
  return veil === null ? range : Math.min(range, veil);
}

/** Résumé lisible des statistiques d'un profil (Codex, infobulles). */
export function describeEnemyStats(p: EnemyProfile): string {
  const tough = p.hitsToKill > 1 ? 'hôte massif' : 'hôte standard';
  return `${p.ap} PA · recul ${p.backCost} PA · ${tough}`;
}

/** Particularités d'un profil, une par ligne (Codex, infobulles). */
export function describeEnemyTraits(p: EnemyProfile): string[] {
  const traits: string[] = [];
  if (p.meleeScoring === 'BEST_PLUS_WORST_FRONT') traits.push('Choc violent : frappe lourde en mêlée frontale');
  if (p.backCost !== RULES.sporedCosts.back) traits.push(`Recule pour ${p.backCost} PA`);
  if (p.grapple) traits.push('Saisie : le Ferrailleur qu’elle affronte ne peut plus reculer');
  if (p.canBreakDoors) traits.push('Bélier : brise les sas fermés ou soudés qui bloquent son passage');
  if (p.sporeVeilRange !== null) traits.push(`Voile de spores : visable à ${p.sporeVeilRange} cases ou moins`);
  const immune = [p.immuneFire && 'feu', p.immuneCem && 'Décharge CEM', p.immuneBlast && 'éclats'].filter(Boolean);
  if (immune.length > 0) traits.push(`Insensible : ${immune.join(', ')}`);
  return traits;
}
