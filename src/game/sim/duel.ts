/**
 * Banc de duel en couloir droit (outil d'administration).
 *
 * Pur, déterministe et isolé du jeu normal : génère une arène-couloir étanche,
 * place un Ferrailleur (ou jusqu'à 3 en appel direct) face à l'une des 6 monstruosités
 * du catalogue à une distance exacte (1..12) et applique la politique d'Alerte du banc
 * (Alerte si > 2 cases, sinon tir et combat rapproché sans Alerte).
 */
import { checkSalvagerAction } from '../actions';
import { getSalvagerMaxAp } from '../armors';
import { chebyshev } from '../board';
import { appendEvent } from '../combat';
import { createInitialSalvagerD100State, createInitialSporedD100State } from '../d100';
import { enemyCompositionOf, enemyStatId, getSporedMaxAp } from '../enemyProfile';
import { applyGameAction, createInitialState } from '../engine';
import {
  SALVAGER_AI_PROFILES,
  chooseReaction,
  chooseSalvagerAction,
  playSporedPhase,
  type SalvagerAiPolicy,
} from '../salvagerAi';
import { sanitizeDuelModifiers, type DuelUnitModifier } from './duelModifiers';
import type {
  ArmorId,
  Direction,
  GameAction,
  GameEvent,
  GameState,
  LoadoutId,
  MissionDef,
  Salvager,
  Spored,
  TileType,
} from '../types';
import type { MatchOutcome } from './runMatch';

export const DUEL_MONSTROSITY_IDS = [
  'spored',
  'spored_grappler',
  'spored_creeper',
  'spored_creeper_veiled',
  'spored_brute',
  'mycelium_mother',
] as const;

export type DuelMonstrosityId = (typeof DUEL_MONSTROSITY_IDS)[number];

export const DUEL_MIN_DISTANCE = 1;
export const DUEL_MAX_DISTANCE = 12;
export const DUEL_MIN_ATTACKERS = 1;
export const DUEL_MAX_ATTACKERS = 3;
export const DUEL_DEFAULT_ATTACKERS = 1;
export const DUEL_MIN_MONSTERS = 1;
export const DUEL_MAX_MONSTERS = 6;
export const DUEL_DEFAULT_MONSTERS = 1;

export interface DuelMissionConfig {
  /** Distance de Tchebychev (1..12) entre l'assaillant de tête et la monstruosité de tête. */
  distance: number;
  /** Nombre de Ferrailleurs alignés en file indienne (1..3, défaut 1). */
  attackerCount?: number;
  /** Nombre de monstruosités présentes simultanément (1..6, défaut 1). */
  monsterCount?: number;
  /** Preset fongique affronté. */
  monstrosity: DuelMonstrosityId;
  /** Dotations par emplacement (L/Z/G). */
  squad?: Partial<Record<string, LoadoutId>>;
  /** Armures par emplacement (L/Z/G). */
  squadArmors?: Partial<Record<string, ArmorId>>;
}

export interface DuelConfig extends DuelMissionConfig {
  /** Graine déterministe de la rencontre. */
  seed: number;
  /** Garde-fou de tours (défaut 40). */
  turnLimit?: number;
  /** Politique de base utilisée à ≤ 2 cases et en réaction (défaut : prudent). */
  policy?: SalvagerAiPolicy;
  /** Modificateurs de statistiques appliqués au camp Ferrailleur. */
  salvagerModifiers?: readonly DuelUnitModifier[];
  /** Modificateurs de statistiques appliqués au camp Sporulé. */
  sporedModifiers?: readonly DuelUnitModifier[];
}

export interface DuelResult {
  monstrosity: DuelMonstrosityId;
  distance: number;
  monsterCount: number;
  seed: number;
  outcome: MatchOutcome;
  winner: 'SALVAGERS' | 'MONSTROSITY' | 'NONE';
  turns: number;
  salvagersLost: number;
  salvagersTotal: number;
  monstrosityLost: number;
  monstrosityTotal: number;
  salvagerHpRemaining: number;
  salvagerHpMax: number;
  monstrosityHpRemaining: number;
  monstrosityHpMax: number;
  shots: number;
  overwatchShots: number;
  overwatchEntered: number;
  meleeFights: number;
  kills: number;
  endMessage: string;
}

const DEFAULT_POLICY = SALVAGER_AI_PROFILES.prudent;

function validateDuelMissionConfig(config: DuelMissionConfig): {
  distance: number;
  attackerCount: number;
  monsterCount: number;
  monstrosity: DuelMonstrosityId;
} {
  const { distance, monstrosity } = config;
  const attackerCount = config.attackerCount ?? DUEL_DEFAULT_ATTACKERS;
  const monsterCount = config.monsterCount ?? DUEL_DEFAULT_MONSTERS;
  if (!Number.isInteger(distance) || distance < DUEL_MIN_DISTANCE || distance > DUEL_MAX_DISTANCE) {
    throw new Error(
      `Distance de duel invalide (${distance}) : attendue entre ${DUEL_MIN_DISTANCE} et ${DUEL_MAX_DISTANCE}.`,
    );
  }
  if (
    !Number.isInteger(attackerCount) ||
    attackerCount < DUEL_MIN_ATTACKERS ||
    attackerCount > DUEL_MAX_ATTACKERS
  ) {
    throw new Error(
      `Nombre d'assaillants invalide (${attackerCount}) : attendu entre ${DUEL_MIN_ATTACKERS} et ${DUEL_MAX_ATTACKERS}.`,
    );
  }
  if (
    !Number.isInteger(monsterCount) ||
    monsterCount < DUEL_MIN_MONSTERS ||
    monsterCount > DUEL_MAX_MONSTERS
  ) {
    throw new Error(
      `Nombre de monstres invalide (${monsterCount}) : attendu entre ${DUEL_MIN_MONSTERS} et ${DUEL_MAX_MONSTERS}.`,
    );
  }
  if (!DUEL_MONSTROSITY_IDS.includes(monstrosity)) {
    throw new Error(`Monstruosité inconnue pour le duel : ${String(monstrosity)}.`);
  }
  return { distance, attackerCount, monsterCount, monstrosity };
}

/**
 * Construit une mission-couloir rectiligne et étanche de largeur 1 case.
 * Les Ferrailleurs sont placés en file indienne de `x = attackerCount` (tête) à `x = 1`,
 * face à l'Est ; les `monsterCount` monstruosités sont placées de `x = attackerCount + distance`
 * à `x = attackerCount + distance + monsterCount - 1`, face à l'Ouest.
 */
export function buildDuelMission(config: DuelMissionConfig): MissionDef {
  const { distance, attackerCount, monsterCount, monstrosity } = validateDuelMissionConfig(config);
  const corridorLength = attackerCount + distance + (monsterCount - 1);
  const cols = corridorLength + 2;
  const wallRow = (): TileType[] => Array.from({ length: cols }, () => 0 as TileType);
  const corridorRow: TileType[] = [
    0,
    ...Array.from({ length: corridorLength }, () => 1 as TileType),
    0,
  ];
  const map: TileType[][] = [wallRow(), corridorRow, wallRow()];

  const salvagers = Array.from({ length: attackerCount }, (_, i) => ({
    x: attackerCount - i,
    y: 1,
    dir: 1 as Direction,
  }));

  return {
    id: `duel_${monstrosity}_d${distance}_k${attackerCount}_m${monsterCount}`,
    code: 'DUEL',
    title: `Duel en couloir · ${monstrosity}`,
    shortObj:
      monsterCount > 1
        ? `Éliminer ${monsterCount} monstruosités en face-à-face`
        : 'Éliminer la monstruosité en face-à-face',
    desc: `Arène droite de ${corridorLength} cases, distance initiale ${distance}, ${monsterCount} ennemi(s).`,
    winType: 'KILL_COUNT',
    winTarget: monsterCount,
    blackBoxPos: null,
    map,
    doors: [],
    wideDoors: [],
    salvagers,
    initialBlips: [],
    noLoot: true,
    generator: 'editor',
    ...(config.squad ? { squad: { ...config.squad } } : {}),
    ...(config.squadArmors ? { squadArmors: { ...config.squadArmors } } : {}),
  };
}

/** Initialise l'état complet d'un duel avec les deux camps placés à distance exacte. */
export function createDuelInitialState(config: DuelConfig): {
  state: GameState;
  events: GameEvent[];
} {
  const { distance, attackerCount, monsterCount, monstrosity } = validateDuelMissionConfig(config);
  const salvagerMods = sanitizeDuelModifiers(config.salvagerModifiers);
  const sporedMods = sanitizeDuelModifiers(config.sporedModifiers);
  const mission = buildDuelMission(config);
  const startRes = applyGameAction(createInitialState(0, mission, config.seed), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission,
    timerEnabled: false,
    seed: config.seed,
  });

  let state = startRes.state;
  if (attackerCount < state.salvagers.length) {
    const trimmed = state.salvagers.slice(0, attackerCount);
    state = {
      ...state,
      salvagers: trimmed,
      selectedSalvagerId: trimmed[0]?.id ?? state.selectedSalvagerId,
    };
  }
  if (salvagerMods.length > 0) {
    state = {
      ...state,
      salvagers: state.salvagers.map((s) => {
        const withMods: Salvager = { ...s, duelModifiers: salvagerMods };
        return {
          ...withMods,
          ap: getSalvagerMaxAp(withMods),
          d100: createInitialSalvagerD100State(withMods),
        };
      }),
    };
  }

  const composition = enemyCompositionOf(monstrosity);
  let nextEntityId = state.nextEntityId;
  const spawnedEnemies: Spored[] = [];
  for (let i = 0; i < monsterCount; i++) {
    const enemyX = attackerCount + distance + i;
    const enemyY = 1;
    const baseSpec = {
      composition,
      ...(sporedMods.length > 0 ? { duelModifiers: sporedMods } : {}),
    };
    const enemy: Spored = {
      id: `s${nextEntityId++}`,
      x: enemyX,
      y: enemyY,
      spawnOrigin: { x: enemyX, y: enemyY },
      dir: 3,
      ap: getSporedMaxAp(baseSpec),
      actedThisTurn: false,
      alive: true,
      composition,
      ...(sporedMods.length > 0 ? { duelModifiers: sporedMods } : {}),
      d100: createInitialSporedD100State(baseSpec),
    };
    spawnedEnemies.push(enemy);
  }

  state = {
    ...state,
    spored: [...state.spored, ...spawnedEnemies],
    nextEntityId,
  };
  for (const enemy of spawnedEnemies) {
    state = appendEvent(state, { kind: 'ENEMY_SPAWN', enemy: enemyStatId(enemy) });
  }

  return { state, events: [...startRes.events] };
}

function turnDelta(from: Direction, to: Direction): 1 | -1 {
  return (to - from + 4) % 4 === 3 ? -1 : 1;
}

function directionToward(from: { x: number; y: number }, to: { x: number; y: number }): Direction {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 1 : 3;
  return dy >= 0 ? 2 : 0;
}

function withSelection(state: GameState, m: Salvager, action: GameAction): GameAction {
  if (state.selectedSalvagerId !== m.id) {
    return { type: 'SELECT_SALVAGER', salvagerId: m.id };
  }
  return action;
}

function minDistanceToEnemies(m: Salvager, enemies: readonly Spored[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const e of enemies) {
    const d = chebyshev(m.x, m.y, e.x, e.y);
    if (d < best) best = d;
  }
  return best;
}

function nearestEnemy(m: Salvager, enemies: readonly Spored[]): Spored {
  let best = enemies[0];
  let bestD = chebyshev(m.x, m.y, best.x, best.y);
  for (let i = 1; i < enemies.length; i++) {
    const d = chebyshev(m.x, m.y, enemies[i].x, enemies[i].y);
    if (d < bestD) {
      best = enemies[i];
      bestD = d;
    }
  }
  return best;
}

function chooseFarSalvagerAction(
  state: GameState,
  m: Salvager,
  enemies: readonly Spored[],
): GameAction | null {
  if (m.overwatch) return null;
  if (m.jammed && checkSalvagerAction(state, m, 'UNJAM').ok) {
    return withSelection(state, m, { type: 'UNJAM' });
  }
  const wantDir = directionToward(m, nearestEnemy(m, enemies));
  if (m.dir !== wantDir && checkSalvagerAction(state, m, 'TURN').ok) {
    return withSelection(state, m, { type: 'TURN_SALVAGER', deltaDir: turnDelta(m.dir, wantDir) });
  }
  if (checkSalvagerAction(state, m, 'RELOAD').ok) {
    return withSelection(state, m, { type: 'RELOAD' });
  }
  if (checkSalvagerAction(state, m, 'OVERWATCH').ok) {
    return withSelection(state, m, { type: 'OVERWATCH' });
  }
  if (!m.guard && checkSalvagerAction(state, m, 'GUARD').ok) {
    return withSelection(state, m, { type: 'GUARD' });
  }
  return null;
}

/**
 * Adaptateur de politique d'IA du banc de duel :
 * - si l'ennemi est à plus de 2 cases du Ferrailleur, celui-ci passe toujours en Alerte ;
 * - à 2 cases ou moins, il utilise ses options de tir et de mêlée sans jamais passer en Alerte.
 */
export function chooseDuelSalvagerAction(
  state: GameState,
  basePolicy: SalvagerAiPolicy = DEFAULT_POLICY,
): GameAction | null {
  if (state.gameOver || state.phase === 'GAMEOVER') return null;
  if (state.phase === 'SPORED') return chooseReaction(state, basePolicy);
  if (state.phase !== 'SALVAGERS') return null;
  if (state.placement) return { type: 'AUTO_PLACE_SPORED' };
  if (state.isAnimating) return null;

  if (state.targetMode) return chooseSalvagerAction(state, basePolicy);
  if (state.commandPhase) return { type: 'CONFIRM_CP' };
  if (
    state.cpRerollAvailable &&
    state.cp <= basePolicy.rerollCpAtOrBelow &&
    state.salvagers.some((m) => m.alive && m.role === 'FOREMAN')
  ) {
    return { type: 'REROLL_CP' };
  }

  const enemies = state.spored.filter((s) => s.alive);
  if (enemies.length === 0) return chooseSalvagerAction(state, basePolicy);

  // 1. Si le Ferrailleur actif est à > 2 cases, il applique exclusivement la règle d'Alerte.
  const active = state.salvagers.find((m) => m.alive && m.activation === 'ACTIVE');
  if (active && minDistanceToEnemies(active, enemies) > 2) {
    const farAct = chooseFarSalvagerAction(state, active, enemies);
    if (farAct) return farAct;
  }

  // 2. Déléguer les unités à ≤ 2 cases à l'IA standard, en leur interdisant l'Alerte
  //    et en masquant les unités à > 2 cases comme déjà terminées.
  const maskedState: GameState = {
    ...state,
    salvagers: state.salvagers.map((m) => {
      if (!m.alive) return m;
      const dist = minDistanceToEnemies(m, enemies);
      if (dist <= 2) return { ...m, overwatch: true };
      return { ...m, activation: 'DONE', ap: 0 };
    }),
  };

  const closeAction = chooseSalvagerAction(maskedState, basePolicy);
  if (closeAction && closeAction.type !== 'END_SALVAGER_TURN' && closeAction.type !== 'OVERWATCH') {
    return closeAction;
  }

  // 3. Traiter les Ferrailleurs à > 2 cases qui n'ont pas encore pris leur Alerte.
  for (const m of state.salvagers) {
    if (!m.alive || m.activation === 'DONE') continue;
    if (minDistanceToEnemies(m, enemies) <= 2) continue;
    const farAct = chooseFarSalvagerAction(state, m, enemies);
    if (farAct) return farAct;
  }

  return { type: 'END_SALVAGER_TURN' };
}

function playDuelSalvagerTurn(
  state: GameState,
  policy: SalvagerAiPolicy,
  maxActions = 300,
): { state: GameState; events: GameEvent[]; overwatchEntered: number } {
  let current = state;
  const events: GameEvent[] = [];
  let overwatchEntered = 0;
  let actions = 0;
  let idle = 0;

  while (current.phase === 'SALVAGERS' && actions < maxActions) {
    const action = chooseDuelSalvagerAction(current, policy);
    if (!action) break;
    const res = applyGameAction(current, action);
    actions++;
    events.push(...res.events);
    if (action.type === 'OVERWATCH' && res.state !== current) {
      overwatchEntered++;
    }
    idle = res.state === current ? idle + 1 : 0;
    current = res.state;
    if (idle >= 3) break;
  }

  if (current.phase === 'SALVAGERS') {
    if (current.placement) current = applyGameAction(current, { type: 'AUTO_PLACE_SPORED' }).state;
    if (current.targetMode) {
      const cancelAction: GameAction =
        current.targetMode === 'TORCH'
          ? { type: 'SHOOT_BUTTON' }
          : { type: 'CEM_TARGET', mode: current.targetMode };
      current = applyGameAction(current, cancelAction).state;
    }
    const res = applyGameAction(current, { type: 'END_SALVAGER_TURN' });
    events.push(...res.events);
    current = res.state;
  }

  return { state: current, events, overwatchEntered };
}

/** Joue un duel complet en couloir et renvoie ses statistiques détaillées. */
export function runDuel(config: DuelConfig): DuelResult {
  const { distance, monsterCount, monstrosity } = validateDuelMissionConfig(config);
  const policy = config.policy ?? DEFAULT_POLICY;
  const turnLimit = config.turnLimit ?? 40;

  const init = createDuelInitialState(config);
  let state = init.state;
  const allEvents: GameEvent[] = [...init.events];
  let overwatchEntered = 0;
  let aborted = false;

  for (let guard = 0; state.phase !== 'GAMEOVER'; guard++) {
    if (state.turn > turnLimit || guard > turnLimit * 4) {
      aborted = true;
      break;
    }
    const before = state;
    if (state.phase === 'SALVAGERS') {
      const turnRes = playDuelSalvagerTurn(state, policy);
      overwatchEntered += turnRes.overwatchEntered;
      allEvents.push(...turnRes.events);
      state = turnRes.state;
    }
    if (state.phase === 'SPORED') {
      const sporedRes = playSporedPhase(state, policy);
      allEvents.push(...sporedRes.events);
      state = sporedRes.state;
    }
    if (state === before) {
      aborted = true;
      break;
    }
  }

  let shots = 0;
  let overwatchShots = 0;
  let meleeFights = 0;
  for (const ev of allEvents) {
    if (ev.kind === 'SHOT') {
      shots++;
      if (ev.overwatch) overwatchShots++;
    } else if (ev.kind === 'AREA_SHOT') {
      shots++;
    } else if (ev.kind === 'MELEE') {
      meleeFights++;
    }
  }

  const outcome: MatchOutcome =
    aborted || !state.gameOver ? 'ABORTED' : state.gameOver.victory ? 'VICTORY' : 'DEFEAT';
  const winner: DuelResult['winner'] =
    outcome === 'VICTORY' ? 'SALVAGERS' : outcome === 'DEFEAT' ? 'MONSTROSITY' : 'NONE';
  const salvagersTotal = state.salvagers.length;
  const salvagersLost = state.salvagers.filter((s) => !s.alive).length;
  const monstrosityTotal = state.spored.length;
  const monstrosityLost = state.spored.filter((s) => !s.alive).length;

  const salvagerHpMax = state.salvagers.reduce((sum, s) => sum + (s.d100?.maxHp ?? 26), 0);
  const salvagerHpRemaining = state.salvagers.reduce(
    (sum, s) => sum + (s.alive ? Math.max(0, Math.min(s.d100?.maxHp ?? 26, s.d100?.hp ?? 0)) : 0),
    0,
  );
  const monstrosityHpMax = state.spored.reduce((sum, e) => sum + (e.d100?.maxHp ?? 28), 0);
  const monstrosityHpRemaining = state.spored.reduce(
    (sum, e) => sum + (e.alive ? Math.max(0, Math.min(e.d100?.maxHp ?? 28, e.d100?.hp ?? 0)) : 0),
    0,
  );

  return {
    monstrosity,
    distance,
    monsterCount,
    seed: config.seed,
    outcome,
    winner,
    turns: state.turn,
    salvagersLost,
    salvagersTotal,
    monstrosityLost,
    monstrosityTotal,
    salvagerHpRemaining,
    salvagerHpMax,
    monstrosityHpRemaining,
    monstrosityHpMax,
    shots,
    overwatchShots,
    overwatchEntered,
    meleeFights,
    kills: state.kills,
    endMessage: state.gameOver?.message ?? (aborted ? 'Duel interrompu (garde-fou)' : ''),
  };
}
