import { dirToAngle } from '../game/board';
import { createRng } from '../game/rng';
import type { MovePreviewResult } from '../game/movePreview';
import type { FxEvent, GameState, Point, VisualEffect } from '../game/types';
import { drawShotEffect, drawTorchEffect } from './drawShots';
import {
  chainMoveTrack,
  sampleMoveTrackAt,
  type MoveWaypoint,
  type UnitMoveTrack,
} from './moveAnim';
import {
  sampleKillPhysicsAt,
  simulateKillPhysics,
  type KillImpactEvent,
  type KillPhysicsBoard,
  type KillPhysicsSimulation,
} from './killPhysics';
import {
  MAX_KILL_DECALS,
  appendKillDecals,
  buildDecalsFromKillPhysics,
  buildShotSplashDecal,
  type KillDecal,
} from './killDecals';

export interface RenderAnimState {
  positions: Record<string, { x: number; y: number }>;
  angles: Record<string, number>;
  doorProgress: Record<string, number>;
  moveTracks?: Record<string, UnitMoveTrack>;
  consumedMoveSeq?: number;
  missionKey: string;
}

export interface QueuedMovePath {
  seq: number;
  unitId: string;
  waypoints: readonly MoveWaypoint[];
}

export interface ClickFeedback {
  x: number;
  y: number;
  accepted: boolean;
  start: number;
  expires: number;
}

/** Effet visuel résolu côté UI (avec trajectoire pré-calculée pour `KILL_PHYSICS`). */
export type ResolvedVisualEffect = VisualEffect & {
  sim?: KillPhysicsSimulation;
};

/** Effets visuels horodatés et secousse d'écran en cours (état propre à l'UI). */
export interface VisualTimeline {
  effects: ResolvedVisualEffect[];
  shakeUntil: number;
  shakeIntensity: number;
  /** Décals persistants (éclaboussures, traînées, explosions, corps), bornés à MAX_KILL_DECALS. */
  killDecals: KillDecal[];
  nextDecalId: number;
  /** Trajets de déplacement case par case en attente de consommation par la boucle rAF. */
  movePaths?: QueuedMovePath[];
  nextMoveSeq?: number;
}

export function createVisualTimeline(initialDecals: readonly KillDecal[] = []): VisualTimeline {
  const killDecals = appendKillDecals([], initialDecals, MAX_KILL_DECALS);
  const maxId = killDecals.reduce((acc, d) => Math.max(acc, d.id), 0);
  return {
    effects: [],
    shakeUntil: 0,
    shakeIntensity: 0,
    killDecals,
    nextDecalId: maxId + 1,
    movePaths: [],
    nextMoveSeq: 1,
  };
}

/**
 * Horodate les événements émis par le moteur et purge les effets expirés.
 * Pure : renvoie la même référence si rien ne change.
 */
export function pushFxEvents(
  timeline: VisualTimeline,
  events: readonly FxEvent[],
  now: number,
  board?: KillPhysicsBoard | null,
): VisualTimeline {
  const alive = timeline.effects.filter((e) => e.expires > now);
  if (events.length === 0 && alive.length === timeline.effects.length) return timeline;
  const effects: ResolvedVisualEffect[] = [...alive];
  let { shakeUntil, shakeIntensity, nextDecalId } = timeline;
  let nextMoveSeq = timeline.nextMoveSeq ?? 1;
  const newMovePaths: QueuedMovePath[] = [];
  const newDecals: KillDecal[] = [];
  if (shakeUntil <= now) shakeIntensity = 0;
  for (const ev of events) {
    if (ev.kind === 'EFFECT') {
      if (ev.effect.type === 'MOVE_PATH') {
        newMovePaths.push({
          seq: nextMoveSeq++,
          unitId: ev.effect.unitId,
          waypoints: ev.effect.waypoints,
        });
      } else if (ev.effect.type === 'KILL_PHYSICS') {
        const sim = simulateKillPhysics(ev.effect, board ?? null);
        const explosionTail = sim.exploded ? 320 : 120;
        const duration = Math.max(ev.durationMs, sim.durationMs + explosionTail);
        effects.push({
          ...ev.effect,
          start: now,
          expires: now + duration,
          sim,
        });
        const built = buildDecalsFromKillPhysics(
          sim,
          { bodyId: ev.effect.bodyId, seed: ev.effect.seed },
          now,
          nextDecalId,
        );
        newDecals.push(...built.decals);
        nextDecalId = built.nextId;
      } else if (ev.effect.type === 'DECAL_SPLASH') {
        newDecals.push(buildShotSplashDecal(ev.effect, now, nextDecalId++));
      } else {
        effects.push({ ...ev.effect, start: now, expires: now + ev.durationMs });
      }
    } else {
      shakeIntensity = Math.max(shakeIntensity, ev.intensity);
      shakeUntil = Math.max(shakeUntil, now + ev.durationMs);
    }
  }
  const killDecals =
    newDecals.length > 0
      ? appendKillDecals(timeline.killDecals, newDecals, MAX_KILL_DECALS)
      : timeline.killDecals;
  const movePaths =
    newMovePaths.length > 0
      ? [...(timeline.movePaths ?? []), ...newMovePaths].slice(-16)
      : timeline.movePaths;
  return { effects, shakeUntil, shakeIntensity, killDecals, nextDecalId, movePaths, nextMoveSeq };
}

export interface RenderMovePreview {
  preview: MovePreviewResult;
  armed: boolean;
  inputMode: 'mouse' | 'touch';
}

export interface RenderUiOverlay {
  hoverTile: Point | null;
  /** Clé du sas survolé (surbrillance de la pastille porte). */
  hoveredDoorKey?: string | null;
  /** Identifiant du butin survolé (surbrillance de la pastille butin). */
  hoveredLootId?: string | null;
  /** Clé `x,y` de la brèche survolée (surbrillance de la pastille scellement). */
  hoveredEntryKey?: string | null;
  /** Aperçu du trajet de déplacement (survol ou destination armée). */
  movePreview?: RenderMovePreview | null;
  /** Effets visuels à dessiner (absents = aucun). */
  visuals?: VisualTimeline;
  clickFeedback: ClickFeedback | null;
  reducedMotion: boolean;
  /** Mode épuré (mobile ou préférence) : masque les pastilles et surcouches secondaires. */
  cleanMode?: boolean;
  /** Sélecteur de porte actif : numérote les portes actionnables sur le plateau. */
  doorPickerOpen?: boolean;
  /** Clés précalculées `(kind, hashPalette)` par code Ferrailleur (null = palette par défaut). */
  salvagerVariantKeys?: Readonly<Record<string, string | null>>;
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
    moveTracks: {},
    consumedMoveSeq: 0,
    missionKey: '',
  };
}

export function updateRenderAnimations(
  anim: RenderAnimState,
  state: GameState,
  reducedMotion = false,
  dtMs: number = FRAME_MS_60HZ,
  visuals?: VisualTimeline,
): void {
  const missionKey = `${state.mission.id}:${state.started}:${state.salvagers.length}`;
  if (anim.missionKey !== missionKey) {
    anim.positions = {};
    anim.angles = {};
    anim.doorProgress = {};
    anim.moveTracks = {};
    anim.consumedMoveSeq = visuals?.nextMoveSeq ? visuals.nextMoveSeq - 1 : 0;
    anim.missionKey = missionKey;
  }

  if (visuals?.movePaths && visuals.movePaths.length > 0) {
    anim.moveTracks ??= {};
    let consumed = anim.consumedMoveSeq ?? 0;
    for (const mp of visuals.movePaths) {
      if (mp.seq <= consumed) continue;
      consumed = mp.seq;
      if (reducedMotion) {
        delete anim.moveTracks[mp.unitId];
        continue;
      }
      const curPos = anim.positions[mp.unitId] ?? mp.waypoints[0];
      if (curPos) {
        const track = chainMoveTrack(anim.moveTracks[mp.unitId], curPos, mp.waypoints);
        if (track) anim.moveTracks[mp.unitId] = track;
      }
    }
    anim.consumedMoveSeq = consumed;
  }

  const lerpPos = reducedMotion ? 1 : computeFrameLerpFactor(0.24, dtMs);
  const lerpAngle = reducedMotion ? 1 : computeFrameLerpFactor(0.25, dtMs);
  const lerpDoor = reducedMotion ? 1 : computeFrameLerpFactor(0.18, dtMs);

  for (const m of state.salvagers) {
    if (!m.alive) continue;
    let pos = anim.positions[m.id];
    if (!pos) {
      pos = { x: m.x, y: m.y };
      anim.positions[m.id] = pos;
      anim.angles[m.id] = dirToAngle(m.dir);
    }

    const track = !reducedMotion ? anim.moveTracks?.[m.id] : undefined;
    let desiredAngle = dirToAngle(m.dir);
    if (track) {
      if (dtMs > 0) track.elapsedMs += dtMs;
      const frame = sampleMoveTrackAt(track, track.elapsedMs);
      pos.x = frame.x;
      pos.y = frame.y;
      if (frame.dir !== undefined) desiredAngle = dirToAngle(frame.dir);
      if (frame.done && anim.moveTracks) {
        delete anim.moveTracks[m.id];
      }
    } else {
      if (reducedMotion && anim.moveTracks) delete anim.moveTracks[m.id];
      pos.x += (m.x - pos.x) * lerpPos;
      pos.y += (m.y - pos.y) * lerpPos;
      if (Math.abs(m.x - pos.x) < 0.005) pos.x = m.x;
      if (Math.abs(m.y - pos.y) < 0.005) pos.y = m.y;
    }

    let currentAngle = anim.angles[m.id] ?? desiredAngle;
    let diff = desiredAngle - currentAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    currentAngle += diff * lerpAngle;
    anim.angles[m.id] = currentAngle;
  }

  for (const s of state.spored) {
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
  effects: readonly ResolvedVisualEffect[],
  tileSize: number,
  now: number,
  cleanMode = false,
  reducedMotion = false,
): void {
  for (const ef of effects) {
    if (ef.expires <= now) continue;
    const p = Math.min(
      1,
      Math.max(0, (now - (ef.start || now)) / Math.max(1, ef.expires - (ef.start || now - 1))),
    );

    if (ef.type === 'LASER') {
      drawShotEffect(ctx, ef, p, tileSize);
    } else if (ef.type === 'TORCH_BURST') {
      drawTorchEffect(ctx, ef, p, tileSize);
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
    } else if (ef.type === 'KILL_PHYSICS') {
      if (!reducedMotion && ef.sim && ef.sim.durationMs > 0) {
        drawProjectedBody(ctx, ef, ef.sim, now - (ef.start || now), tileSize);
      }
    }
  }
}

function bodyRadiusFactor(bodyId: string): number {
  switch (bodyId) {
    case 'spored_creeper':
      return 0.24;
    case 'spored_brute':
      return 0.35;
    case 'mycelium_mother':
      return 0.37;
    default:
      return 0.29;
  }
}

function drawProjectedBody(
  ctx: CanvasRenderingContext2D,
  ef: Extract<ResolvedVisualEffect, { type: 'KILL_PHYSICS' }>,
  sim: KillPhysicsSimulation,
  elapsedMs: number,
  tileSize: number,
): void {
  if (elapsedMs < 0) return;

  for (const impact of sim.impacts) {
    if (elapsedMs < impact.tMs) continue;
    const age = elapsedMs - impact.tMs;
    if (impact.kind === 'EXPLOSION' && age <= 340) {
      drawWallExplosionBurst(ctx, impact, age / 340, ef.seed, tileSize);
    } else if (impact.kind === 'BOUNCE' && age <= 200) {
      drawBounceSplashBurst(ctx, impact, age / 200, tileSize);
    }
  }

  if (sim.exploded && elapsedMs >= sim.durationMs) return;
  if (elapsedMs > sim.durationMs + 120) return;
  const frame = sampleKillPhysicsAt(sim, elapsedMs);
  const cx = frame.x * tileSize;
  const cy = frame.y * tileSize;
  const r = tileSize * bodyRadiusFactor(ef.bodyId);
  const fade = elapsedMs > sim.durationMs ? Math.max(0.35, 1 - (elapsedMs - sim.durationMs) / 120) : 0.88;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(frame.angle);
  ctx.globalAlpha = fade;
  ctx.fillStyle = ef.bodyId === 'mycelium_mother' ? '#1a2e05' : '#3f6212';
  ctx.strokeStyle = '#65a30d';
  ctx.lineWidth = Math.max(1.2, tileSize * 0.04);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.12, r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawBounceSplashBurst(
  ctx: CanvasRenderingContext2D,
  impact: KillImpactEvent,
  p: number,
  tileSize: number,
): void {
  const cx = impact.x * tileSize;
  const cy = impact.y * tileSize;
  const e = easeOutQuad(Math.max(0, Math.min(1, p)));
  ctx.save();
  ctx.globalAlpha = Math.max(0, 1 - p) * 0.65;
  ctx.fillStyle = '#65a30d';
  for (let i = -1; i <= 1; i++) {
    const baseAngle = Math.atan2(impact.normalY, impact.normalX) + i * 0.55;
    const dist = tileSize * (0.14 + e * 0.28);
    ctx.beginPath();
    ctx.arc(cx + Math.cos(baseAngle) * dist, cy + Math.sin(baseAngle) * dist, Math.max(1.2, tileSize * 0.055 * (1 - p * 0.4)), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWallExplosionBurst(
  ctx: CanvasRenderingContext2D,
  impact: KillImpactEvent,
  p: number,
  seed: number,
  tileSize: number,
): void {
  const cx = impact.x * tileSize;
  const cy = impact.y * tileSize;
  const e = easeOutQuad(Math.max(0, Math.min(1, p)));
  const normalAngle = Math.atan2(impact.normalY, impact.normalX);
  const rng = createRng(seed ^ 0x51f23a19);

  ctx.save();
  ctx.globalAlpha = Math.max(0, 1 - p) * 0.85;
  ctx.fillStyle = '#4d7c0f';
  ctx.beginPath();
  ctx.arc(cx, cy, tileSize * (0.18 + e * 0.36), 0, Math.PI * 2);
  ctx.fill();

  const drops = 9;
  for (let i = 0; i < drops; i++) {
    const spread = (rng.next() - 0.5) * Math.PI * 1.1;
    const a = normalAngle + spread;
    const reach = tileSize * (0.2 + rng.next() * 0.65) * e;
    const rad = Math.max(1.2, tileSize * (0.045 + rng.next() * 0.05) * (1 - p * 0.5));
    ctx.fillStyle = i % 2 === 0 ? '#65a30d' : '#a3e635';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * reach, cy + Math.sin(a) * reach, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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
