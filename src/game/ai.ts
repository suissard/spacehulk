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
  triggerGameOver,
} from './combat';
import { bfsPath, findNearestMarine, hasLineOfSight } from './pathfinding';
import type {
  AiStepResult,
  Blip,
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
    (m) => m.alive && hasLineOfSight(state, m.x, m.y, m.dir, tile.x, tile.y, 18),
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

export function convertBlipToStealers(
  state: GameState,
  blipId: string,
  canActThisTurn = true,
  reason: 'REVEAL' | 'VOLUNTARY' | 'MOVED_REVEAL' = 'REVEAL',
  now = Date.now(),
): { state: GameState; sounds: SoundId[] } {
  const blip = state.blips.find((b) => b.id === blipId && b.alive);
  if (!blip) return { state, sounds: [] };

  const blips = state.blips.map((b) => (b.id === blipId ? { ...b, alive: false } : b));
  let next: GameState = { ...state, blips };

  const adjacent: Point[] = [];
  for (let d = 0; d < 4; d++) {
    const nx = blip.x + DIR_DX[d];
    const ny = blip.y + DIR_DY[d];
    if (isWalkableTile(next, nx, ny) && !isDoorClosedBetween(next, blip.x, blip.y, nx, ny)) {
      adjacent.push({ x: nx, y: ny });
    }
  }
  adjacent.sort(
    (a, b) => Number(isTileWatchedByMarine(next, a)) - Number(isTileWatchedByMarine(next, b)),
  );
  const candidates = [{ x: blip.x, y: blip.y }, ...adjacent];

  let spawned = 0;
  let nextEntityId = next.nextEntityId;
  const newStealers: Stealer[] = [];

  for (const pos of candidates) {
    if (spawned >= blip.count) break;
    const occupiedNow =
      isOccupied(next, pos.x, pos.y) ||
      newStealers.some((s) => s.x === pos.x && s.y === pos.y);
    if (!occupiedNow) {
      newStealers.push({
        id: 's' + nextEntityId++,
        x: pos.x,
        y: pos.y,
        spawnOrigin: { x: blip.x, y: blip.y },
        dir: 2,
        ap: canActThisTurn ? 6 : 0,
        actedThisTurn: !canActThisTurn,
        alive: true,
      });
      spawned++;
    }
  }

  next = {
    ...next,
    stealers: [...next.stealers, ...newStealers],
    nextEntityId,
  };

  next = appendEffect(next, {
    type: 'RADAR_PING',
    x: blip.x,
    y: blip.y,
    color: '#c084fc',
    start: now,
    expires: now + 520,
  });

  if (reason === 'VOLUNTARY') {
    next = appendLog(
      next,
      `📡 Révélation volontaire (0 PA dépensé) : ${spawned} Genestealer(s) prêts à agir (6 PA) !`,
      'text-purple-400 font-bold',
    );
  } else if (!canActThisTurn) {
    next = appendLog(
      next,
      `📡 Écho révélé après mouvement : ${spawned} Genestealer(s) déployés (0 PA ce tour).`,
      'text-purple-300 font-bold',
    );
  } else {
    next = appendLog(
      next,
      `📡 Écho radar révélé : ${spawned} Genestealer(s) surgissent !`,
      'text-purple-400 font-bold',
    );
  }

  return { state: next, sounds: ['SCREECH'] };
}

export function checkMarineRevealBlips(
  state: GameState,
  now = Date.now(),
): { state: GameState; sounds: SoundId[] } {
  let current = state;
  const sounds: SoundId[] = [];
  for (const blip of state.blips) {
    const liveBlip = current.blips.find((b) => b.id === blip.id && b.alive);
    if (!liveBlip) continue;
    if (isBlipSpotted(current, liveBlip)) {
      const res = convertBlipToStealers(current, liveBlip.id, true, 'REVEAL', now);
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
        hasLineOfSight(state, m.x, m.y, m.dir, stealer.x, stealer.y, 18),
    )
    .map((m) => m.id);
}

export function beginMarineTurnCore(
  state: GameState,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const now = deps.now ?? Date.now();
  const cpBonus = state.mission.balance?.cpBonus ?? 0;
  const cp = Math.min(8, rollD6(rng) + cpBonus);

  let next: GameState = {
    ...state,
    phase: 'MARINES',
    isAnimating: false,
    targetMode: null,
    cp,
    timeLeft: 180,
    ai: null,
    marines: state.marines.map((m) =>
      m.alive
        ? {
            ...m,
            ap: 4,
            overwatch: false,
            guard: false,
            sustainedTarget: null,
          }
        : m,
    ),
  };

  next = appendLog(next, `Tour ${next.turn} — Commandement : +${cp} PC.`, 'text-emerald-400');
  return checkMarineRevealBlips(next, now);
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
    },
  };
}

export function stepAiTurn(state: GameState, deps: EngineDeps = {}): AiStepResult {
  const rng = deps.rng ?? Math.random;
  const now = deps.now ?? Date.now();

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
      if (marine && hasLineOfSight(current, marine.x, marine.y, marine.dir, target.x, target.y, 18)) {
        const res = fireBolterAt(current, marine.id, target.id, true, { rng, now });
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
      const res = resolveCloseAssault(current, meleeMarineId, stealerId, false, { rng, now });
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
    let maxBlipSize = 3;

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
      current = appendEffect(current, {
        type: 'RADAR_PING',
        x: pos.x,
        y: pos.y,
        color: '#22c55e',
        start: now,
        expires: now + 600,
      });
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
        'text-purple-300',
      );
    } else if (desiredReinforce > 0 && unoccupiedEntries.length > 0 && freeEntries.length === 0) {
      current = appendLog(
        current,
        `👁️ Entrées Genestealers verrouillées en ligne de vue — aucun Blip ne peut apparaître.`,
        'text-sky-300',
      );
    }

    ai.stage = 'BLIPS';
    ai.blipQueue = current.blips.filter((b) => b.alive).map((b) => b.id);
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
    while (true) {
      if (!ai.activeBlipId) {
        if (ai.blipQueue.length === 0) {
          ai.stage = 'STEALERS';
          ai.stealerQueue = current.stealers
            .filter((s) => s.alive && !s.actedThisTurn)
            .map((s) => s.id);
          ai.activeStealerId = null;
          return stepAiTurn({ ...current, ai }, deps);
        }

        const nextBlipId = ai.blipQueue.shift()!;
        const blip = current.blips.find((b) => b.id === nextBlipId && b.alive);
        if (!blip) continue;

        const nearestInit = findNearestMarine(current, blip.x, blip.y);
        if (!nearestInit) continue;

        // Cas 1 : Révélation volontaire AVANT de dépenser le moindre PA
        const initPath = bfsPath(current, blip.x, blip.y, nearestInit.x, nearestInit.y, true);
        if (isBlipSpotted(current, blip) || (initPath && initPath.length - 1 <= 6)) {
          const res = convertBlipToStealers(current, blip.id, true, 'VOLUNTARY', now);
          return {
            state: { ...res.state, ai },
            sounds: res.sounds,
            delayMs: 260,
            done: false,
          };
        }

        ai.activeBlipId = blip.id;
        ai.activeBlipAp = 6;
      }

      const blip = current.blips.find((b) => b.id === ai.activeBlipId && b.alive);
      if (!blip || ai.activeBlipAp <= 0) {
        ai.activeBlipId = null;
        ai.activeBlipAp = 0;
        continue;
      }

      const nearest = findNearestMarine(current, blip.x, blip.y);
      if (!nearest) {
        ai.activeBlipId = null;
        continue;
      }

      const path = bfsPath(current, blip.x, blip.y, nearest.x, nearest.y, true);
      if (!path || path.length < 2) {
        ai.activeBlipId = null;
        continue;
      }

      const nextTile = path[1];
      const door = getDoorBetween(current, blip.x, blip.y, nextTile.x, nextTile.y);
      if (door && !door.open) {
        const edgeKey = getEdgeKey(blip.x, blip.y, nextTile.x, nextTile.y);
        current = {
          ...current,
          doors: {
            ...current.doors,
            [edgeKey]: { ...door, open: true },
          },
        };
        ai.activeBlipAp -= 1;

        if (isBlipSpotted(current, blip)) {
          const res = convertBlipToStealers(current, blip.id, false, 'MOVED_REVEAL', now);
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

      if (isOccupied(current, nextTile.x, nextTile.y)) {
        ai.activeBlipId = null;
        ai.activeBlipAp = 0;
        continue;
      }

      // Interdiction d'approche : un Blip ne peut pas entrer sur une case visible par un Marine.
      // Il doit se convertir hors de vue avant d'avancer.
      if (isTileWatchedByMarine(current, nextTile)) {
        const canAct = ai.activeBlipAp === 6;
        const res = convertBlipToStealers(
          current,
          blip.id,
          canAct,
          canAct ? 'VOLUNTARY' : 'MOVED_REVEAL',
          now,
        );
        ai.activeBlipId = null;
        ai.activeBlipAp = 0;
        return {
          state: { ...res.state, ai },
          sounds: res.sounds,
          delayMs: 250,
          done: false,
        };
      }

      const movedBlip: Blip = { ...blip, x: nextTile.x, y: nextTile.y };
      current = {
        ...current,
        blips: current.blips.map((b) => (b.id === blip.id ? movedBlip : b)),
      };
      ai.activeBlipAp -= 1;

      if (isBlipSpotted(current, movedBlip)) {
        const res = convertBlipToStealers(current, movedBlip.id, false, 'MOVED_REVEAL', now);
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
            s.id === st.id ? { ...s, ap: 6, actedThisTurn: true } : s,
          ),
        };
        ai.activeStealerId = st.id;
      }

      const st = current.stealers.find((s) => s.id === ai.activeStealerId && s.alive);
      if (!st || st.ap <= 0) {
        ai.activeStealerId = null;
        continue;
      }

      const nearest = findNearestMarine(current, st.x, st.y);
      if (!nearest) {
        ai.activeStealerId = null;
        continue;
      }

      const dist = Math.abs(nearest.x - st.x) + Math.abs(nearest.y - st.y);
      if (dist === 1) {
        const newDir = getStepDirection(st.x, st.y, nearest.x, nearest.y, st.dir);
        const door = getDoorBetween(current, st.x, st.y, nearest.x, nearest.y);
        if (door && !door.open) {
          const edgeKey = getEdgeKey(st.x, st.y, nearest.x, nearest.y);
          current = {
            ...current,
            doors: {
              ...current.doors,
              [edgeKey]: { ...door, open: true },
            },
            stealers: current.stealers.map((s) =>
              s.id === st.id ? { ...s, dir: newDir, ap: s.ap - 1 } : s,
            ),
          };
          const updatedStealer = current.stealers.find((s) => s.id === st.id)!;
          const owList = getEligibleOverwatchMarines(current, updatedStealer);
          if (owList.length > 0) {
            ai.overwatchQueue = owList;
            ai.overwatchTargetId = st.id;
            ai.pendingMeleeMarineId = null;
          }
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
            s.id === st.id ? { ...s, dir: newDir, ap: s.ap - 1 } : s,
          ),
        };
        const updatedStealer = current.stealers.find((s) => s.id === st.id)!;
        const owList = getEligibleOverwatchMarines(current, updatedStealer);
        if (owList.length > 0) {
          ai.overwatchQueue = owList;
          ai.overwatchTargetId = st.id;
          ai.pendingMeleeMarineId = nearest.id;
          return stepAiTurn({ ...current, ai }, deps);
        }

        const res = resolveCloseAssault(current, nearest.id, st.id, false, { rng, now });
        const nextState: GameState =
          res.state.phase === 'GAMEOVER' ? res.state : { ...res.state, ai };
        return {
          state: nextState,
          sounds: res.sounds,
          delayMs: 450,
          done: nextState.phase === 'GAMEOVER',
        };
      }

      const path = bfsPath(current, st.x, st.y, nearest.x, nearest.y, true);
      if (!path || path.length < 2) {
        ai.activeStealerId = null;
        continue;
      }

      const nextTile = path[1];
      const door = getDoorBetween(current, st.x, st.y, nextTile.x, nextTile.y);
      if (door && !door.open) {
        const newDir = getStepDirection(st.x, st.y, nextTile.x, nextTile.y, st.dir);
        const edgeKey = getEdgeKey(st.x, st.y, nextTile.x, nextTile.y);
        current = {
          ...current,
          doors: {
            ...current.doors,
            [edgeKey]: { ...door, open: true },
          },
          stealers: current.stealers.map((s) =>
            s.id === st.id ? { ...s, dir: newDir, ap: s.ap - 1 } : s,
          ),
        };
        const updatedStealer = current.stealers.find((s) => s.id === st.id)!;
        const owList = getEligibleOverwatchMarines(current, updatedStealer);
        if (owList.length > 0) {
          ai.overwatchQueue = owList;
          ai.overwatchTargetId = st.id;
          ai.pendingMeleeMarineId = null;
        }
        return {
          state: { ...current, ai },
          sounds: ['DOOR'],
          delayMs: 220,
          done: false,
        };
      }

      if (
        !isWalkableTile(current, nextTile.x, nextTile.y) ||
        isOccupied(current, nextTile.x, nextTile.y) ||
        (nextTile.x === st.x && nextTile.y === st.y)
      ) {
        ai.activeStealerId = null;
        continue;
      }

      const newDir = getStepDirection(st.x, st.y, nextTile.x, nextTile.y, st.dir);
      current = {
        ...current,
        stealers: current.stealers.map((s) =>
          s.id === st.id
            ? { ...s, dir: newDir, x: nextTile.x, y: nextTile.y, ap: s.ap - 1 }
            : s,
        ),
      };
      const updatedStealer = current.stealers.find((s) => s.id === st.id)!;
      const owList = getEligibleOverwatchMarines(current, updatedStealer);
      if (owList.length > 0) {
        ai.overwatchQueue = owList;
        ai.overwatchTargetId = st.id;
        ai.pendingMeleeMarineId = null;
      }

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

  if (
    current.mission.winType === 'SURVIVE_TURNS' &&
    current.turn > current.mission.winTarget
  ) {
    current = triggerGameOver(
      current,
      true,
      `Votre escouade a tenu ${current.mission.winTarget} tours complets ! Téléportation d'extraction réussie.`,
    );
    return { state: current, sounds: [], delayMs: 0, done: true };
  }

  if (
    current.mission.winType !== 'SURVIVE_TURNS' &&
    typeof current.mission.maxTurns === 'number' &&
    current.turn > current.mission.maxTurns
  ) {
    current = triggerGameOver(
      current,
      false,
      `Délai tactique dépassé (${current.mission.maxTurns} tours) : le secteur s'effondre avant l'accomplissement de la mission.`,
    );
    return { state: current, sounds: [], delayMs: 0, done: true };
  }

  const nextMarineTurn = beginMarineTurnCore(current, { rng, now });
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
