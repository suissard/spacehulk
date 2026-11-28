import {
  DIR_DX,
  DIR_DY,
  getDoorBetween,
  getEdgeKey,
  getStepDirection,
  isDoorClosedBetween,
  isOccupied,
  isWalkableTile,
} from './board';
import {
  appendEffect,
  appendLog,
  fireBolterAt,
  resolveCloseAssault,
  rollD6,
} from './combat';
import {
  AI_PATIENCE_TURNS,
  computeMarineDistanceField,
  facingTowardMarines,
  fieldAt,
  planBlipMove,
  planStealer,
} from './aiPlanning';
import { hasLineOfSight } from './pathfinding';
import { RULES } from './rules';
import { evaluateEndConditions } from './victory';
import type {
  AiStepResult,
  Blip,
  Direction,
  EngineDeps,
  GameState,
  Point,
  SoundId,
  Stealer,
} from './types';

export function isTileWatchedByMarine(
  state: Pick<
    GameState,
    'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'marines' | 'stealers' | 'blips'
  >,
  tile: Point,
): boolean {
  return state.marines.some(
    (m) => m.alive && hasLineOfSight(state, m.x, m.y, m.dir, tile.x, tile.y, RULES.bolterRange),
  );
}

export function isEntryPointWatchedByMarine(
  state: Pick<
    GameState,
    'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'marines' | 'stealers' | 'blips'
  >,
  entry: Point,
): boolean {
  return isTileWatchedByMarine(state, entry);
}

export function isBlipSpotted(state: GameState, blip: Blip): boolean {
  return isTileWatchedByMarine(state, blip);
}

/**
 * Révèle un Blip. Le premier Genestealer apparaît sur la case du Blip, les suivants
 * en colonne **derrière** lui (à l'opposé de son orientation). Dès qu'une case arrière
 * est un mur, en flammes, occupée ou derrière une porte fermée, les Genestealers
 * restants ne peuvent pas apparaître et sont perdus.
 */
export function convertBlipToStealers(
  state: GameState,
  blipId: string,
  canActThisTurn = true,
  reason: 'REVEAL' | 'VOLUNTARY' | 'MOVED_REVEAL' = 'REVEAL',
): { state: GameState; sounds: SoundId[] } {
  const blip = state.blips.find((b) => b.id === blipId && b.alive);
  if (!blip) return { state, sounds: [] };

  const blips = state.blips.map((b) => (b.id === blipId ? { ...b, alive: false } : b));
  let next: GameState = { ...state, blips };

  const facing: Direction = blip.dir ?? facingTowardMarines(next, blip) ?? 2;
  const back = ((facing + 2) % 4) as Direction;
  const positions: Point[] = [{ x: blip.x, y: blip.y }];
  let cursor: Point = { x: blip.x, y: blip.y };
  while (positions.length < blip.count) {
    const nx = cursor.x + DIR_DX[back];
    const ny = cursor.y + DIR_DY[back];
    if (
      !isWalkableTile(next, nx, ny) ||
      isDoorClosedBetween(next, cursor.x, cursor.y, nx, ny) ||
      isOccupied(next, nx, ny)
    ) {
      break;
    }
    cursor = { x: nx, y: ny };
    positions.push(cursor);
  }

  const spawned = positions.length;
  const lost = blip.count - spawned;
  let nextEntityId = next.nextEntityId;
  const newStealers: Stealer[] = positions.map((pos) => ({
    id: 's' + nextEntityId++,
    x: pos.x,
    y: pos.y,
    spawnOrigin: { x: blip.x, y: blip.y },
    dir: facing,
    ap: canActThisTurn ? RULES.stealerAp : 0,
    actedThisTurn: !canActThisTurn,
    alive: true,
    idleTurns: blip.idleTurns ?? 0,
  }));

  next = {
    ...next,
    stealers: [...next.stealers, ...newStealers],
    nextEntityId,
  };

  next = appendEffect(
    next,
    {
      type: 'RADAR_PING',
      x: blip.x,
      y: blip.y,
      color: '#c084fc',
    },
    520,
  );

  if (reason === 'VOLUNTARY') {
    next = appendLog(
      next,
      `📡 Révélation volontaire (0 PA dépensé) : ${spawned} Genestealer(s) prêts à agir (6 PA) !`,
      'alien',
    );
  } else if (!canActThisTurn) {
    next = appendLog(
      next,
      `📡 Écho révélé après mouvement : ${spawned} Genestealer(s) déployés (0 PA ce tour).`,
      'alienMuted',
    );
  } else {
    next = appendLog(
      next,
      `📡 Écho radar révélé : ${spawned} Genestealer(s) surgissent !`,
      'alien',
    );
  }

  if (lost > 0) {
    next = appendLog(
      next,
      `🚫 ${lost} Genestealer(s) n'ont pas pu apparaître : pas de place derrière l'écho.`,
      'alienMuted',
    );
  }

  return { state: next, sounds: ['SCREECH'] };
}

export function checkMarineRevealBlips(state: GameState): { state: GameState; sounds: SoundId[] } {
  let current = state;
  const sounds: SoundId[] = [];
  for (const blip of state.blips) {
    const liveBlip = current.blips.find((b) => b.id === blip.id && b.alive);
    if (!liveBlip) continue;
    if (isBlipSpotted(current, liveBlip)) {
      const res = convertBlipToStealers(current, liveBlip.id, true, 'REVEAL');
      current = res.state;
      sounds.push(...res.sounds);
    }
  }
  return { state: current, sounds };
}

function getEligibleOverwatchMarines(state: GameState, stealer: Stealer): string[] {
  return state.marines
    .filter(
      (m) =>
        m.alive &&
        m.overwatch &&
        !m.jammed &&
        hasLineOfSight(state, m.x, m.y, m.dir, stealer.x, stealer.y, RULES.bolterRange),
    )
    .map((m) => m.id);
}

export function beginMarineTurnCore(
  state: GameState,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const cpBonus = state.mission.balance?.cpBonus ?? 0;
  const cp = Math.min(RULES.maxCommandPoints, rollD6(rng) + cpBonus);

  let next: GameState = {
    ...state,
    phase: 'MARINES',
    isAnimating: false,
    targetMode: null,
    cp,
    timeLeft: state.turnTimeLimit,
    ai: null,
    marines: state.marines.map((m) =>
      m.alive
        ? {
            ...m,
            ap: RULES.marineAp,
            overwatch: false,
            guard: false,
            sustainedTarget: null,
          }
        : m,
    ),
  };

  next = appendLog(next, `Tour ${next.turn} — Commandement : +${cp} PC.`, 'turn');
  return checkMarineRevealBlips(next);
}

export function initAiTurn(state: GameState): GameState {
  return {
    ...state,
    phase: 'STEALERS',
    isAnimating: true,
    targetMode: null,
    stealers: state.stealers.map((st) => ({ ...st, actedThisTurn: false })),
    ai: {
      stage: 'REINFORCE',
      blipQueue: [],
      activeBlipId: null,
      activeBlipAp: 0,
      stealerQueue: [],
      activeStealerId: null,
      overwatchQueue: [],
      overwatchTargetId: null,
      pendingMeleeMarineId: null,
      deferredIds: [],
      activeTarget: null,
      activeHasActed: false,
    },
  };
}

/** Ordonne les unités de la plus proche à la plus éloignée des Terminators (évite les bouchons). */
function sortByDistance(state: GameState, units: Point[] & { id: string }[]): string[] {
  const field = computeMarineDistanceField(state);
  return [...units]
    .sort((a, b) => fieldAt(field, a.x, a.y) - fieldAt(field, b.x, b.y))
    .map((u) => u.id);
}

export function stepAiTurn(state: GameState, deps: EngineDeps = {}): AiStepResult {
  const rng = deps.rng ?? Math.random;

  if (state.phase !== 'STEALERS' || !state.ai) {
    return { state, sounds: [], delayMs: 0, done: true };
  }

  let current = state;
  // Copie profonde des files : `shift()` ne doit jamais toucher l'état précédent
  // (le reducer React peut être rejoué, ex. StrictMode).
  const ai = {
    ...state.ai,
    blipQueue: [...state.ai.blipQueue],
    stealerQueue: [...state.ai.stealerQueue],
    overwatchQueue: [...state.ai.overwatchQueue],
    deferredIds: [...(state.ai.deferredIds ?? [])],
  };

  // 0. Traitement d'une file de tirs en État d'Alerte (Overwatch) ou d'un assaut CàC en attente
  if (ai.overwatchTargetId) {
    const target = current.stealers.find((s) => s.id === ai.overwatchTargetId && s.alive);
    if (!target) {
      // Cible déjà abattue par l'alerte
      ai.overwatchQueue = [];
      ai.overwatchTargetId = null;
      ai.pendingMeleeMarineId = null;
      return stepAiTurn({ ...current, ai }, deps);
    }

    while (ai.overwatchQueue.length > 0) {
      const marineId = ai.overwatchQueue.shift()!;
      const marine = current.marines.find(
        (m) => m.id === marineId && m.alive && m.overwatch && !m.jammed,
      );
      if (
        marine &&
        hasLineOfSight(
          current,
          marine.x,
          marine.y,
          marine.dir,
          target.x,
          target.y,
          RULES.bolterRange,
        )
      ) {
        const res = fireBolterAt(current, marine.id, target.id, true, { rng });
        const nextState: GameState =
          res.state.phase === 'GAMEOVER' ? res.state : { ...res.state, ai };
        return {
          state: nextState,
          sounds: res.sounds,
          delayMs: 280,
          done: nextState.phase === 'GAMEOVER',
        };
      }
    }

    // Plus aucun tir d'alerte en attente : vérifier s'il y avait un corps-à-corps à résoudre
    const meleeMarineId = ai.pendingMeleeMarineId;
    const stealerId = ai.overwatchTargetId;
    ai.overwatchTargetId = null;
    ai.pendingMeleeMarineId = null;

    if (meleeMarineId) {
      const res = resolveCloseAssault(current, meleeMarineId, stealerId, false, { rng });
      const nextState: GameState =
        res.state.phase === 'GAMEOVER' ? res.state : { ...res.state, ai };
      return {
        state: nextState,
        sounds: res.sounds,
        delayMs: 450,
        done: nextState.phase === 'GAMEOVER',
      };
    }

    return stepAiTurn({ ...current, ai }, deps);
  }

  // 1. Renforts Genestealers
  if (ai.stage === 'REINFORCE') {
    const unoccupiedEntries = current.entryPoints.filter((p) => !isOccupied(current, p.x, p.y));
    const freeEntries = unoccupiedEntries.filter((p) => !isEntryPointWatchedByMarine(current, p));
    const balance = current.mission.balance;
    let desiredReinforce: number;
    let maxBlipSize: number = RULES.maxBlipSize;

    if (balance) {
      maxBlipSize = balance.maxBlipSize;
      const activeEnemies =
        current.stealers.filter((s) => s.alive).length +
        current.blips.filter((b) => b.alive).reduce((acc, b) => acc + b.count, 0);
      if (activeEnemies >= balance.maxActiveStealers) {
        desiredReinforce = 0;
      } else {
        desiredReinforce =
          current.turn >= balance.reinforceRampTurn
            ? Math.min(2, balance.reinforcePerTurn + 1)
            : balance.reinforcePerTurn;
      }
    } else {
      desiredReinforce = current.turn >= 3 ? 2 : 1;
    }

    const reinforceCount = Math.min(freeEntries.length, desiredReinforce);
    const pool = [...freeEntries];
    const sounds: SoundId[] = [];
    let nextEntityId = current.nextEntityId;
    const newBlips: Blip[] = [];

    for (let i = 0; i < reinforceCount; i++) {
      const idx = Math.floor(rng() * pool.length);
      const pos = pool.splice(idx, 1)[0];
      newBlips.push({
        id: 'b' + nextEntityId++,
        x: pos.x,
        y: pos.y,
        count: Math.floor(rng() * maxBlipSize) + 1,
        alive: true,
      });
      current = appendEffect(
        current,
        {
          type: 'RADAR_PING',
          x: pos.x,
          y: pos.y,
          color: '#22c55e',
        },
        600,
      );
      sounds.push('PING');
    }

    current = {
      ...current,
      blips: [...current.blips, ...newBlips],
      nextEntityId,
    };

    if (reinforceCount > 0) {
      current = appendLog(
        current,
        `📡 Auspex : ${reinforceCount} nouvel(aux) écho(s) radar détecté(s).`,
        'radar',
      );
    } else if (desiredReinforce > 0 && unoccupiedEntries.length > 0 && freeEntries.length === 0) {
      current = appendLog(
        current,
        `👁️ Entrées Genestealers verrouillées en ligne de vue — aucun Blip ne peut apparaître.`,
        'tactic',
      );
    }

    ai.stage = 'BLIPS';
    ai.blipQueue = sortByDistance(
      current,
      current.blips.filter((b) => b.alive),
    );
    ai.deferredIds = [];
    ai.activeBlipId = null;
    ai.activeBlipAp = 0;

    return {
      state: { ...current, ai },
      sounds,
      delayMs: 350,
      done: false,
    };
  }

  // 2. Activation des Blips
  if (ai.stage === 'BLIPS') {
    /** Clôt l'activation du Blip actif (ou le renvoie en fin de file s'il était bloqué). */
    const finishBlip = () => {
      const id = ai.activeBlipId;
      ai.activeBlipId = null;
      const blip = current.blips.find((b) => b.id === id && b.alive);
      if (!id || !blip) return;
      const deferred = ai.deferredIds ?? [];
      if (
        !ai.activeHasActed &&
        ai.activeBlipAp === RULES.stealerAp &&
        !deferred.includes(id) &&
        ai.blipQueue.length > 0
      ) {
        ai.deferredIds = [...deferred, id];
        ai.blipQueue.push(id);
        return;
      }
      const idleTurns = ai.activeHasActed ? 0 : (blip.idleTurns ?? 0) + 1;
      current = {
        ...current,
        blips: current.blips.map((b) => (b.id === id ? { ...b, idleTurns } : b)),
      };
    };

    while (true) {
      if (!ai.activeBlipId) {
        if (ai.blipQueue.length === 0) {
          ai.stage = 'STEALERS';
          ai.stealerQueue = sortByDistance(
            current,
            current.stealers.filter((s) => s.alive && !s.actedThisTurn),
          );
          ai.activeStealerId = null;
          return stepAiTurn({ ...current, ai }, deps);
        }

        const nextBlipId = ai.blipQueue.shift()!;
        const blip = current.blips.find((b) => b.id === nextBlipId && b.alive);
        if (!blip) continue;
        if (!current.marines.some((m) => m.alive)) continue;

        // Révélation volontaire AVANT de dépenser le moindre PA : si une attaque est
        // possible ce tour-ci, ou si le Blip attend depuis trop longtemps (mode assaut).
        const field = computeMarineDistanceField(current);
        const idle = blip.idleTurns ?? 0;
        const aggressive = idle >= AI_PATIENCE_TURNS;
        const asStealer = planStealer(current, blip, RULES.stealerAp, { field, aggressive });
        if (
          isBlipSpotted(current, blip) ||
          asStealer.kind === 'ATTACK' ||
          (aggressive && asStealer.kind === 'MOVE')
        ) {
          const res = convertBlipToStealers(current, blip.id, true, 'VOLUNTARY');
          return {
            state: { ...res.state, ai },
            sounds: res.sounds,
            delayMs: 260,
            done: false,
          };
        }

        ai.activeBlipId = blip.id;
        ai.activeBlipAp = RULES.stealerAp;
        ai.activeTarget = null;
        ai.activeHasActed = false;
      }

      const blip = current.blips.find((b) => b.id === ai.activeBlipId && b.alive);
      if (!blip) {
        ai.activeBlipId = null;
        continue;
      }
      if (ai.activeBlipAp <= 0) {
        finishBlip();
        continue;
      }

      const field = computeMarineDistanceField(current);
      const plan = planBlipMove(current, blip, ai.activeBlipAp, {
        field,
        previousTarget: ai.activeTarget,
      });
      if (plan.kind === 'WAIT') {
        finishBlip();
        continue;
      }

      ai.activeTarget = { x: plan.node.x, y: plan.node.y };
      ai.activeHasActed = true;
      const nextTile = plan.node.firstStep!;
      const stepDir = getStepDirection(blip.x, blip.y, nextTile.x, nextTile.y, blip.dir ?? 2);
      const door = getDoorBetween(current, blip.x, blip.y, nextTile.x, nextTile.y);
      if (door && !door.open) {
        const edgeKey = getEdgeKey(blip.x, blip.y, nextTile.x, nextTile.y);
        current = {
          ...current,
          doors: { ...current.doors, [edgeKey]: { ...door, open: true } },
          blips: current.blips.map((b) => (b.id === blip.id ? { ...b, dir: stepDir } : b)),
        };
        ai.activeBlipAp -= RULES.stealerCosts.door;

        const turnedBlip = current.blips.find((b) => b.id === blip.id)!;
        if (isBlipSpotted(current, turnedBlip)) {
          const res = convertBlipToStealers(current, blip.id, false, 'MOVED_REVEAL');
          ai.activeBlipId = null;
          ai.activeBlipAp = 0;
          return {
            state: { ...res.state, ai },
            sounds: ['DOOR', ...res.sounds],
            delayMs: 250,
            done: false,
          };
        }

        return {
          state: { ...current, ai },
          sounds: ['DOOR'],
          delayMs: 220,
          done: false,
        };
      }

      const movedBlip: Blip = { ...blip, x: nextTile.x, y: nextTile.y, dir: stepDir };
      current = {
        ...current,
        blips: current.blips.map((b) => (b.id === blip.id ? movedBlip : b)),
      };
      ai.activeBlipAp -= RULES.stealerCosts.step;

      if (isBlipSpotted(current, movedBlip)) {
        const res = convertBlipToStealers(current, movedBlip.id, false, 'MOVED_REVEAL');
        ai.activeBlipId = null;
        ai.activeBlipAp = 0;
        return {
          state: { ...res.state, ai },
          sounds: res.sounds,
          delayMs: 250,
          done: false,
        };
      }

      return {
        state: { ...current, ai },
        sounds: [],
        delayMs: 140,
        done: false,
      };
    }
  }

  // 3. Activation des Genestealers révélés
  if (ai.stage === 'STEALERS') {
    /** Clôt l'activation du Genestealer actif (ou le renvoie en fin de file s'il était bloqué). */
    const finishStealer = () => {
      const id = ai.activeStealerId;
      ai.activeStealerId = null;
      const st = current.stealers.find((s) => s.id === id && s.alive);
      if (!id || !st) return;
      const deferred = ai.deferredIds ?? [];
      if (
        !ai.activeHasActed &&
        st.ap === RULES.stealerAp &&
        !deferred.includes(id) &&
        ai.stealerQueue.length > 0
      ) {
        ai.deferredIds = [...deferred, id];
        ai.stealerQueue.push(id);
        current = {
          ...current,
          stealers: current.stealers.map((s) => (s.id === id ? { ...s, actedThisTurn: false } : s)),
        };
        return;
      }
      const idleTurns = ai.activeHasActed ? 0 : (st.idleTurns ?? 0) + 1;
      current = {
        ...current,
        stealers: current.stealers.map((s) => (s.id === id ? { ...s, idleTurns } : s)),
      };
    };

    /** Prépare les tirs d'Alerte déclenchés par l'action du Genestealer. */
    const queueOverwatch = (stealerId: string, meleeMarineId: string | null): boolean => {
      const updated = current.stealers.find((s) => s.id === stealerId)!;
      const owList = getEligibleOverwatchMarines(current, updated);
      if (owList.length === 0) return false;
      ai.overwatchQueue = owList;
      ai.overwatchTargetId = stealerId;
      ai.pendingMeleeMarineId = meleeMarineId;
      return true;
    };

    while (true) {
      if (!ai.activeStealerId) {
        if (ai.stealerQueue.length === 0) {
          ai.stage = 'FINISH_TURN';
          return stepAiTurn({ ...current, ai }, deps);
        }

        const nextStealerId = ai.stealerQueue.shift()!;
        const st = current.stealers.find(
          (s) => s.id === nextStealerId && s.alive && !s.actedThisTurn,
        );
        if (!st) continue;

        current = {
          ...current,
          stealers: current.stealers.map((s) =>
            s.id === st.id ? { ...s, ap: RULES.stealerAp, actedThisTurn: true } : s,
          ),
        };
        ai.activeStealerId = st.id;
        ai.activeTarget = null;
        ai.activeHasActed = false;
      }

      const st = current.stealers.find((s) => s.id === ai.activeStealerId && s.alive);
      if (!st) {
        ai.activeStealerId = null;
        continue;
      }
      if (st.ap <= 0 || !current.marines.some((m) => m.alive)) {
        finishStealer();
        continue;
      }

      const field = computeMarineDistanceField(current);
      const plan = planStealer(current, st, st.ap, {
        field,
        previousTarget: ai.activeTarget,
        aggressive: (st.idleTurns ?? 0) >= AI_PATIENCE_TURNS,
      });

      if (plan.kind === 'WAIT') {
        finishStealer();
        continue;
      }

      ai.activeHasActed = true;

      // Attaque depuis la case actuelle (après ouverture éventuelle de la porte)
      if (plan.kind === 'ATTACK' && !plan.node.firstStep) {
        ai.activeTarget = null;
        const target = current.marines.find((m) => m.id === plan.marineId)!;
        const newDir = getStepDirection(st.x, st.y, target.x, target.y, st.dir);
        const door = getDoorBetween(current, st.x, st.y, target.x, target.y);
        if (door && !door.open) {
          const edgeKey = getEdgeKey(st.x, st.y, target.x, target.y);
          current = {
            ...current,
            doors: { ...current.doors, [edgeKey]: { ...door, open: true } },
            stealers: current.stealers.map((s) =>
              s.id === st.id ? { ...s, dir: newDir, ap: s.ap - RULES.stealerCosts.door } : s,
            ),
          };
          queueOverwatch(st.id, null);
          return {
            state: { ...current, ai },
            sounds: ['DOOR'],
            delayMs: 220,
            done: false,
          };
        }

        current = {
          ...current,
          stealers: current.stealers.map((s) =>
            s.id === st.id ? { ...s, dir: newDir, ap: s.ap - RULES.stealerCosts.attack } : s,
          ),
        };
        if (queueOverwatch(st.id, target.id)) {
          return stepAiTurn({ ...current, ai }, deps);
        }

        const res = resolveCloseAssault(current, target.id, st.id, false, { rng });
        const nextState: GameState =
          res.state.phase === 'GAMEOVER' ? res.state : { ...res.state, ai };
        return {
          state: nextState,
          sounds: res.sounds,
          delayMs: 450,
          done: nextState.phase === 'GAMEOVER',
        };
      }

      // Déplacement (approche, contournement par le flanc ou repli en embuscade)
      ai.activeTarget = { x: plan.node.x, y: plan.node.y };
      const nextTile = plan.node.firstStep!;
      const newDir = getStepDirection(st.x, st.y, nextTile.x, nextTile.y, st.dir);
      const door = getDoorBetween(current, st.x, st.y, nextTile.x, nextTile.y);
      if (door && !door.open) {
        const edgeKey = getEdgeKey(st.x, st.y, nextTile.x, nextTile.y);
        current = {
          ...current,
          doors: { ...current.doors, [edgeKey]: { ...door, open: true } },
          stealers: current.stealers.map((s) =>
            s.id === st.id ? { ...s, dir: newDir, ap: s.ap - RULES.stealerCosts.door } : s,
          ),
        };
        queueOverwatch(st.id, null);
        return {
          state: { ...current, ai },
          sounds: ['DOOR'],
          delayMs: 220,
          done: false,
        };
      }

      current = {
        ...current,
        stealers: current.stealers.map((s) =>
          s.id === st.id
            ? {
                ...s,
                dir: newDir,
                x: nextTile.x,
                y: nextTile.y,
                ap: s.ap - RULES.stealerCosts.step,
              }
            : s,
        ),
      };
      queueOverwatch(st.id, null);

      return {
        state: { ...current, ai },
        sounds: [],
        delayMs: 160,
        done: false,
      };
    }
  }

  // 4. Fin de tour (extinction des flammes, incrément tour, victoire survie, nouveau tour Marine)
  current = {
    ...current,
    fireTiles: {},
    turn: current.turn + 1,
    isAnimating: false,
    ai: null,
  };

  // Conditions de fin évaluées en fin de tour (survie, limite de tours…) : voir victory/.
  current = evaluateEndConditions(current, { type: 'TURN_END' });
  if (current.phase === 'GAMEOVER') {
    const endSounds: SoundId[] = current.gameOver?.victory ? ['SCREECH'] : [];
    return { state: current, sounds: endSounds, delayMs: 0, done: true };
  }

  const nextMarineTurn = beginMarineTurnCore(current, { rng });
  return {
    state: nextMarineTurn.state,
    sounds: nextMarineTurn.sounds,
    delayMs: 0,
    done: true,
  };
}

export function runAiTurnToCompletion(
  state: GameState,
  deps: EngineDeps = {},
  maxSteps = 500,
): { state: GameState; sounds: SoundId[]; steps: number } {
  let current = state.phase === 'STEALERS' ? state : initAiTurn(state);
  const sounds: SoundId[] = [];
  let steps = 0;

  while (steps < maxSteps) {
    const res = stepAiTurn(current, deps);
    current = res.state;
    sounds.push(...res.sounds);
    steps++;
    if (res.done) break;
  }

  return { state: current, sounds, steps };
}
