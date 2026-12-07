import type { Direction } from '../game/types';

/** Durée d'animation d'un pas d'une case à la suivante (ms, plage cible 120–180 ms). */
export const MOVE_STEP_DURATION_MS = 150;
/** Durée d'animation d'un pivot sur place avant un pas (ms). */
export const MOVE_TURN_DURATION_MS = 80;

export interface MoveWaypoint {
  x: number;
  y: number;
  dir?: Direction;
}

export interface UnitMoveTrack {
  waypoints: MoveWaypoint[];
  segmentDurationsMs: number[];
  totalDurationMs: number;
  elapsedMs: number;
}

export interface SampledMoveFrame {
  x: number;
  y: number;
  dir?: Direction;
  done: boolean;
}

export function easeInOutQuad(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
}

function segmentDuration(
  a: MoveWaypoint,
  b: MoveWaypoint,
  stepDurationMs: number,
): number {
  if (a.x === b.x && a.y === b.y) {
    return a.dir !== b.dir ? MOVE_TURN_DURATION_MS : 0;
  }
  return stepDurationMs;
}

/**
 * Construit une piste d'animation case par case à partir d'une suite de points de passage.
 * Retourne `null` s'il y a moins de 2 points ou une durée nulle.
 */
export function createMoveTrack(
  waypoints: readonly MoveWaypoint[],
  stepDurationMs = MOVE_STEP_DURATION_MS,
): UnitMoveTrack | null {
  if (waypoints.length < 2) return null;
  const cleaned: MoveWaypoint[] = [{ ...waypoints[0] }];
  const segmentDurationsMs: number[] = [];

  for (let i = 1; i < waypoints.length; i++) {
    const prev = cleaned[cleaned.length - 1];
    const next = waypoints[i];
    const dur = segmentDuration(prev, next, stepDurationMs);
    if (dur <= 0) continue;
    cleaned.push({ ...next });
    segmentDurationsMs.push(dur);
  }

  if (segmentDurationsMs.length === 0) return null;
  const totalDurationMs = segmentDurationsMs.reduce((acc, d) => acc + d, 0);
  return {
    waypoints: cleaned,
    segmentDurationsMs,
    totalDurationMs,
    elapsedMs: 0,
  };
}

/**
 * Échantillonne la position exacte le long des segments du chemin à l'instant `elapsedMs`.
 * Le point retourné reste toujours strictement sur un segment `[P_k, P_{k+1}]` du chemin.
 */
export function sampleMoveTrackAt(track: UnitMoveTrack, elapsedMs: number): SampledMoveFrame {
  const last = track.waypoints[track.waypoints.length - 1];
  if (track.totalDurationMs <= 0 || elapsedMs >= track.totalDurationMs) {
    return { x: last.x, y: last.y, dir: last.dir, done: true };
  }
  if (elapsedMs <= 0) {
    const first = track.waypoints[0];
    return { x: first.x, y: first.y, dir: first.dir, done: false };
  }

  const u = elapsedMs / track.totalDurationMs;
  const easedTargetMs = easeInOutQuad(u) * track.totalDurationMs;

  let acc = 0;
  for (let i = 0; i < track.segmentDurationsMs.length; i++) {
    const dur = track.segmentDurationsMs[i];
    const end = acc + dur;
    if (easedTargetMs <= end || i === track.segmentDurationsMs.length - 1) {
      const a = track.waypoints[i];
      const b = track.waypoints[i + 1];
      const localT = dur > 0 ? Math.max(0, Math.min(1, (easedTargetMs - acc) / dur)) : 1;
      return {
        x: a.x + (b.x - a.x) * localT,
        y: a.y + (b.y - a.y) * localT,
        dir: b.dir ?? a.dir,
        done: false,
      };
    }
    acc = end;
  }

  return { x: last.x, y: last.y, dir: last.dir, done: true };
}

/**
 * Trouve l'indice du segment actif à `elapsedMs` afin de préserver tous les points de
 * passage restants lorsqu'un nouveau déplacement est enchaîné avant la fin du précédent.
 */
function activeSegmentIndex(track: UnitMoveTrack): number {
  const easedTargetMs =
    easeInOutQuad(Math.max(0, Math.min(1, track.elapsedMs / track.totalDurationMs))) *
    track.totalDurationMs;
  let acc = 0;
  for (let i = 0; i < track.segmentDurationsMs.length; i++) {
    acc += track.segmentDurationsMs[i];
    if (easedTargetMs <= acc) return i;
  }
  return track.segmentDurationsMs.length - 1;
}

/**
 * Enchaîne un nouveau chemin sur une piste éventuellement en cours sans couper à travers
 * les murs ni téléporter le pion.
 */
export function chainMoveTrack(
  existing: UnitMoveTrack | undefined,
  currentVisualPos: { x: number; y: number },
  newWaypoints: readonly MoveWaypoint[],
  stepDurationMs = MOVE_STEP_DURATION_MS,
): UnitMoveTrack | null {
  if (!existing || existing.elapsedMs >= existing.totalDurationMs) {
    if (newWaypoints.length < 2) return null;
    const startWp: MoveWaypoint = {
      x: currentVisualPos.x,
      y: currentVisualPos.y,
      dir: newWaypoints[0].dir,
    };
    const sameStart =
      Math.abs(startWp.x - newWaypoints[0].x) < 0.01 &&
      Math.abs(startWp.y - newWaypoints[0].y) < 0.01;
    const combined = sameStart ? newWaypoints : [startWp, ...newWaypoints.slice(1)];
    return createMoveTrack(combined, stepDurationMs);
  }

  const sample = sampleMoveTrackAt(existing, existing.elapsedMs);
  const segIdx = activeSegmentIndex(existing);
  const tailRemaining = existing.waypoints.slice(segIdx + 1);
  const lastRemaining = tailRemaining[tailRemaining.length - 1];
  const startsAtLast =
    lastRemaining &&
    newWaypoints.length > 0 &&
    lastRemaining.x === newWaypoints[0].x &&
    lastRemaining.y === newWaypoints[0].y;
  const newTail = startsAtLast ? newWaypoints.slice(1) : newWaypoints;

  return createMoveTrack(
    [{ x: sample.x, y: sample.y, dir: sample.dir }, ...tailRemaining, ...newTail],
    stepDurationMs,
  );
}
