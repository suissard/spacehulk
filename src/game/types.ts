import type { ActiveStatusEffect } from './d100/types';
import type { DuelUnitModifier } from './sim/duelModifiers';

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
  /** Sas cisaillé ou détruit : ouvert définitivement, ne peut plus être refermé ni soudé. */
  destroyed?: boolean;
  /** Sas soudé par un Ferrailleur : fermé, impossible à ouvrir normalement, structure renforcée. */
  welded?: boolean;
  /** Points de structure actuels du sas. */
  hp?: number;
  /** Points de structure maximaux du sas. */
  maxHp?: number;
  /**
   * Sas de 2 cases : clé (`getEdgeKey`) de l'arête jumelle. Les deux battants changent
   * toujours d'état ensemble (voir `setDoorState`).
   */
  pair?: string;
}

export type SalvagerRole =
  | 'FOREMAN'
  | 'TORCH'
  | 'SALVAGER'
  | 'AUTOCANNON'
  | 'SHEARS'
  | 'RAM'
  | 'CEM_OP';

/** Identifiant d'arme de tir (profils et règles dans `weapons.ts`). */
export type RangedWeaponId =
  | 'HEAVY_RIVETER'
  | 'ROTARY_AUTOCANNON'
  | 'TORCH_PURGER'
  | 'ARC_PROJECTOR'
  | 'COHERENT_BEAM'
  | 'PULSE_CARBINE'
  | 'HELIO_PLASMA'
  | 'MAG_RAIL'
  | 'CRYO_FLECHETTE'
  | 'SONIC_CANNON'
  | 'GRAVITY_LANCE'
  | 'SWARM_MISSILES'
  | 'THERMAL_LANCE';

/** Arme de tir d'un Ferrailleur (null : aucune). Règles détaillées dans `weapons.ts`. */
export type RangedWeapon = RangedWeaponId | null;

/** Arme de corps-à-corps d'un Ferrailleur. */
export type MeleeWeapon =
  | 'HYDRAULIC_CLAW'
  | 'PLASMA_CUTTER'
  | 'BREACH_SAW'
  | 'DUAL_SHEARS'
  | 'PNEUMATIC_RAM'
  | 'CEM_PIKE';

/** Catégorie d'armure / châssis d'un Ferrailleur (détermine PA, blindage et servomoteurs). */
export type ArmorId = 'LIGHT' | 'MEDIUM' | 'HEAVY' | 'SUPER_HEAVY';

/** Équipement complet d'un emplacement d'équipe (voir `LOADOUTS` dans missions.ts). */
export type LoadoutId =
  | 'FOREMAN_CUTTER'
  | 'TORCH_PURGER'
  | 'ROTARY_AUTOCANNON'
  | 'HEAVY_RIVETER'
  | 'BREACH_SAW'
  | 'DUAL_SHEARS'
  | 'RAM_SHIELD'
  | 'CEM_OPERATOR'
  | 'ARC_PROJECTOR'
  | 'COHERENT_BEAM'
  | 'PULSE_CARBINE'
  | 'HELIO_PLASMA'
  | 'MAG_RAIL'
  | 'CRYO_FLECHETTE'
  | 'SONIC_CANNON'
  | 'GRAVITY_LANCE'
  | 'SWARM_MISSILES'
  | 'THERMAL_LANCE';

export interface SalvagerTemplate {
  id: string;
  code: string;
  name: string;
  role: SalvagerRole;
  /** Libellé lisible de l'équipement. */
  weapon: string;
  /** Raccourci historique : vrai si l'arme de tir est le Chalumeau Purgeur. */
  isTorch: boolean;
  /** Bonus d'exosquelette au corps-à-corps de face (Chef d'équipe, vétéran). */
  meleeBonus: number;
  loadout?: LoadoutId;
  /** Catégorie d'armure portée (défaut : `'MEDIUM'` ou palier minimal de la dotation). */
  armor?: ArmorId;
  ranged?: RangedWeapon;
  melee?: MeleeWeapon;
  /** Réserve d'Énergie CEM de la mission (Opérateur CEM uniquement). */
  cemMax?: number;
  /** Profil visuel de tir imposé (clé de `SHOT_FX_PROFILES`), sinon déduit de la dotation. */
  shotFx?: string;
  /** Identifiant de l'individu affecté à cet emplacement. */
  individualId?: string;
  /** Modificateur d'affinité d'arme au tir (+1/-1). */
  affinityHitMod?: number;
  /** Modificateur d'affinité d'arme en mêlée (+1/-1). */
  affinityMeleeMod?: number;
  /** Bonus de compétence de tir issu du niveau vétéran (points d100, borné). */
  rangedSkillBonus?: number;
  /** Bonus de compétence de mêlée issu du niveau vétéran (points d100, borné). */
  meleeSkillBonus?: number;
}

/** Étape d'activation séquentielle d'un Ferrailleur pendant le tour de l'équipe. */
export type SalvagerActivation = 'FRESH' | 'ACTIVE' | 'DONE';

/** État persistant d100 d'une unité. */
export interface UnitD100State {
  hp: number;
  maxHp: number;
  integrity: number;
  maxIntegrity: number;
  energy: number;
  maxEnergy: number;
  empDisabled?: boolean;
  statuses?: ActiveStatusEffect[];
  pendingApPenalty?: number;
}

export type LootKind = 'SAMPLE' | 'RELIC' | 'CAPACITOR';

/** Niveau de rareté d'une ressource récupérée (voir `src/game/resources.ts`). */
export type ResourceRarity = 'BASIC' | 'RARE' | 'EPIC' | 'LEGENDARY';

export interface LootItem {
  id: string;
  kind: LootKind;
  /** Rareté de la ressource (absente des anciennes sauvegardes : Basique). */
  rarity?: ResourceRarity;
  x: number;
  y: number;
  /** Valeur en Crédits de Salvage ¤ à l'extraction. */
  value: number;
}

export interface SalvagerCombatStats {
  damageDealt: number;
  kills: number;
  turnsSurvived: number;
}

export interface Salvager extends SalvagerTemplate {
  x: number;
  y: number;
  dir: Direction;
  ap: number;
  alive: boolean;
  overwatch: boolean;
  jammed: boolean;
  guard: boolean;
  hasBlackBox: boolean;
  ammo: number;
  sustainedTarget: string | null;
  /** FRESH : pas encore activé ; ACTIVE : en cours ; DONE : activation close (PA perdus). */
  activation?: SalvagerActivation;
  /** True une fois le premier quart de tour gratuit de l'activation consommé. */
  freeTurnUsed?: boolean;
  /** Autocanon Rotatif déjà rechargé (une seule fois par contrat, active le risque d'explosion). */
  reloaded?: boolean;
  /** Charges CEM restantes (Opérateur CEM). */
  cem?: number;
  /** État persistant d100 de l'unité. */
  d100?: UnitD100State;
  /** Objets de butin récupérés pendant le contrat (perdus si le porteur tombe). */
  carriedLoot?: LootItem[];
  /** Statistiques de participation au combat pour le calcul des données de combat. */
  combatStats?: SalvagerCombatStats;
  /** Modificateurs du banc de duel (absents en partie normale). */
  duelModifiers?: readonly DuelUnitModifier[];
}

export interface Spored {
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
  /** Tours consécutifs passés par une unité Alpha à rallier ses alliés avant l'assaut. */
  alphaWaitTurns?: number;
  /** L'unité Alpha a déclenché son assaut coordonné (ne temporise plus). */
  alphaCommitted?: boolean;
  /**
   * Composition de l'unité (corps + appendices du catalogue). Absente : Sporulé par défaut.
   * Les statistiques (PA, mêlée, touches requises, immunités, effets) en sont dérivées
   * par `getEnemyProfile` (`enemyProfile.ts`).
   */
  composition?: EnemyComposition;
  /** État persistant d100 de l'unité. */
  d100?: UnitD100State;
  /** Modificateurs du banc de duel (absents en partie normale). */
  duelModifiers?: readonly DuelUnitModifier[];
}

/** Composition déclarative d'une unité de la Verdure (identifiants du catalogue). */
export interface EnemyComposition {
  bodyId: string;
  equipment: {
    right?: string | null;
    left?: string | null;
    backpack?: string | null;
  };
}

export interface Blip {
  id: string;
  x: number;
  y: number;
  count: number;
  alive: boolean;
  /** Orientation (direction du dernier pas), utilisée pour orienter les Sporulés révélés. */
  dir?: Direction;
  /** Tours consécutifs passés sans bouger (patience de l'IA). */
  idleTurns?: number;
  /** Presets réservés depuis le vivier de la carte lors de l'apparition de l'Écho. */
  presets?: string[];
}

/** Signal en attente hors épave devant une brèche d'accès (valeur cachée au joueur). */
export interface ReserveBlip {
  id: string;
  count: number;
  /** Index dans `GameState.entryPoints`. */
  entryIndex: number;
  /** Tour à partir duquel il peut entrer (verrouillage de proximité). */
  availableTurn: number;
  /** Presets réservés depuis le vivier de la carte lors de l'apparition de l'Écho. */
  presets?: string[];
}

/** Liaison entre deux cases de niveaux différents (échelle haut / bas). */
export interface LadderLink {
  a: Point;
  b: Point;
}

export type UnitRef =
  | { type: 'SALVAGER'; unit: Salvager }
  | { type: 'SPORED'; unit: Spored }
  | { type: 'BLIP'; unit: Blip };

export type WinType =
  | 'PURGE_ROOM'
  | 'KILL_COUNT'
  | 'BOX_RETRIEVAL'
  | 'SURVIVE_TURNS'
  | 'REACH_EXIT'
  | 'ASSASSINATION'
  | 'SECURE'
  | 'DEFEND';

/** Secteur infesté distinct à purger (`PURGE_ROOM`, 1 à 3 par carte). */
export interface InfestedSectorSpec {
  id: string;
  label: string;
  center: Point;
  tiles: Point[];
}

/** Spécification déterministe du Boss pré-placé dans un contrat `ASSASSINATION`. */
export interface MissionBossSpec {
  /** Archétype lourd existant du Boss (`mycelium_mother` ou `spored_brute`). */
  presetId: 'mycelium_mother' | 'spored_brute';
  /** Coordonnée X de départ du Boss dans `BOSS_ROOM`. */
  x: number;
  y: number;
  /** Orientation initiale du Boss. */
  dir: Direction;
  /** Escorte éventuelle pré-placée dans la salle du Boss. */
  escort?: { presetId: string; x: number; y: number; dir: Direction }[];
}

export interface MissionSalvagerSpawn {
  x: number;
  y: number;
  dir: Direction;
}

export interface MissionBalanceConfig {
  /** Budget de difficulté total alloué pour ce contrat (borné [18..100]). */
  difficultyBudget: number;
  /** Palier de difficulté (1..5). */
  tier: number;
  /** Limite de tours optionnelle (null pour les contrats de survie ou classiques). */
  maxTurns: number | null;
  /** Bonus de Points de Commandement par tour (0..2, total plafonné). */
  cpBonus: number;
  /** Nombre d'échos de renfort par tour en début de partie. */
  reinforcePerTurn: number;
  /** Tour à partir duquel les renforts augmentent (+1 écho/tour, max 2). */
  reinforceRampTurn: number;
  /** Taille maximale d'un écho (1..3 Sporulés). */
  maxBlipSize: number;
  /** Plafond souple d'ennemis actifs simultanés pour garantir la jouabilité. */
  maxActiveSpored: number;
  /** Distance BFS minimale garantie entre le déploiement et tout spawn/écho initial. */
  minSpawnDistance: number;
}

/** Palier qualitatif de la jauge de bruit en mission. */
export type NoiseTierId = 'CALM' | 'NOISY' | 'DEAFENING';

/**
 * @deprecated Ancien vivier de créatures par carte — neutralisé (conservé dans les types pour
 * compatibilité des sauvegardes v2–v4 ; n'influence plus les renforts ni la génération).
 */
export interface CreaturePoolSpec {
  total: number;
  counts: Record<string, number>;
}

/**
 * @deprecated Ancien état de vivier de créatures — neutralisé (conservé pour compatibilité des
 * sauvegardes ; ne plafonne plus les apparitions et n'est plus consommé).
 */
export interface CreaturePoolState {
  total: number;
  remaining: number;
  counts: Record<string, number>;
}

export interface MissionDef {
  id: string;
  code: string;
  title: string;
  shortObj: string;
  desc: string;
  winType: WinType;
  winTarget: number;
  blackBoxPos: Point | null;
  /** Cases de la zone d'extraction / sas de retour (`BOX_RETRIEVAL` ou extraction distante). */
  extractionZone?: Point[];
  /**
   * Vrai (ou absent) si la zone d'extraction est confondue avec la zone de déploiement (`ENTRY`).
   * Faux si la zone d'extraction est une salle distincte de la baie de déploiement.
   */
  isExtractionAtEntry?: boolean;
  map: TileType[][];
  doors: [number, number, number, number][];
  /**
   * Sas de 2 cases : arête du premier battant. Le second est décalé d'une case le long de
   * l'arête — arête verticale (x,y)-(x+1,y) → (x,y+1)-(x+1,y+1) ; arête horizontale
   * (x,y)-(x,y+1) → (x+1,y)-(x+1,y+1).
   */
  wideDoors?: [number, number, number, number][];
  salvagers: MissionSalvagerSpawn[];
  initialBlips: Point[];
  /** Métadonnées optionnelles (renseignées sur les contrats procéduraux). */
  seed?: number;
  missionNumber?: number;
  /** Position 1-based de la carte dans la campagne (distincte de `seed`). */
  campaignCardNumber?: number;
  isProcedural?: boolean;
  /** Origine d'une carte des outils admin (générateur à tronçons, éditeur) : jamais récompensée. */
  generator?: 'segments' | 'editor';
  maxTurns?: number | null;
  balance?: MissionBalanceConfig;
  purgeRoomCenter?: Point | null;
  /** Équipement par emplacement d'équipe (code L/Z/G/D/N), sinon `DEFAULT_SQUAD_LOADOUT`. */
  squad?: Partial<Record<string, LoadoutId>>;
  /** Catégorie d'armure par emplacement d'équipe (code L/Z/G/D/N). */
  squadArmors?: Partial<Record<string, ArmorId>>;
  /** Échelles reliant deux niveaux : chaque paire de cases est adjacente et de face. */
  ladders?: [number, number, number, number][];
  /** Le premier Écho de valeur 3 révélé déploie le Mycète-Mère. */
  myceliumMother?: boolean;
  /** Contrat d'apprentissage guidé pas-à-pas (1..4). */
  isTutorial?: boolean;
  tutorialStep?: number;
  /**
   * @deprecated Champ historique neutralisé (système de vivier retiré ; conservé pour
   * compatibilité des sauvegardes et définitions existantes).
   */
  creaturePool?: CreaturePoolSpec;
  /** Butin prédéfini sur la carte (tests / scénarios fixes). */
  loot?: readonly LootItem[];
  /** Désactive le placement automatique de butin sur cette carte. */
  noLoot?: boolean;
  /** Boss pré-placé et son escorte éventuelle (`ASSASSINATION`). */
  boss?: MissionBossSpec | null;
  /** Cases praticables composant la salle du Boss (`BOSS_ROOM`, >= 4×4). */
  bossRoomTiles?: Point[];
  /** Cases praticables composant la zone centrale à tenir (`HOLD_ZONE`, 3×3 à 4×4) pour `DEFEND`. */
  holdZoneTiles?: Point[];
  /** Secteurs infestés distincts à purger (`PURGE_ROOM`, 1 à 3). Absent : rétrocompatibilité 1 baie. */
  infestedSectors?: InfestedSectorSpec[];
}

export type GamePhase = 'MENU' | 'SALVAGERS' | 'SPORED' | 'GAMEOVER';

export type TargetMode = null | 'TORCH' | 'CEM_BARRIER' | 'CEM_SURGE' | 'CEM_SURGE_SECTION';

export type MoveType = 'FWD' | 'DIAG_L' | 'DIAG_R' | 'BACK' | 'BACK_L' | 'BACK_R' | 'LADDER';

export interface MoveOption {
  type: MoveType;
  x: number;
  y: number;
  cost: number;
}

export type SoundId =
  | 'PING'
  /** Pas d'un châssis standard (et bruits de manipulation génériques). */
  | 'STEP'
  /** Pas d'une armure légère : plus aigu et plus sec. */
  | 'STEP_LIGHT'
  /** Pas d'une armure lourde à servomoteurs : plus grave. */
  | 'STEP_HEAVY'
  /** Pas d'un châssis super-lourd : impact très grave et résonant. */
  | 'STEP_SUPER_HEAVY'
  | 'DOOR'
  | 'RIVETER'
  | 'TORCH'
  | 'JAM'
  | 'MELEE'
  | 'SCREECH'
  | 'RICOCHET'
  | 'CANNON'
  | 'CEM'
  | 'EXPLOSION'
  /** Interface : achat validé (cascade de crédits). */
  | 'PURCHASE'
  /** Interface : récompense, contrat rempli, contenu du conteneur (signal ascendant). */
  | 'REWARD'
  /** Interface : série d'abattages (impulsion percussive). */
  | 'STREAK';

export interface ShotTracer {
  /** Coordonnée X finale du projectile (en unités de case, flottant). */
  ex: number;
  /** Coordonnée Y finale du projectile (en unités de case, flottant). */
  ey: number;
  /** Décalage de départ dans la salve, en fraction de la durée totale de l'effet [0..1[. */
  delay: number;
  /** Vrai si le projectile percute une cloison ou un sas fermé. */
  hitWall: boolean;
  /** Vrai si le projectile touche la cible. */
  hitTarget: boolean;
}

/** Famille visuelle du projectile : choisit le moteur de rendu dans `render/effects.ts`. */
export type ShotKind =
  | 'BULLET'
  | 'LASER'
  | 'LIGHTNING'
  | 'PLASMA'
  | 'FLAME'
  | 'RAIL'
  | 'NEEDLE'
  | 'SONIC'
  | 'GRAVITY'
  | 'MISSILE';

/** Rendu de l'impact (sur cible ou sur cloison). */
export type ShotImpact =
  | 'SPARKS'
  | 'SPLASH'
  | 'SCORCH'
  | 'ARC'
  | 'SHOCKWAVE'
  | 'IMPLOSION'
  | 'EXPLOSION';

export interface ShotFxProfile {
  id: string;
  /** Nom de l'arme (affichage Manuel / atelier). */
  name: string;
  kind: ShotKind;
  /** Projectiles par salve (1 = tir unique ; un faisceau compte pour 1 rayon). */
  count: number;
  /** Dispersion : écart latéral maximal autour du point visé, en cases. */
  spread: number;
  /** Largeur du tracé, en fraction de case (0.08 ≈ 2,5 px sur une case de 32 px). */
  width: number;
  /** Couleur principale du projectile. */
  color: string;
  /** Couleur du cœur (centre surexposé). Par défaut : blanc chaud. */
  coreColor?: string;
  /** Intensité du halo lumineux [0..1] (0 = aucun). */
  glow: number;
  /** Cadence : écart entre deux projectiles de la salve, en ms. */
  cadenceMs: number;
  /** Temps de vol d'un projectile jusqu'à la cible, en ms (≈ 0 pour un faisceau). */
  travelMs: number;
  /** Durée de l'impact / de l'extinction après l'arrivée, en ms. */
  impactMs: number;
  /** Longueur de la traînée, en fraction du trajet [0..1]. */
  trail: number;
  /** Taille du flash de bouche, en fraction de case (0 = aucun). */
  muzzle: number;
  impact: ShotImpact;
  /** Ondulation latérale du projectile (courbe, zigzag), en cases. */
  wobble: number;
  /** Secousse d'écran supplémentaire à chaque salve (0 = aucune). */
  shake: number;
}

/** Données visuelles transportées par l'effet (sous-ensemble sérialisable du profil). */
export type ShotFxSpec = Omit<ShotFxProfile, 'name' | 'count' | 'spread' | 'shake'>;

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
      burst?: ShotTracer[];
      /** Apparence de la salve (absent : traceurs ambre historiques). */
      fx?: ShotFxSpec;
    }
  | { type: 'TORCH_BURST'; x1: number; y1: number; x2: number; y2: number; fx?: ShotFxSpec }
  | { type: 'MELEE_SLASH'; x: number; y: number }
  | { type: 'RADAR_PING'; x: number; y: number; color: string }
  | { type: 'TEXT'; x: number; y: number; text: string; color: string }
  /** Éclatement d'un Sporulé abattu : onde de choc + gerbe de spores vertes. */
  | { type: 'KILL_BURST'; x: number; y: number; color: string }
  /** Physique de mort purement visuelle : projection du corps abattu (et décals). */
  | {
      type: 'KILL_PHYSICS';
      sporedId: string;
      x: number;
      y: number;
      originX: number;
      originY: number;
      dir: Direction;
      force: number;
      kind: 'kinetic' | 'sonic' | 'none';
      mass: number;
      bodyId: string;
      color: string;
      seed: number;
    }
  /** Éclaboussure persistante laissée au sol sur impact de tir ordinaire. */
  | {
      type: 'DECAL_SPLASH';
      x: number;
      y: number;
      originX: number;
      originY: number;
      bodyId: string;
      color: string;
      seed: number;
    }
  /** Trajet d'animation case par case d'une unité (purement visuel, non bloquant). */
  | {
      type: 'MOVE_PATH';
      unitId: string;
      waypoints: { x: number; y: number; dir?: Direction }[];
    };

/** Effet visuel horodaté par la couche UI au moment où l'événement est reçu. */
export type VisualEffect = VisualEffectSpec & { start: number; expires: number };

/**
 * Événement visuel émis par le moteur. Il transite par `GameState.fx` le temps d'une
 * action, puis la couche UI le retire de l'état et l'horodate (voir `applyGameAction`).
 */
export type FxEvent =
  | { kind: 'EFFECT'; effect: VisualEffectSpec; durationMs: number }
  | { kind: 'SHAKE'; intensity: number; durationMs: number };

/**
 * Événement de jeu structuré (statistiques, simulation). Comme `fx`, il transite par
 * `GameState.events` le temps d'une action et est retiré de l'état par `applyGameAction` /
 * `applyAiStep`. Sans effet sur les règles.
 */
export type GameEvent =
  | {
      kind: 'SHOT';
      salvagerId: string;
      weapon: RangedWeaponId;
      overwatch: boolean;
      sustained: boolean;
      hits: number;
      kills: number;
      jammed: boolean;
    }
  | { kind: 'AREA_SHOT'; salvagerId: string; weapon: RangedWeaponId; kills: number; friendlyKills: number }
  | {
      kind: 'MELEE';
      salvagerId: string;
      melee: MeleeWeapon | null;
      salvagerAttacked: boolean;
      result: 'SALVAGER_WINS' | 'SPORED_WINS' | 'DRAW' | 'DEFENDER_TURNS';
      mother: boolean;
      /** Type d'ennemi (preset du catalogue, sinon clé de composition). */
      enemy?: string;
    }
  | { kind: 'CEM_SURGE'; salvagerId: string; kills: number }
  /** Une unité de la Verdure apparaît (révélation d'un Écho). `enemy` : preset ou composition. */
  | { kind: 'ENEMY_SPAWN'; enemy: string }
  /** Une unité de la Verdure est abattue (tir, mêlée, feu, CEM, explosion). */
  | { kind: 'ENEMY_DOWN'; enemy: string }
  | { kind: 'SALVAGER_DOWN'; salvagerId: string; reason: string }
  | { kind: 'EXPLOSION'; salvagerId: string }
  | { kind: 'LOOT_PICKUP'; salvagerId: string; count: number; value: number };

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
  | 'fungal'
  | 'fungalMuted'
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

/** Raison structurée pour laquelle l'objectif du contrat est devenu impossible. */
export type ObjectiveImpossibleReason = 'TORCH_LOST' | 'BLACK_BOX_LOST' | 'INSUFFICIENT_RESOURCES';

/** Issue explicite d'une partie terminée (distingue le repli sans objectif du massacre). */
export type GameOverOutcome =
  | 'VICTORY'
  | 'FAILED_EXTRACTED'
  | 'SQUAD_WIPED'
  | 'TURN_LIMIT'
  | 'TORCH_LOST';

export interface GameOverInfo {
  victory: boolean;
  message: string;
  /** Issue explicite de fin de contrat (`FAILED_EXTRACTED`, `SQUAD_WIPED`, `TURN_LIMIT`, `VICTORY`…). */
  outcome?: GameOverOutcome;
  /** Raison structurée éventuelle associée à un échec ou une impossibilité d'objectif. */
  reason?: ObjectiveImpossibleReason;
}

/**
 * Fenêtre de réaction de l'équipe pendant la phase Sporulée : un Sporulé vient d'agir
 * dans la ligne de vue d'au moins un Ferrailleur. Le joueur peut dépenser des PC pour une
 * action unique de n'importe quel Ferrailleur, puis choisir les tireurs en Alerte.
 */
export interface ReactionState {
  /** Sporulé dont l'action a ouvert la fenêtre. */
  sporedId: string;
  /** CP : action à PC possible ; OVERWATCH : choix des tireurs ; UNJAM : désenrayement immédiat en PC. */
  stage: 'CP' | 'OVERWATCH' | 'UNJAM';
  /** Ferrailleur dont l'arme vient de s'enrayer (étape UNJAM). */
  unjamSalvagerId?: string;
  /** Ferrailleurs en Alerte capables de tirer sur la cible. */
  overwatchIds: string[];
  /** Tireurs retenus par le joueur (par défaut tous). */
  selectedIds: string[];
}

/**
 * Placement des Sporulés d'un Écho révélé : en conversion involontaire, c'est le joueur
 * qui choisit les cases adjacentes des hôtes supplémentaires.
 */
export interface PlacementState {
  origin: Point;
  /** Hôtes restant à placer. */
  remaining: number;
  /** Les hôtes placés pourront agir ce tour-ci (6 PA). */
  canAct: boolean;
  /** Orientation imposée. */
  dir: Direction;
  /** Cases encore disponibles (vides, adjacentes à la case de l'Écho). */
  candidates: Point[];
}

export interface AiTurnState {
  stage: 'REINFORCE' | 'BLIPS' | 'SPORED' | 'FINISH_TURN';
  blipQueue: string[];
  activeBlipId: string | null;
  activeBlipAp: number;
  sporedQueue: string[];
  activeSporedId: string | null;
  overwatchQueue: string[];
  overwatchTargetId: string | null;
  pendingMeleeSalvagerId: string | null;
  /** Unités déjà renvoyées en fin de file ce tour-ci (coursive encombrée). */
  deferredIds?: string[];
  /** Destination retenue au pas précédent par l'unité active. */
  activeTarget?: Point | null;
  /** L'unité active a bougé ou attaqué pendant son activation. */
  activeHasActed?: boolean;
  /** Le Sporulé actif a déjà bénéficié de son pivot gratuit sur ce pas. */
  freeTurnUsed?: boolean;
  /** Une fenêtre de réaction a déjà été proposée pour l'action en cours. */
  reactionDone?: boolean;
  /** L'invite unique de dépense de PC a déjà été proposée pendant ce tour Sporulé. */
  cpPromptOfferedThisTurn?: boolean;
}

export interface GameState {
  started: boolean;
  missionIndex: number;
  mission: MissionDef;
  phase: GamePhase;
  turn: number;
  cp: number;
  timerEnabled: boolean;
  /** Durée du sablier choisie pour le contrat (secondes). */
  turnTimeLimit: number;
  timeLeft: number;
  kills: number;
  isAnimating: boolean;
  targetMode: TargetMode;
  selectedSalvagerId: string;
  cols: number;
  rows: number;
  grid: TileType[][];
  doors: Record<string, Door>;
  entryPoints: Point[];
  /** Section (coursive, baie, carrefour…) de chaque case, -1 pour une cloison. */
  sections: number[][];
  /** Échelles : cases adjacentes et de face l'une par rapport à l'autre. */
  ladders: LadderLink[];
  fireTiles: Record<string, boolean>;
  /** Barrières CEM (Opérateur CEM) : bloquent mouvement et ligne de vue jusqu'à la fin du tour. */
  barrierTiles: Record<string, boolean>;
  blackBoxPos: Point | null;
  /** Objets de butin encore présents sur le plateau (non récupérés). */
  loot?: LootItem[];
  salvagers: Salvager[];
  spored: Spored[];
  blips: Blip[];
  /** Pioche cachée des valeurs d'Échos (9×1, 4×2, 9×3, mélangée). */
  blipDeck: number[];
  /** Échos en attente devant les brèches d'entrée. */
  blipReserve: ReserveBlip[];
  /** Niveau de bruit global de mission dans [0, 100]. */
  noise: number;
  /**
   * @deprecated Champ historique neutralisé (système de vivier retiré ; conservé pour
   * compatibilité des sauvegardes v2–v4, sans effet sur les renforts).
   */
  creaturePool: CreaturePoolState;
  /** Phase de Commandement : PC tirés mais pas encore validés (le chrono n'a pas démarré). */
  commandPhase: boolean;
  /** Le Chef d'équipe peut encore relancer le tirage des PC de ce tour. */
  cpRerollAvailable: boolean;
  /** PC tirés en début de tour (réserve initiale, révélée en fin de tour). */
  cpDrawn: number;
  /** PC dépensés ce tour-ci (Analyse Lidar peut en récupérer un). */
  cpSpent: number;
  /** Une décharge CEM a déjà été utilisée pendant ce tour de l'équipe. */
  cemUsed: boolean;
  /** Le Mycète-Mère a déjà été déployé dans ce contrat. */
  motherDeployed: boolean;
  /** Fenêtres de réaction (PC / Alertes croisées) pendant la phase Sporulée. */
  reactionsEnabled: boolean;
  reaction: ReactionState | null;
  placement: PlacementState | null;
  showEnemyRange: boolean;
  /** Événements visuels transitoires de la dernière action (vidés par `applyGameAction`). */
  fx: FxEvent[];
  /** Événements de jeu transitoires de la dernière action (vidés par `applyGameAction`). */
  events?: GameEvent[];
  logs: LogEntry[];
  nextEntityId: number;
  nextLogId: number;
  /** État 32 bits du PRNG de partie (voir `createRngStream`). */
  rngState: number;
  /**
   * Graine des compositions ennemies (figée au lancement du contrat). Le tirage d'une
   * composition ne consomme pas `rngState` : le reste des dés de la partie n'en dépend pas.
   */
  enemySeed?: number;
  gameOver: GameOverInfo | null;
  ai: AiTurnState | null;
  /** Vrai une fois l'objectif principal rempli lorsque `mission.isExtractionAtEntry === false`. */
  objectiveComplete?: boolean;
  /** Vrai lorsque l'objectif principal est devenu impossible (le repli vers l'extraction reste possible). */
  objectiveImpossible?: boolean;
  /** Raison structurée pour laquelle l'objectif est devenu impossible (ex. `TORCH_LOST`). */
  objectiveImpossibleReason?: ObjectiveImpossibleReason | null;
  /** Identifiant de l'entité Boss dans `spored` pour les contrats `ASSASSINATION`. */
  bossId?: string | null;
  /** Coordonnées des brèches fongiques définitivement scellées (`SEAL_SPAWN`). */
  sealedEntries?: Point[];
  /** Tours consécutifs validés dans `HOLD_ZONE` (`DEFEND`). Remis à 0 si la zone se vide. */
  holdTurns?: number;
  /** Identifiants des secteurs infestés déjà purgés (`PURGE_ROOM`). */
  purgedSectors?: string[];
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
  threatenedSalvagerIds: Set<string>;
}

export interface AllEnemyThreats {
  sporedTiles: Set<string>;
  blipTiles: Set<string>;
  threatenedSalvagerIds: Set<string>;
}

export type GameAction =
  | {
      type: 'PREVIEW_MISSION';
      missionIndex: number;
      mission?: MissionDef;
      customLoadouts?: Partial<Record<string, LoadoutId>>;
      customArmors?: Partial<Record<string, ArmorId>>;
      customAffinities?: Record<
        string,
        {
          individualId: string;
          hitMod: number;
          meleeMod: number;
          rangedSkillBonus?: number;
          meleeSkillBonus?: number;
        }
      >;
      unlockedLoadouts?: readonly LoadoutId[];
    }
  | {
      type: 'START_MISSION';
      missionIndex: number;
      timerEnabled: boolean;
      mission?: MissionDef;
      customNames?: Record<string, string>;
      customLoadouts?: Partial<Record<string, LoadoutId>>;
      customArmors?: Partial<Record<string, ArmorId>>;
      customAffinities?: Record<
        string,
        {
          individualId: string;
          hitMod: number;
          meleeMod: number;
          rangedSkillBonus?: number;
          meleeSkillBonus?: number;
        }
      >;
      unlockedLoadouts?: readonly LoadoutId[];
      /** Graine de la partie (dés). Fournie hors reducer pour garder celui-ci pur. */
      seed?: number;
      /** Durée du sablier par tour (secondes, défaut `RULES.turnTimerSeconds`). */
      timerSeconds?: number;
    }
  | { type: 'APPLY_SALVAGER_NAMES'; namesByCode: Record<string, string> }
  | { type: 'SELECT_SALVAGER'; salvagerId: string }
  | { type: 'MOVE_SALVAGER'; moveType: MoveType }
  | { type: 'MOVE_TO_TILE'; x: number; y: number }
  | { type: 'TURN_SALVAGER'; deltaDir: -1 | 1 }
  | { type: 'TOGGLE_DOOR'; doorKey?: string | null }
  | { type: 'WELD_DOOR'; doorKey?: string | null }
  | { type: 'SHOOT_DOOR'; doorKey: string }
  | { type: 'OVERWATCH' }
  | { type: 'GUARD' }
  | { type: 'UNJAM' }
  | { type: 'SPEND_CP' }
  | { type: 'FIRE_BUTTON' }
  | { type: 'SHOOT_BUTTON' }
  | { type: 'SHOOT_AND_MOVE' }
  | { type: 'MELEE_BUTTON' }
  | { type: 'CANVAS_CLICK'; x: number; y: number }
  | { type: 'END_SALVAGER_TURN' }
  | { type: 'TICK_TIMER' }
  | { type: 'EXPIRE_TIMER' }
  | { type: 'TOGGLE_ENEMY_RANGE' }
  | { type: 'SET_TIMER_ENABLED'; enabled: boolean }
  | { type: 'CONFIRM_CP' }
  | { type: 'REROLL_CP' }
  | { type: 'RELOAD' }
  | { type: 'RECHARGE_ENERGY' }
  | { type: 'ATTACK_DOOR' }
  | { type: 'GIVE_ITEM' }
  | { type: 'PICKUP_LOOT'; lootId?: string | null }
  | { type: 'SEAL_SPAWN'; entryPos?: Point | null }
  | { type: 'CEM_ANALYZE' }
  | { type: 'CEM_TARGET'; mode: 'CEM_BARRIER' | 'CEM_SURGE' | 'CEM_SURGE_SECTION' }
  | { type: 'REACTION_PASS' }
  | { type: 'REACTION_UNJAM' }
  | { type: 'REACTION_TOGGLE_SHOOTER'; salvagerId: string }
  | { type: 'REACTION_CONFIRM_SHOOTERS' }
  | { type: 'SET_REACTIONS_ENABLED'; enabled: boolean }
  | { type: 'PLACE_SPORED'; x: number; y: number }
  | { type: 'AUTO_PLACE_SPORED' }
  | { type: 'ABANDON_MISSION' };
