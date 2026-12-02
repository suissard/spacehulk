import { dirToAngle } from '../game/board';
import type { FxEvent, GameState, Point, VisualEffect } from '../game/types';

export interface RenderAnimState {
  positions: Record<string, { x: number; y: number }>;
  angles: Record<string, number>;
  doorProgress: Record<string, number>;
  missionKey: string;
}

export interface ClickFeedback {
  x: number;
  y: number;
  accepted: boolean;
  start: number;
  expires: number;
}

/** Effets visuels horodatés et secousse d'écran en cours (état propre à l'UI). */
export interface VisualTimeline {
  effects: VisualEffect[];
  shakeUntil: number;
  shakeIntensity: number;
}

export function createVisualTimeline(): VisualTimeline {
  return { effects: [], shakeUntil: 0, shakeIntensity: 0 };
}

/**
 * Horodate les événements émis par le moteur et purge les effets expirés.
 * Pure : renvoie la même référence si rien ne change.
 */
export function pushFxEvents(
  timeline: VisualTimeline,
  events: readonly FxEvent[],
  now: number,
): VisualTimeline {
  const alive = timeline.effects.filter((e) => e.expires > now);
  if (events.length === 0 && alive.length === timeline.effects.length) return timeline;
  const effects = [...alive];
  let { shakeUntil, shakeIntensity } = timeline;
  if (shakeUntil <= now) shakeIntensity = 0;
  for (const ev of events) {
    if (ev.kind === 'EFFECT') {
      effects.push({ ...ev.effect, start: now, expires: now + ev.durationMs });
    } else {
      shakeIntensity = Math.max(shakeIntensity, ev.intensity);
      shakeUntil = Math.max(shakeUntil, now + ev.durationMs);
    }
  }
  return { effects, shakeUntil, shakeIntensity };
}

export interface RenderUiOverlay {
  hoverTile: Point | null;
  /** Effets visuels à dessiner (absents = aucun). */
  visuals?: VisualTimeline;
  clickFeedback: ClickFeedback | null;
  reducedMotion: boolean;
  /** Mode épuré (mobile ou préférence) : masque les pastilles et surcouches secondaires. */
  cleanMode?: boolean;
  /** Sélecteur de porte actif : numérote les portes actionnables sur le plateau. */
  doorPickerOpen?: boolean;
  /** Clés précalculées `(kind, hashPalette)` par code Terminator (null = palette par défaut). */
  terminatorVariantKeys?: Readonly<Record<string, string | null>>;
  /** Facteur d'échelle HiDPI (DPR) courant du canvas pour le cache du plateau statique. */
  dpr?: number;
}

const FRAME_MS_60HZ = 1000 / 60;

/**
 * Convertit un facteur LERP calibré à 60 Hz (`baseAt60Fps`) en facteur indépendant du taux
 * de rafraîchissement (`1 - exp(-k * dt)`), garantissant la même vitesse sur 30/60/120/144 Hz.
 */
export function computeFrameLerpFactor(baseAt60Fps: number, dtMs: number): number {
  if (baseAt60Fps >= 1) return 1;
  if (baseAt60Fps <= 0) return 0;
  const clampedDt = Math.max(0, Math.min(100, Number.isFinite(dtMs) ? dtMs : FRAME_MS_60HZ));
  if (clampedDt === 0) return 0;
  const k = -Math.log(1 - baseAt60Fps) * 60;
  return 1 - Math.exp((-k * clampedDt) / 1000);
}

export function createRenderAnimState(): RenderAnimState {
  return {
    positions: {},
    angles: {},
    doorProgress: {},
    missionKey: '',
  };
}

export function updateRenderAnimations(
  anim: RenderAnimState,
  state: GameState,
  reducedMotion = false,
  dtMs: number = FRAME_MS_60HZ,
): void {
  const missionKey = `${state.mission.id}:${state.started}:${state.marines.length}`;
  if (anim.missionKey !== missionKey) {
    anim.positions = {};
    anim.angles = {};
    anim.doorProgress = {};
    anim.missionKey = missionKey;
  }

  const lerpPos = reducedMotion ? 1 : computeFrameLerpFactor(0.24, dtMs);
  const lerpAngle = reducedMotion ? 1 : computeFrameLerpFactor(0.25, dtMs);
  const lerpDoor = reducedMotion ? 1 : computeFrameLerpFactor(0.18, dtMs);

  for (const m of state.marines) {
    if (!m.alive) continue;
    let pos = anim.positions[m.id];
    if (!pos) {
      pos = { x: m.x, y: m.y };
      anim.positions[m.id] = pos;
      anim.angles[m.id] = dirToAngle(m.dir);
    }
    pos.x += (m.x - pos.x) * lerpPos;
    pos.y += (m.y - pos.y) * lerpPos;
    if (Math.abs(m.x - pos.x) < 0.005) pos.x = m.x;
    if (Math.abs(m.y - pos.y) < 0.005) pos.y = m.y;

    const targetAngle = dirToAngle(m.dir);
    let currentAngle = anim.angles[m.id] ?? targetAngle;
    let diff = targetAngle - currentAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    currentAngle += diff * lerpAngle;
    anim.angles[m.id] = currentAngle;
  }

  for (const s of state.stealers) {
    if (!s.alive) continue;
    let pos = anim.positions[s.id];
    if (!pos) {
      pos =
        s.spawnOrigin && !reducedMotion
          ? { x: s.spawnOrigin.x, y: s.spawnOrigin.y }
          : { x: s.x, y: s.y };
      anim.positions[s.id] = pos;
      anim.angles[s.id] = dirToAngle(s.dir);
    }
    pos.x += (s.x - pos.x) * lerpPos;
    pos.y += (s.y - pos.y) * lerpPos;
    if (Math.abs(s.x - pos.x) < 0.005) pos.x = s.x;
    if (Math.abs(s.y - pos.y) < 0.005) pos.y = s.y;
  }

  for (const b of state.blips) {
    if (!b.alive) continue;
    let pos = anim.positions[b.id];
    if (!pos) {
      pos = { x: b.x, y: b.y };
      anim.positions[b.id] = pos;
    }
    pos.x += (b.x - pos.x) * lerpPos;
    pos.y += (b.y - pos.y) * lerpPos;
    if (Math.abs(b.x - pos.x) < 0.005) pos.x = b.x;
    if (Math.abs(b.y - pos.y) < 0.005) pos.y = b.y;
  }

  for (const key of Object.keys(state.doors)) {
    const d = state.doors[key];
    const target = d.open ? 1 : 0;
    let prog = anim.doorProgress[key];
    if (prog === undefined) prog = target;
    prog += (target - prog) * lerpDoor;
    if (Math.abs(target - prog) < 0.01) prog = target;
    anim.doorProgress[key] = prog;
  }
}

export function applyShakeTransform(
  ctx: CanvasRenderingContext2D,
  visuals: Pick<VisualTimeline, 'shakeUntil' | 'shakeIntensity'>,
  now: number,
  reducedMotion = false,
): void {
  if (reducedMotion) return;
  if (now < visuals.shakeUntil && visuals.shakeIntensity > 0) {
    const mag = visuals.shakeIntensity * ((visuals.shakeUntil - now) / 260);
    ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
  }
}

export function drawEffects(
  ctx: CanvasRenderingContext2D,
  effects: readonly VisualEffect[],
  tileSize: number,
  now: number,
  cleanMode = false,
): void {
  for (const ef of effects) {
    if (ef.expires <= now) continue;
    const p = Math.min(
      1,
      Math.max(0, (now - (ef.start || now)) / Math.max(1, ef.expires - (ef.start || now - 1))),
    );

    if (ef.type === 'LASER') {
      const sx = (ef.x1 + 0.5) * tileSize;
      const sy = (ef.y1 + 0.5) * tileSize;
      const burst =
        ef.burst && ef.burst.length > 0
          ? ef.burst
          : [
              {
                ex: ef.x2 + 0.5,
                ey: ef.y2 + 0.5,
                delay: 0,
                hitWall: !ef.hit,
                hitTarget: ef.hit,
              },
            ];

      ctx.save();
      const travelDur = 0.44;
      for (const b of burst) {
        const bx = b.ex * tileSize;
        const by = b.ey * tileSize;
        const localT = (p - b.delay) / travelDur;

        if (localT >= 0 && localT <= 1) {
          // Traînée jaune de la balle en vol
          const tailT = Math.max(0, localT - 0.36);
          const xStart = sx + (bx - sx) * tailT;
          const yStart = sy + (by - sy) * tailT;
          const xEnd = sx + (bx - sx) * localT;
          const yEnd = sy + (by - sy) * localT;

          ctx.globalAlpha = 0.95;
          ctx.strokeStyle = ef.color || '#facc15';
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(xStart, yStart);
          ctx.lineTo(xEnd, yEnd);
          ctx.stroke();

          ctx.strokeStyle = '#fef9c3';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(xStart, yStart);
          ctx.lineTo(xEnd, yEnd);
          ctx.stroke();

          // Flash de bouche jaune à la sortie du canon
          if (localT < 0.45) {
            const mAlpha = (1 - localT / 0.45) * 0.85;
            ctx.globalAlpha = mAlpha;
            ctx.fillStyle = '#fef08a';
            ctx.beginPath();
            ctx.arc(
              sx + (bx - sx) * 0.08,
              sy + (by - sy) * 0.08,
              Math.max(2, tileSize * 0.18 * (1 - localT)),
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
        } else if (localT > 1 && p < 1) {
          // Impact : la balle disparaît dans un éclat sur le mur ou la cible
          const impactSpan = Math.max(0.15, 1 - (b.delay + travelDur));
          const sp = Math.min(1, Math.max(0, (p - (b.delay + travelDur)) / impactSpan));
          const fade = 1 - sp;

          if (b.hitWall) {
            // Éclat lumineux d'impact métallique contre le mur
            ctx.globalAlpha = fade;
            ctx.fillStyle = '#fef9c3';
            ctx.beginPath();
            ctx.arc(bx, by, Math.max(1.5, tileSize * 0.16 * (1 - sp * 0.65)), 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 1.6;
            const backAngle = Math.atan2(sy - by, sx - bx);
            for (let s = -2; s <= 2; s++) {
              const a = backAngle + s * 0.42 + sp * 0.25 * (s % 2 === 0 ? 1 : -1);
              const r1 = tileSize * 0.06 * sp;
              const r2 = tileSize * (0.24 + (Math.abs(s) % 2) * 0.08) * (0.35 + sp * 0.65);
              ctx.beginPath();
              ctx.moveTo(bx + Math.cos(a) * r1, by + Math.sin(a) * r1);
              ctx.lineTo(bx + Math.cos(a) * r2, by + Math.sin(a) * r2);
              ctx.stroke();
            }
          } else if (b.hitTarget) {
            ctx.globalAlpha = fade;
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 1.8;
            for (let i = 0; i < 4; i++) {
              const a = (i / 4) * Math.PI * 2 + sp + b.delay * 5;
              const r1 = tileSize * 0.1 * sp;
              const r2 = tileSize * 0.34 * sp;
              ctx.beginPath();
              ctx.moveTo(bx + Math.cos(a) * r1, by + Math.sin(a) * r1);
              ctx.lineTo(bx + Math.cos(a) * r2, by + Math.sin(a) * r2);
              ctx.stroke();
            }
          }
        }
      }
      ctx.restore();
    } else if (ef.type === 'FLAME_BURST') {
      const sx = (ef.x1 + 0.5) * tileSize;
      const sy = (ef.y1 + 0.5) * tileSize;
      const ex = (ef.x2 + 0.5) * tileSize;
      const ey = (ef.y2 + 0.5) * tileSize;
      ctx.save();
      ctx.globalAlpha = 1 - p;
      const grad = ctx.createLinearGradient(sx, sy, ex, ey);
      grad.addColorStop(0, '#fef08a');
      grad.addColorStop(0.5, '#f97316');
      grad.addColorStop(1, '#dc2626');
      ctx.strokeStyle = grad;
      ctx.lineWidth = tileSize * (0.4 + p * 0.5);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(
        sx + (ex - sx) * Math.min(1, p * 1.6),
        sy + (ey - sy) * Math.min(1, p * 1.6),
      );
      ctx.stroke();

      ctx.fillStyle = 'rgba(251, 146, 60, 0.55)';
      ctx.beginPath();
      ctx.arc(ex, ey, tileSize * 1.3 * p, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (ef.type === 'MELEE_SLASH') {
      const cx = (ef.x + 0.5) * tileSize;
      const cy = (ef.y + 0.5) * tileSize;
      ctx.save();
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3;
      const r = tileSize * (0.28 + p * 0.35);
      ctx.beginPath();
      ctx.moveTo(cx - r, cy - r);
      ctx.lineTo(cx + r, cy + r);
      ctx.moveTo(cx + r, cy - r);
      ctx.lineTo(cx - r, cy + r);
      ctx.stroke();
      ctx.restore();
    } else if (ef.type === 'RADAR_PING') {
      const cx = (ef.x + 0.5) * tileSize;
      const cy = (ef.y + 0.5) * tileSize;
      ctx.save();
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = ef.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, tileSize * (0.3 + p * 1.1), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (ef.type === 'TEXT') {
      if (cleanMode) continue;
      // Apparition « pop » (dépassement puis retour), montée et fondu en fin de vie
      const pop = p < 0.18 ? 0.5 + (p / 0.18) * 0.75 : p < 0.3 ? 1.25 - ((p - 0.18) / 0.12) * 0.25 : 1;
      const alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      const size = Math.max(10, Math.floor(tileSize * 0.4));
      const tx = (ef.x + 0.5) * tileSize;
      const ty = (ef.y + 0.2 - easeOutQuad(p) * 0.7) * tileSize;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(tx, ty);
      ctx.scale(pop, pop);
      ctx.font = `900 ${size}px Orbitron`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2.5, size * 0.22);
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.strokeText(ef.text, 0, 0);
      ctx.shadowColor = ef.color;
      ctx.shadowBlur = size * 0.6;
      ctx.fillStyle = ef.color;
      ctx.fillText(ef.text, 0, 0);
      ctx.restore();
    } else if (ef.type === 'KILL_BURST') {
      drawKillBurst(ctx, ef.x, ef.y, ef.color, p, tileSize);
    }
  }
}

function easeOutQuad(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

/**
 * Onde de choc + gerbe d'ichor déterministe (angles fixes : pas de Math.random,
 * pour que l'effet soit stable d'une image à l'autre).
 */
export function drawKillBurst(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  p: number,
  tileSize: number,
): void {
  const cx = (x + 0.5) * tileSize;
  const cy = (y + 0.5) * tileSize;
  const e = easeOutQuad(p);
  ctx.save();
  // Flash central
  if (p < 0.25) {
    ctx.globalAlpha = (1 - p / 0.25) * 0.9;
    ctx.fillStyle = '#fefce8';
    ctx.beginPath();
    ctx.arc(cx, cy, tileSize * (0.2 + p * 1.2), 0, Math.PI * 2);
    ctx.fill();
  }
  // Onde de choc
  ctx.globalAlpha = Math.max(0, 1 - p) * 0.9;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, tileSize * 0.09 * (1 - p));
  ctx.beginPath();
  ctx.arc(cx, cy, tileSize * (0.25 + e * 0.75), 0, Math.PI * 2);
  ctx.stroke();
  // Gouttes d'ichor projetées (légère gravité)
  const drops = 10;
  ctx.fillStyle = color;
  for (let i = 0; i < drops; i++) {
    const a = (i / drops) * Math.PI * 2 + (i % 3) * 0.35;
    const reach = tileSize * (0.45 + ((i * 7) % 5) * 0.12) * e;
    const dx = Math.cos(a) * reach;
    const dy = Math.sin(a) * reach + tileSize * 0.35 * p * p;
    const r = Math.max(1, tileSize * (0.075 - ((i * 3) % 4) * 0.012) * (1 - p * 0.6));
    ctx.globalAlpha = Math.max(0, 1 - p);
    ctx.beginPath();
    ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawClickFeedback(
  ctx: CanvasRenderingContext2D,
  feedback: ClickFeedback | null,
  tileSize: number,
  now: number,
  reducedMotion = false,
): void {
  if (!feedback || feedback.expires <= now) return;
  const p = Math.min(
    1,
    Math.max(0, (now - feedback.start) / Math.max(1, feedback.expires - feedback.start)),
  );
  const alpha = 1 - p;
  const px = feedback.x * tileSize;
  const py = feedback.y * tileSize;

  ctx.save();
  if (feedback.accepted) {
    const pad = reducedMotion ? 2 : 2 + p * 4;
    ctx.strokeStyle = `rgba(74, 222, 128, ${alpha * 0.9})`;
    ctx.fillStyle = `rgba(74, 222, 128, ${alpha * 0.22})`;
    ctx.lineWidth = 2;
    ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
    ctx.strokeRect(px + pad, py + pad, Math.max(4, tileSize - pad * 2), Math.max(4, tileSize - pad * 2));
  } else {
    ctx.fillStyle = `rgba(239, 68, 68, ${alpha * 0.28})`;
    ctx.strokeStyle = `rgba(248, 113, 113, ${alpha * 0.95})`;
    ctx.lineWidth = 2;
    ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
    ctx.strokeRect(px + 2.5, py + 2.5, tileSize - 5, tileSize - 5);

    const inset = tileSize * 0.28;
    ctx.beginPath();
    ctx.moveTo(px + inset, py + inset);
    ctx.lineTo(px + tileSize - inset, py + tileSize - inset);
    ctx.moveTo(px + tileSize - inset, py + inset);
    ctx.lineTo(px + inset, py + tileSize - inset);
    ctx.stroke();
  }
  ctx.restore();
}
