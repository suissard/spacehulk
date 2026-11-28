import { beginMarineTurnCore, checkMarineRevealBlips, initAiTurn, stepAiTurn } from './ai';
import { createRngStream, seedRngState } from './rng';
import {
  DIR_DX,
  DIR_DY,
  buildBoardFromMission,
  getDoorBetween,
  getEdgeKey,
  getFrontDoorForMarine,
  getSelectedMarine,
  inBounds,
  isDoorClosedBetween,
  isOccupied,
} from './board';
import {
  appendLog,
  checkVictory,
  fireBolterAt,
  fireFlamerAt,
  resolveCloseAssault,
} from './combat';
import { SQUAD_TEMPLATES, getMissionByIndex } from './missions';
import { getDefaultTerminatorName, sanitizeTerminatorName } from '../paint/storage';
import {
  getMarineMoveOptions,
  getMeleeTargetForMarine,
  getVisibleStealersForMarine,
  hasLineOfSight,
} from './pathfinding';
import type {
  ActionResult,
  AiStepResult,
  Direction,
  EngineDeps,
  GameAction,
  GameState,
  Marine,
  MissionDef,
  MoveType,
  SoundId,
} from './types';

function ok(state: GameState, sounds: SoundId[] = [], toast: string | null = null): ActionResult {
  return { state, sounds, toast };
}

/** Coût en PA d'un pivot de 90° d'un Terminator. */
export const TURN_COST = 1;

export function createInitialState(
  missionIndex = 0,
  missionOverride?: MissionDef,
  seed = 0,
): GameState {
  const mission = missionOverride ?? getMissionByIndex(missionIndex);
  const board = buildBoardFromMission(mission);

  return {
    started: false,
    missionIndex,
    mission,
    phase: 'MENU',
    turn: 1,
    cp: 0,
    timerEnabled: true,
    timeLeft: 180,
    kills: 0,
    isAnimating: false,
    targetMode: null,
    selectedMarineId: SQUAD_TEMPLATES[0].id,
    cols: board.cols,
    rows: board.rows,
    grid: board.grid,
    doors: board.doors,
    entryPoints: board.entryPoints,
    fireTiles: {},
    catPos: board.catPos,
    marines: [],
    stealers: [],
    blips: [],
    showEnemyRange: true,
    effects: [],
    shakeUntil: 0,
    shakeIntensity: 0,
    logs: [],
    nextEntityId: 1,
    nextLogId: 1,
    rngState: seedRngState(seed),
    gameOver: null,
    ai: null,
  };
}

export function previewMission(
  state: GameState,
  missionIndex: number,
  missionOverride?: MissionDef,
): GameState {
  const mission = missionOverride ?? getMissionByIndex(missionIndex);
  const board = buildBoardFromMission(mission);
  return {
    ...state,
    missionIndex,
    mission,
    cols: board.cols,
    rows: board.rows,
    grid: board.grid,
    doors: board.doors,
    entryPoints: board.entryPoints,
    catPos: board.catPos,
  };
}

export function startMission(
  state: GameState,
  missionIndex: number,
  timerEnabled: boolean,
  deps: EngineDeps = {},
  missionOverride?: MissionDef,
  customNames?: Record<string, string>,
): ActionResult {
  const rng = deps.rng ?? Math.random;
  const now = deps.now ?? Date.now();
  const mission = missionOverride ?? getMissionByIndex(missionIndex);
  const board = buildBoardFromMission(mission);
  const maxBlipSize = mission.balance?.maxBlipSize ?? 3;

  const marines: Marine[] = SQUAD_TEMPLATES.map((tpl, i) => {
    const pos = mission.marines[i] ?? mission.marines[0];
    return {
      ...tpl,
      name: customNames ? sanitizeTerminatorName(customNames[tpl.code], tpl.name) : tpl.name,
      x: pos.x,
      y: pos.y,
      dir: pos.dir,
      ap: 4,
      alive: true,
      overwatch: false,
      jammed: false,
      guard: false,
      hasCat: false,
      ammo: tpl.isFlamer ? 6 : 99,
      sustainedTarget: null,
    };
  });

  let nextEntityId = 1;
  let next: GameState = {
    ...state,
    started: true,
    missionIndex,
    mission,
    phase: 'MARINES',
    turn: 1,
    cp: 0,
    timerEnabled,
    timeLeft: 180,
    kills: 0,
    isAnimating: false,
    targetMode: null,
    selectedMarineId: marines[0].id,
    cols: board.cols,
    rows: board.rows,
    grid: board.grid,
    doors: board.doors,
    entryPoints: board.entryPoints,
    fireTiles: {},
    catPos: board.catPos,
    marines,
    stealers: [],
    blips: [],
    effects: [],
    shakeUntil: 0,
    shakeIntensity: 0,
    logs: [],
    nextEntityId,
    nextLogId: 1,
    gameOver: null,
    ai: null,
  };

  for (const bp of mission.initialBlips) {
    if (inBounds(next, bp.x, bp.y) && !isOccupied(next, bp.x, bp.y)) {
      next = {
        ...next,
        blips: [
          ...next.blips,
          {
            id: 'b' + nextEntityId++,
            x: bp.x,
            y: bp.y,
            count: Math.floor(rng() * maxBlipSize) + 1,
            alive: true,
          },
        ],
        nextEntityId,
      };
    }
  }

  next = appendLog(next, `=== ${mission.code} : ${mission.title} ===`, 'text-amber-400 font-bold');
  const turnRes = beginMarineTurnCore(next, { rng, now });
  return ok(turnRes.state, ['PING', ...turnRes.sounds]);
}

export function applyTerminatorNames(
  state: GameState,
  namesByCode: Record<string, string>,
): ActionResult {
  if (state.marines.length === 0) return ok(state);
  return ok({
    ...state,
    marines: state.marines.map((u) => ({
      ...u,
      name: sanitizeTerminatorName(namesByCode[u.code], getDefaultTerminatorName(u.code)),
    })),
  });
}

export function selectMarine(state: GameState, marineId: string): ActionResult {
  const target = state.marines.find((u) => u.id === marineId && u.alive);
  if (!target) return ok(state);
  return ok({
    ...state,
    selectedMarineId: target.id,
    targetMode: null,
  });
}

export function marineMove(
  state: GameState,
  moveType: MoveType,
  deps: EngineDeps = {},
): ActionResult {
  if (state.phase !== 'MARINES' || state.isAnimating) return ok(state);
  const m = getSelectedMarine(state);
  if (!m) return ok(state);

  const cleared: GameState = { ...state, targetMode: null };
  const opt = getMarineMoveOptions(cleared, m).find((o) => o.type === moveType);
  if (!opt) {
    return ok(cleared, [], 'Déplacement bloqué ou PA insuffisants.');
  }

  const sounds: SoundId[] = ['STEP'];
  let toast: string | null = null;
  let pickedCat = false;
  let catPos = cleared.catPos;

  if (cleared.mission.winType === 'CAT_RETRIEVAL' && catPos && opt.x === catPos.x && opt.y === catPos.y) {
    pickedCat = true;
    catPos = null;
    sounds.push('PING');
    toast = '🤖 C.A.T. récupéré ! Ramenez-le à la zone ouest.';
  }

  let next: GameState = {
    ...cleared,
    catPos,
    marines: cleared.marines.map((u) =>
      u.id === m.id
        ? {
            ...u,
            ap: u.ap - opt.cost,
            x: opt.x,
            y: opt.y,
            overwatch: false,
            guard: false,
            sustainedTarget: null,
            hasCat: u.hasCat || pickedCat,
          }
        : u,
    ),
  };

  if (pickedCat) {
    next = appendLog(next, `${m.name} récupère l'unité C.A.T. !`, 'text-cyan-400 font-bold');
  }

  const movedMarine = next.marines.find((u) => u.id === m.id)!;
  if (next.mission.winType === 'CAT_RETRIEVAL' && movedMarine.hasCat && next.grid[movedMarine.y][movedMarine.x] === 4) {
    next = checkVictory(next);
    return ok(next, sounds, toast);
  }

  const reveal = checkMarineRevealBlips(next, deps.now ?? Date.now());
  return ok(reveal.state, [...sounds, ...reveal.sounds], toast);
}

export function marineTurn(
  state: GameState,
  deltaDir: -1 | 1,
  deps: EngineDeps = {},
): ActionResult {
  if (state.phase !== 'MARINES' || state.isAnimating) return ok(state);
  const cost = TURN_COST;
  const m = getSelectedMarine(state);
  if (!m || m.ap < cost) {
    return ok(state, [], `${cost} PA requis pour pivoter.`);
  }

  const newDir = (((m.dir + deltaDir + 4) % 4) as Direction);
  const next: GameState = {
    ...state,
    targetMode: null,
    marines: state.marines.map((u) =>
      u.id === m.id
        ? {
            ...u,
            ap: u.ap - cost,
            dir: newDir,
            overwatch: false,
            sustainedTarget: null,
          }
        : u,
    ),
  };

  const reveal = checkMarineRevealBlips(next, deps.now ?? Date.now());
  return ok(reveal.state, ['STEP', ...reveal.sounds]);
}

export function marineToggleDoor(
  state: GameState,
  targetDoorKey?: string | null,
  deps: EngineDeps = {},
): ActionResult {
  if (state.phase !== 'MARINES' || state.isAnimating) return ok(state);
  const m = getSelectedMarine(state);
  if (!m || m.ap < 1) {
    return ok(state, [], '1 PA requis pour actionner une porte.');
  }

  let doorKey: string | null = targetDoorKey ?? null;
  if (!doorKey) {
    const front = getFrontDoorForMarine(state, m);
    doorKey = front ? front.key : null;
  }

  const door = doorKey ? state.doors[doorKey] : null;
  if (!doorKey || !door) {
    return ok(state, [], 'Aucune porte blindée devant ce Terminator.');
  }

  const toggledOpen = !door.open;
  let next: GameState = {
    ...state,
    doors: {
      ...state.doors,
      [doorKey]: { ...door, open: toggledOpen },
    },
    marines: state.marines.map((u) =>
      u.id === m.id ? { ...u, ap: u.ap - 1, sustainedTarget: null } : u,
    ),
  };

  next = appendLog(
    next,
    `${m.name} ${toggledOpen ? 'ouvre' : 'ferme'} une porte blindée.`,
    'text-cyan-300',
  );

  const reveal = checkMarineRevealBlips(next, deps.now ?? Date.now());
  return ok(reveal.state, ['DOOR', ...reveal.sounds]);
}

export function marineOverwatch(state: GameState): ActionResult {
  if (state.phase !== 'MARINES' || state.isAnimating) return ok(state);
  const m = getSelectedMarine(state);
  if (!m) return ok(state);
  if (m.isFlamer) return ok(state, [], 'Le Lance-Flammes ne peut pas se mettre en Alerte.');
  if (m.jammed) return ok(state, [], "Arme enrayée ! Désenrayez-la d'abord (1 PA).");
  if (m.ap < 2) return ok(state, [], "2 PA requis pour l'État d'Alerte.");

  let next: GameState = {
    ...state,
    marines: state.marines.map((u) =>
      u.id === m.id ? { ...u, ap: u.ap - 2, overwatch: true, guard: false } : u,
    ),
  };
  next = appendLog(next, `${m.name} passe en État d'Alerte.`, 'text-amber-300');
  return ok(next, ['PING']);
}

export function marineGuard(state: GameState): ActionResult {
  if (state.phase !== 'MARINES' || state.isAnimating) return ok(state);
  const m = getSelectedMarine(state);
  if (!m || m.ap < 2) {
    return ok(state, [], '2 PA requis pour la Position de Garde.');
  }

  let next: GameState = {
    ...state,
    marines: state.marines.map((u) =>
      u.id === m.id ? { ...u, ap: u.ap - 2, guard: true, overwatch: false } : u,
    ),
  };
  next = appendLog(next, `${m.name} adopte la Position de Garde.`, 'text-sky-300');
  return ok(next, ['STEP']);
}

export function marineUnjam(state: GameState): ActionResult {
  if (state.phase !== 'MARINES' || state.isAnimating) return ok(state);
  const m = getSelectedMarine(state);
  if (!m || !m.jammed) return ok(state, [], "Cette arme n'est pas enrayée.");
  if (m.ap < 1) return ok(state, [], '1 PA requis pour désenrayer.');

  let next: GameState = {
    ...state,
    marines: state.marines.map((u) =>
      u.id === m.id ? { ...u, ap: u.ap - 1, jammed: false } : u,
    ),
  };
  next = appendLog(next, `${m.name} désenraye son Fulgurant.`, 'text-emerald-300');
  return ok(next, ['DOOR']);
}

export function spendCommandPoint(state: GameState): ActionResult {
  if (state.phase !== 'MARINES' || state.isAnimating) return ok(state);
  const m = getSelectedMarine(state);
  if (!m) return ok(state);
  if (state.cp <= 0) return ok(state, [], 'Plus de Points de Commandement ce tour.');

  let next: GameState = {
    ...state,
    cp: state.cp - 1,
    marines: state.marines.map((u) => (u.id === m.id ? { ...u, ap: u.ap + 1 } : u)),
  };
  next = appendLog(next, `+1 PA attribué à ${m.name} (1 PC).`, 'text-amber-400');
  return ok(next, ['PING']);
}

function finalizeMarineCombat(
  res: { state: GameState; sounds: SoundId[] },
  now: number,
): ActionResult {
  if (res.state.phase !== 'MARINES') {
    return ok(res.state, res.sounds);
  }
  const reveal = checkMarineRevealBlips(res.state, now);
  return ok(reveal.state, [...res.sounds, ...reveal.sounds]);
}

export function marineFireButton(state: GameState, deps: EngineDeps = {}): ActionResult {
  if (state.phase !== 'MARINES' || state.isAnimating) return ok(state);
  const m = getSelectedMarine(state);
  if (!m) return ok(state);

  if (m.jammed) {
    return marineUnjam(state);
  }

  const frontStealer = getMeleeTargetForMarine(state, m);
  if (frontStealer) {
    if (m.ap < 1) {
      return ok(state, [], "1 PA requis pour l'assaut au corps-à-corps.");
    }
    const spent: GameState = {
      ...state,
      marines: state.marines.map((u) => (u.id === m.id ? { ...u, ap: u.ap - 1 } : u)),
    };
    const res = resolveCloseAssault(spent, m.id, frontStealer.id, true, deps);
    return finalizeMarineCombat(res, deps.now ?? Date.now());
  }

  if (m.isFlamer) {
    if (m.ammo <= 0) {
      return ok(state, [], 'Plus de prométhium dans le Lance-Flammes !');
    }
    if (m.ap < 2) {
      return ok(state, [], '2 PA requis pour le Lance-Flammes Lourd.');
    }
    const nextMode = state.targetMode === 'FLAMER' ? null : 'FLAMER';
    return ok(
      { ...state, targetMode: nextMode },
      [],
      nextMode === 'FLAMER'
        ? '🔥 Touchez une case en ligne de vue pour embraser la zone 3×3 (83%).'
        : null,
    );
  }

  if (m.ap < 1) {
    return ok(state, [], '1 PA requis pour tirer.');
  }

  const visibleStealers = getVisibleStealersForMarine(state, m);
  if (visibleStealers.length === 0) {
    return ok(state, [], 'Aucun Genestealer en ligne de vue frontale.');
  }

  const res = fireBolterAt(state, m.id, visibleStealers[0].id, false, deps);
  return finalizeMarineCombat(res, deps.now ?? Date.now());
}

export function handleCanvasClick(
  state: GameState,
  x: number,
  y: number,
  deps: EngineDeps = {},
): ActionResult {
  if (state.phase !== 'MARINES' || state.isAnimating) return ok(state);
  if (!inBounds(state, x, y)) return ok(state);

  const sel = getSelectedMarine(state);
  if (!sel) return ok(state);

  if (state.targetMode === 'FLAMER') {
    const res = fireFlamerAt(state, sel.id, x, y, deps);
    return ok(res.state, res.sounds, res.toast);
  }

  const clickedMarine = state.marines.find((u) => u.alive && u.x === x && u.y === y);
  if (clickedMarine) {
    return ok({ ...state, selectedMarineId: clickedMarine.id });
  }

  const clickedStealer = state.stealers.find((s) => s.alive && s.x === x && s.y === y);
  if (clickedStealer) {
    const dist = Math.abs(sel.x - x) + Math.abs(sel.y - y);
    if (
      dist === 1 &&
      !isDoorClosedBetween(state, sel.x, sel.y, x, y) &&
      sel.x + DIR_DX[sel.dir] === x &&
      sel.y + DIR_DY[sel.dir] === y
    ) {
      if (sel.ap >= 1) {
        const spent: GameState = {
          ...state,
          marines: state.marines.map((u) => (u.id === sel.id ? { ...u, ap: u.ap - 1 } : u)),
        };
        const res = resolveCloseAssault(spent, sel.id, clickedStealer.id, true, deps);
        return finalizeMarineCombat(res, deps.now ?? Date.now());
      }
      return ok(state, [], "1 PA requis pour l'assaut.");
    }
    if (
      !sel.isFlamer &&
      !sel.jammed &&
      sel.ap >= 1 &&
      hasLineOfSight(state, sel.x, sel.y, sel.dir, x, y, 18)
    ) {
      const res = fireBolterAt(state, sel.id, clickedStealer.id, false, deps);
      return finalizeMarineCombat(res, deps.now ?? Date.now());
    }
  }

  const frontDoor = getDoorBetween(state, sel.x, sel.y, x, y);
  if (
    frontDoor &&
    sel.x + DIR_DX[sel.dir] === x &&
    sel.y + DIR_DY[sel.dir] === y &&
    !frontDoor.open
  ) {
    return marineToggleDoor(state, getEdgeKey(sel.x, sel.y, x, y), deps);
  }

  const moveOpt = getMarineMoveOptions(state, sel).find((o) => o.x === x && o.y === y);
  if (moveOpt) {
    return marineMove(state, moveOpt.type, deps);
  }

  return ok(state);
}

export function endMarineTurn(state: GameState): ActionResult {
  if (state.phase !== 'MARINES' || state.isAnimating) return ok(state);
  return ok(initAiTurn(state));
}

export function tickTimer(state: GameState): ActionResult {
  if (state.phase !== 'MARINES' || !state.timerEnabled) return ok(state);
  const timeLeft = state.timeLeft - 1;
  if (timeLeft <= 0) {
    let next = appendLog(
      { ...state, timeLeft: 0 },
      '⏱ Temps écoulé — Phase Genestealer !',
      'text-red-400 font-bold',
    );
    next = initAiTurn(next);
    return ok(next, [], '⏱ Sablier écoulé ! Fin automatique du tour Marine.');
  }
  return ok({ ...state, timeLeft });
}

export function dispatchGameAction(
  state: GameState,
  action: GameAction,
  deps: EngineDeps = {},
): ActionResult {
  switch (action.type) {
    case 'PREVIEW_MISSION':
      return ok(previewMission(state, action.missionIndex, action.mission));
    case 'START_MISSION':
      return startMission(
        state,
        action.missionIndex,
        action.timerEnabled,
        deps,
        action.mission,
        action.customNames,
      );
    case 'APPLY_TERMINATOR_NAMES':
      return applyTerminatorNames(state, action.namesByCode);
    case 'SELECT_MARINE':
      return selectMarine(state, action.marineId);
    case 'MOVE_MARINE':
      return marineMove(state, action.moveType, deps);
    case 'TURN_MARINE':
      return marineTurn(state, action.deltaDir, deps);
    case 'TOGGLE_DOOR':
      return marineToggleDoor(state, action.doorKey, deps);
    case 'OVERWATCH':
      return marineOverwatch(state);
    case 'GUARD':
      return marineGuard(state);
    case 'UNJAM':
      return marineUnjam(state);
    case 'SPEND_CP':
      return spendCommandPoint(state);
    case 'FIRE_BUTTON':
      return marineFireButton(state, deps);
    case 'CANVAS_CLICK':
      return handleCanvasClick(state, action.x, action.y, deps);
    case 'END_MARINE_TURN':
      return endMarineTurn(state);
    case 'TICK_TIMER':
      return tickTimer(state);
    case 'TOGGLE_ENEMY_RANGE': {
      const showEnemyRange = !state.showEnemyRange;
      return ok(
        { ...state, showEnemyRange },
        [],
        showEnemyRange ? '📡 Portées Xenos affichées.' : '📡 Portées Xenos masquées.',
      );
    }
    case 'SET_TIMER_ENABLED':
      return ok({ ...state, timerEnabled: action.enabled });
  }
}

/**
 * Exécute `fn` avec un PRNG tiré de `state.rngState` et réinjecte l'état final du PRNG
 * dans le résultat. Si aucun dé n'a été lancé, le résultat est renvoyé tel quel
 * (préserve l'identité référentielle des no-op).
 */
function withGameRng<R extends { state: GameState }>(
  state: GameState,
  now: number,
  fn: (deps: Required<EngineDeps>) => R,
): R {
  const stream = createRngStream(state.rngState);
  const res = fn({ rng: stream.next, now });
  const rngState = stream.getState();
  if (rngState === res.state.rngState) return res;
  return { ...res, state: { ...res.state, rngState } };
}

/**
 * Point d'entrée pur pour la couche UI : aucun appel à `Math.random` ni `Date.now`.
 * `now` ne sert qu'à horodater les effets visuels ; les dés viennent de `state.rngState`
 * (réensemencé par `action.seed` au lancement d'une mission).
 */
export function applyGameAction(state: GameState, action: GameAction, now: number): ActionResult {
  const base =
    action.type === 'START_MISSION' && action.seed !== undefined
      ? { ...state, rngState: seedRngState(action.seed) }
      : state;
  return withGameRng(base, now, (deps) => dispatchGameAction(base, action, deps));
}

/** Équivalent pur de `stepAiTurn` pour la couche UI. */
export function applyAiStep(state: GameState, now: number): AiStepResult {
  return withGameRng(state, now, (deps) => stepAiTurn(state, deps));
}
