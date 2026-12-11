/**
 * Simulation d'une partie complète IA contre IA, sans chrono ni animation.
 *
 * Pur et déterministe : la carte, l'escouade, le profil d'IA et la graine des dés
 * déterminent entièrement le résultat. Les statistiques sont tirées des événements de jeu
 * structurés (`GameEvent`) émis par le moteur.
 */
import { applyAiStep, applyGameAction, createInitialState } from '../engine';
import { createRng, deriveSubSeed } from '../rng';
import {
  SALVAGER_AI_PROFILES,
  chooseReaction,
  chooseSalvagerAction,
  playSalvagerTurn,
  playSporedPhase,
  type SalvagerAiPolicy,
} from '../salvagerAi';
import type {
  ArmorId,
  GameEvent,
  GameOverOutcome,
  GameState,
  LoadoutId,
  MeleeWeapon,
  MissionDef,
  ObjectiveImpossibleReason,
  RangedWeapon,
  WinType,
} from '../types';
import { withStatOverrides, type StatOverrides } from './variants';

export interface MatchConfig {
  mission: MissionDef;
  /** Graine des dés de la partie. */
  seed: number;
  policy?: SalvagerAiPolicy;
  /** Fenêtres de réaction (PC / Alertes croisées) pendant la phase Verdure (défaut : oui). */
  reactions?: boolean;
  /** Dotations imposées par emplacement (L/Z/G/D/N), sinon celles du contrat. */
  squad?: Partial<Record<string, LoadoutId>>;
  /** Armures imposées par emplacement. */
  squadArmors?: Partial<Record<string, ArmorId>>;
  /** Garde-fou : nombre maximal de tours joués (défaut 40). */
  turnLimit?: number;
  /** Surcharges des statistiques d'armures et d'armes (banc d'équilibrage). */
  stats?: StatOverrides;
  /** Autorise le bot à tenter de ramasser le butin optionnel (`PICKUP_LOOT`). */
  attemptLoot?: boolean;
  /** Ratio de tentative de butin ∈ [0, 1], tiré déterministement via `deriveSubSeed(seed, 'LOOT', 0)` si `attemptLoot` est omis. */
  lootAttemptRatio?: number;
}

export interface SalvagerMatchStats {
  id: string;
  code: string;
  name: string;
  loadout: LoadoutId | null;
  ranged: RangedWeapon;
  melee: MeleeWeapon | null;
  armor: ArmorId | null;
  survived: boolean;
  shots: number;
  hits: number;
  kills: number;
  overwatchShots: number;
  overwatchKills: number;
  jams: number;
  areaShots: number;
  areaKills: number;
  friendlyKills: number;
  meleeFights: number;
  meleeWins: number;
  meleeLosses: number;
  cemSurges: number;
  cemKills: number;
  /** Nombre d'objets de butin optionnel ramassés par ce Ferrailleur. */
  lootTaken?: number;
  /** Valeur totale (en Crédits) du butin optionnel ramassé par ce Ferrailleur. */
  lootValue?: number;
}

/** Statistiques d'un type d'ennemi (preset du catalogue) sur une partie. */
export interface EnemyMatchStats {
  /** Preset du catalogue (ou clé de composition libre). */
  enemy: string;
  spawned: number;
  killed: number;
  /** Corps-à-corps livrés contre un Ferrailleur. */
  meleeFights: number;
  /** Ferrailleurs tués au corps-à-corps. */
  salvagersKilled: number;
}

export type MatchOutcome = 'VICTORY' | 'FAILED_EXTRACTED' | 'DEFEAT' | 'ABORTED';

export interface MatchResult {
  missionId: string;
  missionLabel: string;
  winType: WinType;
  generator: MissionDef['generator'] | 'campaign' | 'classic';
  mapSeed: number | null;
  seed: number;
  policy: string;
  /** Libellé de la variante (composition / statistiques) jouée. */
  variant?: string;
  /** Index de la variante dans le lot (cellule d'un plan d'expérience). */
  variantIndex?: number;
  outcome: MatchOutcome;
  /** Issue détaillée du moteur (`VICTORY`, `FAILED_EXTRACTED`, `SQUAD_WIPED`, `TURN_LIMIT`, `TORCH_LOST`). */
  gameOverOutcome?: GameOverOutcome;
  /** Raison structurée d'impossibilité d'objectif si la partie est passée par cet état. */
  objectiveImpossibleReason?: ObjectiveImpossibleReason | null;
  endMessage: string;
  turns: number;
  kills: number;
  salvagersLost: number;
  salvagersTotal: number;
  refusals: number;
  forcedEnds: number;
  salvagers: SalvagerMatchStats[];
  /** Causes de perte des Ferrailleurs (texte du moteur, normalisé). */
  lossCauses: string[];
  /** Statistiques par type d'ennemi (ordre d'apparition). */
  enemies: EnemyMatchStats[];
  /** Nombre total d'objets de butin optionnel ramassés pendant la partie. */
  lootTaken?: number;
  /** Valeur totale (en Crédits) du butin optionnel ramassé pendant la partie. */
  lootValue?: number;
  /** Vrai si le bot d'escouade était autorisé à tenter le ramassage du butin. */
  lootAttempted?: boolean;
  /** Limite de tours autorisée pour le contrat (pour calcul de `T_ratio`). */
  turnLimit?: number;
}

const DEFAULT_POLICY = SALVAGER_AI_PROFILES.prudent;

/** Normalise la cause d'une perte (« submergé au CàC — 4 vs 5 [..] » → « submergé au CàC »). */
export function normalizeLossCause(reason: string): string {
  return (
    reason
      .split(/[—!([]/)[0]
      .trim()
      .replace(/\s+/g, ' ') || 'inconnue'
  );
}

function originOf(mission: MissionDef): MatchResult['generator'] {
  if (mission.generator) return mission.generator;
  if (mission.isProcedural) return 'campaign';
  return 'classic';
}

function emptyStats(state: GameState): Map<string, SalvagerMatchStats> {
  return new Map(
    state.salvagers.map((s) => [
      s.id,
      {
        id: s.id,
        code: s.code,
        name: s.name,
        loadout: s.loadout ?? null,
        ranged: s.ranged ?? null,
        melee: s.melee ?? null,
        armor: s.armor ?? null,
        survived: true,
        shots: 0,
        hits: 0,
        kills: 0,
        overwatchShots: 0,
        overwatchKills: 0,
        jams: 0,
        areaShots: 0,
        areaKills: 0,
        friendlyKills: 0,
        meleeFights: 0,
        meleeWins: 0,
        meleeLosses: 0,
        cemSurges: 0,
        cemKills: 0,
        lootTaken: 0,
        lootValue: 0,
      },
    ]),
  );
}

/** Intègre les événements de jeu dans les statistiques par Ferrailleur. */
export function accumulateEvents(
  stats: Map<string, SalvagerMatchStats>,
  events: readonly GameEvent[],
  lossCauses: string[],
  enemies: Map<string, EnemyMatchStats> = new Map(),
): void {
  const enemy = (id: string): EnemyMatchStats => {
    let e = enemies.get(id);
    if (!e) {
      e = { enemy: id, spawned: 0, killed: 0, meleeFights: 0, salvagersKilled: 0 };
      enemies.set(id, e);
    }
    return e;
  };
  for (const ev of events) {
    if (ev.kind === 'ENEMY_SPAWN') {
      enemy(ev.enemy).spawned++;
      continue;
    }
    if (ev.kind === 'ENEMY_DOWN') {
      enemy(ev.enemy).killed++;
      continue;
    }
    if (ev.kind === 'MELEE' && ev.enemy) {
      const e = enemy(ev.enemy);
      e.meleeFights++;
      if (ev.result === 'SPORED_WINS') e.salvagersKilled++;
    }
    const s = stats.get(ev.salvagerId);
    if (!s) continue;
    switch (ev.kind) {
      case 'SHOT':
        s.shots++;
        s.hits += ev.hits;
        s.kills += ev.kills;
        if (ev.jammed) s.jams++;
        if (ev.overwatch) {
          s.overwatchShots++;
          s.overwatchKills += ev.kills;
        }
        break;
      case 'AREA_SHOT':
        s.areaShots++;
        s.areaKills += ev.kills;
        s.kills += ev.kills;
        s.friendlyKills += ev.friendlyKills;
        break;
      case 'MELEE':
        s.meleeFights++;
        if (ev.result === 'SALVAGER_WINS') {
          s.meleeWins++;
          s.kills++;
        } else if (ev.result === 'SPORED_WINS') {
          s.meleeLosses++;
        }
        break;
      case 'CEM_SURGE':
        s.cemSurges++;
        s.cemKills += ev.kills;
        s.kills += ev.kills;
        break;
      case 'SALVAGER_DOWN':
        s.survived = false;
        lossCauses.push(normalizeLossCause(ev.reason));
        break;
      case 'LOOT_PICKUP':
        s.lootTaken = (s.lootTaken ?? 0) + ev.count;
        s.lootValue = (s.lootValue ?? 0) + ev.value;
        break;
      case 'EXPLOSION':
        break;
    }
  }
}

export interface DetailedMatchResult {
  result: MatchResult;
  finalState: GameState;
  events: GameEvent[];
}

/** Joue une partie complète et renvoie ses statistiques. */
export function runMatch(config: MatchConfig): MatchResult {
  return runMatchDetailed(config).result;
}

/** Joue une partie complète et renvoie ses statistiques, l'état final et les événements bruts. */
export function runMatchDetailed(config: MatchConfig): DetailedMatchResult {
  return withStatOverrides(config.stats, () => playMatch(config));
}

export function resolveMatchAttemptLoot(config: Pick<MatchConfig, 'seed' | 'attemptLoot' | 'lootAttemptRatio'>): boolean {
  if (config.attemptLoot !== undefined) return config.attemptLoot;
  if (config.lootAttemptRatio !== undefined) {
    const ratio = Math.max(0, Math.min(1, config.lootAttemptRatio));
    return createRng(deriveSubSeed(config.seed, 'LOOT', 0)).next() < ratio;
  }
  return false;
}

function playMatch(config: MatchConfig): DetailedMatchResult {
  const policy = config.policy ?? DEFAULT_POLICY;
  const turnLimit = config.turnLimit ?? 40;
  const attemptLoot = resolveMatchAttemptLoot(config);
  const aiOptions = attemptLoot ? { attemptLoot: true } : undefined;
  const mission: MissionDef = {
    ...config.mission,
    ...(config.squad ? { squad: { ...config.mission.squad, ...config.squad } } : {}),
    ...(config.squadArmors
      ? { squadArmors: { ...config.mission.squadArmors, ...config.squadArmors } }
      : {}),
  };

  const startRes = applyGameAction(createInitialState(0, mission), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission,
    timerEnabled: false,
    seed: config.seed,
  });
  let state = startRes.state;
  if (config.reactions === false) state = { ...state, reactionsEnabled: false };

  const stats = emptyStats(state);
  const lossCauses: string[] = [];
  const enemies = new Map<string, EnemyMatchStats>();
  const allEvents: GameEvent[] = [...startRes.events];
  accumulateEvents(stats, startRes.events, lossCauses, enemies);
  let refusals = 0;
  let forcedEnds = 0;
  let aborted = false;

  for (let guard = 0; state.phase !== 'GAMEOVER'; guard++) {
    if (state.turn > turnLimit || guard > turnLimit * 4) {
      aborted = true;
      break;
    }
    const before = state;
    if (state.phase === 'SALVAGERS') {
      const t = playSalvagerTurn(state, policy, 300, aiOptions);
      refusals += t.refusals.length;
      if (t.forcedEnd) forcedEnds++;
      allEvents.push(...t.events);
      accumulateEvents(stats, t.events, lossCauses, enemies);
      state = t.state;
    }
    if (state.phase === 'SPORED') {
      const v = playSporedPhase(state, policy);
      refusals += v.refusals.length;
      allEvents.push(...v.events);
      accumulateEvents(stats, v.events, lossCauses, enemies);
      state = v.state;
    }
    if (state === before) {
      aborted = true;
      break;
    }
  }

  const salvagers = [...stats.values()].map((s) => ({
    ...s,
    survived: state.salvagers.find((u) => u.id === s.id)?.alive ?? false,
  }));
  const lootTaken = salvagers.reduce((sum, s) => sum + (s.lootTaken ?? 0), 0);
  const lootValue = salvagers.reduce((sum, s) => sum + (s.lootValue ?? 0), 0);
  const authorizedTurns =
    typeof mission.maxTurns === 'number' && mission.maxTurns > 0 ? mission.maxTurns : turnLimit;
  const outcome: MatchOutcome =
    aborted || !state.gameOver
      ? 'ABORTED'
      : state.gameOver.victory
        ? 'VICTORY'
        : state.gameOver.outcome === 'FAILED_EXTRACTED'
          ? 'FAILED_EXTRACTED'
          : 'DEFEAT';
  return {
    result: {
      missionId: mission.id,
      missionLabel: `${mission.code} · ${mission.title}`,
      winType: mission.winType,
      generator: originOf(mission),
      mapSeed: mission.seed ?? null,
      seed: config.seed,
      policy: policy.id,
      outcome,
      ...(state.gameOver?.outcome ? { gameOverOutcome: state.gameOver.outcome } : {}),
      ...(state.objectiveImpossibleReason
        ? { objectiveImpossibleReason: state.objectiveImpossibleReason }
        : {}),
      endMessage: state.gameOver?.message ?? (aborted ? 'Partie interrompue (garde-fou)' : ''),
      turns: state.turn,
      kills: state.kills,
      salvagersLost: salvagers.filter((s) => !s.survived).length,
      salvagersTotal: salvagers.length,
      refusals,
      forcedEnds,
      salvagers,
      lossCauses,
      enemies: [...enemies.values()],
      lootTaken,
      lootValue,
      lootAttempted: attemptLoot,
      turnLimit: authorizedTurns,
    },
    finalState: state,
    events: allEvents,
  };
}

/** Une étape de visionnage : état après l'action, et l'action jouée. */
export interface MatchFrame {
  state: GameState;
  /** Libellé court de ce qui vient de se passer (action des Ferrailleurs, pas de la Verdure…). */
  label: string;
}

/**
 * Déroule une partie action par action (mode visionnage). Chaque appel à `next()` joue une
 * action des Ferrailleurs, une réaction ou un pas de l'IA de la Verdure ; renvoie `null` à la
 * fin de la partie (ou au garde-fou).
 */
export function createMatchStepper(config: MatchConfig): {
  initial: MatchFrame;
  next(): MatchFrame | null;
} {
  const policy = config.policy ?? DEFAULT_POLICY;
  const turnLimit = config.turnLimit ?? 40;
  const attemptLoot = resolveMatchAttemptLoot(config);
  const aiOptions = attemptLoot ? { attemptLoot: true } : undefined;
  const mission: MissionDef = {
    ...config.mission,
    ...(config.squad ? { squad: { ...config.mission.squad, ...config.squad } } : {}),
    ...(config.squadArmors
      ? { squadArmors: { ...config.mission.squadArmors, ...config.squadArmors } }
      : {}),
  };
  let state = withStatOverrides(config.stats, () =>
    applyGameAction(createInitialState(0, mission), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission,
      timerEnabled: false,
      seed: config.seed,
    }),
  ).state;
  if (config.reactions === false) state = { ...state, reactionsEnabled: false };
  let steps = 0;

  const step = (): MatchFrame | null => {
    if (state.phase === 'GAMEOVER' || state.turn > turnLimit || steps > turnLimit * 2500)
      return null;
    steps++;
    if (state.phase === 'SALVAGERS') {
      const action =
        chooseSalvagerAction(state, policy, aiOptions) ?? ({ type: 'END_SALVAGER_TURN' } as const);
      const res = applyGameAction(state, action);
      state =
        res.state === state && action.type !== 'END_SALVAGER_TURN'
          ? applyGameAction(state, { type: 'END_SALVAGER_TURN' }).state
          : res.state;
      return { state, label: `Ferrailleurs · ${action.type}` };
    }
    if (state.placement || state.reaction) {
      const action = chooseReaction(state, policy) ?? ({ type: 'REACTION_PASS' } as const);
      const res = applyGameAction(state, action);
      state =
        res.state === state ? applyGameAction(state, { type: 'REACTION_PASS' }).state : res.state;
      return { state, label: `Réaction · ${action.type}` };
    }
    state = applyAiStep(state).state;
    return { state, label: 'Verdure' };
  };
  const next = (): MatchFrame | null => withStatOverrides(config.stats, step);

  return { initial: { state, label: 'Déploiement' }, next };
}
