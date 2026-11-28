import {
  NEIGHBOR_OFFSETS,
  chebyshev,
  getEdgeKey,
  isDoorAdjacentToFire,
  isDoorClosedBetween,
  isOccupied,
  isWalkableTile,
} from './board';
import { appendEffect, appendLog, fireBolterAt, resolveCloseAssault, rollD6 } from './combat';
import {
  AI_PATIENCE_TURNS,
  canOverwatchShoot,
  computeMarineDistanceField,
  facingTowardMarines,
  fieldAt,
  isBlipForbiddenTile,
  planBlipMove,
  planStealer,
} from './aiPlanning';
import { canPassBetween, hasLineOfSight, isDirectlyInFront } from './pathfinding';
import { RULES } from './rules';
import { evaluateEndConditions } from './victory';
import type {
  AiStepResult,
  AiTurnState,
  Blip,
  Direction,
  EngineDeps,
  GameState,
  Point,
  ReserveBlip,
  SoundId,
  Stealer,
} from './types';

type LosBoard = Pick<
  GameState,
  'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'marines' | 'stealers' | 'blips'
> &
  Partial<Pick<GameState, 'barrierTiles' | 'ladders'>>;

export function isTileWatchedByMarine(state: LosBoard, tile: Point): boolean {
  return state.marines.some(
    (m) => m.alive && hasLineOfSight(state, m.x, m.y, m.dir, tile.x, tile.y, RULES.bolterRange),
  );
}

export function isBlipSpotted(state: GameState, blip: Blip): boolean {
  return isTileWatchedByMarine(state, blip);
}

// ---------------------------------------------------------------------------
// Pioche de Blips
// ---------------------------------------------------------------------------

/** Pioche complète mélangée (9×1, 4×2, 9×3), plafonnée à `maxBlipSize`. */
export function createBlipDeck(rng: () => number, maxBlipSize: number = RULES.maxBlipSize): number[] {
  const deck: number[] = [];
  for (const [value, count] of Object.entries(RULES.blipDeck)) {
    for (let i = 0; i < count; i++) deck.push(Math.min(Number(value), maxBlipSize));
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** Tire la prochaine valeur de Blip (la pioche est reconstituée quand elle est vide). */
export function drawBlipValue(state: GameState, rng: () => number): { state: GameState; value: number } {
  const maxBlipSize = state.mission.balance?.maxBlipSize ?? RULES.maxBlipSize;
  const deck = state.blipDeck.length > 0 ? [...state.blipDeck] : createBlipDeck(rng, maxBlipSize);
  const value = deck.pop()!;
  return { state: { ...state, blipDeck: deck }, value };
}

// ---------------------------------------------------------------------------
// Conversion des Blips
// ---------------------------------------------------------------------------

/** Cases vides adjacentes (8 directions, sans porte fermée) où placer un Genestealer. */
export function getPlacementCandidates(state: GameState, origin: Point): Point[] {
  const out: Point[] = [];
  for (const [dx, dy] of NEIGHBOR_OFFSETS) {
    const x = origin.x + dx;
    const y = origin.y + dy;
    if (!isWalkableTile(state, x, y) || state.fireTiles[`${x},${y}`] || isOccupied(state, x, y)) continue;
    if (dx !== 0 && dy !== 0 ? !canPassBetween(state, origin.x, origin.y, x, y) : isDoorClosedBetween(state, origin.x, origin.y, x, y)) {
      continue;
    }
    out.push({ x, y });
  }
  return out;
}

function makeStealer(
  state: GameState,
  pos: Point,
  origin: Point,
  dir: Direction,
  canAct: boolean,
  extra: Partial<Stealer> = {},
): { state: GameState; stealer: Stealer } {
  const stealer: Stealer = {
    id: 's' + state.nextEntityId,
    x: pos.x,
    y: pos.y,
    spawnOrigin: { ...origin },
    dir,
    ap: canAct ? RULES.stealerAp : 0,
    actedThisTurn: !canAct,
    alive: true,
    ...extra,
  };
  return {
    state: { ...state, stealers: [...state.stealers, stealer], nextEntityId: state.nextEntityId + 1 },
    stealer,
  };
}

/**
 * Applique le jet de danger lorsqu'un Genestealer pénètre sur une case en feu (tué sur 2+,
 * le Genestealer Alpha étant immunisé).
 */
export function resolveStealerFireStep(
  state: GameState,
  stealerId: string,
  x: number,
  y: number,
  rng: () => number = Math.random,
): { state: GameState; killed: boolean; sounds: SoundId[] } {
  const st = state.stealers.find((s) => s.id === stealerId && s.alive);
  if (!st || !state.fireTiles[`${x},${y}`] || st.broodlord) {
    return { state, killed: false, sounds: [] };
  }
  if (rollD6(rng) >= RULES.dice.flamerKill) {
    let next: GameState = {
      ...state,
      stealers: state.stealers.map((s) => (s.id === stealerId ? { ...s, alive: false } : s)),
      kills: state.kills + 1,
    };
    next = appendLog(next, '🔥 Un Genestealer pénètre dans une case en feu et périt !', 'fire');
    next = evaluateEndConditions(next, { type: 'KILL' });
    return { state: next, killed: true, sounds: ['SCREECH'] };
  }
  return {
    state: appendLog(state, '🔥 Un Genestealer traverse une case en feu indemne [1].', 'fire'),
    killed: false,
    sounds: [],
  };
}

/** Révèle un Blip en Genestealers.
 *  - `chooser = 'GENESTEALER'` (conversion volontaire) : l'IA place les figurines supplémentaires
 *    sur les cases adjacentes hors ligne de vue, au plus près des Terminators ;
 *  - `chooser = 'MARINE'` (conversion involontaire) : le joueur Marine choisit les cases via
 *    `state.placement`, l'IA choisit l'orientation.
 * Le premier Genestealer apparaît sur la case du Blip. Sans place (ou en feu), les
 * excédentaires sont perdus sans compter comme éliminés. Un Blip de valeur 3 peut devenir le
 * Genestealer Alpha (une fois par mission, si la mission l'autorise).
 */
export function convertBlipToStealers(
  state: GameState,
  blipId: string,
  canActThisTurn = true,
  chooser: 'GENESTEALER' | 'MARINE' = 'MARINE',
): { state: GameState; sounds: SoundId[] } {
  const blip = state.blips.find((b) => b.id === blipId && b.alive);
  if (!blip) return { state, sounds: [] };

  let next: GameState = {
    ...state,
    blips: state.blips.map((b) => (b.id === blipId ? { ...b, alive: false } : b)),
  };
  next = appendEffect(next, { type: 'RADAR_PING', x: blip.x, y: blip.y, color: '#c084fc' }, 520);

  if (next.fireTiles[`${blip.x},${blip.y}`]) {
    next = appendLog(next, `🔥 Un écho se révèle dans les flammes : ${blip.count} Genestealer(s) calciné(s).`, 'fire');
    next = { ...next, kills: next.kills + blip.count };
    next = evaluateEndConditions(next, { type: 'KILL' });
    return { state: next, sounds: ['SCREECH'] };
  }

  const field = computeMarineDistanceField(next);
  const faceFor = (p: Point): Direction => facingTowardMarines(next, p, field) ?? blip.dir ?? 2;
  const origin = { x: blip.x, y: blip.y };

  if (blip.count === 3 && next.mission.broodlord && !next.broodlordDeployed) {
    next = makeStealer(next, origin, origin, faceFor(origin), canActThisTurn, { broodlord: true }).state;
    next = { ...next, broodlordDeployed: true };
    next = appendLog(next, '👑 Le Genestealer Alpha surgit de l’écho !', 'alien');
    return { state: next, sounds: ['SCREECH'] };
  }

  next = makeStealer(next, origin, origin, faceFor(origin), canActThisTurn, {
    idleTurns: blip.idleTurns ?? 0,
  }).state;
  let remaining = blip.count - 1;

  if (remaining > 0 && chooser === 'GENESTEALER') {
    const candidates = getPlacementCandidates(next, origin)
      .filter((p) => !isTileWatchedByMarine(next, p))
      .sort((a, b) => fieldAt(field, a.x, a.y) - fieldAt(field, b.x, b.y));
    for (const p of candidates) {
      if (remaining === 0) break;
      next = makeStealer(next, p, origin, faceFor(p), canActThisTurn, {
        idleTurns: blip.idleTurns ?? 0,
      }).state;
      remaining--;
    }
  } else if (remaining > 0) {
    const candidates = getPlacementCandidates(next, origin);
    if (candidates.length > 0) {
      next = {
        ...next,
        placement: { origin, remaining, canAct: canActThisTurn, dir: faceFor(origin), candidates },
      };
      remaining = 0;
    }
  }

  const spawned = next.stealers.length - state.stealers.length;
  next = appendLog(
    next,
    chooser === 'GENESTEALER'
      ? `📡 Révélation volontaire : ${spawned} Genestealer(s) ${canActThisTurn ? 'prêts à agir (6 PA)' : 'déployés'} !`
      : next.placement
        ? `📡 Écho détecté : ${blip.count} Genestealer(s) — placez les ${next.placement.remaining} figurine(s) adjacente(s).`
        : `📡 Écho détecté : ${spawned} Genestealer(s) surgissent !`,
    'alien',
  );
  if (remaining > 0) {
    next = appendLog(next, `🚫 ${remaining} Genestealer(s) perdus faute de place.`, 'alienMuted');
  }
  return { state: next, sounds: ['SCREECH'] };
}

/** Place une figurine du placement en cours sur (x, y). */
export function placePendingStealer(state: GameState, x: number, y: number): GameState | null {
  const p = state.placement;
  if (!p || !p.candidates.some((c) => c.x === x && c.y === y)) return null;
  const field = computeMarineDistanceField(state);
  const dir = facingTowardMarines(state, { x, y }, field) ?? p.dir;
  let next = makeStealer({ ...state, placement: null }, { x, y }, p.origin, dir, p.canAct).state;
  const remaining = p.remaining - 1;
  const candidates = getPlacementCandidates(next, p.origin);
  if (remaining > 0 && candidates.length > 0) {
    next = { ...next, placement: { ...p, remaining, candidates } };
  } else if (remaining > 0) {
    next = appendLog(next, `🚫 ${remaining} Genestealer(s) perdus faute de place.`, 'alienMuted');
  }
  return next;
}

/**
 * Placement automatique pour le joueur Marine : cases les plus exposées aux Terminators
 * (vues par le plus de Marines), puis les plus éloignées d'eux.
 */
export function autoPlaceStealers(state: GameState): GameState {
  let next = state;
  while (next.placement) {
    const scored = next.placement.candidates.map((c) => ({
      c,
      watchers: next.marines.filter(
        (m) => m.alive && hasLineOfSight(next, m.x, m.y, m.dir, c.x, c.y, RULES.bolterRange),
      ).length,
      dist: Math.min(...next.marines.filter((m) => m.alive).map((m) => chebyshev(m.x, m.y, c.x, c.y))),
    }));
    scored.sort((a, b) => b.watchers - a.watchers || b.dist - a.dist || a.c.y - b.c.y || a.c.x - b.c.x);
    const placed = placePendingStealer(next, scored[0].c.x, scored[0].c.y);
    if (!placed) break;
    next = placed;
  }
  return next;
}

/** Le Blip n'a pas encore agi pendant ce tour Genestealer (ses figurines héritent de 6 PA). */
function blipCanStillAct(ai: AiTurnState | null, blipId: string): boolean {
  if (!ai) return true;
  if (ai.activeBlipId === blipId) return !ai.activeHasActed;
  return ai.blipQueue.includes(blipId);
}

/** Conversion involontaire de tout Blip entré dans la ligne de vue d'un Terminator. */
export function checkMarineRevealBlips(state: GameState): { state: GameState; sounds: SoundId[] } {
  let current = state;
  const sounds: SoundId[] = [];
  for (const blip of state.blips) {
    if (current.placement) break;
    const liveBlip = current.blips.find((b) => b.id === blip.id && b.alive);
    if (!liveBlip || !isBlipSpotted(current, liveBlip)) continue;
    const res = convertBlipToStealers(current, liveBlip.id, blipCanStillAct(current.ai, liveBlip.id), 'MARINE');
    current = res.state;
    if (current.ai?.activeBlipId === liveBlip.id) {
      current = { ...current, ai: { ...current.ai, activeBlipId: null, activeBlipAp: 0 } };
    }
    sounds.push(...res.sounds);
  }
  return { state: current, sounds };
}

// ---------------------------------------------------------------------------
// Tours
// ---------------------------------------------------------------------------

function getEligibleOverwatchMarines(state: GameState, stealer: Stealer): string[] {
  return state.marines
    .filter(
      (m) =>
        m.alive &&
        canOverwatchShoot(m) &&
        hasLineOfSight(state, m.x, m.y, m.dir, stealer.x, stealer.y, RULES.overwatchRange),
    )
    .map((m) => m.id);
}

/** Tirage des Points de Commandement et remise à zéro des Terminators (Phase de Commandement). */
export function beginMarineTurnCore(
  state: GameState,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const cpBonus = state.mission.balance?.cpBonus ?? 0;
  const cp = Math.min(RULES.maxCommandPoints, rollD6(rng) + cpBonus);
  const sergeantAlive = state.marines.some((m) => m.alive && m.role === 'SERGEANT');

  let next: GameState = {
    ...state,
    phase: 'MARINES',
    isAnimating: false,
    targetMode: null,
    cp: cp,
    cpDrawn: cp,
    cpSpent: 0,
    commandPhase: false,
    cpRerollAvailable: sergeantAlive,
    psychicUsed: false,
    timeLeft: state.turnTimeLimit,
    ai: null,
    reaction: null,
    marines: state.marines.map((m) =>
      m.alive
        ? {
            ...m,
            ap: RULES.marineAp,
            activation: 'FRESH' as const,
            overwatch: false,
            guard: false,
            jammed: false,
            sustainedTarget: null,
          }
        : m,
    ),
  };

  next = appendLog(
    next,
    `Tour ${next.turn} — Commandement : ${cp} PC${sergeantAlive ? ' (le Sergent peut faire retirer)' : ''}.`,
    'turn',
  );
  return checkMarineRevealBlips(next);
}

/** Retire les PC (option Sergent) : le second tirage est obligatoirement conservé. */
export function rerollCommandPoints(state: GameState, deps: EngineDeps = {}): GameState {
  const rng = deps.rng ?? Math.random;
  const cpBonus = state.mission.balance?.cpBonus ?? 0;
  const cp = Math.min(RULES.maxCommandPoints, rollD6(rng) + cpBonus);
  const next: GameState = {
    ...state,
    cp,
    cpDrawn: cp,
    commandPhase: false,
    cpRerollAvailable: false,
    timeLeft: state.turnTimeLimit,
  };
  return appendLog(next, `Le Sergent fait retirer les ordres : ${cp} PC (définitif).`, 'command');
}

export function initAiTurn(state: GameState): GameState {
  return {
    ...state,
    phase: 'STEALERS',
    isAnimating: true,
    targetMode: null,
    commandPhase: false,
    reaction: null,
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
function sortByDistance(state: GameState, units: (Point & { id: string })[]): string[] {
  const field = computeMarineDistanceField(state);
  return [...units]
    .sort((a, b) => fieldAt(field, a.x, a.y) - fieldAt(field, b.x, b.y))
    .map((u) => u.id);
}

// ---------------------------------------------------------------------------
// Fenêtre de réaction (PC et Alertes croisées)
// ---------------------------------------------------------------------------

/** Clôt la phase PC de la réaction : choix des tireurs si plusieurs Alertes, sinon reprise. */
export function endCpReaction(state: GameState): GameState {
  const r = state.reaction;
  if (!r || !state.ai) return { ...state, reaction: null };
  const target = state.stealers.find((s) => s.id === r.stealerId && s.alive);
  const ow = target ? getEligibleOverwatchMarines(state, target) : [];
  if (state.reactionsEnabled && ow.length >= 2) {
    return { ...state, reaction: { ...r, stage: 'OVERWATCH', overwatchIds: ow, selectedIds: ow } };
  }
  return { ...state, reaction: null, ai: { ...state.ai, overwatchQueue: ow } };
}

/** Valide les tireurs retenus pour les Alertes croisées. */
export function confirmOverwatchShooters(state: GameState): GameState {
  const r = state.reaction;
  if (!r || !state.ai) return { ...state, reaction: null };
  return { ...state, reaction: null, ai: { ...state.ai, overwatchQueue: [...r.selectedIds] } };
}

export function toggleOverwatchShooter(state: GameState, marineId: string): GameState {
  const r = state.reaction;
  if (!r || r.stage !== 'OVERWATCH' || !r.overwatchIds.includes(marineId)) return state;
  const selectedIds = r.selectedIds.includes(marineId)
    ? r.selectedIds.filter((id) => id !== marineId)
    : r.overwatchIds.filter((id) => id === marineId || r.selectedIds.includes(id));
  return { ...state, reaction: { ...r, selectedIds } };
}

/** Passe la fenêtre de réaction en cours (PC refusés puis tous les tireurs en Alerte). */
export function passReaction(state: GameState): GameState {
  if (!state.reaction) return state;
  if (state.reaction.stage === 'CP') {
    const after = endCpReaction(state);
    return after.reaction ? confirmOverwatchShooters(after) : after;
  }
  return confirmOverwatchShooters(state);
}

// ---------------------------------------------------------------------------
// Pas de l'IA
// ---------------------------------------------------------------------------

export function stepAiTurn(state: GameState, deps: EngineDeps = {}): AiStepResult {
  const rng = deps.rng ?? Math.random;

  if (state.phase !== 'STEALERS' || !state.ai) {
    return { state, sounds: [], delayMs: 0, done: true };
  }
  // En attente du joueur (réaction ou placement) : rien ne bouge.
  if (state.reaction || state.placement) {
    return { state, sounds: [], delayMs: 0, done: false };
  }

  let current = state;
  // Copie profonde des files : `shift()` ne doit jamais toucher l'état précédent
  // (le reducer React peut être rejoué, ex. StrictMode).
  const ai: AiTurnState = {
    ...state.ai,
    blipQueue: [...state.ai.blipQueue],
    stealerQueue: [...state.ai.stealerQueue],
    overwatchQueue: [...state.ai.overwatchQueue],
    deferredIds: [...(state.ai.deferredIds ?? [])],
  };
  const out = (s: GameState, sounds: SoundId[], delayMs: number): AiStepResult => {
    const withAi: GameState = s.phase === 'GAMEOVER' ? s : { ...s, ai };
    return { state: withAi, sounds, delayMs, done: withAi.phase === 'GAMEOVER' };
  };

  /** Résout l'assaut déclaré par `stealerId` sur `marineId` s'il est toujours possible. */
  const resolvePendingMelee = (stealerId: string, marineId: string): AiStepResult => {
    const st = current.stealers.find((s) => s.id === stealerId && s.alive);
    const target = current.marines.find((m) => m.id === marineId && m.alive);
    if (
      !st ||
      !target ||
      !isDirectlyInFront(current, st.x, st.y, st.dir, target.x, target.y) ||
      isDoorClosedBetween(current, st.x, st.y, target.x, target.y)
    ) {
      if (st) current = appendLog(current, "• L'assaut du Genestealer frappe dans le vide.", 'alienMuted');
      return out(current, [], 160);
    }
    const res = resolveCloseAssault(current, target.id, st.id, false, { rng });
    return out(res.state, res.sounds, 450);
  };

  /**
   * Après chaque action d'un Genestealer : conversions involontaires (ligne de vue dégagée),
   * perte du Tir Soutenu, puis fenêtre de réaction si un Terminator voit l'action.
   */
  const afterStealerAction = (
    stealerId: string,
    meleeMarineId: string | null,
    sounds: SoundId[],
    delayMs: number,
  ): AiStepResult => {
    const reveal = checkMarineRevealBlips(current);
    current = reveal.state;
    sounds = [...sounds, ...reveal.sounds];
    const st = current.stealers.find((s) => s.id === stealerId && s.alive);
    if (!st) return out(current, sounds, delayMs);

    current = {
      ...current,
      marines: current.marines.map((m) =>
        m.sustainedTarget && m.sustainedTarget !== stealerId ? { ...m, sustainedTarget: null } : m,
      ),
    };
    const watched = current.marines.some(
      (m) => m.alive && hasLineOfSight(current, m.x, m.y, m.dir, st.x, st.y, RULES.bolterRange),
    );
    if (!watched) {
      if (meleeMarineId) {
        const res = resolvePendingMelee(stealerId, meleeMarineId);
        return { ...res, sounds: [...sounds, ...res.sounds] };
      }
      return out(current, sounds, delayMs);
    }

    const ow = getEligibleOverwatchMarines(current, st);
    ai.overwatchTargetId = stealerId;
    ai.pendingMeleeMarineId = meleeMarineId;
    ai.overwatchQueue = ow;
    if (current.reactionsEnabled && (current.cp > 0 || ow.length >= 2)) {
      current = {
        ...current,
        reaction: {
          stealerId,
          stage: current.cp > 0 ? 'CP' : 'OVERWATCH',
          overwatchIds: ow,
          selectedIds: ow,
        },
      };
    }
    return out(current, sounds, delayMs);
  };

  // 0. Tirs d'Alerte en attente, puis assaut au corps-à-corps déclaré
  if (ai.overwatchTargetId) {
    const target = current.stealers.find((s) => s.id === ai.overwatchTargetId && s.alive);
    if (!target) {
      ai.overwatchQueue = [];
      ai.overwatchTargetId = null;
      ai.pendingMeleeMarineId = null;
      return stepAiTurn({ ...current, ai }, deps);
    }

    while (ai.overwatchQueue.length > 0) {
      const marineId = ai.overwatchQueue.shift()!;
      const marine = current.marines.find((m) => m.id === marineId && m.alive && canOverwatchShoot(m));
      if (
        marine &&
        hasLineOfSight(current, marine.x, marine.y, marine.dir, target.x, target.y, RULES.overwatchRange)
      ) {
        const res = fireBolterAt(current, marine.id, target.id, true, { rng });
        return out(res.state, res.sounds, 280);
      }
    }

    const meleeMarineId = ai.pendingMeleeMarineId;
    const stealerId = ai.overwatchTargetId;
    ai.overwatchTargetId = null;
    ai.pendingMeleeMarineId = null;
    if (meleeMarineId) return resolvePendingMelee(stealerId, meleeMarineId);
    return stepAiTurn({ ...current, ai }, deps);
  }

  // 1. Renforts : nouveaux Blips en réserve devant les points d'entrée
  if (ai.stage === 'REINFORCE') {
    const balance = current.mission.balance;
    const reserveCount = (i: number) => current.blipReserve.filter((r) => r.entryIndex === i).length;
    const openEntries = current.entryPoints
      .map((p, i) => ({ p, i }))
      .filter(({ i }) => reserveCount(i) < RULES.entryReserveMax);
    let desiredReinforce: number;
    if (balance) {
      const activeEnemies =
        current.stealers.filter((s) => s.alive).length +
        current.blips.filter((b) => b.alive).reduce((acc, b) => acc + b.count, 0) +
        current.blipReserve.reduce((acc, b) => acc + b.count, 0);
      desiredReinforce =
        activeEnemies >= balance.maxActiveStealers
          ? 0
          : current.turn >= balance.reinforceRampTurn
            ? Math.min(2, balance.reinforcePerTurn + 1)
            : balance.reinforcePerTurn;
    } else {
      desiredReinforce = current.turn >= 3 ? 2 : 1;
    }

    const sounds: SoundId[] = [];
    const pool = [...openEntries];
    const added: ReserveBlip[] = [];
    let locked = 0;
    for (let i = 0; i < desiredReinforce && pool.length > 0; i++) {
      const { p, i: entryIndex } = pool.splice(Math.floor(rng() * pool.length), 1)[0];
      const draw = drawBlipValue(current, rng);
      current = draw.state;
      const near = current.marines.some(
        (m) => m.alive && chebyshev(m.x, m.y, p.x, p.y) <= RULES.entryLockDistance,
      );
      if (near) locked++;
      added.push({
        id: 'b' + current.nextEntityId,
        count: draw.value,
        entryIndex,
        availableTurn: near ? current.turn + 1 : current.turn,
      });
      current = { ...current, nextEntityId: current.nextEntityId + 1 };
      current = appendEffect(current, { type: 'RADAR_PING', x: p.x, y: p.y, color: '#22c55e' }, 600);
      sounds.push('PING');
    }
    current = { ...current, blipReserve: [...current.blipReserve, ...added] };

    if (added.length > 0) {
      current = appendLog(
        current,
        `📡 Auspex : ${added.length} écho(s) en approche des points d'entrée${
          locked ? ` (${locked} retardé(s) par la proximité d'un Terminator)` : ''
        }.`,
        'radar',
      );
    }

    ai.stage = 'BLIPS';
    ai.blipQueue = [
      ...sortByDistance(current, current.blips.filter((b) => b.alive)),
      ...current.blipReserve.filter((r) => r.availableTurn <= current.turn).map((r) => r.id),
    ];
    ai.deferredIds = [];
    ai.activeBlipId = null;
    ai.activeBlipAp = 0;
    return out(current, sounds, 350);
  }

  // 2. Activation des Blips (entrée depuis la réserve comprise)
  if (ai.stage === 'BLIPS') {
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

        const nextId = ai.blipQueue.shift()!;
        if (!current.marines.some((m) => m.alive)) continue;

        const reserve = current.blipReserve.find((r) => r.id === nextId);
        if (reserve) {
          const entry = current.entryPoints[reserve.entryIndex];
          if (
            !entry ||
            isOccupied(current, entry.x, entry.y) ||
            !isWalkableTile(current, entry.x, entry.y) ||
            current.fireTiles[`${entry.x},${entry.y}`] ||
            isBlipForbiddenTile(current, entry.x, entry.y)
          ) {
            continue; // L'entrée est bloquée ou surveillée : le Blip reste en réserve.
          }
          const blip: Blip = { id: reserve.id, x: entry.x, y: entry.y, count: reserve.count, alive: true };
          current = {
            ...current,
            blipReserve: current.blipReserve.filter((r) => r.id !== reserve.id),
            blips: [...current.blips, blip],
          };
          current = appendEffect(current, { type: 'RADAR_PING', x: entry.x, y: entry.y, color: '#22c55e' }, 400);
          ai.activeBlipId = blip.id;
          ai.activeBlipAp = RULES.stealerAp - RULES.stealerCosts.enter;
          ai.activeTarget = null;
          ai.activeHasActed = true;
          return out(current, ['PING'], 200);
        }

        const blip = current.blips.find((b) => b.id === nextId && b.alive);
        if (!blip) continue;

        // Révélation volontaire AVANT de dépenser le moindre PA : si une attaque est
        // possible ce tour-ci, ou si le Blip attend depuis trop longtemps (mode assaut).
        const field = computeMarineDistanceField(current);
        const idle = blip.idleTurns ?? 0;
        const aggressive = idle >= AI_PATIENCE_TURNS;
        const asStealer = planStealer(current, blip, RULES.stealerAp, {
          field,
          aggressive,
          broodlord: blip.count === 3 && Boolean(current.mission.broodlord) && !current.broodlordDeployed,
        });
        if (asStealer.kind === 'ATTACK' || (aggressive && asStealer.kind === 'MOVE')) {
          const res = convertBlipToStealers(current, blip.id, true, 'GENESTEALER');
          return out(res.state, res.sounds, 260);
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
      const step = plan.node.firstStep!;

      if (step.kind === 'DOOR') {
        const edgeKey = getEdgeKey(blip.x, blip.y, step.tx, step.ty);
        const doorObj = current.doors[edgeKey];
        if (doorObj && !doorObj.open && isDoorAdjacentToFire(current, doorObj)) {
          finishBlip();
          continue;
        }
        current = {
          ...current,
          doors: { ...current.doors, [edgeKey]: { ...current.doors[edgeKey], open: true } },
          blips: current.blips.map((b) => (b.id === blip.id ? { ...b, dir: step.dir } : b)),
        };
        ai.activeBlipAp -= RULES.stealerCosts.door;
        // Ouvrir la porte peut dévoiler le Blip : conversion involontaire, figurines inactives.
        const reveal = checkMarineRevealBlips({ ...current, ai });
        current = reveal.state;
        if (!current.blips.some((b) => b.id === blip.id && b.alive)) {
          ai.activeBlipId = null;
          ai.activeBlipAp = 0;
        }
        return out(current, ['DOOR', ...reveal.sounds], 240);
      }

      if (step.kind !== 'MOVE') {
        finishBlip();
        continue;
      }
      const moved: GameState = {
        ...current,
        blips: current.blips.map((b) =>
          b.id === blip.id ? { ...b, x: step.x, y: step.y, dir: step.dir } : b,
        ),
      };
      ai.activeBlipAp -= RULES.stealerCosts.step;
      if (moved.fireTiles[`${step.x},${step.y}`] && rollD6(rng) >= RULES.dice.flamerKill) {
        current = {
          ...moved,
          blips: moved.blips.map((b) => (b.id === blip.id ? { ...b, alive: false } : b)),
          kills: moved.kills + blip.count,
        };
        ai.activeBlipId = null;
        ai.activeBlipAp = 0;
        current = appendLog(
          current,
          `🔥 Un écho pénètre dans les flammes : ${blip.count} Genestealer(s) calciné(s).`,
          'fire',
        );
        current = evaluateEndConditions(current, { type: 'KILL' });
        return out(current, ['SCREECH'], 220);
      }
      const movedBlip = moved.blips.find((b) => b.id === blip.id)!;
      if (isBlipSpotted(moved, movedBlip) || isBlipForbiddenTile(moved, movedBlip.x, movedBlip.y)) {
        // Détection accidentelle : le Blip recule sur sa dernière case valide et perd ses PA.
        ai.activeBlipAp = 0;
        finishBlip();
        continue;
      }
      current = moved;
      return out(current, [], 140);
    }
  }

  // 3. Activation des Genestealers révélés
  if (ai.stage === 'STEALERS') {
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

    const updateStealer = (id: string, patch: Partial<Stealer>) => {
      current = {
        ...current,
        stealers: current.stealers.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      };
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
        updateStealer(st.id, { ap: RULES.stealerAp, actedThisTurn: true });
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
        broodlord: Boolean(st.broodlord),
      });

      if (plan.kind === 'WAIT') {
        finishStealer();
        continue;
      }
      ai.activeHasActed = true;

      // Attaque depuis la position actuelle (porte fermée devant : l'ouvrir d'abord)
      if (plan.kind === 'ATTACK' && !plan.node.firstStep) {
        ai.activeTarget = null;
        const target = current.marines.find((m) => m.id === plan.marineId)!;
        if (isDoorClosedBetween(current, st.x, st.y, target.x, target.y)) {
          const edgeKey = getEdgeKey(st.x, st.y, target.x, target.y);
          current = {
            ...current,
            doors: { ...current.doors, [edgeKey]: { ...current.doors[edgeKey], open: true } },
          };
          updateStealer(st.id, { ap: st.ap - RULES.stealerCosts.door });
          return afterStealerAction(st.id, null, ['DOOR'], 220);
        }
        updateStealer(st.id, { ap: st.ap - RULES.stealerCosts.attack });
        return afterStealerAction(st.id, target.id, [], 200);
      }

      ai.activeTarget = { x: plan.node.x, y: plan.node.y };
      const step = plan.node.firstStep!;
      if (step.kind === 'DOOR') {
        const edgeKey = getEdgeKey(st.x, st.y, step.tx, step.ty);
        const doorObj = current.doors[edgeKey];
        if (doorObj && !doorObj.open && isDoorAdjacentToFire(current, doorObj)) {
          finishStealer();
          continue;
        }
        current = {
          ...current,
          doors: { ...current.doors, [edgeKey]: { ...current.doors[edgeKey], open: true } },
        };
        updateStealer(st.id, { dir: step.dir, ap: st.ap - step.cost });
        return afterStealerAction(st.id, null, ['DOOR'], 220);
      }
      if (step.kind === 'TURN') {
        updateStealer(st.id, { dir: step.dir, ap: st.ap - step.cost });
        return afterStealerAction(st.id, null, [], 120);
      }
      updateStealer(st.id, { x: step.x, y: step.y, dir: step.dir, ap: st.ap - step.cost });
      const fireCheck = resolveStealerFireStep(current, st.id, step.x, step.y, rng);
      current = fireCheck.state;
      if (fireCheck.killed) {
        ai.activeStealerId = null;
        return out(current, fireCheck.sounds, 220);
      }
      return afterStealerAction(st.id, null, [], 160);
    }
  }

  // 4. Fin de tour : révélation des PC, extinction des flammes et barrières, tour suivant
  current = appendLog(
    current,
    `🎖 Fin du tour ${current.turn} : ${current.cpDrawn} PC tirés, ${current.cpSpent} dépensé(s).`,
    'muted',
  );
  current = {
    ...current,
    fireTiles: {},
    barrierTiles: {},
    turn: current.turn + 1,
    isAnimating: false,
    ai: null,
  };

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

/**
 * Joue le tour Genestealer jusqu'au bout. Les fenêtres de réaction sont passées et les
 * placements faits automatiquement (tests, simulations).
 */
export function runAiTurnToCompletion(
  state: GameState,
  deps: EngineDeps = {},
  maxSteps = 800,
): { state: GameState; sounds: SoundId[]; steps: number } {
  let current = state.phase === 'STEALERS' ? state : initAiTurn(state);
  const sounds: SoundId[] = [];
  let steps = 0;

  while (steps < maxSteps) {
    if (current.placement) current = autoPlaceStealers(current);
    if (current.reaction) current = passReaction(current);
    const res = stepAiTurn(current, deps);
    current = res.state;
    sounds.push(...res.sounds);
    steps++;
    if (res.done && !current.placement) break;
  }

  return { state: current, sounds, steps };
}
