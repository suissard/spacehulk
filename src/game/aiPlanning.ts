import { getWeaponDef, weaponHasLimitedAmmo, weaponOverwatchRange, weaponRange } from './weapons';
/**
 * Planification tactique de l'IA Sporulée (fonctions pures, sans effet de bord).
 *
 * L'IA repose sur trois briques :
 *  1. un **champ de distance** (coût en PA jusqu'au Ferrailleur le plus proche, sas
 *     fermés compris, unités ignorées) qui donne une direction globale fiable même
 *     quand une coursive est momentanément encombrée ;
 *  2. une **portée d'activation** (programmation dynamique sur `(case, orientation, PA
 *     dépensés)`) qui respecte la matrice des coûts : avancer ou pas de côté 1 PA, reculer
 *     2 PA, pivot de 90° gratuit après un pas, pivot sur place 1 PA, sas devant 1 PA ;
 *  3. une **évaluation** de chaque destination : attaque (probabilités exactes de mêlée),
 *     approche, embuscade hors ligne de vue.
 *
 * Le moteur (`ai.ts`) replanifie à chaque pas : l'IA réagit donc aux sas ouverts,
 * aux enrayages et aux pertes subies pendant l'activation.
 */
import {
  DIR_DX,
  DIR_DY,
  chebyshev,
  getDirBetween,
  getEdgeKey,
  getLadderPartner,
  inBounds,
  isDoorGroupAdjacentToFire,
  isDoorClosedBetween,
  isEntrySealed,
  isOccupied,
  isWalkableTile,
} from './board';
import { getRangedWeapon } from './combat';
import {
  D100_ENEMY_MELEE_WEAPONS,
  buildSalvagerSnapshot,
  buildSporedSnapshot,
  getHitPreview,
  resolveMeleeWeaponForSalvager,
} from './d100';
import { getDefaultEnemyProfile, getEnemyProfile, type EnemyProfile } from './enemyProfile';
import { getStepNeighbors, hasLineOfSight, isDirectlyInFront } from './pathfinding';
import { RULES } from './rules';
import type { Direction, GameState, Point, Salvager, Spored } from './types';

export const UNREACHABLE = Number.POSITIVE_INFINITY;

/** Nombre de tours d'attente au-delà duquel un Écho / une Alpha passe en mode « assaut ». */
export const AI_PATIENCE_TURNS = 2;

/** Paramètres explicites de temporisation et de ralliement de l'unité Alpha (`profile.alpha`). */
export const ALPHA_RALLY_PARAMS = {
  /** Rayon (distance de Tchebychev) dans lequel un allié est considéré comme rallié. */
  rallyRadius: 4,
  /** Rayon d'attraction des monstres proches vers une Alpha qui temporise. */
  attractionRadius: 8,
  /** Nombre minimal d'alliés ralliés déclenchant l'assaut coordonné. */
  minRalliedAllies: 2,
  /** Plafond de tours d'attente avant assaut forcé (garantit l'absence d'attente infinie). */
  maxWaitTurns: 2,
} as const;

/** Poids de l'évaluation tactique (voir `docs/ai-strategies.md`). */
export const AI_WEIGHTS = {
  /** Valeur d'un Ferrailleur neutralisé (pondérée par la probabilité exacte de victoire). */
  kill: 1000,
  /** Coût de la perte du Sporulé (pondéré par sa probabilité de tomber). */
  death: 300,
  /** Coût d'un PA de distance (mode prudent / Alpha en temporisation). */
  distance: 12,
  /** Coût d'un PA de distance (mode offensif standard : domine toujours les tirs d'Alerte). */
  distanceOffensive: 24,
  /** Coût d'un tir d'Alerte encaissé pendant le trajet (prudent / assaut / offensif). */
  exposureCautious: 30,
  exposureAggressive: 6,
  exposureOffensive: 2,
  /** Coût de finir son tour dans la ligne de vue d'un Ferrailleur (prudent / assaut / offensif). */
  endWatchedCautious: 18,
  endWatchedAggressive: 4,
  endWatchedOffensive: 1,
  /** Bonus d'embuscade (réservé à la temporisation prudent / Alpha). */
  ambush: 20,
  /** Légère préférence pour conserver la destination choisie au pas précédent. */
  keepTarget: 3,
  /** Unité à saisie : bonus à finir son pas tournée vers un Ferrailleur au contact (il ne recule plus). */
  grapplePin: 25,
  /** Facteur appliqué au risque des tirs d'Alerte pour une unité exigeant plusieurs touches. */
  toughExposure: 0.35,
  /** Bonus de cohésion de meute pour une Alpha engagée à proximité de ses alliés (max 2 alliés). */
  alphaPackCohesion: 6,
} as const;

type BoardState = Pick<
  GameState,
  'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'salvagers' | 'spored' | 'blips'
> &
  Partial<Pick<GameState, 'barrierTiles' | 'ladders'>>;

export interface DistanceField {
  cols: number;
  rows: number;
  /** Coût en PA pour atteindre la case d'un Ferrailleur vivant (`UNREACHABLE` sinon). */
  cost: Float64Array;
}

export function fieldAt(field: DistanceField, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= field.cols || y >= field.rows) return UNREACHABLE;
  return field.cost[y * field.cols + x];
}

/**
 * Dijkstra multi-sources depuis un ensemble de cases cibles `targets` (8 directions et
 * échelles). Les unités sont ignorées, flammes et barrières bloquent, un sas fermé coûte
 * 1 PA supplémentaire.
 */
export function computeDistanceFieldFromTargets(
  state: BoardState,
  targets: readonly Point[],
  opts: { includeWeldedDoors?: boolean } = {},
): DistanceField {
  const { cols, rows } = state;
  const cost = new Float64Array(cols * rows).fill(UNREACHABLE);
  const maxCost = cols * rows * 2 + 2;
  const buckets: number[][] = [];
  const push = (idx: number, c: number) => {
    (buckets[c] ??= []).push(idx);
  };

  for (const t of targets) {
    if (!inBounds(state, t.x, t.y)) continue;
    const idx = t.y * cols + t.x;
    cost[idx] = 0;
    push(idx, 0);
  }

  for (let c = 0; c <= maxCost && c < buckets.length; c++) {
    const bucket = buckets[c];
    if (!bucket) continue;
    for (let i = 0; i < bucket.length; i++) {
      const idx = bucket[i];
      if (cost[idx] < c) continue;
      const x = idx % cols;
      const y = (idx - x) / cols;
      for (const n of getStepNeighbors(state, x, y, true, opts)) {
        const nc = c + RULES.sporedCosts.step + (n.door ? RULES.sporedCosts.door : 0);
        const nIdx = n.y * cols + n.x;
        if (nc < cost[nIdx]) {
          cost[nIdx] = nc;
          push(nIdx, nc);
        }
      }
    }
  }

  return { cols, rows, cost };
}

/**
 * Dijkstra multi-sources depuis tous les Ferrailleurs vivants (8 directions et échelles).
 * Les unités sont ignorées (elles bougent), flammes et barrières bloquent, un sas
 * fermé coûte 1 PA supplémentaire.
 */
export function computeSalvagerDistanceField(
  state: BoardState,
  opts: { includeWeldedDoors?: boolean } = {},
): DistanceField {
  return computeDistanceFieldFromTargets(
    state,
    state.salvagers.filter((m) => m.alive),
    opts,
  );
}

/** Nombre d'alliés vivants ralliés autour d'une unité Alpha dans un rayon donné. */
export function countAlphaRalliedAllies(
  state: Pick<GameState, 'spored'>,
  alpha: Pick<Spored, 'id' | 'x' | 'y'>,
  radius: number = ALPHA_RALLY_PARAMS.rallyRadius,
): number {
  let count = 0;
  for (const s of state.spored) {
    if (!s.alive || s.id === alpha.id) continue;
    if (chebyshev(s.x, s.y, alpha.x, alpha.y) <= radius) count++;
  }
  return count;
}

/** Vrai si la carte contient encore d'autres créatures, échos, réserves ou brèches de renfort ouvertes. */
export function canAlphaExpectAllies(
  state: Pick<GameState, 'spored' | 'blips' | 'blipReserve' | 'entryPoints'> &
    Partial<Pick<GameState, 'sealedEntries' | 'mission' | 'creaturePool'>>,
  alphaId: string,
): boolean {
  if (state.spored.some((s) => s.alive && s.id !== alphaId)) return true;
  if (state.blips.some((b) => b.alive)) return true;
  if (state.blipReserve.length > 0) return true;
  if (state.mission?.id.startsWith('duel_') || state.mission?.balance?.reinforcePerTurn === 0) {
    return false;
  }
  return state.entryPoints.some((p) => !isEntrySealed(state, p.x, p.y));
}

/**
 * Vrai lorsque l'unité Alpha doit passer à l'assaut : déjà engagée, seuil d'alliés
 * ralliés atteint, plafond d'attente atteint (anti-blocage) ou aucun allié possible.
 */
export function isAlphaReadyToCharge(
  state: Pick<GameState, 'spored' | 'blips' | 'blipReserve' | 'entryPoints'> &
    Partial<Pick<GameState, 'sealedEntries' | 'mission' | 'creaturePool'>>,
  alpha: Pick<Spored, 'id' | 'x' | 'y' | 'alphaWaitTurns' | 'alphaCommitted' | 'idleTurns'>,
): boolean {
  if (alpha.alphaCommitted) return true;
  if (!canAlphaExpectAllies(state, alpha.id)) return true;
  if (countAlphaRalliedAllies(state, alpha) >= ALPHA_RALLY_PARAMS.minRalliedAllies) return true;
  const waited = alpha.alphaWaitTurns ?? alpha.idleTurns ?? 0;
  return waited >= ALPHA_RALLY_PARAMS.maxWaitTurns;
}

/** Retourne l'Alpha en cours de temporisation la plus proche de `unit` dans le rayon d'attraction. */
export function findNearestTemporizingAlpha(
  state: Pick<GameState, 'spored' | 'blips' | 'blipReserve' | 'entryPoints'> &
    Partial<Pick<GameState, 'sealedEntries' | 'mission' | 'creaturePool'>>,
  unit: Pick<Spored, 'id' | 'x' | 'y'>,
): Spored | null {
  let best: Spored | null = null;
  let bestDist = Infinity;
  for (const s of state.spored) {
    if (!s.alive || s.id === unit.id) continue;
    if (!getEnemyProfile(s).alpha || s.alphaCommitted || isAlphaReadyToCharge(state, s)) continue;
    const d = chebyshev(s.x, s.y, unit.x, unit.y);
    if (d <= ALPHA_RALLY_PARAMS.attractionRadius && (d < bestDist || (d === bestDist && s.id < best!.id))) {
      best = s;
      bestDist = d;
    }
  }
  return best;
}

/**
 * Ferrailleurs vivants ayant la case en ligne de vue (Alerte : portée 12, outil prêt).
 * `maxRange` borne la portée (voile de spores de l'unité évaluée).
 */
export function countWatchers(
  state: BoardState,
  x: number,
  y: number,
  overwatchOnly: boolean,
  maxRange: number | null = null,
): number {
  let n = 0;
  for (const m of state.salvagers) {
    if (!m.alive) continue;
    if (overwatchOnly && (!m.overwatch || m.jammed)) continue;
    const weapon = getRangedWeapon(m);
    const base = overwatchOnly ? weaponOverwatchRange(weapon) : weaponRange(weapon);
    const range = maxRange === null ? base : Math.min(base, maxRange);
    if (hasLineOfSight(state, m.x, m.y, m.dir, x, y, range)) n++;
  }
  return n;
}

/** Une case est adjacente (diagonales comprises, ou par échelle) à un Ferrailleur vivant. */
export function isAdjacentToSalvager(state: BoardState, x: number, y: number): boolean {
  const ladder = getLadderPartner(state, x, y);
  return state.salvagers.some(
    (m) =>
      m.alive &&
      (chebyshev(m.x, m.y, x, y) <= 1 || (ladder !== null && ladder.x === m.x && ladder.y === m.y)),
  );
}

/** Première action concrète d'un plan d'activation. */
export type AiStep =
  | { kind: 'MOVE'; x: number; y: number; dir: Direction; cost: number }
  | { kind: 'TURN'; dir: Direction; cost: number }
  | { kind: 'DOOR'; tx: number; ty: number; dir: Direction; cost: number }
  | { kind: 'BREAK_DOOR'; tx: number; ty: number; dir: Direction; cost: number };

export interface ReachNode {
  x: number;
  y: number;
  /** Orientation à l'arrivée (sans objet pour un Écho). */
  dir: Direction;
  /** PA dépensés pour atteindre la case (ouvertures de sas et pivots compris). */
  ap: number;
  /** Nombre cumulé de tirs d'Alerte encaissés sur le trajet. */
  exposure: number;
  /** Nombre de cases en flammes traversées sur le trajet (risque 2+ par case hors Mycète-Mère). */
  fireSteps?: number;
  /** Si ce nœud se conclut par un bris de sas, case située juste derrière le sas visé. */
  breakTarget?: Point;
  /** Première action du trajet (null pour la position de départ). */
  firstStep: AiStep | null;
}

/**
 * Coût d'un pas de `(dx, dy)` pour une unité orientée `dir` : avant/côté 1 PA, arrière
 * `backCost` PA (2 par défaut, 1 pour un Rampant).
 */
export function sporedStepCost(
  dir: Direction,
  dx: number,
  dy: number,
  backCost: number = RULES.sporedCosts.back,
): number {
  const dot = DIR_DX[dir] * dx + DIR_DY[dir] * dy;
  return dot < 0 ? backCost : RULES.sporedCosts.step;
}

/** Paramètres de déplacement propres à l'unité (profil ennemi). */
export interface ReachOptions {
  backCost?: number;
  /** Voile de spores : seuls les tireurs à cette portée ou moins comptent. */
  veilRange?: number | null;
  /** Autorise l'unité à briser un sas fermé ou soudé au prix du reste de son tour. */
  canBreakDoors?: boolean;
}

function exposureCounter(state: BoardState, enabled: boolean, veilRange: number | null = null) {
  const memo = new Map<number, number>();
  return (x: number, y: number): number => {
    if (!enabled) return 0;
    const idx = y * state.cols + x;
    let v = memo.get(idx);
    if (v === undefined) {
      v = countWatchers(state, x, y, true, veilRange);
      memo.set(idx, v);
    }
    return v;
  };
}

/**
 * Énumère toutes les positions `(case, orientation)` atteignables par un Sporulé avec
 * `apBudget` PA, en conservant pour chacune le chemin le moins exposé aux tirs d'Alerte.
 */
export function computeSporedReach(
  state: BoardState,
  start: Point & { dir: Direction },
  apBudget: number,
  trackExposure = true,
  opts: ReachOptions = {},
): ReachNode[] {
  const { cols } = state;
  const exposureAt = exposureCounter(state, trackExposure, opts.veilRange ?? null);
  const backCost = opts.backCost ?? RULES.sporedCosts.back;
  const best: Map<number, ReachNode>[] = Array.from({ length: apBudget + 1 }, () => new Map());
  const breakNodes: ReachNode[] = [];
  const keyOf = (x: number, y: number, d: Direction) => (y * cols + x) * 4 + d;
  best[0].set(keyOf(start.x, start.y, start.dir), {
    x: start.x,
    y: start.y,
    dir: start.dir,
    ap: 0,
    exposure: 0,
    fireSteps: 0,
    firstStep: null,
  });

  const hazardCost = (n: ReachNode) => n.exposure + (n.fireSteps ?? 0) * 5;
  const offer = (node: ReachNode) => {
    if (node.ap > apBudget) return;
    const k = keyOf(node.x, node.y, node.dir);
    const prev = best[node.ap].get(k);
    if (!prev || hazardCost(node) < hazardCost(prev)) best[node.ap].set(k, node);
  };

  for (let a = 0; a <= apBudget; a++) {
    for (const node of [...best[a].values()]) {
      // Pivots sur place (90° ou 180°) : 1 PA, déclenche l'Alerte comme toute action.
      for (const delta of [1, 2, 3] as const) {
        const nd = ((node.dir + delta) % 4) as Direction;
        const cost = RULES.sporedCosts.turn;
        offer({
          x: node.x,
          y: node.y,
          dir: nd,
          ap: a + cost,
          exposure: node.exposure + exposureAt(node.x, node.y),
          fireSteps: node.fireSteps ?? 0,
          firstStep: node.firstStep ?? { kind: 'TURN', dir: nd, cost },
        });
      }

      for (const n of getStepNeighbors(state, node.x, node.y, true, {
        includeWeldedDoors: opts.canBreakDoors,
      })) {
        if (n.door && opts.canBreakDoors) {
          // Bris de sas fermé ou soudé : exige d'être face au sas et consomme le reste du tour.
          if (getDirBetween(node.x, node.y, n.x, n.y) === node.dir && a < apBudget) {
            breakNodes.push({
              x: node.x,
              y: node.y,
              dir: node.dir,
              ap: apBudget,
              exposure: node.exposure + exposureAt(node.x, node.y),
              fireSteps: node.fireSteps ?? 0,
              breakTarget: { x: n.x, y: n.y },
              firstStep: node.firstStep ?? {
                kind: 'BREAK_DOOR',
                tx: n.x,
                ty: n.y,
                dir: node.dir,
                cost: apBudget - a,
              },
            });
          }
          continue;
        }
        if (n.x === start.x && n.y === start.y) continue;
        if (isOccupied(state, n.x, n.y)) continue;
        const dx = n.x - node.x;
        const dy = n.y - node.y;
        const ladder = Math.abs(dx) > 1 || Math.abs(dy) > 1;
        let cost = ladder ? RULES.sporedCosts.step : sporedStepCost(node.dir, dx, dy, backCost);
        let exposure = node.exposure + exposureAt(n.x, n.y);
        const fireSteps = (node.fireSteps ?? 0) + (state.fireTiles[`${n.x},${n.y}`] ? 1 : 0);
        let first: AiStep | null = node.firstStep;
        if (n.door) {
          // Un sas s'ouvre seulement s'il est devant le Sporulé.
          if (getDirBetween(node.x, node.y, n.x, n.y) !== node.dir) continue;
          cost = RULES.sporedCosts.door + RULES.sporedCosts.step;
          exposure += exposureAt(node.x, node.y);
          first ??= { kind: 'DOOR', tx: n.x, ty: n.y, dir: node.dir, cost: RULES.sporedCosts.door };
        }
        // Pivot gratuit de 90° pendant le déplacement.
        for (const delta of [0, 1, 3] as const) {
          const nd = ((node.dir + delta) % 4) as Direction;
          offer({
            x: n.x,
            y: n.y,
            dir: nd,
            ap: a + cost,
            exposure,
            fireSteps,
            firstStep: first ?? { kind: 'MOVE', x: n.x, y: n.y, dir: nd, cost },
          });
        }
      }
    }
  }

  const out: ReachNode[] = [...breakNodes];
  for (const level of best) out.push(...level.values());
  return out;
}

/**
 * Portée d'un Écho : déplacement omnidirectionnel à 1 PA par case (sas 1 PA), sans jamais
 * entrer dans la ligne de vue d'un Ferrailleur ni sur une case qui lui est adjacente.
 */
export function computeBlipReach(state: BoardState, start: Point, apBudget: number): ReachNode[] {
  const { cols } = state;
  const visibleMemo = new Map<number, boolean>();
  const forbidden = (x: number, y: number): boolean => {
    const idx = y * cols + x;
    let v = visibleMemo.get(idx);
    if (v === undefined) {
      v =
        Boolean(state.fireTiles[`${x},${y}`]) ||
        isAdjacentToSalvager(state, x, y) ||
        countWatchers(state, x, y, false) > 0;
      visibleMemo.set(idx, v);
    }
    return v;
  };

  const dist = new Map<number, ReachNode>();
  const startNode: ReachNode = { x: start.x, y: start.y, dir: 0, ap: 0, exposure: 0, firstStep: null };
  dist.set(start.y * cols + start.x, startNode);
  const buckets: ReachNode[][] = Array.from({ length: apBudget + 1 }, () => []);
  buckets[0].push(startNode);

  for (let a = 0; a <= apBudget; a++) {
    for (const node of buckets[a]) {
      if (dist.get(node.y * cols + node.x) !== node) continue;
      for (const n of getStepNeighbors(state, node.x, node.y, true)) {
        if (isOccupied(state, n.x, n.y) || forbidden(n.x, n.y)) continue;
        const cost = RULES.sporedCosts.step + (n.door ? RULES.sporedCosts.door : 0);
        const na = a + cost;
        if (na > apBudget) continue;
        const idx = n.y * cols + n.x;
        const prev = dist.get(idx);
        if (prev && prev.ap <= na) continue;
        const dir = getDirBetween(node.x, node.y, n.x, n.y);
        const first: AiStep =
          node.firstStep ??
          (n.door
            ? { kind: 'DOOR', tx: n.x, ty: n.y, dir, cost: RULES.sporedCosts.door }
            : { kind: 'MOVE', x: n.x, y: n.y, dir, cost: RULES.sporedCosts.step });
        const next: ReachNode = { x: n.x, y: n.y, dir, ap: na, exposure: 0, firstStep: first };
        dist.set(idx, next);
        buckets[na].push(next);
      }
    }
  }
  return [...dist.values()];
}

export type SporedPlan =
  | { kind: 'ATTACK'; salvagerId: string; node: ReachNode; score: number }
  | { kind: 'MOVE'; node: ReachNode; score: number }
  | { kind: 'WAIT'; score: number };

export interface PlanContext {
  field: DistanceField;
  /** Destination retenue au pas précédent (stabilise la trajectoire). */
  previousTarget?: Point | null;
  /** Mode assaut : l'unité accepte de traverser les lignes de tir. */
  aggressive?: boolean;
  /** Profil de l'unité planifiée (défaut : Sporulé ordinaire). */
  enemy?: EnemyProfile;
  /** Alpha en temporisation : ne charge pas seule tant que son seuil n'est pas atteint. */
  temporize?: boolean;
  /** Identifiant de l'unité planifiée (pour exclure l'unité elle-même de la cohésion de meute). */
  unitId?: string;
  /** Cible de ralliement (position de l'Alpha) pour regrouper les créatures proches. */
  rallyTarget?: Point | null;
  /** Champ de distance vers `rallyTarget`. */
  rallyField?: DistanceField;
}

/**
 * Valeur espérée d'une suite de `attacks` assauts contre `salvager` depuis `from` (orientation
 * `dir`, le Ferrailleur directement devant) : chaque assaut peut infliger des dégâts ou abattre la cible.
 */
export function attackValue(
  state: BoardState,
  from: Point & { dir: Direction },
  salvager: Salvager,
  attacks: number,
  enemy?: Pick<EnemyProfile, 'bodyId'>,
): number {
  const salvagerFront = isDirectlyInFront(state, salvager.x, salvager.y, salvager.dir, from.x, from.y);
  const bodyId = enemy?.bodyId ?? 'spored_host';
  const enemySnap = buildSporedSnapshot(
    bodyId === 'spored_host'
      ? {}
      : { composition: { bodyId, equipment: {} } },
  );
  const enemyWeapon =
    bodyId === 'spored_creeper'
      ? D100_ENEMY_MELEE_WEAPONS.fungal_creeper_claws
      : bodyId === 'spored_brute'
        ? D100_ENEMY_MELEE_WEAPONS.fungal_thorn_spurs
        : bodyId === 'mycelium_mother'
          ? D100_ENEMY_MELEE_WEAPONS.fungal_scythes
          : D100_ENEMY_MELEE_WEAPONS.fungal_claws;
  const salvagerWeapon = resolveMeleeWeaponForSalvager(salvager, { guarding: salvager.guard });
  const defenderWeapon = salvagerFront ? salvagerWeapon : null;
  const salvagerSnap = buildSalvagerSnapshot(salvager);
  const preview = getHitPreview({
    kind: 'MELEE',
    attacker: enemySnap,
    defender: salvagerSnap,
    weapon: enemyWeapon,
    defenderWeapon,
  });
  const counterPreview = salvagerFront
    ? getHitPreview({
        kind: 'MELEE',
        attacker: salvagerSnap,
        defender: enemySnap,
        weapon: salvagerWeapon,
        defenderWeapon: enemyWeapon,
      })
    : null;
  const avgDmg = (preview.minHpDamage + preview.maxHpDamage) / 2;
  const hp = Math.max(1, salvager.d100?.hp ?? 26);
  const pKill = (preview.hitThreshold / 100) * Math.min(1, avgDmg / hp);
  const enemyHp = Math.max(1, enemySnap.body.maxHP);
  const counterAvg = counterPreview
    ? (counterPreview.minHpDamage + counterPreview.maxHpDamage) / 2
    : 0;
  const pDie = counterPreview
    ? (counterPreview.hitThreshold / 100) * Math.min(1, counterAvg / enemyHp) * 0.8
    : 0;
  let alive = 1;
  let kill = 0;
  let death = 0;
  for (let i = 0; i < attacks; i++) {
    kill += alive * pKill;
    death += alive * pDie;
    alive *= Math.max(0, 1 - pKill - pDie);
  }
  return AI_WEIGHTS.kill * kill - AI_WEIGHTS.death * death;
}

/** Le nœud fait face à un Ferrailleur au contact, sans sas fermé (saisie des Vrilles). */
function pinsSalvager(state: BoardState, node: ReachNode): boolean {
  const tx = node.x + DIR_DX[node.dir];
  const ty = node.y + DIR_DY[node.dir];
  return state.salvagers.some(
    (m) => m.alive && m.x === tx && m.y === ty && !isDoorClosedBetween(state, node.x, node.y, tx, ty),
  );
}

/** Attaque possible depuis le nœud : Ferrailleur directement devant, coût (sas compris). */
function attackFromNode(
  state: BoardState,
  node: ReachNode,
  canBreakDoors = false,
): { salvager: Salvager; cost: number } | null {
  const tiles: Point[] = [{ x: node.x + DIR_DX[node.dir], y: node.y + DIR_DY[node.dir] }];
  const ladder = getLadderPartner(state, node.x, node.y);
  if (ladder) tiles.push(ladder);
  for (const t of tiles) {
    const salvager = state.salvagers.find((m) => m.alive && m.x === t.x && m.y === t.y);
    if (!salvager) continue;
    const door = isDoorClosedBetween(state, node.x, node.y, t.x, t.y);
    if (door) {
      const doorKey = getEdgeKey(node.x, node.y, t.x, t.y);
      if (canBreakDoors || state.doors[doorKey]?.welded) continue;
      if (state.doors[doorKey] && isDoorGroupAdjacentToFire(state, doorKey)) continue;
    }
    return { salvager, cost: RULES.sporedCosts.attack + (door ? RULES.sporedCosts.door : 0) };
  }
  return null;
}

/**
 * Choisit la meilleure action d'un Sporulé disposant de `ap` PA depuis `from`.
 * Retourne l'attaque à mener (éventuellement après déplacement), le déplacement
 * d'approche/embuscade, ou l'attente sur place.
 */
export function planSpored(
  state: BoardState,
  from: Point & { dir?: Direction },
  ap: number,
  ctx: PlanContext,
): SporedPlan {
  const enemy = ctx.enemy ?? getDefaultEnemyProfile();
  const temporize = Boolean(ctx.temporize);
  const rallyTarget = !temporize ? (ctx.rallyTarget ?? null) : null;
  const rallyField = rallyTarget ? (ctx.rallyField ?? computeDistanceFieldFromTargets(state, [rallyTarget])) : null;
  // Les monstres standards avancent et engagent directement ; l'Alpha seule temporise puis
  // conserve une prudence accrue face aux lignes d'Alerte en restant au contact de son groupe.
  const tough = enemy.hitsToKill > 1 ? AI_WEIGHTS.toughExposure : 1;
  const expW = temporize
    ? AI_WEIGHTS.exposureCautious * tough
    : enemy.alpha
      ? AI_WEIGHTS.exposureAggressive
      : AI_WEIGHTS.exposureOffensive * tough;
  const endW = temporize
    ? AI_WEIGHTS.endWatchedCautious * tough
    : enemy.alpha
      ? AI_WEIGHTS.endWatchedAggressive
      : AI_WEIGHTS.endWatchedOffensive * tough;
  const distW = temporize ? AI_WEIGHTS.distance : AI_WEIGHTS.distanceOffensive;
  const startDir = from.dir ?? facingTowardSalvagers(state, from, ctx.field) ?? 2;
  const nodes = computeSporedReach(state, { x: from.x, y: from.y, dir: startDir }, ap, true, {
    backCost: enemy.backCost,
    veilRange: enemy.sporeVeilRange,
    canBreakDoors: enemy.canBreakDoors,
  });

  interface RankedAttack {
    plan: Extract<SporedPlan, { kind: 'ATTACK' }>;
    salvager: Salvager;
    strikeAp: number;
    dist: number;
    fireSteps: number;
  }

  let bestAttack: RankedAttack | null = null;
  let bestMove: { node: ReachNode; score: number } | null = null;
  const prev = ctx.previousTarget;
  const startDist = fieldAt(ctx.field, from.x, from.y);
  const watchersMemo = new Map<number, number>();
  const watchersAt = (x: number, y: number): number => {
    const idx = y * state.cols + x;
    let v = watchersMemo.get(idx);
    if (v === undefined) {
      v = countWatchers(state, x, y, false, enemy.sporeVeilRange);
      watchersMemo.set(idx, v);
    }
    return v;
  };
  const startWatched = watchersAt(from.x, from.y) > 0;

  const isBetterAttack = (cand: RankedAttack, cur: RankedAttack): boolean => {
    if (cand.fireSteps !== cur.fireSteps) return cand.fireSteps < cur.fireSteps;
    if (cand.strikeAp !== cur.strikeAp) return cand.strikeAp < cur.strikeAp;
    if (cand.dist !== cur.dist) return cand.dist < cur.dist;
    if (cand.salvager.id === cur.salvager.id) {
      if (cand.plan.score !== cur.plan.score) return cand.plan.score > cur.plan.score;
    } else {
      const codeCmp = cand.salvager.code.localeCompare(cur.salvager.code);
      if (codeCmp !== 0) return codeCmp < 0;
      const idCmp = cand.salvager.id.localeCompare(cur.salvager.id);
      if (idCmp !== 0) return idCmp < 0;
    }
    if (cand.plan.node.y !== cur.plan.node.y) return cand.plan.node.y < cur.plan.node.y;
    if (cand.plan.node.x !== cur.plan.node.x) return cand.plan.node.x < cur.plan.node.x;
    return cand.plan.node.dir < cur.plan.node.dir;
  };

  for (const node of nodes) {
    const remaining = ap - node.ap;
    const keep = prev && prev.x === node.x && prev.y === node.y ? AI_WEIGHTS.keepTarget : 0;
    const fireSteps = enemy.immuneFire ? 0 : (node.fireSteps ?? 0);
    const fireSurvival = fireSteps > 0 ? (1 / 6) ** fireSteps : 1;
    const firePenalty = fireSteps > 0 ? AI_WEIGHTS.death * (1 - fireSurvival) : 0;

    const atk = node.breakTarget ? null : attackFromNode(state, node, enemy.canBreakDoors);
    if (atk && remaining >= atk.cost) {
      // En temporisation ou ralliement, on ne charge pas un Ferrailleur éloigné : seule l'autodéfense au contact reste active.
      const adjacentContact = chebyshev(from.x, from.y, atk.salvager.x, atk.salvager.y) <= 1;
      if ((!temporize && !rallyTarget) || adjacentContact) {
        const attacks = 1 + Math.floor((remaining - atk.cost) / RULES.sporedCosts.attack);
        const score =
          attackValue(state, node, atk.salvager, attacks, enemy) * fireSurvival -
          firePenalty -
          node.exposure * expW -
          node.ap * 0.5 +
          keep;
        const candidate: RankedAttack = {
          plan: { kind: 'ATTACK', salvagerId: atk.salvager.id, node, score },
          salvager: atk.salvager,
          strikeAp: node.ap + atk.cost,
          dist: chebyshev(from.x, from.y, atk.salvager.x, atk.salvager.y),
          fireSteps,
        };
        if (!bestAttack || isBetterAttack(candidate, bestAttack)) {
          bestAttack = candidate;
        }
      }
    }

    const dist = node.breakTarget
      ? fieldAt(ctx.field, node.breakTarget.x, node.breakTarget.y)
      : fieldAt(ctx.field, node.x, node.y);
    if (dist === UNREACHABLE) continue;

    if (temporize) {
      // L'Alpha en temporisation ne se rapproche pas des Ferrailleurs ; si elle est déjà à couvert, elle attend.
      if (!startWatched && node.firstStep !== null) continue;
      if (startDist !== UNREACHABLE && dist < startDist) continue;
      const watchers = watchersAt(node.x, node.y);
      const score =
        dist * 2 -
        firePenalty -
        node.exposure * expW -
        watchers * endW -
        node.ap * 0.1 +
        keep;
      if (!bestMove || score > bestMove.score) bestMove = { node, score };
      continue;
    }

    if (rallyTarget && rallyField) {
      const rDist = node.breakTarget
        ? fieldAt(rallyField, node.breakTarget.x, node.breakTarget.y)
        : fieldAt(rallyField, node.x, node.y);
      if (rDist !== UNREACHABLE) {
        const startCheb = chebyshev(from.x, from.y, rallyTarget.x, rallyTarget.y);
        const nodeCheb = chebyshev(node.x, node.y, rallyTarget.x, rallyTarget.y);
        // Déjà regroupé tout près de l'Alpha (<= 2 cases) : tient sa position si hors de vue.
        if (startCheb <= 2 && !startWatched && node.firstStep !== null) continue;
        if (startCheb <= 2 && nodeCheb > 2) continue;
        const watchers = watchersAt(node.x, node.y);
        const score =
          -distW * rDist -
          firePenalty -
          node.exposure * AI_WEIGHTS.exposureAggressive -
          watchers * AI_WEIGHTS.endWatchedAggressive -
          node.ap * 0.1 +
          keep;
        if (!bestMove || score > bestMove.score) bestMove = { node, score };
        continue;
      }
    }

    const watchers = watchersAt(node.x, node.y);
    const pin = enemy.grapple && pinsSalvager(state, node) ? AI_WEIGHTS.grapplePin : 0;
    let packBonus = 0;
    if (enemy.alpha) {
      let nearbyAllies = 0;
      for (const ally of state.spored) {
        if (!ally.alive || ally.id === ctx.unitId) continue;
        if (ally.x === from.x && ally.y === from.y && !ctx.unitId) continue;
        if (chebyshev(ally.x, ally.y, node.x, node.y) <= 2) {
          nearbyAllies++;
          if (nearbyAllies >= 2) break;
        }
      }
      packBonus = nearbyAllies * AI_WEIGHTS.alphaPackCohesion;
    }
    const faceAdjacentBonus =
      node.x === from.x &&
      node.y === from.y &&
      node.firstStep?.kind === 'TURN' &&
      state.salvagers.some(
        (m) => m.alive && isDirectlyInFront(state, node.x, node.y, node.dir, m.x, m.y),
      )
        ? 1
        : 0;
    const score =
      -distW * dist -
      firePenalty -
      node.exposure * expW -
      watchers * endW +
      pin +
      packBonus +
      faceAdjacentBonus -
      node.ap * 0.1 +
      keep;
    if (!bestMove || score > bestMove.score) bestMove = { node, score };
  }

  // Dès qu'une proie est atteignable sans traverser de flammes mortelles, le Sporulé attaque toujours (jamais de repli).
  if (bestAttack && (bestAttack.fireSteps === 0 || !bestMove || bestAttack.plan.score >= bestMove.score)) {
    return bestAttack.plan;
  }
  if (!bestMove || !bestMove.node.firstStep) return { kind: 'WAIT', score: bestMove?.score ?? 0 };
  return { kind: 'MOVE', node: bestMove.node, score: bestMove.score };
}

export type BlipPlan = { kind: 'MOVE'; node: ReachNode } | { kind: 'WAIT' };

/**
 * Déplacement d'un Écho : il progresse vers les Ferrailleurs sans jamais entrer dans leur
 * ligne de vue ni sur une case adjacente, et s'arrête au plus près (embuscade) quand la
 * route est surveillée.
 */
export function planBlipMove(
  state: BoardState,
  from: Point,
  ap: number,
  ctx: PlanContext,
): BlipPlan {
  const nodes = computeBlipReach(state, from, ap);
  let best: { node: ReachNode; score: number } | null = null;
  const prev = ctx.previousTarget;
  for (const node of nodes) {
    const dist = node.breakTarget
      ? fieldAt(ctx.field, node.breakTarget.x, node.breakTarget.y)
      : fieldAt(ctx.field, node.x, node.y);
    if (dist === UNREACHABLE) continue;
    const keep = prev && prev.x === node.x && prev.y === node.y ? AI_WEIGHTS.keepTarget : 0;
    const score = -AI_WEIGHTS.distance * dist - node.ap * 0.1 + keep;
    if (!best || score > best.score) best = { node, score };
  }
  if (!best || !best.node.firstStep) return { kind: 'WAIT' };
  return { kind: 'MOVE', node: best.node };
}

/** Une case est interdite à un Écho (feu, ligne de vue ou contact d'un Ferrailleur). */
export function isBlipForbiddenTile(state: BoardState, x: number, y: number): boolean {
  return (
    Boolean(state.fireTiles[`${x},${y}`]) ||
    isAdjacentToSalvager(state, x, y) ||
    countWatchers(state, x, y, false) > 0
  );
}

/**
 * Orientation d'une unité sporulée « vers l'équipe » : direction du pas qui fait le plus
 * baisser le champ de distance, à défaut direction géométrique du Ferrailleur le plus proche.
 */
export function facingTowardSalvagers(
  state: BoardState,
  from: Point,
  field?: DistanceField,
): Direction | null {
  const f = field ?? computeSalvagerDistanceField(state);
  let bestDir: Direction | null = null;
  let bestCost = fieldAt(f, from.x, from.y);
  for (let d = 0; d < 4; d++) {
    const nx = from.x + DIR_DX[d];
    const ny = from.y + DIR_DY[d];
    if (!isWalkableTile(state, nx, ny)) continue;
    const c =
      fieldAt(f, nx, ny) +
      (isDoorClosedBetween(state, from.x, from.y, nx, ny) ? RULES.sporedCosts.door : 0);
    if (c < bestCost) {
      bestCost = c;
      bestDir = d as Direction;
    }
  }
  // Un Ferrailleur au contact : lui faire face directement.
  for (const m of state.salvagers) {
    if (m.alive && Math.abs(m.x - from.x) + Math.abs(m.y - from.y) === 1) {
      return getDirBetween(from.x, from.y, m.x, m.y);
    }
  }
  if (bestDir !== null) return bestDir;

  let nearest: Salvager | null = null;
  let nd = Infinity;
  for (const m of state.salvagers) {
    if (!m.alive) continue;
    const dd = Math.abs(m.x - from.x) + Math.abs(m.y - from.y);
    if (dd < nd) {
      nd = dd;
      nearest = m;
    }
  }
  return nearest ? getDirBetween(from.x, from.y, nearest.x, nearest.y) : null;
}

/** Le Ferrailleur a une arme capable de tirer en Alerte (pour l'IA et l'UI). */
export function canOverwatchShoot(m: Salvager): boolean {
  const w = getRangedWeapon(m);
  const def = getWeaponDef(w);
  if (!def || !def.overwatch || def.mode !== 'DIRECT') return false;
  if (weaponHasLimitedAmmo(w) && m.ammo <= 0) return false;
  return m.overwatch && !m.jammed;
}
