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
  triggerGameOver,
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
import { RULES } from './rules';
import type {
  ActionResult,
  AiStepResult,
  FxEvent,
  Direction,
  EngineDeps,
  GameAction,
  GameState,
  Marine,
  MissionDef,
  MoveType,
  SoundId,
  ToastTone,
} from './types';

/**
 * Résultat d'action. Un toast sans ton explicite est un refus (`'warning'`) :
 * c'est le cas de la grande majorité des messages renvoyés par le moteur.
 */
function ok(
  state: GameState,
  sounds: SoundId[] = [],
  toast: string | null = null,
  toastTone: ToastTone = 'warning',
): ActionResult {
  return toast ? { state, sounds, toast, toastTone } : { state, sounds, toast };
}

/** Coût en PA d'un pivot de 90° d'un Terminator. */
export const TURN_COST = RULES.turnCost;

/** Bornes du sablier configurable (secondes). */
export const TIMER_MIN_SECONDS = 30;
export const TIMER_MAX_SECONDS = 900;

export function clampTimerSeconds(seconds: number | undefined): number {
  if (seconds === undefined || !Number.isFinite(seconds)) return RULES.turnTimerSeconds;
  return Math.min(TIMER_MAX_SECONDS, Math.max(TIMER_MIN_SECONDS, Math.round(seconds)));
}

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
    turnTimeLimit: RULES.turnTimerSeconds,
    timeLeft: RULES.turnTimerSeconds,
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
    fx: [],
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
  timerSeconds?: number,
): ActionResult {
  const rng = deps.rng ?? Math.random;
  const turnTimeLimit = clampTimerSeconds(timerSeconds);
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
      ap: RULES.marineAp,
      alive: true,
      overwatch: false,
      jammed: false,
      guard: false,
      hasCat: false,
      ammo: tpl.isFlamer ? RULES.flamerAmmo : RULES.bolterAmmo,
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
    turnTimeLimit,
    timeLeft: turnTimeLimit,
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
    fx: [],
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

  next = appendLog(next, `=== ${mission.code} : ${mission.title} ===`, 'title');
  const turnRes = beginMarineTurnCore(next, { rng });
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
  let toastTone: ToastTone = 'info';
  let pickedCat = false;
  let catPos = cleared.catPos;

  if (cleared.mission.winType === 'CAT_RETRIEVAL' && catPos && opt.x === catPos.x && opt.y === catPos.y) {
    pickedCat = true;
    catPos = null;
    sounds.push('PING');
    toast = '🤖 C.A.T. récupéré ! Ramenez-le à la zone ouest.';
    toastTone = 'success';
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
    next = appendLog(next, `${m.name} récupère l'unité C.A.T. !`, 'objective');
  }

  const movedMarine = next.marines.find((u) => u.id === m.id)!;
  if (next.mission.winType === 'CAT_RETRIEVAL' && movedMarine.hasCat && next.grid[movedMarine.y][movedMarine.x] === 4) {
    next = checkVictory(next);
    return ok(next, sounds, toast, toastTone);
  }

  const reveal = checkMarineRevealBlips(next);
  return ok(reveal.state, [...sounds, ...reveal.sounds], toast, toastTone);
}

export function marineTurn(
  state: GameState,
  deltaDir: -1 | 1,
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

  const reveal = checkMarineRevealBlips(next);
  return ok(reveal.state, ['STEP', ...reveal.sounds]);
}

export function marineToggleDoor(
  state: GameState,
  targetDoorKey?: string | null,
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
    'door',
  );

  const reveal = checkMarineRevealBlips(next);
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
  next = appendLog(next, `${m.name} passe en État d'Alerte.`, 'warning');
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
  next = appendLog(next, `${m.name} adopte la Position de Garde.`, 'tactic');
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
  next = appendLog(next, `${m.name} désenraye son Fulgurant.`, 'repair');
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
  next = appendLog(next, `+1 PA attribué à ${m.name} (1 PC).`, 'command');
  return ok(next, ['PING']);
}

function finalizeMarineCombat(res: { state: GameState; sounds: SoundId[] }): ActionResult {
  if (res.state.phase !== 'MARINES') {
    return ok(res.state, res.sounds);
  }
  const reveal = checkMarineRevealBlips(res.state);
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
    return finalizeMarineCombat(res);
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
      'info',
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
  return finalizeMarineCombat(res);
}

/**
 * Ce que ferait un clic sur la case (x, y), sans l'exécuter. Source unique de vérité
 * partagée par `handleCanvasClick` (exécution) et `explainCanvasClick` (retour visuel UX).
 */
export type ClickIntent =
  | { kind: 'NONE' }
  | { kind: 'FLAMER'; marineId: string }
  | { kind: 'SELECT'; marineId: string }
  | { kind: 'MELEE'; marineId: string; stealerId: string }
  | { kind: 'SHOOT'; marineId: string; stealerId: string }
  | { kind: 'DOOR'; doorKey: string }
  | { kind: 'MOVE'; moveType: MoveType };

export function resolveClickIntent(state: GameState, x: number, y: number): ClickIntent {
  if (state.phase !== 'MARINES' || state.isAnimating) return { kind: 'NONE' };
  if (!inBounds(state, x, y)) return { kind: 'NONE' };

  const sel = getSelectedMarine(state);
  if (!sel) return { kind: 'NONE' };

  if (state.targetMode === 'FLAMER') return { kind: 'FLAMER', marineId: sel.id };

  const clickedMarine = state.marines.find((u) => u.alive && u.x === x && u.y === y);
  if (clickedMarine) return { kind: 'SELECT', marineId: clickedMarine.id };

  const isFront = sel.x + DIR_DX[sel.dir] === x && sel.y + DIR_DY[sel.dir] === y;

  const clickedStealer = state.stealers.find((s) => s.alive && s.x === x && s.y === y);
  if (clickedStealer) {
    if (isFront && !isDoorClosedBetween(state, sel.x, sel.y, x, y)) {
      return { kind: 'MELEE', marineId: sel.id, stealerId: clickedStealer.id };
    }
    if (
      !sel.isFlamer &&
      !sel.jammed &&
      sel.ap >= 1 &&
      hasLineOfSight(state, sel.x, sel.y, sel.dir, x, y, RULES.bolterRange)
    ) {
      return { kind: 'SHOOT', marineId: sel.id, stealerId: clickedStealer.id };
    }
  }

  const frontDoor = getDoorBetween(state, sel.x, sel.y, x, y);
  if (frontDoor && isFront && !frontDoor.open) {
    return { kind: 'DOOR', doorKey: getEdgeKey(sel.x, sel.y, x, y) };
  }

  const moveOpt = getMarineMoveOptions(state, sel).find((o) => o.x === x && o.y === y);
  if (moveOpt) return { kind: 'MOVE', moveType: moveOpt.type };

  return { kind: 'NONE' };
}

export function handleCanvasClick(
  state: GameState,
  x: number,
  y: number,
  deps: EngineDeps = {},
): ActionResult {
  const intent = resolveClickIntent(state, x, y);
  switch (intent.kind) {
    case 'NONE':
      return ok(state);
    case 'FLAMER': {
      const res = fireFlamerAt(state, intent.marineId, x, y, deps);
      return ok(res.state, res.sounds, res.toast);
    }
    case 'SELECT':
      return ok({ ...state, selectedMarineId: intent.marineId });
    case 'MELEE': {
      const sel = state.marines.find((u) => u.id === intent.marineId)!;
      if (sel.ap < 1) return ok(state, [], "1 PA requis pour l'assaut.");
      const spent: GameState = {
        ...state,
        marines: state.marines.map((u) => (u.id === sel.id ? { ...u, ap: u.ap - 1 } : u)),
      };
      const res = resolveCloseAssault(spent, sel.id, intent.stealerId, true, deps);
      return finalizeMarineCombat(res);
    }
    case 'SHOOT': {
      const res = fireBolterAt(state, intent.marineId, intent.stealerId, false, deps);
      return finalizeMarineCombat(res);
    }
    case 'DOOR':
      return marineToggleDoor(state, intent.doorKey);
    case 'MOVE':
      return marineMove(state, intent.moveType);
  }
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
      'danger',
    );
    next = initAiTurn(next);
    return ok(next, [], '⏱ Sablier écoulé ! Fin automatique du tour Marine.', 'info');
  }
  return ok({ ...state, timeLeft });
}

export function abandonMission(state: GameState): ActionResult {
  if (!state.started || state.phase === 'GAMEOVER' || state.phase === 'MENU') return ok(state);
  const logged = appendLog(state, '🏳️ Mission abandonnée sur ordre du commandement.', 'danger');
  return ok(
    triggerGameOver(
      logged,
      false,
      "Mission abandonnée : l'escouade a été téléportée hors du Space Hulk.",
    ),
  );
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
        action.timerSeconds,
      );
    case 'APPLY_TERMINATOR_NAMES':
      return applyTerminatorNames(state, action.namesByCode);
    case 'SELECT_MARINE':
      return selectMarine(state, action.marineId);
    case 'MOVE_MARINE':
      return marineMove(state, action.moveType);
    case 'TURN_MARINE':
      return marineTurn(state, action.deltaDir);
    case 'TOGGLE_DOOR':
      return marineToggleDoor(state, action.doorKey);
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
        'info',
      );
    }
    case 'SET_TIMER_ENABLED':
      return ok({ ...state, timerEnabled: action.enabled });
    case 'ABANDON_MISSION':
      return abandonMission(state);
  }
}

export interface AppliedActionResult extends ActionResult {
  /** Événements visuels émis par l'action, retirés de l'état. */
  fx: FxEvent[];
}

export interface AppliedAiStepResult extends AiStepResult {
  fx: FxEvent[];
}

/**
 * Exécute `fn` avec un PRNG tiré de `state.rngState`, réinjecte l'état final du PRNG
 * et sort les événements visuels (`fx`) de l'état. Si rien n'a changé de ce côté,
 * l'état résultat est renvoyé tel quel (préserve l'identité référentielle des no-op).
 */
function withGameRng<R extends { state: GameState }>(
  state: GameState,
  fn: (deps: Required<EngineDeps>) => R,
): R & { fx: FxEvent[] } {
  const stream = createRngStream(state.rngState);
  const res = fn({ rng: stream.next });
  const rngState = stream.getState();
  const fx = res.state.fx;
  if (rngState === res.state.rngState && fx.length === 0) return { ...res, fx };
  return { ...res, fx, state: { ...res.state, rngState, fx: [] } };
}

/**
 * Point d'entrée pur pour la couche UI : aucun appel à `Math.random` ni `Date.now`.
 * Les dés viennent de `state.rngState` (réensemencé par `action.seed` au lancement
 * d'une mission) ; les effets visuels sont renvoyés à part, à horodater par l'appelant.
 */
export function applyGameAction(state: GameState, action: GameAction): AppliedActionResult {
  const base =
    action.type === 'START_MISSION' && action.seed !== undefined
      ? { ...state, rngState: seedRngState(action.seed) }
      : state;
  return withGameRng(base, (deps) => dispatchGameAction(base, action, deps));
}

/** Équivalent pur de `stepAiTurn` pour la couche UI. */
export function applyAiStep(state: GameState): AppliedAiStepResult {
  return withGameRng(state, (deps) => stepAiTurn(state, deps));
}
