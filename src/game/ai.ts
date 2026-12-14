import { getRangedWeapon, weaponOverwatchRange } from './weapons';
import {
  NEIGHBOR_OFFSETS,
  chebyshev,
  getDoorEdgeCenter,
  getEdgeKey,
  getLadderPartner,
  isDoorGroupAdjacentToFire,
  isDoorClosedBetween,
  isEntrySealed,
  isOccupied,
  isWalkableTile,
  setDoorState,
} from './board';
import {
  appendEffect,
  appendEvent,
  appendFloatingText,
  appendLog,
  fireRiveterAt,
  killSalvager,
  killSporedFromStatusTick,
  resolveCloseAssault,
  withShake,
} from './combat';
import {
  AI_PATIENCE_TURNS,
  canAlphaExpectAllies,
  canOverwatchShoot,
  computeDistanceFieldFromTargets,
  computeSalvagerDistanceField,
  countAlphaRalliedAllies,
  facingTowardSalvagers,
  fieldAt,
  findNearestTemporizingAlpha,
  isAlphaReadyToCharge,
  isBlipForbiddenTile,
  planBlipMove,
  planSpored,
} from './aiPlanning';
import { canPassBetween, hasLineOfSight, isDirectlyInFront } from './pathfinding';
import { getSalvagerMaxAp, resolveSalvagerArmor } from './armors';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  D100_LAUNCHERS,
  applyStatusEffects,
  applyTurnEnergyDrain,
  buildSporedSnapshot,
  createInitialSporedD100State,
  resolveAttack,
  tickUnitStatuses,
} from './d100';
import { RULES } from './rules';
import {
  NOISE_EMISSIONS,
  addNoise,
  computeSpawnProbability,
  decayNoise,
  drawReinforcementPresets,
} from './noise';
import {
  DEFAULT_ENEMY_PRESET_ID,
  capitalize,
  enemyCompositionOf,
  enemyStatId,
  getDefaultEnemyProfile,
  getEnemyProfile,
  getEnemyProfileOf,
  getSporedMaxAp,
  MOTHER_ENEMY_PRESET_ID,
  targetRangeAgainst,
} from './enemyProfile';
import { rollEnemyComposition } from './enemyRoster';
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
  Spored,
} from './types';

type LosBoard = Pick<
  GameState,
  'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'salvagers' | 'spored' | 'blips'
> &
  Partial<Pick<GameState, 'barrierTiles' | 'ladders'>>;

export function isTileWatchedBySalvager(state: LosBoard, tile: Point): boolean {
  return state.salvagers.some(
    (m) => m.alive && hasLineOfSight(state, m.x, m.y, m.dir, tile.x, tile.y, RULES.riveterRange),
  );
}

export function isBlipSpotted(state: GameState, blip: Blip): boolean {
  return isTileWatchedBySalvager(state, blip);
}

// ---------------------------------------------------------------------------
// Pioche d'Échos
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

/** Tire la prochaine valeur d'Écho (la pioche est reconstituée quand elle est vide). */
export function drawBlipValue(state: GameState, rng: () => number): { state: GameState; value: number } {
  const maxBlipSize = state.mission.balance?.maxBlipSize ?? RULES.maxBlipSize;
  const deck = state.blipDeck.length > 0 ? [...state.blipDeck] : createBlipDeck(rng, maxBlipSize);
  const value = deck.pop()!;
  return { state: { ...state, blipDeck: deck }, value };
}

// ---------------------------------------------------------------------------
// Conversion des Échos
// ---------------------------------------------------------------------------

/** Cases vides adjacentes (8 directions, sans sas fermé) où placer un Sporulé. */
export function getPlacementCandidates(state: GameState, origin: Point): Point[] {
  const out: Point[] = [];
  for (const [dx, dy] of NEIGHBOR_OFFSETS) {
    const x = origin.x + dx;
    const y = origin.y + dy;
    if (!isWalkableTile(state, x, y) || state.fireTiles[`${x},${y}`] || isOccupied(state, x, y)) continue;
    if (
      dx !== 0 && dy !== 0
        ? !canPassBetween(state, origin.x, origin.y, x, y)
        : isDoorClosedBetween(state, origin.x, origin.y, x, y)
    ) {
      continue;
    }
    out.push({ x, y });
  }
  return out;
}

function makeSpored(
  state: GameState,
  pos: Point,
  origin: Point,
  dir: Direction,
  canAct: boolean,
  extra: Partial<Spored> = {},
): { state: GameState; spored: Spored } {
  // Composition tirée selon le palier du contrat (sauf composition imposée, ex. Mycète-Mère).
  const composition =
    'composition' in extra ? extra.composition : rollEnemyComposition(state, state.nextEntityId);
  const ap = getEnemyProfile({ composition }).ap;
  const spored: Spored = {
    id: 's' + state.nextEntityId,
    x: pos.x,
    y: pos.y,
    spawnOrigin: { ...origin },
    dir,
    ap: canAct ? ap : 0,
    actedThisTurn: !canAct,
    alive: true,
    ...extra,
    ...(composition ? { composition } : {}),
    d100: createInitialSporedD100State({ composition }),
  };
  const next = appendEvent(
    { ...state, spored: [...state.spored, spored], nextEntityId: state.nextEntityId + 1 },
    { kind: 'ENEMY_SPAWN', enemy: enemyStatId(spored) },
  );
  return { state: next, spored };
}

/**
 * Applique le jet de danger lorsqu'un Sporulé pénètre sur une case en feu
 * (les hôtes insensibles au feu — Mycète-Mère — étant épargnés).
 */
export function resolveSporedFireStep(
  state: GameState,
  sporedId: string,
  x: number,
  y: number,
  rng: () => number = Math.random,
): { state: GameState; killed: boolean; sounds: SoundId[] } {
  const st = state.spored.find((s) => s.id === sporedId && s.alive);
  if (!st || !state.fireTiles[`${x},${y}`] || getEnemyProfile(st).immuneFire) {
    return { state, killed: false, sounds: [] };
  }
  const res = resolveAttack(
    {
      kind: 'RANGED',
      attacker: { body: D100_BODIES.salvager_standard, armor: D100_ARMORS.HEAVY },
      defender: buildSporedSnapshot(st),
      launcher: D100_LAUNCHERS.torch_purger,
      ammo: D100_AMMUNITIONS.ammo_thermal_gel,
      distance: 0,
      coverPenalty: 0,
    },
    rng,
  );
  const killed = res.finalDefenderHP <= 0;
  if (killed) {
    let next: GameState = {
      ...state,
      spored: state.spored.map((s) => (s.id === sporedId ? { ...s, alive: false } : s)),
      kills: state.kills + 1,
    };
    next = appendEvent(next, { kind: 'ENEMY_DOWN', enemy: enemyStatId(st) });
    next = appendLog(
      next,
      `🔥 ${capitalize(getEnemyProfile(st).indefinite)} pénètre dans une case en feu et brûle !`,
      'fire',
    );
    next = evaluateEndConditions(next, { type: 'KILL' });
    return { state: next, killed: true, sounds: ['SCREECH'] };
  }
  const prevD100 = st.d100 ?? createInitialSporedD100State(st);
  const statusOutcome = applyStatusEffects(prevD100.statuses, res.appliedStatuses);
  const nextD100 = {
    ...prevD100,
    hp: res.finalDefenderHP,
    integrity: res.finalDefenderIntegrity,
    energy: res.finalDefenderEnergy,
    statuses: statusOutcome.statuses,
  };
  return {
    state: appendLog(
      {
        ...state,
        spored: state.spored.map((s) => (s.id === sporedId ? { ...s, d100: nextD100 } : s)),
      },
      `🔥 ${capitalize(getEnemyProfile(st).indefinite)} traverse les flammes (${Math.round(res.totalHpDamage)} PV).`,
      'fire',
    ),
    killed: false,
    sounds: [],
  };
}

/** Révèle un Écho en Sporulés.
 *  - `chooser = 'SPORED'` (conversion volontaire) : l'IA place les hôtes supplémentaires
 *    sur les cases adjacentes hors ligne de vue, au plus près des Ferrailleurs ;
 *  - `chooser = 'SALVAGER'` (conversion involontaire) : placement automatique déterministe
 *    (hors ligne de vue en priorité, puis le plus loin des Ferrailleurs), sans interrompre
 *    le déplacement en cours.
 * Le premier Sporulé apparaît sur la case de l'Écho. Sans place (ou en feu), les
 * excédentaires sont perdus sans compter comme abattus. Un Écho de valeur 3 peut révéler le
 * Mycète-Mère (une fois par contrat, si le contrat le prévoit).
 */
export function convertBlipToSpored(
  state: GameState,
  blipId: string,
  canActThisTurn = true,
  chooser: 'SPORED' | 'SALVAGER' = 'SALVAGER',
): { state: GameState; sounds: SoundId[] } {
  const blip = state.blips.find((b) => b.id === blipId && b.alive);
  if (!blip) return { state, sounds: [] };

  let next: GameState = {
    ...state,
    blips: state.blips.map((b) => (b.id === blipId ? { ...b, alive: false } : b)),
  };
  next = appendEffect(next, { type: 'RADAR_PING', x: blip.x, y: blip.y, color: '#84cc16' }, 520);

  if (next.fireTiles[`${blip.x},${blip.y}`]) {
    next = appendLog(next, `🔥 Un écho se révèle dans les flammes : ${blip.count} Sporulé(s) calciné(s).`, 'fire');
    next = { ...next, kills: next.kills + blip.count };
    next = evaluateEndConditions(next, { type: 'KILL' });
    return { state: next, sounds: ['SCREECH'] };
  }

  const field = computeSalvagerDistanceField(next);
  const faceFor = (p: Point): Direction => facingTowardSalvagers(next, p, field) ?? blip.dir ?? 2;
  const origin = { x: blip.x, y: blip.y };

  const isMotherBlip =
    Boolean(blip.presets?.includes(MOTHER_ENEMY_PRESET_ID)) ||
    (blip.count === 3 && Boolean(next.mission.myceliumMother));
  if (isMotherBlip && !next.motherDeployed) {
    next = makeSpored(next, origin, origin, faceFor(origin), canActThisTurn, {
      composition: enemyCompositionOf(MOTHER_ENEMY_PRESET_ID),
    }).state;
    next = { ...next, motherDeployed: true };
    next = appendLog(next, '🍄 Le Mycète-Mère surgit de l’écho fongique !', 'fungal');
    return { state: next, sounds: ['SCREECH'] };
  }

  const presetComposition = (presetId: string | undefined) =>
    presetId === undefined
      ? undefined
      : presetId === DEFAULT_ENEMY_PRESET_ID
        ? undefined
        : enemyCompositionOf(presetId === MOTHER_ENEMY_PRESET_ID ? DEFAULT_ENEMY_PRESET_ID : presetId);

  let presetIdx = 0;
  const nextExtra = (): Partial<Spored> => {
    const idleTurns = blip.idleTurns ?? 0;
    const presetId = blip.presets?.[presetIdx++];
    if (presetId !== undefined) {
      return { idleTurns, composition: presetComposition(presetId) };
    }
    return { idleTurns };
  };

  next = makeSpored(next, origin, origin, faceFor(origin), canActThisTurn, nextExtra()).state;
  let remaining = blip.count - 1;

  if (remaining > 0 && chooser === 'SPORED') {
    const candidates = getPlacementCandidates(next, origin)
      .filter((p) => !isTileWatchedBySalvager(next, p))
      .sort((a, b) => fieldAt(field, a.x, a.y) - fieldAt(field, b.x, b.y) || a.y - b.y || a.x - b.x);
    for (const p of candidates) {
      if (remaining === 0) break;
      next = makeSpored(next, p, origin, faceFor(p), canActThisTurn, nextExtra()).state;
      remaining--;
    }
  } else if (remaining > 0) {
    while (remaining > 0) {
      const candidates = getPlacementCandidates(next, origin);
      const chosen = pickAutoPlacementTile(next, candidates);
      if (!chosen) break;
      next = makeSpored(next, chosen, origin, faceFor(chosen), canActThisTurn, nextExtra()).state;
      remaining--;
    }
  }

  const spawned = next.spored.length - state.spored.length;
  next = appendLog(
    next,
    chooser === 'SPORED'
      ? `📡 Révélation volontaire : ${spawned} Sporulé${spawned > 1 ? 's' : ''} ${canActThisTurn ? 'prêts à charger' : 'déployés'} !`
      : `📡 Écho révélé : ${spawned} Sporulé${spawned > 1 ? 's' : ''} !`,
    'fungal',
  );
  if (remaining > 0) {
    next = appendLog(next, `🚫 ${remaining} Sporulé(s) dispersés faute de place.`, 'fungalMuted');
  }
  return { state: next, sounds: ['SCREECH'] };
}

/**
 * Sélection déterministe d'une case pour le placement automatique d'un Sporulé :
 * écarte en priorité les Sporulés de la ligne de vue des Ferrailleurs, puis privilégie
 * la distance maximale et enfin l'ordre (y, x) croissant.
 */
function pickAutoPlacementTile(state: GameState, candidates: Point[]): Point | null {
  if (candidates.length === 0) return null;
  const aliveSalvagers = state.salvagers.filter((m) => m.alive);
  const scored = candidates.map((c) => ({
    c,
    watchers: aliveSalvagers.filter((m) =>
      hasLineOfSight(state, m.x, m.y, m.dir, c.x, c.y, RULES.riveterRange),
    ).length,
    dist:
      aliveSalvagers.length > 0
        ? Math.min(...aliveSalvagers.map((m) => chebyshev(m.x, m.y, c.x, c.y)))
        : 0,
  }));
  scored.sort(
    (a, b) => a.watchers - b.watchers || b.dist - a.dist || a.c.y - b.c.y || a.c.x - b.c.x,
  );
  return scored[0].c;
}

/** Place un hôte du placement en cours sur (x, y). */
export function placePendingSpored(state: GameState, x: number, y: number): GameState | null {
  const p = state.placement;
  if (!p || !p.candidates.some((c) => c.x === x && c.y === y)) return null;
  const field = computeSalvagerDistanceField(state);
  const dir = facingTowardSalvagers(state, { x, y }, field) ?? p.dir;
  let next = makeSpored({ ...state, placement: null }, { x, y }, p.origin, dir, p.canAct).state;
  const remaining = p.remaining - 1;
  const candidates = getPlacementCandidates(next, p.origin);
  if (remaining > 0 && candidates.length > 0) {
    next = { ...next, placement: { ...p, remaining, candidates } };
  } else if (remaining > 0) {
    next = appendLog(next, `🚫 ${remaining} Sporulé(s) dispersés faute de place.`, 'fungalMuted');
  }
  return next;
}

/**
 * Placement automatique déterministe : écarte les Sporulés de la vue des Ferrailleurs,
 * puis choisit les cases les plus éloignées.
 */
export function autoPlaceSpored(state: GameState): GameState {
  let next = state;
  while (next.placement) {
    const chosen = pickAutoPlacementTile(next, next.placement.candidates);
    if (!chosen) break;
    const placed = placePendingSpored(next, chosen.x, chosen.y);
    if (!placed) break;
    next = placed;
  }
  return next;
}

/** L'Écho n'a pas encore agi pendant cette phase Sporulée (ses hôtes héritent de 6 PA). */
function blipCanStillAct(ai: AiTurnState | null, blipId: string): boolean {
  if (!ai) return true;
  if (ai.activeBlipId === blipId) return !ai.activeHasActed;
  return ai.blipQueue.includes(blipId);
}

/** Conversion involontaire de tout Écho entré dans la ligne de vue d'un Ferrailleur. */
export function checkSalvagerRevealBlips(state: GameState): { state: GameState; sounds: SoundId[] } {
  let current = state;
  const sounds: SoundId[] = [];
  for (const blip of state.blips) {
    const liveBlip = current.blips.find((b) => b.id === blip.id && b.alive);
    if (!liveBlip || !isBlipSpotted(current, liveBlip)) continue;
    const res = convertBlipToSpored(current, liveBlip.id, blipCanStillAct(current.ai, liveBlip.id), 'SALVAGER');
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

export function getEligibleOverwatchSalvagers(state: GameState, spored: Spored): string[] {
  return state.salvagers
    .filter(
      (m) =>
        m.alive &&
        canOverwatchShoot(m) &&
        hasLineOfSight(
          state,
          m.x,
          m.y,
          m.dir,
          spored.x,
          spored.y,
          targetRangeAgainst(spored, weaponOverwatchRange(getRangedWeapon(m))),
        ),
    )
    .sort((a, b) => {
      const chebDiff = chebyshev(a.x, a.y, spored.x, spored.y) - chebyshev(b.x, b.y, spored.x, spored.y);
      if (chebDiff !== 0) return chebDiff;
      const manhA = Math.abs(a.x - spored.x) + Math.abs(a.y - spored.y);
      const manhB = Math.abs(b.x - spored.x) + Math.abs(b.y - spored.y);
      if (manhA !== manhB) return manhA - manhB;
      return a.code.localeCompare(b.code) || a.id.localeCompare(b.id);
    })
    .map((m) => m.id);
}

/** PC du tour : un par membre vivant de l'escouade + bonus fixe + bonus du contrat. */
export function computeTurnCommandPoints(state: Pick<GameState, 'salvagers' | 'mission'>): number {
  const alive = state.salvagers.filter((m) => m.alive).length;
  const cpBonus = state.mission.balance?.cpBonus ?? 0;
  return Math.max(0, Math.min(RULES.maxCommandPoints, alive + RULES.cpPerTurnBonus + cpBonus));
}

/** Dotation des Points de Commandement et remise à zéro des Ferrailleurs (Phase de Commandement). */
export function beginSalvagerTurnCore(
  state: GameState,
): { state: GameState; sounds: SoundId[] } {
  const cp = computeTurnCommandPoints(state);

  let next: GameState = {
    ...state,
    phase: 'SALVAGERS',
    isAnimating: false,
    targetMode: null,
    cp,
    cpDrawn: cp,
    cpSpent: 0,
    commandPhase: false,
    cpRerollAvailable: false,
    cemUsed: false,
    timeLeft: state.turnTimeLimit,
    ai: null,
    reaction: null,
    salvagers: state.salvagers.map((m) =>
      m.alive
        ? {
            ...m,
            ap: getSalvagerMaxAp(m),
            activation: 'FRESH' as const,
            freeTurnUsed: false,
            overwatch: false,
            guard: false,
            jammed: false,
            sustainedTarget: null,
            combatStats: {
              damageDealt: m.combatStats?.damageDealt ?? 0,
              kills: m.combatStats?.kills ?? 0,
              turnsSurvived: Math.max(m.combatStats?.turnsSurvived ?? 1, state.turn),
            },
            ...(m.d100
              ? {
                  d100: {
                    ...(state.turn > 1
                      ? applyTurnEnergyDrain(
                          m.d100,
                          D100_ARMORS[resolveSalvagerArmor(m)].energyDrainPerTurn,
                        )
                      : m.d100),
                    empDisabled: false,
                  },
                }
              : {}),
          }
        : m,
    ),
  };

  const sounds: SoundId[] = [];
  for (const m of next.salvagers) {
    if (!m.alive || !m.d100 || !m.d100.statuses?.length) continue;
    const armor = D100_ARMORS[resolveSalvagerArmor(m)];
    const tick = tickUnitStatuses(m.d100.statuses, armor);
    const nextHp = Math.max(0, m.d100.hp - tick.hpDamage);
    const nextIntegrity = Math.max(0, m.d100.integrity - tick.integrityWear);

    next = {
      ...next,
      salvagers: next.salvagers.map((u) =>
        u.id === m.id && u.d100
          ? {
              ...u,
              d100: {
                ...u.d100,
                hp: nextHp,
                integrity: nextIntegrity,
                statuses: [...tick.nextStatuses],
                empDisabled: tick.servoLocked,
              },
            }
          : u,
      ),
    };

    if (nextHp <= 0) {
      const lethalType = tick.details.find((d) => d.hpDamage > 0)?.type;
      const cause =
        lethalType === 'BLEED'
          ? 'succombé à une hémorragie !'
          : lethalType === 'BURN' || lethalType === 'SEVERE_BURN'
            ? 'succombé aux brûlures !'
            : 'succombé à ses blessures !';
      const killed = killSalvager(next, m.id, cause);
      next = killed.state;
      sounds.push(...killed.sounds);
      if (next.phase === 'GAMEOVER') {
        return { state: next, sounds };
      }
      continue;
    }

    if (tick.hpDamage > 0) {
      const dmgShown = Math.round(tick.hpDamage);
      next = appendLog(
        next,
        `🩹 ${m.name} subit ${dmgShown} PV de statut (${Math.ceil(nextHp)} PV restants).`,
        'warning',
      );
      next = appendFloatingText(next, m.x, m.y, `-${dmgShown} PV`, '#f97316');
    }
    if (tick.apPenalty > 0) {
      const reducedAp = Math.max(1, getSalvagerMaxAp(m) - tick.apPenalty);
      next = {
        ...next,
        salvagers: next.salvagers.map((u) => (u.id === m.id ? { ...u, ap: reducedAp } : u)),
      };
      next = appendLog(
        next,
        `💫 ${m.name} est étourdi (-${tick.apPenalty} PA ce tour).`,
        'warning',
      );
    }
    if (tick.servoLocked) {
      next = appendLog(next, `⚡ ${m.name} : servomoteurs verrouillés ce tour.`, 'warning');
    }
  }

  next = appendLog(
    next,
    `Tour ${next.turn} — Coordination : ${cp} PC.`,
    'turn',
  );
  const reveal = checkSalvagerRevealBlips(next);
  return { state: reveal.state, sounds: [...sounds, ...reveal.sounds] };
}

/**
 * Ancienne relance des PC (option Chef d'équipe). Les PC étant désormais fixes, la relance
 * recalcule simplement la dotation du tour ; elle n'est plus proposée (`cpRerollAvailable`).
 */
export function rerollCommandPoints(state: GameState): GameState {
  const cp = computeTurnCommandPoints(state);
  const next: GameState = {
    ...state,
    cp,
    cpDrawn: cp,
    commandPhase: false,
    cpRerollAvailable: false,
    timeLeft: state.turnTimeLimit,
  };
  return appendLog(next, `Le Chef relance la coordination : ${cp} PC (définitif).`, 'command');
}

export function initAiTurn(state: GameState): GameState {
  let next: GameState = {
    ...state,
    phase: 'SPORED',
    isAnimating: true,
    targetMode: null,
    commandPhase: false,
    reaction: null,
    spored: state.spored.map((st) => ({ ...st, actedThisTurn: false })),
    ai: {
      stage: 'REINFORCE',
      blipQueue: [],
      activeBlipId: null,
      activeBlipAp: 0,
      sporedQueue: [],
      activeSporedId: null,
      overwatchQueue: [],
      overwatchTargetId: null,
      pendingMeleeSalvagerId: null,
      deferredIds: [],
      activeTarget: null,
      activeHasActed: false,
      cpPromptOfferedThisTurn: false,
    },
  };

  for (const st of next.spored) {
    if (!st.alive || !st.d100 || !st.d100.statuses?.length) continue;
    const profile = getEnemyProfile(st);
    const armor = D100_ENEMY_ARMORS[profile.bodyId] ?? D100_ENEMY_ARMORS.spored_host;
    const tick = tickUnitStatuses(st.d100.statuses, armor);
    const nextHp = Math.max(0, st.d100.hp - tick.hpDamage);
    const nextIntegrity = Math.max(0, st.d100.integrity - tick.integrityWear);

    next = {
      ...next,
      spored: next.spored.map((s) =>
        s.id === st.id && s.d100
          ? {
              ...s,
              d100: {
                ...s.d100,
                hp: nextHp,
                integrity: nextIntegrity,
                statuses: [...tick.nextStatuses],
                empDisabled: tick.servoLocked,
                pendingApPenalty: tick.apPenalty,
              },
            }
          : s,
      ),
    };

    if (nextHp <= 0) {
      const lethalType = tick.details.find((d) => d.hpDamage > 0)?.type;
      const cause =
        lethalType === 'BLEED'
          ? 'succombe au saignement !'
          : lethalType === 'BURN' || lethalType === 'SEVERE_BURN'
            ? 'succombe aux brûlures !'
            : 'succombe à ses blessures !';
      next = killSporedFromStatusTick(next, st.id, cause);
      if (next.phase === 'GAMEOVER') {
        return { ...next, isAnimating: false, ai: null };
      }
      continue;
    }

    if (tick.hpDamage > 0) {
      const dmgShown = Math.round(tick.hpDamage);
      next = appendLog(
        next,
        `🔥 ${profile.definite} subit ${dmgShown} PV de statut (${Math.ceil(nextHp)} PV restants).`,
        'muted',
      );
      next = appendFloatingText(next, st.x, st.y, `-${dmgShown} PV`, '#f97316');
    }
  }

  return next;
}

/** Ordonne les unités de la plus proche à la plus éloignée des Ferrailleurs (évite les bouchons). */
function sortByDistance(state: GameState, units: (Point & { id: string })[]): string[] {
  const field = computeSalvagerDistanceField(state);
  return [...units]
    .sort((a, b) => fieldAt(field, a.x, a.y) - fieldAt(field, b.x, b.y))
    .map((u) => u.id);
}

/**
 * Ordonne l'activation des Sporulés révélés : les unités ordinaires avancent en avant-garde
 * avant les Alphas afin que ces dernières s'engagent avec leur groupe plutôt qu'en éclaireur
 * sacrifiable. (En couloir étroit d'une case, le différé `deferredIds` évite tout blocage.)
 */
function sortSporedActivationOrder(state: GameState, units: Spored[]): string[] {
  const field = computeSalvagerDistanceField(state);
  return [...units]
    .sort(
      (a, b) =>
        Number(getEnemyProfile(a).alpha) - Number(getEnemyProfile(b).alpha) ||
        fieldAt(field, a.x, a.y) - fieldAt(field, b.x, b.y),
    )
    .map((u) => u.id);
}

// ---------------------------------------------------------------------------
// Fenêtre de réaction (PC et Alertes croisées)
// ---------------------------------------------------------------------------

/**
 * Détermine si un Sporulé menace directement un Ferrailleur à portée d'attaque réelle :
 * - assaut au corps-à-corps explicitement déclaré (`meleeSalvagerId`), ou
 * - case adjacente (distance de Chebyshev <= 1) sans sas fermé entre eux, ou
 * - liaison directe par échelle vers un Ferrailleur vivant.
 */
export function isSporedInAttackRange(
  state: Pick<GameState, 'salvagers' | 'doors' | 'ladders'>,
  spored: Pick<Spored, 'x' | 'y'>,
  meleeSalvagerId?: string | null,
): boolean {
  if (meleeSalvagerId && state.salvagers.some((m) => m.id === meleeSalvagerId && m.alive)) {
    return true;
  }
  const ladder = getLadderPartner(state, spored.x, spored.y);
  return state.salvagers.some((m) => {
    if (!m.alive) return false;
    if (ladder && ladder.x === m.x && ladder.y === m.y) return true;
    return (
      chebyshev(spored.x, spored.y, m.x, m.y) <= 1 &&
      !isDoorClosedBetween(state, spored.x, spored.y, m.x, m.y)
    );
  });
}

/** Clôt la phase PC de la réaction : tous les tireurs en Alerte éligibles tirent automatiquement. */
export function endCpReaction(state: GameState): GameState {
  const r = state.reaction;
  if (!r || !state.ai) return { ...state, reaction: null };
  const target = state.spored.find((s) => s.id === r.sporedId && s.alive);
  const ow = target ? getEligibleOverwatchSalvagers(state, target) : [];
  return { ...state, reaction: null, ai: { ...state.ai, overwatchQueue: ow } };
}

/** Valide les tireurs retenus pour les Alertes croisées. */
export function confirmOverwatchShooters(state: GameState): GameState {
  const r = state.reaction;
  if (!r || !state.ai) return { ...state, reaction: null };
  return { ...state, reaction: null, ai: { ...state.ai, overwatchQueue: [...r.selectedIds] } };
}

export function toggleOverwatchShooter(state: GameState, salvagerId: string): GameState {
  const r = state.reaction;
  if (!r || r.stage !== 'OVERWATCH' || !r.overwatchIds.includes(salvagerId)) return state;
  const selectedIds = r.selectedIds.includes(salvagerId)
    ? r.selectedIds.filter((id) => id !== salvagerId)
    : r.overwatchIds.filter((id) => id === salvagerId || r.selectedIds.includes(id));
  return { ...state, reaction: { ...r, selectedIds } };
}

/** Passe la fenêtre de réaction en cours (PC refusés puis tous les tireurs en Alerte). */
export function passReaction(state: GameState): GameState {
  if (!state.reaction) return state;
  if (state.reaction.stage === 'UNJAM') {
    return { ...state, reaction: null };
  }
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

  if (state.phase !== 'SPORED' || !state.ai) {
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
    sporedQueue: [...state.ai.sporedQueue],
    overwatchQueue: [...state.ai.overwatchQueue],
    deferredIds: [...(state.ai.deferredIds ?? [])],
  };
  const out = (s: GameState, sounds: SoundId[], delayMs: number): AiStepResult => {
    const withAi: GameState = s.phase === 'GAMEOVER' ? s : { ...s, ai };
    return { state: withAi, sounds, delayMs, done: withAi.phase === 'GAMEOVER' };
  };

  /** Résout l'assaut déclaré par `sporedId` sur `salvagerId` s'il est toujours possible. */
  const resolvePendingMelee = (sporedId: string, salvagerId: string): AiStepResult => {
    const st = current.spored.find((s) => s.id === sporedId && s.alive);
    const target = current.salvagers.find((m) => m.id === salvagerId && m.alive);
    if (
      !st ||
      !target ||
      !isDirectlyInFront(current, st.x, st.y, st.dir, target.x, target.y) ||
      isDoorClosedBetween(current, st.x, st.y, target.x, target.y)
    ) {
      if (st) current = appendLog(current, "• L'assaut du Sporulé frappe dans le vide.", 'fungalMuted');
      return out(current, [], 160);
    }
    const res = resolveCloseAssault(current, target.id, st.id, false, { rng });
    return out(res.state, res.sounds, 450);
  };

  /**
   * Après chaque action d'un Sporulé : conversions involontaires (ligne de vue dégagée),
   * perte du Tir Soutenu, tirs d'Alerte automatiques si observé, et invite PC unique par tour
   * uniquement lorsqu'un Sporulé arrive à portée d'attaque d'un Ferrailleur.
   */
  const afterSporedAction = (
    sporedId: string,
    meleeSalvagerId: string | null,
    sounds: SoundId[],
    delayMs: number,
  ): AiStepResult => {
    const reveal = checkSalvagerRevealBlips(current);
    current = reveal.state;
    sounds = [...sounds, ...reveal.sounds];
    const st = current.spored.find((s) => s.id === sporedId && s.alive);
    if (!st) return out(current, sounds, delayMs);

    current = {
      ...current,
      salvagers: current.salvagers.map((m) =>
        m.sustainedTarget && m.sustainedTarget !== sporedId ? { ...m, sustainedTarget: null } : m,
      ),
    };

    const ow = getEligibleOverwatchSalvagers(current, st);
    const inAttackRange = isSporedInAttackRange(current, st, meleeSalvagerId);
    const shouldOfferCp =
      current.reactionsEnabled &&
      current.cp > 0 &&
      inAttackRange &&
      !ai.cpPromptOfferedThisTurn;

    if (!shouldOfferCp && ow.length === 0) {
      if (meleeSalvagerId) {
        const res = resolvePendingMelee(sporedId, meleeSalvagerId);
        return { ...res, sounds: [...sounds, ...res.sounds] };
      }
      return out(current, sounds, delayMs);
    }

    ai.overwatchTargetId = sporedId;
    ai.pendingMeleeSalvagerId = meleeSalvagerId;
    ai.overwatchQueue = ow;
    if (shouldOfferCp) {
      ai.cpPromptOfferedThisTurn = true;
      current = {
        ...current,
        reaction: {
          sporedId,
          stage: 'CP',
          overwatchIds: ow,
          selectedIds: ow,
        },
      };
    }
    return out(current, sounds, delayMs);
  };

  // 0. Tirs d'Alerte en attente, puis assaut au corps-à-corps déclaré
  if (ai.overwatchTargetId) {
    const target = current.spored.find((s) => s.id === ai.overwatchTargetId && s.alive);
    if (!target) {
      ai.overwatchQueue = [];
      ai.overwatchTargetId = null;
      ai.pendingMeleeSalvagerId = null;
      return stepAiTurn({ ...current, ai }, deps);
    }

    while (ai.overwatchQueue.length > 0) {
      const salvagerId = ai.overwatchQueue.shift()!;
      const salvager = current.salvagers.find((m) => m.id === salvagerId && m.alive && canOverwatchShoot(m));
      if (
        salvager &&
        hasLineOfSight(
          current,
          salvager.x,
          salvager.y,
          salvager.dir,
          target.x,
          target.y,
          targetRangeAgainst(target, weaponOverwatchRange(getRangedWeapon(salvager))),
        )
      ) {
        const res = fireRiveterAt(current, salvager.id, target.id, true, { rng });
        let after = res.state;
        const afterSalvager = after.salvagers.find((m) => m.id === salvager.id && m.alive);
        if (
          after.phase !== 'GAMEOVER' &&
          after.reactionsEnabled &&
          afterSalvager?.jammed &&
          after.cp >= RULES.salvagerCosts.unjam
        ) {
          after = {
            ...after,
            reaction: {
              sporedId: target.id,
              stage: 'UNJAM',
              unjamSalvagerId: salvager.id,
              overwatchIds: [],
              selectedIds: [],
            },
          };
        }
        return out(after, res.sounds, 280);
      }
    }

    const meleeSalvagerId = ai.pendingMeleeSalvagerId;
    const sporedId = ai.overwatchTargetId;
    ai.overwatchTargetId = null;
    ai.pendingMeleeSalvagerId = null;
    if (meleeSalvagerId) return resolvePendingMelee(sporedId, meleeSalvagerId);
    return stepAiTurn({ ...current, ai }, deps);
  }

  // 1. Renforts : nouveaux Échos en réserve devant les brèches d'entrée (bruit + cadence par tour, sans vivier)
  if (ai.stage === 'REINFORCE') {
    const balance = current.mission.balance;
    const isDuel = current.mission.id.startsWith('duel_');
    const reserveCount = (i: number) => current.blipReserve.filter((r) => r.entryIndex === i).length;
    const openEntries = current.entryPoints
      .map((p, i) => ({ p, i }))
      .filter(
        ({ p, i }) =>
          !isEntrySealed(current, p.x, p.y) && reserveCount(i) < RULES.entryReserveMax,
      );
    let desiredReinforce: number;
    if (isDuel) {
      desiredReinforce = 0;
    } else if (balance) {
      const activeEnemies =
        current.spored.filter((s) => s.alive).length +
        current.blips.filter((b) => b.alive).reduce((acc, b) => acc + b.count, 0) +
        current.blipReserve.reduce((acc, b) => acc + b.count, 0);
      desiredReinforce =
        activeEnemies >= balance.maxActiveSpored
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
    const bossIsMother =
      current.mission.winType === 'ASSASSINATION' &&
      current.mission.boss?.presetId === MOTHER_ENEMY_PRESET_ID;
    let motherQueued =
      current.motherDeployed ||
      current.blipReserve.some((r) => r.presets?.[0] === MOTHER_ENEMY_PRESET_ID) ||
      current.blips.some((b) => b.alive && b.presets?.[0] === MOTHER_ENEMY_PRESET_ID);

    if (desiredReinforce > 0 && pool.length > 0) {
      for (let i = 0; i < desiredReinforce && pool.length > 0; i++) {
        const spawnProb = computeSpawnProbability(current.noise ?? 0);
        if (spawnProb <= 0 || rng() >= spawnProb) continue;

        const { p, i: entryIndex } = pool.splice(Math.floor(rng() * pool.length), 1)[0];
        const draw = drawBlipValue(current, rng);
        current = draw.state;
        const allowMother =
          Boolean(current.mission.myceliumMother) &&
          !bossIsMother &&
          !motherQueued &&
          draw.value === 3;
        const presets = drawReinforcementPresets(current.mission, draw.value, rng, allowMother);
        if (presets.length === 0) break;
        if (presets[0] === MOTHER_ENEMY_PRESET_ID) {
          motherQueued = true;
        }

        const near = current.salvagers.some(
          (m) => m.alive && chebyshev(m.x, m.y, p.x, p.y) <= RULES.entryLockDistance,
        );
        if (near) locked++;
        const blipCount =
          presets[0] === MOTHER_ENEMY_PRESET_ID ? 3 : presets.length;
        added.push({
          id: 'b' + current.nextEntityId,
          count: blipCount,
          entryIndex,
          availableTurn: near ? current.turn + 1 : current.turn,
          presets,
        });
        current = { ...current, nextEntityId: current.nextEntityId + 1 };
        current = appendEffect(current, { type: 'RADAR_PING', x: p.x, y: p.y, color: '#84cc16' }, 600);
        sounds.push('PING');
      }
    }
    current = { ...current, blipReserve: [...current.blipReserve, ...added] };

    if (added.length > 0) {
      current = appendLog(
        current,
        `📡 Lidar : ${added.length} signal(aux) de spores aux brèches d'entrée${
          locked ? ` (${locked} retardé(s) par la proximité d'un Ferrailleur)` : ''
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

  // 2. Activation des Échos (entrée depuis la réserve comprise)
  if (ai.stage === 'BLIPS') {
    const finishBlip = () => {
      const id = ai.activeBlipId;
      ai.activeBlipId = null;
      const blip = current.blips.find((b) => b.id === id && b.alive);
      if (!id || !blip) return;
      const deferred = ai.deferredIds ?? [];
      if (
        !ai.activeHasActed &&
        ai.activeBlipAp === RULES.sporedAp &&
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
          ai.stage = 'SPORED';
          for (const s of current.spored) {
            if (!s.alive || s.alphaCommitted || !getEnemyProfile(s).alpha) continue;
            if (isAlphaReadyToCharge(current, s)) {
              const hadPotentialAllies = canAlphaExpectAllies(current, s.id);
              const rallied = countAlphaRalliedAllies(current, s);
              current = {
                ...current,
                spored: current.spored.map((u) =>
                  u.id === s.id ? { ...u, alphaCommitted: true } : u,
                ),
              };
              if (hadPotentialAllies) {
                current = appendLog(
                  current,
                  rallied >= 2
                    ? `🍄 ${capitalize(getEnemyProfile(s).definite)} rallie ${rallied} alliés et lance l’assaut !`
                    : `🍄 ${capitalize(getEnemyProfile(s).definite)} rompt sa temporisation et passe à l’assaut !`,
                  'fungal',
                );
              }
            }
          }
          ai.sporedQueue = sortSporedActivationOrder(
            current,
            current.spored.filter((s) => s.alive && !s.actedThisTurn),
          );
          ai.activeSporedId = null;
          return stepAiTurn({ ...current, ai }, deps);
        }

        const nextId = ai.blipQueue.shift()!;
        if (!current.salvagers.some((m) => m.alive)) continue;

        const reserve = current.blipReserve.find((r) => r.id === nextId);
        if (reserve) {
          const entry = current.entryPoints[reserve.entryIndex];
          if (
            !entry ||
            isEntrySealed(current, entry.x, entry.y) ||
            isOccupied(current, entry.x, entry.y) ||
            !isWalkableTile(current, entry.x, entry.y) ||
            current.fireTiles[`${entry.x},${entry.y}`] ||
            isBlipForbiddenTile(current, entry.x, entry.y)
          ) {
            continue; // La brèche est scellée, bloquée ou surveillée : l'Écho reste en réserve.
          }
          const blip: Blip = {
            id: reserve.id,
            x: entry.x,
            y: entry.y,
            count: reserve.count,
            alive: true,
            ...(reserve.presets ? { presets: reserve.presets } : {}),
          };
          current = {
            ...current,
            blipReserve: current.blipReserve.filter((r) => r.id !== reserve.id),
            blips: [...current.blips, blip],
          };
          current = appendEffect(current, { type: 'RADAR_PING', x: entry.x, y: entry.y, color: '#84cc16' }, 400);
          ai.activeBlipId = blip.id;
          ai.activeBlipAp = RULES.sporedAp - RULES.sporedCosts.enter;
          ai.activeTarget = null;
          ai.activeHasActed = true;
          return out(current, ['PING'], 200);
        }

        const blip = current.blips.find((b) => b.id === nextId && b.alive);
        if (!blip) continue;

        // Révélation volontaire AVANT de dépenser le moindre PA : si une attaque est
        // possible ce tour-ci, ou si l'Écho attend depuis trop longtemps (mode assaut).
        const field = computeSalvagerDistanceField(current);
        const idle = blip.idleTurns ?? 0;
        const aggressive = idle >= AI_PATIENCE_TURNS;
        const revealsMother =
          blip.count === 3 && Boolean(current.mission.myceliumMother) && !current.motherDeployed;
        const revealProfile = revealsMother
          ? getEnemyProfileOf(enemyCompositionOf(MOTHER_ENEMY_PRESET_ID))
          : getDefaultEnemyProfile();
        const asSpored = planSpored(current, blip, revealProfile.ap, {
          field,
          aggressive,
          enemy: revealProfile,
        });
        if (asSpored.kind === 'ATTACK' || (aggressive && asSpored.kind === 'MOVE')) {
          const res = convertBlipToSpored(current, blip.id, true, 'SPORED');
          return out(res.state, res.sounds, 260);
        }

        ai.activeBlipId = blip.id;
        ai.activeBlipAp = RULES.sporedAp;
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

      const field = computeSalvagerDistanceField(current);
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
        if (doorObj && (doorObj.welded || (!doorObj.open && isDoorGroupAdjacentToFire(current, edgeKey)))) {
          finishBlip();
          continue;
        }
        current = {
          ...current,
          doors: setDoorState(current.doors, edgeKey, { open: true }),
          blips: current.blips.map((b) => (b.id === blip.id ? { ...b, dir: step.dir } : b)),
        };
        ai.activeBlipAp -= RULES.sporedCosts.door;
        // Ouvrir le sas peut dévoiler l'Écho : conversion involontaire, hôtes inactifs.
        const reveal = checkSalvagerRevealBlips({ ...current, ai });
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
      ai.activeBlipAp -= RULES.sporedCosts.step;
      const blipEntersFire = moved.fireTiles[`${step.x},${step.y}`];
      const blipBurned = blipEntersFire
        ? resolveAttack(
            {
              kind: 'RANGED',
              attacker: { body: D100_BODIES.salvager_standard, armor: D100_ARMORS.HEAVY },
              defender: buildSporedSnapshot({}),
              launcher: D100_LAUNCHERS.torch_purger,
              ammo: D100_AMMUNITIONS.ammo_thermal_gel,
              distance: 0,
              coverPenalty: 0,
            },
            rng,
          ).finalDefenderHP <= 0
        : false;
      if (blipBurned) {
        current = {
          ...moved,
          blips: moved.blips.map((b) => (b.id === blip.id ? { ...b, alive: false } : b)),
          kills: moved.kills + blip.count,
        };
        ai.activeBlipId = null;
        ai.activeBlipAp = 0;
        current = appendLog(
          current,
          `🔥 Un écho pénètre dans les flammes : ${blip.count} Sporulé(s) calciné(s).`,
          'fire',
        );
        current = evaluateEndConditions(current, { type: 'KILL' });
        return out(current, ['SCREECH'], 220);
      }
      const movedBlip = moved.blips.find((b) => b.id === blip.id)!;
      if (isBlipSpotted(moved, movedBlip) || isBlipForbiddenTile(moved, movedBlip.x, movedBlip.y)) {
        // Détection accidentelle : l'Écho recule sur sa dernière case valide et perd ses PA.
        ai.activeBlipAp = 0;
        finishBlip();
        continue;
      }
      current = moved;
      return out(current, [], 140);
    }
  }

  // 3. Activation des Sporulés révélés
  if (ai.stage === 'SPORED') {
    const finishSpored = () => {
      const id = ai.activeSporedId;
      ai.activeSporedId = null;
      const st = current.spored.find((s) => s.id === id && s.alive);
      if (!id || !st) return;
      const deferred = ai.deferredIds ?? [];
      const isTemporizingAlpha = getEnemyProfile(st).alpha && !st.alphaCommitted;
      if (
        !isTemporizingAlpha &&
        !ai.activeHasActed &&
        st.ap === getEnemyProfile(st).ap &&
        !deferred.includes(id) &&
        ai.sporedQueue.length > 0
      ) {
        ai.deferredIds = [...deferred, id];
        ai.sporedQueue.push(id);
        current = {
          ...current,
          spored: current.spored.map((s) => (s.id === id ? { ...s, actedThisTurn: false } : s)),
        };
        return;
      }
      const idleTurns = ai.activeHasActed ? 0 : (st.idleTurns ?? 0) + 1;
      const alphaWaitTurns =
        getEnemyProfile(st).alpha && !st.alphaCommitted
          ? (st.alphaWaitTurns ?? 0) + 1
          : st.alphaWaitTurns;
      current = {
        ...current,
        spored: current.spored.map((s) =>
          s.id === id
            ? {
                ...s,
                idleTurns,
                ...(alphaWaitTurns !== undefined ? { alphaWaitTurns } : {}),
              }
            : s,
        ),
      };
    };

    const updateSpored = (id: string, patch: Partial<Spored>) => {
      current = {
        ...current,
        spored: current.spored.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      };
    };

    while (true) {
      if (!ai.activeSporedId) {
        if (ai.sporedQueue.length === 0) {
          ai.stage = 'FINISH_TURN';
          return stepAiTurn({ ...current, ai }, deps);
        }

        const nextSporedId = ai.sporedQueue.shift()!;
        const st = current.spored.find(
          (s) => s.id === nextSporedId && s.alive && !s.actedThisTurn,
        );
        if (!st) continue;
        const apPenalty = st.d100?.pendingApPenalty ?? 0;
        const baseAp = getSporedMaxAp(st);
        const startingAp = apPenalty > 0 ? Math.max(1, baseAp - apPenalty) : baseAp;
        updateSpored(st.id, {
          ap: startingAp,
          actedThisTurn: true,
          ...(apPenalty > 0 && st.d100
            ? { d100: { ...st.d100, pendingApPenalty: 0 } }
            : {}),
        });
        if (apPenalty > 0) {
          current = appendLog(
            current,
            `💫 ${getEnemyProfile(st).definite} est étourdi (-${apPenalty} PA).`,
            'muted',
          );
        }
        ai.activeSporedId = st.id;
        ai.activeTarget = null;
        ai.activeHasActed = false;
      }

      const st = current.spored.find((s) => s.id === ai.activeSporedId && s.alive);
      if (!st) {
        ai.activeSporedId = null;
        continue;
      }
      if (st.ap <= 0 || !current.salvagers.some((m) => m.alive)) {
        finishSpored();
        continue;
      }

      const enemyProfile = getEnemyProfile(st);
      const field = computeSalvagerDistanceField(current, {
        includeWeldedDoors: enemyProfile.canBreakDoors,
      });
      const temporize = enemyProfile.alpha && !st.alphaCommitted;
      const rallyAlpha = !enemyProfile.alpha ? findNearestTemporizingAlpha(current, st) : null;
      const plan = planSpored(current, st, st.ap, {
        field,
        previousTarget: ai.activeTarget,
        aggressive: !temporize,
        enemy: enemyProfile,
        temporize,
        unitId: st.id,
        ...(rallyAlpha
          ? {
              rallyTarget: { x: rallyAlpha.x, y: rallyAlpha.y },
              rallyField: computeDistanceFieldFromTargets(current, [rallyAlpha], {
                includeWeldedDoors: enemyProfile.canBreakDoors,
              }),
            }
          : {}),
      });

      if (plan.kind === 'WAIT') {
        finishSpored();
        continue;
      }
      ai.activeHasActed = true;

      // Attaque depuis la position actuelle (sas fermé devant : l'ouvrir d'abord)
      if (plan.kind === 'ATTACK' && !plan.node.firstStep) {
        ai.activeTarget = null;
        const target = current.salvagers.find((m) => m.id === plan.salvagerId)!;
        if (isDoorClosedBetween(current, st.x, st.y, target.x, target.y)) {
          const edgeKey = getEdgeKey(st.x, st.y, target.x, target.y);
          if (current.doors[edgeKey]?.welded) {
            finishSpored();
            continue;
          }
          current = {
            ...current,
            doors: setDoorState(current.doors, edgeKey, { open: true }),
          };
          updateSpored(st.id, { ap: st.ap - RULES.sporedCosts.door });
          return afterSporedAction(st.id, null, ['DOOR'], 220);
        }
        updateSpored(st.id, { ap: st.ap - RULES.sporedCosts.attack });
        return afterSporedAction(st.id, target.id, [], 200);
      }

      ai.activeTarget = { x: plan.node.x, y: plan.node.y };
      const step = plan.node.firstStep!;
      if (step.kind === 'BREAK_DOOR') {
        const edgeKey = getEdgeKey(st.x, st.y, step.tx, step.ty);
        const doorObj = current.doors[edgeKey];
        const wasWelded = Boolean(doorObj?.welded);
        const center = doorObj ? getDoorEdgeCenter(doorObj) : null;
        current = addNoise(
          {
            ...current,
            doors: setDoorState(current.doors, edgeKey, {
              open: true,
              destroyed: true,
              welded: false,
              hp: 0,
            }),
          },
          NOISE_EMISSIONS.doorBreakBySpored,
        );
        updateSpored(st.id, { dir: step.dir, ap: 0 });
        current = withShake(current, 6, 260);
        if (center) {
          current = appendEffect(current, { type: 'MELEE_SLASH', x: center.x, y: center.y }, 260);
          current = appendEffect(
            current,
            { type: 'KILL_BURST', x: center.x, y: center.y, color: wasWelded ? '#fb923c' : '#94a3b8' },
            360,
          );
          current = appendFloatingText(current, center.x, center.y, '💥 SAS BRISÉ', '#fb923c');
        }
        current = appendLog(
          current,
          `💥 ${capitalize(enemyProfile.definite)} enfonce et brise le sas${wasWelded ? ' soudé' : ''} !`,
          'danger',
        );
        return afterSporedAction(st.id, null, ['MELEE', 'DOOR'], 260);
      }
      if (step.kind === 'DOOR') {
        const edgeKey = getEdgeKey(st.x, st.y, step.tx, step.ty);
        const doorObj = current.doors[edgeKey];
        if (doorObj && (doorObj.welded || (!doorObj.open && isDoorGroupAdjacentToFire(current, edgeKey)))) {
          finishSpored();
          continue;
        }
        current = {
          ...current,
          doors: setDoorState(current.doors, edgeKey, { open: true }),
        };
        updateSpored(st.id, { dir: step.dir, ap: st.ap - step.cost });
        return afterSporedAction(st.id, null, ['DOOR'], 220);
      }
      if (step.kind === 'TURN') {
        updateSpored(st.id, { dir: step.dir, ap: st.ap - step.cost });
        return afterSporedAction(st.id, null, [], 120);
      }
      updateSpored(st.id, { x: step.x, y: step.y, dir: step.dir, ap: st.ap - step.cost });
      const fireCheck = resolveSporedFireStep(current, st.id, step.x, step.y, rng);
      current = fireCheck.state;
      if (fireCheck.killed) {
        ai.activeSporedId = null;
        return out(current, fireCheck.sounds, 220);
      }
      return afterSporedAction(st.id, null, [], 160);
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
    noise: decayNoise(current.noise ?? 0),
    turn: current.turn + 1,
    isAnimating: false,
    ai: null,
  };

  current = evaluateEndConditions(current, { type: 'TURN_END' });
  if (current.phase === 'GAMEOVER') {
    const endSounds: SoundId[] = current.gameOver?.victory ? ['SCREECH'] : [];
    return { state: current, sounds: endSounds, delayMs: 0, done: true };
  }

  const nextSalvagerTurn = beginSalvagerTurnCore(current);
  return {
    state: nextSalvagerTurn.state,
    sounds: nextSalvagerTurn.sounds,
    delayMs: 0,
    done: true,
  };
}

/**
 * Joue la phase Sporulée jusqu'au bout. Les fenêtres de réaction sont passées et les
 * placements faits automatiquement (tests, simulations).
 */
export function runAiTurnToCompletion(
  state: GameState,
  deps: EngineDeps = {},
  maxSteps = 800,
): { state: GameState; sounds: SoundId[]; steps: number } {
  let current = state.phase === 'SPORED' ? state : initAiTurn(state);
  const sounds: SoundId[] = [];
  let steps = 0;

  while (steps < maxSteps) {
    if (current.placement) current = autoPlaceSpored(current);
    if (current.reaction) current = passReaction(current);
    const res = stepAiTurn(current, deps);
    current = res.state;
    sounds.push(...res.sounds);
    steps++;
    if (res.done && !current.placement) break;
  }

  return { state: current, sounds, steps };
}
