/**
 * Ressources récupérées en contrat, classées en quatre niveaux de rareté.
 *
 * Chaque objet de butin ramené par un survivant alimente un stock durable
 * (nature × rareté). Les ressources ne servent encore à rien : leur usage
 * (fabrication, améliorations…) sera défini plus tard. Leur valeur en Crédits
 * à l'extraction ne dépend pas de la rareté (économie serveur inchangée).
 * Module pur et déterministe.
 */
import { LOOT_KINDS } from './lootCatalog';
import type { LootItem, LootKind, ResourceRarity } from './types';

export type { ResourceRarity } from './types';

export const RESOURCE_STORAGE_KEY = 'terranullius_resources_v1';
export const RESOURCE_SCHEMA_VERSION = 1 as const;
/** Plafond par case (nature × rareté) : évite toute valeur aberrante en stockage. */
export const MAX_RESOURCE_STACK = 9999;

export const RARITY_ORDER: readonly ResourceRarity[] = ['BASIC', 'RARE', 'EPIC', 'LEGENDARY'];

export interface RarityDef {
  readonly id: ResourceRarity;
  readonly label: string;
  /** Poids de tirage à la génération du butin (sur 100). */
  readonly weight: number;
  readonly color: string;
  readonly textClass: string;
  readonly borderClass: string;
}

export const RARITY_DEFS: Readonly<Record<ResourceRarity, RarityDef>> = {
  BASIC: {
    id: 'BASIC',
    label: 'Basique',
    weight: 60,
    color: '#94a3b8',
    textClass: 'text-slate-200',
    borderClass: 'border-slate-500/80',
  },
  RARE: {
    id: 'RARE',
    label: 'Rare',
    weight: 27,
    color: '#38bdf8',
    textClass: 'text-sky-300',
    borderClass: 'border-sky-500/80',
  },
  EPIC: {
    id: 'EPIC',
    label: 'Épique',
    weight: 10,
    color: '#c084fc',
    textClass: 'text-purple-300',
    borderClass: 'border-purple-500/80',
  },
  LEGENDARY: {
    id: 'LEGENDARY',
    label: 'Légendaire',
    weight: 3,
    color: '#fbbf24',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-400/90',
  },
};

const RARITY_SET: ReadonlySet<string> = new Set(RARITY_ORDER);

export function isResourceRarity(value: unknown): value is ResourceRarity {
  return typeof value === 'string' && RARITY_SET.has(value);
}

/** Rareté d'un objet de butin (anciennes sauvegardes sans rareté : Basique). */
export function getLootRarity(item: Pick<LootItem, 'rarity'>): ResourceRarity {
  return isResourceRarity(item.rarity) ? item.rarity : 'BASIC';
}

/** Tire une rareté à partir d'un nombre uniforme dans [0, 1[. */
export function pickRarity(roll: number): ResourceRarity {
  const total = RARITY_ORDER.reduce((s, r) => s + RARITY_DEFS[r].weight, 0);
  let cursor = Math.min(Math.max(roll, 0), 0.999999) * total;
  for (const r of RARITY_ORDER) {
    const w = RARITY_DEFS[r].weight;
    if (cursor < w) return r;
    cursor -= w;
  }
  return 'BASIC';
}

export type ResourceInventory = Record<LootKind, Record<ResourceRarity, number>>;

export interface ResourceState {
  version: typeof RESOURCE_SCHEMA_VERSION;
  stock: ResourceInventory;
}

function emptyRow(): Record<ResourceRarity, number> {
  return { BASIC: 0, RARE: 0, EPIC: 0, LEGENDARY: 0 };
}

export function createEmptyResourceState(): ResourceState {
  const stock = {} as ResourceInventory;
  for (const k of LOOT_KINDS) stock[k] = emptyRow();
  return { version: RESOURCE_SCHEMA_VERSION, stock };
}

function clampCount(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : 0;
  return Math.max(0, Math.min(MAX_RESOURCE_STACK, n));
}

/** Lit un état stocké : natures et raretés inconnues ignorées, compteurs bornés. */
export function parseResourceState(raw: unknown): ResourceState {
  const state = createEmptyResourceState();
  if (!raw || typeof raw !== 'object') return state;
  const stock = (raw as { stock?: unknown }).stock;
  if (!stock || typeof stock !== 'object') return state;
  for (const k of LOOT_KINDS) {
    const row = (stock as Record<string, unknown>)[k];
    if (!row || typeof row !== 'object') continue;
    for (const r of RARITY_ORDER)
      state.stock[k][r] = clampCount((row as Record<string, unknown>)[r]);
  }
  return state;
}

export interface ResourceGain {
  kind: LootKind;
  rarity: ResourceRarity;
  quantity: number;
}

/** Ajoute au stock les objets extraits ; renvoie le nouvel état et le détail des gains. */
export function addExtractedResources(
  state: ResourceState,
  items: readonly Pick<LootItem, 'kind' | 'rarity'>[],
): { next: ResourceState; gains: ResourceGain[] } {
  const next = parseResourceState(state);
  const gainMap = new Map<string, ResourceGain>();
  for (const item of items) {
    if (!LOOT_KINDS.includes(item.kind)) continue;
    const rarity = getLootRarity(item);
    next.stock[item.kind][rarity] = Math.min(MAX_RESOURCE_STACK, next.stock[item.kind][rarity] + 1);
    const key = `${item.kind}:${rarity}`;
    const g = gainMap.get(key) ?? { kind: item.kind, rarity, quantity: 0 };
    g.quantity += 1;
    gainMap.set(key, g);
  }
  const gains = [...gainMap.values()].sort(
    (a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity),
  );
  return { next, gains };
}

/** Total par rareté, toutes natures confondues. */
export function totalsByRarity(state: ResourceState): Record<ResourceRarity, number> {
  const out = emptyRow();
  for (const k of LOOT_KINDS) for (const r of RARITY_ORDER) out[r] += state.stock[k][r];
  return out;
}

/** Fusion multi-appareils future : on garde le maximum par case (jamais de perte). */
export function mergeResourceStates(a: ResourceState, b: ResourceState): ResourceState {
  const out = createEmptyResourceState();
  for (const k of LOOT_KINDS)
    for (const r of RARITY_ORDER) out.stock[k][r] = Math.max(a.stock[k][r], b.stock[k][r]);
  return out;
}
