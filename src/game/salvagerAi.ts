/**
 * IA des Ferrailleurs (camp du joueur) : politique gloutonne par heuristiques.
 *
 * Pure et déterministe : aucune horloge, aucun hasard propre. À état égal, même décision.
 * L'appelant boucle sur `chooseSalvagerAction` pendant la phase `SALVAGERS` (une action par
 * appel, appliquée via `applyGameAction`) jusqu'à `END_SALVAGER_TURN`, et sur `chooseReaction`
 * pendant les fenêtres de réaction et de placement de la phase Sporulée.
 *
 * Chaque action émise est validée au préalable par `checkSalvagerAction` (la même source que
 * le moteur) : l'IA ne propose que des actions que le moteur accepte.
 */
import {
  canSalvagerUseFreeTurn,
  checkSalvagerAction,
  getActionCost,
  getActionCostForSalvager,
  getFrontAlly,
  getSalvagerTurnCost,
  type ActionContext,
} from './actions';
import {
  DIR_DX,
  DIR_DY,
  NEIGHBOR_OFFSETS,
  chebyshev,
  getEdgeKey,
  getLadderPartner,
  getSectionTiles,
  isDoorAdjacentToFire,
  isDoorClosedBetween,
  isEntryInSealRange,
  isEntrySealed,
  isFireTile,
  isOccupied,
  isWalkableTile,
  sameSection,
} from './board';
import { checkTorchTarget } from './combat';
import {
  buildD100TargetPreview,
  buildSalvagerSnapshot,
  buildSporedSnapshot,
  estimateD100KillChance,
  getD100TorchHitChance,
  getHitPreview,
  resolveMeleeWeaponForSalvager,
  resolveMeleeWeaponForSpored,
} from './d100';
import { getEnemyProfile } from './enemyProfile';
import { applyAiStep, applyGameAction } from './engine';
import {
  canPassBetween,
  computeAllEnemyThreats,
  computeEnemyReach,
  getGrapplingSpored,
  getMeleeTargetForSalvager,
  getStepNeighbors,
  getVisibleSporedForSalvager,
  hasLineOfSight,
  isDirectlyInFront,
  isInFrontArc,
} from './pathfinding';
import { RULES } from './rules';
import { getActionableLootForSalvager, isLootInRangeForSalvager } from './loot';
import { getEffectiveExtractionZone, isInExtractionZone } from './victory/boxRetrieval';
import { getEffectiveHoldZone, isHoldZoneOccupied } from './victory/defendZone';
import { requiresPostObjectiveExtraction } from './victory/extractAfterObjective';
import { getEffectiveInfestedSectors, getRemainingInfestedSectors } from './victory/purgeRoom';
import type {
  AllEnemyThreats,
  Direction,
  GameAction,
  GameEvent,
  GameState,
  LootItem,
  MoveType,
  Point,
  Salvager,
  Spored,
} from './types';
import {
  getRangedWeapon,
  getWeaponDef,
  isAreaWeapon,
  isDirectWeapon,
  weaponOverwatchRange,
  weaponRange,
} from './weapons';

// ---------------------------------------------------------------------------
// Profils
// ---------------------------------------------------------------------------

export type SalvagerAiProfileId = 'prudent' | 'offensif';

/** Poids et seuils d'une politique d'IA (exposés pour l'équilibrage). */
export interface SalvagerAiPolicy {
  id: SalvagerAiProfileId;
  label: string;
  weights: {
    /** Valeur d'un Sporulé abattu. */
    kill: number;
    /** Coût d'un Ferrailleur perdu. */
    death: number;
    /** Valeur d'un pas utile vers l'objectif du contrat. */
    objective: number;
    /** Surcoût de chemin pour chaque case couverte par un Sporulé. */
    danger: number;
    /** Surcoût de chemin pour la case d'un équipier pas encore activé (il bougera peut-être). */
    allyBlock: number;
  };
  /** Score minimal d'une attaque (tir, mêlée, chalumeau) pour être tentée. */
  minAttackScore: number;
  /** PA gardés pour l'Alerte quand le pas suivant mène dans une case couverte. */
  stanceApReserve: number;
  /** PC conservés pour la phase Sporulée (hors action décisive). */
  cpReserve: number;
  /** Relance des PC par le Chef d'équipe si le tirage est inférieur ou égal. */
  rerollCpAtOrBelow: number;
  /** Cibles minimales dans une section pour un tir de Chalumeau (hors purge). */
  torchMinTargets: number;
  /** En réaction, distance (cases) en deçà de laquelle un Sporulé justifie un PC. */
  reactionRange: number;
  /** En réaction, chance minimale (%) d'abattre la cible pour dépenser un PC. */
  reactionMinHit: number;
  /** Rayon d'escorte autour du porteur de la Boîte Noire ou de l'objectif. */
  escortRadius: number;
  /** Autorise la tentative de récupération du butin optionnel (`PICKUP_LOOT`). */
  attemptLoot?: boolean;
  /** Seuil maximal de danger local toléré pour ramasser ou dévier vers un butin. */
  maxLootDanger?: number;
  /** Coût maximal en PA (détour) pour aller chercher un butin optionnel. */
  maxLootDetourAp?: number;
}

export interface SalvagerAiOptions {
  /** Surcharge : autorise le bot à tenter de ramasser le butin optionnel (`PICKUP_LOOT`). */
  attemptLoot?: boolean;
}

export const SALVAGER_AI_PROFILES: Readonly<Record<SalvagerAiProfileId, SalvagerAiPolicy>> = {
  prudent: {
    id: 'prudent',
    label: 'Prudent',
    weights: { kill: 10, death: 30, objective: 4, danger: 1.5, allyBlock: 4 },
    minAttackScore: 2,
    stanceApReserve: 2,
    cpReserve: 2,
    rerollCpAtOrBelow: 2,
    torchMinTargets: 2,
    reactionRange: 3,
    reactionMinHit: 30,
    escortRadius: 2,
  },
  offensif: {
    id: 'offensif',
    label: 'Offensif',
    weights: { kill: 14, death: 18, objective: 6, danger: 0.4, allyBlock: 3 },
    minAttackScore: 1.5,
    stanceApReserve: 2,
    cpReserve: 0,
    rerollCpAtOrBelow: 2,
    torchMinTargets: 1,
    reactionRange: 6,
    reactionMinHit: 25,
    escortRadius: 3,
  },
};

const DEFAULT_POLICY = SALVAGER_AI_PROFILES.prudent;

// ---------------------------------------------------------------------------
// Contexte d'un appel
// ---------------------------------------------------------------------------

const REACTOR_TILE = 3;
const ENTRY_TILE = 5;
/** Bonus d'une action qui remporte immédiatement le contrat. */
const WIN_SCORE = 1000;

interface Ctx {
  state: GameState;
  policy: SalvagerAiPolicy;
  attemptLoot: boolean;
  /** Vrai une fois l'objectif principal accompli sur un contrat exigeant l'extraction. */
  extractingAfterObjective: boolean;
  /** Vrai lorsque l'objectif est devenu impossible et que l'escouade se replie en urgence. */
  emergencyRetreating: boolean;
  threats: AllEnemyThreats;
  alive: Salvager[];
  /** Ferrailleur chargé de l'objectif (Chalumeau, coureur ou porteur de la Boîte Noire). */
  primaryId: string | null;
  /** Boîte Noire : distances (en pas) depuis la zone d'extraction, null sinon. */
  extDist: Map<string, number> | null;
  /** Boîte Noire au sol : distances (en pas) depuis la boîte, null sinon. */
  boxDist: Map<string, number> | null;
}

type Category = 'WIN' | 'ATTACK' | 'MOVE' | 'STANCE';

interface Candidate {
  action: GameAction;
  /** Coût en PA (0 pour une action gratuite). */
  cost: number;
  score: number;
  category: Category;
  /** Coût restant jusqu'à l'objectif (tri des déplacements). */
  goalCost?: number;
  /** Peut être financée par des PC au-delà de la réserve (action décisive). */
  decisive?: boolean;
}

const key = (x: number, y: number) => `${x},${y}`;

/**
 * Projette l'état du jeu sur la vue strictement visible par un joueur humain :
 * - Échos (`blips`) : position radar `?` uniquement — masque `count`, `presets`, `dir`, `idleTurns` ;
 * - Réserve hors plateau (`blipReserve`) : masque `count`, `presets` et échéance exacte (seul
 *   l'état prêt vs verrouillé est affiché sur les pastilles de brèche) ;
 * - Sporulés révélés (`spored`) : masque l'état interne de l'IA adverse (`idleTurns`,
 *   `alphaWaitTurns`, `alphaCommitted`, `spawnOrigin`) ;
 * - Pioche d'échos (`blipDeck`), état interne IA (`ai`), graine PRNG et vivier neutralisés.
 */
export function projectPlayerVisibleState(state: GameState): GameState {
  return {
    ...state,
    ai: null,
    blipDeck: [],
    enemySeed: 0,
    rngState: 0,
    creaturePool: { total: 0, remaining: 0, counts: {} },
    blips: state.blips.map((b) => ({
      id: b.id,
      x: b.x,
      y: b.y,
      count: 1,
      alive: b.alive,
    })),
    blipReserve: state.blipReserve.map((r) => ({
      id: r.id,
      count: 1,
      entryIndex: r.entryIndex,
      availableTurn: r.availableTurn > state.turn ? state.turn + 1 : state.turn,
    })),
    spored: state.spored.map((s) => ({
      id: s.id,
      x: s.x,
      y: s.y,
      dir: s.dir,
      ap: s.ap,
      actedThisTurn: s.actedThisTurn,
      alive: s.alive,
      ...(s.composition ? { composition: s.composition } : {}),
      ...(s.d100 ? { d100: s.d100 } : {}),
      ...(s.duelModifiers ? { duelModifiers: s.duelModifiers } : {}),
    })),
  };
}

function isExtractingAfterObjective(state: GameState): boolean {
  return Boolean(state.objectiveComplete) && requiresPostObjectiveExtraction(state.mission);
}

function isEmergencyRetreating(state: GameState): boolean {
  return Boolean(state.objectiveImpossible) && !state.objectiveComplete;
}

function isRetreatingToExtraction(state: GameState): boolean {
  return isExtractingAfterObjective(state) || isEmergencyRetreating(state);
}

function buildCtx(state: GameState, policy: SalvagerAiPolicy, options?: SalvagerAiOptions): Ctx {
  const attemptLoot = options?.attemptLoot ?? policy.attemptLoot ?? false;
  const alive = state.salvagers.filter((m) => m.alive);
  const box = state.mission.winType === 'BOX_RETRIEVAL';
  const extractingAfterObjective = isExtractingAfterObjective(state);
  const emergencyRetreating = isEmergencyRetreating(state);
  const extracting = box || extractingAfterObjective || emergencyRetreating;
  const extDist = extracting ? distanceField(state, getEffectiveExtractionZone(state)) : null;
  const boxDist = box && state.blackBoxPos ? distanceField(state, [state.blackBoxPos]) : null;
  let objDist: Map<string, number> | null = null;
  if (!state.objectiveComplete && !state.objectiveImpossible) {
    if (state.mission.winType === 'ASSASSINATION') {
      const boss = state.bossId ? state.spored.find((s) => s.id === state.bossId && s.alive) : null;
      const targets = boss ? [boss] : (state.mission.bossRoomTiles ?? []);
      if (targets.length > 0) objDist = distanceField(state, targets);
    } else if (state.mission.winType === 'SECURE') {
      const unsealed = state.entryPoints.filter((ep) => !isEntrySealed(state, ep.x, ep.y));
      if (unsealed.length > 0) objDist = distanceField(state, unsealed);
    } else if (state.mission.winType === 'DEFEND') {
      const holdTiles = getEffectiveHoldZone(state);
      if (holdTiles.length > 0) objDist = distanceField(state, holdTiles);
    }
  }
  return {
    state,
    policy,
    attemptLoot,
    extractingAfterObjective,
    emergencyRetreating,
    threats: computeThreats(state),
    alive,
    primaryId: pickPrimary(state, alive, boxDist, extDist, objDist),
    extDist,
    boxDist,
  };
}

/**
 * Distances en pas depuis `sources`, sas franchissables. Les unités sont ignorées : un équipier
 * ou un Sporulé en travers ne rend pas l'objectif inaccessible, il se déplacera.
 */
function distanceField(state: GameState, sources: readonly Point[]): Map<string, number> {
  const dist = new Map<string, number>();
  const queue: Point[] = [];
  for (const p of sources) {
    const k = key(p.x, p.y);
    if (dist.has(k)) continue;
    dist.set(k, 0);
    queue.push(p);
  }
  for (let h = 0; h < queue.length; h++) {
    const cur = queue[h];
    const d = dist.get(key(cur.x, cur.y))!;
    for (const n of getStepNeighbors(state, cur.x, cur.y, true)) {
      const k = key(n.x, n.y);
      if (dist.has(k)) continue;
      dist.set(k, d + 1);
      queue.push({ x: n.x, y: n.y });
    }
  }
  return dist;
}

function distAt(field: Map<string, number> | null, p: Point): number {
  return field?.get(key(p.x, p.y)) ?? Infinity;
}

/** Cases à `r` pas au plus de `c` (sas franchissables, unités ignorées), `c` exclue. */
function tilesWithinSteps(state: GameState, c: Point, r: number): Set<string> {
  const dist = new Map<string, number>([[key(c.x, c.y), 0]]);
  const queue: Point[] = [c];
  for (let h = 0; h < queue.length; h++) {
    const cur = queue[h];
    const d = dist.get(key(cur.x, cur.y))!;
    if (d >= r) continue;
    for (const n of getStepNeighbors(state, cur.x, cur.y, true)) {
      const k = key(n.x, n.y);
      if (dist.has(k)) continue;
      dist.set(k, d + 1);
      queue.push({ x: n.x, y: n.y });
    }
  }
  dist.delete(key(c.x, c.y));
  return new Set(dist.keys());
}

/**
 * Zones couvertes par la Verdure lors de sa prochaine phase : portée des Sporulés révélés
 * (`computeAllEnemyThreats`), étendue d'une case pour les Échos radar (`?`) et pour les brèches
 * affichant un signal prêt (non verrouillé) au tour en cours.
 */
function computeThreats(state: GameState): AllEnemyThreats {
  const base = computeAllEnemyThreats(state);
  const blipTiles = new Set(base.blipTiles);
  const sources: Point[] = state.blips.filter((b) => b.alive);
  for (const r of state.blipReserve) {
    const entry = state.entryPoints[r.entryIndex];
    if (entry && !isEntrySealed(state, entry.x, entry.y) && r.availableTurn <= state.turn) {
      sources.push(entry);
    }
  }
  for (const src of sources) {
    const reach = computeEnemyReach(state, src.x, src.y, RULES.sporedAp + 1, false);
    reach.reachableTiles.forEach((k) => blipTiles.add(k));
    blipTiles.add(key(src.x, src.y));
  }
  return { ...base, blipTiles };
}

function aliveSpored(state: GameState): Spored[] {
  return state.spored.filter((s) => s.alive);
}

/** Distance (cases, Tchebychev) du Ferrailleur vivant le plus proche. */
function nearestSalvagerDist(ctx: Ctx, x: number, y: number): number {
  let best = Infinity;
  for (const m of ctx.alive) best = Math.min(best, chebyshev(m.x, m.y, x, y));
  return best;
}

/** Case couverte : atteignable par un Sporulé ou un Écho lors de la prochaine phase Sporulée. */
function isCovered(ctx: Ctx, x: number, y: number): boolean {
  const k = key(x, y);
  return ctx.threats.sporedTiles.has(k) || ctx.threats.blipTiles.has(k);
}

function enemiesExist(state: GameState): boolean {
  return (
    state.spored.some((s) => s.alive) ||
    state.blips.some((b) => b.alive) ||
    state.blipReserve.length > 0 ||
    state.entryPoints.some((ep) => !isEntrySealed(state, ep.x, ep.y))
  );
}

function tilesOfType(state: GameState, type: number): Point[] {
  const out: Point[] = [];
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) if (state.grid[y][x] === type) out.push({ x, y });
  }
  return out;
}

function pickPrimary(
  state: GameState,
  alive: Salvager[],
  boxDist: Map<string, number> | null,
  extDist?: Map<string, number> | null,
  objDist?: Map<string, number> | null,
): string | null {
  const mission = state.mission;
  if (isRetreatingToExtraction(state)) {
    let best: Salvager | null = null;
    let bestLen = Infinity;
    for (const m of alive) {
      const len = distAt(extDist ?? null, m);
      if (len < bestLen) {
        bestLen = len;
        best = m;
      }
    }
    return best?.id ?? alive[0]?.id ?? null;
  }
  if (mission.winType === 'PURGE_ROOM') {
    const isTorchCapable = (m: Salvager) => m.isTorch || isAreaWeapon(getRangedWeapon(m));
    const torch =
      alive.find((m) => isTorchCapable(m) && m.ammo > 0) ?? alive.find((m) => isTorchCapable(m));
    return torch?.id ?? null;
  }
  if (mission.winType === 'DEFEND') {
    if (isHoldZoneOccupied(state)) return null;
    let best: Salvager | null = null;
    let bestLen = Infinity;
    for (const m of alive) {
      const len = distAt(objDist ?? null, m);
      if (len < bestLen) {
        bestLen = len;
        best = m;
      }
    }
    return best?.id ?? alive[0]?.id ?? null;
  }
  if (mission.winType === 'BOX_RETRIEVAL') {
    const carrier = alive.find((m) => m.hasBlackBox);
    if (carrier) return carrier.id;
    // Le coureur : le Ferrailleur le plus proche de la boîte, équipiers en travers compris.
    let best: Salvager | null = null;
    let bestLen = Infinity;
    for (const m of alive) {
      const len = distAt(boxDist, m);
      if (len < bestLen) {
        bestLen = len;
        best = m;
      }
    }
    return best?.id ?? null;
  }
  if (mission.winType === 'ASSASSINATION' || mission.winType === 'SECURE') {
    let best: Salvager | null = null;
    let bestLen = Infinity;
    for (const m of alive) {
      const len = distAt(objDist ?? null, m);
      if (len < bestLen) {
        bestLen = len;
        best = m;
      }
    }
    return best?.id ?? alive[0]?.id ?? null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Objectifs
// ---------------------------------------------------------------------------

interface Goal {
  tiles: Set<string>;
  /** Atteindre ces cases remporte le contrat. */
  wins: boolean;
  /** Atteindre ces cases déclenche un repli d'urgence (`FAILED_EXTRACTED`). */
  retreat?: boolean;
}

/** Destination de survie active lorsque l'extraction est géométriquement inatteignable. */
function fallbackCombatGoal(ctx: Ctx, m: Salvager): Goal | null {
  const { state } = ctx;
  if (isCovered(ctx, m.x, m.y)) return null;
  const targets: Point[] = [...aliveSpored(state), ...state.blips.filter((b) => b.alive)];
  const pool = targets.length ? targets : state.entryPoints;
  const tiles = new Set<string>();
  for (const t of pool) for (const k of tilesAround(state, t, 1)) tiles.add(k);
  return tiles.size ? { tiles, wins: false } : null;
}

/** Cases libres dans un rayon `r` autour de `c`. */
function tilesAround(state: GameState, c: Point, r: number): Set<string> {
  const out = new Set<string>();
  for (let y = c.y - r; y <= c.y + r; y++) {
    for (let x = c.x - r; x <= c.x + r; x++) {
      if (isWalkableTile(state, x, y) && !(x === c.x && y === c.y)) out.add(key(x, y));
    }
  }
  return out;
}

/** Destination du Ferrailleur selon le type de contrat, ou null s'il doit tenir sa position. */
function goalFor(ctx: Ctx, m: Salvager): Goal | null {
  const { state, policy } = ctx;
  const mission = state.mission;
  if (ctx.extractingAfterObjective || ctx.emergencyRetreating) {
    const ext = getEffectiveExtractionZone(state);
    return ext.length
      ? {
          tiles: new Set(ext.map((p) => key(p.x, p.y))),
          wins: ctx.extractingAfterObjective,
          retreat: ctx.emergencyRetreating,
        }
      : null;
  }
  switch (mission.winType) {
    case 'PURGE_ROOM': {
      const remaining = getRemainingInfestedSectors(state);
      if (remaining.length === 0) return null;
      const runner = ctx.alive.find((u) => u.id === ctx.primaryId) ?? m;
      const dRunner = distanceField(state, [runner]);
      let targetSec = remaining[0];
      let bestSecDist = Infinity;
      for (const sec of remaining) {
        const d = Math.min(...sec.tiles.map((t) => distAt(dRunner, t)));
        if (d < bestSecDist) {
          bestSecDist = d;
          targetSec = sec;
        }
      }
      const inTargetSection = targetSec.tiles.some((t) => sameSection(state, m.x, m.y, t.x, t.y));
      if (m.id === ctx.primaryId && inTargetSection) {
        const outside = new Set<string>();
        for (const t of targetSec.tiles) {
          for (const [dx, dy] of NEIGHBOR_OFFSETS) {
            const nx = t.x + dx;
            const ny = t.y + dy;
            if (
              isWalkableTile(state, nx, ny) &&
              !targetSec.tiles.some((st) => sameSection(state, nx, ny, st.x, st.y))
            ) {
              outside.add(key(nx, ny));
            }
          }
        }
        if (outside.size > 0) return { tiles: outside, wins: false };
      }
      return { tiles: new Set(targetSec.tiles.map((p) => key(p.x, p.y))), wins: false };
    }
    case 'REACH_EXIT': {
      const room = tilesOfType(state, REACTOR_TILE);
      const reached = ctx.alive.filter((u) => state.grid[u.y][u.x] === REACTOR_TILE).length;
      if (state.grid[m.y][m.x] === REACTOR_TILE) return null;
      return {
        tiles: new Set(room.map((p) => key(p.x, p.y))),
        wins: reached + 1 >= Math.max(1, mission.winTarget),
      };
    }
    case 'BOX_RETRIEVAL': {
      if (m.hasBlackBox) {
        const ext = getEffectiveExtractionZone(state);
        return ext.length ? { tiles: new Set(ext.map((p) => key(p.x, p.y))), wins: true } : null;
      }
      const box = state.blackBoxPos;
      if (box && m.id === ctx.primaryId)
        return { tiles: new Set([key(box.x, box.y)]), wins: false };
      const carrier = ctx.alive.find((u) => u.hasBlackBox);
      if (carrier) {
        // Boîte récupérée : l'escorte se poste juste devant le porteur, sur la route de
        // l'extraction (sans le distancer), pour couvrir sa progression et recevoir la boîte.
        const dc = distAt(ctx.extDist, carrier);
        const tiles = new Set<string>();
        for (const k of tilesWithinSteps(state, carrier, policy.escortRadius + 1)) {
          if ((ctx.extDist?.get(k) ?? Infinity) < dc) tiles.add(k);
        }
        if (!tiles.size || tiles.has(key(m.x, m.y))) return null;
        return { tiles, wins: false };
      }
      if (!box) return null;
      if (chebyshev(m.x, m.y, box.x, box.y) <= policy.escortRadius) return null;
      return { tiles: tilesAround(state, box, policy.escortRadius), wins: false };
    }
    case 'KILL_COUNT': {
      // Les Sporulés chargent d'eux-mêmes : à portée de menace, on les attend en Alerte.
      if (isCovered(ctx, m.x, m.y)) return null;
      const targets: Point[] = [...aliveSpored(state), ...state.blips.filter((b) => b.alive)];
      const pool = targets.length ? targets : state.entryPoints;
      const tiles = new Set<string>();
      for (const t of pool) for (const k of tilesAround(state, t, 1)) tiles.add(k);
      return tiles.size ? { tiles, wins: false } : null;
    }
    case 'SURVIVE_TURNS':
      return null;
    case 'DEFEND': {
      const holdTiles = getEffectiveHoldZone(state);
      if (holdTiles.length === 0) return null;
      const holdSet = new Set(holdTiles.map((p) => key(p.x, p.y)));
      const doorwayHold = new Set<string>();
      const interiorHold = new Set<string>();
      for (const p of holdTiles) {
        let isDoorway = false;
        for (const [dx, dy] of NEIGHBOR_OFFSETS) {
          const nx = p.x + dx;
          const ny = p.y + dy;
          if (!holdSet.has(key(nx, ny)) && isWalkableTile(state, nx, ny)) {
            isDoorway = true;
            break;
          }
        }
        if (isDoorway) doorwayHold.add(key(p.x, p.y));
        else interiorHold.add(key(p.x, p.y));
      }
      const myKey = key(m.x, m.y);
      if (!holdSet.has(myKey)) {
        const dest = interiorHold.size > 0 ? interiorHold : holdSet;
        return { tiles: dest, wins: false };
      }
      // Si un allié attend encore dehors et que `m` bloque un seuil de porte, avancer à l'intérieur.
      if (doorwayHold.has(myKey) && ctx.alive.some((u) => !holdSet.has(key(u.x, u.y)))) {
        const freeInterior = new Set<string>();
        for (const k of interiorHold) {
          const [ix, iy] = k.split(',').map(Number);
          if (!isOccupied(state, ix, iy)) freeInterior.add(k);
        }
        if (freeInterior.size > 0) return { tiles: freeInterior, wins: false };
      }
      return null;
    }
    case 'ASSASSINATION': {
      const boss = state.bossId
        ? state.spored.find((s) => s.id === state.bossId && s.alive)
        : undefined;
      if (boss) {
        const nearby = tilesWithinSteps(state, boss, 2);
        if (nearby.has(key(m.x, m.y))) return null;
        return nearby.size ? { tiles: nearby, wins: false } : null;
      }
      const roomTiles = mission.bossRoomTiles ?? [];
      return roomTiles.length
        ? { tiles: new Set(roomTiles.map((p) => key(p.x, p.y))), wins: false }
        : null;
    }
    case 'SECURE': {
      const unsealed = state.entryPoints.filter((ep) => !isEntrySealed(state, ep.x, ep.y));
      if (unsealed.length === 0) return null;
      const inRange = unsealed.some((ep) => {
        if (!isEntryInSealRange(state, m, ep)) return false;
        const occupiedByEnemy =
          state.spored.some((s) => s.alive && s.x === ep.x && s.y === ep.y) ||
          state.blips.some((b) => b.alive && b.x === ep.x && b.y === ep.y);
        return !occupiedByEnemy;
      });
      if (inRange) return null;
      const tiles = new Set<string>();
      for (const ep of unsealed) {
        tiles.add(key(ep.x, ep.y));
        for (const [dx, dy] of NEIGHBOR_OFFSETS) {
          const nx = ep.x + dx;
          const ny = ep.y + dy;
          if (
            isWalkableTile(state, nx, ny) &&
            isEntryInSealRange(state, { x: nx, y: ny, alive: true }, ep)
          ) {
            tiles.add(key(nx, ny));
          }
        }
      }
      return tiles.size ? { tiles, wins: false } : null;
    }
  }
}

// ---------------------------------------------------------------------------
// Planification de déplacement (Dijkstra sur position + orientation)
// ---------------------------------------------------------------------------

type PlanFirst =
  | { kind: 'MOVE'; moveType: MoveType; x: number; y: number; cost: number }
  | { kind: 'TURN'; delta: -1 | 1; cost: number }
  | { kind: 'DOOR'; doorKey: string; cost: number }
  /** Le chemin optimal commence par une case occupée par un équipier : attendre. */
  | { kind: 'WAIT'; cost: number };

interface Plan {
  first: PlanFirst | null;
  cost: number;
  /** Case finale du plan. */
  end: Point;
  /** Premier changement de case du plan (pivots préalables compris) : destination et coût en PA. */
  lead: { x: number; y: number; ap: number } | null;
}

/** Surcoût de plan d'une case occupée par un ennemi (ou en feu) : elle se libérera. */
const OCCUPIED_ENEMY_COST = 8;
/** Surcoût de plan d'une case occupée par un équipier qui a déjà agi ce tour. */
const OCCUPIED_SETTLED_COST = 10;

const MOVE_TYPES: readonly MoveType[] = ['FWD', 'DIAG_L', 'DIAG_R', 'BACK', 'BACK_L', 'BACK_R'];

function moveOffset(dir: Direction, type: MoveType): [number, number] {
  const f: [number, number] = [DIR_DX[dir], DIR_DY[dir]];
  const l: [number, number] = [DIR_DX[(dir + 3) % 4], DIR_DY[(dir + 3) % 4]];
  const r: [number, number] = [DIR_DX[(dir + 1) % 4], DIR_DY[(dir + 1) % 4]];
  switch (type) {
    case 'FWD':
      return f;
    case 'DIAG_L':
      return [f[0] + l[0], f[1] + l[1]];
    case 'DIAG_R':
      return [f[0] + r[0], f[1] + r[1]];
    case 'BACK':
      return [-f[0], -f[1]];
    case 'BACK_L':
      return [-f[0] + l[0], -f[1] + l[1]];
    case 'BACK_R':
      return [-f[0] + r[0], -f[1] + r[1]];
    case 'LADDER':
      return [0, 0];
  }
}

function moveCost(type: MoveType): number {
  return getActionCost(type);
}

/** Tas binaire minimal (coût, index). */
class MinHeap {
  private costs: number[] = [];
  private items: number[] = [];
  get size(): number {
    return this.items.length;
  }
  push(cost: number, item: number): void {
    this.costs.push(cost);
    this.items.push(item);
    let i = this.items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (
        this.costs[p] < this.costs[i] ||
        (this.costs[p] === this.costs[i] && this.items[p] <= this.items[i])
      )
        break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): [number, number] {
    const top: [number, number] = [this.costs[0], this.items[0]];
    const lastC = this.costs.pop()!;
    const lastI = this.items.pop()!;
    if (this.items.length > 0) {
      this.costs[0] = lastC;
      this.items[0] = lastI;
      let i = 0;
      const n = this.items.length;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let s = i;
        if (l < n && this.less(l, s)) s = l;
        if (r < n && this.less(r, s)) s = r;
        if (s === i) break;
        this.swap(i, s);
        i = s;
      }
    }
    return top;
  }
  private less(a: number, b: number): boolean {
    return (
      this.costs[a] < this.costs[b] ||
      (this.costs[a] === this.costs[b] && this.items[a] < this.items[b])
    );
  }
  private swap(a: number, b: number): void {
    [this.costs[a], this.costs[b]] = [this.costs[b], this.costs[a]];
    [this.items[a], this.items[b]] = [this.items[b], this.items[a]];
  }
}

/**
 * Plus court plan (en PA, pénalités de danger comprises) amenant `m` sur une case de `goals`.
 * Le premier pas respecte les règles réelles (occupation, sas, feu) ; au-delà, un équipier
 * gênant n'est qu'un surcoût (il se sera peut-être déplacé).
 */
function planPath(ctx: Ctx, m: Salvager, goals: Set<string>): Plan | null {
  const { state, policy, threats } = ctx;
  if (goals.has(key(m.x, m.y)))
    return { first: null, cost: 0, end: { x: m.x, y: m.y }, lead: null };
  const W = state.cols;
  const H = state.rows;
  const N = W * H * 8;
  const idx = (x: number, y: number, d: number, f: 0 | 1) => ((y * W + x) * 4 + d) * 2 + f;
  const dist = new Float64Array(N).fill(Infinity);
  const firstOf: (PlanFirst | null)[] = new Array(N).fill(null);
  const leadOf: ({ x: number; y: number; ap: number } | null)[] = new Array(N).fill(null);
  const heap = new MinHeap();
  const startFree: 0 | 1 = canSalvagerUseFreeTurn(state, m) ? 0 : 1;
  const start = idx(m.x, m.y, m.dir, startFree);
  dist[start] = 0;
  heap.push(0, start);
  // Plan sur plusieurs tours : une case occupée (équipier, Sporulé, Écho) ou en feu n'est qu'un
  // surcoût, car elle se libérera. Si le meilleur plan commence par une telle case, on attend.
  // Ces ensembles ne changent pas pendant l'activation de `m` : pas d'allers-retours.
  const occupied = new Map<string, number>();
  for (const s of aliveSpored(state)) occupied.set(key(s.x, s.y), OCCUPIED_ENEMY_COST);
  for (const b of state.blips) if (b.alive) occupied.set(key(b.x, b.y), OCCUPIED_ENEMY_COST);
  for (const u of ctx.alive) {
    if (u.id === m.id) continue;
    const settled = u.activation === 'ACTIVE' || u.activation === 'DONE';
    occupied.set(key(u.x, u.y), settled ? OCCUPIED_SETTLED_COST : policy.weights.allyBlock);
  }
  const dangerWeight = policy.weights.danger * (m.id === ctx.primaryId ? 3 : 1);
  const grappled = getGrapplingSpored(state, m) !== null;

  const stepPenalty = (nx: number, ny: number): number => {
    const k = key(nx, ny);
    let p = occupied.get(k) ?? 0;
    if (threats.sporedTiles.has(k)) p += dangerWeight;
    else if (threats.blipTiles.has(k)) p += dangerWeight * 0.6;
    if (isFireTile(state, nx, ny)) p += OCCUPIED_ENEMY_COST;
    return p;
  };
  /** Le premier pas vers (nx, ny) est impossible maintenant (case occupée ou en feu). */
  const blockedNow = (x: number, y: number, nx: number, ny: number): boolean =>
    x === m.x && y === m.y && (isOccupied(state, nx, ny) || isFireTile(state, nx, ny));

  while (heap.size > 0) {
    const [c, i] = heap.pop();
    if (c > dist[i]) continue;
    const f = (i & 1) as 0 | 1;
    const di = Math.floor(i / 2);
    const d = (di % 4) as Direction;
    const cell = (di - d) / 4;
    const x = cell % W;
    const y = (cell - x) / W;
    if (goals.has(key(x, y))) return { first: firstOf[i], cost: c, end: { x, y }, lead: leadOf[i] };
    const onStartTile = x === m.x && y === m.y;

    /** `apCost` : PA réels de l'action (hors pénalités) ; `to` : case d'arrivée si elle change. */
    const relax = (ni: number, nc: number, first: PlanFirst, apCost: number, to: Point | null) => {
      if (nc < dist[ni]) {
        dist[ni] = nc;
        // Un pas impossible juste après des pivots sur place rend tout le début du plan « attendre ».
        firstOf[ni] = first.kind === 'WAIT' ? first : i === start ? first : firstOf[i];
        // Sur la case de départ, seuls des pivots (sans pénalité) ont été payés : c = PA dépensés.
        leadOf[ni] = onStartTile && to ? { x: to.x, y: to.y, ap: c + apCost } : leadOf[i];
        heap.push(nc, ni);
      }
    };

    // Pivots
    const turnStepCost = f === 0 ? 0 : getActionCost('TURN');
    for (const delta of [-1, 1] as const) {
      const nd = ((d + delta + 4) % 4) as Direction;
      relax(
        idx(x, y, nd, 1),
        c + turnStepCost,
        { kind: 'TURN', delta, cost: turnStepCost },
        0,
        null,
      );
    }

    // Déplacements
    for (const type of MOVE_TYPES) {
      if (x === m.x && y === m.y && grappled && type.startsWith('BACK')) continue;
      const [dx, dy] = moveOffset(d, type);
      const nx = x + dx;
      const ny = y + dy;
      if (!isWalkableTile(state, nx, ny)) continue;
      if (!canPassBetween(state, x, y, nx, ny)) continue;
      const cost = moveCost(type);
      const blocked = blockedNow(x, y, nx, ny);
      relax(
        idx(nx, ny, d, f),
        c + cost + stepPenalty(nx, ny),
        blocked ? { kind: 'WAIT', cost: 0 } : { kind: 'MOVE', moveType: type, x: nx, y: ny, cost },
        cost,
        { x: nx, y: ny },
      );
    }

    // Échelle
    const ladder = getLadderPartner(state, x, y);
    if (ladder && isWalkableTile(state, ladder.x, ladder.y)) {
      const cost = getActionCost('LADDER');
      const blocked = blockedNow(x, y, ladder.x, ladder.y);
      relax(
        idx(ladder.x, ladder.y, d, f),
        c + cost + stepPenalty(ladder.x, ladder.y),
        blocked
          ? { kind: 'WAIT', cost: 0 }
          : { kind: 'MOVE', moveType: 'LADDER', x: ladder.x, y: ladder.y, cost },
        cost,
        ladder,
      );
    }

    // Sas fermé droit devant : ouverture puis pas en avant
    const fx = x + DIR_DX[d];
    const fy = y + DIR_DY[d];
    if (isWalkableTile(state, fx, fy) && isDoorClosedBetween(state, x, y, fx, fy)) {
      const doorKey = getEdgeKey(x, y, fx, fy);
      const door = state.doors[doorKey];
      if (door && !door.destroyed && !door.welded && !isDoorAdjacentToFire(state, door)) {
        const doorCost = getActionCost('DOOR');
        const blocked = blockedNow(x, y, fx, fy);
        relax(
          idx(fx, fy, d, f),
          c + doorCost + getActionCost('FWD') + stepPenalty(fx, fy),
          // Sur la case de départ, ouvrir reste utile même si la case derrière est occupée.
          { kind: 'DOOR', doorKey, cost: doorCost },
          doorCost + (blocked ? 0 : getActionCost('FWD')),
          blocked ? null : { x: fx, y: fy },
        );
      }
    }
  }
  return null;
}

function planFirstToAction(first: PlanFirst): GameAction {
  switch (first.kind) {
    case 'MOVE':
      return { type: 'MOVE_SALVAGER', moveType: first.moveType };
    case 'TURN':
      return { type: 'TURN_SALVAGER', deltaDir: first.delta };
    case 'DOOR':
      return { type: 'TOGGLE_DOOR', doorKey: first.doorKey };
    case 'WAIT':
      return { type: 'END_SALVAGER_TURN' };
  }
}

// ---------------------------------------------------------------------------
// Évaluation des attaques
// ---------------------------------------------------------------------------

/** Valeur d'un Sporulé : base + urgence selon sa proximité de l'équipe. */
function sporedValue(ctx: Ctx, st: Spored): number {
  const d = nearestSalvagerDist(ctx, st.x, st.y);
  const urgency = d <= 1 ? 10 : d <= 3 ? 6 : d <= 6 ? 3 : 0;
  const isBoss = Boolean(ctx.state.bossId && st.id === ctx.state.bossId);
  const mult = isBoss ? 2.5 : getEnemyProfile(st).alpha ? 1.5 : 1;
  return (ctx.policy.weights.kill + urgency) * mult;
}

interface Shot {
  target: Spored;
  score: number;
  /** Utiliser le bouton Tirer (cible la plus proche) plutôt qu'un clic sur la cible. */
  viaButton: boolean;
}

function attackEffectiveness(preview: ReturnType<typeof buildD100TargetPreview>['preview'], targetHp: number): number {
  const kill = estimateD100KillChance(preview, targetHp);
  const avgDmg = (preview.minHpDamage + preview.maxHpDamage) / 2;
  const chip = Math.round(
    preview.hitThreshold * Math.min(0.85, (avgDmg * Math.max(1, preview.burstCount)) / Math.max(1, targetHp)),
  );
  return Math.max(kill, chip);
}

/** Meilleur tir direct possible pour `m` dans son orientation actuelle (ou simulée). */
function bestShot(ctx: Ctx, m: Salvager): Shot | null {
  const weapon = getRangedWeapon(m);
  if (!isDirectWeapon(weapon) || m.jammed) return null;
  const def = getWeaponDef(weapon);
  if (!def) return null;
  if (def.ammo !== null && m.ammo <= 0) return null;
  const visible = getVisibleSporedForSalvager(ctx.state, m);
  let best: Shot | null = null;
  visible.forEach((st, i) => {
    const preview = buildD100TargetPreview(m, st, 'RANGED', { board: ctx.state }).preview;
    const targetHp = st.d100?.hp ?? 28;
    const p = attackEffectiveness(preview, targetHp) / 100;
    let score = p * sporedValue(ctx, st);
    if (def.special === 'BLAST') {
      const allies = ctx.alive.filter(
        (u) => u.id !== m.id && chebyshev(u.x, u.y, st.x, st.y) <= 1,
      ).length;
      score -= allies * ctx.policy.weights.death * 0.4;
    }
    // Munitions comptées : on les garde pour les menaces proches.
    if (def.ammo !== null && m.ammo <= 3 && nearestSalvagerDist(ctx, st.x, st.y) > 3) score *= 0.5;
    const front = isDirectlyInFront(ctx.state, m.x, m.y, m.dir, st.x, st.y);
    if (i > 0 && front) return; // un clic sur une cible au contact déclencherait la mêlée
    if (!best || score > best.score) best = { target: st, score, viaButton: i === 0 };
  });
  return best;
}

function meleeScore(ctx: Ctx, m: Salvager): { score: number; target: Spored } | null {
  const st = getMeleeTargetForSalvager(ctx.state, m);
  if (!st) return null;
  const sporedFront = isDirectlyInFront(ctx.state, st.x, st.y, st.dir, m.x, m.y);
  const attackerSnap = buildSalvagerSnapshot(m);
  const defenderSnap = buildSporedSnapshot(st);
  const mWeapon = resolveMeleeWeaponForSalvager(m, { guarding: m.guard });
  const sWeapon = resolveMeleeWeaponForSpored(st);
  const attackPreview = getHitPreview({
    kind: 'MELEE',
    attacker: attackerSnap,
    defender: defenderSnap,
    weapon: mWeapon,
    defenderWeapon: sporedFront ? sWeapon : null,
  });
  const counterPreview = getHitPreview({
    kind: 'MELEE',
    attacker: defenderSnap,
    defender: attackerSnap,
    weapon: sWeapon,
    defenderWeapon: mWeapon,
  });
  const pKill = estimateD100KillChance(attackPreview, st.d100?.hp ?? 28) / 100;
  const counterAvg = (counterPreview.minHpDamage + counterPreview.maxHpDamage) / 2;
  const mHp = Math.max(1, m.d100?.hp ?? 26);
  // Une cible qui survit frappera jusqu'à 3 fois à son activation (risque d'engagement élevé).
  const pDie = (counterPreview.hitThreshold / 100) * Math.min(1, (counterAvg * 3) / mHp);
  return {
    target: st,
    score: pKill * sporedValue(ctx, st) - pDie * ctx.policy.weights.death,
  };
}

interface TorchShot {
  x: number;
  y: number;
  score: number;
  wins: boolean;
  objectiveHit: boolean;
}

/** Meilleure section à embraser pour un porteur d'arme de zone (orientation actuelle). */
function bestTorch(ctx: Ctx, m: Salvager): TorchShot | null {
  const { state, policy } = ctx;
  const weapon = getRangedWeapon(m);
  if (!isAreaWeapon(weapon) || m.ammo <= 0) return null;
  const range = weaponRange(weapon);
  const p = getD100TorchHitChance(m) / 100;
  const purge =
    state.mission.winType === 'PURGE_ROOM' &&
    !state.objectiveComplete &&
    !state.objectiveImpossible;
  const totalSectors = purge ? getEffectiveInfestedSectors(state).length : 0;
  const remainingSectors = purge ? getRemainingInfestedSectors(state) : [];
  const purgedCount = state.purgedSectors?.length ?? 0;
  const seen = new Set<number>();
  let best: TorchShot | null = null;

  const consider = (sx: number, sy: number) => {
    const sec = state.sections[sy]?.[sx] ?? -1;
    if (sec < 0 || seen.has(sec)) return;
    seen.add(sec);
    if (sameSection(state, m.x, m.y, sx, sy)) return;
    const tiles = getSectionTiles(state, sx, sy);
    const target = tiles.find((t) => hasLineOfSight(state, m.x, m.y, m.dir, t.x, t.y, range));
    if (!target) return;
    const inSec = (x: number, y: number) => (state.sections[y]?.[x] ?? -1) === sec;
    const hitSectors = purge
      ? remainingSectors.filter((inf) =>
          inf.tiles.some((st) => tiles.some((t) => t.x === st.x && t.y === st.y)),
        )
      : [];
    const objectiveHit = hitSectors.length > 0;
    const completesObjective =
      objectiveHit && totalSectors > 0 && purgedCount + hitSectors.length >= totalSectors;
    const wins = completesObjective && !requiresPostObjectiveExtraction(state.mission);
    let enemies = 0;
    let score = 0;
    let close = false;
    for (const st of aliveSpored(state)) {
      if (!inSec(st.x, st.y) || getEnemyProfile(st).immuneFire) continue;
      enemies++;
      score += p * sporedValue(ctx, st);
      // Hors purge (où chaque cartouche est vitale), un Sporulé à <= 4 cases atteint le contact
      // au tour suivant (6 PA) : le déni de couloir au feu est rentable dès 4 cases.
      if (nearestSalvagerDist(ctx, st.x, st.y) <= (purge ? 2 : 4)) close = true;
    }
    for (const b of state.blips) {
      if (!b.alive || !inSec(b.x, b.y)) continue;
      // Un écho radar (`?`) a un effectif caché au joueur : compté comme 1 contact inconnu.
      enemies += 1;
      score += p * policy.weights.kill * 0.8;
    }
    const allies = ctx.alive.filter((u) => u.id !== m.id && inSec(u.x, u.y)).length;
    score -= allies * p * policy.weights.death;
    if (wins) score += WIN_SCORE;
    else if (objectiveHit) score += WIN_SCORE * 0.85;
    else {
      if ((ctx.extractingAfterObjective || ctx.emergencyRetreating) && !close) return;
      // Une menace au contact de l'équipe justifie une charge même pour une seule cible.
      if (enemies < (close ? 1 : policy.torchMinTargets)) return;
      // En contrat de purge, garder au moins 1 charge par secteur restant à purger.
      if (purge && m.ammo <= remainingSectors.length) return;
    }
    if (!best || score > best.score) {
      best = { x: target.x, y: target.y, score, wins, objectiveHit };
    }
  };

  for (const st of aliveSpored(state)) consider(st.x, st.y);
  for (const b of state.blips) if (b.alive) consider(b.x, b.y);
  if (purge) {
    for (const inf of remainingSectors) {
      for (const t of inf.tiles) consider(t.x, t.y);
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Orientation défensive
// ---------------------------------------------------------------------------

/** Direction à surveiller : vers la menace la plus proche (Sporulé, Écho, puis brèche). */
function threatDirection(ctx: Ctx, m: Salvager): Direction | null {
  const { state } = ctx;
  const openEntries = state.entryPoints.filter((ep) => !isEntrySealed(state, ep.x, ep.y));
  const sources: Point[][] = [
    aliveSpored(state),
    state.blips.filter((b) => b.alive),
    openEntries.length ? openEntries : tilesOfType(state, ENTRY_TILE),
  ];
  for (const pool of sources) {
    if (!pool.length) continue;
    // BFS depuis le Ferrailleur, sas franchissables, à travers les unités.
    const targets = new Set(pool.map((p) => key(p.x, p.y)));
    const prev = new Map<string, string | null>([[key(m.x, m.y), null]]);
    const queue: Point[] = [{ x: m.x, y: m.y }];
    let found: Point | null = null;
    for (let h = 0; h < queue.length && !found; h++) {
      const cur = queue[h];
      for (const n of getStepNeighbors(state, cur.x, cur.y, true)) {
        const k = key(n.x, n.y);
        if (prev.has(k)) continue;
        prev.set(k, key(cur.x, cur.y));
        if (targets.has(k)) {
          found = { x: n.x, y: n.y };
          break;
        }
        queue.push({ x: n.x, y: n.y });
      }
    }
    if (!found) continue;
    // Remonte jusqu'à la première case du chemin et vise la portion visible (3 cases).
    const path: Point[] = [];
    let k: string | null = key(found.x, found.y);
    while (k) {
      const [px, py] = k.split(',').map(Number);
      path.push({ x: px, y: py });
      k = prev.get(k) ?? null;
    }
    path.reverse(); // path[0] = Ferrailleur
    const aim = path[Math.min(3, path.length - 1)];
    const first = path[1] ?? aim;
    const vx = aim.x - m.x;
    const vy = aim.y - m.y;
    if (vx === 0 && vy === 0) return null;
    const horizontal: Direction = vx > 0 ? 1 : 3;
    const vertical: Direction = vy > 0 ? 2 : 0;
    if (Math.abs(vx) > Math.abs(vy)) return horizontal;
    if (Math.abs(vy) > Math.abs(vx)) return vertical;
    // Diagonale parfaite : privilégie l'axe du premier pas.
    return first.x !== m.x ? horizontal : vertical;
  }
  return null;
}

const WATCH_RANGE = 10;

/** Vrai si `m` porte une arme directe capable d'État d'Alerte, non enrayée et approvisionnée. */
function canUseOverwatchWeapon(m: Salvager): boolean {
  const weapon = getRangedWeapon(m);
  const def = getWeaponDef(weapon);
  if (!def || !def.overwatch || m.jammed) return false;
  if (def.ammo !== null && m.ammo <= 0) return false;
  return true;
}

/** Vrai si au moins un Sporulé révélé ou un Écho radar se trouve à distance `radius` de `(x, y)`. */
function hasNearbyEnemyOrBlip(state: GameState, x: number, y: number, radius: number): boolean {
  for (const s of state.spored) {
    if (s.alive && chebyshev(s.x, s.y, x, y) <= radius) return true;
  }
  for (const b of state.blips) {
    if (b.alive && chebyshev(b.x, b.y, x, y) <= radius) return true;
  }
  return false;
}

/** Intérêt de surveiller l'arc frontal `dir` depuis la position de `m` (cases menacées visibles). */
function watchValue(ctx: Ctx, m: Salvager, dir: Direction): number {
  const { state, threats } = ctx;
  const weapon = getRangedWeapon(m);
  const range = canUseOverwatchWeapon(m) ? weaponOverwatchRange(weapon) : WATCH_RANGE;
  const sporedAt = new Set(aliveSpored(state).map((s) => key(s.x, s.y)));
  const blipAt = new Set(state.blips.filter((b) => b.alive).map((b) => key(b.x, b.y)));
  let value = 0;
  for (
    let y = Math.max(0, m.y - range);
    y <= Math.min(state.rows - 1, m.y + range);
    y++
  ) {
    for (
      let x = Math.max(0, m.x - range);
      x <= Math.min(state.cols - 1, m.x + range);
      x++
    ) {
      if (state.grid[y][x] === 0 || !isInFrontArc(m.x, m.y, dir, x, y)) continue;
      const k = key(x, y);
      const w = sporedAt.has(k)
        ? 8
        : blipAt.has(k)
          ? 5
          : threats.sporedTiles.has(k)
            ? 3.5
            : threats.blipTiles.has(k)
              ? 2.2
              : 0.1;
      if (hasLineOfSight(state, m.x, m.y, dir, x, y, range)) value += w;
    }
  }
  return value;
}

/** Orientation de veille : l'arc qui couvre le plus de cases menacées, sinon vers la menace. */
function bestWatchDirection(ctx: Ctx, m: Salvager): Direction | null {
  const { state } = ctx;
  const toward = threatDirection(ctx, m);
  let best: Direction | null = null;
  let bestValue = 0.5;
  for (const d of [0, 1, 2, 3] as Direction[]) {
    const v = watchValue(ctx, m, d) + (d === toward ? 0.6 : 0) + (d === m.dir ? 0.3 : 0);
    if (v > bestValue) {
      bestValue = v;
      best = d;
    }
  }
  if (best !== null || toward === null) return best;
  // Rien de visible : on ne se tourne vers la menace que si l'arc n'est pas bouché devant.
  const fx = m.x + DIR_DX[toward];
  const fy = m.y + DIR_DY[toward];
  const clear =
    isWalkableTile(state, fx, fy) &&
    !isDoorClosedBetween(state, m.x, m.y, fx, fy) &&
    !isOccupied(state, fx, fy);
  return clear ? toward : null;
}

function turnDelta(from: Direction, to: Direction): -1 | 1 {
  return (to - from + 4) % 4 === 3 ? -1 : 1;
}

// ---------------------------------------------------------------------------
// Évaluation du risque et détour pour le butin optionnel
// ---------------------------------------------------------------------------

const DEFAULT_MAX_LOOT_DANGER = 3;
const DEFAULT_MAX_LOOT_DETOUR_AP = 12;

function getLootDangerThreshold(policy: SalvagerAiPolicy, m: Salvager): number {
  const base =
    policy.maxLootDanger ?? (policy.id === 'offensif' ? 4 : DEFAULT_MAX_LOOT_DANGER);
  const hpRatio = m.d100 ? m.d100.hp / Math.max(1, m.d100.maxHp) : 1;
  return hpRatio < 0.5 ? base * 0.5 : base;
}

/**
 * Mesure le danger local sur `(x, y)` pour la décision de ramasser un butin :
 * - case en feu ou contact ennemi immédiat (distance <= 1) -> `Infinity` (interdit) ;
 * - case couverte par un Sporulé (+2) ou un Écho/brèche (+1) ;
 * - proximité d'ennemis (<= 4 cases : +1 par Sporulé, +0.5 par Écho) ;
 * - terrain découvert sous menace (aucun mur ni sas fermé adjacent : +0.75).
 */
function computeLocalLootDanger(ctx: Ctx, x: number, y: number): number {
  const { state, threats } = ctx;
  if (isFireTile(state, x, y)) return Infinity;
  const k = key(x, y);
  const sporedCovered = threats.sporedTiles.has(k);
  const blipCovered = threats.blipTiles.has(k);
  let danger = sporedCovered ? 2 : blipCovered ? 1 : 0;

  for (const st of aliveSpored(state)) {
    const d = chebyshev(st.x, st.y, x, y);
    if (d <= 1) return Infinity;
    if (d <= 4) danger += 1;
  }
  for (const b of state.blips) {
    if (!b.alive) continue;
    if (chebyshev(b.x, b.y, x, y) <= 4) danger += 0.5;
  }
  if (sporedCovered || blipCovered) {
    let hasAdjacentCover = false;
    for (const [dx, dy] of NEIGHBOR_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!isWalkableTile(state, nx, ny) || isDoorClosedBetween(state, x, y, nx, ny)) {
        hasAdjacentCover = true;
        break;
      }
    }
    if (!hasAdjacentCover) danger += 0.75;
  }
  return danger;
}

function isEligibleForLootDetour(ctx: Ctx, m: Salvager): boolean {
  const { state } = ctx;
  if (ctx.extractingAfterObjective || ctx.emergencyRetreating) return false;
  if (m.hasBlackBox) return false;
  if (m.d100 && m.d100.hp < m.d100.maxHp * 0.5) return false;
  if (
    m.id === ctx.primaryId &&
    !state.objectiveComplete &&
    (state.mission.winType === 'PURGE_ROOM' || state.mission.winType === 'BOX_RETRIEVAL')
  ) {
    return false;
  }
  if (state.mission.winType === 'DEFEND' && !state.objectiveComplete) {
    const holdSet = new Set(getEffectiveHoldZone(state).map((p) => key(p.x, p.y)));
    if (holdSet.has(key(m.x, m.y))) {
      const inside = ctx.alive.filter((u) => holdSet.has(key(u.x, u.y)));
      if (inside.length <= 1) return false;
    }
  }
  if (typeof state.mission.maxTurns === 'number') {
    const turnsLeft = state.mission.maxTurns - state.turn + 1;
    if (turnsLeft <= 4) return false;
  }
  return true;
}

function lootPickupTiles(state: GameState, item: LootItem): Set<string> {
  const tiles = new Set<string>();
  if (isWalkableTile(state, item.x, item.y) && !isFireTile(state, item.x, item.y)) {
    tiles.add(key(item.x, item.y));
  }
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = item.x + dx;
      const ny = item.y + dy;
      if (
        isWalkableTile(state, nx, ny) &&
        !isFireTile(state, nx, ny) &&
        isLootInRangeForSalvager(state, { x: nx, y: ny, alive: true }, item)
      ) {
        tiles.add(key(nx, ny));
      }
    }
  }
  return tiles;
}

function chooseSafeLootDetour(
  ctx: Ctx,
  m: Salvager,
): { item: LootItem; plan: Plan; danger: number } | null {
  const { state, policy } = ctx;
  const boardLoot = state.loot ?? [];
  if (!ctx.attemptLoot || boardLoot.length === 0) return null;
  if (!isEligibleForLootDetour(ctx, m)) return null;

  const threshold = getLootDangerThreshold(policy, m);
  const maxDetourAp = policy.maxLootDetourAp ?? DEFAULT_MAX_LOOT_DETOUR_AP;
  const eligibleSquad = ctx.alive.filter((u) => isEligibleForLootDetour(ctx, u));
  let best: { item: LootItem; plan: Plan; danger: number } | null = null;

  for (const item of boardLoot) {
    if (isFireTile(state, item.x, item.y)) continue;
    // Un seul Ferrailleur (le plus proche éligible) dévie pour un objet donné.
    let closestId = m.id;
    let closestDist = Infinity;
    for (const u of eligibleSquad) {
      const d = chebyshev(u.x, u.y, item.x, item.y);
      if (d < closestDist || (d === closestDist && u.id < closestId)) {
        closestDist = d;
        closestId = u.id;
      }
    }
    if (closestId !== m.id || closestDist > maxDetourAp) continue;

    const danger = computeLocalLootDanger(ctx, item.x, item.y);
    if (danger > threshold) continue;

    const tiles = lootPickupTiles(state, item);
    if (tiles.size === 0) continue;
    const plan = planPath(ctx, m, tiles);
    if (!plan?.first || plan.first.kind === 'WAIT' || plan.cost > maxDetourAp) continue;

    const enemyCloser = aliveSpored(state).some(
      (st) => chebyshev(st.x, st.y, item.x, item.y) <= Math.min(4, plan.cost),
    );
    if (enemyCloser) continue;

    if (!best || plan.cost < best.plan.cost) {
      best = { item, plan, danger };
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Choix d'action d'un Ferrailleur
// ---------------------------------------------------------------------------

function ok(
  state: GameState,
  m: Salvager,
  kind: Parameters<typeof checkSalvagerAction>[2],
  budget: number,
  doorKey?: string,
  extraCtx?: Omit<ActionContext, 'doorKey'>,
): boolean {
  const ctx: ActionContext = { ...(extraCtx ?? {}), ...(doorKey ? { doorKey } : {}) };
  const cost = getActionCostForSalvager(state, m, kind);
  if (cost <= m.ap) {
    return checkSalvagerAction(state, m, kind, ctx).ok;
  }
  if (budget < cost) return false;
  if (!checkSalvagerAction(state, m, 'SPEND_CP').ok) return false;
  // Planification d'une action financée par PC : vérifie les règles métier après achat des PA.
  return checkSalvagerAction(state, { ...m, ap: cost }, kind, ctx).ok;
}

/**
 * Meilleure action de `m` avec `budget` PA (PA propres + PC mobilisables).
 * Les actions dont le coût dépasse les PA propres ne sont retenues que si elles sont décisives.
 */
function bestCandidate(ctx: Ctx, m: Salvager, budget: number): Candidate | null {
  const { state, policy } = ctx;
  const cands: Candidate[] = [];
  const weapon = getRangedWeapon(m);
  const def = getWeaponDef(weapon);
  const sel = { ...m, ap: budget };
  const threatened = isCovered(ctx, m.x, m.y) || ctx.threats.threatenedSalvagerIds.has(m.id);

  // Plan de déplacement vers l'objectif / l'extraction (évalué tôt pour arbitrer le repli)
  let moveCand: Candidate | null = null;
  let retreatBlocked = false;
  const grappled = getGrapplingSpored(state, m) !== null;
  let goal = goalFor(ctx, m);
  let plan = goal ? planPath(ctx, m, goal.tiles) : null;
  if (ctx.emergencyRetreating && !plan) {
    // Extraction géométriquement inatteignable : engager les menaces pour survivre sans camper.
    const fallback = fallbackCombatGoal(ctx, m);
    if (fallback) {
      goal = fallback;
      plan = planPath(ctx, m, fallback.tiles);
    }
  }
  if (ctx.emergencyRetreating && (!plan || plan.first?.kind === 'WAIT' || grappled)) {
    retreatBlocked = true;
  }
  if (goal && plan?.first && plan.first.kind !== 'WAIT') {
    const first = plan.first;
    const kind = first.kind === 'MOVE' ? first.moveType : first.kind === 'TURN' ? 'TURN' : 'DOOR';
    const doorKey = first.kind === 'DOOR' ? first.doorKey : undefined;
    if (ok(state, m, kind, budget, doorKey)) {
      const winsNow = (goal.wins || Boolean(goal.retreat)) && plan.cost <= budget + 1e-9;
      // La réserve s'apprécie sur le premier vrai pas (pivots préalables compris).
      const lead = plan.lead ?? { x: m.x, y: m.y, ap: first.cost };
      // Le coureur (porteur, Chalumeau, extraction) avance aussi avec les PC : ses pas sont « décisifs ».
      const sprint = isSprinter(ctx, m);
      const destCovered = isCovered(ctx, lead.x, lead.y);
      const turnsLeft = state.mission.maxTurns
        ? Math.max(1, state.mission.maxTurns - state.turn + 1)
        : Infinity;
      // Pression du délai : rapport entre le chemin restant et ce qu'on parcourt en avançant couvert.
      const pressure = Number.isFinite(turnsLeft)
        ? Math.max(1, plan.cost / (turnsLeft * RULES.salvagerAp * 0.6))
        : 1;
      // Le Chalumeau d'un contrat de purge (avant extraction) est irremplaçable : il garde
      // toujours de quoi se couvrir. Les autres renoncent à la réserve quand le délai presse.
      const reserve =
        m.id === ctx.primaryId &&
        state.mission.winType === 'PURGE_ROOM' &&
        !ctx.extractingAfterObjective &&
        !ctx.emergencyRetreating
          ? Math.max(2, policy.stanceApReserve)
          : ctx.emergencyRetreating
            ? pressure > 1.1 || m.ap < RULES.salvagerAp
              ? 0
              : Math.min(policy.stanceApReserve, 1)
            : pressure > 1.25
              ? 0
              : policy.stanceApReserve;
      const owCapable = canUseOverwatchWeapon(m);
      const isBoxEscort = state.mission.winType === 'BOX_RETRIEVAL' && !sprint;
      const needsOverwatchReserve =
        destCovered ||
        (!sprint &&
          !isBoxEscort &&
          owCapable &&
          policy.id === 'prudent' &&
          enemiesExist(state) &&
          hasNearbyEnemyOrBlip(state, lead.x, lead.y, 10));
      const reserveOk = !needsOverwatchReserve || (sprint ? budget : m.ap) - lead.ap >= reserve;
      if (winsNow || reserveOk) {
        moveCand = {
          action: planFirstToAction(first),
          cost: first.cost,
          score: winsNow
            ? WIN_SCORE
            : policy.weights.objective * (ctx.emergencyRetreating ? Math.max(1.5, pressure) : pressure),
          category: winsNow ? 'WIN' : 'MOVE',
          goalCost: plan.cost,
          decisive: winsNow || sprint,
        };
      }
    }
  }

  // 1. Désenrayer (en repli d'urgence, fuir d'abord tant qu'un pas de repli existe)
  if (m.jammed && weapon !== null && ok(state, m, 'UNJAM', budget)) {
    const shot = bestShot(ctx, { ...m, jammed: false });
    const deferUnjam = ctx.emergencyRetreating && moveCand !== null;
    cands.push({
      action: { type: 'UNJAM' },
      cost: getActionCost('UNJAM'),
      score: deferUnjam ? 0.3 : shot ? shot.score * 0.9 : threatened ? 2 : 1,
      category: deferUnjam ? 'STANCE' : shot ? 'ATTACK' : 'STANCE',
    });
  }

  // 2. Tir direct (en repli d'urgence, rompre le combat tant qu'un pas de repli est possible).
  // Avec exactement 2 PA (coût de l'État d'Alerte) face à des cibles à distance (>= 2 cases)
  // couvertes par l'arc d'Alerte, préférer le véritable État d'Alerte qui tirera sur chaque pas
  // ennemi plutôt que de consommer ses derniers PA en un ou deux tirs actifs ou d'avancer à découvert.
  const shot = bestShot(ctx, sel);
  const owCost = getActionCost('OVERWATCH');
  const canEnterOverwatchNow =
    canUseOverwatchWeapon(m) &&
    !m.overwatch &&
    enemiesExist(state) &&
    (def?.ammo === null || m.ammo >= 2) &&
    ok(state, m, 'OVERWATCH', budget);
  if (shot && ok(state, m, 'SHOOT', budget)) {
    const targetDist = chebyshev(m.x, m.y, shot.target.x, shot.target.y);
    const nearestAllyToTarget = nearestSalvagerDist(ctx, shot.target.x, shot.target.y);
    const isImmediateKillWin =
      state.mission.winType === 'KILL_COUNT' &&
      !requiresPostObjectiveExtraction(state.mission) &&
      state.kills + 1 >= state.mission.winTarget;
    const isAssassinationBoss = Boolean(state.bossId && shot.target.id === state.bossId);
    const runnerAdvancing =
      (state.mission.winType === 'BOX_RETRIEVAL' || ctx.extractingAfterObjective) &&
      isSprinter(ctx, m) &&
      moveCand !== null;
    const preferOverwatchOverLastShot =
      canEnterOverwatchNow &&
      m.ap === owCost &&
      !ctx.emergencyRetreating &&
      !m.hasBlackBox &&
      !runnerAdvancing &&
      !isImmediateKillWin &&
      !isAssassinationBoss &&
      nearestAllyToTarget >= 2 &&
      targetDist <= weaponOverwatchRange(weapon);
    if (preferOverwatchOverLastShot) {
      cands.push({
        action: { type: 'OVERWATCH' },
        cost: owCost,
        score: Math.max(policy.weights.objective + 2, shot.score * 1.15),
        category: 'ATTACK',
      });
    } else {
      const keepAttackPriority = ctx.emergencyRetreating
        ? !moveCand
        : !ctx.extractingAfterObjective || !moveCand || targetDist <= 3;
      cands.push({
        action: shot.viaButton
          ? { type: 'SHOOT_BUTTON' }
          : { type: 'CANVAS_CLICK', x: shot.target.x, y: shot.target.y },
        cost: getActionCost('SHOOT'),
        score: keepAttackPriority ? shot.score : 0.3,
        category: keepAttackPriority ? 'ATTACK' : 'STANCE',
        decisive:
          nearestAllyToTarget <= 1 &&
          shot.score >= policy.weights.kill * 0.5,
      });
    }
  }

  // 3. Corps-à-corps (ignoré en repli d'urgence si un pas de fuite existe ; forcé si bloqué sans tir)
  const melee = meleeScore(ctx, m);
  if (melee && (!ctx.emergencyRetreating || !moveCand) && ok(state, m, 'MELEE', budget)) {
    const desperateMelee =
      ctx.emergencyRetreating &&
      retreatBlocked &&
      !moveCand &&
      (!shot || isDirectlyInFront(state, m.x, m.y, m.dir, melee.target.x, melee.target.y)) &&
      melee.score > -15;
    cands.push({
      action: { type: 'MELEE_BUTTON' },
      cost: getActionCost('MELEE'),
      score: desperateMelee ? Math.max(policy.minAttackScore, melee.score + 10) : melee.score,
      category: 'ATTACK',
    });
  }

  // 4. Arme de zone
  const torch = bestTorch(ctx, m);
  if (torch && ok(state, m, 'TORCH', budget)) {
    cands.push({
      action: { type: 'SHOOT_BUTTON' },
      cost: getActionCost('TORCH'),
      score: torch.score,
      category: torch.wins ? 'WIN' : 'ATTACK',
      decisive: torch.wins || torch.objectiveHit,
    });
  }

  // 5. Pivoter pour engager une cible hors de l'arc frontal (flanc, dos)
  // En repli d'urgence, ne pivoter pour combattre que lorsque le repli est bloqué.
  if (!ctx.emergencyRetreating || !moveCand) {
    const firstTurnCost = getSalvagerTurnCost(state, m);
    for (const turns of [1, 2] as const) {
      for (const delta of [-1, 1] as const) {
        if (turns === 2 && delta === -1) continue;
        const nd = ((m.dir + delta * turns + 8) % 4) as Direction;
        const turned: Salvager = { ...m, dir: nd, sustainedTarget: null };
        const tCost = firstTurnCost + (turns - 1) * getActionCost('TURN');
        const shotTRaw = bestShot(ctx, turned);
        const shotT =
          shotTRaw &&
          (!ctx.extractingAfterObjective ||
            !moveCand ||
            chebyshev(m.x, m.y, shotTRaw.target.x, shotTRaw.target.y) <= 3)
            ? shotTRaw
            : null;
        const meleeTRaw = meleeScore(ctx, turned);
        const meleeT =
          meleeTRaw &&
          ctx.emergencyRetreating &&
          retreatBlocked &&
          !shot &&
          meleeTRaw.score > -15
            ? { ...meleeTRaw, score: Math.max(policy.minAttackScore, meleeTRaw.score + 10) }
            : meleeTRaw;
        const torchT = bestTorch(ctx, turned);
        const torchScore = torchT
          ? torchT.wins
            ? WIN_SCORE
            : torchT.objectiveHit
              ? WIN_SCORE * 0.85
              : torchT.score
          : -Infinity;
        const value = Math.max(
          shotT?.score ?? -Infinity,
          meleeT?.score ?? -Infinity,
          torchScore,
        );
        const attackCost =
          torchT && value === torchScore ? getActionCost('TORCH') : 1;
        if (value === -Infinity || budget < tCost + attackCost) continue;
        if (!ok(state, m, 'TURN', budget)) continue;
        const wins = Boolean(torchT?.wins) && value === WIN_SCORE;
        const objectiveTurn = Boolean(torchT?.objectiveHit) && value === torchScore;
        cands.push({
          action: { type: 'TURN_SALVAGER', deltaDir: delta },
          cost: firstTurnCost,
          score: wins ? WIN_SCORE - turns : value * 0.85 - turns,
          category: wins ? 'WIN' : 'ATTACK',
          decisive: wins || objectiveTurn,
        });
      }
    }
  }

  // 6. Recharger (arme à sec, hors menace immédiate)
  if (
    def &&
    def.reloadAmmo !== null &&
    def.ammo !== null &&
    m.ammo <= 0 &&
    !threatened &&
    !ctx.emergencyRetreating &&
    !m.hasBlackBox &&
    ok(state, m, 'RELOAD', budget)
  ) {
    cands.push({
      action: { type: 'RELOAD' },
      cost: getActionCost('RELOAD'),
      score: policy.weights.objective * 1.5,
      category: m.ap >= getActionCost('RELOAD') ? 'MOVE' : 'STANCE',
    });
  }

  // 7. Relais de la Boîte Noire : la passer à l'équipier adjacent plus proche de l'extraction.
  if (m.hasBlackBox && state.mission.winType === 'BOX_RETRIEVAL') {
    const relay = relayCandidate(ctx, m, budget);
    if (relay) cands.push(relay);
  }

  // 7b. Scellement d'une brèche fongique (SECURE)
  if (state.mission.winType === 'SECURE' && !state.objectiveComplete) {
    const sealable = state.entryPoints
      .filter(
        (ep) =>
          !isEntrySealed(state, ep.x, ep.y) &&
          isEntryInSealRange(state, m, ep) &&
          ok(state, m, 'SEAL_SPAWN', budget, undefined, { entryPos: ep }),
      )
      .sort(
        (a, b) =>
          Math.abs(a.x - m.x) +
            Math.abs(a.y - m.y) -
            (Math.abs(b.x - m.x) + Math.abs(b.y - m.y)) ||
          a.y - b.y ||
          a.x - b.x,
      );
    if (sealable.length > 0) {
      const target = sealable[0];
      const sealedAfter = (state.sealedEntries?.length ?? 0) + 1;
      const wins =
        !requiresPostObjectiveExtraction(state.mission) &&
        sealedAfter >= state.mission.winTarget;
      cands.push({
        action: { type: 'SEAL_SPAWN', entryPos: { x: target.x, y: target.y } },
        cost: getActionCost('SEAL_SPAWN'),
        score: wins ? WIN_SCORE : policy.weights.objective * 4,
        category: wins ? 'WIN' : 'MOVE',
        goalCost: 0,
        decisive: true,
      });
    }
  }

  // 7c. Ramassage immédiat d'un butin optionnel à portée (jamais après complétion ou échec de l'objectif)
  if (
    ctx.attemptLoot &&
    !ctx.extractingAfterObjective &&
    !ctx.emergencyRetreating &&
    ok(state, m, 'PICKUP_LOOT', budget)
  ) {
    const actionable = getActionableLootForSalvager(state, sel);
    if (actionable.length > 0) {
      const item = actionable[0];
      const pickupCost = getActionCost('PICKUP_LOOT');
      const threshold = getLootDangerThreshold(policy, m);
      const danger = Math.max(
        computeLocalLootDanger(ctx, m.x, m.y),
        computeLocalLootDanger(ctx, item.x, item.y),
      );
      const apAfter = m.ap - pickupCost;
      const retreatOrStanceOk =
        !threatened || apAfter >= Math.max(1, policy.stanceApReserve);
      if (danger <= threshold && retreatOrStanceOk && apAfter >= 0) {
        const energyNeed =
          item.kind === 'CAPACITOR' &&
          m.d100 &&
          m.d100.maxEnergy > 0 &&
          m.d100.energy < m.d100.maxEnergy * 0.6
            ? 2
            : 0;
        cands.push({
          action: { type: 'PICKUP_LOOT', lootId: item.id },
          cost: pickupCost,
          score: Math.max(1.5, policy.weights.objective * 1.5 - danger * 0.6 + energyNeed),
          category: 'MOVE',
          goalCost: 0,
        });
      }
    }
  }

  // 7d. Détour modéré vers un butin optionnel sûr
  const lootDetour = chooseSafeLootDetour(ctx, m);
  if (lootDetour?.plan.first && lootDetour.plan.first.kind !== 'WAIT') {
    const first = lootDetour.plan.first;
    const kind = first.kind === 'MOVE' ? first.moveType : first.kind === 'TURN' ? 'TURN' : 'DOOR';
    const doorKey = first.kind === 'DOOR' ? first.doorKey : undefined;
    if (ok(state, m, kind, budget, doorKey)) {
      const lead = lootDetour.plan.lead ?? { x: m.x, y: m.y, ap: first.cost };
      const destCovered = isCovered(ctx, lead.x, lead.y);
      const reserveOk = !destCovered || m.ap - lead.ap >= policy.stanceApReserve;
      if (reserveOk && first.cost <= m.ap) {
        cands.push({
          action: planFirstToAction(first),
          cost: first.cost,
          score: Math.max(1.0, policy.weights.objective * 1.4 - lootDetour.danger * 0.2),
          category: 'MOVE',
          goalCost: lootDetour.plan.cost,
        });
      }
    }
  }

  // 8. Déplacement vers l'objectif ou la zone d'extraction
  if (moveCand) cands.push(moveCand);

  const pick = (list: Candidate[]): Candidate | null => {
    const valid = list.filter((c) => {
      if (c.category === 'ATTACK' && c.score < policy.minAttackScore) return false;
      if (c.score <= 0) return false;
      if (c.cost > m.ap && !c.decisive) return false;
      return true;
    });
    if (!valid.length) return null;
    const rank = (c: Candidate) => (c.category === 'WIN' ? 3 : c.category === 'STANCE' ? 0 : 1);
    valid.sort((a, b) => rank(b) - rank(a) || b.score - a.score);
    return valid[0];
  };
  const main = pick(cands);
  if (main) return main;

  // 9. Posture défensive (seulement s'il n'y a rien de mieux) : face à la menace, Alerte ou Garde.
  const stance: Candidate[] = cands.filter((c) => c.category === 'STANCE');
  const aim = bestWatchDirection(ctx, m);
  const canOw = canUseOverwatchWeapon(m) && !m.overwatch && enemiesExist(state);
  const curWatch = watchValue(ctx, m, m.dir);
  const aimWatch = aim !== null ? watchValue(ctx, m, aim) : 0;
  // Ne pas prélever les PC destinés au coureur Boîte Noire / extraction avant la fin de son activation.
  const primaryUnit = ctx.primaryId ? ctx.alive.find((u) => u.id === ctx.primaryId) : null;
  const primaryNeedsCp = Boolean(
    primaryUnit &&
      primaryUnit.id !== m.id &&
      primaryUnit.activation !== 'DONE' &&
      (state.mission.winType === 'BOX_RETRIEVAL' || ctx.extractingAfterObjective) &&
      isSprinter(ctx, primaryUnit),
  );
  const allowCpForOverwatch = !primaryNeedsCp;
  let choseTurnForStance = false;

  if (aim !== null && aim !== m.dir && ok(state, m, 'TURN', budget)) {
    const delta = turnDelta(m.dir, aim);
    const turnsNeeded = (aim - m.dir + 4) % 4 === 2 ? 2 : 1;
    const firstTurnCost = getSalvagerTurnCost(state, m);
    const totalTurnCost = firstTurnCost + (turnsNeeded - 1) * getActionCost('TURN');
    const apAfterTurns = m.ap - totalTurnCost;
    const budgetAfterTurns = budget - totalTurnCost;
    const canTurnThenOwOwnAp = canOw && apAfterTurns >= owCost;
    const canTurnThenOwWithCp =
      canOw &&
      allowCpForOverwatch &&
      budgetAfterTurns >= owCost &&
      (threatened || aimWatch >= 2.5) &&
      aimWatch > curWatch + 1.0;
    const keepCurrentOwInstead = canOw && m.ap >= owCost && curWatch >= 1.5;

    if (canTurnThenOwOwnAp || canTurnThenOwWithCp) {
      choseTurnForStance = true;
      stance.push({
        action: { type: 'TURN_SALVAGER', deltaDir: delta },
        cost: firstTurnCost,
        score: threatened ? 1.5 : 1.1,
        category: 'STANCE',
        decisive: canTurnThenOwWithCp,
      });
    } else if (!keepCurrentOwInstead && (threatened || m.ap <= turnsNeeded)) {
      choseTurnForStance = true;
      stance.push({
        action: { type: 'TURN_SALVAGER', deltaDir: delta },
        cost: firstTurnCost,
        score: threatened ? 1.2 : 0.6,
        category: 'STANCE',
      });
    }
  }

  const watching = aim === null || aim === m.dir || (!choseTurnForStance && curWatch >= 1.5);
  if (canOw && watching && ok(state, m, 'OVERWATCH', budget)) {
    const worthwhileCpOw = allowCpForOverwatch && (threatened || curWatch >= 2.5);
    stance.push({
      action: { type: 'OVERWATCH' },
      cost: owCost,
      score: curWatch >= 2.5 || threatened ? 1.0 : 0.5,
      category: 'STANCE',
      decisive: worthwhileCpOw,
    });
  } else if (threatened && watching && !m.overwatch && ok(state, m, 'GUARD', budget)) {
    stance.push({
      action: { type: 'GUARD' },
      cost: getActionCost('GUARD'),
      score: 0.4,
      category: 'STANCE',
    });
  }
  // Sas ouvert devant un Ferrailleur sans tir à distance : on le referme face à la menace.
  if (threatened && !isDirectWeapon(weapon) && !isAreaWeapon(weapon)) {
    const fx = m.x + DIR_DX[m.dir];
    const fy = m.y + DIR_DY[m.dir];
    const doorKey = getEdgeKey(m.x, m.y, fx, fy);
    const door = state.doors[doorKey];
    if (
      door &&
      door.open &&
      !door.destroyed &&
      !isOccupied(state, fx, fy) &&
      ok(state, m, 'DOOR', budget, doorKey)
    ) {
      stance.push({
        action: { type: 'TOGGLE_DOOR', doorKey },
        cost: getActionCost('DOOR'),
        score: 0.8,
        category: 'STANCE',
      });
    }
  }
  return pick(stance);
}

/**
 * Coureur d'un contrat à déplacement : le Ferrailleur qui va chercher ou porte la Boîte Noire,
 * ou le Chalumeau d'une purge. À 4 PA, une équipe qui avance couverte (2 pas puis l'Alerte) ne
 * fait que 2 cases par tour et se fait user avant d'arriver : le coureur dépense donc tous les PC
 * de l'équipe pour avancer, pendant que l'escorte progresse prudemment.
 */
function isSprinter(ctx: Ctx, m: Salvager): boolean {
  const winType = ctx.state.mission.winType;
  if (ctx.extractingAfterObjective || ctx.emergencyRetreating) {
    return m.id === ctx.primaryId;
  }
  if (winType === 'DEFEND' && !isHoldZoneOccupied(ctx.state)) {
    return m.id === ctx.primaryId;
  }
  return m.id === ctx.primaryId && (winType === 'BOX_RETRIEVAL' || winType === 'PURGE_ROOM');
}

/**
 * Coureur du contrat en cours (Ferrailleur qui va chercher ou porte la Boîte Noire, Chalumeau
 * d'une purge), ou null pour les autres contrats. Il peut dépenser tous les PC pour avancer.
 */
export function getObjectiveRunnerId(state: GameState): string | null {
  const view = projectPlayerVisibleState(state);
  const winType = view.mission.winType;
  const extracting = isRetreatingToExtraction(view);
  const enteringHoldZone = winType === 'DEFEND' && !view.objectiveComplete && !isHoldZoneOccupied(view);
  if (
    !extracting &&
    !enteringHoldZone &&
    winType !== 'BOX_RETRIEVAL' &&
    winType !== 'PURGE_ROOM'
  ) {
    return null;
  }
  const alive = view.salvagers.filter((m) => m.alive);
  const boxDist =
    winType === 'BOX_RETRIEVAL' && view.blackBoxPos
      ? distanceField(view, [view.blackBoxPos])
      : null;
  const extDist = extracting ? distanceField(view, getEffectiveExtractionZone(view)) : null;
  let objDist: Map<string, number> | null = null;
  if (winType === 'ASSASSINATION') {
    const boss = view.bossId ? view.spored.find((s) => s.id === view.bossId && s.alive) : null;
    const targets = boss ? [boss] : (view.mission.bossRoomTiles ?? []);
    if (targets.length > 0) objDist = distanceField(view, targets);
  } else if (winType === 'SECURE') {
    const unsealed = view.entryPoints.filter((ep) => !isEntrySealed(view, ep.x, ep.y));
    if (unsealed.length > 0) objDist = distanceField(view, unsealed);
  } else if (enteringHoldZone) {
    const holdTiles = getEffectiveHoldZone(view);
    if (holdTiles.length > 0) objDist = distanceField(view, holdTiles);
  }
  return pickPrimary(view, alive, boxDist, extDist, objDist);
}

/**
 * Passe de la Boîte Noire à un équipier orthogonalement adjacent plus proche de l'extraction
 * (pivot préalable compris). Un équipier pas encore activé repart aussitôt avec la boîte : la
 * passe fait alors gagner tout son trajet. Gagne immédiatement si l'équipier se tient déjà dans
 * la zone d'extraction (le moteur évalue la victoire après la passe).
 */
function relayCandidate(ctx: Ctx, m: Salvager, budget: number): Candidate | null {
  const { state, policy } = ctx;
  const dm = distAt(ctx.extDist, m);
  let best: { ally: Salvager; dir: Direction; gain: number } | null = null;
  for (const dir of [0, 1, 2, 3] as Direction[]) {
    const ax = m.x + DIR_DX[dir];
    const ay = m.y + DIR_DY[dir];
    const ally = ctx.alive.find((u) => u.id !== m.id && u.x === ax && u.y === ay);
    if (!ally || isDoorClosedBetween(state, m.x, m.y, ax, ay)) continue;
    const da = distAt(ctx.extDist, ally);
    if (!(da < dm)) continue;
    const fresh = ally.activation !== 'ACTIVE' && ally.activation !== 'DONE';
    const gain = dm - da + (fresh ? RULES.salvagerAp : 0) - (dir === m.dir ? 0 : 1);
    if (!best || gain > best.gain) best = { ally, dir, gain };
  }
  if (!best) return null;
  const wins = isInExtractionZone(state, best.ally.x, best.ally.y);
  const score = wins ? WIN_SCORE : policy.weights.objective * 1.5 + best.gain;
  if (best.dir !== m.dir) {
    const turns = (best.dir - m.dir + 4) % 4 === 2 ? 2 : 1;
    const firstTurnCost = getSalvagerTurnCost(state, m);
    if (budget < firstTurnCost + (turns - 1) * getActionCost('TURN') + getActionCost('GIVE'))
      return null;
    if (!ok(state, m, 'TURN', budget)) return null;
    return {
      action: { type: 'TURN_SALVAGER', deltaDir: turnDelta(m.dir, best.dir) },
      cost: firstTurnCost,
      score: wins ? score - turns : score,
      category: wins ? 'WIN' : 'MOVE',
      goalCost: 0,
      decisive: wins,
    };
  }
  if (!getFrontAlly(state, m) || !ok(state, m, 'GIVE', budget)) return null;
  return {
    action: { type: 'GIVE_ITEM' },
    cost: getActionCost('GIVE'),
    score,
    category: wins ? 'WIN' : 'MOVE',
    goalCost: 0,
    decisive: wins,
  };
}

/**
 * PC mobilisables pour une action décisive (au-delà de la réserve pour les autres). Le coureur
 * d'un contrat à déplacement dispose de tous les PC.
 */
function cpFor(ctx: Ctx, decisiveWin: boolean, m?: Salvager): number {
  const cp = ctx.state.cp;
  if (decisiveWin || (m && isSprinter(ctx, m))) return cp;
  return Math.max(0, cp - ctx.policy.cpReserve);
}

function withSelection(state: GameState, m: Salvager, action: GameAction): GameAction {
  return state.selectedSalvagerId === m.id ? action : { type: 'SELECT_SALVAGER', salvagerId: m.id };
}

/** Action à émettre pour exécuter `c` : achat de PA validé si nécessaire, puis l'action. */
function emit(state: GameState, m: Salvager, c: Candidate): GameAction {
  if (c.cost > m.ap) {
    if (!checkSalvagerAction(state, m, 'SPEND_CP').ok) return { type: 'END_SALVAGER_TURN' };
    return withSelection(state, m, { type: 'SPEND_CP' });
  }
  return withSelection(state, m, c.action);
}

/**
 * Prochaine action des Ferrailleurs pendant leur tour, ou null si rien n'est possible
 * (hors phase). Renvoie `END_SALVAGER_TURN` quand plus aucune action n'est utile.
 * En phase Sporulée, délègue à `chooseReaction`.
 */
export function chooseSalvagerAction(
  state: GameState,
  policy: SalvagerAiPolicy = DEFAULT_POLICY,
  options?: SalvagerAiOptions,
): GameAction | null {
  if (state.gameOver || state.phase === 'GAMEOVER') return null;
  if (state.phase === 'SPORED') return chooseReaction(state, policy);
  if (state.phase !== 'SALVAGERS') return null;
  if (state.placement) return { type: 'AUTO_PLACE_SPORED' };
  if (state.isAnimating) return null;

  const view = projectPlayerVisibleState(state);

  // Mode de ciblage en cours (chalumeau) : on vise après validation, ou on annule.
  if (view.targetMode) {
    if (view.targetMode !== 'TORCH') return { type: 'CEM_TARGET', mode: view.targetMode };
    const m = view.salvagers.find((u) => u.id === view.selectedSalvagerId && u.alive);
    const torch =
      m && checkSalvagerAction(view, m, 'TORCH').ok
        ? bestTorch(buildCtx(view, policy, options), m)
        : null;
    if (m && torch && checkTorchTarget(view, m, torch.x, torch.y) === null) {
      return { type: 'CANVAS_CLICK', x: torch.x, y: torch.y };
    }
    return { type: 'SHOOT_BUTTON' };
  }

  if (view.commandPhase) return { type: 'CONFIRM_CP' };
  if (
    view.cpRerollAvailable &&
    view.cp <= policy.rerollCpAtOrBelow &&
    view.salvagers.some((m) => m.alive && m.role === 'FOREMAN')
  ) {
    return { type: 'REROLL_CP' };
  }

  const ctx = buildCtx(view, policy, options);
  const winCp = cpFor(ctx, true);
  const spareCp = cpFor(ctx, false);

  // 1. Victoire immédiate à portée (PA + PC), quel que soit le Ferrailleur.
  for (const m of ctx.alive) {
    const c = bestCandidate(ctx, m, m.ap + winCp);
    if (c?.category === 'WIN' && c.cost <= m.ap + winCp) return emit(view, m, c);
  }

  // 2. Le Ferrailleur en cours d'activation continue tant qu'il a quelque chose d'utile.
  const active = ctx.alive.find((m) => m.activation === 'ACTIVE');
  if (active) {
    const c = bestCandidate(ctx, active, active.ap + cpFor(ctx, false, active));
    if (c) return emit(view, active, c);
  }

  // 3. Prochain Ferrailleur à activer : attaques d'abord, puis le plus proche de l'objectif.
  const fresh = ctx.alive
    .filter((m) => m.activation !== 'ACTIVE' && m.activation !== 'DONE')
    .map((m) => ({ m, c: bestCandidate(ctx, m, m.ap + cpFor(ctx, false, m)) }))
    .filter((e): e is { m: Salvager; c: Candidate } => e.c !== null);
  if (fresh.length) {
    const tier = (c: Candidate) =>
      c.category === 'WIN' ? 3 : c.category === 'ATTACK' ? 2 : c.category === 'MOVE' ? 1 : 0;
    fresh.sort((a, b) => {
      const t = tier(b.c) - tier(a.c);
      if (t !== 0) return t;
      if (a.c.category === 'MOVE' && b.c.category === 'MOVE') {
        // Purge : le Chalumeau passe derrière les éclaireurs sur un même trajet.
        // Boîte Noire : le coureur (puis le porteur) agit d'abord, l'escorte suit.
        const order = (u: Salvager) => {
          if (u.id !== ctx.primaryId) return 0;
          if (ctx.extractingAfterObjective || ctx.emergencyRetreating) return -100;
          if (view.mission.winType === 'PURGE_ROOM') return 100;
          return view.mission.winType === 'BOX_RETRIEVAL' ? -100 : 0;
        };
        const pa = order(a.m);
        const pb = order(b.m);
        return (a.c.goalCost ?? 0) + pa - ((b.c.goalCost ?? 0) + pb);
      }
      return b.c.score - a.c.score;
    });
    return emit(view, fresh[0].m, fresh[0].c);
  }

  // 4. PA déjà achetés sur un Ferrailleur clos ou PC restants pour une action décisive (tir au contact, Alerte).
  for (const m of ctx.alive) {
    if (m.activation !== 'DONE') continue;
    if (m.ap <= 0 && spareCp <= 0) continue;
    const c = bestCandidate(ctx, m, m.ap + spareCp);
    if (c && (c.cost <= m.ap || c.decisive)) return emit(view, m, c);
  }

  return { type: 'END_SALVAGER_TURN' };
}

// ---------------------------------------------------------------------------
// Réactions pendant la phase Sporulée
// ---------------------------------------------------------------------------

/**
 * Réponse aux fenêtres de la phase Sporulée : placement des hôtes révélés, action à PC
 * (tir ou assaut sur le Sporulé qui vient d'agir) et choix des tireurs en Alerte.
 * Renvoie null s'il n'y a rien à décider.
 */
export function chooseReaction(
  state: GameState,
  policy: SalvagerAiPolicy = DEFAULT_POLICY,
): GameAction | null {
  if (state.placement) return { type: 'AUTO_PLACE_SPORED' };
  const r = state.reaction;
  if (!r) return null;

  const view = projectPlayerVisibleState(state);

  if (r.stage === 'UNJAM') {
    const jammedSalvager = r.unjamSalvagerId
      ? view.salvagers.find((u) => u.id === r.unjamSalvagerId && u.alive)
      : null;
    return jammedSalvager && checkSalvagerAction(view, jammedSalvager, 'UNJAM').ok
      ? { type: 'REACTION_UNJAM' }
      : { type: 'REACTION_PASS' };
  }

  if (r.stage === 'OVERWATCH') {
    // Un Autocanon déjà rechargé risque d'exploser sur un triple : on l'écarte s'il n'est pas seul.
    if (r.selectedIds.length > 1) {
      for (const id of r.selectedIds) {
        const m = view.salvagers.find((u) => u.id === id);
        const def = getWeaponDef(m ? getRangedWeapon(m) : null);
        if (m && def?.explodesOnReloadedTriple && m.reloaded) {
          return { type: 'REACTION_TOGGLE_SHOOTER', salvagerId: id };
        }
      }
    }
    return { type: 'REACTION_CONFIRM_SHOOTERS' };
  }

  // Étape PC : un tir (ou un assaut) sur le Sporulé qui vient d'agir, s'il menace l'équipe.
  const target = view.spored.find((s) => s.id === r.sporedId && s.alive);
  if (!target || view.cp <= 0) return { type: 'REACTION_PASS' };
  const ctx = buildCtx(view, policy);
  const dist = nearestSalvagerDist(ctx, target.x, target.y);
  // Menace de mêlée imminente inférée uniquement depuis la géométrie visible (jamais depuis `state.ai`).
  const threatenedFrontSalvagers = new Set(
    ctx.alive
      .filter(
        (u) =>
          isDirectlyInFront(view, target.x, target.y, target.dir, u.x, u.y) &&
          !isDoorClosedBetween(view, target.x, target.y, u.x, u.y),
      )
      .map((u) => u.id),
  );
  if (dist > policy.reactionRange && threatenedFrontSalvagers.size === 0) {
    return { type: 'REACTION_PASS' };
  }

  let best: { m: Salvager; action: GameAction; score: number } | null = null;
  for (const m of ctx.alive) {
    // Un tireur en Alerte tirera gratuitement : payer son tir lui ferait perdre l'Alerte.
    if (m.overwatch && !m.jammed) continue;
    const weapon = getRangedWeapon(m);
    if (isDirectWeapon(weapon) && checkSalvagerAction(view, m, 'SHOOT').ok) {
      const visible = getVisibleSporedForSalvager(view, m);
      const i = visible.findIndex((s) => s.id === target.id);
      const front = isDirectlyInFront(view, m.x, m.y, m.dir, target.x, target.y);
      if (i >= 0 && (i === 0 || !front)) {
        const preview = buildD100TargetPreview(m, target, 'RANGED', { board: view }).preview;
        const hit = attackEffectiveness(preview, target.d100?.hp ?? 28);
        if (hit >= policy.reactionMinHit && (!best || hit > best.score)) {
          best = {
            m,
            action:
              i === 0
                ? { type: 'SHOOT_BUTTON' }
                : { type: 'CANVAS_CLICK', x: target.x, y: target.y },
            score: hit,
          };
        }
      }
    }
    // Assaut préventif si le Sporulé fait directement face à ce Ferrailleur au contact.
    if (threatenedFrontSalvagers.has(m.id) && getMeleeTargetForSalvager(view, m)?.id === target.id) {
      if (checkSalvagerAction(view, m, 'MELEE').ok) {
        const sporedFront = isDirectlyInFront(view, target.x, target.y, target.dir, m.x, m.y);
        const mSnap = buildSalvagerSnapshot(m);
        const sSnap = buildSporedSnapshot(target);
        const mWeapon = resolveMeleeWeaponForSalvager(m, { guarding: m.guard });
        const sWeapon = resolveMeleeWeaponForSpored(target);
        const atkPreview = getHitPreview({
          kind: 'MELEE',
          attacker: mSnap,
          defender: sSnap,
          weapon: mWeapon,
          defenderWeapon: sporedFront ? sWeapon : null,
        });
        const atkWin = estimateD100KillChance(atkPreview, target.d100?.hp ?? 28);
        // Un assaut préventif en réaction consomme 1 PC et n'évite la réplique ennemie que s'il abat la cible.
        if (atkWin >= 65 && (!best || atkWin > best.score)) {
          best = { m, action: { type: 'MELEE_BUTTON' }, score: atkWin };
        }
      }
    }
  }
  if (!best) return { type: 'REACTION_PASS' };
  return withSelection(view, best.m, best.action);
}

// ---------------------------------------------------------------------------
// Boucles utilitaires
// ---------------------------------------------------------------------------

export interface SalvagerTurnResult {
  state: GameState;
  /** Actions appliquées, dans l'ordre. */
  actions: GameAction[];
  /** Messages de refus du moteur (doit rester vide). */
  refusals: string[];
  /** Le garde-fou a dû forcer la fin du tour. */
  forcedEnd: boolean;
  /** Événements de jeu émis pendant le tour (tirs, mêlées, pertes). */
  events: GameEvent[];
}

/** Une action refusée par le moteur : état inchangé et message d'erreur. */
function isRefusal(before: GameState, res: { state: GameState; toast: string | null }): boolean {
  return res.toast !== null && res.state === before;
}

/**
 * Joue le tour des Ferrailleurs jusqu'à sa fin (ou la fin du contrat) en appliquant les
 * décisions de `chooseSalvagerAction`. `maxActions` borne le nombre d'actions (garde-fou).
 */
export function playSalvagerTurn(
  state: GameState,
  policy: SalvagerAiPolicy = DEFAULT_POLICY,
  maxActions = 300,
  options?: SalvagerAiOptions,
): SalvagerTurnResult {
  let current = state;
  const actions: GameAction[] = [];
  const refusals: string[] = [];
  const events: GameEvent[] = [];
  let idle = 0;
  while (current.phase === 'SALVAGERS' && actions.length < maxActions) {
    const action = chooseSalvagerAction(current, policy, options);
    if (!action) break;
    const res = applyGameAction(current, action);
    events.push(...res.events);
    actions.push(action);
    if (isRefusal(current, res)) refusals.push(res.toast!);
    idle = res.state === current ? idle + 1 : 0;
    current = res.state;
    if (idle >= 3) break;
  }
  let forcedEnd = false;
  if (current.phase === 'SALVAGERS') {
    forcedEnd = true;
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
    actions.push({ type: 'END_SALVAGER_TURN' });
    current = res.state;
  }
  return { state: current, actions, refusals, forcedEnd, events };
}

/**
 * Joue la phase Sporulée jusqu'au retour des Ferrailleurs (ou la fin du contrat), en
 * répondant aux fenêtres de réaction avec `chooseReaction` (dés tirés de `state.rngState`).
 */
export function playSporedPhase(
  state: GameState,
  policy: SalvagerAiPolicy = DEFAULT_POLICY,
  maxSteps = 1500,
): { state: GameState; refusals: string[]; steps: number; events: GameEvent[] } {
  let current = state;
  const refusals: string[] = [];
  const events: GameEvent[] = [];
  let steps = 0;
  while (current.phase === 'SPORED' && steps < maxSteps) {
    steps++;
    if (current.placement || current.reaction) {
      const action = chooseReaction(current, policy) ?? { type: 'REACTION_PASS' };
      const res = applyGameAction(current, action);
      events.push(...res.events);
      if (isRefusal(current, res)) refusals.push(res.toast!);
      // Sécurité : une réaction sans effet est passée pour ne jamais bloquer la phase.
      current =
        res.state === current
          ? applyGameAction(current, { type: 'REACTION_PASS' }).state
          : res.state;
      continue;
    }
    const step = applyAiStep(current);
    events.push(...step.events);
    current = step.state;
  }
  return { state: current, refusals, steps, events };
}
