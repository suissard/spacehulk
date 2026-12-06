import { inBounds } from '../game/board';
import { createRng } from '../game/rng';
import type { GameState } from '../game/types';
import {
  KILL_DECAL_OPACITY,
  KILL_DECALS_COMPACT_VERSION,
  MAX_KILL_DECALS,
  appendKillDecals,
  clampKillDecalOpacity,
  parseCompactKillDecals,
  serializeCompactKillDecals,
  type CompactKillDecalCode,
  type CompactKillDecalEnvelope,
  type CompactKillDecalTuple,
  type KillDecal,
  type KillDecalKind,
} from '../utils/killDecalsCodec';
import type { KillPhysicsSimulation } from './killPhysics';

export {
  KILL_DECAL_OPACITY,
  KILL_DECALS_COMPACT_VERSION,
  MAX_KILL_DECALS,
  appendKillDecals,
  clampKillDecalOpacity,
  parseCompactKillDecals,
  serializeCompactKillDecals,
  type CompactKillDecalCode,
  type CompactKillDecalEnvelope,
  type CompactKillDecalTuple,
  type KillDecal,
  type KillDecalKind,
};

function bodyScaleForDecal(bodyId: string): number {
  switch (bodyId) {
    case 'spored_creeper':
      return 0.78;
    case 'spored_brute':
      return 1.18;
    case 'mycelium_mother':
      return 1.26;
    default:
      return 1.0;
  }
}

/** Génère les décals persistants produits par une simulation de projection à la mort. */
export function buildDecalsFromKillPhysics(
  sim: KillPhysicsSimulation,
  params: { bodyId: string; seed: number },
  startTime: number,
  nextIdStart: number,
): { decals: KillDecal[]; nextId: number } {
  let id = nextIdStart;
  const decals: KillDecal[] = [];
  const rng = createRng(params.seed ^ 0x2c1b3c6d);

  // Petite éclaboussure initiale au point d'impact du tir mortel
  decals.push({
    id: id++,
    kind: 'SHOT_SPLASH',
    x: sim.startX + sim.dirX * 0.14,
    y: sim.startY + sim.dirY * 0.14,
    angle: Math.atan2(sim.dirY, sim.dirX),
    scale: 0.78 * bodyScaleForDecal(params.bodyId),
    opacity: clampKillDecalOpacity(0.31 + rng.next() * 0.05),
    seed: (params.seed + 11) >>> 0,
    bodyId: params.bodyId,
    appearAt: startTime,
  });

  for (const impact of sim.impacts) {
    if (impact.kind === 'BOUNCE') {
      decals.push({
        id: id++,
        kind: 'BOUNCE_TRAIL',
        x: impact.x,
        y: impact.y,
        angle: Math.atan2(impact.normalY, impact.normalX),
        scale: 0.85 * bodyScaleForDecal(params.bodyId),
        opacity: clampKillDecalOpacity(0.32 + rng.next() * 0.04),
        seed: (params.seed + id * 31) >>> 0,
        bodyId: params.bodyId,
        appearAt: startTime + impact.tMs,
      });
    } else if (impact.kind === 'EXPLOSION') {
      decals.push({
        id: id++,
        kind: 'WALL_EXPLOSION',
        x: impact.x,
        y: impact.y,
        angle: Math.atan2(impact.normalY, impact.normalX),
        scale: 1.15 * bodyScaleForDecal(params.bodyId),
        opacity: clampKillDecalOpacity(0.4 + rng.next() * 0.05),
        seed: (params.seed + id * 53) >>> 0,
        bodyId: params.bodyId,
        appearAt: startTime + impact.tMs,
      });
    }
  }

  if (!sim.exploded) {
    const finalFrame = sim.frames[sim.frames.length - 1];
    decals.push({
      id: id++,
      kind: 'CORPSE',
      x: sim.endX,
      y: sim.endY,
      angle: finalFrame ? finalFrame.angle : 0,
      scale: bodyScaleForDecal(params.bodyId),
      opacity: clampKillDecalOpacity(0.37 + rng.next() * 0.04),
      seed: (params.seed + 97) >>> 0,
      bodyId: params.bodyId,
      appearAt: startTime + sim.durationMs,
    });
  }

  return { decals, nextId: id };
}

/** Génère une petite éclaboussure persistante pour un impact de tir ordinaire non mortel. */
export function buildShotSplashDecal(
  params: {
    x: number;
    y: number;
    originX: number;
    originY: number;
    bodyId: string;
    seed: number;
  },
  startTime: number,
  id: number,
): KillDecal {
  const rng = createRng(params.seed ^ 0x6a09e667);
  const dx = params.x - params.originX;
  const dy = params.y - params.originY;
  const len = Math.hypot(dx, dy);
  const ux = len > 1e-6 ? dx / len : 1;
  const uy = len > 1e-6 ? dy / len : 0;
  const jitter = (rng.next() - 0.5) * 0.16;
  const px = -uy;
  const py = ux;

  return {
    id,
    kind: 'SHOT_SPLASH',
    x: params.x + 0.5 + ux * 0.12 + px * jitter,
    y: params.y + 0.5 + uy * 0.12 + py * jitter,
    angle: Math.atan2(uy, ux) + (rng.next() - 0.5) * 0.4,
    scale: 0.7 + rng.next() * 0.18,
    opacity: clampKillDecalOpacity(0.31 + rng.next() * 0.05),
    seed: params.seed >>> 0,
    bodyId: params.bodyId,
    appearAt: startTime,
  };
}

/** Dessine un décal individuel abstrait et semi-transparent (sans masquer les cases ni les unités). */
export function drawKillDecal(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  decal: KillDecal,
  tileSize: number,
): void {
  const cx = decal.x * tileSize;
  const cy = decal.y * tileSize;
  const s = tileSize * 0.24 * decal.scale;
  const rng = createRng(decal.seed);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(decal.angle);
  ctx.globalAlpha = clampKillDecalOpacity(decal.opacity);

  if (decal.kind === 'SHOT_SPLASH') {
    ctx.fillStyle = '#3f6212';
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(1.8, s * 0.7), Math.max(1.4, s * 0.48), 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#65a30d';
    const drops = 3;
    for (let i = 0; i < drops; i++) {
      const a = (rng.next() - 0.5) * 1.4;
      const dist = s * (0.65 + rng.next() * 0.75);
      const r = Math.max(0.9, s * (0.14 + rng.next() * 0.12));
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (decal.kind === 'BOUNCE_TRAIL') {
    ctx.fillStyle = '#3f6212';
    ctx.beginPath();
    ctx.ellipse(s * 0.25, 0, Math.max(2.2, s * 0.95), Math.max(1.3, s * 0.34), 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#65a30d';
    for (let i = 0; i < 3; i++) {
      const a = (rng.next() - 0.5) * 1.1;
      const dist = s * (0.5 + rng.next() * 0.9);
      const r = Math.max(0.9, s * (0.12 + rng.next() * 0.12));
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (decal.kind === 'WALL_EXPLOSION') {
    ctx.fillStyle = '#365314';
    ctx.beginPath();
    ctx.ellipse(s * 0.35, 0, Math.max(3, s * 1.15), Math.max(2.4, s * 0.9), 0, 0, Math.PI * 2);
    ctx.fill();

    const drops = 7;
    for (let i = 0; i < drops; i++) {
      const a = (rng.next() - 0.5) * Math.PI * 1.15;
      const dist = s * (0.6 + rng.next() * 1.45);
      const r = Math.max(1.1, s * (0.16 + rng.next() * 0.2));
      ctx.fillStyle = i % 2 === 0 ? '#4d7c0f' : '#65a30d';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // CORPSE : silhouette abstraite et sobre posée au sol
    const isAlpha = decal.bodyId === 'mycelium_mother';
    ctx.fillStyle = isAlpha ? '#1a2e05' : '#2e470c';
    ctx.strokeStyle = '#65a30d';
    ctx.lineWidth = Math.max(1, tileSize * 0.032);
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(2.6, s * 1.12), Math.max(2.0, s * 0.84), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#4d7c0f';
    ctx.beginPath();
    ctx.ellipse(-s * 0.2, 0, Math.max(1.2, s * 0.42), Math.max(1.0, s * 0.34), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Calque persistant hors-écran (optimisation mobile : O(1) par frame)
// ---------------------------------------------------------------------------

type DecalSurface = OffscreenCanvas | HTMLCanvasElement;

interface KillDecalsCacheEntry {
  missionKey: string;
  tileSize: number;
  dpr: number;
  canvasWidth: number;
  canvasHeight: number;
  renderedCount: number;
  firstId: number;
  lastId: number;
  surface: DecalSurface;
}

let killDecalsCache: KillDecalsCacheEntry | null = null;
const layerStats = {
  rebuilds: 0,
  incrementalDraws: 0,
  cacheHits: 0,
  directDraws: 0,
};

export function clearKillDecalsLayerCache(): void {
  killDecalsCache = null;
}

export function resetKillDecalsLayerStats(): void {
  layerStats.rebuilds = 0;
  layerStats.incrementalDraws = 0;
  layerStats.cacheHits = 0;
  layerStats.directDraws = 0;
}

export function getKillDecalsLayerStats(): Readonly<typeof layerStats> {
  return { ...layerStats };
}

function createDecalSurface(width: number, height: number): DecalSurface | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  }
  return null;
}

function clipWalkableTiles(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  state: Pick<GameState, 'cols' | 'rows' | 'grid'>,
  tileSize: number,
): void {
  ctx.beginPath();
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      if (!inBounds(state, x, y) || state.grid[y][x] === 0) continue;
      ctx.rect(x * tileSize + 1, y * tileSize + 1, tileSize - 2, tileSize - 2);
    }
  }
  ctx.clip();
}

/**
 * Dessine les décals persistants via un calque hors-écran réutilisé d'une image à l'autre.
 * Sur mobile, un tour sans nouveau décal ne redessine aucun décal individuel (1 seul `drawImage`).
 */
export function drawPersistentKillDecalsLayer(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  state: Pick<GameState, 'mission' | 'missionIndex' | 'cols' | 'rows' | 'grid' | 'started'>,
  decals: readonly KillDecal[],
  tileSize: number,
  dpr: number,
): void {
  if (decals.length === 0) return;

  const missionKey = `${state.mission.id}:${state.missionIndex}:${state.cols}x${state.rows}`;
  const firstId = decals[0].id;
  const lastId = decals[decals.length - 1].id;

  const sameSurfaceDims =
    killDecalsCache !== null &&
    killDecalsCache.missionKey === missionKey &&
    killDecalsCache.tileSize === tileSize &&
    killDecalsCache.dpr === dpr &&
    killDecalsCache.canvasWidth === canvasWidth &&
    killDecalsCache.canvasHeight === canvasHeight;

  if (
    sameSurfaceDims &&
    killDecalsCache &&
    killDecalsCache.renderedCount === decals.length &&
    killDecalsCache.firstId === firstId &&
    killDecalsCache.lastId === lastId
  ) {
    layerStats.cacheHits++;
    ctx.drawImage(killDecalsCache.surface, 0, 0, canvasWidth, canvasHeight);
    return;
  }

  // Ajout purement incrémental (aucune éviction FIFO, préfixe identique)
  if (
    sameSurfaceDims &&
    killDecalsCache &&
    decals.length > killDecalsCache.renderedCount &&
    killDecalsCache.firstId === firstId &&
    decals[killDecalsCache.renderedCount - 1]?.id === killDecalsCache.lastId
  ) {
    const offCtx = killDecalsCache.surface.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (offCtx) {
      offCtx.save();
      offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      clipWalkableTiles(offCtx, state, tileSize);
      for (let i = killDecalsCache.renderedCount; i < decals.length; i++) {
        drawKillDecal(offCtx, decals[i], tileSize);
      }
      offCtx.restore();
      killDecalsCache.renderedCount = decals.length;
      killDecalsCache.lastId = lastId;
      layerStats.incrementalDraws++;
      ctx.drawImage(killDecalsCache.surface, 0, 0, canvasWidth, canvasHeight);
      return;
    }
  }

  const backingW = Math.max(1, Math.round(canvasWidth * dpr));
  const backingH = Math.max(1, Math.round(canvasHeight * dpr));
  const surface = createDecalSurface(backingW, backingH);
  const offCtx = surface?.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;

  if (surface && offCtx) {
    offCtx.setTransform(1, 0, 0, 1, 0, 0);
    offCtx.clearRect(0, 0, backingW, backingH);
    offCtx.save();
    offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    clipWalkableTiles(offCtx, state, tileSize);
    for (const decal of decals) {
      drawKillDecal(offCtx, decal, tileSize);
    }
    offCtx.restore();

    killDecalsCache = {
      missionKey,
      tileSize,
      dpr,
      canvasWidth,
      canvasHeight,
      renderedCount: decals.length,
      firstId,
      lastId,
      surface,
    };
    layerStats.rebuilds++;
    ctx.drawImage(surface, 0, 0, canvasWidth, canvasHeight);
    return;
  }

  // Repli headless (tests unitaires sans DOM/OffscreenCanvas)
  layerStats.directDraws++;
  ctx.save();
  clipWalkableTiles(ctx, state, tileSize);
  for (const decal of decals) {
    drawKillDecal(ctx, decal, tileSize);
  }
  ctx.restore();
}
