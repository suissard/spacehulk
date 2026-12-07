import type { LootKind } from './types';

export interface LootDef {
  readonly kind: LootKind;
  readonly name: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly value: number;
  readonly weight: number;
  readonly color: string;
  readonly accentColor: string;
  /** Recharge immédiate de batterie dorsale à la récupération (si le châssis est alimenté). */
  readonly energyBoost: number;
}

export const LOOT_KINDS: readonly LootKind[] = ['SAMPLE', 'RELIC', 'CAPACITOR'];

export const MAX_LOOT_ITEMS_PER_MISSION = 4;
export const MAX_LOOT_CREDITS_PER_MISSION = 72;

export const LOOT_CATALOG: Readonly<Record<LootKind, LootDef>> = {
  SAMPLE: {
    kind: 'SAMPLE',
    name: 'Échantillon mycélien',
    shortLabel: 'ÉCH',
    description: 'Prélèvement biologique scellé d’épave (10 ¤ à l’extraction).',
    value: 10,
    weight: 50,
    color: '#10b981',
    accentColor: '#a7f3d0',
    energyBoost: 0,
  },
  RELIC: {
    kind: 'RELIC',
    name: 'Relique technique',
    shortLabel: 'REL',
    description: 'Calculateur de bord ancien récupéré intact (18 ¤ à l’extraction).',
    value: 18,
    weight: 25,
    color: '#f59e0b',
    accentColor: '#fde68a',
    energyBoost: 0,
  },
  CAPACITOR: {
    kind: 'CAPACITOR',
    name: 'Capsule d’énergie',
    shortLabel: 'CAP',
    description: 'Cellule de réserve : +15 ÉN immédiat sur batterie dorsale et 8 ¤ à l’extraction.',
    value: 8,
    weight: 25,
    color: '#06b6d4',
    accentColor: '#a5f3fc',
    energyBoost: 15,
  },
};

const VALID_LOOT_KIND_SET: ReadonlySet<string> = new Set(LOOT_KINDS);

export function isLootKind(value: unknown): value is LootKind {
  return typeof value === 'string' && VALID_LOOT_KIND_SET.has(value);
}

/** Assainit une liste d'objets de butin envoyée au règlement économique (bornée en longueur et types). */
export function sanitizeLootList(raw: unknown): LootKind[] {
  if (!Array.isArray(raw)) return [];
  const out: LootKind[] = [];
  for (const entry of raw) {
    if (out.length >= MAX_LOOT_ITEMS_PER_MISSION) break;
    if (isLootKind(entry)) {
      out.push(entry);
    }
  }
  return out;
}

/** Calcule le total de Crédits autorisé pour une liste d'objets de butin (plafonné). */
export function computeLootCredits(kinds: readonly LootKind[]): number {
  let total = 0;
  for (const k of kinds.slice(0, MAX_LOOT_ITEMS_PER_MISSION)) {
    const def = LOOT_CATALOG[k];
    if (def) total += def.value;
  }
  return Math.min(MAX_LOOT_CREDITS_PER_MISSION, Math.max(0, Math.floor(total)));
}
