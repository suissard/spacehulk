/**
 * Plans d'expérience du banc de simulation : on pose une hypothèse sous forme de facteurs
 * (paramètres à moduler) et de niveaux (valeurs testées). Le plan factoriel complet croise
 * tous les niveaux ; chaque combinaison (« cellule ») devient une variante du lot.
 *
 * L'analyse mesure l'impact de chaque facteur sur une métrique (taux de victoire par défaut) :
 * effets principaux, part de variance expliquée (η²), corrélation pour les facteurs
 * numériques, et interactions deux à deux.
 */
import { ARMOR_CATALOG, ARMOR_ORDER, resolveDefaultArmorForLoadout } from '../armors';
import { SQUAD_SLOTS } from '../missions';
import { RULES } from '../rules';
import { LOADOUT_CATALOG, LOADOUT_ORDER } from '../squad';
import { RANGED_WEAPONS } from '../weapons';
import type { ArmorId, LoadoutId, RangedWeaponId, WinType } from '../types';
import { wilson } from './aggregate';
import type { MatchResult } from './runMatch';
import {
  ARMOR_STAT_KEYS,
  ARMOR_STAT_LABELS,
  BALANCE_KEYS,
  BALANCE_LABELS,
  COST_KEYS,
  COST_LABELS,
  WEAPON_STAT_KEYS,
  WEAPON_STAT_LABELS,
  type ArmorStatKey,
  type BalanceKey,
  type CostKey,
  type SimVariant,
  type WeaponStatKey,
} from './variants';

/** Réglages du profil appliqués à la génération de la carte. */
export const GENERATION_KEYS = ['minSpawnDistance', 'initialBlipCount', 'entryPointCount'] as const;
export type GenerationKey = (typeof GENERATION_KEYS)[number];

export const GENERATION_LABELS: Readonly<Record<GenerationKey, string>> = {
  minSpawnDistance: 'Distance min. d’apparition',
  initialBlipCount: 'Échos initiaux',
  entryPointCount: 'Brèches d’entrée',
};

/** Ce réglage garde la même carte à tronçons (seul le placement des Échos change). */
export const GENERATION_KEEPS_LAYOUT: Readonly<Record<GenerationKey, boolean>> = {
  minSpawnDistance: true,
  initialBlipCount: true,
  entryPointCount: false,
};

export type FactorTarget =
  | { kind: 'turns' }
  | { kind: 'generation'; key: GenerationKey }
  | { kind: 'balance'; key: BalanceKey }
  | { kind: 'cost'; key: CostKey }
  | { kind: 'armor'; id: ArmorId; key: ArmorStatKey }
  | { kind: 'weapon'; id: RangedWeaponId; key: WeaponStatKey }
  | { kind: 'loadout'; slot: string }
  | { kind: 'armorSlot'; slot: string };

export type FactorLevel = number | string;

export interface FactorDef {
  target: FactorTarget;
  levels: FactorLevel[];
}

/** Plafond de parties d'un plan d'expérience. */
export const MAX_EXPERIMENT_TASKS = 20000;
/** Plafond de cellules (combinaisons). */
export const MAX_EXPERIMENT_CELLS = 400;

export function isCategorical(t: FactorTarget): boolean {
  return t.kind === 'loadout' || t.kind === 'armorSlot';
}

/** Clé unique d'un facteur (deux facteurs ne peuvent pas viser le même paramètre). */
export function factorKey(t: FactorTarget): string {
  switch (t.kind) {
    case 'turns':
      return 'turns';
    case 'balance':
    case 'cost':
    case 'generation':
      return `${t.kind}:${t.key}`;
    case 'armor':
    case 'weapon':
      return `${t.kind}:${t.id}:${t.key}`;
    case 'loadout':
    case 'armorSlot':
      return `${t.kind}:${t.slot}`;
  }
}

const slotName = (code: string) => SQUAD_SLOTS.find((s) => s.code === code)?.name ?? code;

export function factorLabel(t: FactorTarget): string {
  switch (t.kind) {
    case 'turns':
      return 'Tours supplémentaires';
    case 'generation':
      return GENERATION_LABELS[t.key];
    case 'balance':
      return BALANCE_LABELS[t.key];
    case 'cost':
      return `Coût PA · ${COST_LABELS[t.key]}`;
    case 'armor':
      return `${ARMOR_CATALOG[t.id].shortName} · ${ARMOR_STAT_LABELS[t.key]}`;
    case 'weapon':
      return `${RANGED_WEAPONS[t.id].shortName} · ${WEAPON_STAT_LABELS[t.key]}`;
    case 'loadout':
      return `Dotation ${t.slot} (${slotName(t.slot)})`;
    case 'armorSlot':
      return `Armure ${t.slot} (${slotName(t.slot)})`;
  }
}

export function levelLabel(t: FactorTarget, level: FactorLevel): string {
  if (t.kind === 'loadout') return LOADOUT_CATALOG[level as LoadoutId]?.shortLabel ?? String(level);
  if (t.kind === 'armorSlot') return ARMOR_CATALOG[level as ArmorId]?.shortName ?? String(level);
  if (t.kind === 'turns') return `${Number(level) >= 0 ? '+' : ''}${level}`;
  return String(level);
}

/** Valeur actuelle du jeu (repère pour choisir les niveaux), ou libellé si elle varie. */
export function baseValue(t: FactorTarget): string {
  switch (t.kind) {
    case 'turns':
      return '0 (limite du contrat)';
    case 'generation':
      return t.key === 'minSpawnDistance'
        ? 'selon le niveau (8 à 11)'
        : t.key === 'initialBlipCount'
          ? 'selon le niveau (2 à 5)'
          : 'selon le niveau';
    case 'balance':
      return 'selon le contrat';
    case 'cost':
      return String(RULES.salvagerCosts[t.key]);
    case 'armor':
      return String(ARMOR_CATALOG[t.id][t.key]);
    case 'weapon': {
      const v = RANGED_WEAPONS[t.id][t.key];
      return v === null ? '∞' : v === undefined ? '—' : String(v);
    }
    case 'loadout':
    case 'armorSlot':
      return 'selon le contrat';
  }
}

export interface FactorOption {
  group: string;
  target: FactorTarget;
  label: string;
}

/** Catalogue des paramètres modulables, groupés pour le sélecteur. */
export function factorCatalog(): FactorOption[] {
  const out: FactorOption[] = [];
  const add = (group: string, target: FactorTarget) =>
    out.push({ group, target, label: factorLabel(target) });
  for (const key of GENERATION_KEYS) add('Génération de carte', { kind: 'generation', key });
  add('Contrat', { kind: 'turns' });
  for (const key of BALANCE_KEYS) add('Contrat', { kind: 'balance', key });
  for (const key of COST_KEYS) add('Coûts en PA', { kind: 'cost', key });
  for (const id of ARMOR_ORDER)
    for (const key of ARMOR_STAT_KEYS) add('Armures', { kind: 'armor', id, key });
  for (const id of Object.keys(RANGED_WEAPONS) as RangedWeaponId[]) {
    const def = RANGED_WEAPONS[id];
    for (const key of WEAPON_STAT_KEYS) {
      const area = def.mode === 'AREA';
      const applicable = area
        ? key !== 'dice' && key !== 'hit' && key !== 'sustainedHit'
        : key !== 'areaKill';
      if (applicable) add('Armes de tir', { kind: 'weapon', id, key });
    }
  }
  for (const slot of SQUAD_SLOTS) {
    add('Équipe', { kind: 'loadout', slot: slot.code });
    add('Équipe', { kind: 'armorSlot', slot: slot.code });
  }
  return out;
}

/** Valeurs possibles d'un facteur qualitatif. */
export function categoricalOptions(t: FactorTarget): string[] {
  if (t.kind === 'loadout') return [...LOADOUT_ORDER];
  if (t.kind === 'armorSlot') return [...ARMOR_ORDER];
  return [];
}

const BALANCE_DEFAULT_LEVELS: Readonly<Record<BalanceKey, number[]>> = {
  reinforcePerTurn: [0, 1, 2],
  reinforceRampTurn: [3, 6, 9],
  cpBonus: [0, 1, 2],
  maxBlipSize: [1, 2, 3],
  maxActiveSpored: [6, 10, 14],
  tier: [1, 3, 5],
};

/** Niveaux proposés à l'ajout d'un facteur (autour de la valeur du jeu). */
export function suggestedLevels(t: FactorTarget): FactorLevel[] {
  const around = (b: number | null | undefined, step = 1) =>
    typeof b === 'number' ? [...new Set([Math.max(0, b - step), b, b + step])] : [1, 2, 3];
  switch (t.kind) {
    case 'turns':
      return [0, 4, 8];
    case 'generation':
      return t.key === 'minSpawnDistance'
        ? [8, 11, 14]
        : t.key === 'initialBlipCount'
          ? [1, 3, 5]
          : [2, 3, 4];
    case 'balance':
      return BALANCE_DEFAULT_LEVELS[t.key];
    case 'cost':
      return around(RULES.salvagerCosts[t.key]);
    case 'armor':
      return t.key === 'defenseDiceMod' ? [-1, 0] : around(ARMOR_CATALOG[t.id][t.key]);
    case 'weapon': {
      const b = RANGED_WEAPONS[t.id][t.key];
      return t.key === 'range' || t.key === 'ammo' ? around(b ?? 12, 4) : around(b);
    }
    case 'loadout':
      return ['TORCH_PURGER', 'HEAVY_RIVETER'];
    case 'armorSlot':
      return ['MEDIUM', 'HEAVY'];
  }
}

/** Indices de niveaux de chaque cellule (le premier facteur varie le plus lentement). */
export function buildCells(factors: readonly FactorDef[]): number[][] {
  let cells: number[][] = [[]];
  for (const f of factors) {
    const next: number[][] = [];
    for (const c of cells) for (let l = 0; l < f.levels.length; l++) next.push([...c, l]);
    cells = next;
  }
  return factors.length ? cells : [];
}

export function countCells(factors: readonly FactorDef[]): number {
  return factors.length ? factors.reduce((n, f) => n * Math.max(0, f.levels.length), 1) : 0;
}

/** Variante (composition / stats / contrat) correspondant à une cellule. */
export function cellVariant(factors: readonly FactorDef[], levels: readonly number[]): SimVariant {
  const v: SimVariant = { label: '' };
  const labels: string[] = [];
  factors.forEach((f, i) => {
    const level = f.levels[levels[i]];
    const t = f.target;
    labels.push(`${factorLabel(t)} = ${levelLabel(t, level)}`);
    const n = Number(level);
    switch (t.kind) {
      case 'turns':
        v.mission = { ...v.mission, turnsDelta: n };
        break;
      case 'generation':
        v.generation = { ...v.generation, [t.key]: n };
        break;
      case 'balance':
        v.mission = { ...v.mission, balance: { ...v.mission?.balance, [t.key]: n } };
        break;
      case 'cost':
        v.stats = { ...v.stats, costs: { ...v.stats?.costs, [t.key]: n } };
        break;
      case 'armor':
        v.stats = {
          ...v.stats,
          armors: { ...v.stats?.armors, [t.id]: { ...v.stats?.armors?.[t.id], [t.key]: n } },
        };
        break;
      case 'weapon':
        v.stats = {
          ...v.stats,
          weapons: { ...v.stats?.weapons, [t.id]: { ...v.stats?.weapons?.[t.id], [t.key]: n } },
        };
        break;
      case 'loadout':
        v.squad = { ...v.squad, [t.slot]: level as LoadoutId };
        break;
      case 'armorSlot':
        v.squadArmors = { ...v.squadArmors, [t.slot]: level as ArmorId };
        break;
    }
  });
  v.label = labels.join(' · ');
  return v;
}

/** Escouade de base d'un plan : appliquée à toutes les cellules. */
export type BaseSquad = Pick<SimVariant, 'squad' | 'squadArmors'>;

/**
 * Variantes du plan. `base` impose une composition à toutes les cellules ; les facteurs
 * « Dotation » / « Armure » d'un emplacement priment sur elle.
 */
export function experimentVariants(factors: readonly FactorDef[], base?: BaseSquad): SimVariant[] {
  return buildCells(factors).map((c) => {
    const v = cellVariant(factors, c);
    const squad = { ...base?.squad, ...v.squad };
    const squadArmors = { ...base?.squadArmors, ...v.squadArmors };
    return {
      ...v,
      ...(Object.keys(squad).length ? { squad } : {}),
      ...(Object.keys(squadArmors).length ? { squadArmors } : {}),
    };
  });
}

/**
 * Emplacements qui portent un châssis donné dans l'escouade de base : `wearing` (codes),
 * `unknown` (dotation laissée au contrat : châssis variable selon la carte).
 */
export function slotsWearingArmor(
  armor: ArmorId,
  base?: BaseSquad,
): { wearing: string[]; unknown: string[] } {
  const wearing: string[] = [];
  const unknown: string[] = [];
  for (const { code } of SQUAD_SLOTS) {
    const chosen = base?.squadArmors?.[code];
    const loadout = base?.squad?.[code];
    const worn = chosen ?? (loadout ? resolveDefaultArmorForLoadout(loadout) : null);
    if (worn === null) unknown.push(code);
    else if (worn === armor) wearing.push(code);
  }
  return { wearing, unknown };
}

/** Problèmes bloquants d'un plan (facteurs en double, niveaux manquants…). */
export function validateFactors(factors: readonly FactorDef[]): string[] {
  const issues: string[] = [];
  if (factors.length === 0) issues.push('Ajoutez au moins un facteur.');
  const seen = new Set<string>();
  for (const f of factors) {
    const key = factorKey(f.target);
    if (seen.has(key)) issues.push(`« ${factorLabel(f.target)} » est présent deux fois.`);
    seen.add(key);
    if (f.levels.length < 2)
      issues.push(`« ${factorLabel(f.target)} » doit avoir au moins 2 niveaux.`);
    if (new Set(f.levels.map(String)).size !== f.levels.length)
      issues.push(`« ${factorLabel(f.target)} » a des niveaux en double.`);
  }
  if (countCells(factors) > MAX_EXPERIMENT_CELLS)
    issues.push(`Trop de combinaisons (${countCells(factors)} > ${MAX_EXPERIMENT_CELLS}).`);
  return issues;
}

// ---------------------------------------------------------------------------
// Échantillons compacts (sauvegarde légère, analyse)
// ---------------------------------------------------------------------------

export interface ExperimentSample {
  /** Index de cellule. */
  v: number;
  o: 'V' | 'D' | 'A';
  turns: number;
  kills: number;
  lost: number;
  winType: WinType;
  map: string;
}

export function toSamples(results: readonly MatchResult[]): ExperimentSample[] {
  return results.map((r) => ({
    v: r.variantIndex ?? 0,
    o: r.outcome === 'VICTORY' ? 'V' : r.outcome === 'ABORTED' ? 'A' : 'D',
    turns: r.turns,
    kills: r.kills,
    lost: r.salvagersLost,
    winType: r.winType,
    map: r.missionLabel,
  }));
}

/** Format compact de sauvegarde : tables de cartes + une ligne numérique par partie. */
export interface PackedSamples {
  maps: string[];
  winTypes: WinType[];
  /** [cellule, issue (0 V, 1 D, 2 A), tours, abattages, pertes, index de carte] */
  rows: [number, number, number, number, number, number][];
}

const OUTCOME_CODES = ['V', 'D', 'A'] as const;

export function packSamples(samples: readonly ExperimentSample[]): PackedSamples {
  const maps: string[] = [];
  const winTypes: WinType[] = [];
  const index = new Map<string, number>();
  const rows = samples.map((s) => {
    let m = index.get(s.map);
    if (m === undefined) {
      m = maps.length;
      index.set(s.map, m);
      maps.push(s.map);
      winTypes.push(s.winType);
    }
    return [
      s.v,
      OUTCOME_CODES.indexOf(s.o),
      s.turns,
      s.kills,
      s.lost,
      m,
    ] as PackedSamples['rows'][number];
  });
  return { maps, winTypes, rows };
}

export function unpackSamples(p: PackedSamples): ExperimentSample[] {
  return p.rows.map(([v, o, turns, kills, lost, m]) => ({
    v,
    o: OUTCOME_CODES[o] ?? 'A',
    turns,
    kills,
    lost,
    winType: p.winTypes[m],
    map: p.maps[m],
  }));
}

// ---------------------------------------------------------------------------
// Analyse
// ---------------------------------------------------------------------------

export type ExperimentMetric = 'win' | 'losses' | 'turns' | 'kills';

export const METRIC_LABELS: Readonly<Record<ExperimentMetric, string>> = {
  win: 'Taux de victoire',
  losses: 'Pertes moyennes',
  turns: 'Durée moyenne (tours)',
  kills: 'Abattages moyens',
};

/** Vrai si une valeur plus haute de la métrique est favorable aux Ferrailleurs. */
export const METRIC_HIGHER_IS_BETTER: Readonly<Record<ExperimentMetric, boolean>> = {
  win: true,
  losses: false,
  turns: false,
  kills: true,
};

export function metricValue(s: ExperimentSample, m: ExperimentMetric): number {
  switch (m) {
    case 'win':
      return s.o === 'V' ? 1 : 0;
    case 'losses':
      return s.lost;
    case 'turns':
      return s.turns;
    case 'kills':
      return s.kills;
  }
}

export interface Estimate {
  n: number;
  mean: number;
  low: number;
  high: number;
}

function estimate(values: readonly number[], metric: ExperimentMetric): Estimate {
  const n = values.length;
  if (n === 0) return { n: 0, mean: 0, low: 0, high: 0 };
  const sum = values.reduce((a, b) => a + b, 0);
  if (metric === 'win') {
    const w = wilson(sum, n);
    return { n, mean: w.rate, low: w.low, high: w.high };
  }
  const mean = sum / n;
  const variance = n > 1 ? values.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1) : 0;
  const half = (1.96 * Math.sqrt(variance)) / Math.sqrt(n);
  return { n, mean, low: mean - half, high: mean + half };
}

export interface LevelEffect extends Estimate {
  label: string;
  value: FactorLevel;
}

export interface FactorEffect {
  index: number;
  label: string;
  categorical: boolean;
  levels: LevelEffect[];
  /** Part de la variance de la métrique expliquée par ce facteur (0..1). */
  eta2: number;
  /** Écart entre le meilleur et le pire niveau (unités de la métrique). */
  range: number;
  /** Corrélation de Pearson niveau ↔ métrique (facteurs numériques uniquement). */
  r: number | null;
  /** Les intervalles du meilleur et du pire niveau ne se recouvrent pas. */
  significant: boolean;
  best: LevelEffect;
  worst: LevelEffect;
}

export interface InteractionEffect {
  a: number;
  b: number;
  /** Part de la variance expliquée par l'interaction seule (écart au modèle additif). */
  eta2: number;
  /** Moyenne par couple de niveaux [niveau a][niveau b]. */
  grid: Estimate[][];
}

export interface CellEffect extends Estimate {
  index: number;
  levels: number[];
  labels: string[];
}

export interface ExperimentAnalysis {
  metric: ExperimentMetric;
  samples: number;
  overall: Estimate;
  factors: FactorEffect[];
  /** Interactions deux à deux (a < b). */
  interactions: InteractionEffect[];
  /** Cellules triées de la plus favorable à la moins favorable. */
  cells: CellEffect[];
}

function pearson(xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}

export function analyzeExperiment(
  factors: readonly FactorDef[],
  samples: readonly ExperimentSample[],
  metric: ExperimentMetric = 'win',
): ExperimentAnalysis {
  const cells = buildCells(factors);
  const valid = samples.filter((s) => cells[s.v] !== undefined);
  const ys = valid.map((s) => metricValue(s, metric));
  const overall = estimate(ys, metric);
  const grand = overall.mean;
  const ssTotal = ys.reduce((a, y) => a + (y - grand) ** 2, 0);
  const better = METRIC_HIGHER_IS_BETTER[metric];
  const levelOf = (s: ExperimentSample, f: number) => cells[s.v][f];

  const means: number[][] = [];
  const factorEffects: FactorEffect[] = factors.map((f, fi) => {
    const buckets: number[][] = f.levels.map(() => []);
    valid.forEach((s, i) => buckets[levelOf(s, fi)].push(ys[i]));
    const levels = f.levels.map((value, li) => ({
      ...estimate(buckets[li], metric),
      label: levelLabel(f.target, value),
      value,
    }));
    means[fi] = levels.map((l) => l.mean);
    const ssBetween = levels.reduce((a, l) => a + l.n * (l.mean - grand) ** 2, 0);
    const filled = levels.filter((l) => l.n > 0);
    const sorted = [...filled].sort((x, y) => (better ? y.mean - x.mean : x.mean - y.mean));
    const best = sorted[0] ?? levels[0];
    const worst = sorted[sorted.length - 1] ?? levels[0];
    const categorical = isCategorical(f.target);
    return {
      index: fi,
      label: factorLabel(f.target),
      categorical,
      levels,
      eta2: ssTotal > 0 ? ssBetween / ssTotal : 0,
      range: Math.abs(best.mean - worst.mean),
      r: categorical
        ? null
        : pearson(
            valid.map((s) => Number(f.levels[levelOf(s, fi)])),
            ys,
          ),
      significant: filled.length > 1 && (best.low > worst.high || best.high < worst.low),
      best,
      worst,
    };
  });

  const interactions: InteractionEffect[] = [];
  for (let a = 0; a < factors.length; a++) {
    for (let b = a + 1; b < factors.length; b++) {
      const buckets: number[][][] = factors[a].levels.map(() => factors[b].levels.map(() => []));
      valid.forEach((s, i) => buckets[levelOf(s, a)][levelOf(s, b)].push(ys[i]));
      const grid = buckets.map((row) => row.map((vals) => estimate(vals, metric)));
      let ss = 0;
      grid.forEach((row, la) =>
        row.forEach((e, lb) => {
          if (e.n) ss += e.n * (e.mean - means[a][la] - means[b][lb] + grand) ** 2;
        }),
      );
      interactions.push({ a, b, eta2: ssTotal > 0 ? ss / ssTotal : 0, grid });
    }
  }

  const cellBuckets: number[][] = cells.map(() => []);
  valid.forEach((s, i) => cellBuckets[s.v].push(ys[i]));
  const cellEffects: CellEffect[] = cells
    .map((levels, index) => ({
      ...estimate(cellBuckets[index], metric),
      index,
      levels,
      labels: levels.map((l, fi) => levelLabel(factors[fi].target, factors[fi].levels[l])),
    }))
    .filter((c) => c.n > 0)
    .sort((x, y) => (better ? y.mean - x.mean : x.mean - y.mean));

  return {
    metric,
    samples: valid.length,
    overall,
    factors: factorEffects,
    interactions,
    cells: cellEffects,
  };
}

/** Interaction entre deux facteurs (ordre indifférent). */
export function findInteraction(
  analysis: ExperimentAnalysis,
  a: number,
  b: number,
): InteractionEffect | undefined {
  const [x, y] = a < b ? [a, b] : [b, a];
  return analysis.interactions.find((i) => i.a === x && i.b === y);
}
