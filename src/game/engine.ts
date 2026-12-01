import {
  canMarineAct,
  checkMarineAction,
  getActionCost,
  getFireMode,
  getFrontAlly,
  getFrontClosedDoor,
  type MarineActionKind,
} from './actions';
import {
  autoPlaceStealers,
  beginMarineTurnCore,
  checkMarineRevealBlips,
  confirmOverwatchShooters,
  createBlipDeck,
  drawBlipValue,
  endCpReaction,
  initAiTurn,
  placePendingStealer,
  rerollCommandPoints,
  stepAiTurn,
  toggleOverwatchShooter,
} from './ai';
import { createRngStream, seedRngState } from './rng';
import {
  buildBoardFromMission,
  chebyshev,
  getDoorBetween,
  getEdgeKey,
  getFrontDoorForMarine,
  getSelectedMarine,
  getSpendableAp,
  inBounds,
  isDoorClosedBetween,
  isFireTile,
  isOccupied,
  isWalkableTile,
} from './board';
import {
  appendLog,
  attackDoor,
  checkFlamerTarget,
  fireBolterAt,
  fireFlamerAt,
  getFlamerKillChance,
  getRangedWeapon,
  killMarine,
  resolveCloseAssault,
  resolvePsychicStorm,
  rollD6,
} from './combat';
import { getMissionByIndex, SQUAD_TEMPLATES } from './missions';
import { resolveSquadTemplates } from './squad';
import { sanitizeTerminatorName } from '../domain/naming';
import {
  getMarineMoveOptions,
  getMeleeTargetForMarine,
  getVisibleStealersForMarine,
  hasLineOfSight,
  isDirectlyInFront,
} from './pathfinding';
import { RULES } from './rules';
import { evaluateEndConditions, triggerGameOver } from './victory';
import type {
  ActionResult,
  AiStepResult,
  FxEvent,
  Direction,
  EngineDeps,
  GameAction,
  GameState,
  LoadoutId,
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
export const TURN_COST = RULES.marineCosts.turn;

/** Bornes du sablier configurable (secondes). */
export const TIMER_MIN_SECONDS = 30;
export const TIMER_MAX_SECONDS = 900;

export function clampTimerSeconds(seconds: number | undefined): number {
  if (seconds === undefined || !Number.isFinite(seconds)) return RULES.turnTimerSeconds;
  return Math.min(TIMER_MAX_SECONDS, Math.max(TIMER_MIN_SECONDS, Math.round(seconds)));
}

/** Champs d'état communs à une partie neuve (hors plateau et escouade). */
function freshTurnFields(): Pick<
  GameState,
  | 'blipDeck'
  | 'blipReserve'
  | 'barrierTiles'
  | 'commandPhase'
  | 'cpRerollAvailable'
  | 'cpDrawn'
  | 'cpSpent'
  | 'psychicUsed'
  | 'broodlordDeployed'
  | 'reaction'
  | 'placement'
> {
  return {
    blipDeck: [],
    blipReserve: [],
    barrierTiles: {},
    commandPhase: false,
    cpRerollAvailable: false,
    cpDrawn: 0,
    cpSpent: 0,
    psychicUsed: false,
    broodlordDeployed: false,
    reaction: null,
    placement: null,
  };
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
    timerEnabled: false,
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
    sections: board.sections,
    ladders: board.ladders,
    fireTiles: {},
    catPos: board.catPos,
    marines: [],
    stealers: [],
    blips: [],
    ...freshTurnFields(),
    reactionsEnabled: true,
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
    sections: board.sections,
    ladders: board.ladders,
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
  customLoadouts?: Partial<Record<string, LoadoutId>>,
  unlockedLoadouts?: readonly LoadoutId[],
): ActionResult {
  const rng = deps.rng ?? Math.random;
  const turnTimeLimit = clampTimerSeconds(timerSeconds);
  const mission = missionOverride ?? getMissionByIndex(missionIndex);
  const board = buildBoardFromMission(mission);
  const maxBlipSize = mission.balance?.maxBlipSize ?? RULES.maxBlipSize;

  const marines: Marine[] = resolveSquadTemplates(mission, customLoadouts, unlockedLoadouts).map(
    (tpl, i) => {
    const pos = mission.marines[i] ?? mission.marines[0];
    const weapon = tpl.ranged ?? null;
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
      ammo:
        weapon === 'HEAVY_FLAMER'
          ? RULES.flamerAmmo
          : weapon === 'ASSAULT_CANNON'
            ? RULES.cannonAmmo
            : RULES.bolterAmmo,
      sustainedTarget: null,
      activation: 'FRESH',
      reloaded: false,
      ...(tpl.psiMax ? { psi: tpl.psiMax } : {}),
    };
  });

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
    sections: board.sections,
    ladders: board.ladders,
    fireTiles: {},
    catPos: board.catPos,
    marines,
    stealers: [],
    blips: [],
    ...freshTurnFields(),
    blipDeck: createBlipDeck(rng, maxBlipSize),
    fx: [],
    logs: [],
    nextEntityId: 1,
    nextLogId: 1,
    gameOver: null,
    ai: null,
  };

  for (const bp of mission.initialBlips) {
    if (inBounds(next, bp.x, bp.y) && !isOccupied(next, bp.x, bp.y)) {
      const draw = drawBlipValue(next, rng);
      next = {
        ...draw.state,
        blips: [
          ...draw.state.blips,
          { id: 'b' + draw.state.nextEntityId, x: bp.x, y: bp.y, count: draw.value, alive: true },
        ],
        nextEntityId: draw.state.nextEntityId + 1,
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
    marines: state.marines.map((u) => {
      const fallback = SQUAD_TEMPLATES.find((t) => t.code === u.code)?.name ?? u.name;
      return {
        ...u,
        name: sanitizeTerminatorName(namesByCode[u.code], fallback),
      };
    }),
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

// ---------------------------------------------------------------------------
// Paiement des actions
// ---------------------------------------------------------------------------

/** Actions qui ne font pas perdre l'État d'Alerte ni la Position de Garde. */
const STANCE_SAFE: readonly MarineActionKind[] = ['OVERWATCH', 'GUARD', 'UNJAM', 'SPEND_CP'];

/**
 * Paie `cost` pour l'action `kind` de `marineId` et applique les règles d'activation :
 *  - en réaction (tour Genestealer), l'action est payée en Points de Commandement ;
 *  - sinon, agir avec un Terminator pas encore activé clôt l'activation du Terminator
 *    précédent (ses PA restants sont perdus) ; un Terminator déjà clos peut encore agir
 *    avec des PA achetés en PC ;
 *  - toute autre action fait perdre l'Alerte, la Garde et le Tir Soutenu.
 * Valide aussi implicitement les PC (fin de la Phase de Commandement, le sablier démarre).
 */
function payAction(
  state: GameState,
  marineId: string,
  kind: MarineActionKind,
  cost: number,
): GameState {
  let next: GameState = { ...state, commandPhase: false, cpRerollAvailable: false };
  const target = state.marines.find((u) => u.id === marineId)!;
  const breaksStance = !STANCE_SAFE.includes(kind);
  const keepsSustained = kind === 'SHOOT';

  if (state.reaction) {
    next = { ...next, cp: state.cp - cost, cpSpent: state.cpSpent + cost };
  } else {
    const starting = target.activation !== 'ACTIVE' && target.activation !== 'DONE';
    if (starting) {
      const previous = state.marines.find((u) => u.alive && u.activation === 'ACTIVE' && u.id !== marineId);
      if (previous) {
        next = {
          ...next,
          marines: next.marines.map((u) =>
            u.id === previous.id ? { ...u, activation: 'DONE' as const, ap: 0 } : u,
          ),
        };
        if (previous.ap > 0) {
          next = appendLog(
            next,
            `${previous.name} termine son activation (${previous.ap} PA perdu${previous.ap > 1 ? 's' : ''}).`,
            'muted',
          );
        }
      }
    }
    next = {
      ...next,
      marines: next.marines.map((u) =>
        u.id === marineId
          ? { ...u, ap: u.ap - cost, activation: starting ? ('ACTIVE' as const) : u.activation }
          : u,
      ),
    };
  }

  return {
    ...next,
    marines: next.marines.map((u) =>
      u.id === marineId
        ? {
            ...u,
            overwatch: breaksStance ? false : u.overwatch,
            guard: breaksStance ? false : u.guard,
            sustainedTarget: keepsSustained ? u.sustainedTarget : null,
          }
        : u,
    ),
  };
}

/**
 * Fin commune d'une action Marine : conversions involontaires des Blips devenus visibles,
 * puis clôture de la fenêtre de réaction (une seule action à PC par réaction).
 */
function finishAction(
  before: GameState,
  next: GameState,
  sounds: SoundId[] = [],
  toast: string | null = null,
  toastTone: ToastTone = 'info',
): ActionResult {
  if (next.phase === 'GAMEOVER') return ok(next, sounds, toast, toastTone);
  const reveal = checkMarineRevealBlips(next);
  let after = reveal.state;
  if (before.reaction?.stage === 'CP' && after.reaction) after = endCpReaction(after);
  return ok(after, [...sounds, ...reveal.sounds], toast, toastTone);
}

/** Refus silencieux hors phase, message explicite si un placement attend le joueur. */
function phaseBlock(state: GameState): ActionResult | null {
  if (canMarineAct(state)) return null;
  if (state.placement) return ok(state, [], 'Placez d’abord les Genestealers révélés.');
  return ok(state);
}

/** Vérifie et paie l'action `kind` du Terminator sélectionné. */
function begin(
  state: GameState,
  kind: MarineActionKind,
  doorKey?: string | null,
): { marine: Marine; state: GameState } | ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedMarine(state);
  if (!m) return ok(state);
  const check = checkMarineAction(state, m, kind, { doorKey });
  if (!check.ok) return ok(state, [], check.reason);
  return { marine: m, state: payAction({ ...state, targetMode: null }, m.id, kind, check.cost) };
}

function isResult(v: { marine: Marine; state: GameState } | ActionResult): v is ActionResult {
  return 'sounds' in v;
}

// ---------------------------------------------------------------------------
// Actions des Terminators
// ---------------------------------------------------------------------------

export function marineMove(
  state: GameState,
  moveType: MoveType,
  deps: EngineDeps = {},
): ActionResult {
  const b = begin(state, moveType);
  if (isResult(b)) return b;
  const m = b.marine;
  const opt = getMarineMoveOptions(state, m).find((o) => o.type === moveType)!;

  const sounds: SoundId[] = ['STEP'];
  let toast: string | null = null;
  let toastTone: ToastTone = 'info';
  let pickedCat = false;
  let catPos = b.state.catPos;

  if (catPos && opt.x === catPos.x && opt.y === catPos.y) {
    pickedCat = true;
    catPos = null;
    sounds.push('PING');
    toast = '🤖 C.A.T. récupéré ! Ramenez-le à la zone d’extraction.';
    toastTone = 'success';
  }

  let next: GameState = {
    ...b.state,
    catPos,
    marines: b.state.marines.map((u) =>
      u.id === m.id ? { ...u, x: opt.x, y: opt.y, hasCat: u.hasCat || pickedCat } : u,
    ),
  };
  if (pickedCat) next = appendLog(next, `${m.name} récupère l'unité C.A.T. !`, 'objective');

  if (isFireTile(next, opt.x, opt.y)) {
    const roll = rollD6(deps.rng ?? Math.random);
    if (roll >= RULES.dice.flamerKill) {
      const burned = killMarine(next, m.id, 'calciné en traversant une section en feu !');
      next = burned.state;
      sounds.push(...burned.sounds);
      toast = `🔥 ${m.name} succombe aux flammes [${roll}] !`;
      toastTone = 'warning';
      return finishAction(state, next, sounds, toast, toastTone);
    }
    next = appendLog(next, `🔥 ${m.name} traverse une case en feu indemne [1].`, 'fire');
    toast = `🔥 ${m.name} échappe aux flammes [1] !`;
    toastTone = 'info';
  }

  next = evaluateEndConditions(next, { type: 'MOVE' });
  return finishAction(state, next, sounds, toast, toastTone);
}

export function marineTurn(state: GameState, deltaDir: -1 | 1): ActionResult {
  const b = begin(state, 'TURN');
  if (isResult(b)) return b;
  const m = b.marine;
  const newDir = ((m.dir + deltaDir + 4) % 4) as Direction;
  const next: GameState = {
    ...b.state,
    marines: b.state.marines.map((u) => (u.id === m.id ? { ...u, dir: newDir } : u)),
  };
  return finishAction(state, next, ['STEP']);
}

export function marineToggleDoor(state: GameState, targetDoorKey?: string | null): ActionResult {
  const b = begin(state, 'DOOR', targetDoorKey);
  if (isResult(b)) return b;
  const m = b.marine;
  const doorKey = targetDoorKey ?? getFrontDoorForMarine(state, m)!.key;
  const door = state.doors[doorKey];
  const toggledOpen = !door.open;
  let next: GameState = {
    ...b.state,
    doors: { ...b.state.doors, [doorKey]: { ...door, open: toggledOpen } },
  };
  next = appendLog(next, `${m.name} ${toggledOpen ? 'ouvre' : 'ferme'} une porte blindée.`, 'door');
  return finishAction(state, next, ['DOOR']);
}

export function marineOverwatch(state: GameState): ActionResult {
  const b = begin(state, 'OVERWATCH');
  if (isResult(b)) return b;
  const m = b.marine;
  let next: GameState = {
    ...b.state,
    marines: b.state.marines.map((u) =>
      u.id === m.id ? { ...u, overwatch: true, guard: false } : u,
    ),
  };
  next = appendLog(next, `${m.name} passe en État d'Alerte.`, 'warning');
  return finishAction(state, next, ['PING']);
}

export function marineGuard(state: GameState): ActionResult {
  const b = begin(state, 'GUARD');
  if (isResult(b)) return b;
  const m = b.marine;
  let next: GameState = {
    ...b.state,
    marines: b.state.marines.map((u) =>
      u.id === m.id ? { ...u, guard: true, overwatch: false } : u,
    ),
  };
  next = appendLog(next, `${m.name} adopte la Position de Garde.`, 'tactic');
  return finishAction(state, next, ['STEP']);
}

/** Désenrayer : restaure l'État d'Alerte s'il était actif avant l'enrayement. */
export function marineUnjam(state: GameState): ActionResult {
  const b = begin(state, 'UNJAM');
  if (isResult(b)) return b;
  const m = b.marine;
  let next: GameState = {
    ...b.state,
    marines: b.state.marines.map((u) => (u.id === m.id ? { ...u, jammed: false } : u)),
  };
  next = appendLog(
    next,
    `${m.name} désenraye son Fulgurant${m.overwatch ? ' — Alerte rétablie' : ''}.`,
    'repair',
  );
  return finishAction(state, next, ['DOOR']);
}

export function marineReload(state: GameState): ActionResult {
  const b = begin(state, 'RELOAD');
  if (isResult(b)) return b;
  const m = b.marine;
  let next: GameState = {
    ...b.state,
    marines: b.state.marines.map((u) =>
      u.id === m.id ? { ...u, ammo: u.ammo + RULES.cannonReloadAmmo, reloaded: true } : u,
    ),
  };
  next = appendLog(
    next,
    `${m.name} recharge son Canon d'Assaut (+${RULES.cannonReloadAmmo} tirs). Attention : un triple le fera exploser !`,
    'repair',
  );
  return finishAction(state, next, ['DOOR']);
}

export function marineGiveItem(state: GameState): ActionResult {
  const b = begin(state, 'GIVE');
  if (isResult(b)) return b;
  const m = b.marine;
  const ally = getFrontAlly(state, m)!;
  let next: GameState = {
    ...b.state,
    marines: b.state.marines.map((u) =>
      u.id === m.id ? { ...u, hasCat: false } : u.id === ally.id ? { ...u, hasCat: true } : u,
    ),
  };
  next = appendLog(next, `${m.name} confie le C.A.T. à ${ally.name}.`, 'objective');
  next = evaluateEndConditions(next, { type: 'MOVE' });
  return finishAction(state, next, ['PING']);
}

export function spendCommandPoint(state: GameState): ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedMarine(state);
  if (!m) return ok(state);
  const check = checkMarineAction(state, m, 'SPEND_CP');
  if (!check.ok) return ok(state, [], check.reason);

  let next: GameState = {
    ...state,
    commandPhase: false,
    cpRerollAvailable: false,
    cp: state.cp - 1,
    cpSpent: state.cpSpent + 1,
    marines: state.marines.map((u) =>
      u.id === m.id ? { ...u, ap: u.ap + RULES.apPerCommandPoint } : u,
    ),
  };
  next = appendLog(next, `+${RULES.apPerCommandPoint} PA attribué à ${m.name} (1 PC).`, 'command');
  return ok(next, ['PING']);
}

function marineMelee(state: GameState, stealerId: string, deps: EngineDeps): ActionResult {
  const b = begin(state, 'MELEE');
  if (isResult(b)) return b;
  const res = resolveCloseAssault(b.state, b.marine.id, stealerId, true, deps);
  return finishAction(state, res.state, res.sounds);
}

function marineShoot(state: GameState, stealerId: string, deps: EngineDeps): ActionResult {
  const b = begin(state, 'SHOOT');
  if (isResult(b)) return b;
  const res = fireBolterAt(b.state, b.marine.id, stealerId, false, deps);
  return finishAction(state, res.state, res.sounds);
}

export function marineAttackDoor(state: GameState, deps: EngineDeps = {}): ActionResult {
  const m = getSelectedMarine(state);
  const front = m ? getFrontClosedDoor(state, m) : null;
  const b = begin(state, 'ATTACK_DOOR');
  if (isResult(b)) return b;
  const res = attackDoor(b.state, b.marine.id, front!.key, deps);
  return finishAction(state, res.state, res.sounds);
}

function marineFlamer(state: GameState, tx: number, ty: number, deps: EngineDeps): ActionResult {
  const m = getSelectedMarine(state);
  if (!m) return ok(state);
  const invalid = checkFlamerTarget(state, m, tx, ty);
  if (invalid) return ok(state, [], invalid);
  const b = begin(state, 'FLAMER');
  if (isResult(b)) return b;
  const res = fireFlamerAt(b.state, b.marine.id, tx, ty, deps);
  return finishAction(state, res.state, res.sounds, res.toast);
}

function toggleFlamerTargetMode(state: GameState, m: Marine): ActionResult {
  if (state.targetMode === 'FLAMER') return ok({ ...state, targetMode: null });
  const check = checkMarineAction(state, m, 'FLAMER');
  if (!check.ok) return ok(state, [], check.reason);
  return ok(
    { ...state, targetMode: 'FLAMER' },
    [],
    `🔥 Touchez une case en ligne de vue : toute sa section s'embrase (${getFlamerKillChance()}% par cible).`,
    'info',
  );
}

export function marineFireButton(state: GameState, deps: EngineDeps = {}): ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedMarine(state);
  if (!m) return ok(state);

  const mode = getFireMode(state, m);
  switch (mode) {
    case 'UNJAM':
      return marineUnjam(state);
    case 'MELEE':
      return marineMelee(state, getMeleeTargetForMarine(state, m)!.id, deps);
    case 'ATTACK_DOOR':
      return marineAttackDoor(state, deps);
    case 'NONE':
      return ok(state, [], 'Aucune arme de tir — attaquez au corps-à-corps.');
    case 'FLAMER':
      return toggleFlamerTargetMode(state, m);
    case 'SHOOT': {
      const check = checkMarineAction(state, m, 'SHOOT');
      if (!check.ok) return ok(state, [], check.reason);
      return marineShoot(state, getVisibleStealersForMarine(state, m)[0].id, deps);
    }
  }
}

/** Tir explicite à l'arme de tir (y compris à bout portant au corps-à-corps). */
export function marineShootButton(state: GameState, deps: EngineDeps = {}): ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedMarine(state);
  if (!m) return ok(state);

  const weapon = getRangedWeapon(m);
  if (m.jammed && weapon === 'STORM_BOLTER') {
    return marineUnjam(state);
  }
  if (weapon === 'HEAVY_FLAMER') {
    return toggleFlamerTargetMode(state, m);
  }
  const check = checkMarineAction(state, m, 'SHOOT');
  if (!check.ok) return ok(state, [], check.reason);
  return marineShoot(state, getVisibleStealersForMarine(state, m)[0].id, deps);
}

/** Assaut explicite au corps-à-corps (même si une arme de tir est enrayée ou prête). */
export function marineMeleeButton(state: GameState, deps: EngineDeps = {}): ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedMarine(state);
  if (!m) return ok(state);

  const check = checkMarineAction(state, m, 'MELEE');
  if (!check.ok) return ok(state, [], check.reason);
  return marineMelee(state, getMeleeTargetForMarine(state, m)!.id, deps);
}

// ---------------------------------------------------------------------------
// Archiviste : pouvoirs psychiques (0 PA, un par tour Marine)
// ---------------------------------------------------------------------------

export function getLibrarian(state: GameState): Marine | null {
  return state.marines.find((u) => u.alive && u.role === 'LIBRARIAN') ?? null;
}

/** Raison pour laquelle aucun pouvoir de coût `cost` n'est utilisable, sinon null. */
export function checkPsychicPower(state: GameState, cost: number): string | null {
  if (state.phase !== 'MARINES' || state.isAnimating || state.placement) {
    return 'Les pouvoirs psychiques se lancent pendant le tour Marine.';
  }
  const lib = getLibrarian(state);
  if (!lib) return "Aucun Archiviste en vie dans l'escouade.";
  if (state.psychicUsed) return 'Un seul pouvoir psychique par tour.';
  if ((lib.psi ?? 0) < cost) return `${cost} Points Psi requis (${lib.psi ?? 0} restants).`;
  return null;
}

function spendPsi(state: GameState, cost: number): GameState {
  const lib = getLibrarian(state)!;
  return {
    ...state,
    commandPhase: false,
    cpRerollAvailable: false,
    psychicUsed: true,
    targetMode: null,
    marines: state.marines.map((u) => (u.id === lib.id ? { ...u, psi: (u.psi ?? 0) - cost } : u)),
  };
}

export function psiPrescience(state: GameState): ActionResult {
  const reason = checkPsychicPower(state, RULES.psi.prescience);
  if (reason) return ok(state, [], reason);
  if (state.cpSpent <= 0) return ok(state, [], 'Aucun Point de Commandement dépensé à récupérer.');
  let next = spendPsi(state, RULES.psi.prescience);
  next = { ...next, cp: next.cp + 1, cpSpent: next.cpSpent - 1 };
  next = appendLog(next, `🔮 ${getLibrarian(state)!.name} : Prescience — 1 PC récupéré.`, 'tactic');
  return ok(next, ['PSI']);
}

const PSI_COST = {
  PSI_BARRIER: RULES.psi.barrier,
  PSI_STORM: RULES.psi.storm,
  PSI_STORM_SECTION: RULES.psi.storm,
} as const;

export function psiSelectTarget(
  state: GameState,
  mode: 'PSI_BARRIER' | 'PSI_STORM' | 'PSI_STORM_SECTION',
): ActionResult {
  if (state.targetMode === mode) return ok({ ...state, targetMode: null });
  const reason = checkPsychicPower(state, PSI_COST[mode]);
  if (reason) return ok(state, [], reason);
  const hint =
    mode === 'PSI_BARRIER'
      ? `🛡 Touchez une case vide à ${RULES.psi.barrierRange} cases au plus de l'Archiviste.`
      : mode === 'PSI_STORM'
        ? `🌀 Touchez un Genestealer ou un Blip à ${RULES.psi.stormRange} cases au plus (2+).`
        : `🌀 Touchez une case à ${RULES.psi.stormRange} cases au plus : toute sa section est frappée (4+).`;
  return ok({ ...state, targetMode: mode }, [], hint, 'info');
}

function psiApply(state: GameState, x: number, y: number, deps: EngineDeps): ActionResult {
  const mode = state.targetMode as 'PSI_BARRIER' | 'PSI_STORM' | 'PSI_STORM_SECTION';
  const reason = checkPsychicPower(state, PSI_COST[mode]);
  if (reason) return ok({ ...state, targetMode: null }, [], reason);
  const lib = getLibrarian(state)!;
  const dist = chebyshev(lib.x, lib.y, x, y);

  if (mode === 'PSI_BARRIER') {
    if (dist > RULES.psi.barrierRange) return ok(state, [], `Hors de portée (max ${RULES.psi.barrierRange} cases).`);
    if (!isWalkableTile(state, x, y) || isOccupied(state, x, y)) {
      return ok(state, [], 'La Barrière de Force doit être dressée sur une case vide.');
    }
    let next = spendPsi(state, RULES.psi.barrier);
    next = { ...next, barrierTiles: { ...next.barrierTiles, [`${x},${y}`]: true } };
    next = appendLog(next, `🛡 ${lib.name} dresse une Barrière de Force jusqu'à la fin du tour.`, 'tactic');
    return finishAction(state, next, ['PSI']);
  }

  if (dist > RULES.psi.stormRange) return ok(state, [], `Hors de portée (max ${RULES.psi.stormRange} cases).`);
  const whole = mode === 'PSI_STORM_SECTION';
  if (!whole) {
    const hasTarget =
      state.stealers.some((s) => s.alive && s.x === x && s.y === y) ||
      state.blips.some((b) => b.alive && b.x === x && b.y === y);
    if (!hasTarget) return ok(state, [], 'Choisissez un Genestealer ou un Blip.');
  } else if (state.grid[y]?.[x] === 0 || state.grid[y]?.[x] === undefined) {
    return ok(state, [], 'Choisissez une case de la section visée.');
  }
  const res = resolvePsychicStorm(spendPsi(state, RULES.psi.storm), lib.id, x, y, whole, deps);
  return finishAction(state, res.state, res.sounds);
}

// ---------------------------------------------------------------------------
// Clic sur le plateau
// ---------------------------------------------------------------------------

/**
 * Ce que ferait un clic sur la case (x, y), sans l'exécuter. Source unique de vérité
 * partagée par `handleCanvasClick` (exécution) et `explainCanvasClick` (retour visuel UX).
 */
export type ClickIntent =
  | { kind: 'NONE' }
  | { kind: 'PLACE' }
  | { kind: 'PSI' }
  | { kind: 'FLAMER'; marineId: string }
  | { kind: 'SELECT'; marineId: string }
  | { kind: 'MELEE'; marineId: string; stealerId: string }
  | { kind: 'SHOOT'; marineId: string; stealerId: string }
  | { kind: 'DOOR'; doorKey: string }
  | { kind: 'MOVE'; moveType: MoveType };

export function resolveClickIntent(state: GameState, x: number, y: number): ClickIntent {
  if (!inBounds(state, x, y)) return { kind: 'NONE' };
  if (state.placement) {
    return state.placement.candidates.some((c) => c.x === x && c.y === y)
      ? { kind: 'PLACE' }
      : { kind: 'NONE' };
  }
  if (state.targetMode && state.targetMode !== 'FLAMER' && state.phase === 'MARINES') {
    return { kind: 'PSI' };
  }
  if (!canMarineAct(state)) return { kind: 'NONE' };

  const sel = getSelectedMarine(state);
  if (!sel) return { kind: 'NONE' };

  if (state.targetMode === 'FLAMER') return { kind: 'FLAMER', marineId: sel.id };

  const clickedMarine = state.marines.find((u) => u.alive && u.x === x && u.y === y);
  if (clickedMarine) return { kind: 'SELECT', marineId: clickedMarine.id };

  const isFront = isDirectlyInFront(state, sel.x, sel.y, sel.dir, x, y);

  const clickedStealer = state.stealers.find((s) => s.alive && s.x === x && s.y === y);
  if (clickedStealer) {
    if (isFront && !isDoorClosedBetween(state, sel.x, sel.y, x, y)) {
      return { kind: 'MELEE', marineId: sel.id, stealerId: clickedStealer.id };
    }
    const weapon = getRangedWeapon(sel);
    if (
      (weapon === 'STORM_BOLTER' || weapon === 'ASSAULT_CANNON') &&
      !sel.jammed &&
      getSpendableAp(state, sel) >= getActionCost('SHOOT') &&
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
    case 'PLACE':
      return placeStealer(state, x, y);
    case 'PSI':
      return psiApply(state, x, y, deps);
    case 'FLAMER':
      return marineFlamer(state, x, y, deps);
    case 'SELECT':
      return ok({ ...state, selectedMarineId: intent.marineId });
    case 'MELEE':
      return marineMelee({ ...state, selectedMarineId: intent.marineId }, intent.stealerId, deps);
    case 'SHOOT':
      return marineShoot({ ...state, selectedMarineId: intent.marineId }, intent.stealerId, deps);
    case 'DOOR':
      return marineToggleDoor(state, intent.doorKey);
    case 'MOVE':
      return marineMove(state, intent.moveType, deps);
  }
}

// ---------------------------------------------------------------------------
// Commandement, réactions, placement, fin de tour
// ---------------------------------------------------------------------------

export function confirmCommandPoints(state: GameState): ActionResult {
  if (state.phase !== 'MARINES' || !state.commandPhase) return ok(state);
  return ok({ ...state, commandPhase: false, timeLeft: state.turnTimeLimit });
}

export function rerollCp(state: GameState, deps: EngineDeps): ActionResult {
  if (!state.marines.some((m) => m.alive && m.role === 'SERGEANT')) {
    return ok(state, [], 'Seul un Sergent en vie peut faire retirer les PC.');
  }
  if (state.phase !== 'MARINES' || !state.cpRerollAvailable) {
    return ok(state, [], 'Le retirage se décide avant la première action du tour.');
  }
  return ok(rerollCommandPoints(state, deps), ['PING']);
}

export function placeStealer(state: GameState, x: number, y: number): ActionResult {
  const placed = placePendingStealer(state, x, y);
  if (!placed) return ok(state, [], 'Choisissez une case en surbrillance, adjacente à l’écho.');
  if (placed.placement) return ok(placed, ['STEP']);
  return finishAction(state, placed, ['STEP']);
}

export function autoPlace(state: GameState): ActionResult {
  if (!state.placement) return ok(state);
  return finishAction(state, autoPlaceStealers(state), ['STEP']);
}

export function endMarineTurn(state: GameState): ActionResult {
  if (state.phase !== 'MARINES' || state.isAnimating) return ok(state);
  if (state.placement) return ok(state, [], 'Placez d’abord les Genestealers révélés.');
  return ok(initAiTurn(state));
}

export function tickTimer(state: GameState): ActionResult {
  if (state.phase !== 'MARINES' || !state.timerEnabled || state.placement) {
    return ok(state);
  }
  const timeLeft = state.timeLeft - 1;
  if (timeLeft <= 0) {
    let next = appendLog({ ...state, timeLeft: 0 }, '⏱ Temps écoulé — Phase Genestealer !', 'danger');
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
        action.customLoadouts,
        action.unlockedLoadouts,
      );
    case 'APPLY_TERMINATOR_NAMES':
      return applyTerminatorNames(state, action.namesByCode);
    case 'SELECT_MARINE':
      return selectMarine(state, action.marineId);
    case 'MOVE_MARINE':
      return marineMove(state, action.moveType, deps);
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
    case 'RELOAD':
      return marineReload(state);
    case 'ATTACK_DOOR':
      return marineAttackDoor(state, deps);
    case 'GIVE_ITEM':
      return marineGiveItem(state);
    case 'SPEND_CP':
      return spendCommandPoint(state);
    case 'FIRE_BUTTON':
      return marineFireButton(state, deps);
    case 'SHOOT_BUTTON':
      return marineShootButton(state, deps);
    case 'MELEE_BUTTON':
      return marineMeleeButton(state, deps);
    case 'CANVAS_CLICK':
      return handleCanvasClick(state, action.x, action.y, deps);
    case 'END_MARINE_TURN':
      return endMarineTurn(state);
    case 'TICK_TIMER':
      return tickTimer(state);
    case 'CONFIRM_CP':
      return confirmCommandPoints(state);
    case 'REROLL_CP':
      return rerollCp(state, deps);
    case 'PSI_PRESCIENCE':
      return psiPrescience(state);
    case 'PSI_TARGET':
      return psiSelectTarget(state, action.mode);
    case 'REACTION_PASS':
      if (!state.reaction) return ok(state);
      return ok(state.reaction.stage === 'CP' ? endCpReaction(state) : confirmOverwatchShooters(state));
    case 'REACTION_TOGGLE_SHOOTER':
      return ok(toggleOverwatchShooter(state, action.marineId));
    case 'REACTION_CONFIRM_SHOOTERS':
      return ok(confirmOverwatchShooters(state));
    case 'SET_REACTIONS_ENABLED':
      return ok(
        { ...state, reactionsEnabled: action.enabled },
        [],
        action.enabled ? '⚡ Fenêtres de réaction activées.' : '⚡ Réactions automatiques (aucune pause).',
        'info',
      );
    case 'PLACE_STEALER':
      return placeStealer(state, action.x, action.y);
    case 'AUTO_PLACE_STEALERS':
      return autoPlace(state);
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
function withGameRng<R extends { state: GameState; sounds?: SoundId[] }>(
  state: GameState,
  fn: (deps: Required<EngineDeps>) => R,
): R & { fx: FxEvent[] } {
  const stream = createRngStream(state.rngState);
  const res = fn({ rng: stream.next });
  const rngState = stream.getState();
  const fx = res.state.fx;
  const victoryScreech =
    state.phase !== 'GAMEOVER' &&
    res.state.phase === 'GAMEOVER' &&
    res.state.gameOver?.victory === true &&
    res.sounds &&
    !res.sounds.includes('SCREECH');
  const sounds = victoryScreech && res.sounds ? [...res.sounds, 'SCREECH' as SoundId] : res.sounds;

  if (rngState === res.state.rngState && fx.length === 0 && !victoryScreech) {
    return { ...res, fx };
  }
  return {
    ...res,
    ...(sounds ? { sounds } : {}),
    fx,
    state: { ...res.state, rngState, fx: [] },
  };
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
