import {
  canSalvagerAct,
  checkSalvagerAction,
  getActionCost,
  getFireMode,
  getFrontAlly,
  getFrontClosedDoor,
  type ActionCheck,
  type ActionContext,
  type SalvagerActionKind,
} from './actions';
import {
  autoPlaceSpored,
  beginSalvagerTurnCore,
  checkSalvagerRevealBlips,
  confirmOverwatchShooters,
  createBlipDeck,
  drawBlipValue,
  endCpReaction,
  initAiTurn,
  placePendingSpored,
  rerollCommandPoints,
  stepAiTurn,
  toggleOverwatchShooter,
} from './ai';
import { createRngStream, seedRngState } from './rng';
import {
  buildBoardFromMission,
  chebyshev,
  getDoorBetween,
  getBestWeldDoorForSalvager,
  getEdgeKey,
  getEntryPointAt,
  getFrontDoorForSalvager,
  getLadderPartner,
  getSealableEntriesForSalvager,
  getSelectedSalvager,
  getSpendableAp,
  inBounds,
  isDoorClosedBetween,
  isFireTile,
  isOccupied,
  isWalkableTile,
  setDoorState,
} from './board';
import {
  appendEffect,
  appendEvent,
  appendFloatingText,
  appendLog,
  attackDoor,
  canSalvagerAutoFireOnMove,
  checkTorchTarget,
  fireDoorAt,
  fireRiveterAt,
  fireTorchAt,
  getRangedWeapon,
  resolveCemSurge,
  resolveCloseAssault,
  resolveSalvagerFireStep,
  selectAutoMoveTarget,
} from './combat';
import {
  RANGED_WEAPONS,
  getWeaponDef,
  isAreaWeapon,
  isDirectWeapon,
  weaponHasLimitedAmmo,
  weaponRange,
  weaponStartingAmmo,
} from './weapons';
import { getMissionByIndex, SQUAD_TEMPLATES } from './missions';
import { getSalvagerMaxAp, getStepSound, type SquadArmorMap } from './armors';
import {
  applyEnergyRecharge,
  createInitialSalvagerD100State,
  createInitialSporedD100State,
  getD100TorchHitChance,
} from './d100';
import { resolveSquadTemplates } from './squad';
import { sanitizeSalvagerName } from '../domain/naming';
import {
  canSalvagerCrossAlly,
  canSalvagerTransitTo,
  getMeleeTargetForSalvager,
  getSalvagerMoveOptions,
  getShootableDoorsForSalvager,
  getVisibleSporedForSalvager,
  hasLineOfSight,
  isDirectlyInFront,
} from './pathfinding';
import { planSalvagerMove } from './movePreview';
import { RULES } from './rules';
import {
  NOISE_EMISSIONS,
  NOISE_MIN,
  addNoise,
  buildCreaturePoolForMission,
  getStepNoise,
} from './noise';
import { collectLootAction, generateMissionLoot } from './loot';
import {
  MOTHER_ENEMY_PRESET_ID,
  enemyCompositionOf,
  enemyStatId,
  getEnemyProfile,
  targetRangeAgainst,
} from './enemyProfile';
import { evaluateEndConditions, triggerGameOver } from './victory';
import type {
  ActionResult,
  AiStepResult,
  Direction,
  EngineDeps,
  FxEvent,
  GameEvent,
  GameAction,
  GameState,
  LoadoutId,
  MissionDef,
  MoveType,
  Point,
  Salvager,
  SoundId,
  Spored,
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

/** Coût en PA d'un pivot de 90° d'un Ferrailleur. */
export const TURN_COST = RULES.salvagerCosts.turn;

/** Bornes du chrono configurable (secondes). */
export const TIMER_MIN_SECONDS = 30;
export const TIMER_MAX_SECONDS = 900;

export function clampTimerSeconds(seconds: number | undefined): number {
  if (seconds === undefined || !Number.isFinite(seconds)) return RULES.turnTimerSeconds;
  return Math.min(TIMER_MAX_SECONDS, Math.max(TIMER_MIN_SECONDS, Math.round(seconds)));
}

/** Champs d'état communs à une partie neuve (hors plateau et équipe). */
function freshTurnFields(): Pick<
  GameState,
  | 'blipDeck'
  | 'blipReserve'
  | 'barrierTiles'
  | 'commandPhase'
  | 'cpRerollAvailable'
  | 'cpDrawn'
  | 'cpSpent'
  | 'cemUsed'
  | 'motherDeployed'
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
    cemUsed: false,
    motherDeployed: false,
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
    selectedSalvagerId: SQUAD_TEMPLATES[0].id,
    cols: board.cols,
    rows: board.rows,
    grid: board.grid,
    doors: board.doors,
    entryPoints: board.entryPoints,
    sections: board.sections,
    ladders: board.ladders,
    fireTiles: {},
    sealedEntries: [],
    bossId: null,
    holdTurns: 0,
    purgedSectors: [],
    blackBoxPos: board.blackBoxPos,
    loot: [],
    salvagers: [],
    spored: [],
    blips: [],
    ...freshTurnFields(),
    reactionsEnabled: true,
    showEnemyRange: true,
    fx: [],
    logs: [],
    nextEntityId: 1,
    nextLogId: 1,
    noise: NOISE_MIN,
    creaturePool: buildCreaturePoolForMission(mission),
    rngState: seedRngState(seed),
    gameOver: null,
    ai: null,
  };
}

/**
 * Contrat d'un index sans carte fournie : celui déjà affiché par l'état s'il correspond à cet
 * index (aperçu, partie en cours), sinon le contrat procédural `index + 1`.
 */
function resolveStateMission(state: GameState, missionIndex: number): MissionDef {
  return state.mission && state.missionIndex === missionIndex
    ? state.mission
    : getMissionByIndex(missionIndex);
}

export function previewMission(
  state: GameState,
  missionIndex: number,
  missionOverride?: MissionDef,
): GameState {
  const mission = missionOverride ?? resolveStateMission(state, missionIndex);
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
    blackBoxPos: board.blackBoxPos,
    loot: generateMissionLoot(mission, state.rngState),
    noise: NOISE_MIN,
    creaturePool: buildCreaturePoolForMission(mission),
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
  customArmors?: SquadArmorMap | null,
  customAffinities?: Record<
    string,
    {
      individualId: string;
      hitMod: number;
      meleeMod: number;
      rangedSkillBonus?: number;
      meleeSkillBonus?: number;
    }
  >,
): ActionResult {
  const rng = deps.rng ?? Math.random;
  const turnTimeLimit = clampTimerSeconds(timerSeconds);
  const mission = missionOverride ?? resolveStateMission(state, missionIndex);
  const board = buildBoardFromMission(mission);
  const maxBlipSize = mission.balance?.maxBlipSize ?? RULES.maxBlipSize;

  const salvagers: Salvager[] = resolveSquadTemplates(
    mission,
    customLoadouts,
    unlockedLoadouts,
    customArmors,
  ).map(
    (tpl, i) => {
      const pos = mission.salvagers[i] ?? mission.salvagers[0];
      const weapon = tpl.ranged ?? null;
      const aff = customAffinities?.[tpl.code];
      const baseSalvager: Salvager = {
        ...tpl,
        name: customNames ? sanitizeSalvagerName(customNames[tpl.code], tpl.name) : tpl.name,
        individualId: aff?.individualId ?? tpl.individualId,
        affinityHitMod: aff?.hitMod ?? tpl.affinityHitMod,
        affinityMeleeMod: aff?.meleeMod ?? tpl.affinityMeleeMod,
        rangedSkillBonus: aff?.rangedSkillBonus ?? tpl.rangedSkillBonus,
        meleeSkillBonus: aff?.meleeSkillBonus ?? tpl.meleeSkillBonus,
        x: pos.x,
        y: pos.y,
        dir: pos.dir,
        ap: getSalvagerMaxAp(tpl),
        alive: true,
        overwatch: false,
        jammed: false,
        guard: false,
        hasBlackBox: false,
        carriedLoot: [],
        combatStats: { damageDealt: 0, kills: 0, turnsSurvived: 1 },
        ammo: weaponStartingAmmo(weapon),
        sustainedTarget: null,
        activation: 'FRESH',
        freeTurnUsed: false,
        reloaded: false,
        ...(tpl.cemMax ? { cem: tpl.cemMax } : {}),
      };
      baseSalvager.d100 = createInitialSalvagerD100State(baseSalvager);
      return baseSalvager;
    },
  );

  let next: GameState = {
    ...state,
    started: true,
    missionIndex,
    mission,
    // Graine des compositions ennemies : figée au lancement, indépendante du flux de dés.
    enemySeed: state.rngState,
    phase: 'SALVAGERS',
    turn: 1,
    cp: 0,
    timerEnabled,
    turnTimeLimit,
    timeLeft: turnTimeLimit,
    kills: 0,
    isAnimating: false,
    targetMode: null,
    selectedSalvagerId: salvagers[0].id,
    cols: board.cols,
    rows: board.rows,
    grid: board.grid,
    doors: board.doors,
    entryPoints: board.entryPoints,
    sections: board.sections,
    ladders: board.ladders,
    fireTiles: {},
    sealedEntries: [],
    bossId: null,
    holdTurns: 0,
    purgedSectors: [],
    objectiveComplete: false,
    objectiveImpossible: false,
    objectiveImpossibleReason: null,
    blackBoxPos: board.blackBoxPos,
    loot: generateMissionLoot(mission, state.rngState),
    salvagers,
    spored: [],
    blips: [],
    ...freshTurnFields(),
    blipDeck: createBlipDeck(rng, maxBlipSize),
    noise: NOISE_MIN,
    creaturePool: buildCreaturePoolForMission(mission),
    fx: [],
    logs: [],
    nextEntityId: 1,
    nextLogId: 1,
    gameOver: null,
    ai: null,
  };

  if (mission.boss && inBounds(next, mission.boss.x, mission.boss.y) && !isOccupied(next, mission.boss.x, mission.boss.y)) {
    const bossComp = enemyCompositionOf(mission.boss.presetId);
    const bossProfile = getEnemyProfile({ composition: bossComp });
    const bossId = 's' + next.nextEntityId;
    const bossUnit: Spored = {
      id: bossId,
      x: mission.boss.x,
      y: mission.boss.y,
      spawnOrigin: { x: mission.boss.x, y: mission.boss.y },
      dir: mission.boss.dir,
      ap: bossProfile.ap,
      actedThisTurn: false,
      alive: true,
      composition: bossComp,
      d100: createInitialSporedD100State({ composition: bossComp }),
    };
    next = {
      ...next,
      spored: [...next.spored, bossUnit],
      nextEntityId: next.nextEntityId + 1,
      bossId,
      motherDeployed:
        next.motherDeployed || mission.boss.presetId === MOTHER_ENEMY_PRESET_ID,
    };
    next = appendEvent(next, { kind: 'ENEMY_SPAWN', enemy: enemyStatId(bossUnit) });

    for (const esc of mission.boss.escort ?? []) {
      if (!inBounds(next, esc.x, esc.y) || isOccupied(next, esc.x, esc.y)) continue;
      const escComp = enemyCompositionOf(esc.presetId);
      const escProfile = getEnemyProfile({ composition: escComp });
      const escUnit: Spored = {
        id: 's' + next.nextEntityId,
        x: esc.x,
        y: esc.y,
        spawnOrigin: { x: esc.x, y: esc.y },
        dir: esc.dir,
        ap: escProfile.ap,
        actedThisTurn: false,
        alive: true,
        composition: escComp,
        d100: createInitialSporedD100State({ composition: escComp }),
      };
      next = {
        ...next,
        spored: [...next.spored, escUnit],
        nextEntityId: next.nextEntityId + 1,
      };
      next = appendEvent(next, { kind: 'ENEMY_SPAWN', enemy: enemyStatId(escUnit) });
    }
  }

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
  const turnRes = beginSalvagerTurnCore(next);
  return ok(turnRes.state, ['PING', ...turnRes.sounds]);
}

export function applySalvagerNames(
  state: GameState,
  namesByCode: Record<string, string>,
): ActionResult {
  if (state.salvagers.length === 0) return ok(state);
  return ok({
    ...state,
    salvagers: state.salvagers.map((u) => {
      const fallback = SQUAD_TEMPLATES.find((t) => t.code === u.code)?.name ?? u.name;
      return {
        ...u,
        name: sanitizeSalvagerName(namesByCode[u.code], fallback),
      };
    }),
  });
}

export function selectSalvager(state: GameState, salvagerId: string): ActionResult {
  const target = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  if (!target) return ok(state);
  return ok({
    ...state,
    selectedSalvagerId: target.id,
    targetMode: null,
  });
}

// ---------------------------------------------------------------------------
// Paiement des actions & instrumentation du pipeline
// ---------------------------------------------------------------------------

export interface ActionPipelineTraceEntry {
  readonly stage: 'check' | 'pay';
  readonly salvagerId: string;
  readonly kind: SalvagerActionKind;
  readonly cost: number;
  readonly ok?: boolean;
}

export type ActionPipelineObserver = (entry: ActionPipelineTraceEntry) => void;

let actionPipelineObserver: ActionPipelineObserver | null = null;

/**
 * Instrumentation purement observatrice permettant de vérifier en test que toute action
 * coûteuse passe par `checkSalvagerAction` puis `payAction`. N'altère jamais l'état.
 */
export function withActionPipelineObserver<T>(
  observer: ActionPipelineObserver,
  fn: () => T,
): T {
  const prev = actionPipelineObserver;
  actionPipelineObserver = observer;
  try {
    return fn();
  } finally {
    actionPipelineObserver = prev;
  }
}

function validateSalvagerAction(
  state: GameState,
  salvager: Salvager,
  kind: SalvagerActionKind,
  ctx?: ActionContext,
): ActionCheck {
  const check = checkSalvagerAction(state, salvager, kind, ctx);
  actionPipelineObserver?.({
    stage: 'check',
    salvagerId: salvager.id,
    kind,
    cost: check.cost,
    ok: check.ok,
  });
  return check;
}

/** Actions qui ne font pas perdre l'État d'Alerte ni la Position de Garde. */
const STANCE_SAFE: readonly SalvagerActionKind[] = ['OVERWATCH', 'GUARD', 'UNJAM', 'SPEND_CP'];

/**
 * Paie `cost` pour l'action `kind` de `salvagerId` et applique les règles d'activation :
 *  - pour `SPEND_CP`, convertit 1 PC en `+RULES.apPerCommandPoint` PA sans clore l'activation ;
 *  - en réaction (phase Sporulée), l'action est payée en Points de Commandement ;
 *  - sinon, agir avec un Ferrailleur pas encore activé clôt l'activation du Ferrailleur
 *    précédent (ses PA restants sont perdus) ; un Ferrailleur déjà clos peut encore agir
 *    avec des PA achetés en PC ;
 *  - toute autre action fait perdre l'Alerte, la Garde et le Tir Soutenu.
 * Valide aussi implicitement les PC (fin de la Phase de Coordination, le chrono démarre).
 */
export function payAction(
  state: GameState,
  salvagerId: string,
  kind: SalvagerActionKind,
  cost: number,
): GameState {
  actionPipelineObserver?.({
    stage: 'pay',
    salvagerId,
    kind,
    cost,
  });
  let next: GameState = { ...state, commandPhase: false, cpRerollAvailable: false };
  const target = state.salvagers.find((u) => u.id === salvagerId)!;
  const breaksStance = !STANCE_SAFE.includes(kind);
  const keepsSustained = kind === 'SHOOT';

  if (kind === 'SPEND_CP') {
    return {
      ...next,
      cp: state.cp - 1,
      cpSpent: state.cpSpent + 1,
      salvagers: state.salvagers.map((u) =>
        u.id === salvagerId ? { ...u, ap: u.ap + RULES.apPerCommandPoint } : u,
      ),
    };
  }

  if (state.reaction) {
    next = { ...next, cp: state.cp - cost, cpSpent: state.cpSpent + cost };
  } else {
    const starting = target.activation !== 'ACTIVE' && target.activation !== 'DONE';
    if (starting) {
      const previous = state.salvagers.find((u) => u.alive && u.activation === 'ACTIVE' && u.id !== salvagerId);
      if (previous) {
        next = {
          ...next,
          salvagers: next.salvagers.map((u) =>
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
      salvagers: next.salvagers.map((u) =>
        u.id === salvagerId
          ? {
              ...u,
              ap: u.ap - cost,
              activation: starting ? ('ACTIVE' as const) : u.activation,
              freeTurnUsed: kind === 'TURN' ? true : u.freeTurnUsed,
            }
          : u,
      ),
    };
  }

  return {
    ...next,
    salvagers: next.salvagers.map((u) =>
      u.id === salvagerId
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
 * Fin commune d'une action Ferrailleur : conversions involontaires des Échos devenus visibles,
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
  const reveal = checkSalvagerRevealBlips(next);
  let after = reveal.state;
  if (before.reaction?.stage === 'CP' && after.reaction) after = endCpReaction(after);
  return ok(after, [...sounds, ...reveal.sounds], toast, toastTone);
}

/** Refus silencieux hors phase, message explicite si un placement attend le joueur. */
function phaseBlock(state: GameState): ActionResult | null {
  if (canSalvagerAct(state)) return null;
  if (state.placement) return ok(state, [], 'Placez d’abord les Sporulés révélés.');
  return ok(state);
}

/** Vérifie et paie l'action `kind` du Ferrailleur sélectionné. */
function begin(
  state: GameState,
  kind: SalvagerActionKind,
  doorKey?: string | null,
): { salvager: Salvager; state: GameState } | ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedSalvager(state);
  if (!m) return ok(state);
  const check = validateSalvagerAction(state, m, kind, { doorKey });
  if (!check.ok) return ok(state, [], check.reason);
  return { salvager: m, state: payAction({ ...state, targetMode: null }, m.id, kind, check.cost) };
}

function isResult(v: { salvager: Salvager; state: GameState } | ActionResult): v is ActionResult {
  return 'sounds' in v;
}

// ---------------------------------------------------------------------------
// Actions des Ferrailleurs
// ---------------------------------------------------------------------------

/**
 * Applique un pas déjà payé vers `(tx, ty)` : déplacement, Boîte Noire, danger thermique
 * et conditions de fin. Partagé par `salvagerMove`, `salvagerMoveToTile` et `salvagerShootAndMove`.
 */
function applyPaidStepOutcome(
  paidState: GameState,
  mover: Salvager,
  tx: number,
  ty: number,
  deps: EngineDeps,
): {
  state: GameState;
  sounds: SoundId[];
  toast: string | null;
  toastTone: ToastTone;
  stopped: boolean;
} {
  const sounds: SoundId[] = [getStepSound(mover)];
  let toast: string | null = null;
  let toastTone: ToastTone = 'info';
  let pickedBox = false;
  let blackBoxPos = paidState.blackBoxPos;

  if (blackBoxPos && tx === blackBoxPos.x && ty === blackBoxPos.y) {
    pickedBox = true;
    blackBoxPos = null;
    sounds.push('PING');
    toast = '📦 Boîte Noire B-09 récupérée ! Ramenez-la au sas d’extraction.';
    toastTone = 'success';
  }

  let next: GameState = addNoise(
    {
      ...paidState,
      blackBoxPos,
      salvagers: paidState.salvagers.map((u) =>
        u.id === mover.id ? { ...u, x: tx, y: ty, hasBlackBox: u.hasBlackBox || pickedBox } : u,
      ),
    },
    getStepNoise(mover.armor),
  );
  if (pickedBox) next = appendLog(next, `${mover.name} récupère la Boîte Noire B-09 !`, 'objective');

  if (isFireTile(next, tx, ty)) {
    const fireRes = resolveSalvagerFireStep(next, mover.id, deps.rng ?? Math.random);
    next = fireRes.state;
    sounds.push(...fireRes.sounds);
    toast = fireRes.toast;
    toastTone = fireRes.toastTone;
    if (fireRes.burnedFatal) {
      return { state: next, sounds, toast, toastTone, stopped: true };
    }
  }

  next = evaluateEndConditions(next, { type: 'MOVE' });
  return {
    state: next,
    sounds,
    toast,
    toastTone,
    stopped: next.phase === 'GAMEOVER',
  };
}

const AUTO_FIRE_MOVE_TYPES: ReadonlySet<MoveType> = new Set(['FWD', 'DIAG_L', 'DIAG_R']);

/**
 * Déclenche un tir automatique gratuit en PA (consomme 1 munition, précision ×0,5)
 * si le pas est vers l'avant ou en diagonale, l'arme est éligible et un ennemi est visible.
 */
function tryAutoFireAfterMoveStep(
  state: GameState,
  salvagerId: string,
  moveType: MoveType,
  deps: EngineDeps,
): {
  state: GameState;
  sounds: SoundId[];
  fired: boolean;
  toast: string | null;
} {
  if (!AUTO_FIRE_MOVE_TYPES.has(moveType) || state.phase === 'GAMEOVER') {
    return { state, sounds: [], fired: false, toast: null };
  }
  const shooter = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  if (!shooter || !canSalvagerAutoFireOnMove(shooter)) {
    return { state, sounds: [], fired: false, toast: null };
  }
  const chosen = selectAutoMoveTarget(state, shooter);
  if (!chosen) {
    return { state, sounds: [], fired: false, toast: null };
  }
  const def = getWeaponDef(getRangedWeapon(shooter));
  const shotRes = fireRiveterAt(state, shooter.id, chosen.target.id, false, deps, {
    accuracyMultiplier: RULES.moveAndShoot.accuracyMultiplier,
    autoMove: true,
  });
  const targetProfile = getEnemyProfile(chosen.target);
  const toast = `🔫 Tir automatique — ${def?.shortName ?? 'Arme lourde'} sur ${targetProfile.definite} (${Math.round(chosen.hitThreshold)} %)`;
  return {
    state: shotRes.state,
    sounds: shotRes.sounds,
    fired: true,
    toast,
  };
}

export function salvagerMove(
  state: GameState,
  moveType: MoveType,
  deps: EngineDeps = {},
): ActionResult {
  const b = begin(state, moveType);
  if (isResult(b)) return b;
  const m = b.salvager;
  const opt = getSalvagerMoveOptions(state, m).find((o) => o.type === moveType)!;
  const outcome = applyPaidStepOutcome(b.state, m, opt.x, opt.y, deps);
  let nextState = appendEffect(
    outcome.state,
    {
      type: 'MOVE_PATH',
      unitId: m.id,
      waypoints: [
        { x: m.x, y: m.y, dir: m.dir },
        { x: opt.x, y: opt.y, dir: m.dir },
      ],
    },
    0,
  );
  const allSounds: SoundId[] = [...outcome.sounds];
  let toast = outcome.toast;
  let toastTone = outcome.toastTone;

  if (!outcome.stopped && nextState.phase !== 'GAMEOVER') {
    const reveal = checkSalvagerRevealBlips(nextState);
    nextState = reveal.state;
    allSounds.push(...reveal.sounds);
    const autoRes = tryAutoFireAfterMoveStep(nextState, m.id, moveType, deps);
    if (autoRes.fired) {
      nextState = autoRes.state;
      allSounds.push(...autoRes.sounds);
      if (!toast && autoRes.toast) {
        toast = autoRes.toast;
        toastTone = 'info';
      }
    }
  }

  return finishAction(
    state,
    nextState,
    allSounds,
    toast,
    toastTone,
  );
}

/**
 * Exécute un déplacement planifié vers `(tx, ty)` via `planSalvagerMove` (source unique
 * de vérité avec la prévisualisation). Émet un effet `MOVE_PATH` case par case.
 */
export function salvagerMoveToTile(
  state: GameState,
  tx: number,
  ty: number,
  deps: EngineDeps = {},
): ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedSalvager(state);
  if (!m) return ok(state);

  const plan = planSalvagerMove(state, m, tx, ty);
  if (!plan.possible || plan.steps.length === 0) {
    return ok(state, [], plan.reason);
  }

  let cur: GameState = { ...state, targetMode: null };
  const allSounds: SoundId[] = [];
  let lastToast: string | null = null;
  let lastToastTone: ToastTone = 'info';
  let executedMoveSteps = 0;
  let autoShotCount = 0;
  let autoShotWeaponShortName: string | null = null;
  const waypoints: { x: number; y: number; dir?: Direction }[] = [
    { x: m.x, y: m.y, dir: m.dir },
  ];

  for (const step of plan.steps) {
    const active = cur.salvagers.find((u) => u.id === m.id && u.alive);
    if (!active || cur.phase === 'GAMEOVER') break;

    if (step.kind === 'TURN') {
      const turnCheck = validateSalvagerAction(cur, active, 'TURN');
      if (!turnCheck.ok) {
        cur = appendLog(cur, `⚠️ ${active.name} interrompt son déplacement (${turnCheck.reason}).`, 'warning');
        lastToast = turnCheck.reason;
        lastToastTone = 'warning';
        break;
      }
      cur = payAction(cur, active.id, 'TURN', turnCheck.cost);
      const newDir = ((active.dir + step.deltaDir + 4) % 4) as Direction;
      cur = {
        ...cur,
        salvagers: cur.salvagers.map((u) => (u.id === active.id ? { ...u, dir: newDir } : u)),
      };
      allSounds.push(getStepSound(active));
      waypoints.push({ x: active.x, y: active.y, dir: newDir });
      // La révélation d'écho est purement informative : elle n'interrompt pas le trajet.
      const turnReveal = checkSalvagerRevealBlips(cur);
      cur = turnReveal.state;
      allSounds.push(...turnReveal.sounds);
      continue;
    }

    if (step.kind === 'OPEN_DOOR') {
      const doorCheck = validateSalvagerAction(cur, active, 'DOOR', { doorKey: step.doorKey });
      if (!doorCheck.ok) {
        cur = appendLog(cur, `⚠️ ${active.name} interrompt son déplacement (${doorCheck.reason}).`, 'warning');
        lastToast = doorCheck.reason;
        lastToastTone = 'warning';
        break;
      }
      cur = payAction(cur, active.id, 'DOOR', doorCheck.cost);
      cur = addNoise(
        {
          ...cur,
          doors: setDoorState(cur.doors, step.doorKey, { open: true }),
        },
        NOISE_EMISSIONS.doorToggle,
      );
      cur = appendLog(cur, `${active.name} ouvre un sas étanche.`, 'door');
      allSounds.push('DOOR');

      // La révélation d'un écho derrière le sas n'interrompt pas l'élan du déplacement
      // (seul un contact physique réel sur la case suivante bloquera via `stepValid`).
      const doorReveal = checkSalvagerRevealBlips(cur);
      cur = doorReveal.state;
      allSounds.push(...doorReveal.sounds);
      continue;
    }

    const transitsAlly =
      step.moveType !== 'LADDER' && canSalvagerCrossAlly(cur, active, step.x, step.y);
    const stepValid =
      step.moveType === 'LADDER'
        ? (() => {
            const partner = getLadderPartner(cur, active.x, active.y);
            return Boolean(
              partner &&
                partner.x === step.x &&
                partner.y === step.y &&
                isWalkableTile(cur, step.x, step.y) &&
                !isOccupied(cur, step.x, step.y),
            );
          })()
        : canSalvagerTransitTo(cur, active, active.x, active.y, step.x, step.y);

    if (!stepValid) {
      cur = appendLog(cur, `⚠️ ${active.name} interrompt son déplacement (passage obstrué).`, 'warning');
      lastToast = 'Déplacement interrompu : passage obstrué en chemin.';
      lastToastTone = 'warning';
      break;
    }

    let stepCost = step.cost;
    if (!transitsAlly) {
      const moveCheck = validateSalvagerAction(cur, active, step.moveType);
      if (!moveCheck.ok) {
        cur = appendLog(cur, `⚠️ ${active.name} interrompt son déplacement (${moveCheck.reason}).`, 'warning');
        lastToast = moveCheck.reason;
        lastToastTone = 'warning';
        break;
      }
      stepCost = moveCheck.cost;
    } else if (getSpendableAp(cur, active) < step.cost) {
      cur = appendLog(cur, `⚠️ ${active.name} interrompt son déplacement (PA insuffisants).`, 'warning');
      lastToast = 'Déplacement interrompu : PA insuffisants.';
      lastToastTone = 'warning';
      break;
    }

    const paid = payAction(cur, active.id, step.moveType, stepCost);
    const outcome = applyPaidStepOutcome(paid, active, step.x, step.y, deps);
    cur = outcome.state;
    executedMoveSteps++;
    allSounds.push(...outcome.sounds);
    if (outcome.toast) {
      lastToast = outcome.toast;
      lastToastTone = outcome.toastTone;
    }
    waypoints.push({ x: step.x, y: step.y, dir: active.dir });

    if (outcome.stopped) break;
    // Révélations différées tant que le Ferrailleur est sur la case d'un allié.
    if (canSalvagerCrossAlly(cur, active, step.x, step.y)) continue;

    // La révélation d'écho n'interrompt pas l'élan du déplacement (les cases suivantes restent
    // validées physiquement via `stepValid`, empêchant de traverser un ennemi révélé).
    const midReveal = checkSalvagerRevealBlips(cur);
    cur = midReveal.state;
    allSounds.push(...midReveal.sounds);

    const autoRes = tryAutoFireAfterMoveStep(cur, active.id, step.moveType, deps);
    if (autoRes.fired) {
      autoShotCount += 1;
      autoShotWeaponShortName ??= getWeaponDef(getRangedWeapon(active))?.shortName ?? 'Arme lourde';
      cur = autoRes.state;
      allSounds.push(...autoRes.sounds);
      if (autoShotCount === 1 && !lastToast && autoRes.toast) {
        lastToast = autoRes.toast;
        lastToastTone = 'info';
      } else if (autoShotCount > 1 && lastToastTone === 'info') {
        lastToast = `🔫 ${autoShotCount} tirs automatiques — ${autoShotWeaponShortName} (-${autoShotCount} mun.)`;
      }
      if (cur.phase === 'GAMEOVER') break;
    }
  }

  if (executedMoveSteps >= NOISE_EMISSIONS.sprintMinSteps) {
    cur = addNoise(cur, NOISE_EMISSIONS.sprintBonus);
  }
  if (waypoints.length > 1) {
    cur = appendEffect(
      cur,
      {
        type: 'MOVE_PATH',
        unitId: m.id,
        waypoints,
      },
      0,
    );
  }

  return finishAction(state, cur, allSounds, lastToast, lastToastTone);
}

export function salvagerTurn(state: GameState, deltaDir: -1 | 1): ActionResult {
  const b = begin(state, 'TURN');
  if (isResult(b)) return b;
  const m = b.salvager;
  const newDir = ((m.dir + deltaDir + 4) % 4) as Direction;
  const next: GameState = {
    ...b.state,
    salvagers: b.state.salvagers.map((u) => (u.id === m.id ? { ...u, dir: newDir } : u)),
  };
  return finishAction(state, next, [getStepSound(m)]);
}

export function salvagerToggleDoor(state: GameState, targetDoorKey?: string | null): ActionResult {
  const b = begin(state, 'DOOR', targetDoorKey);
  if (isResult(b)) return b;
  const m = b.salvager;
  const doorKey = targetDoorKey ?? getFrontDoorForSalvager(state, m)!.key;
  const toggledOpen = !state.doors[doorKey].open;
  let next: GameState = addNoise(
    {
      ...b.state,
      doors: setDoorState(b.state.doors, doorKey, { open: toggledOpen }),
    },
    NOISE_EMISSIONS.doorToggle,
  );
  next = appendLog(next, `${m.name} ${toggledOpen ? 'ouvre' : 'ferme'} un sas étanche.`, 'door');
  return finishAction(state, next, ['DOOR']);
}

export function salvagerWeldDoor(state: GameState, targetDoorKey?: string | null): ActionResult {
  const b = begin(state, 'WELD_DOOR', targetDoorKey);
  if (isResult(b)) return b;
  const m = b.salvager;
  const doorKey = targetDoorKey ?? getBestWeldDoorForSalvager(state, m)?.key;
  if (!doorKey || !b.state.doors[doorKey]) return ok(state, [], 'Aucun sas exploitable à souder.');
  const bonusHp = RULES.door.weldBonusHp;
  const curDoor = b.state.doors[doorKey];
  const baseMaxHp = curDoor.maxHp ?? RULES.door.baseHp;
  const curHp = curDoor.hp ?? baseMaxHp;
  let next: GameState = addNoise(
    {
      ...b.state,
      doors: setDoorState(b.state.doors, doorKey, {
        open: false,
        welded: true,
        hp: curHp + bonusHp,
        maxHp: baseMaxHp + bonusHp,
      }),
    },
    NOISE_EMISSIONS.doorWeld,
  );
  next = appendLog(next, `🔩 ${m.name} soude un sas étanche (passage verrouillé).`, 'door');
  return finishAction(state, next, ['DOOR']);
}

/** Adopter une posture (Alerte ou Garde) met fin au tour de l'unité : ses PA restants sont perdus. */
function endActivation(): Pick<Salvager, 'ap' | 'activation'> {
  return { ap: 0, activation: 'DONE' };
}

export function salvagerOverwatch(state: GameState): ActionResult {
  const b = begin(state, 'OVERWATCH');
  if (isResult(b)) return b;
  const m = b.salvager;
  let next: GameState = {
    ...b.state,
    salvagers: b.state.salvagers.map((u) =>
      u.id === m.id ? { ...u, ...endActivation(), overwatch: true, guard: false } : u,
    ),
  };
  next = appendLog(next, `${m.name} passe en État d'Alerte (fin de son activation).`, 'warning');
  return finishAction(state, next, ['PING']);
}

export function salvagerGuard(state: GameState): ActionResult {
  const b = begin(state, 'GUARD');
  if (isResult(b)) return b;
  const m = b.salvager;
  let next: GameState = {
    ...b.state,
    salvagers: b.state.salvagers.map((u) =>
      u.id === m.id ? { ...u, ...endActivation(), guard: true, overwatch: false } : u,
    ),
  };
  next = appendLog(next, `${m.name} adopte la Position de Garde (fin de son activation).`, 'tactic');
  return finishAction(state, next, ['STEP']);
}

/** Désenrayer : restaure l'État d'Alerte s'il était actif avant l'enrayement. */
export function salvagerUnjam(state: GameState): ActionResult {
  const b = begin(state, 'UNJAM');
  if (isResult(b)) return b;
  const m = b.salvager;
  let next: GameState = {
    ...b.state,
    salvagers: b.state.salvagers.map((u) => (u.id === m.id ? { ...u, jammed: false } : u)),
  };
  next = appendLog(
    next,
    `${m.name} débloque son Rivetier${m.overwatch ? ' — Alerte rétablie' : ''}.`,
    'repair',
  );
  return finishAction(state, next, ['DOOR']);
}

export function salvagerReload(state: GameState): ActionResult {
  const b = begin(state, 'RELOAD');
  if (isResult(b)) return b;
  const m = b.salvager;
  const reloadDef = getWeaponDef(getRangedWeapon(m)) ?? RANGED_WEAPONS.ROTARY_AUTOCANNON;
  const reloadAmmo = reloadDef.reloadAmmo ?? 0;
  let next: GameState = {
    ...b.state,
    salvagers: b.state.salvagers.map((u) =>
      u.id === m.id ? { ...u, ammo: u.ammo + reloadAmmo, reloaded: true } : u,
    ),
  };
  next = appendLog(
    next,
    `${m.name} recharge son ${reloadDef.name} (+${reloadAmmo} tirs).${
      reloadDef.explodesOnReloadedTriple ? ' Attention : un triple le fera exploser !' : ''
    }`,
    'repair',
  );
  return finishAction(state, next, ['DOOR']);
}

export function salvagerRechargeEnergy(state: GameState): ActionResult {
  const b = begin(state, 'RECHARGE_ENERGY');
  if (isResult(b)) return b;
  const m = b.salvager;
  const currentD100 = m.d100!;
  const { next: recharged, gained } = applyEnergyRecharge(currentD100);
  let next: GameState = {
    ...b.state,
    salvagers: b.state.salvagers.map((u) => (u.id === m.id ? { ...u, d100: recharged } : u)),
  };
  next = appendLog(
    next,
    `🔋 ${m.name} recharge sa batterie (+${gained} ÉN, ${Math.round(recharged.energy)}/${recharged.maxEnergy}).`,
    'repair',
  );
  next = appendFloatingText(next, m.x, m.y, `+${gained} ÉN`, '#22d3ee');
  return finishAction(state, next, ['PING']);
}

export function salvagerGiveItem(state: GameState): ActionResult {
  const b = begin(state, 'GIVE');
  if (isResult(b)) return b;
  const m = b.salvager;
  const ally = getFrontAlly(state, m)!;
  let next: GameState = {
    ...b.state,
    salvagers: b.state.salvagers.map((u) =>
      u.id === m.id ? { ...u, hasBlackBox: false } : u.id === ally.id ? { ...u, hasBlackBox: true } : u,
    ),
  };
  next = appendLog(next, `${m.name} confie la Boîte Noire B-09 à ${ally.name}.`, 'objective');
  next = evaluateEndConditions(next, { type: 'MOVE' });
  return finishAction(state, next, ['PING']);
}

export function salvagerPickupLoot(state: GameState, lootId?: string | null): ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedSalvager(state);
  if (!m) return ok(state);
  const check = validateSalvagerAction(state, m, 'PICKUP_LOOT', { lootId });
  if (!check.ok) return ok(state, [], check.reason);
  const paid = payAction({ ...state, targetMode: null }, m.id, 'PICKUP_LOOT', check.cost);
  const pickup = collectLootAction(paid, m.id, lootId);
  return finishAction(state, pickup.state, pickup.sounds, pickup.toast, pickup.toastTone);
}

export function salvagerSealSpawn(state: GameState, entryPos?: Point | null): ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedSalvager(state);
  if (!m) return ok(state);
  const check = validateSalvagerAction(state, m, 'SEAL_SPAWN', { entryPos });
  if (!check.ok) return ok(state, [], check.reason);

  const target = entryPos
    ? getEntryPointAt(state, entryPos.x, entryPos.y)
    : getSealableEntriesForSalvager(state, m)[0] ?? null;
  if (!target) return ok(state, [], 'Aucune brèche active exploitable à portée.');

  const paid = payAction({ ...state, targetMode: null }, m.id, 'SEAL_SPAWN', check.cost);
  const sealedIdx = paid.entryPoints.findIndex((p) => p.x === target.x && p.y === target.y);
  let next: GameState = addNoise(
    {
      ...paid,
      sealedEntries: [...(paid.sealedEntries ?? []), { x: target.x, y: target.y }],
      blipReserve:
        sealedIdx >= 0
          ? paid.blipReserve.filter((r) => r.entryIndex !== sealedIdx)
          : paid.blipReserve,
    },
    NOISE_EMISSIONS.sealSpawn,
  );
  const sealedCount = next.sealedEntries?.length ?? 0;
  next = appendEffect(
    next,
    { type: 'RADAR_PING', x: target.x, y: target.y, color: '#22d3ee' },
    550,
  );
  next = appendFloatingText(next, target.x, target.y, '🔒 SCELLÉE', '#22d3ee');
  next = appendLog(
    next,
    `🔒 ${m.name} scelle la brèche en (${target.x},${target.y})${
      next.mission.winType === 'SECURE' ? ` (${sealedCount}/${next.mission.winTarget})` : ''
    }.`,
    'objective',
  );
  next = evaluateEndConditions(next, { type: 'SEAL_SPAWN' });
  const sealToast =
    next.phase === 'GAMEOVER'
      ? null
      : next.mission.winType === 'SECURE'
        ? `🔒 Brèche scellée (${sealedCount}/${next.mission.winTarget}).`
        : '🔒 Brèche fongique scellée.';
  return finishAction(state, next, ['DOOR'], sealToast, 'success');
}

export function spendCommandPoint(state: GameState): ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedSalvager(state);
  if (!m) return ok(state);
  const check = validateSalvagerAction(state, m, 'SPEND_CP');
  if (!check.ok) return ok(state, [], check.reason);

  let next = payAction(state, m.id, 'SPEND_CP', check.cost);
  next = appendLog(next, `+${RULES.apPerCommandPoint} PA attribué à ${m.name} (1 PC).`, 'command');
  return ok(next, ['PING']);
}

function salvagerMelee(state: GameState, sporedId: string, deps: EngineDeps): ActionResult {
  const b = begin(state, 'MELEE');
  if (isResult(b)) return b;
  const res = resolveCloseAssault(b.state, b.salvager.id, sporedId, true, deps);
  return finishAction(state, res.state, res.sounds);
}

function salvagerShoot(state: GameState, sporedId: string, deps: EngineDeps): ActionResult {
  const b = begin(state, 'SHOOT');
  if (isResult(b)) return b;
  const res = fireRiveterAt(b.state, b.salvager.id, sporedId, false, deps);
  const finished = finishAction(state, res.state, res.sounds);
  const afterSalvager = finished.state.salvagers.find((u) => u.id === b.salvager.id && u.alive);
  if (
    finished.state.phase !== 'GAMEOVER' &&
    finished.state.reactionsEnabled &&
    !finished.state.reaction &&
    afterSalvager?.jammed &&
    afterSalvager.ap < RULES.salvagerCosts.unjam &&
    finished.state.cp >= RULES.salvagerCosts.unjam
  ) {
    return {
      ...finished,
      state: {
        ...finished.state,
        reaction: {
          sporedId,
          stage: 'UNJAM',
          unjamSalvagerId: b.salvager.id,
          overwatchIds: [],
          selectedIds: [],
        },
      },
    };
  }
  return finished;
}

/** Accepte la proposition immédiate de désenrayement contre des PC (conserve l'Alerte). */
export function acceptReactionUnjam(state: GameState): ActionResult {
  const r = state.reaction;
  if (!r || r.stage !== 'UNJAM' || !r.unjamSalvagerId) return ok(state);
  const salvager = state.salvagers.find((u) => u.id === r.unjamSalvagerId && u.alive);
  if (!salvager) {
    return ok({ ...state, reaction: null });
  }
  const check = validateSalvagerAction(state, salvager, 'UNJAM');
  if (!check.ok) {
    return ok({ ...state, reaction: null });
  }
  const def = getWeaponDef(getRangedWeapon(salvager));
  const paid = payAction(state, salvager.id, 'UNJAM', check.cost);
  let next: GameState = {
    ...paid,
    reaction: null,
    salvagers: paid.salvagers.map((u) =>
      u.id === salvager.id ? { ...u, jammed: false } : u,
    ),
  };
  next = appendLog(
    next,
    `🔧 ${salvager.name} débloque son ${def?.name ?? 'Rivetier'} (${check.cost} PC)${salvager.overwatch ? ' — Alerte conservée' : ''}.`,
    'repair',
  );
  return ok(next, ['DOOR']);
}

export function salvagerAttackDoor(state: GameState, deps: EngineDeps = {}): ActionResult {
  const m = getSelectedSalvager(state);
  const front = m ? getFrontClosedDoor(state, m) : null;
  const b = begin(state, 'ATTACK_DOOR');
  if (isResult(b)) return b;
  const res = attackDoor(b.state, b.salvager.id, front!.key, deps);
  return finishAction(state, res.state, res.sounds);
}

export function salvagerShootDoor(
  state: GameState,
  targetDoorKey?: string | null,
  deps: EngineDeps = {},
): ActionResult {
  const b = begin(state, 'SHOOT_DOOR', targetDoorKey);
  if (isResult(b)) return b;
  const m = b.salvager;
  const doorKey = targetDoorKey ?? getShootableDoorsForSalvager(state, m)[0]?.key;
  if (!doorKey || !b.state.doors[doorKey]) {
    return ok(state, [], 'Aucun sas verrouillé ou fermé en ligne de vue.');
  }
  const res = fireDoorAt(b.state, m.id, doorKey, deps);
  return finishAction(state, res.state, res.sounds);
}

function salvagerTorch(state: GameState, tx: number, ty: number, deps: EngineDeps): ActionResult {
  const m = getSelectedSalvager(state);
  if (!m) return ok(state);
  const invalid = checkTorchTarget(state, m, tx, ty);
  if (invalid) return ok(state, [], invalid);
  const b = begin(state, 'TORCH');
  if (isResult(b)) return b;
  const res = fireTorchAt(b.state, b.salvager.id, tx, ty, deps);
  return finishAction(state, res.state, res.sounds, res.toast);
}

function toggleTorchTargetMode(state: GameState, m: Salvager): ActionResult {
  if (state.targetMode === 'TORCH') return ok({ ...state, targetMode: null });
  const check = validateSalvagerAction(state, m, 'TORCH');
  if (!check.ok) return ok(state, [], check.reason);
  return ok(
    { ...state, targetMode: 'TORCH' },
    [],
    `🔥 Touchez une case en ligne de vue (${weaponRange(getRangedWeapon(m))} cases max) : toute sa section est saturée (${getD100TorchHitChance(m)}% par cible).`,
    'info',
  );
}

export function salvagerFireButton(state: GameState, deps: EngineDeps = {}): ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedSalvager(state);
  if (!m) return ok(state);

  const mode = getFireMode(state, m);
  switch (mode) {
    case 'UNJAM':
      return salvagerUnjam(state);
    case 'MELEE':
      return salvagerMelee(state, getMeleeTargetForSalvager(state, m)!.id, deps);
    case 'ATTACK_DOOR':
      return salvagerAttackDoor(state, deps);
    case 'NONE':
      return ok(state, [], 'Aucune arme de tir — attaquez au corps-à-corps.');
    case 'TORCH':
      return toggleTorchTargetMode(state, m);
    case 'SHOOT': {
      const check = validateSalvagerAction(state, m, 'SHOOT');
      if (!check.ok) return ok(state, [], check.reason);
      return salvagerShoot(state, getVisibleSporedForSalvager(state, m)[0].id, deps);
    }
  }
}

/** Tir explicite à l'arme de tir (y compris à bout portant au corps-à-corps). */
export function salvagerShootButton(state: GameState, deps: EngineDeps = {}): ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedSalvager(state);
  if (!m) return ok(state);

  const weapon = getRangedWeapon(m);
  if (m.jammed && weapon !== null) {
    return salvagerUnjam(state);
  }
  if (isAreaWeapon(weapon)) {
    return toggleTorchTargetMode(state, m);
  }
  const check = validateSalvagerAction(state, m, 'SHOOT');
  if (!check.ok) return ok(state, [], check.reason);
  return salvagerShoot(state, getVisibleSporedForSalvager(state, m)[0].id, deps);
}

/**
 * Action combinée « Avancer et tirer » (coût total `RULES.moveAndShoot.cost`) :
 * 1. Avance d'une case tout droit (`FWD`, sans pivot ni pas de côté).
 * 2. Tire avec l'arme directe sur le Sporulé visible le plus proche depuis la nouvelle case,
 *    avec une précision réduite (`RULES.moveAndShoot.accuracyMultiplier`).
 * Le pas peut être interrompu (feu mortel) : le tir est alors annulé.
 */
export function salvagerShootAndMove(state: GameState, deps: EngineDeps = {}): ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedSalvager(state);
  if (!m) return ok(state);

  const check = validateSalvagerAction(state, m, 'SHOOT_AND_MOVE');
  if (!check.ok) return ok(state, [], check.reason);

  const fwdOpt = getSalvagerMoveOptions(state, m).find((o) => o.type === 'FWD');
  if (!fwdOpt) return ok(state, [], 'Passage bloqué devant le Ferrailleur.');

  const paid = payAction({ ...state, targetMode: null }, m.id, 'SHOOT_AND_MOVE', check.cost);
  const outcome = applyPaidStepOutcome(paid, m, fwdOpt.x, fwdOpt.y, deps);
  const sounds: SoundId[] = [...outcome.sounds];
  const toast = outcome.toast;
  const toastTone = outcome.toastTone;
  let after = appendEffect(
    outcome.state,
    {
      type: 'MOVE_PATH',
      unitId: m.id,
      waypoints: [
        { x: m.x, y: m.y, dir: m.dir },
        { x: fwdOpt.x, y: fwdOpt.y, dir: m.dir },
      ],
    },
    0,
  );
  if (outcome.stopped || after.phase === 'GAMEOVER') {
    return finishAction(state, after, sounds, toast, toastTone);
  }

  const reveal = checkSalvagerRevealBlips(after);
  after = reveal.state;
  sounds.push(...reveal.sounds);
  const shooter = after.salvagers.find((u) => u.id === m.id && u.alive);
  if (!shooter) {
    return finishAction(state, after, sounds, toast, toastTone);
  }

  const target = getVisibleSporedForSalvager(after, shooter)[0];
  if (!target) {
    const msg = 'Pas effectué, mais plus aucun Sporulé en ligne de vue : tir annulé.';
    after = appendLog(after, msg, 'muted');
    return finishAction(state, after, sounds, msg, 'info');
  }

  const shotRes = fireRiveterAt(after, shooter.id, target.id, false, deps, {
    accuracyMultiplier: RULES.moveAndShoot.accuracyMultiplier,
  });
  sounds.push(...shotRes.sounds);
  return finishAction(state, shotRes.state, sounds, toast, toastTone);
}

/** Assaut explicite au corps-à-corps (même si une arme de tir est enrayée ou prête). */
export function salvagerMeleeButton(state: GameState, deps: EngineDeps = {}): ActionResult {
  const blocked = phaseBlock(state);
  if (blocked) return blocked;
  const m = getSelectedSalvager(state);
  if (!m) return ok(state);

  const check = validateSalvagerAction(state, m, 'MELEE');
  if (!check.ok) return ok(state, [], check.reason);
  return salvagerMelee(state, getMeleeTargetForSalvager(state, m)!.id, deps);
}

// ---------------------------------------------------------------------------
// Opérateur CEM : modules électromagnétiques (0 PA, un par tour d'équipe)
// ---------------------------------------------------------------------------

export function getCemOperator(state: GameState): Salvager | null {
  return state.salvagers.find((u) => u.alive && u.role === 'CEM_OP') ?? null;
}

/** Raison pour laquelle aucun module CEM de coût `cost` n'est utilisable, sinon null. */
export function checkCemModule(state: GameState, cost: number): string | null {
  if (state.phase !== 'SALVAGERS' || state.isAnimating || state.placement) {
    return "Les modules CEM s'activent pendant le tour de l'équipe.";
  }
  const op = getCemOperator(state);
  if (!op) return "Aucun Opérateur CEM opérationnel dans l'équipe.";
  if (state.cemUsed) return 'Un seul module CEM par tour.';
  if ((op.cem ?? 0) < cost) return `${cost} Énergie CEM requise (${op.cem ?? 0} restante).`;
  return null;
}

function spendCem(state: GameState, cost: number): GameState {
  const op = getCemOperator(state)!;
  return {
    ...state,
    commandPhase: false,
    cpRerollAvailable: false,
    cemUsed: true,
    targetMode: null,
    salvagers: state.salvagers.map((u) => (u.id === op.id ? { ...u, cem: (u.cem ?? 0) - cost } : u)),
  };
}

export function cemAnalyze(state: GameState): ActionResult {
  const reason = checkCemModule(state, RULES.cem.analyze);
  if (reason) return ok(state, [], reason);
  if (state.cpSpent <= 0) return ok(state, [], 'Aucun Point de Commandement dépensé à récupérer.');
  let next = spendCem(state, RULES.cem.analyze);
  next = { ...next, cp: next.cp + 1, cpSpent: next.cpSpent - 1 };
  next = appendLog(next, `📡 ${getCemOperator(state)!.name} : Analyse Lidar — 1 PC récupéré.`, 'tactic');
  return ok(next, ['CEM']);
}

const CEM_COST = {
  CEM_BARRIER: RULES.cem.barrier,
  CEM_SURGE: RULES.cem.surge,
  CEM_SURGE_SECTION: RULES.cem.surge,
} as const;

export function cemSelectTarget(
  state: GameState,
  mode: 'CEM_BARRIER' | 'CEM_SURGE' | 'CEM_SURGE_SECTION',
): ActionResult {
  if (state.targetMode === mode) return ok({ ...state, targetMode: null });
  const reason = checkCemModule(state, CEM_COST[mode]);
  if (reason) return ok(state, [], reason);
  const hint =
    mode === 'CEM_BARRIER'
      ? `🛡 Touchez une case vide à ${RULES.cem.barrierRange} cases au plus de l'Opérateur CEM.`
      : mode === 'CEM_SURGE'
        ? `⚡ Touchez un Sporulé ou un Écho à ${RULES.cem.surgeRange} cases au plus (2+).`
        : `⚡ Touchez une case à ${RULES.cem.surgeRange} cases au plus : toute sa section est électrisée (4+).`;
  return ok({ ...state, targetMode: mode }, [], hint, 'info');
}

function cemApply(state: GameState, x: number, y: number, deps: EngineDeps): ActionResult {
  const mode = state.targetMode as 'CEM_BARRIER' | 'CEM_SURGE' | 'CEM_SURGE_SECTION';
  const reason = checkCemModule(state, CEM_COST[mode]);
  if (reason) return ok({ ...state, targetMode: null }, [], reason);
  const op = getCemOperator(state)!;
  const dist = chebyshev(op.x, op.y, x, y);

  if (mode === 'CEM_BARRIER') {
    if (dist > RULES.cem.barrierRange) return ok(state, [], `Hors de portée (max ${RULES.cem.barrierRange} cases).`);
    if (!isWalkableTile(state, x, y) || isOccupied(state, x, y)) {
      return ok(state, [], 'La Barrière CEM doit être déployée sur une case vide.');
    }
    let next = spendCem(state, RULES.cem.barrier);
    next = { ...next, barrierTiles: { ...next.barrierTiles, [`${x},${y}`]: true } };
    next = appendLog(next, `🛡 ${op.name} érige une Barrière CEM jusqu'à la fin du tour.`, 'tactic');
    return finishAction(state, next, ['CEM']);
  }

  if (dist > RULES.cem.surgeRange) return ok(state, [], `Hors de portée (max ${RULES.cem.surgeRange} cases).`);
  const whole = mode === 'CEM_SURGE_SECTION';
  if (!whole) {
    const hasTarget =
      state.spored.some((s) => s.alive && s.x === x && s.y === y) ||
      state.blips.some((b) => b.alive && b.x === x && b.y === y);
    if (!hasTarget) return ok(state, [], 'Choisissez un Sporulé ou un Écho.');
  } else if (state.grid[y]?.[x] === 0 || state.grid[y]?.[x] === undefined) {
    return ok(state, [], 'Choisissez une case de la section visée.');
  }
  const res = resolveCemSurge(spendCem(state, RULES.cem.surge), op.id, x, y, whole, deps);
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
  | { kind: 'CEM' }
  | { kind: 'TORCH'; salvagerId: string }
  | { kind: 'SELECT'; salvagerId: string }
  | { kind: 'MELEE'; salvagerId: string; sporedId: string }
  | { kind: 'SHOOT'; salvagerId: string; sporedId: string }
  | { kind: 'DOOR'; doorKey: string }
  | { kind: 'MOVE'; moveType: MoveType }
  | { kind: 'MOVE_PATH'; x: number; y: number };

export function resolveClickIntent(state: GameState, x: number, y: number): ClickIntent {
  if (!inBounds(state, x, y)) return { kind: 'NONE' };
  if (state.placement) {
    return state.placement.candidates.some((c) => c.x === x && c.y === y)
      ? { kind: 'PLACE' }
      : { kind: 'NONE' };
  }
  if (state.targetMode && state.targetMode !== 'TORCH' && state.phase === 'SALVAGERS') {
    return { kind: 'CEM' };
  }
  if (!canSalvagerAct(state)) return { kind: 'NONE' };

  const sel = getSelectedSalvager(state);
  if (!sel) return { kind: 'NONE' };

  if (state.targetMode === 'TORCH') return { kind: 'TORCH', salvagerId: sel.id };

  const clickedSalvager = state.salvagers.find((u) => u.alive && u.x === x && u.y === y);
  if (clickedSalvager) return { kind: 'SELECT', salvagerId: clickedSalvager.id };

  const isFront = isDirectlyInFront(state, sel.x, sel.y, sel.dir, x, y);

  const clickedSpored = state.spored.find((s) => s.alive && s.x === x && s.y === y);
  if (clickedSpored) {
    if (isFront && !isDoorClosedBetween(state, sel.x, sel.y, x, y)) {
      return { kind: 'MELEE', salvagerId: sel.id, sporedId: clickedSpored.id };
    }
    const weapon = getRangedWeapon(sel);
    if (
      isDirectWeapon(weapon) &&
      !sel.jammed &&
      !(weaponHasLimitedAmmo(weapon) && sel.ammo <= 0) &&
      getSpendableAp(state, sel) >= getActionCost('SHOOT') &&
      hasLineOfSight(state, sel.x, sel.y, sel.dir, x, y, targetRangeAgainst(clickedSpored, weaponRange(weapon)))
    ) {
      return { kind: 'SHOOT', salvagerId: sel.id, sporedId: clickedSpored.id };
    }
  }

  const moveOpt = getSalvagerMoveOptions(state, sel).find((o) => o.x === x && o.y === y);
  if (moveOpt) return { kind: 'MOVE', moveType: moveOpt.type };

  if (planSalvagerMove(state, sel, x, y).possible) {
    return { kind: 'MOVE_PATH', x, y };
  }

  const frontDoor = getDoorBetween(state, sel.x, sel.y, x, y);
  if (frontDoor && isFront && !frontDoor.open) {
    return { kind: 'DOOR', doorKey: getEdgeKey(sel.x, sel.y, x, y) };
  }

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
      return placeSpored(state, x, y);
    case 'CEM':
      return cemApply(state, x, y, deps);
    case 'TORCH':
      return salvagerTorch(state, x, y, deps);
    case 'SELECT':
      return ok({ ...state, selectedSalvagerId: intent.salvagerId });
    case 'MELEE':
      return salvagerMelee({ ...state, selectedSalvagerId: intent.salvagerId }, intent.sporedId, deps);
    case 'SHOOT':
      return salvagerShoot({ ...state, selectedSalvagerId: intent.salvagerId }, intent.sporedId, deps);
    case 'DOOR':
      return salvagerToggleDoor(state, intent.doorKey);
    case 'MOVE':
      return salvagerMove(state, intent.moveType, deps);
    case 'MOVE_PATH':
      return salvagerMoveToTile(state, intent.x, intent.y, deps);
  }
}

// ---------------------------------------------------------------------------
// Commandement, réactions, placement, fin de tour
// ---------------------------------------------------------------------------

export function confirmCommandPoints(state: GameState): ActionResult {
  if (state.phase !== 'SALVAGERS' || !state.commandPhase) return ok(state);
  return ok({ ...state, commandPhase: false, timeLeft: state.turnTimeLimit });
}

export function rerollCp(state: GameState): ActionResult {
  if (!state.salvagers.some((m) => m.alive && m.role === 'FOREMAN')) {
    return ok(state, [], "Seul un Chef d'équipe en vie peut relancer les PC.");
  }
  if (state.phase !== 'SALVAGERS' || !state.cpRerollAvailable) {
    return ok(state, [], 'La relance se décide avant la première action du tour.');
  }
  return ok(rerollCommandPoints(state), ['PING']);
}

export function placeSpored(state: GameState, x: number, y: number): ActionResult {
  const placed = placePendingSpored(state, x, y);
  if (!placed) return ok(state, [], 'Choisissez une case en surbrillance, adjacente à l’écho.');
  if (placed.placement) return ok(placed, ['STEP']);
  return finishAction(state, placed, ['STEP']);
}

export function autoPlace(state: GameState): ActionResult {
  if (!state.placement) return ok(state);
  return finishAction(state, autoPlaceSpored(state), ['STEP']);
}

export function endSalvagerTurn(state: GameState): ActionResult {
  if (state.phase !== 'SALVAGERS' || state.isAnimating) return ok(state);
  if (state.placement) return ok(state, [], 'Placez d’abord les Sporulés révélés.');
  return ok(initAiTurn(state));
}

function expireTurnTimer(state: GameState): ActionResult {
  let next = appendLog({ ...state, timeLeft: 0 }, '⏱ Temps écoulé — Phase Sporulée !', 'danger');
  next = initAiTurn(next);
  return ok(next, [], '⏱ Chrono écoulé ! Fin automatique du tour de l’équipe.', 'info');
}

export function tickTimer(state: GameState): ActionResult {
  if (state.phase !== 'SALVAGERS' || !state.timerEnabled || state.placement) {
    return ok(state);
  }
  const timeLeft = state.timeLeft - 1;
  if (timeLeft <= 0) {
    return expireTurnTimer(state);
  }
  return ok({ ...state, timeLeft });
}

export function abandonMission(state: GameState): ActionResult {
  if (!state.started || state.phase === 'GAMEOVER' || state.phase === 'MENU') return ok(state);
  const logged = appendLog(state, '🏳️ Contrat rompu sur ordre de l’équipe.', 'danger');
  return ok(
    triggerGameOver(
      logged,
      false,
      "Contrat rompu : l'équipe de salvage a évacué l'épave en urgence.",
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
        action.customArmors,
        action.customAffinities,
      );
    case 'APPLY_SALVAGER_NAMES':
      return applySalvagerNames(state, action.namesByCode);
    case 'SELECT_SALVAGER':
      return selectSalvager(state, action.salvagerId);
    case 'MOVE_SALVAGER':
      return salvagerMove(state, action.moveType, deps);
    case 'MOVE_TO_TILE':
      return salvagerMoveToTile(state, action.x, action.y, deps);
    case 'TURN_SALVAGER':
      return salvagerTurn(state, action.deltaDir);
    case 'TOGGLE_DOOR':
      return salvagerToggleDoor(state, action.doorKey);
    case 'WELD_DOOR':
      return salvagerWeldDoor(state, action.doorKey);
    case 'SHOOT_DOOR':
      return salvagerShootDoor(state, action.doorKey, deps);
    case 'OVERWATCH':
      return salvagerOverwatch(state);
    case 'GUARD':
      return salvagerGuard(state);
    case 'UNJAM':
      return salvagerUnjam(state);
    case 'RELOAD':
      return salvagerReload(state);
    case 'RECHARGE_ENERGY':
      return salvagerRechargeEnergy(state);
    case 'ATTACK_DOOR':
      return salvagerAttackDoor(state, deps);
    case 'GIVE_ITEM':
      return salvagerGiveItem(state);
    case 'PICKUP_LOOT':
      return salvagerPickupLoot(state, action.lootId);
    case 'SEAL_SPAWN':
      return salvagerSealSpawn(state, action.entryPos);
    case 'SPEND_CP':
      return spendCommandPoint(state);
    case 'FIRE_BUTTON':
      return salvagerFireButton(state, deps);
    case 'SHOOT_BUTTON':
      return salvagerShootButton(state, deps);
    case 'SHOOT_AND_MOVE':
      return salvagerShootAndMove(state, deps);
    case 'MELEE_BUTTON':
      return salvagerMeleeButton(state, deps);
    case 'CANVAS_CLICK':
      return handleCanvasClick(state, action.x, action.y, deps);
    case 'END_SALVAGER_TURN':
      return endSalvagerTurn(state);
    case 'TICK_TIMER':
      return tickTimer(state);
    case 'EXPIRE_TIMER':
      if (state.phase !== 'SALVAGERS' || !state.timerEnabled || state.placement) {
        return ok(state);
      }
      return expireTurnTimer(state);
    case 'CONFIRM_CP':
      return confirmCommandPoints(state);
    case 'REROLL_CP':
      return rerollCp(state);
    case 'CEM_ANALYZE':
      return cemAnalyze(state);
    case 'CEM_TARGET':
      return cemSelectTarget(state, action.mode);
    case 'REACTION_PASS':
      if (!state.reaction) return ok(state);
      if (state.reaction.stage === 'UNJAM') return ok({ ...state, reaction: null });
      return ok(state.reaction.stage === 'CP' ? endCpReaction(state) : confirmOverwatchShooters(state));
    case 'REACTION_UNJAM':
      return acceptReactionUnjam(state);
    case 'REACTION_TOGGLE_SHOOTER':
      return ok(toggleOverwatchShooter(state, action.salvagerId));
    case 'REACTION_CONFIRM_SHOOTERS':
      return ok(confirmOverwatchShooters(state));
    case 'SET_REACTIONS_ENABLED':
      return ok(
        { ...state, reactionsEnabled: action.enabled },
        [],
        action.enabled ? '⚡ Fenêtres de réaction activées.' : '⚡ Réactions automatiques (aucune pause).',
        'info',
      );
    case 'PLACE_SPORED':
      return placeSpored(state, action.x, action.y);
    case 'AUTO_PLACE_SPORED':
      return autoPlace(state);
    case 'TOGGLE_ENEMY_RANGE': {
      const showEnemyRange = !state.showEnemyRange;
      return ok(
        { ...state, showEnemyRange },
        [],
        showEnemyRange ? '📡 Portées fongiques affichées.' : '📡 Portées fongiques masquées.',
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
  /** Événements de jeu (tirs, mêlées, pertes) émis par l'action, retirés de l'état. */
  events: GameEvent[];
}

export interface AppliedAiStepResult extends AiStepResult {
  fx: FxEvent[];
  events: GameEvent[];
}

/**
 * Exécute `fn` avec un PRNG tiré de `state.rngState`, réinjecte l'état final du PRNG
 * et sort les événements visuels (`fx`) de l'état. Si rien n'a changé de ce côté,
 * l'état résultat est renvoyé tel quel (préserve l'identité référentielle des no-op).
 */
function withGameRng<R extends { state: GameState; sounds?: SoundId[] }>(
  state: GameState,
  fn: (deps: Required<EngineDeps>) => R,
): R & { fx: FxEvent[]; events: GameEvent[] } {
  const stream = createRngStream(state.rngState);
  const res = fn({ rng: stream.next });
  const rngState = stream.getState();
  const fx = res.state.fx;
  const events = res.state.events ?? [];
  const victoryScreech =
    state.phase !== 'GAMEOVER' &&
    res.state.phase === 'GAMEOVER' &&
    res.state.gameOver?.victory === true &&
    res.sounds &&
    !res.sounds.includes('SCREECH');
  const sounds = victoryScreech && res.sounds ? [...res.sounds, 'SCREECH' as SoundId] : res.sounds;

  if (rngState === res.state.rngState && fx.length === 0 && !res.state.events && !victoryScreech) {
    return { ...res, fx, events };
  }
  const { events: _events, ...withoutEvents } = res.state;
  void _events;
  return {
    ...res,
    ...(sounds ? { sounds } : {}),
    fx,
    events,
    state: { ...withoutEvents, rngState, fx: [] },
  };
}

/**
 * Point d'entrée pur pour la couche UI : aucun appel à `Math.random` ni `Date.now`.
 * Les dés viennent de `state.rngState` (réensemencé par `action.seed` au lancement
 * d'un contrat) ; les effets visuels sont renvoyés à part, à horodater par l'appelant.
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
