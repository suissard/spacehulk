/**
 * Modificateurs d'unité pour le banc de duel (`/admin/duel`).
 *
 * Pur, sans effet de bord et sans dépendance vers le moteur : définit les 13 propriétés
 * d100 modifiables (7 d'attaque, 6 de défense), leurs bornes moteur, les opérations
 * (plate ou pourcentage) et les presets par camp.
 */

export type DuelCamp = 'SALVAGER' | 'SPORED';
export type DuelModifierCategory = 'ATTACK' | 'DEFENSE';
export type DuelModifierOp = 'FLAT' | 'PERCENT';

export const DUEL_MODIFIER_PROPERTY_IDS = [
  'rangedSkill',
  'meleeSkill',
  'damage',
  'armorPenetration',
  'burstCount',
  'optimalRange',
  'accuracyMod',
  'maxHP',
  'fixedReduction',
  'absorptionPercent',
  'baseDodge',
  'initiative',
  'baseAP',
] as const;

export type DuelModifierProperty = (typeof DUEL_MODIFIER_PROPERTY_IDS)[number];

export interface DuelUnitModifier {
  id: string;
  property: DuelModifierProperty;
  op: DuelModifierOp;
  value: number;
}

export interface DuelModifierPropertyMeta {
  readonly key: DuelModifierProperty;
  readonly label: string;
  readonly category: DuelModifierCategory;
  readonly unit: string;
  readonly min: number;
  readonly max: number;
  readonly salvagerMin?: number;
  readonly integer: boolean;
  readonly description: string;
}

export const DUEL_MODIFIER_PROPERTIES: readonly DuelModifierPropertyMeta[] = [
  {
    key: 'rangedSkill',
    label: 'Compétence de tir',
    category: 'ATTACK',
    unit: '%',
    min: 0,
    max: 95,
    salvagerMin: 5,
    integer: true,
    description: 'Base de jet d100 au tir (bornée [5, 95] Ferrailleur, [0, 95] Sporulé).',
  },
  {
    key: 'meleeSkill',
    label: 'Compétence de mêlée',
    category: 'ATTACK',
    unit: '%',
    min: 5,
    max: 95,
    integer: true,
    description: 'Base de jet d100 au corps à corps (bornée [5, 95]).',
  },
  {
    key: 'damage',
    label: 'Dégâts',
    category: 'ATTACK',
    unit: 'PV',
    min: 1,
    max: 999,
    integer: true,
    description: 'Plage min/max des dégâts bruts de l’arme (tir et mêlée).',
  },
  {
    key: 'armorPenetration',
    label: 'Pénétration',
    category: 'ATTACK',
    unit: '%',
    min: 0,
    max: 100,
    integer: true,
    description: 'Fraction du blindage (RD et absorption) ignorée à l’impact [0, 100] %.',
  },
  {
    key: 'burstCount',
    label: 'Cadence',
    category: 'ATTACK',
    unit: 'tirs',
    min: 1,
    max: 10,
    integer: true,
    description: 'Nombre de projectiles par tir direct [1, 10].',
  },
  {
    key: 'optimalRange',
    label: 'Portée optimale',
    category: 'ATTACK',
    unit: 'cases',
    min: 1,
    max: 24,
    integer: true,
    description: 'Portée sans malus de distance [1, 24] cases.',
  },
  {
    key: 'accuracyMod',
    label: 'Précision',
    category: 'ATTACK',
    unit: '%',
    min: -100,
    max: 100,
    integer: true,
    description: 'Modificateur d’arme au tir (accuracyMod) ou en mêlée (handlingMod) [-100, 100].',
  },
  {
    key: 'maxHP',
    label: 'Points de vie',
    category: 'DEFENSE',
    unit: 'PV',
    min: 1,
    max: 999,
    integer: true,
    description: 'Points de vie initiaux et maximaux [1, 999] PV.',
  },
  {
    key: 'fixedReduction',
    label: 'Réduction fixe (RD)',
    category: 'DEFENSE',
    unit: 'PV',
    min: 0,
    max: 100,
    integer: true,
    description: 'Dégâts bruts retranchés avant absorption [0, 100].',
  },
  {
    key: 'absorptionPercent',
    label: 'Absorption',
    category: 'DEFENSE',
    unit: '%',
    min: 0,
    max: 100,
    integer: true,
    description: 'Part des dégâts absorbée par le blindage [0, 100] %.',
  },
  {
    key: 'baseDodge',
    label: 'Esquive',
    category: 'DEFENSE',
    unit: '%',
    min: 0,
    max: 100,
    integer: true,
    description: 'Esquive de base retranchée au seuil de touche adverse [0, 100] %.',
  },
  {
    key: 'initiative',
    label: 'Initiative',
    category: 'DEFENSE',
    unit: '',
    min: 0,
    max: 200,
    integer: true,
    description: 'Initiative biologique propagée dans EffectiveCombatantStats [0, 200].',
  },
  {
    key: 'baseAP',
    label: 'Points d’action',
    category: 'DEFENSE',
    unit: 'PA',
    min: 1,
    max: 12,
    integer: true,
    description: 'Points d’action par tour [1, 12] PA.',
  },
];

export const DUEL_MODIFIER_META: Readonly<Record<DuelModifierProperty, DuelModifierPropertyMeta>> =
  Object.fromEntries(DUEL_MODIFIER_PROPERTIES.map((m) => [m.key, m])) as Readonly<
    Record<DuelModifierProperty, DuelModifierPropertyMeta>
  >;

export const DUEL_ATTACK_PROPERTIES = DUEL_MODIFIER_PROPERTIES.filter(
  (p) => p.category === 'ATTACK',
);
export const DUEL_DEFENSE_PROPERTIES = DUEL_MODIFIER_PROPERTIES.filter(
  (p) => p.category === 'DEFENSE',
);

export function getPropertyBounds(
  property: DuelModifierProperty,
  camp: DuelCamp,
): { min: number; max: number; integer: boolean } {
  const meta = DUEL_MODIFIER_META[property];
  return {
    min: camp === 'SALVAGER' && meta.salvagerMin !== undefined ? meta.salvagerMin : meta.min,
    max: meta.max,
    integer: meta.integer,
  };
}

export function clampModifierValue(
  value: number,
  property: DuelModifierProperty,
  camp: DuelCamp,
): number {
  const { min, max, integer } = getPropertyBounds(property, camp);
  const rounded = integer ? Math.round(value) : value;
  if (!Number.isFinite(rounded)) return min;
  return Math.max(min, Math.min(max, rounded));
}

/**
 * Applique une liste de modificateurs à une valeur de base pour une propriété et un camp :
 *   v_eff = clamp(round(v_base * (1 + sumPct / 100) + sumFlat), min, max).
 * Sans modificateur ciblant cette propriété, renvoie `base` tel quel (neutralité stricte).
 */
export function applyDuelModifier(
  base: number,
  property: DuelModifierProperty,
  modifiers?: readonly DuelUnitModifier[],
  camp: DuelCamp = 'SALVAGER',
): number {
  if (!modifiers || modifiers.length === 0) return base;
  let sumFlat = 0;
  let sumPct = 0;
  let touched = false;
  for (const mod of modifiers) {
    if (mod.property !== property || !Number.isFinite(mod.value)) continue;
    touched = true;
    if (mod.op === 'PERCENT') sumPct += mod.value;
    else sumFlat += mod.value;
  }
  if (!touched) return base;
  const raw = base * (1 + sumPct / 100) + sumFlat;
  return clampModifierValue(raw, property, camp);
}

/** Nettoie une liste de modificateurs (valeurs finies uniquement). */
export function sanitizeDuelModifiers(
  modifiers?: readonly DuelUnitModifier[],
): DuelUnitModifier[] {
  if (!modifiers || modifiers.length === 0) return [];
  return modifiers
    .filter(
      (m) =>
        m &&
        DUEL_MODIFIER_PROPERTY_IDS.includes(m.property) &&
        (m.op === 'FLAT' || m.op === 'PERCENT') &&
        Number.isFinite(m.value),
    )
    .map((m) => ({ ...m }));
}

export function formatModifierDelta(mod: Pick<DuelUnitModifier, 'op' | 'value'>): string {
  const sign = mod.value >= 0 ? '+' : '';
  return mod.op === 'PERCENT' ? `${sign}${mod.value} %` : `${sign}${mod.value}`;
}

export interface DuelModifierPreset {
  readonly id: string;
  readonly camp: DuelCamp;
  readonly label: string;
  readonly description: string;
  readonly modifiers: readonly Omit<DuelUnitModifier, 'id'>[];
}

export const DUEL_MODIFIER_PRESETS: readonly DuelModifierPreset[] = [
  {
    id: 'salvager_veteran',
    camp: 'SALVAGER',
    label: 'Ferrailleur vétéran',
    description: 'Tir +10, Mêlée +10, PV +20 %, Esquive +5',
    modifiers: [
      { property: 'rangedSkill', op: 'FLAT', value: 10 },
      { property: 'meleeSkill', op: 'FLAT', value: 10 },
      { property: 'maxHP', op: 'PERCENT', value: 20 },
      { property: 'baseDodge', op: 'FLAT', value: 5 },
    ],
  },
  {
    id: 'salvager_sharpshooter',
    camp: 'SALVAGER',
    label: 'Tireur d’élite',
    description: 'Tir +15, Portée optimale +4, Dégâts +20 %, Précision +10',
    modifiers: [
      { property: 'rangedSkill', op: 'FLAT', value: 15 },
      { property: 'optimalRange', op: 'FLAT', value: 4 },
      { property: 'damage', op: 'PERCENT', value: 20 },
      { property: 'accuracyMod', op: 'FLAT', value: 10 },
    ],
  },
  {
    id: 'salvager_juggernaut',
    camp: 'SALVAGER',
    label: 'Blindage renforcé',
    description: 'PV +40 %, RD +3, Absorption +15 %',
    modifiers: [
      { property: 'maxHP', op: 'PERCENT', value: 40 },
      { property: 'fixedReduction', op: 'FLAT', value: 3 },
      { property: 'absorptionPercent', op: 'FLAT', value: 15 },
    ],
  },
  {
    id: 'spored_weakened',
    camp: 'SPORED',
    label: 'Sporulé affaibli',
    description: 'PV -30 %, Dégâts -25 %, Mêlée -10',
    modifiers: [
      { property: 'maxHP', op: 'PERCENT', value: -30 },
      { property: 'damage', op: 'PERCENT', value: -25 },
      { property: 'meleeSkill', op: 'FLAT', value: -10 },
    ],
  },
  {
    id: 'spored_armored',
    camp: 'SPORED',
    label: 'Essaim blindé',
    description: 'PV +30 %, RD +3, Absorption +15 %',
    modifiers: [
      { property: 'maxHP', op: 'PERCENT', value: 30 },
      { property: 'fixedReduction', op: 'FLAT', value: 3 },
      { property: 'absorptionPercent', op: 'FLAT', value: 15 },
    ],
  },
  {
    id: 'spored_agile',
    camp: 'SPORED',
    label: 'Prédateur agile',
    description: 'PA +2, Esquive +15, Mêlée +10',
    modifiers: [
      { property: 'baseAP', op: 'FLAT', value: 2 },
      { property: 'baseDodge', op: 'FLAT', value: 15 },
      { property: 'meleeSkill', op: 'FLAT', value: 10 },
    ],
  },
];

export function instantiateModifierPreset(
  preset: DuelModifierPreset,
  idPrefix = preset.id,
  rng: () => number = Math.random,
): DuelUnitModifier[] {
  return preset.modifiers.map((m, idx) => ({
    id: `${idPrefix}_${idx}_${rng().toString(36).slice(2, 6)}`,
    property: m.property,
    op: m.op,
    value: m.value,
  }));
}
