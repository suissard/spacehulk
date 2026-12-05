import type { UnitD100State } from '../game/types';

export type WoundTier = 0 | 1 | 2 | 3;
export type WoundFaction = 'salvager' | 'spored';
export type WoundMarkKind = 'scratch' | 'drip' | 'burn' | 'crack';

export interface WoundMarkSpec {
  readonly kind: WoundMarkKind;
  /** Coordonnées normalisées dans [-0.26, +0.26] (fraction de `tileSize`). */
  readonly nx: number;
  readonly ny: number;
  readonly angle: number;
  readonly lengthFactor: number;
}

export interface DrawUnitWoundsInput {
  readonly unitId: string;
  readonly faction: WoundFaction;
  readonly rx: number;
  readonly ry: number;
  readonly tileSize: number;
  readonly d100?: UnitD100State;
}

const MAX_WOUND_CACHE_ENTRIES = 128;
const woundPlanCache = new Map<string, readonly WoundMarkSpec[]>();

const TIER_KINDS: Readonly<Record<1 | 2 | 3, readonly WoundMarkKind[]>> = {
  1: ['scratch', 'scratch'],
  2: ['scratch', 'drip', 'burn', 'scratch'],
  3: ['scratch', 'drip', 'burn', 'crack', 'drip', 'burn'],
};

interface FactionWoundPalette {
  readonly scratchDark: string;
  readonly scratchLight: string;
  readonly dripOuter: string;
  readonly dripInner: string;
  readonly burnSoot: string;
  readonly burnEmber: string;
  readonly crackDark: string;
  readonly crackEdge: string;
}

const FACTION_PALETTES: Readonly<Record<WoundFaction, FactionWoundPalette>> = {
  salvager: {
    scratchDark: '#020617',
    scratchLight: '#e2e8f0',
    dripOuter: '#7f1d1d',
    dripInner: '#ef4444',
    burnSoot: 'rgba(12, 10, 9, 0.78)',
    burnEmber: 'rgba(249, 115, 22, 0.55)',
    crackDark: '#020617',
    crackEdge: '#94a3b8',
  },
  spored: {
    scratchDark: '#090d04',
    scratchLight: '#d9f99d',
    dripOuter: '#1a2e05',
    dripInner: '#84cc16',
    burnSoot: 'rgba(12, 10, 9, 0.78)',
    burnEmber: 'rgba(234, 88, 12, 0.55)',
    crackDark: '#020617',
    crackEdge: '#bef264',
  },
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Calcule le palier visuel de blessure (`0` sain, `1` égratigné, `2` amoché, `3` critique/mourant)
 * à partir des PV et de l'intégrité d'armure actuels de l'unité.
 */
export function computeWoundTier(d100?: UnitD100State): WoundTier {
  if (!d100 || d100.maxHp <= 0) return 0;

  const hpRatio = clamp01(d100.hp / d100.maxHp);
  const hasArmor = d100.maxIntegrity > 0;
  const armorRatio = hasArmor ? clamp01(d100.integrity / d100.maxIntegrity) : hpRatio;

  if (hpRatio >= 1 && armorRatio >= 1) return 0;

  const effectiveRatio = hasArmor ? hpRatio * 0.75 + armorRatio * 0.25 : hpRatio;
  if (hpRatio <= 0.25 || effectiveRatio <= 0.25) return 3;
  if (hpRatio <= 0.6 || effectiveRatio <= 0.6) return 2;
  return 1;
}

/** Hachage FNV-1a 32 bits déterministe à partir de l'identifiant d'unité. */
export function hashUnitWoundSeed(unitId: string, faction: WoundFaction): number {
  let h = 2166136261;
  const key = `${faction}:${unitId}`;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Retourne la géométrie normalisée et mise en cache des marques de blessure
 * pour une unité et un palier donnés (zéro allocation à la frame après le premier calcul).
 */
export function getCachedWoundMarks(
  unitId: string,
  faction: WoundFaction,
  tier: WoundTier,
): readonly WoundMarkSpec[] {
  if (tier === 0) return EMPTY_MARKS;

  const cacheKey = `${faction}:${unitId}:${tier}`;
  const cached = woundPlanCache.get(cacheKey);
  if (cached) return cached;

  // Génère toujours les 6 slots depuis la graine propre à l'unité afin que les marques
  // existantes restent stables lors de la progression 1 -> 2 -> 3.
  const baseKey = `${faction}:${unitId}:3`;
  let fullPlan = woundPlanCache.get(baseKey);
  if (!fullPlan) {
    const rng = createMulberry32(hashUnitWoundSeed(unitId, faction));
    const kinds = TIER_KINDS[3];
    const generated: WoundMarkSpec[] = [];
    for (let i = 0; i < kinds.length; i++) {
      // Répartition en quadrants alternés pour éviter l'empilement sur un même pixel
      const sectorAngle = (i * 2.3999632) + rng() * 0.7;
      const radius = 0.06 + rng() * 0.19;
      generated.push({
        kind: kinds[i],
        nx: Math.cos(sectorAngle) * radius,
        ny: Math.sin(sectorAngle) * radius,
        angle: rng() * Math.PI,
        lengthFactor: 0.13 + rng() * 0.08,
      });
    }
    fullPlan = generated;
    storeInCache(baseKey, fullPlan);
  }

  const count = TIER_KINDS[tier].length;
  const slice = count === fullPlan.length ? fullPlan : fullPlan.slice(0, count);
  storeInCache(cacheKey, slice);
  return slice;
}

const EMPTY_MARKS: readonly WoundMarkSpec[] = [];

function storeInCache(key: string, marks: readonly WoundMarkSpec[]): void {
  if (woundPlanCache.size >= MAX_WOUND_CACHE_ENTRIES) {
    const oldest = woundPlanCache.keys().next().value;
    if (oldest !== undefined) woundPlanCache.delete(oldest);
  }
  woundPlanCache.set(key, marks);
}

export function clearWoundCache(): void {
  woundPlanCache.clear();
}

export function getWoundCacheSize(): number {
  return woundPlanCache.size;
}

function drawScratchMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  angle: number,
  lw: number,
  palette: FactionWoundPalette,
): void {
  const dx = Math.cos(angle) * (len * 0.5);
  const dy = Math.sin(angle) * (len * 0.5);
  const ox = -Math.sin(angle) * 0.9;
  const oy = Math.cos(angle) * 0.9;

  ctx.lineCap = 'round';
  ctx.strokeStyle = palette.scratchDark;
  ctx.lineWidth = lw * 1.15;
  ctx.beginPath();
  ctx.moveTo(x - dx, y - dy);
  ctx.lineTo(x + dx, y + dy);
  ctx.stroke();

  ctx.strokeStyle = palette.scratchLight;
  ctx.lineWidth = Math.max(0.9, lw * 0.65);
  ctx.beginPath();
  ctx.moveTo(x - dx + ox, y - dy + oy);
  ctx.lineTo(x + dx + ox, y + dy + oy);
  ctx.stroke();
}

function drawDripMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tileSize: number,
  lw: number,
  palette: FactionWoundPalette,
): void {
  const dropR = Math.max(1.5, tileSize * 0.055);
  const tailLen = Math.max(3.2, tileSize * 0.13);

  ctx.fillStyle = palette.dripOuter;
  ctx.beginPath();
  ctx.arc(x, y, dropR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = palette.dripInner;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.1, lw * 0.95);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + dropR * 0.25, y + tailLen);
  ctx.stroke();
}

function drawBurnMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tileSize: number,
  lw: number,
  palette: FactionWoundPalette,
): void {
  const burnR = Math.max(2.6, tileSize * 0.1);
  ctx.fillStyle = palette.burnSoot;
  ctx.beginPath();
  ctx.arc(x, y, burnR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = palette.burnEmber;
  ctx.lineWidth = Math.max(0.9, lw * 0.75);
  ctx.beginPath();
  ctx.arc(x, y, burnR * 0.88, 0, Math.PI * 2);
  ctx.stroke();
}

function drawCrackMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  angle: number,
  lw: number,
  palette: FactionWoundPalette,
): void {
  const seg = len * 0.45;
  const x1 = x - Math.cos(angle) * seg;
  const y1 = y - Math.sin(angle) * seg;
  const x2 = x + Math.cos(angle + 0.65) * (seg * 0.6);
  const y2 = y + Math.sin(angle + 0.65) * (seg * 0.6);
  const x3 = x + Math.cos(angle - 0.35) * seg;
  const y3 = y + Math.sin(angle - 0.35) * seg;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = palette.crackDark;
  ctx.lineWidth = lw * 1.35;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.stroke();

  ctx.strokeStyle = palette.crackEdge;
  ctx.lineWidth = Math.max(0.85, lw * 0.65);
  ctx.beginPath();
  ctx.moveTo(x1 + 0.7, y1 + 0.7);
  ctx.lineTo(x + 0.7, y + 0.7);
  ctx.lineTo(x2 + 0.7, y2 + 0.7);
  ctx.stroke();
}

/**
 * Dessine les marques de blessure procédurales et déterministes par-dessus le sprite
 * d'un Ferrailleur ou d'un Sporulé, sans allocation par frame ni animation temporelle.
 */
export function drawUnitWounds(
  ctx: CanvasRenderingContext2D,
  input: DrawUnitWoundsInput,
  centeredOrigin = false,
): WoundTier {
  const tier = computeWoundTier(input.d100);
  if (tier === 0 || input.tileSize <= 0) return tier;

  const marks = getCachedWoundMarks(input.unitId, input.faction, tier);
  if (marks.length === 0) return tier;

  const cx = centeredOrigin ? 0 : (input.rx + 0.5) * input.tileSize;
  const cy = centeredOrigin ? 0 : (input.ry + 0.5) * input.tileSize;
  const lw = Math.max(1.2, input.tileSize * 0.045);
  const palette = FACTION_PALETTES[input.faction];

  ctx.save();
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i];
    const x = cx + m.nx * input.tileSize;
    const y = cy + m.ny * input.tileSize;
    const len = m.lengthFactor * input.tileSize;
    switch (m.kind) {
      case 'scratch':
        drawScratchMark(ctx, x, y, len, m.angle, lw, palette);
        break;
      case 'drip':
        drawDripMark(ctx, x, y, input.tileSize, lw, palette);
        break;
      case 'burn':
        drawBurnMark(ctx, x, y, input.tileSize, lw, palette);
        break;
      case 'crack':
        drawCrackMark(ctx, x, y, len, m.angle, lw, palette);
        break;
    }
  }
  ctx.restore();

  return tier;
}
