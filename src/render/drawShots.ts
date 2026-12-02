import { SHOT_FX_PROFILES, toShotFxSpec, type ShotFxSpec, type ShotImpact } from '../game/shotFx';
import type { ShotTracer, VisualEffect } from '../game/types';

type ShotEffect = Extract<VisualEffect, { type: 'LASER' }>;
type TorchEffect = Extract<VisualEffect, { type: 'TORCH_BURST' }>;

/** Apparence historique (Riveteuse lourde jaune/ambre) pour les effets émis sans profil. */
const LEGACY_FX: ShotFxSpec = toShotFxSpec(SHOT_FX_PROFILES.heavy_riveter);
/** Ancienne part du vol dans la durée de l'effet, quand aucun profil n'est fourni. */
const LEGACY_TRAVEL_FRACTION = 0.44;

/** Bruit déterministe [-1..1] (pas de Math.random : rendu stable d'une image à l'autre). */
function hashNoise(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

interface Seg {
  sx: number;
  sy: number;
  bx: number;
  by: number;
  /** Vecteur unitaire de tir et sa perpendiculaire. */
  ux: number;
  uy: number;
  px: number;
  py: number;
  len: number;
}

function segment(sx: number, sy: number, bx: number, by: number): Seg {
  const len = Math.max(1, Math.hypot(bx - sx, by - sy));
  const ux = (bx - sx) / len;
  const uy = (by - sy) / len;
  return { sx, sy, bx, by, ux, uy, px: -uy, py: ux, len };
}

/** Trace un trait doublé : halo coloré large puis cœur clair fin. */
function glowLine(
  ctx: CanvasRenderingContext2D,
  pts: readonly [number, number][],
  width: number,
  fx: ShotFxSpec,
  alpha: number,
): void {
  if (pts.length < 2 || alpha <= 0) return;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (fx.glow > 0) {
    ctx.globalAlpha = alpha * fx.glow * 0.35;
    ctx.strokeStyle = fx.color;
    ctx.lineWidth = width * 3;
    path();
    ctx.stroke();
  }
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = fx.color;
  ctx.lineWidth = width;
  path();
  ctx.stroke();
  ctx.strokeStyle = fx.coreColor ?? '#fef9c3';
  ctx.lineWidth = Math.max(0.8, width * 0.42);
  path();
  ctx.stroke();
}

function glowDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fx: ShotFxSpec,
  alpha: number,
): void {
  if (r <= 0 || alpha <= 0) return;
  if (fx.glow > 0) {
    ctx.globalAlpha = alpha * fx.glow * 0.3;
    ctx.fillStyle = fx.color;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fx.color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = fx.coreColor ?? '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.5, 0, Math.PI * 2);
  ctx.fill();
}

/** Ligne brisée électrique entre deux points (amplitude en px, re-tirée toutes les ~40 ms). */
function zigzag(
  s: Seg,
  t: number,
  amp: number,
  frame: number,
  seed: number,
  tileSize: number,
): [number, number][] {
  const reach = s.len * t;
  const n = Math.max(3, Math.round(reach / (tileSize * 0.35)));
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    // Amplitude nulle aux extrémités (accroche au canon et à la cible)
    const env = Math.sin(Math.PI * k);
    const off = i === 0 || i === n ? 0 : hashNoise(i + seed * 13, frame) * amp * env;
    pts.push([s.sx + s.ux * reach * k + s.px * off, s.sy + s.uy * reach * k + s.py * off]);
  }
  return pts;
}

function drawMuzzle(ctx: CanvasRenderingContext2D, s: Seg, fx: ShotFxSpec, t: number, tileSize: number): void {
  if (fx.muzzle <= 0 || t >= 0.45) return;
  const a = (1 - t / 0.45) * 0.85;
  const r = Math.max(2, tileSize * fx.muzzle * (1 - t));
  const off = Math.min(tileSize * 0.3, s.len * 0.08);
  glowDot(ctx, s.sx + s.ux * off, s.sy + s.uy * off, r, fx, a);
}

/** Point d'une trajectoire courbe (micro-missile) : quadratique décalée latéralement. */
function curvePoint(s: Seg, t: number, bend: number): [number, number] {
  const lateral = 4 * t * (1 - t) * bend;
  return [s.sx + s.ux * s.len * t + s.px * lateral, s.sy + s.uy * s.len * t + s.py * lateral];
}

function drawFlight(
  ctx: CanvasRenderingContext2D,
  s: Seg,
  fx: ShotFxSpec,
  t: number,
  index: number,
  timeMs: number,
  tileSize: number,
): void {
  const w = Math.max(1, fx.width * tileSize);
  const at = (k: number): [number, number] => [s.sx + s.ux * s.len * k, s.sy + s.uy * s.len * k];

  switch (fx.kind) {
    case 'LASER': {
      // Faisceau qui s'étire quasi instantanément puis reste allumé (scintillement)
      const flick = 1 + Math.sin(timeMs / 14 + index) * 0.12;
      glowLine(ctx, [at(0), at(t)], w * flick, fx, 0.95);
      break;
    }
    case 'LIGHTNING': {
      const frame = Math.floor(timeMs / 40);
      const amp = fx.wobble * tileSize;
      glowLine(ctx, zigzag(s, t, amp, frame, index, tileSize), w, fx, 0.95);
      // Ramification secondaire plus fine
      glowLine(ctx, zigzag(s, t * 0.7, amp * 0.6, frame + 7, index + 5, tileSize), w * 0.5, fx, 0.6);
      break;
    }
    case 'PLASMA': {
      const [hx, hy] = at(t);
      const pulse = 1 + Math.sin(timeMs / 30 + index) * 0.1;
      glowLine(ctx, [at(Math.max(0, t - fx.trail)), [hx, hy]], w * 0.5, fx, 0.45);
      glowDot(ctx, hx, hy, (w / 2) * pulse, fx, 1);
      break;
    }
    case 'RAIL': {
      // Trait instantané, puis sillage hélicoïdal qui se déroule derrière
      glowLine(ctx, [at(0), at(t)], w, fx, 1);
      const amp = fx.wobble * tileSize;
      const turns = Math.max(2, s.len / (tileSize * 0.4));
      const pts: [number, number][] = [];
      const steps = Math.max(8, Math.round(turns * 6));
      for (let i = 0; i <= steps; i++) {
        const k = (i / steps) * t;
        const off = Math.sin(k * turns * Math.PI * 2) * amp;
        pts.push([s.sx + s.ux * s.len * k + s.px * off, s.sy + s.uy * s.len * k + s.py * off]);
      }
      glowLine(ctx, pts, Math.max(1, w * 0.35), { ...fx, glow: 0 }, 0.7);
      break;
    }
    case 'SONIC': {
      // Arc d'onde centré sur le tireur, qui s'élargit en avançant
      const r = s.len * t;
      if (r < 2) break;
      const ang = Math.atan2(s.uy, s.ux);
      // Front d'onde de hauteur bornée (≈ 0,6 → 1,4 case), quelle que soit la distance
      const span = Math.min(1.2, (tileSize * (0.3 + t * 0.4)) / r);
      ctx.lineCap = 'round';
      ctx.globalAlpha = (1 - t * 0.6) * fx.glow * 0.4;
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = w * 3;
      ctx.beginPath();
      ctx.arc(s.sx, s.sy, r, ang - span, ang + span);
      ctx.stroke();
      ctx.globalAlpha = 1 - t * 0.6;
      ctx.strokeStyle = fx.coreColor ?? fx.color;
      ctx.lineWidth = w * (1 + t);
      ctx.beginPath();
      ctx.arc(s.sx, s.sy, r, ang - span, ang + span);
      ctx.stroke();
      break;
    }
    case 'GRAVITY': {
      const [hx, hy] = at(t);
      const r = w / 2;
      // Anneau de distorsion tournant + traînée de particules aspirées
      for (let i = 0; i < 6; i++) {
        const k = Math.max(0, t - fx.trail * (i / 6));
        const [qx, qy] = at(k);
        const jitter = hashNoise(i, index) * r * 0.8;
        ctx.globalAlpha = 0.5 * (1 - i / 6);
        ctx.fillStyle = fx.color;
        ctx.beginPath();
        ctx.arc(qx + s.px * jitter, qy + s.py * jitter, Math.max(1, r * 0.18), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = fx.glow * 0.35;
      ctx.fillStyle = fx.color;
      ctx.beginPath();
      ctx.arc(hx, hy, r * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = fx.coreColor ?? '#020617';
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = Math.max(1, r * 0.25);
      ctx.setLineDash([r * 0.6, r * 0.4]);
      ctx.lineDashOffset = -timeMs / 12;
      ctx.beginPath();
      ctx.arc(hx, hy, r * 1.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    }
    case 'MISSILE': {
      // Courbure alternée, bornée par la longueur du trajet (pas de boucle sur tir court)
      const bend =
        (index % 2 === 0 ? 1 : -1) *
        Math.min(fx.wobble * tileSize * (0.6 + (index % 3) * 0.2), s.len * 0.25);
      const tail = Math.max(0, t - fx.trail);
      const pts: [number, number][] = [];
      const steps = 10;
      for (let i = 0; i <= steps; i++) pts.push(curvePoint(s, tail + ((t - tail) * i) / steps, bend));
      // Fumée grise puis tête incandescente
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = w * 1.4;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const [x, y] of pts) ctx.lineTo(x, y);
      ctx.stroke();
      const [hx, hy] = pts[pts.length - 1];
      glowDot(ctx, hx, hy, w * 0.6, fx, 1);
      break;
    }
    case 'NEEDLE':
    case 'BULLET':
    case 'FLAME':
    default: {
      const tailT = Math.max(0, t - fx.trail);
      glowLine(ctx, [at(tailT), at(t)], w, fx, 0.95);
      break;
    }
  }
}

/** Faisceaux et arcs restent visibles pendant l'impact, en s'éteignant. */
function drawLinger(
  ctx: CanvasRenderingContext2D,
  s: Seg,
  fx: ShotFxSpec,
  sp: number,
  index: number,
  timeMs: number,
  tileSize: number,
): void {
  const w = Math.max(1, fx.width * tileSize);
  const fade = 1 - sp;
  if (fx.kind === 'LASER') {
    glowLine(ctx, [[s.sx, s.sy], [s.bx, s.by]], w * (1 - sp * 0.7), fx, fade);
  } else if (fx.kind === 'LIGHTNING') {
    const frame = Math.floor(timeMs / 40);
    glowLine(ctx, zigzag(s, 1, fx.wobble * tileSize, frame, index, tileSize), w, fx, fade);
  } else if (fx.kind === 'RAIL') {
    glowLine(ctx, [[s.sx, s.sy], [s.bx, s.by]], w * (1 - sp), fx, fade * 0.8);
  }
}

function drawImpact(
  ctx: CanvasRenderingContext2D,
  kind: ShotImpact,
  bx: number,
  by: number,
  sp: number,
  fx: ShotFxSpec,
  s: Seg,
  b: Pick<ShotTracer, 'hitWall' | 'hitTarget' | 'delay'>,
  tileSize: number,
): void {
  const fade = 1 - sp;
  const core = fx.coreColor ?? '#fef9c3';
  const size = Math.max(0.5, fx.width / 0.09);
  ctx.lineCap = 'round';
  switch (kind) {
    case 'SPLASH': {
      const r = tileSize * (fx.width * 0.6 + sp * 0.45);
      glowDot(ctx, bx, by, r * (1 - sp * 0.4), fx, fade * 0.9);
      ctx.globalAlpha = fade;
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = Math.max(1, tileSize * 0.05);
      ctx.beginPath();
      ctx.arc(bx, by, r * 1.6, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'SCORCH': {
      glowDot(ctx, bx, by, tileSize * 0.14 * (1 - sp * 0.5), fx, fade);
      ctx.globalAlpha = fade * 0.5;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = Math.max(1, tileSize * 0.06);
      ctx.beginPath();
      ctx.arc(bx, by - tileSize * 0.2 * sp, tileSize * (0.12 + sp * 0.2), 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'ARC': {
      const frame = Math.floor((sp * 1000) / 45);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + hashNoise(i, frame);
        const len = tileSize * (0.25 + 0.2 * Math.abs(hashNoise(i + 3, frame)));
        const arcSeg = segment(bx, by, bx + Math.cos(a) * len, by + Math.sin(a) * len);
        glowLine(ctx, zigzag(arcSeg, 1, tileSize * 0.08, frame, i, tileSize), Math.max(1, fx.width * tileSize * 0.6), fx, fade);
      }
      break;
    }
    case 'SHOCKWAVE': {
      for (let i = 0; i < 2; i++) {
        const k = clamp01(sp * 1.2 - i * 0.2);
        if (k <= 0) continue;
        ctx.globalAlpha = (1 - k) * 0.9;
        ctx.strokeStyle = i === 0 ? fx.color : core;
        ctx.lineWidth = Math.max(1, tileSize * 0.08 * (1 - k));
        ctx.beginPath();
        ctx.arc(bx, by, tileSize * (0.15 + k * 0.6), 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'IMPLOSION': {
      // L'anneau se contracte vers le centre, puis un éclair final
      const r = tileSize * 0.9 * (1 - sp);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = Math.max(1, tileSize * 0.07);
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(1, r), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = fx.coreColor ?? '#020617';
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(1, tileSize * 0.18 * (1 - sp)), 0, Math.PI * 2);
      ctx.fill();
      if (sp > 0.75) glowDot(ctx, bx, by, tileSize * 0.3 * (sp - 0.75) * 4, { ...fx, coreColor: '#ffffff' }, 1 - (sp - 0.75) * 4);
      break;
    }
    case 'EXPLOSION': {
      const r = tileSize * (0.15 + Math.sqrt(sp) * 0.45);
      ctx.globalAlpha = fade * 0.85;
      ctx.fillStyle = fx.color;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = fade;
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(bx, by, r * 0.5 * (1 - sp), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = fade * 0.5;
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = Math.max(1, tileSize * 0.05);
      ctx.beginPath();
      ctx.arc(bx, by, r * 1.3, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'SPARKS':
    default: {
      if (b.hitWall) {
        // Éclat métallique contre le mur, gerbe renvoyée vers le tireur
        ctx.globalAlpha = fade;
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(bx, by, Math.max(1.5, tileSize * 0.16 * size * 0.7 * (1 - sp * 0.65)), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 1.6;
        const backAngle = Math.atan2(s.sy - by, s.sx - bx);
        for (let k = -2; k <= 2; k++) {
          const a = backAngle + k * 0.42 + sp * 0.25 * (k % 2 === 0 ? 1 : -1);
          const r1 = tileSize * 0.06 * sp;
          const r2 = tileSize * (0.24 + (Math.abs(k) % 2) * 0.08) * (0.35 + sp * 0.65);
          ctx.beginPath();
          ctx.moveTo(bx + Math.cos(a) * r1, by + Math.sin(a) * r1);
          ctx.lineTo(bx + Math.cos(a) * r2, by + Math.sin(a) * r2);
          ctx.stroke();
        }
      } else if (b.hitTarget) {
        ctx.globalAlpha = fade;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 1.8;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + sp + b.delay * 5;
          ctx.beginPath();
          ctx.moveTo(bx + Math.cos(a) * tileSize * 0.1 * sp, by + Math.sin(a) * tileSize * 0.1 * sp);
          ctx.lineTo(bx + Math.cos(a) * tileSize * 0.34 * sp, by + Math.sin(a) * tileSize * 0.34 * sp);
          ctx.stroke();
        }
      }
      break;
    }
  }
}

/**
 * Salve d'une arme de tir, selon son profil visuel (`ef.fx`).
 * `p` : avancement normalisé [0..1] de l'effet sur sa durée totale.
 */
export function drawShotEffect(ctx: CanvasRenderingContext2D, ef: ShotEffect, p: number, tileSize: number): void {
  const fx = ef.fx ?? { ...LEGACY_FX, color: ef.color || LEGACY_FX.color };
  const totalMs = Math.max(1, ef.expires - ef.start);
  const travel = ef.fx ? clamp01(fx.travelMs / totalMs) || 0.01 : LEGACY_TRAVEL_FRACTION;
  const timeMs = p * totalMs;
  const sx = (ef.x1 + 0.5) * tileSize;
  const sy = (ef.y1 + 0.5) * tileSize;
  const burst: readonly ShotTracer[] =
    ef.burst && ef.burst.length > 0
      ? ef.burst
      : [{ ex: ef.x2 + 0.5, ey: ef.y2 + 0.5, delay: 0, hitWall: !ef.hit, hitTarget: ef.hit }];

  ctx.save();
  burst.forEach((b, index) => {
    const s = segment(sx, sy, b.ex * tileSize, b.ey * tileSize);
    const localT = (p - b.delay) / travel;
    if (localT < 0) return;
    if (localT <= 1) {
      drawFlight(ctx, s, fx, localT, index, timeMs, tileSize);
      if (index === 0 || fx.kind !== 'NEEDLE') drawMuzzle(ctx, s, fx, localT, tileSize);
    } else if (p < 1) {
      const impactSpan = Math.max(0.15, 1 - (b.delay + travel));
      const sp = clamp01((p - (b.delay + travel)) / impactSpan);
      drawLinger(ctx, s, fx, sp, index, timeMs, tileSize);
      if (b.hitWall || b.hitTarget) drawImpact(ctx, fx.impact, s.bx, s.by, sp, fx, s, b, tileSize);
    }
  });
  ctx.restore();
}

/** Jet thermique du chalumeau vers la section visée, aux couleurs du profil (ambre-orangé par défaut). */
export function drawTorchEffect(ctx: CanvasRenderingContext2D, ef: TorchEffect, p: number, tileSize: number): void {
  const sx = (ef.x1 + 0.5) * tileSize;
  const sy = (ef.y1 + 0.5) * tileSize;
  const ex = (ef.x2 + 0.5) * tileSize;
  const ey = (ef.y2 + 0.5) * tileSize;
  const core = ef.fx?.coreColor ?? '#fef08a';
  const mid = ef.fx?.color ?? '#f97316';
  const width = ef.fx?.width ?? 0.4;
  ctx.save();
  ctx.globalAlpha = 1 - p;
  const grad = ctx.createLinearGradient(sx, sy, ex, ey);
  grad.addColorStop(0, core);
  grad.addColorStop(0.5, mid);
  grad.addColorStop(1, ef.fx ? mid : '#dc2626');
  ctx.strokeStyle = grad;
  ctx.lineWidth = tileSize * (width + p * 0.5);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + (ex - sx) * Math.min(1, p * 1.6), sy + (ey - sy) * Math.min(1, p * 1.6));
  ctx.stroke();

  ctx.globalAlpha = (1 - p) * 0.55;
  ctx.fillStyle = mid;
  ctx.beginPath();
  ctx.arc(ex, ey, tileSize * 1.3 * p, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
