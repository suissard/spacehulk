import {
  DIR_DX,
  DIR_DY,
  dirToAngle,
  inBounds,
  isDoorClosedBetween,
} from '../game/board';
import {
  KILL_PHYSICS_CONSTANTS,
  computeLaunchSpeed,
} from '../game/d100/knockback';
import { createRng } from '../game/rng';
import type { Direction, GameState } from '../game/types';

export type KillPhysicsBoard = Pick<GameState, 'cols' | 'rows' | 'grid' | 'doors'> &
  Partial<Pick<GameState, 'barrierTiles'>>;

export interface KillPhysicsInput {
  x: number;
  y: number;
  originX: number;
  originY: number;
  dir?: Direction;
  force: number;
  kind?: 'kinetic' | 'sonic' | 'none';
  mass: number;
  bodyId: string;
  color: string;
  seed: number;
}

export interface KillPhysicsFrame {
  readonly tMs: number;
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly speed: number;
}

export interface KillImpactEvent {
  readonly kind: 'BOUNCE' | 'EXPLOSION';
  readonly tMs: number;
  readonly x: number;
  readonly y: number;
  readonly normalX: number;
  readonly normalY: number;
  readonly speed: number;
}

export interface KillPhysicsSimulation {
  readonly startX: number;
  readonly startY: number;
  readonly endX: number;
  readonly endY: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly initialSpeed: number;
  readonly distance: number;
  readonly displacement: number;
  readonly durationMs: number;
  readonly hitWall: boolean;
  readonly impactSpeed: number;
  readonly bounces: number;
  readonly exploded: boolean;
  readonly impacts: readonly KillImpactEvent[];
  readonly frames: readonly KillPhysicsFrame[];
}

function isTileSolid(board: KillPhysicsBoard, tx: number, ty: number): boolean {
  if (!inBounds(board, tx, ty)) return true;
  if (board.grid[ty][tx] === 0) return true;
  return Boolean(board.barrierTiles?.[`${tx},${ty}`]);
}

function isBoxBlocked(board: KillPhysicsBoard, cx: number, cy: number, r: number): boolean {
  const minTx = Math.floor(cx - r);
  const maxTx = Math.floor(cx + r);
  const minTy = Math.floor(cy - r);
  const maxTy = Math.floor(cy + r);

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (isTileSolid(board, tx, ty)) return true;
    }
  }

  if (minTx !== maxTx) {
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx < maxTx; tx++) {
        if (isDoorClosedBetween(board, tx, ty, tx + 1, ty)) return true;
      }
    }
  }

  if (minTy !== maxTy) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      for (let ty = minTy; ty < maxTy; ty++) {
        if (isDoorClosedBetween(board, tx, ty, tx, ty + 1)) return true;
      }
    }
  }

  return false;
}

function resolveLaunchDirection(
  x: number,
  y: number,
  originX: number,
  originY: number,
  dir: Direction,
): { dirX: number; dirY: number } {
  const dx = x - originX;
  const dy = y - originY;
  const len = Math.hypot(dx, dy);
  if (len > 1e-6) {
    return { dirX: dx / len, dirY: dy / len };
  }
  return { dirX: -DIR_DX[dir], dirY: -DIR_DY[dir] };
}

/**
 * Simule de manière pure et déterministe la physique post-mortem d'un monstre :
 * - glissade amortie proportionnelle à `force / mass`,
 * - au contact d'un obstacle, explosion si `v_n >= EXPLODE_SPEED_THRESHOLD`,
 *   sinon rebond amorti borné à `MAX_BOUNCES`.
 */
export function simulateKillPhysics(
  input: KillPhysicsInput,
  board: KillPhysicsBoard | null = null,
): KillPhysicsSimulation {
  const startX = input.x + 0.5;
  const startY = input.y + 0.5;
  const dir: Direction = input.dir ?? 2;
  const baseAngle = dirToAngle(dir);
  const { dirX, dirY } = resolveLaunchDirection(
    input.x,
    input.y,
    input.originX,
    input.originY,
    dir,
  );
  const initialSpeed = computeLaunchSpeed(input.force, input.mass);

  if (initialSpeed <= KILL_PHYSICS_CONSTANTS.STOP_SPEED) {
    return {
      startX,
      startY,
      endX: startX,
      endY: startY,
      dirX,
      dirY,
      initialSpeed: 0,
      distance: 0,
      displacement: 0,
      durationMs: 0,
      hitWall: false,
      impactSpeed: 0,
      bounces: 0,
      exploded: false,
      impacts: [],
      frames: [{ tMs: 0, x: startX, y: startY, angle: baseAngle, speed: 0 }],
    };
  }

  const rng = createRng(input.seed);
  let spinRate = (rng.next() - 0.5) * 3.2;
  const r = KILL_PHYSICS_CONSTANTS.BODY_RADIUS;
  const baseDt = KILL_PHYSICS_CONSTANTS.SUBSTEP_S;
  const maxDuration = KILL_PHYSICS_CONSTANTS.MAX_DURATION_S;

  let cx = startX;
  let cy = startY;
  let vx = dirX * initialSpeed;
  let vy = dirY * initialSpeed;
  let angle = baseAngle;
  let distance = 0;
  let hitWall = false;
  let firstImpactSpeed = 0;
  let bounces = 0;
  let exploded = false;
  let tS = 0;
  let sampleAcc = 0;

  const impacts: KillImpactEvent[] = [];
  const frames: KillPhysicsFrame[] = [
    { tMs: 0, x: cx, y: cy, angle, speed: initialSpeed },
  ];

  while (tS < maxDuration) {
    const curSpeed = Math.hypot(vx, vy);
    if (curSpeed <= KILL_PHYSICS_CONSTANTS.STOP_SPEED) break;

    // Sous-pas adaptatif garantissant un déplacement <= 0.06 case (anti-tunneling)
    const dt = Math.min(baseDt, 0.06 / Math.max(1, curSpeed));
    const decay = Math.exp(-KILL_PHYSICS_CONSTANTS.DAMPING * dt);

    const prevX = cx;
    const prevY = cy;
    const nextX = cx + vx * dt;
    const nextY = cy + vy * dt;

    let blockedX = false;
    let blockedY = false;

    if (board && Math.abs(nextX - cx) > 1e-9 && isBoxBlocked(board, nextX, cy, r)) {
      blockedX = true;
    } else {
      cx = nextX;
    }

    if (board && Math.abs(nextY - cy) > 1e-9 && isBoxBlocked(board, cx, nextY, r)) {
      blockedY = true;
    } else {
      cy = nextY;
    }

    distance += Math.hypot(cx - prevX, cy - prevY);
    tS += dt;
    sampleAcc += dt;

    if (blockedX || blockedY) {
      hitWall = true;
      let nx = blockedX ? -Math.sign(vx) : 0;
      let ny = blockedY ? -Math.sign(vy) : 0;
      const nLen = Math.hypot(nx, ny);
      if (nLen > 0) {
        nx /= nLen;
        ny /= nLen;
      }
      const normalSpeed =
        blockedX && blockedY
          ? Math.abs(vx * nx + vy * ny)
          : blockedX
            ? Math.abs(vx)
            : Math.abs(vy);

      if (firstImpactSpeed === 0) {
        firstImpactSpeed = normalSpeed;
      }

      const tMs = Math.round(tS * 1000);

      if (normalSpeed >= KILL_PHYSICS_CONSTANTS.EXPLODE_SPEED_THRESHOLD) {
        exploded = true;
        impacts.push({
          kind: 'EXPLOSION',
          tMs,
          x: cx,
          y: cy,
          normalX: nx,
          normalY: ny,
          speed: normalSpeed,
        });
        frames.push({ tMs, x: cx, y: cy, angle, speed: 0 });
        break;
      }

      bounces += 1;
      impacts.push({
        kind: 'BOUNCE',
        tMs,
        x: cx,
        y: cy,
        normalX: nx,
        normalY: ny,
        speed: normalSpeed,
      });

      if (bounces >= KILL_PHYSICS_CONSTANTS.MAX_BOUNCES) {
        frames.push({ tMs, x: cx, y: cy, angle, speed: 0 });
        break;
      }

      if (blockedX && blockedY) {
        vx = -vx * KILL_PHYSICS_CONSTANTS.RESTITUTION;
        vy = -vy * KILL_PHYSICS_CONSTANTS.RESTITUTION;
      } else if (blockedX) {
        vx = -vx * KILL_PHYSICS_CONSTANTS.RESTITUTION;
        vy = vy * KILL_PHYSICS_CONSTANTS.TANGENTIAL_FRICTION;
      } else {
        vy = -vy * KILL_PHYSICS_CONSTANTS.RESTITUTION;
        vx = vx * KILL_PHYSICS_CONSTANTS.TANGENTIAL_FRICTION;
      }

      spinRate = (rng.next() - 0.5) * 4.0;
      const postBounceSpeed = Math.hypot(vx, vy);
      frames.push({ tMs, x: cx, y: cy, angle, speed: postBounceSpeed });
      sampleAcc = 0;

      if (postBounceSpeed <= KILL_PHYSICS_CONSTANTS.STOP_SPEED) {
        break;
      }
      continue;
    }

    vx *= decay;
    vy *= decay;
    const speed = Math.hypot(vx, vy);
    angle += spinRate * dt * Math.min(1, speed / 4);

    if (sampleAcc >= baseDt * 2 || speed <= KILL_PHYSICS_CONSTANTS.STOP_SPEED) {
      sampleAcc = 0;
      frames.push({
        tMs: Math.round(tS * 1000),
        x: cx,
        y: cy,
        angle,
        speed,
      });
    }
  }

  return {
    startX,
    startY,
    endX: cx,
    endY: cy,
    dirX,
    dirY,
    initialSpeed,
    distance,
    displacement: Math.hypot(cx - startX, cy - startY),
    durationMs: Math.round(tS * 1000),
    hitWall,
    impactSpeed: firstImpactSpeed,
    bounces,
    exploded,
    impacts,
    frames,
  };
}

/** Échantillonne la position et l'angle d'un corps projeté à `elapsedMs`. */
export function sampleKillPhysicsAt(
  sim: KillPhysicsSimulation,
  elapsedMs: number,
): KillPhysicsFrame {
  const frames = sim.frames;
  if (frames.length === 0) {
    return { tMs: 0, x: sim.endX, y: sim.endY, angle: 0, speed: 0 };
  }
  if (elapsedMs <= 0 || frames.length === 1) return frames[0];
  const last = frames[frames.length - 1];
  if (elapsedMs >= last.tMs) return last;

  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1];
    const b = frames[i];
    if (elapsedMs <= b.tMs) {
      const span = Math.max(1, b.tMs - a.tMs);
      const t = (elapsedMs - a.tMs) / span;
      return {
        tMs: elapsedMs,
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        angle: a.angle + (b.angle - a.angle) * t,
        speed: a.speed + (b.speed - a.speed) * t,
      };
    }
  }
  return last;
}
