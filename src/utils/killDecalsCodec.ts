/**
 * Modèle de données et sérialisation compacte/versionnée des décals persistants.
 * Module pur sans dépendance Canvas/DOM/render afin d'éviter tout cycle entre couches.
 */

export type KillDecalKind = 'SHOT_SPLASH' | 'BOUNCE_TRAIL' | 'WALL_EXPLOSION' | 'CORPSE';

export interface KillDecal {
  readonly id: number;
  readonly kind: KillDecalKind;
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly scale: number;
  /** Opacité semi-transparente strictement bornée dans [0.30, 0.45]. */
  readonly opacity: number;
  readonly seed: number;
  readonly bodyId: string;
  /** Horodatage d'apparition (ms) pour synchronisation avec la projection. */
  readonly appearAt?: number;
}

export const MAX_KILL_DECALS = 72;

export const KILL_DECAL_OPACITY = {
  MIN: 0.3,
  MAX: 0.45,
} as const;

export const KILL_DECALS_COMPACT_VERSION = 1;

export type CompactKillDecalCode = 's' | 'b' | 'e' | 'c';

export type CompactKillDecalTuple = readonly [
  CompactKillDecalCode,
  number,
  number,
  number,
  number,
  number,
  number,
  string,
];

export interface CompactKillDecalEnvelope {
  readonly v: number;
  readonly items: readonly CompactKillDecalTuple[];
}

const KIND_TO_CODE: Readonly<Record<KillDecalKind, CompactKillDecalCode>> = {
  SHOT_SPLASH: 's',
  BOUNCE_TRAIL: 'b',
  WALL_EXPLOSION: 'e',
  CORPSE: 'c',
};

const CODE_TO_KIND: Readonly<Record<CompactKillDecalCode, KillDecalKind>> = {
  s: 'SHOT_SPLASH',
  b: 'BOUNCE_TRAIL',
  e: 'WALL_EXPLOSION',
  c: 'CORPSE',
};

export function clampKillDecalOpacity(value: number): number {
  if (!Number.isFinite(value)) return KILL_DECAL_OPACITY.MIN;
  return Math.min(KILL_DECAL_OPACITY.MAX, Math.max(KILL_DECAL_OPACITY.MIN, value));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Ajoute des décals à la couche persistante en appliquant strictement le plafond FIFO
 * (`MAX_KILL_DECALS`, les plus anciens disparaissent).
 */
export function appendKillDecals(
  existing: readonly KillDecal[],
  incoming: readonly KillDecal[],
  maxEntries: number = MAX_KILL_DECALS,
): KillDecal[] {
  const cap = Math.max(1, Math.floor(maxEntries));
  if (incoming.length === 0) {
    return existing.length <= cap ? [...existing] : existing.slice(-cap);
  }
  const combined = [...existing, ...incoming];
  return combined.length <= cap ? combined : combined.slice(-cap);
}

/** Sérialise la couche de décals dans un format JSON compact, versionné et borné (aucune image). */
export function serializeCompactKillDecals(
  decals: readonly KillDecal[],
): CompactKillDecalEnvelope {
  const bounded = decals.slice(-MAX_KILL_DECALS);
  const items: CompactKillDecalTuple[] = bounded.map((d) => [
    KIND_TO_CODE[d.kind],
    round2(d.x),
    round2(d.y),
    round2(d.angle),
    round2(d.scale),
    round2(clampKillDecalOpacity(d.opacity)),
    d.seed >>> 0,
    d.bodyId.slice(0, 24),
  ]);
  return { v: KILL_DECALS_COMPACT_VERSION, items };
}

/** Désérialise et borne une enveloppe compacte de décals ; tolère l'absence ou la corruption partielle. */
export function parseCompactKillDecals(raw: unknown): KillDecal[] {
  if (!raw || typeof raw !== 'object') return [];
  const obj = raw as { v?: unknown; items?: unknown };
  if (obj.v !== KILL_DECALS_COMPACT_VERSION || !Array.isArray(obj.items)) return [];

  const out: KillDecal[] = [];
  let nextId = 1;
  for (const item of obj.items) {
    if (!Array.isArray(item) || item.length < 8) continue;
    const [code, x, y, angle, scale, opacity, seed, bodyId] = item as unknown[];
    if (typeof code !== 'string' || !(code in CODE_TO_KIND)) continue;
    if (
      typeof x !== 'number' ||
      !Number.isFinite(x) ||
      typeof y !== 'number' ||
      !Number.isFinite(y) ||
      typeof angle !== 'number' ||
      !Number.isFinite(angle) ||
      typeof scale !== 'number' ||
      !Number.isFinite(scale) ||
      scale <= 0 ||
      typeof opacity !== 'number' ||
      !Number.isFinite(opacity) ||
      typeof seed !== 'number' ||
      !Number.isFinite(seed) ||
      typeof bodyId !== 'string'
    ) {
      continue;
    }
    out.push({
      id: nextId++,
      kind: CODE_TO_KIND[code as CompactKillDecalCode],
      x,
      y,
      angle,
      scale: Math.min(2.5, Math.max(0.3, scale)),
      opacity: clampKillDecalOpacity(opacity),
      seed: seed >>> 0,
      bodyId: bodyId.slice(0, 24) || 'spored_host',
    });
  }

  return out.length <= MAX_KILL_DECALS ? out : out.slice(-MAX_KILL_DECALS);
}
