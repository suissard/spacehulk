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
  /** Porte détruite au corps-à-corps : ouverte définitivement, ne peut plus être fermée. */
  destroyed?: boolean;
  /**
   * Sas de 2 cases : clé (`getEdgeKey`) de l'arête jumelle. Les deux battants changent
   * toujours d'état ensemble (voir `setDoorState`).
   */
  pair?: string;
}

export type MarineRole =
  | 'SERGEANT'
  | 'FLAMER'
  | 'MARINE'
  | 'ASSAULT_CANNON'
  | 'CLAWS'
  | 'HAMMER'
  | 'LIBRARIAN';

/** Arme de tir d'un Terminator (null : aucune, ex. Griffes Éclair). */
export type RangedWeapon = 'STORM_BOLTER' | 'ASSAULT_CANNON' | 'HEAVY_FLAMER' | null;

/** Arme de corps-à-corps d'un Terminator. */
export type MeleeWeapon =
  | 'POWER_FIST'
  | 'POWER_SWORD'
  | 'CHAINFIST'
  | 'LIGHTNING_CLAWS'
  | 'THUNDER_HAMMER'
  | 'FORCE_AXE';

/** Équipement complet d'un emplacement d'escouade (voir `LOADOUTS` dans missions.ts). */
export type LoadoutId =
  | 'SERGEANT_SWORD'
  | 'HEAVY_FLAMER'
  | 'ASSAULT_CANNON'
  | 'STORM_BOLTER'
  | 'CHAINFIST'
  | 'LIGHTNING_CLAWS'
  | 'THUNDER_HAMMER'
  | 'LIBRARIAN';

export interface MarineTemplate {
  id: string;
  code: string;
  name: string;
  role: MarineRole;
  /** Libellé lisible de l'équipement. */
  weapon: string;
  /** Raccourci historique : vrai si l'arme de tir est le Lance-Flammes Lourd. */
  isFlamer: boolean;
  /** Bonus de figurine au corps-à-corps de face (Sergent, vétéran). */
  meleeBonus: number;
  loadout?: LoadoutId;
  ranged?: RangedWeapon;
  melee?: MeleeWeapon;
  /** Réserve de Points Psi de la mission (Archiviste uniquement). */
  psiMax?: number;
}

/** Étape d'activation séquentielle d'un Terminator pendant le tour Marine. */
export type MarineActivation = 'FRESH' | 'ACTIVE' | 'DONE';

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
  /** FRESH : pas encore activé ; ACTIVE : en cours ; DONE : activation close (PA perdus). */
  activation?: MarineActivation;
  /** Canon d'Assaut déjà rechargé (une seule fois par partie, active le risque d'explosion). */
  reloaded?: boolean;
  /** Points Psi restants (Archiviste). */
  psi?: number;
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
  /** Genestealer Alpha : difficile à tuer, Coup Puissant, Résistance Mentale. */
  broodlord?: boolean;
}

export interface Blip {
  id: string;
  x: number;
  y: number;
  count: number;
  alive: boolean;
  /** Orientation (direction du dernier pas), utilisée pour orienter les Genestealers révélés. */
  dir?: Direction;
  /** Tours consécutifs passés sans bouger (patience de l'IA). */
  idleTurns?: number;
}

/** Blip en attente hors plateau devant un point d'entrée (valeur cachée au joueur). */
export interface ReserveBlip {
  id: string;
  count: number;
  /** Index dans `GameState.entryPoints`. */
  entryIndex: number;
  /** Tour à partir duquel il peut entrer (verrouillage de proximité). */
  availableTurn: number;
}

/** Liaison entre deux cases de niveaux différents (échelle haut / bas). */
export interface LadderLink {
  a: Point;
  b: Point;
}

export type UnitRef =
  | { type: 'MARINE'; unit: Marine }
  | { type: 'STEALER'; unit: Stealer }
  | { type: 'BLIP'; unit: Blip };

export type WinType =
  | 'PURGE_ROOM'
  | 'KILL_COUNT'
  | 'CAT_RETRIEVAL'
  | 'SURVIVE_TURNS'
  | 'REACH_EXIT';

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
  /** Cases de la zone d'extraction / dépôt (missions `CAT_RETRIEVAL` uniquement). */
  extractionZone?: Point[];
  map: TileType[][];
  doors: [number, number, number, number][];
  /**
   * Sas de 2 cases : arête du premier battant. Le second est décalé d'une case le long de
   * l'arête — arête verticale (x,y)-(x+1,y) → (x,y+1)-(x+1,y+1) ; arête horizontale
   * (x,y)-(x,y+1) → (x+1,y)-(x+1,y+1).
   */
  wideDoors?: [number, number, number, number][];
  marines: MissionMarineSpawn[];
  initialBlips: Point[];
  /** Métadonnées optionnelles (renseignées sur les missions procédurales). */
  seed?: number;
  missionNumber?: number;
  isProcedural?: boolean;
  maxTurns?: number | null;
  balance?: MissionBalanceConfig;
  purgeRoomCenter?: Point | null;
  /** Équipement par emplacement d'escouade (code L/Z/G/D/N), sinon `DEFAULT_SQUAD_LOADOUT`. */
  squad?: Partial<Record<string, LoadoutId>>;
  /** Échelles reliant deux niveaux : chaque paire de cases est adjacente et de face. */
  ladders?: [number, number, number, number][];
  /** Le premier Blip de valeur 3 révélé devient le Genestealer Alpha. */
  broodlord?: boolean;
  /** Mission d'apprentissage guidée pas-à-pas (1..4). */
  isTutorial?: boolean;
  tutorialStep?: number;
}

export type GamePhase = 'MENU' | 'MARINES' | 'STEALERS' | 'GAMEOVER';

export type TargetMode = null | 'FLAMER' | 'PSI_BARRIER' | 'PSI_STORM' | 'PSI_STORM_SECTION';

export type MoveType = 'FWD' | 'DIAG_L' | 'DIAG_R' | 'BACK' | 'BACK_L' | 'BACK_R' | 'LADDER';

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
  | 'RICOCHET'
  | 'CANNON'
  | 'PSI'
  | 'EXPLOSION'
  /** Interface : achat validé (cascade de pièces). */
  | 'PURCHASE'
  /** Interface : récompense, victoire, butin de reliquaire (fanfare ascendante). */
  | 'REWARD'
  /** Interface : série d'éliminations (accord percutant). */
  | 'STREAK';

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
  | { type: 'TEXT'; x: number; y: number; text: string; color: string }
  /** Éclatement d'un Xenos abattu : onde de choc + gerbe d'ichor. */
  | { type: 'KILL_BURST'; x: number; y: number; color: string };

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

/**
 * Fenêtre de réaction du joueur Marine pendant le tour Genestealer : un Genestealer vient
 * d'agir dans la ligne de vue d'au moins un Terminator. Le joueur peut dépenser des PC pour
 * une action unique de n'importe quel Terminator, puis choisir les tireurs en Alerte.
 */
export interface ReactionState {
  /** Genestealer dont l'action a ouvert la fenêtre. */
  stealerId: string;
  /** CP : action à PC possible ; OVERWATCH : choix des tireurs (Alertes croisées). */
  stage: 'CP' | 'OVERWATCH';
  /** Terminators en Alerte capables de tirer sur la cible. */
  overwatchIds: string[];
  /** Tireurs retenus par le joueur (par défaut tous). */
  selectedIds: string[];
}

/**
 * Placement des Genestealers d'un Blip révélé : en conversion involontaire, c'est le joueur
 * Marine qui choisit les cases adjacentes des figurines supplémentaires.
 */
export interface PlacementState {
  origin: Point;
  /** Figurines restant à placer. */
  remaining: number;
  /** Les figurines placées pourront agir ce tour-ci (6 PA). */
  canAct: boolean;
  /** Orientation imposée (choisie par le joueur Genestealer). */
  dir: Direction;
  /** Cases encore disponibles (vides, adjacentes à la case du Blip). */
  candidates: Point[];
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
  /** Le Genestealer actif a déjà bénéficié de son pivot gratuit sur ce pas. */
  freeTurnUsed?: boolean;
  /** Une fenêtre de réaction a déjà été proposée pour l'action en cours. */
  reactionDone?: boolean;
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
  /** Section (couloir, salle, intersection…) de chaque case, -1 pour un mur. */
  sections: number[][];
  /** Échelles : cases adjacentes et de face l'une par rapport à l'autre. */
  ladders: LadderLink[];
  fireTiles: Record<string, boolean>;
  /** Barrières de Force (Archiviste) : bloquent mouvement et ligne de vue jusqu'à la fin du tour. */
  barrierTiles: Record<string, boolean>;
  catPos: Point | null;
  marines: Marine[];
  stealers: Stealer[];
  blips: Blip[];
  /** Pioche cachée des valeurs de Blips (9×1, 4×2, 9×3, mélangée). */
  blipDeck: number[];
  /** Blips en attente devant les points d'entrée. */
  blipReserve: ReserveBlip[];
  /** Phase de Commandement : PC tirés mais pas encore validés (le sablier n'a pas démarré). */
  commandPhase: boolean;
  /** Le Sergent peut encore faire retirer les PC de ce tour. */
  cpRerollAvailable: boolean;
  /** PC tirés en début de tour (pool initial, révélé en fin de tour). */
  cpDrawn: number;
  /** PC dépensés ce tour-ci (Prescience peut en récupérer un). */
  cpSpent: number;
  /** Un pouvoir psychique a déjà été utilisé ce tour Marine. */
  psychicUsed: boolean;
  /** Le Genestealer Alpha a déjà été déployé dans cette mission. */
  broodlordDeployed: boolean;
  /** Fenêtres de réaction (PC / Alertes croisées) pendant le tour Genestealer. */
  reactionsEnabled: boolean;
  reaction: ReactionState | null;
  placement: PlacementState | null;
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
  | {
      type: 'PREVIEW_MISSION';
      missionIndex: number;
      mission?: MissionDef;
      customLoadouts?: Partial<Record<string, LoadoutId>>;
      unlockedLoadouts?: readonly LoadoutId[];
    }
  | {
      type: 'START_MISSION';
      missionIndex: number;
      timerEnabled: boolean;
      mission?: MissionDef;
      customNames?: Record<string, string>;
      customLoadouts?: Partial<Record<string, LoadoutId>>;
      unlockedLoadouts?: readonly LoadoutId[];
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
  | { type: 'SHOOT_BUTTON' }
  | { type: 'MELEE_BUTTON' }
  | { type: 'CANVAS_CLICK'; x: number; y: number }
  | { type: 'END_MARINE_TURN' }
  | { type: 'TICK_TIMER' }
  | { type: 'TOGGLE_ENEMY_RANGE' }
  | { type: 'SET_TIMER_ENABLED'; enabled: boolean }
  | { type: 'CONFIRM_CP' }
  | { type: 'REROLL_CP' }
  | { type: 'RELOAD' }
  | { type: 'ATTACK_DOOR' }
  | { type: 'GIVE_ITEM' }
  | { type: 'PSI_PRESCIENCE' }
  | { type: 'PSI_TARGET'; mode: 'PSI_BARRIER' | 'PSI_STORM' | 'PSI_STORM_SECTION' }
  | { type: 'REACTION_PASS' }
  | { type: 'REACTION_TOGGLE_SHOOTER'; marineId: string }
  | { type: 'REACTION_CONFIRM_SHOOTERS' }
  | { type: 'SET_REACTIONS_ENABLED'; enabled: boolean }
  | { type: 'PLACE_STEALER'; x: number; y: number }
  | { type: 'AUTO_PLACE_STEALERS' }
  | { type: 'ABANDON_MISSION' };
