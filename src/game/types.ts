export type Direction = 0 | 1 | 2 | 3; // 0=Nord, 1=Est, 2=Sud, 3=Ouest

export type TileType = 0 | 1 | 3 | 4 | 5;

export interface Point {
  x: number;
  y: number;
}

export interface Door {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  open: boolean;
}

export type MarineRole = 'SERGEANT' | 'FLAMER' | 'MARINE';

export interface MarineTemplate {
  id: string;
  code: string;
  name: string;
  role: MarineRole;
  weapon: string;
  isFlamer: boolean;
  meleeBonus: number;
}

export interface Marine extends MarineTemplate {
  x: number;
  y: number;
  dir: Direction;
  ap: number;
  alive: boolean;
  overwatch: boolean;
  jammed: boolean;
  guard: boolean;
  hasCat: boolean;
  ammo: number;
  sustainedTarget: string | null;
}

export interface Stealer {
  id: string;
  x: number;
  y: number;
  spawnOrigin?: Point;
  dir: Direction;
  ap: number;
  actedThisTurn: boolean;
  alive: boolean;
  /** Tours consécutifs passés sans bouger ni attaquer (patience de l'IA). */
  idleTurns?: number;
}

export interface Blip {
  id: string;
  x: number;
  y: number;
  count: number;
  alive: boolean;
  /** Orientation (direction du dernier pas) : les Genestealers surnuméraires apparaissent derrière. */
  dir?: Direction;
  /** Tours consécutifs passés sans bouger (patience de l'IA). */
  idleTurns?: number;
}

export type UnitRef =
  | { type: 'MARINE'; unit: Marine }
  | { type: 'STEALER'; unit: Stealer }
  | { type: 'BLIP'; unit: Blip };

export type WinType = 'PURGE_ROOM' | 'KILL_COUNT' | 'CAT_RETRIEVAL' | 'SURVIVE_TURNS';

export interface MissionMarineSpawn {
  x: number;
  y: number;
  dir: Direction;
}

export interface MissionBalanceConfig {
  /** Budget de difficulté total alloué pour cette mission (borné [18..100]). */
  difficultyBudget: number;
  /** Palier de difficulté (1..5). */
  tier: number;
  /** Limite de tours optionnelle (null pour les missions de survie ou classiques). */
  maxTurns: number | null;
  /** Bonus de Points de Commandement par tour (0..2, total plafonné). */
  cpBonus: number;
  /** Nombre de blips de renfort par tour en début de partie. */
  reinforcePerTurn: number;
  /** Tour à partir duquel les renforts augmentent (+1 blip/tour, max 2). */
  reinforceRampTurn: number;
  /** Taille maximale d'un blip (1..3 Genestealers). */
  maxBlipSize: number;
  /** Plafond souple d'ennemis actifs simultanés pour garantir la jouabilité. */
  maxActiveStealers: number;
  /** Distance BFS minimale garantie entre le déploiement et tout spawn/blip initial. */
  minSpawnDistance: number;
}

export interface MissionDef {
  id: string;
  code: string;
  title: string;
  shortObj: string;
  desc: string;
  winType: WinType;
  winTarget: number;
  catPos: Point | null;
  map: TileType[][];
  doors: [number, number, number, number][];
  marines: MissionMarineSpawn[];
  initialBlips: Point[];
  /** Métadonnées optionnelles (renseignées sur les missions procédurales). */
  seed?: number;
  missionNumber?: number;
  isProcedural?: boolean;
  maxTurns?: number | null;
  balance?: MissionBalanceConfig;
  purgeRoomCenter?: Point | null;
}

export type GamePhase = 'MENU' | 'MARINES' | 'STEALERS' | 'GAMEOVER';

export type TargetMode = null | 'FLAMER';

export type MoveType = 'FWD' | 'DIAG_L' | 'DIAG_R' | 'BACK';

export interface MoveOption {
  type: MoveType;
  x: number;
  y: number;
  cost: number;
}

export type SoundId =
  | 'PING'
  | 'STEP'
  | 'DOOR'
  | 'BOLTER'
  | 'FLAMER'
  | 'JAM'
  | 'MELEE'
  | 'SCREECH'
  | 'RICOCHET';

export interface BolterTracer {
  /** Coordonnée X finale de la balle (en unités de case, flottant). */
  ex: number;
  /** Coordonnée Y finale de la balle (en unités de case, flottant). */
  ey: number;
  /** Décalage normalisé de départ dans la rafale [0..0.4]. */
  delay: number;
  /** Vrai si la balle percute un mur ou une porte fermée. */
  hitWall: boolean;
  /** Vrai si la balle touche la cible. */
  hitTarget: boolean;
}

/** Description d'un effet visuel, sans horodatage (le moteur ne connaît pas l'horloge). */
export type VisualEffectSpec =
  | {
      type: 'LASER';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
      hit: boolean;
      burst?: BolterTracer[];
    }
  | { type: 'FLAME_BURST'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'MELEE_SLASH'; x: number; y: number }
  | { type: 'RADAR_PING'; x: number; y: number; color: string }
  | { type: 'TEXT'; x: number; y: number; text: string; color: string };

/** Effet visuel horodaté par la couche UI au moment où l'événement est reçu. */
export type VisualEffect = VisualEffectSpec & { start: number; expires: number };

/**
 * Événement visuel émis par le moteur. Il transite par `GameState.fx` le temps d'une
 * action, puis la couche UI le retire de l'état et l'horodate (voir `applyGameAction`).
 */
export type FxEvent =
  | { kind: 'EFFECT'; effect: VisualEffectSpec; durationMs: number }
  | { kind: 'SHAKE'; intensity: number; durationMs: number };

/** Ton sémantique d'une entrée de journal (la couleur est choisie par l'UI). */
export type LogTone =
  | 'neutral'
  | 'muted'
  | 'title'
  | 'alert'
  | 'command'
  | 'warning'
  | 'kill'
  | 'turn'
  | 'repair'
  | 'death'
  | 'danger'
  | 'alien'
  | 'alienMuted'
  | 'radar'
  | 'objective'
  | 'door'
  | 'tactic'
  | 'fire';

export interface LogEntry {
  id: number;
  msg: string;
  tone: LogTone;
}

export interface GameOverInfo {
  victory: boolean;
  message: string;
}

export interface AiTurnState {
  stage: 'REINFORCE' | 'BLIPS' | 'STEALERS' | 'FINISH_TURN';
  blipQueue: string[];
  activeBlipId: string | null;
  activeBlipAp: number;
  stealerQueue: string[];
  activeStealerId: string | null;
  overwatchQueue: string[];
  overwatchTargetId: string | null;
  pendingMeleeMarineId: string | null;
  /** Unités déjà renvoyées en fin de file ce tour-ci (couloir encombré). */
  deferredIds?: string[];
  /** Destination retenue au pas précédent par l'unité active. */
  activeTarget?: Point | null;
  /** L'unité active a bougé ou attaqué pendant son activation. */
  activeHasActed?: boolean;
}

export interface GameState {
  started: boolean;
  missionIndex: number;
  mission: MissionDef;
  phase: GamePhase;
  turn: number;
  cp: number;
  timerEnabled: boolean;
  /** Durée du sablier choisie pour la partie (secondes). */
  turnTimeLimit: number;
  timeLeft: number;
  kills: number;
  isAnimating: boolean;
  targetMode: TargetMode;
  selectedMarineId: string;
  cols: number;
  rows: number;
  grid: TileType[][];
  doors: Record<string, Door>;
  entryPoints: Point[];
  fireTiles: Record<string, boolean>;
  catPos: Point | null;
  marines: Marine[];
  stealers: Stealer[];
  blips: Blip[];
  showEnemyRange: boolean;
  /** Événements visuels transitoires de la dernière action (vidés par `applyGameAction`). */
  fx: FxEvent[];
  logs: LogEntry[];
  nextEntityId: number;
  nextLogId: number;
  /** État 32 bits du PRNG de partie (voir `createRngStream`). */
  rngState: number;
  gameOver: GameOverInfo | null;
  ai: AiTurnState | null;
}

export interface EngineDeps {
  rng?: () => number;
}

export type ToastTone = 'info' | 'warning' | 'error' | 'success';

export interface ActionResult {
  state: GameState;
  sounds: SoundId[];
  toast: string | null;
  /** Ton du toast, décidé par le moteur (défaut : 'warning' pour un refus). */
  toastTone?: ToastTone;
}

export interface AiStepResult {
  state: GameState;
  sounds: SoundId[];
  delayMs: number;
  done: boolean;
}

export interface EnemyReach {
  reachableTiles: Set<string>;
  threatenedMarineIds: Set<string>;
}

export interface AllEnemyThreats {
  stealerTiles: Set<string>;
  blipTiles: Set<string>;
  threatenedMarineIds: Set<string>;
}

export type GameAction =
  | { type: 'PREVIEW_MISSION'; missionIndex: number; mission?: MissionDef }
  | {
      type: 'START_MISSION';
      missionIndex: number;
      timerEnabled: boolean;
      mission?: MissionDef;
      customNames?: Record<string, string>;
      /** Graine de la partie (dés). Fournie hors reducer pour garder celui-ci pur. */
      seed?: number;
      /** Durée du sablier par tour (secondes, défaut `RULES.turnTimerSeconds`). */
      timerSeconds?: number;
    }
  | { type: 'APPLY_TERMINATOR_NAMES'; namesByCode: Record<string, string> }
  | { type: 'SELECT_MARINE'; marineId: string }
  | { type: 'MOVE_MARINE'; moveType: MoveType }
  | { type: 'TURN_MARINE'; deltaDir: -1 | 1 }
  | { type: 'TOGGLE_DOOR'; doorKey?: string | null }
  | { type: 'OVERWATCH' }
  | { type: 'GUARD' }
  | { type: 'UNJAM' }
  | { type: 'SPEND_CP' }
  | { type: 'FIRE_BUTTON' }
  | { type: 'CANVAS_CLICK'; x: number; y: number }
  | { type: 'END_MARINE_TURN' }
  | { type: 'TICK_TIMER' }
  | { type: 'TOGGLE_ENEMY_RANGE' }
  | { type: 'SET_TIMER_ENABLED'; enabled: boolean }
  | { type: 'ABANDON_MISSION' };
