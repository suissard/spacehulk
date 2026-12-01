var __defProp = Object.defineProperty;
var __defProps = Object.defineProperties;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getOwnPropSymbols = Object.getOwnPropertySymbols;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __propIsEnum = Object.prototype.propertyIsEnumerable;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __spreadValues = (a, b) => {
  for (var prop in b || (b = {}))
    if (__hasOwnProp.call(b, prop))
      __defNormalProp(a, prop, b[prop]);
  if (__getOwnPropSymbols)
    for (var prop of __getOwnPropSymbols(b)) {
      if (__propIsEnum.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    }
  return a;
};
var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/economy/rules.ts
var rules_exports = {};
__export(rules_exports, {
  BOOSTERS: () => BOOSTERS,
  ECONOMY_LIMITS: () => ECONOMY_LIMITS,
  boosterWeights: () => boosterWeights,
  checkMissionEligibility: () => checkMissionEligibility,
  computeLegacyImport: () => computeLegacyImport,
  computeServerReward: () => computeServerReward,
  evaluateLegacyImportAvailability: () => evaluateLegacyImportAvailability,
  evaluatePurchase: () => evaluatePurchase,
  getBoosterById: () => getBoosterById,
  minRunDurationMs: () => minRunDurationMs,
  missionOutcomeBounds: () => missionOutcomeBounds,
  parseMissionKey: () => parseMissionKey,
  progressionFromKeys: () => progressionFromKeys,
  rollBooster: () => rollBooster,
  sanitizeOutcome: () => sanitizeOutcome
});
module.exports = __toCommonJS(rules_exports);

// src/game/generator/difficulty.ts
var DIFFICULTY_BOUNDS = {
  MIN_BUDGET: 18,
  MAX_BUDGET: 100,
  MAX_INITIAL_BLIPS: 5,
  MAX_ENTRY_POINTS: 6,
  MAX_ACTIVE_STEALERS: 16,
  MAX_REINFORCE_PER_TURN: 2,
  MAX_KILL_TARGET: 18,
  MAX_SURVIVE_TURNS: 9
};
function computeDifficultyProfile(missionNumber) {
  const n = Math.max(1, Math.floor(missionNumber));
  const rawBudget = 18 + 82 * (1 - Math.exp(-(n - 1) / 22));
  const difficultyBudget = Math.min(
    DIFFICULTY_BOUNDS.MAX_BUDGET,
    Math.max(DIFFICULTY_BOUNDS.MIN_BUDGET, Math.round(rawBudget))
  );
  let tier;
  let tierLabel;
  let colsRange;
  let rowsRange;
  let entryPointCount;
  let extraLoops;
  let roomBudget;
  if (n <= 3) {
    tier = 1;
    tierLabel = "Initiation";
    colsRange = [13, 15];
    rowsRange = [10, 11];
    entryPointCount = 3;
    extraLoops = 1;
    roomBudget = 1;
  } else if (n <= 8) {
    tier = 2;
    tierLabel = "Escarmouche";
    colsRange = [15, 17];
    rowsRange = [11, 13];
    entryPointCount = 4;
    extraLoops = 2;
    roomBudget = 2;
  } else if (n <= 18) {
    tier = 3;
    tierLabel = "Incursion";
    colsRange = [17, 19];
    rowsRange = [12, 14];
    entryPointCount = 4;
    extraLoops = 2;
    roomBudget = 2;
  } else if (n <= 34) {
    tier = 4;
    tierLabel = "Assaut";
    colsRange = [18, 20];
    rowsRange = [13, 15];
    entryPointCount = 5;
    extraLoops = 3;
    roomBudget = 3;
  } else {
    tier = 5;
    tierLabel = "Cauchemar";
    colsRange = [19, 20];
    rowsRange = [14, 15];
    entryPointCount = 6;
    extraLoops = 3;
    roomBudget = 3;
  }
  const minSpawnDistance = n <= 2 ? 8 : n <= 5 ? 9 : n <= 12 ? 10 : 11;
  const initialBlipCount = difficultyBudget < 30 ? 2 : difficultyBudget < 55 ? 3 : difficultyBudget < 80 ? 4 : 5;
  const maxBlipSize = difficultyBudget < 28 ? 2 : 3;
  const reinforcePerTurn = difficultyBudget >= 85 ? 2 : 1;
  const reinforceRampTurn = difficultyBudget < 30 ? 4 : difficultyBudget < 55 ? 3 : difficultyBudget < 85 ? 2 : 1;
  const maxActiveStealers = Math.min(
    DIFFICULTY_BOUNDS.MAX_ACTIVE_STEALERS,
    Math.round(8 + (difficultyBudget - 18) / 82 * 8)
  );
  const cpBonus = tier >= 5 ? 2 : tier >= 3 ? 1 : 0;
  const killTarget = Math.min(
    DIFFICULTY_BOUNDS.MAX_KILL_TARGET,
    Math.round(6 + (difficultyBudget - 18) / 82 * 11)
  );
  const surviveTarget = Math.min(
    DIFFICULTY_BOUNDS.MAX_SURVIVE_TURNS,
    Math.round(5 + (difficultyBudget - 18) / 82 * 4)
  );
  return {
    difficultyBudget,
    tier,
    tierLabel,
    maxTurns: null,
    cpBonus,
    reinforcePerTurn,
    reinforceRampTurn,
    maxBlipSize,
    maxActiveStealers,
    minSpawnDistance,
    colsRange,
    rowsRange,
    initialBlipCount,
    entryPointCount,
    extraLoops,
    roomBudget,
    killTarget,
    surviveTarget
  };
}

// src/game/rules.ts
var RULES = {
  /** PA d'un Terminator au début de chaque tour Marine. */
  marineAp: 4,
  /** PA d'un Genestealer ou d'un Blip par activation. */
  stealerAp: 6,
  /** Durée par défaut du sablier du tour Marine (secondes). */
  turnTimerSeconds: 90,
  /** Charges de prométhium du Lance-Flammes Lourd. */
  flamerAmmo: 6,
  /** Munitions du Fulgurant (illimitées en pratique, valeur finie pour rester sérialisable). */
  bolterAmmo: 99,
  /** Munitions du Canon d'Assaut, et munitions ajoutées par l'unique rechargement. */
  cannonAmmo: 10,
  cannonReloadAmmo: 10,
  /**
   * Portée de la ligne de vue (tir, détection des Blips) : théoriquement infinie,
   * bornée ici par une valeur supérieure à toute carte.
   */
  bolterRange: 99,
  /** Portée maximale d'un tir en État d'Alerte. */
  overwatchRange: 12,
  /** Portée maximale du Lance-Flammes. */
  flamerRange: 12,
  /** Plafond de Points de Commandement par tour. */
  maxCommandPoints: 8,
  /** PA accordés par Point de Commandement dépensé. */
  apPerCommandPoint: 1,
  /** Taille maximale d'un Blip (nombre de Genestealers) hors équilibrage de mission. */
  maxBlipSize: 3,
  /** Pioche de Blips : nombre de pions par valeur. */
  blipDeck: { 1: 9, 2: 4, 3: 9 },
  /** Blips en attente au maximum devant un même point d'entrée. */
  entryReserveMax: 3,
  /** Un Terminator à cette distance (cases) ou moins d'une entrée y retarde les renforts. */
  entryLockDistance: 6,
  /** Archiviste : réserve de Points Psi de la mission et portées des pouvoirs. */
  librarianPsi: 20,
  psi: {
    prescience: 1,
    barrier: 2,
    storm: 3,
    barrierRange: 12,
    stormRange: 6
  },
  /** Hache de Force : Points Psi dépensés au maximum automatiquement pour gagner un combat. */
  forceAxeAutoMax: 4,
  /** Coûts en PA des actions d'un Terminator. */
  marineCosts: {
    forward: 1,
    diagonal: 1,
    back: 2,
    turn: 1,
    door: 1,
    overwatch: 2,
    guard: 2,
    unjam: 1,
    shoot: 1,
    melee: 1,
    flamer: 2,
    reload: 4,
    give: 1,
    ladder: 1
  },
  /** Coûts en PA des actions d'un Genestealer ou d'un Blip. */
  stealerCosts: {
    /** Avancer (devant, diagonales avant) ou pas de côté. */
    step: 1,
    /** Reculer vers l'une des 3 cases arrière (Genestealer révélé). */
    back: 2,
    /** Pivoter de 90° ou 180° sur place (un pivot de 90° est gratuit après un pas). */
    turn: 1,
    door: 1,
    attack: 1,
    /** Entrer sur la première case du plateau depuis la réserve d'une entrée. */
    enter: 1
  },
  /** Seuils et nombres de dés (D6). */
  dice: {
    /** Dés lancés par un tir de Fulgurant (une touche par dé atteignant le seuil). */
    bolterDice: 2,
    /** Seuil de touche du Fulgurant. */
    bolterHit: 6,
    /** Seuil de touche en Tir Soutenu (même cible, sans autre action). */
    sustainedHit: 5,
    /** Canon d'Assaut : dés, seuil, seuil en Tir Soutenu. */
    cannonDice: 3,
    cannonHit: 5,
    cannonSustainedHit: 4,
    /** Explosion du Canon d'Assaut : chaque figurine/porte de la section détruite sur ce seuil. */
    cannonExplosion: 4,
    /** Seuil pour calciner une figurine dans la section du Lance-Flammes. */
    flamerKill: 2,
    /** Tempête Psychique : cible unique / section entière. */
    stormSingle: 2,
    stormSection: 4,
    /** Attaque d'une porte au corps-à-corps : détruite sur ce résultat naturel. */
    doorAttack: 6,
    /** Dés lancés par un Genestealer au corps-à-corps (on garde le meilleur). */
    stealerMeleeDice: 3
  }
};

// src/game/missions.ts
var MISSIONS = [
  {
    id: "mission1",
    code: "MISSION I",
    title: "Mission Suicide",
    shortObj: "Purger la Salle (Flamme)",
    desc: "Carte officielle (Launch Control Room) : amenez Fr\xE8re Zael (Lance-Flammes Lourd) jusqu'\xE0 la Salle de Contr\xF4le au nord-est et embrasez-la pour purifier le nid Xenos.",
    winType: "PURGE_ROOM",
    winTarget: 1,
    catPos: null,
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 5],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
      [4, 4, 4, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 5],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 5, 1, 5, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    ],
    doors: [
      [4, 8, 5, 8],
      [7, 8, 8, 8],
      [6, 9, 6, 10],
      [6, 12, 6, 13],
      [7, 14, 8, 14],
      [11, 6, 12, 6],
      [15, 2, 15, 3]
    ],
    marines: [
      { x: 4, y: 8, dir: 1 },
      // L : Lorenzo
      { x: 3, y: 8, dir: 1 },
      // Z : Zael
      { x: 2, y: 8, dir: 1 },
      // G : Goriel
      { x: 1, y: 8, dir: 1 },
      // D : Deino
      { x: 0, y: 8, dir: 1 }
      // N : Noctis
    ],
    initialBlips: [
      { x: 19, y: 5 },
      { x: 16, y: 12 }
    ]
  },
  {
    id: "mission2",
    code: "MISSION II",
    title: "Extermination",
    shortObj: "\xC9liminer 10 Xenos",
    desc: "Progressez dans le complexe de couloirs en croix et abattez au moins 10 Genestealers gr\xE2ce \xE0 vos tirs crois\xE9s en \xC9tat d'Alerte.",
    winType: "KILL_COUNT",
    squad: { D: "LIGHTNING_CLAWS", N: "THUNDER_HAMMER" },
    winTarget: 10,
    catPos: null,
    map: [
      [0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0],
      [0, 4, 4, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 5],
      [0, 4, 4, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0]
    ],
    doors: [
      [2, 6, 3, 6],
      [7, 6, 8, 6],
      [12, 6, 13, 6],
      [6, 3, 6, 4],
      [11, 3, 11, 4],
      [6, 8, 6, 9],
      [11, 8, 11, 9]
    ],
    marines: [
      { x: 2, y: 6, dir: 1 },
      { x: 2, y: 5, dir: 1 },
      { x: 2, y: 7, dir: 1 },
      { x: 1, y: 6, dir: 1 },
      { x: 1, y: 5, dir: 1 }
    ],
    initialBlips: [
      { x: 6, y: 1 },
      { x: 11, y: 11 },
      { x: 15, y: 6 }
    ]
  },
  {
    id: "mission3",
    code: "MISSION III",
    title: "Sauvetage du C.A.T.",
    shortObj: "Extraire le C.A.T.",
    desc: "R\xE9cup\xE9rez l'unit\xE9 robotique C.A.T. (ic\xF4ne cyan) dans la salle est en marchant dessus, puis ramenez-la dans la zone de d\xE9ploiement ouest.",
    winType: "CAT_RETRIEVAL",
    squad: { N: "LIBRARIAN" },
    winTarget: 1,
    catPos: { x: 14, y: 6 },
    extractionZone: [
      { x: 1, y: 5 },
      { x: 2, y: 5 },
      { x: 1, y: 6 },
      { x: 2, y: 6 },
      { x: 1, y: 7 },
      { x: 2, y: 7 }
    ],
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 5, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0],
      [0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0],
      [0, 4, 4, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0],
      [0, 4, 4, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0],
      [0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0],
      [0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 5, 0, 0]
    ],
    doors: [
      [2, 6, 3, 6],
      [6, 6, 7, 6],
      [9, 6, 10, 6],
      [12, 6, 13, 6],
      [8, 3, 8, 4],
      [14, 3, 14, 4],
      [8, 8, 8, 9],
      [14, 8, 14, 9]
    ],
    marines: [
      { x: 2, y: 6, dir: 1 },
      { x: 2, y: 5, dir: 1 },
      { x: 2, y: 7, dir: 1 },
      { x: 1, y: 6, dir: 1 },
      { x: 1, y: 5, dir: 1 }
    ],
    initialBlips: [
      { x: 8, y: 1 },
      { x: 14, y: 2 },
      { x: 8, y: 11 }
    ]
  },
  {
    id: "mission4",
    code: "MISSION IV",
    title: "Le Pi\xE8ge (D\xE9fense)",
    shortObj: "Survivre 6 tours",
    desc: "Votre escouade est encercl\xE9e au centre d'un carrefour blind\xE9 ! Verrouillez les couloirs en Alerte et survivez 6 tours complets jusqu'\xE0 la t\xE9l\xE9portation.",
    winType: "SURVIVE_TURNS",
    squad: { D: "THUNDER_HAMMER", N: "LIBRARIAN" },
    broodlord: true,
    winTarget: 6,
    catPos: null,
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 4, 4, 4, 0, 0, 1, 0, 0, 0, 0],
      [5, 1, 1, 1, 1, 1, 1, 4, 4, 4, 1, 1, 1, 1, 1, 1, 5],
      [0, 0, 0, 0, 1, 0, 0, 4, 4, 4, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0]
    ],
    doors: [
      [8, 4, 8, 5],
      [8, 7, 8, 8],
      [6, 6, 7, 6],
      [9, 6, 10, 6]
    ],
    marines: [
      { x: 8, y: 5, dir: 0 },
      { x: 8, y: 6, dir: 1 },
      { x: 9, y: 6, dir: 1 },
      { x: 8, y: 7, dir: 2 },
      { x: 7, y: 6, dir: 3 }
    ],
    initialBlips: [
      { x: 8, y: 1 },
      { x: 15, y: 6 },
      { x: 1, y: 6 }
    ]
  }
];
var SQUAD_SLOTS = [
  { id: "m1", code: "L", name: "Sgt. Lorenzo" },
  { id: "m2", code: "Z", name: "Fr\xE8re Zael" },
  { id: "m3", code: "G", name: "Fr\xE8re Goriel" },
  { id: "m4", code: "D", name: "Fr\xE8re Deino" },
  { id: "m5", code: "N", name: "Fr\xE8re Noctis" }
];
var LOADOUTS = {
  SERGEANT_SWORD: {
    role: "SERGEANT",
    weapon: "Fulgurant + \xC9p\xE9e \xC9nerg\xE9tique",
    ranged: "STORM_BOLTER",
    melee: "POWER_SWORD",
    meleeBonus: 1
  },
  HEAVY_FLAMER: {
    role: "FLAMER",
    weapon: "Lance-Flammes Lourd",
    ranged: "HEAVY_FLAMER",
    melee: "POWER_FIST",
    meleeBonus: 0
  },
  ASSAULT_CANNON: {
    role: "ASSAULT_CANNON",
    weapon: "Canon d'Assaut",
    ranged: "ASSAULT_CANNON",
    melee: "POWER_FIST",
    meleeBonus: 0
  },
  STORM_BOLTER: {
    role: "MARINE",
    weapon: "Fulgurant + Gantelet",
    ranged: "STORM_BOLTER",
    melee: "POWER_FIST",
    meleeBonus: 0
  },
  CHAINFIST: {
    role: "MARINE",
    weapon: "Fulgurant + Poing Tron\xE7onneur",
    ranged: "STORM_BOLTER",
    melee: "CHAINFIST",
    meleeBonus: 0
  },
  LIGHTNING_CLAWS: {
    role: "CLAWS",
    weapon: "Griffes \xC9clair",
    ranged: null,
    melee: "LIGHTNING_CLAWS",
    meleeBonus: 0
  },
  THUNDER_HAMMER: {
    role: "HAMMER",
    weapon: "Marteau Tonnerre + Bouclier Temp\xEAte",
    ranged: null,
    melee: "THUNDER_HAMMER",
    meleeBonus: 0
  },
  LIBRARIAN: {
    role: "LIBRARIAN",
    weapon: "Fulgurant + Hache de Force",
    ranged: "STORM_BOLTER",
    melee: "FORCE_AXE",
    meleeBonus: 1,
    psiMax: 20
  }
};
var DEFAULT_SQUAD_LOADOUT = {
  L: "SERGEANT_SWORD",
  Z: "HEAVY_FLAMER",
  G: "ASSAULT_CANNON",
  D: "CHAINFIST",
  N: "STORM_BOLTER"
};
function buildMarineTemplate(slot, loadoutId) {
  const l = LOADOUTS[loadoutId];
  return __spreadValues({
    id: slot.id,
    code: slot.code,
    name: slot.name,
    role: l.role,
    weapon: l.weapon,
    isFlamer: l.ranged === "HEAVY_FLAMER",
    meleeBonus: l.meleeBonus,
    loadout: loadoutId,
    ranged: l.ranged,
    melee: l.melee
  }, l.psiMax ? { psiMax: l.psiMax } : {});
}
function getSquadTemplates(mission) {
  return SQUAD_SLOTS.map(
    (slot) => {
      var _a, _b;
      return buildMarineTemplate(slot, (_b = (_a = mission == null ? void 0 : mission.squad) == null ? void 0 : _a[slot.code]) != null ? _b : DEFAULT_SQUAD_LOADOUT[slot.code]);
    }
  );
}
var SQUAD_TEMPLATES = getSquadTemplates();

// src/paint/palette.ts
var PAINT_SLOTS = [
  // Armure principale
  {
    slot: "tronc",
    cssVar: "--couleur-tronc",
    label: "Tronc & carapace",
    group: "armure",
    defaultColor: "#b91212"
  },
  {
    slot: "casque",
    cssVar: "--couleur-casque",
    label: "Casque",
    group: "armure",
    defaultColor: "#b91212"
  },
  // Épaulières
  {
    slot: "epauliereDroite",
    cssVar: "--couleur-epauliere-droite",
    label: "\xC9pauli\xE8re droite",
    group: "epaulieres",
    defaultColor: "#b91212"
  },
  {
    slot: "bordureEpauliereDroite",
    cssVar: "--couleur-bordure-epauliere-droite",
    label: "Bordure \xE9p. droite",
    group: "epaulieres",
    defaultColor: "#590505"
  },
  {
    slot: "epauliereGauche",
    cssVar: "--couleur-epauliere-gauche",
    label: "\xC9pauli\xE8re gauche",
    group: "epaulieres",
    defaultColor: "#b91212"
  },
  {
    slot: "bordureEpauliereGauche",
    cssVar: "--couleur-bordure-epauliere-gauche",
    label: "Bordure \xE9p. gauche",
    group: "epaulieres",
    defaultColor: "#eab308"
  },
  // Membres (bras & jambes)
  {
    slot: "brasDroit",
    cssVar: "--couleur-bras-droit",
    label: "Bras droit",
    group: "membres",
    defaultColor: "#b91212"
  },
  {
    slot: "brasGauche",
    cssVar: "--couleur-bras-gauche",
    label: "Bras gauche",
    group: "membres",
    defaultColor: "#b91212"
  },
  {
    slot: "jambeDroite",
    cssVar: "--couleur-jambe-droite",
    label: "Jambe droite",
    group: "membres",
    defaultColor: "#9e0d0d"
  },
  {
    slot: "jambeGauche",
    cssVar: "--couleur-jambe-gauche",
    label: "Jambe gauche",
    group: "membres",
    defaultColor: "#b91212"
  },
  // Armes
  {
    slot: "armeDroite",
    cssVar: "--couleur-arme-droite",
    label: "Capot du Bolter",
    group: "armes",
    defaultColor: "#b91212"
  },
  {
    slot: "armeDroiteMetal",
    cssVar: "--couleur-arme-droite-metal",
    label: "M\xE9tal du Bolter",
    group: "armes",
    defaultColor: "#475569"
  },
  {
    slot: "armeGauche",
    cssVar: "--couleur-arme-gauche",
    label: "Coque du Gantelet",
    group: "armes",
    defaultColor: "#b91212"
  },
  {
    slot: "armeGaucheDoigts",
    cssVar: "--couleur-arme-gauche-doigts",
    label: "Doigts du Gantelet",
    group: "armes",
    defaultColor: "#dc2626"
  },
  {
    slot: "armeGaucheEnergie",
    cssVar: "--couleur-arme-gauche-energie",
    label: "Champ \xE9nerg\xE9tique",
    group: "armes",
    defaultColor: "#38bdf8"
  },
  // Optiques & finitions
  {
    slot: "yeux",
    cssVar: "--couleur-yeux",
    label: "Optiques (yeux)",
    group: "finitions",
    defaultColor: "#10b981"
  },
  {
    slot: "yeuxReflet",
    cssVar: "--couleur-yeux-reflet",
    label: "Reflet optiques",
    group: "finitions",
    defaultColor: "#a7f3d0"
  },
  {
    slot: "ornements",
    cssVar: "--couleur-ornements",
    label: "Ornements",
    group: "finitions",
    defaultColor: "#eab308"
  },
  {
    slot: "contours",
    cssVar: "--couleur-contours",
    label: "Contours",
    group: "finitions",
    defaultColor: "#240202"
  }
];
var HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
function isValidHexColor(value) {
  return typeof value === "string" && HEX_COLOR_RE.test(value);
}
function normalizeHexColor(value, fallback) {
  if (isValidHexColor(value)) {
    return value.toLowerCase();
  }
  return fallback.toLowerCase();
}
var DEFAULT_BLOOD_ANGELS_PALETTE = Object.freeze(
  PAINT_SLOTS.reduce((acc, def) => {
    acc[def.slot] = def.defaultColor;
    return acc;
  }, {})
);
function createDefaultPalette() {
  return __spreadValues({}, DEFAULT_BLOOD_ANGELS_PALETTE);
}
function mergePaletteWithDefaults(partial) {
  const result = createDefaultPalette();
  if (!partial || typeof partial !== "object") {
    return result;
  }
  for (const def of PAINT_SLOTS) {
    const candidate = partial[def.slot];
    if (isValidHexColor(candidate)) {
      result[def.slot] = candidate.toLowerCase();
    }
  }
  return result;
}
function hashPalette(palette) {
  let out = "";
  for (const def of PAINT_SLOTS) {
    const hex = normalizeHexColor(palette[def.slot], def.defaultColor);
    out += hex.slice(1);
  }
  return out;
}
var DEFAULT_PALETTE_HASH = hashPalette(DEFAULT_BLOOD_ANGELS_PALETTE);
var CHAPTER_PRESETS = [
  {
    id: "blood-angels",
    name: "Blood Angels",
    subtitle: "1re Compagnie",
    swatch: "#b91212",
    accent: "#eab308",
    palette: DEFAULT_BLOOD_ANGELS_PALETTE
  },
  {
    id: "deathwing",
    name: "Dark Angels (Deathwing)",
    subtitle: "Armure os 1re Cie",
    swatch: "#e5dcc5",
    accent: "#14532d",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#e5dcc5",
        casque: "#e5dcc5",
        epauliereDroite: "#e5dcc5",
        bordureEpauliereDroite: "#14532d",
        epauliereGauche: "#e5dcc5",
        bordureEpauliereGauche: "#ca8a04",
        brasDroit: "#e5dcc5",
        brasGauche: "#e5dcc5",
        jambeDroite: "#d6ccb0",
        jambeGauche: "#e5dcc5",
        armeDroite: "#991b1b",
        armeDroiteMetal: "#475569",
        armeGauche: "#e5dcc5",
        armeGaucheDoigts: "#d6ccb0",
        armeGaucheEnergie: "#38bdf8",
        yeux: "#ef4444",
        yeuxReflet: "#fecaca",
        ornements: "#ca8a04",
        contours: "#2c2519"
      })
    )
  },
  {
    id: "ultramarines",
    name: "Ultramarines",
    subtitle: "V\xE9t\xE9rans 1re Cie",
    swatch: "#1d4ed8",
    accent: "#eab308",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#1d4ed8",
        casque: "#e2e8f0",
        epauliereDroite: "#1d4ed8",
        bordureEpauliereDroite: "#1e3a8a",
        epauliereGauche: "#1d4ed8",
        bordureEpauliereGauche: "#eab308",
        brasDroit: "#1d4ed8",
        brasGauche: "#1d4ed8",
        jambeDroite: "#1e40af",
        jambeGauche: "#1d4ed8",
        armeDroite: "#b91212",
        armeDroiteMetal: "#475569",
        armeGauche: "#1d4ed8",
        armeGaucheDoigts: "#2563eb",
        armeGaucheEnergie: "#38bdf8",
        yeux: "#ef4444",
        yeuxReflet: "#fca5a5",
        ornements: "#eab308",
        contours: "#0a1026"
      })
    )
  },
  {
    id: "space-wolves",
    name: "Space Wolves",
    subtitle: "Garde Loup",
    swatch: "#64748b",
    accent: "#eab308",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#64748b",
        casque: "#64748b",
        epauliereDroite: "#eab308",
        bordureEpauliereDroite: "#1e293b",
        epauliereGauche: "#1e293b",
        bordureEpauliereGauche: "#d97706",
        brasDroit: "#64748b",
        brasGauche: "#64748b",
        jambeDroite: "#475569",
        jambeGauche: "#64748b",
        armeDroite: "#991b1b",
        armeDroiteMetal: "#334155",
        armeGauche: "#64748b",
        armeGaucheDoigts: "#94a3b8",
        armeGaucheEnergie: "#38bdf8",
        yeux: "#f59e0b",
        yeuxReflet: "#fde68a",
        ornements: "#d97706",
        contours: "#0f172a"
      })
    )
  },
  {
    id: "imperial-fists",
    name: "Imperial Fists",
    subtitle: "1re Compagnie",
    swatch: "#eab308",
    accent: "#18181b",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#eab308",
        casque: "#f8fafc",
        epauliereDroite: "#eab308",
        bordureEpauliereDroite: "#18181b",
        epauliereGauche: "#eab308",
        bordureEpauliereGauche: "#f8fafc",
        brasDroit: "#eab308",
        brasGauche: "#eab308",
        jambeDroite: "#ca8a04",
        jambeGauche: "#eab308",
        armeDroite: "#b91212",
        armeDroiteMetal: "#334155",
        armeGauche: "#eab308",
        armeGaucheDoigts: "#facc15",
        armeGaucheEnergie: "#38bdf8",
        yeux: "#06b6d4",
        yeuxReflet: "#a5f3fc",
        ornements: "#b91212",
        contours: "#271e05"
      })
    )
  },
  {
    id: "black-templars",
    name: "Black Templars",
    subtitle: "Fr\xE8res d'\xC9p\xE9e",
    swatch: "#18181b",
    accent: "#f1f5f9",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#18181b",
        casque: "#18181b",
        epauliereDroite: "#f1f5f9",
        bordureEpauliereDroite: "#991b1b",
        epauliereGauche: "#f1f5f9",
        bordureEpauliereGauche: "#991b1b",
        brasDroit: "#18181b",
        brasGauche: "#18181b",
        jambeDroite: "#09090b",
        jambeGauche: "#18181b",
        armeDroite: "#991b1b",
        armeDroiteMetal: "#475569",
        armeGauche: "#18181b",
        armeGaucheDoigts: "#3f3f46",
        armeGaucheEnergie: "#38bdf8",
        yeux: "#ef4444",
        yeuxReflet: "#fecaca",
        ornements: "#e2e8f0",
        contours: "#020617"
      })
    )
  },
  {
    id: "crimson-fists",
    name: "Crimson Fists",
    subtitle: "Poing \xC9carlate",
    swatch: "#1e3a8a",
    accent: "#dc2626",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#1e3a8a",
        casque: "#1e3a8a",
        epauliereDroite: "#1e3a8a",
        bordureEpauliereDroite: "#cbd5e1",
        epauliereGauche: "#1e3a8a",
        bordureEpauliereGauche: "#dc2626",
        brasDroit: "#1e3a8a",
        brasGauche: "#1e3a8a",
        jambeDroite: "#172554",
        jambeGauche: "#1e3a8a",
        armeDroite: "#334155",
        armeDroiteMetal: "#64748b",
        armeGauche: "#dc2626",
        armeGaucheDoigts: "#ef4444",
        armeGaucheEnergie: "#38bdf8",
        yeux: "#ef4444",
        yeuxReflet: "#fca5a5",
        ornements: "#cbd5e1",
        contours: "#09112b"
      })
    )
  },
  {
    id: "salamanders",
    name: "Salamanders",
    subtitle: "Garde Pyroclaste",
    swatch: "#16a34a",
    accent: "#f97316",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#16a34a",
        casque: "#16a34a",
        epauliereDroite: "#18181b",
        bordureEpauliereDroite: "#eab308",
        epauliereGauche: "#18181b",
        bordureEpauliereGauche: "#eab308",
        brasDroit: "#16a34a",
        brasGauche: "#16a34a",
        jambeDroite: "#15803d",
        jambeGauche: "#16a34a",
        armeDroite: "#27272a",
        armeDroiteMetal: "#52525b",
        armeGauche: "#16a34a",
        armeGaucheDoigts: "#22c55e",
        armeGaucheEnergie: "#f97316",
        yeux: "#facc15",
        yeuxReflet: "#fef08a",
        ornements: "#eab308",
        contours: "#052e16"
      })
    )
  },
  {
    id: "iron-hands",
    name: "Iron Hands",
    subtitle: "Clan Avernii",
    swatch: "#1f2937",
    accent: "#94a3b8",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#1f2937",
        casque: "#1f2937",
        epauliereDroite: "#1f2937",
        bordureEpauliereDroite: "#94a3b8",
        epauliereGauche: "#1f2937",
        bordureEpauliereGauche: "#cbd5e1",
        brasDroit: "#1f2937",
        brasGauche: "#64748b",
        jambeDroite: "#111827",
        jambeGauche: "#1f2937",
        armeDroite: "#e2e8f0",
        armeDroiteMetal: "#475569",
        armeGauche: "#64748b",
        armeGaucheDoigts: "#94a3b8",
        armeGaucheEnergie: "#22d3ee",
        yeux: "#38bdf8",
        yeuxReflet: "#bae6fd",
        ornements: "#cbd5e1",
        contours: "#030712"
      })
    )
  },
  {
    id: "grey-knights",
    name: "Grey Knights",
    subtitle: "Confr\xE9rie Terminator",
    swatch: "#94a3b8",
    accent: "#38bdf8",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#94a3b8",
        casque: "#cbd5e1",
        epauliereDroite: "#94a3b8",
        bordureEpauliereDroite: "#eab308",
        epauliereGauche: "#991b1b",
        bordureEpauliereGauche: "#eab308",
        brasDroit: "#94a3b8",
        brasGauche: "#94a3b8",
        jambeDroite: "#64748b",
        jambeGauche: "#94a3b8",
        armeDroite: "#991b1b",
        armeDroiteMetal: "#475569",
        armeGauche: "#94a3b8",
        armeGaucheDoigts: "#cbd5e1",
        armeGaucheEnergie: "#38bdf8",
        yeux: "#38bdf8",
        yeuxReflet: "#e0f2fe",
        ornements: "#facc15",
        contours: "#1e293b"
      })
    )
  }
];

// src/utils/progression.ts
var PROGRESSION_SCHEMA_VERSION = 1;
function getTutorialProgressKey(tutorialId) {
  return `tuto:${tutorialId}`;
}
function getCompletedLevelsCount(data) {
  let count = 0;
  for (const key of Object.keys(data.completed)) {
    if (!key.startsWith("tuto:")) count += 1;
  }
  return count;
}

// src/game/squad.ts
var LOADOUT_CATALOG = {
  SERGEANT_SWORD: {
    id: "SERGEANT_SWORD",
    roleLabel: "Sergent",
    weaponLabel: LOADOUTS.SERGEANT_SWORD.weapon,
    shortLabel: "Sergent",
    icon: "\u2694\uFE0F",
    accentClass: "border-amber-400/70 text-amber-200",
    mechanicSummary: "Commandement (relance des PC) \xB7 Tir Fulgurant \xB7 Parade en m\xEAl\xE9e (+1)",
    mechanics: [
      `Commandement : tant qu'un Sergent vit, permet de retirer le d\xE9 de Points de Commandement 1\xD7/tour.`,
      `Tir : Fulgurant (${RULES.dice.bolterDice}D6 sur ${RULES.dice.bolterHit}+, Tir Soutenu ${RULES.dice.sustainedHit}+, Alerte ${RULES.marineCosts.overwatch} PA).`,
      `\xC9p\xE9e \xC9nerg\xE9tique : +1 au score de m\xEAl\xE9e de face et Parade (force l'adversaire \xE0 relancer son meilleur d\xE9).`
    ],
    advantages: [
      "Stabilise l\u2019\xE9conomie de Points de Commandement \xE0 chaque tour.",
      "Polyvalent en couloir et nettement plus s\xFBr au contact que le Gantelet standard."
    ]
  },
  HEAVY_FLAMER: {
    id: "HEAVY_FLAMER",
    roleLabel: "Sp\xE9cialiste Flamme",
    weaponLabel: LOADOUTS.HEAVY_FLAMER.weapon,
    shortLabel: "Flamme",
    icon: "\u{1F525}",
    accentClass: "border-orange-500/70 text-orange-200",
    mechanicSummary: `Purge de zone (${RULES.flamerAmmo} charges, tue sur ${RULES.dice.flamerKill}+) \xB7 Pas d'Alerte`,
    mechanics: [
      `Tir de zone (${RULES.marineCosts.flamer} PA, port\xE9e ${RULES.flamerRange}) : embrase toute une salle ou un tron\xE7on de couloir en ligne de vue.`,
      `Combustion : chaque Genestealer ou Blip dans la zone est d\xE9truit sur ${RULES.dice.flamerKill}+ ; ${RULES.flamerAmmo} munitions au total.`,
      `Limitation : ne peut pas se mettre en \xC9tat d'Alerte ; Gantelet standard en m\xEAl\xE9e (1D6).`
    ],
    advantages: [
      "Obligatoire pour les missions d\u2019Incendie / Purge de Salle de Contr\xF4le.",
      "Nettoie instantan\xE9ment plusieurs cibles group\xE9es et bloque les Blips hors de vue."
    ]
  },
  ASSAULT_CANNON: {
    id: "ASSAULT_CANNON",
    roleLabel: "Arme Lourde",
    weaponLabel: LOADOUTS.ASSAULT_CANNON.weapon,
    shortLabel: "Canon",
    icon: "\u{1F4A5}",
    accentClass: "border-sky-400/70 text-sky-200",
    mechanicSummary: `${RULES.dice.cannonDice}D6 sur ${RULES.dice.cannonHit}+ \xB7 Alerte fiable \xB7 ${RULES.cannonAmmo} tirs + 1 recharge`,
    mechanics: [
      `Rafale lourde : ${RULES.dice.cannonDice}D6 sur ${RULES.dice.cannonHit}+ (${RULES.dice.cannonSustainedHit}+ en Tir Soutenu) pour ${RULES.marineCosts.shoot} PA.`,
      `Alerte s\xFBre : ne s'enraye jamais sur un double. Dotation : ${RULES.cannonAmmo} munitions + 1 rechargement de ${RULES.cannonReloadAmmo} tirs (${RULES.marineCosts.reload} PA).`,
      `Risque m\xE9canique : apr\xE8s rechargement, un triple d\xE9clenche une explosion sur la section (tue/d\xE9truit sur ${RULES.dice.cannonExplosion}+).`
    ],
    advantages: [
      "Meilleure puissance de feu directe pour percer des couloirs satur\xE9s.",
      "Capable d\u2019abattre un Genestealer Alpha en une seule salve (2 touches requises)."
    ]
  },
  STORM_BOLTER: {
    id: "STORM_BOLTER",
    roleLabel: "Tactique",
    weaponLabel: LOADOUTS.STORM_BOLTER.weapon,
    shortLabel: "Fulgurant",
    icon: "\u{1F3AF}",
    accentClass: "border-slate-400/70 text-slate-200",
    mechanicSummary: `${RULES.dice.bolterDice}D6 sur ${RULES.dice.bolterHit}+ \xB7 Munitions continues \xB7 Gantelet 1D6`,
    mechanics: [
      `Tir standard (${RULES.marineCosts.shoot} PA) : ${RULES.dice.bolterDice}D6 sur ${RULES.dice.bolterHit}+ (${RULES.dice.sustainedHit}+ en Tir Soutenu sur la m\xEAme cible).`,
      `Alerte (${RULES.marineCosts.overwatch} PA) : couvre les axes d'approche ; s'enraye sur un double (d\xE9senrayage ${RULES.marineCosts.unjam} PA).`,
      `Corps-\xE0-corps : Gantelet \xC9nerg\xE9tique standard (1D6, sans malus de munition).`
    ],
    advantages: [
      "Aucune gestion de munitions ni risque d\u2019explosion.",
      "Fiable pour verrouiller les intersections longues en \xC9tat d\u2019Alerte."
    ]
  },
  CHAINFIST: {
    id: "CHAINFIST",
    roleLabel: "Br\xE8che",
    weaponLabel: LOADOUTS.CHAINFIST.weapon,
    shortLabel: "Tron\xE7onneur",
    icon: "\u26D3\uFE0F",
    accentClass: "border-cyan-400/70 text-cyan-200",
    mechanicSummary: "Destruction auto des portes \xB7 Tir Fulgurant \xB7 Alerte autoris\xE9e",
    mechanics: [
      `Br\xE8che m\xE9canique : d\xE9truit d\xE9finitivement toute porte ferm\xE9e devant lui en 1 attaque (${RULES.marineCosts.door} PA, r\xE9ussite automatique au lieu de ${RULES.dice.doorAttack}+).`,
      `Armement de tir identique au Fulgurant (${RULES.dice.bolterDice}D6 sur ${RULES.dice.bolterHit}+, \xC9tat d'Alerte autoris\xE9).`,
      `Corps-\xE0-corps : frappe \xE0 1D6 contre les Genestealers.`
    ],
    advantages: [
      "Ouvre des raccourcis et des lignes de tir d\xE9finitives sans al\xE9a sur le d\xE9.",
      "Conserve toute l\u2019utilit\xE9 d\xE9fensive d\u2019un Terminator Fulgurant."
    ]
  },
  LIGHTNING_CLAWS: {
    id: "LIGHTNING_CLAWS",
    roleLabel: "Assaut",
    weaponLabel: LOADOUTS.LIGHTNING_CLAWS.weapon,
    shortLabel: "Griffes",
    icon: "\u26A1",
    accentClass: "border-emerald-400/70 text-emerald-200",
    mechanicSummary: "M\xEAl\xE9e 2D6 (+1 de face) \xB7 Aucune arme de tir ni Alerte",
    mechanics: [
      `Duelliste frontal : lance 2D6 au corps-\xE0-corps de face (meilleur d\xE9 retenu) avec un bonus de +1 au score.`,
      `Sp\xE9cialisation pure : ne poss\xE8de aucune arme \xE0 distance et ne peut donc pas entrer en \xC9tat d'Alerte.`,
      `D\xE9placement et position de Garde disponibles normalement.`
    ],
    advantages: [
      "Taux d\u2019\xE9limination maximal en combat rapproch\xE9 et excellent contre l\u2019Alpha.",
      "Parfait pour mener l\u2019assaut dans les salles exigu\xEBs ou verrouiller un goulet."
    ]
  },
  THUNDER_HAMMER: {
    id: "THUNDER_HAMMER",
    roleLabel: "Bouclier",
    weaponLabel: LOADOUTS.THUNDER_HAMMER.weapon,
    shortLabel: "Marteau",
    icon: "\u{1F6E1}\uFE0F",
    accentClass: "border-indigo-400/70 text-indigo-200",
    mechanicSummary: "+1 m\xEAl\xE9e de face \xB7 Bouclier (-1 d\xE9 ennemi en d\xE9fense) \xB7 Sans tir",
    mechanics: [
      `Marteau Tonnerre : +1 au r\xE9sultat de m\xEAl\xE9e lorsqu'il combat de face.`,
      `Bouclier Temp\xEAte : en d\xE9fense de face contre un assaut Xenos, le Genestealer lance ${RULES.dice.stealerMeleeDice - 1}D6 au lieu de ${RULES.dice.stealerMeleeDice}D6.`,
      `Sp\xE9cialisation pure : aucune arme de tir ni \xC9tat d'Alerte.`
    ],
    advantages: [
      "R\xE9sistance d\xE9fensive exceptionnelle pour tenir seul un point d\u2019\xE9tranglement.",
      "Compl\xE8te id\xE9alement un tir d\u2019Alerte en bloquant les perc\xE9es ennemies."
    ]
  },
  LIBRARIAN: {
    id: "LIBRARIAN",
    roleLabel: "Archiviste",
    weaponLabel: LOADOUTS.LIBRARIAN.weapon,
    shortLabel: "Archiviste",
    icon: "\u{1F52E}",
    accentClass: "border-purple-400/70 text-purple-200",
    mechanicSummary: `${RULES.librarianPsi} Psi (Prescience, Barri\xE8re, Temp\xEAte) \xB7 Hache de Force (+1)`,
    mechanics: [
      `Pouvoirs Psi (1/tour, 0 PA, ${RULES.librarianPsi} Psi) : Prescience (${RULES.psi.prescience} Psi : +1 PC), Barri\xE8re (${RULES.psi.barrier} Psi, port\xE9e ${RULES.psi.barrierRange}), Temp\xEAte (${RULES.psi.storm} Psi, port\xE9e ${RULES.psi.stormRange} : 2+ cible / 4+ section).`,
      `Hache de Force : +1 de face et convertit automatiquement une d\xE9faite frontale en victoire en d\xE9pensant jusqu'\xE0 ${RULES.forceAxeAutoMax} Psi.`,
      `Dispose \xE9galement d'un Fulgurant standard et de l'\xC9tat d'Alerte.`
    ],
    advantages: [
      "Contr\xF4le tactique sans \xE9quivalent : frappe derri\xE8re les portes/murs via Temp\xEAte et cr\xE9e des barri\xE8res infranchissables.",
      "S\xE9curise ses duels au contact et r\xE9g\xE9n\xE8re des Points de Commandement."
    ]
  }
};

// src/game/unlocks.ts
var ROLE_UNLOCK_SCHEDULE = [
  {
    loadoutId: "STORM_BOLTER",
    minLevelsCompleted: 0,
    shortRequirement: "D\xE9part"
  },
  {
    loadoutId: "SERGEANT_SWORD",
    minLevelsCompleted: 0,
    shortRequirement: "D\xE9part"
  },
  {
    loadoutId: "HEAVY_FLAMER",
    minLevelsCompleted: 1,
    altTutorialId: "tuto4",
    shortRequirement: "Tuto IV ou 1 niv."
  },
  {
    loadoutId: "CHAINFIST",
    minLevelsCompleted: 2,
    shortRequirement: "2 niv."
  },
  {
    loadoutId: "ASSAULT_CANNON",
    minLevelsCompleted: 3,
    shortRequirement: "3 niv."
  },
  {
    loadoutId: "LIGHTNING_CLAWS",
    minLevelsCompleted: 5,
    shortRequirement: "5 niv."
  },
  {
    loadoutId: "THUNDER_HAMMER",
    minLevelsCompleted: 7,
    shortRequirement: "7 niv."
  },
  {
    loadoutId: "LIBRARIAN",
    minLevelsCompleted: 9,
    shortRequirement: "9 niv."
  }
];
var RULE_BY_LOADOUT = Object.fromEntries(
  ROLE_UNLOCK_SCHEDULE.map((r) => [r.loadoutId, r])
);
function toPurchasedSet(purchasedLoadouts) {
  if (!purchasedLoadouts) return null;
  return purchasedLoadouts instanceof Set ? purchasedLoadouts : new Set(purchasedLoadouts);
}
function isLoadoutUnlocked(loadoutId, progression, purchasedLoadouts) {
  const rule = RULE_BY_LOADOUT[loadoutId];
  if (!rule) return true;
  if (rule.minLevelsCompleted <= 0) return true;
  const purchased = toPurchasedSet(purchasedLoadouts);
  if (purchased == null ? void 0 : purchased.has(loadoutId)) {
    return true;
  }
  if (rule.altTutorialId && Boolean(progression.completed[getTutorialProgressKey(rule.altTutorialId)])) {
    return true;
  }
  return getCompletedLevelsCount(progression) >= rule.minLevelsCompleted;
}

// src/game/shop.ts
var ECONOMY_SCHEMA_VERSION = 1;
var CURRENCY_SYMBOL = "\u269C";
var SHOP_CHAPTER_PRESETS = [
  {
    id: "sanguinary-gold",
    name: "Garde Sanguinienne",
    subtitle: "Armure d\u2019or d\u2019\xE9lite",
    swatch: "#d97706",
    accent: "#fef08a",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#d97706",
        casque: "#f59e0b",
        epauliereDroite: "#d97706",
        bordureEpauliereDroite: "#7f1d1d",
        epauliereGauche: "#d97706",
        bordureEpauliereGauche: "#fef08a",
        brasDroit: "#d97706",
        brasGauche: "#b45309",
        jambeDroite: "#b45309",
        jambeGauche: "#d97706",
        armeDroite: "#7f1d1d",
        armeDroiteMetal: "#94a3b8",
        armeGauche: "#d97706",
        armeGaucheDoigts: "#fbbf24",
        armeGaucheEnergie: "#60a5fa",
        yeux: "#ef4444",
        yeuxReflet: "#fecaca",
        ornements: "#fef08a",
        contours: "#2a1804"
      })
    )
  },
  {
    id: "death-company",
    name: "Compagnie de la Mort",
    subtitle: "Noir & croix \xE9carlates",
    swatch: "#111827",
    accent: "#dc2626",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#111827",
        casque: "#1f2937",
        epauliereDroite: "#111827",
        bordureEpauliereDroite: "#dc2626",
        epauliereGauche: "#111827",
        bordureEpauliereGauche: "#dc2626",
        brasDroit: "#111827",
        brasGauche: "#111827",
        jambeDroite: "#090d16",
        jambeGauche: "#111827",
        armeDroite: "#991b1b",
        armeDroiteMetal: "#64748b",
        armeGauche: "#111827",
        armeGaucheDoigts: "#dc2626",
        armeGaucheEnergie: "#f87171",
        yeux: "#ef4444",
        yeuxReflet: "#fee2e2",
        ornements: "#e2e8f0",
        contours: "#020617"
      })
    )
  },
  {
    id: "legion-damned",
    name: "L\xE9gion des Damn\xE9s",
    subtitle: "Spectre d\u2019obsidienne & feu",
    swatch: "#0f172a",
    accent: "#f97316",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#0f172a",
        casque: "#e2e8f0",
        epauliereDroite: "#0f172a",
        bordureEpauliereDroite: "#f97316",
        epauliereGauche: "#0f172a",
        bordureEpauliereGauche: "#f97316",
        brasDroit: "#0f172a",
        brasGauche: "#0f172a",
        jambeDroite: "#020617",
        jambeGauche: "#0f172a",
        armeDroite: "#334155",
        armeDroiteMetal: "#94a3b8",
        armeGauche: "#0f172a",
        armeGaucheDoigts: "#f97316",
        armeGaucheEnergie: "#fb923c",
        yeux: "#f97316",
        yeuxReflet: "#fed7aa",
        ornements: "#f8fafc",
        contours: "#020617"
      })
    )
  },
  {
    id: "custodes-auramite",
    name: "Auramite Imp\xE9riale",
    subtitle: "Or imp\xE9rial & pourpre",
    swatch: "#ca8a04",
    accent: "#9333ea",
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: "#ca8a04",
        casque: "#eab308",
        epauliereDroite: "#ca8a04",
        bordureEpauliereDroite: "#7e22ce",
        epauliereGauche: "#ca8a04",
        bordureEpauliereGauche: "#f8fafc",
        brasDroit: "#ca8a04",
        brasGauche: "#ca8a04",
        jambeDroite: "#a16207",
        jambeGauche: "#ca8a04",
        armeDroite: "#6b21a8",
        armeDroiteMetal: "#cbd5e1",
        armeGauche: "#ca8a04",
        armeGaucheDoigts: "#fde047",
        armeGaucheEnergie: "#38bdf8",
        yeux: "#22d3ee",
        yeuxReflet: "#cffafe",
        ornements: "#f8fafc",
        contours: "#1c1917"
      })
    )
  }
];
var WEAPON_FINISHES = [
  {
    id: "bolter-or",
    name: "Dorure Relique",
    subtitle: "Capot dor\xE9 & acier poli",
    swatch: "#eab308",
    accent: "#fde68a",
    weaponSlots: {
      armeDroite: "#ca8a04",
      armeDroiteMetal: "#94a3b8",
      armeGauche: "#ca8a04",
      armeGaucheDoigts: "#facc15",
      armeGaucheEnergie: "#38bdf8"
    }
  },
  {
    id: "plasma-emeraude",
    name: "Champ \xC9meraude",
    subtitle: "Arc \xE9nerg\xE9tique vert auspex",
    swatch: "#10b981",
    accent: "#a7f3d0",
    weaponSlots: {
      armeDroite: "#1e293b",
      armeDroiteMetal: "#64748b",
      armeGauche: "#065f46",
      armeGaucheDoigts: "#10b981",
      armeGaucheEnergie: "#34d399"
    }
  },
  {
    id: "pyro-forge",
    name: "Forge Pyroclaste",
    subtitle: "Bronze volcanique & braises",
    swatch: "#ea580c",
    accent: "#fed7aa",
    weaponSlots: {
      armeDroite: "#7c2d12",
      armeDroiteMetal: "#475569",
      armeGauche: "#9a3412",
      armeGaucheDoigts: "#f97316",
      armeGaucheEnergie: "#fbbf24"
    }
  },
  {
    id: "warp-amethyste",
    name: "Relique Warp",
    subtitle: "\xC9nergie psychique am\xE9thyste",
    swatch: "#9333ea",
    accent: "#e9d5ff",
    weaponSlots: {
      armeDroite: "#3b0764",
      armeDroiteMetal: "#94a3b8",
      armeGauche: "#581c87",
      armeGaucheDoigts: "#a855f7",
      armeGaucheEnergie: "#e879f9"
    }
  }
];
var WEAPON_FINISH_BY_ID = Object.fromEntries(
  WEAPON_FINISHES.map((w) => [w.id, w])
);
var SHOP_CHAPTER_BY_ID = Object.fromEntries(
  SHOP_CHAPTER_PRESETS.map((c) => [c.id, c])
);
var SHOP_CATALOG = [
  // Rôles (déblocage anticipé cohérent avec unlocks.ts — aucun avantage pay-to-win)
  {
    id: "role:HEAVY_FLAMER",
    category: "roles",
    name: LOADOUT_CATALOG.HEAVY_FLAMER.roleLabel,
    subtitle: LOADOUT_CATALOG.HEAVY_FLAMER.weaponLabel,
    description: "Purge de zone \xE0 courte port\xE9e (6 charges, tue sur 2+). D\xE9blocable aussi au Tuto IV ou apr\xE8s 1 niveau.",
    price: 75,
    icon: LOADOUT_CATALOG.HEAVY_FLAMER.icon,
    requiredLevels: 0,
    loadoutId: "HEAVY_FLAMER"
  },
  {
    id: "role:CHAINFIST",
    category: "roles",
    name: LOADOUT_CATALOG.CHAINFIST.roleLabel,
    subtitle: LOADOUT_CATALOG.CHAINFIST.weaponLabel,
    description: "Br\xE8che automatique des portes blind\xE9es en 1 PA tout en conservant le Fulgurant.",
    price: 110,
    icon: LOADOUT_CATALOG.CHAINFIST.icon,
    requiredLevels: 0,
    loadoutId: "CHAINFIST"
  },
  {
    id: "role:ASSAULT_CANNON",
    category: "roles",
    name: LOADOUT_CATALOG.ASSAULT_CANNON.roleLabel,
    subtitle: LOADOUT_CATALOG.ASSAULT_CANNON.weaponLabel,
    description: "Rafale 3D6 sur 5+ avec Alerte sans enrayage et 1 rechargement tactique.",
    price: 150,
    icon: LOADOUT_CATALOG.ASSAULT_CANNON.icon,
    requiredLevels: 1,
    loadoutId: "ASSAULT_CANNON"
  },
  {
    id: "role:LIGHTNING_CLAWS",
    category: "roles",
    name: LOADOUT_CATALOG.LIGHTNING_CLAWS.roleLabel,
    subtitle: LOADOUT_CATALOG.LIGHTNING_CLAWS.weaponLabel,
    description: "Duelliste pur : 2D6 au corps-\xE0-corps de face (+1) pour verrouiller les goulets.",
    price: 200,
    icon: LOADOUT_CATALOG.LIGHTNING_CLAWS.icon,
    requiredLevels: 2,
    loadoutId: "LIGHTNING_CLAWS"
  },
  {
    id: "role:THUNDER_HAMMER",
    category: "roles",
    name: LOADOUT_CATALOG.THUNDER_HAMMER.roleLabel,
    subtitle: LOADOUT_CATALOG.THUNDER_HAMMER.weaponLabel,
    description: "+1 en m\xEAl\xE9e de face et Bouclier Temp\xEAte (-1 d\xE9 ennemi en d\xE9fense).",
    price: 260,
    icon: LOADOUT_CATALOG.THUNDER_HAMMER.icon,
    requiredLevels: 3,
    loadoutId: "THUNDER_HAMMER"
  },
  {
    id: "role:LIBRARIAN",
    category: "roles",
    name: LOADOUT_CATALOG.LIBRARIAN.roleLabel,
    subtitle: LOADOUT_CATALOG.LIBRARIAN.weaponLabel,
    description: "Ma\xEEtrise des pouvoirs Psi (Prescience, Barri\xE8re, Temp\xEAte) et Hache de Force.",
    price: 340,
    icon: LOADOUT_CATALOG.LIBRARIAN.icon,
    requiredLevels: 4,
    loadoutId: "LIBRARIAN"
  },
  // Armes (finitions cosmétiques SVG, zéro bonus statistique)
  {
    id: "weapon:bolter-or",
    category: "armes",
    name: WEAPON_FINISH_BY_ID["bolter-or"].name,
    subtitle: WEAPON_FINISH_BY_ID["bolter-or"].subtitle,
    description: "Finition cosm\xE9tique or & acier poli appliqu\xE9e aux armes droite et gauche.",
    price: 60,
    icon: "\u2728",
    requiredLevels: 0,
    weaponFinish: WEAPON_FINISH_BY_ID["bolter-or"]
  },
  {
    id: "weapon:plasma-emeraude",
    category: "armes",
    name: WEAPON_FINISH_BY_ID["plasma-emeraude"].name,
    subtitle: WEAPON_FINISH_BY_ID["plasma-emeraude"].subtitle,
    description: "Lame et champ \xE9nerg\xE9tique teint\xE9s vert auspex sur vos Terminators.",
    price: 90,
    icon: "\u{1F49A}",
    requiredLevels: 1,
    weaponFinish: WEAPON_FINISH_BY_ID["plasma-emeraude"]
  },
  {
    id: "weapon:pyro-forge",
    category: "armes",
    name: WEAPON_FINISH_BY_ID["pyro-forge"].name,
    subtitle: WEAPON_FINISH_BY_ID["pyro-forge"].subtitle,
    description: "Patine bronze volcanique et champ incandescent (cosm\xE9tique uniquement).",
    price: 120,
    icon: "\u{1F525}",
    requiredLoadout: "HEAVY_FLAMER",
    weaponFinish: WEAPON_FINISH_BY_ID["pyro-forge"]
  },
  {
    id: "weapon:warp-amethyste",
    category: "armes",
    name: WEAPON_FINISH_BY_ID["warp-amethyste"].name,
    subtitle: WEAPON_FINISH_BY_ID["warp-amethyste"].subtitle,
    description: "Gravures am\xE9thyste & champ psychique violet pour vos reliques (cosm\xE9tique).",
    price: 160,
    icon: "\u{1F52E}",
    requiredLoadout: "LIBRARIAN",
    weaponFinish: WEAPON_FINISH_BY_ID["warp-amethyste"]
  },
  // Apparences (4 Chapitres exclusifs en plus des 10 Chapitres gratuits)
  {
    id: "skin:sanguinary-gold",
    category: "apparences",
    name: SHOP_CHAPTER_BY_ID["sanguinary-gold"].name,
    subtitle: SHOP_CHAPTER_BY_ID["sanguinary-gold"].subtitle,
    description: "Livr\xE9e d\u2019or des v\xE9t\xE9rans d\u2019\xE9lite Blood Angels utilisable dans l\u2019\xE9diteur.",
    price: 80,
    icon: "\u{1F6E1}\uFE0F",
    requiredLevels: 0,
    chapterPreset: SHOP_CHAPTER_BY_ID["sanguinary-gold"]
  },
  {
    id: "skin:death-company",
    category: "apparences",
    name: SHOP_CHAPTER_BY_ID["death-company"].name,
    subtitle: SHOP_CHAPTER_BY_ID["death-company"].subtitle,
    description: "Armure noire c\xE9r\xE9monielle marqu\xE9e de rouge sang pour l\u2019assaut.",
    price: 110,
    icon: "\u2694\uFE0F",
    requiredLevels: 1,
    chapterPreset: SHOP_CHAPTER_BY_ID["death-company"]
  },
  {
    id: "skin:legion-damned",
    category: "apparences",
    name: SHOP_CHAPTER_BY_ID["legion-damned"].name,
    subtitle: SHOP_CHAPTER_BY_ID["legion-damned"].subtitle,
    description: "Armure noire spectrale, casque osseux et ornements incandescents.",
    price: 150,
    icon: "\u{1F480}",
    requiredLevels: 3,
    chapterPreset: SHOP_CHAPTER_BY_ID["legion-damned"]
  },
  {
    id: "skin:custodes-auramite",
    category: "apparences",
    name: SHOP_CHAPTER_BY_ID["custodes-auramite"].name,
    subtitle: SHOP_CHAPTER_BY_ID["custodes-auramite"].subtitle,
    description: "Livr\xE9e d\u2019auramite imp\xE9riale r\xE9serv\xE9e aux capitaines aguerris.",
    price: 220,
    icon: "\u{1F451}",
    requiredLevels: 5,
    chapterPreset: SHOP_CHAPTER_BY_ID["custodes-auramite"]
  }
];
var ITEM_BY_ID = Object.fromEntries(
  SHOP_CATALOG.map((item) => [item.id, item])
);
function getShopItemById(id) {
  var _a;
  return (_a = ITEM_BY_ID[id]) != null ? _a : null;
}
function calculateMissionReward(params) {
  var _a;
  if (params.isTutorial) {
    const base2 = params.isFirstClear ? 25 : 5;
    return {
      base: base2,
      intactBonus: 0,
      killsBonus: 0,
      total: base2,
      isFirstClear: params.isFirstClear
    };
  }
  let firstBase = 60;
  if (params.isProcedural) {
    const tier = Math.max(1, Math.min(5, Math.floor((_a = params.tier) != null ? _a : 1)));
    firstBase = 40 + tier * 15;
  }
  const base = params.isFirstClear ? firstBase : Math.round(firstBase * 0.35);
  const squadTotal = Math.max(1, Math.floor(params.squadTotal));
  const marinesAlive = Math.max(0, Math.min(squadTotal, Math.floor(params.marinesAlive)));
  const intactBonus = marinesAlive === squadTotal ? 15 : 0;
  const kills = Math.max(0, Math.floor(params.kills));
  const killsBonus = Math.min(30, kills * 2);
  return {
    base,
    intactBonus,
    killsBonus,
    total: base + intactBonus + killsBonus,
    isFirstClear: params.isFirstClear
  };
}
function getPurchasedLoadoutIds(economy) {
  const result = [];
  for (const id of economy.purchasedIds) {
    const item = ITEM_BY_ID[id];
    if (item == null ? void 0 : item.loadoutId) {
      result.push(item.loadoutId);
    }
  }
  return result;
}
function getShopItemState(item, economy, progression) {
  const purchasedSet = new Set(economy.purchasedIds);
  const purchasedLoadouts = getPurchasedLoadoutIds(economy);
  if (purchasedSet.has(item.id)) {
    return {
      status: "owned",
      ownedViaProgression: false,
      canBuy: false,
      reason: "D\xE9j\xE0 poss\xE9d\xE9 dans votre arsenal."
    };
  }
  if (item.loadoutId && isLoadoutUnlocked(item.loadoutId, progression)) {
    return {
      status: "owned",
      ownedViaProgression: true,
      canBuy: false,
      reason: "D\xE9j\xE0 d\xE9bloqu\xE9 gr\xE2ce \xE0 vos victoires en mission."
    };
  }
  const completedLevels = getCompletedLevelsCount(progression);
  if (item.requiredLevels !== void 0 && completedLevels < item.requiredLevels) {
    return {
      status: "locked",
      ownedViaProgression: false,
      canBuy: false,
      reason: `Pr\xE9requis : ${item.requiredLevels} mission${item.requiredLevels > 1 ? "s" : ""} r\xE9ussie${item.requiredLevels > 1 ? "s" : ""} (${completedLevels}/${item.requiredLevels}).`
    };
  }
  if (item.requiredLoadout && !isLoadoutUnlocked(item.requiredLoadout, progression, purchasedLoadouts)) {
    const reqMeta = LOADOUT_CATALOG[item.requiredLoadout];
    return {
      status: "locked",
      ownedViaProgression: false,
      canBuy: false,
      reason: `Pr\xE9requis : d\xE9bloquer le r\xF4le ${reqMeta.roleLabel} (${reqMeta.weaponLabel}).`
    };
  }
  if (economy.balance < item.price) {
    const missing = item.price - economy.balance;
    return {
      status: "insufficient_funds",
      ownedViaProgression: false,
      canBuy: false,
      reason: `Solde insuffisant : il manque ${missing} ${CURRENCY_SYMBOL} (${economy.balance}/${item.price}).`
    };
  }
  return {
    status: "available",
    ownedViaProgression: false,
    canBuy: true,
    reason: `Disponible pour ${item.price} ${CURRENCY_SYMBOL}.`
  };
}
function purchaseShopItem(economy, itemId, progression) {
  const item = getShopItemById(itemId);
  if (!item) {
    return {
      ok: false,
      economy,
      item: null,
      errorCode: "UNKNOWN_ITEM",
      message: "Article introuvable dans le catalogue."
    };
  }
  const evaluation = getShopItemState(item, economy, progression);
  if (evaluation.status === "owned") {
    return {
      ok: false,
      economy,
      item,
      errorCode: "ALREADY_OWNED",
      message: evaluation.reason
    };
  }
  if (evaluation.status === "locked") {
    return {
      ok: false,
      economy,
      item,
      errorCode: "PREREQUISITE_MISSING",
      message: evaluation.reason
    };
  }
  if (evaluation.status === "insufficient_funds") {
    return {
      ok: false,
      economy,
      item,
      errorCode: "INSUFFICIENT_FUNDS",
      message: evaluation.reason
    };
  }
  const nextEconomy = __spreadProps(__spreadValues({}, economy), {
    balance: economy.balance - item.price,
    purchasedIds: [...economy.purchasedIds, item.id]
  });
  return {
    ok: true,
    economy: nextEconomy,
    item,
    message: `${item.name} acquis pour ${item.price} ${CURRENCY_SYMBOL}.`
  };
}

// src/game/tutorial.ts
var TUTORIAL_MISSIONS = [
  {
    id: "tuto1",
    code: "TUTO I",
    title: "Man\u0153uvres & Commandement",
    shortObj: "Rejoindre l'Objectif",
    desc: "Chapitre 1/4 (sans ennemi) : apprenez \xE0 d\xE9placer un Terminator (4 PA/tour), ouvrir les portes blind\xE9es, pivoter dans les angles et convertir vos Points de Commandement en PA suppl\xE9mentaires.",
    winType: "REACH_EXIT",
    winTarget: 1,
    catPos: null,
    isTutorial: true,
    tutorialStep: 1,
    purgeRoomCenter: { x: 9, y: 4 },
    squad: { L: "SERGEANT_SWORD" },
    balance: {
      difficultyBudget: 10,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 0,
      reinforceRampTurn: 99,
      maxBlipSize: 1,
      maxActiveStealers: 0,
      minSpawnDistance: 6
    },
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 4, 4, 1, 1, 1, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 3, 3, 3, 0],
      [0, 0, 0, 0, 0, 0, 1, 1, 3, 3, 3, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    ],
    doors: [
      [3, 1, 4, 1],
      [7, 4, 8, 4]
    ],
    marines: [{ x: 2, y: 1, dir: 1 }],
    initialBlips: []
  },
  {
    id: "tuto2",
    code: "TUTO II",
    title: "Auspex, Tir Soutenu & M\xEAl\xE9e",
    shortObj: "\xC9liminer 2 Xenos",
    desc: "Chapitre 2/4 : r\xE9v\xE9lez un \xE9cho radar (Blip) en ouvrant une porte, profitez du Tir Soutenu (5+ au lieu de 6+ sur la m\xEAme cible) et g\xE9rez l'ordre d'activation de 2 Terminators.",
    winType: "KILL_COUNT",
    winTarget: 2,
    catPos: null,
    isTutorial: true,
    tutorialStep: 2,
    squad: { L: "SERGEANT_SWORD", Z: "STORM_BOLTER" },
    balance: {
      difficultyBudget: 15,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 0,
      reinforceRampTurn: 99,
      maxBlipSize: 1,
      maxActiveStealers: 4,
      minSpawnDistance: 6
    },
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0],
      [0, 4, 4, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0],
      [0, 4, 4, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    ],
    doors: [[2, 3, 3, 3]],
    marines: [
      { x: 2, y: 3, dir: 1 },
      { x: 1, y: 3, dir: 1 }
    ],
    initialBlips: [
      { x: 8, y: 3 },
      { x: 10, y: 1 }
    ]
  },
  {
    id: "tuto3",
    code: "TUTO III",
    title: "\xC9tat d'Alerte & R\xE9actions",
    shortObj: "\xC9liminer 3 Xenos",
    desc: "Chapitre 3/4 : verrouillez une salle de tir crois\xE9 en \xC9tat d'Alerte (Overwatch, 2 PA), g\xE9rez les fen\xEAtres de R\xE9action pendant le tour Xenos et d\xE9senrayez un Fulgurant bloqu\xE9.",
    winType: "KILL_COUNT",
    winTarget: 3,
    catPos: null,
    isTutorial: true,
    tutorialStep: 3,
    squad: { L: "SERGEANT_SWORD", Z: "STORM_BOLTER" },
    balance: {
      difficultyBudget: 20,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 1,
      reinforceRampTurn: 99,
      maxBlipSize: 2,
      maxActiveStealers: 5,
      minSpawnDistance: 7
    },
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 5, 0],
      [0, 4, 4, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0],
      [0, 4, 4, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    ],
    doors: [],
    marines: [
      { x: 3, y: 3, dir: 1 },
      { x: 3, y: 2, dir: 1 }
    ],
    initialBlips: [
      { x: 10, y: 1 },
      { x: 11, y: 5 }
    ]
  },
  {
    id: "tuto4",
    code: "TUTO IV",
    title: "Sp\xE9cialistes : Br\xE8che & Flamme",
    shortObj: "Purger la Salle (Flamme)",
    desc: "Chapitre 4/4 : pulv\xE9risez une cloison blind\xE9e au Poing Tron\xE7onneur, escortez Fr\xE8re Zael (Lance-Flammes Lourd) et embrasez la Salle de Contr\xF4le pour d\xE9bloquer d\xE9finitivement le r\xF4le Sp\xE9cialiste Flamme !",
    winType: "PURGE_ROOM",
    winTarget: 1,
    catPos: null,
    isTutorial: true,
    tutorialStep: 4,
    purgeRoomCenter: { x: 10, y: 3 },
    squad: {
      L: "SERGEANT_SWORD",
      Z: "HEAVY_FLAMER",
      G: "CHAINFIST"
    },
    balance: {
      difficultyBudget: 22,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 0,
      reinforceRampTurn: 99,
      maxBlipSize: 2,
      maxActiveStealers: 4,
      minSpawnDistance: 6
    },
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0],
      [0, 4, 4, 0, 0, 1, 1, 1, 0, 3, 3, 3, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 3, 3, 3, 0],
      [0, 4, 4, 0, 0, 1, 1, 1, 0, 3, 3, 3, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    ],
    doors: [
      [2, 3, 3, 3],
      [8, 3, 9, 3]
    ],
    marines: [
      { x: 2, y: 2, dir: 1 },
      // L : Sgt. Lorenzo
      { x: 1, y: 3, dir: 1 },
      // Z : Frère Zael (Lance-Flammes)
      { x: 2, y: 3, dir: 1 }
      // G : Frère Goriel (Poing Tronçonneur devant la porte)
    ],
    initialBlips: [{ x: 7, y: 1 }]
  }
];

// src/economy/rules.ts
var ECONOMY_LIMITS = {
  /** Durée de validité d'un jeton de mission (tolère une coupure réseau en fin de partie). */
  runTtlMs: 3 * 60 * 60 * 1e3,
  /** Durée minimale plausible d'une victoire, par type de mission. */
  minRunMs: {
    /** Tutoriel court sans ennemi (Tuto I). */
    tutorialShort: 1e4,
    /** Tutoriels de combat (Tuto II à IV). */
    tutorial: 2e4,
    /** Missions classiques (I à IV). */
    classic: 45e3,
    /** Missions procédurales par palier (tier 1..5). */
    proceduralByTier: [35e3, 45e3, 55e3, 65e3, 75e3]
  },
  /** Victoires récompensées max par heure glissante et par joueur. */
  maxRewardedRunsPerHour: 12,
  /** Missions procédurales récompensées : jusqu'à max(base, plus haute validée + marge). */
  procBaseCount: 10,
  procSlack: 5,
  procMaxNumber: 1e5,
  /** Bornes globales des valeurs de fin de partie (affinnées par mission dans `missionOutcomeBounds`). */
  maxKills: 60,
  maxSquad: 5,
  maxTurns: 150,
  /** Plafond de l'import unique de l'ancienne économie locale (< moitié du catalogue, hors rôles). */
  legacyImportCap: 500
};
var TUTORIAL_BY_ID = new Map(TUTORIAL_MISSIONS.map((m) => [m.id, m]));
var CLASSIC_BY_ID = new Map(MISSIONS.map((m) => [m.id, m]));
function parseMissionKey(raw) {
  if (typeof raw !== "string" || raw.length > 64) return null;
  const sep = raw.indexOf(":");
  if (sep <= 0) return null;
  const prefix = raw.slice(0, sep);
  const rest = raw.slice(sep + 1);
  if (prefix === "tuto") {
    return TUTORIAL_BY_ID.has(rest) ? { key: raw, kind: "tutorial", tier: 1 } : null;
  }
  if (prefix === "classic") {
    return CLASSIC_BY_ID.has(rest) ? { key: raw, kind: "classic", tier: 1 } : null;
  }
  if (prefix === "proc") {
    if (!/^[1-9][0-9]{0,5}$/.test(rest)) return null;
    const n = Number(rest);
    if (n > ECONOMY_LIMITS.procMaxNumber) return null;
    return {
      key: raw,
      kind: "procedural",
      missionNumber: n,
      tier: computeDifficultyProfile(n).tier
    };
  }
  return null;
}
function progressionFromKeys(keys) {
  const completed = {};
  for (const key of keys) {
    completed[key] = {
      missionKey: key,
      bestTurns: 1,
      bestKills: 0,
      bestMarinesAlive: 0,
      completions: 1,
      lastCompletedAt: "1970-01-01T00:00:00.000Z"
    };
  }
  return { version: PROGRESSION_SCHEMA_VERSION, completed };
}
function checkMissionEligibility(mission, validatedKeys) {
  var _a;
  if (mission.kind !== "procedural") return { ok: true };
  let highest = 0;
  for (const key of validatedKeys) {
    if (!key.startsWith("proc:")) continue;
    const n = Number(key.slice(5));
    if (Number.isFinite(n) && n > highest) highest = n;
  }
  const limit = Math.max(ECONOMY_LIMITS.procBaseCount, highest + ECONOMY_LIMITS.procSlack);
  if (((_a = mission.missionNumber) != null ? _a : 0) > limit) {
    return {
      ok: false,
      reason: `Secteur ${mission.missionNumber} hors de port\xE9e de votre progression valid\xE9e (max ${limit}).`
    };
  }
  return { ok: true };
}
function minRunDurationMs(mission) {
  var _a, _b, _c, _d;
  if (mission.kind === "tutorial") {
    const def = TUTORIAL_BY_ID.get(mission.key.slice(5));
    const hasNoEnemies = def !== void 0 && def.initialBlips.length === 0 && ((_b = (_a = def.balance) == null ? void 0 : _a.maxActiveStealers) != null ? _b : 0) === 0 && ((_d = (_c = def.balance) == null ? void 0 : _c.reinforcePerTurn) != null ? _d : 0) === 0;
    return hasNoEnemies ? ECONOMY_LIMITS.minRunMs.tutorialShort : ECONOMY_LIMITS.minRunMs.tutorial;
  }
  if (mission.kind === "classic") {
    return ECONOMY_LIMITS.minRunMs.classic;
  }
  const byTier = ECONOMY_LIMITS.minRunMs.proceduralByTier;
  const idx = Math.max(0, Math.min(byTier.length - 1, Math.floor(mission.tier) - 1));
  return byTier[idx];
}
function missionOutcomeBounds(mission) {
  var _a, _b, _c, _d, _e, _f, _g;
  if (mission.kind === "tutorial") {
    const def = TUTORIAL_BY_ID.get(mission.key.slice(5));
    if (!def) {
      return {
        maxKills: ECONOMY_LIMITS.maxKills,
        maxSquad: ECONOMY_LIMITS.maxSquad,
        maxTurns: 60
      };
    }
    const maxSquad = Math.min(ECONOMY_LIMITS.maxSquad, Math.max(1, def.marines.length));
    const reinforce = (_b = (_a = def.balance) == null ? void 0 : _a.reinforcePerTurn) != null ? _b : 0;
    const maxActive = (_d = (_c = def.balance) == null ? void 0 : _c.maxActiveStealers) != null ? _d : 0;
    const maxBlipSize = (_f = (_e = def.balance) == null ? void 0 : _e.maxBlipSize) != null ? _f : 3;
    let maxKills;
    if (def.initialBlips.length === 0 && reinforce === 0 && maxActive === 0) {
      maxKills = 0;
    } else if (def.winType === "KILL_COUNT") {
      maxKills = def.winTarget + 3;
    } else {
      maxKills = def.initialBlips.length * maxBlipSize + reinforce * 6 + 2;
    }
    return {
      maxKills: Math.min(ECONOMY_LIMITS.maxKills, maxKills),
      maxSquad,
      maxTurns: 60
    };
  }
  if (mission.kind === "classic") {
    const def = CLASSIC_BY_ID.get(mission.key.slice(8));
    if (!def) {
      return {
        maxKills: ECONOMY_LIMITS.maxKills,
        maxSquad: ECONOMY_LIMITS.maxSquad,
        maxTurns: 120
      };
    }
    const maxSquad = Math.min(ECONOMY_LIMITS.maxSquad, Math.max(1, def.marines.length));
    let maxKills;
    if (def.winType === "KILL_COUNT") {
      maxKills = def.winTarget + 5;
    } else if (def.winType === "SURVIVE_TURNS") {
      maxKills = def.initialBlips.length * 3 + def.winTarget * 4 + (def.broodlord ? 1 : 0) + 5;
    } else {
      maxKills = def.initialBlips.length * 3 + 24;
    }
    const maxTurns = def.winType === "SURVIVE_TURNS" ? def.winTarget + 4 : 120;
    return {
      maxKills: Math.min(ECONOMY_LIMITS.maxKills, maxKills),
      maxSquad,
      maxTurns: Math.min(ECONOMY_LIMITS.maxTurns, maxTurns)
    };
  }
  const profile = computeDifficultyProfile((_g = mission.missionNumber) != null ? _g : 1);
  const plausibleEnemies = profile.initialBlipCount * profile.maxBlipSize + profile.maxActiveStealers + profile.reinforcePerTurn * 6 + 4;
  return {
    maxKills: Math.min(ECONOMY_LIMITS.maxKills, plausibleEnemies),
    maxSquad: ECONOMY_LIMITS.maxSquad,
    maxTurns: ECONOMY_LIMITS.maxTurns
  };
}
function clampInt(v, min, max) {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : min;
  return Math.max(min, Math.min(max, n));
}
function sanitizeOutcome(raw, mission) {
  const o = raw && typeof raw === "object" ? raw : {};
  const bounds = mission ? missionOutcomeBounds(mission) : {
    maxKills: ECONOMY_LIMITS.maxKills,
    maxSquad: ECONOMY_LIMITS.maxSquad,
    maxTurns: ECONOMY_LIMITS.maxTurns
  };
  const squadTotal = clampInt(o.squadTotal, 1, bounds.maxSquad);
  return {
    kills: clampInt(o.kills, 0, bounds.maxKills),
    marinesAlive: clampInt(o.marinesAlive, 0, squadTotal),
    squadTotal,
    turns: clampInt(o.turns, 1, bounds.maxTurns)
  };
}
function computeServerReward(mission, isFirstClear, rawOutcome) {
  const outcome = sanitizeOutcome(rawOutcome, mission);
  return calculateMissionReward({
    isTutorial: mission.kind === "tutorial",
    isProcedural: mission.kind === "procedural",
    tier: mission.tier,
    isFirstClear,
    kills: outcome.kills,
    marinesAlive: outcome.marinesAlive,
    squadTotal: outcome.squadTotal
  });
}
function evaluatePurchase(itemId, balance, ownedIds, validatedKeys) {
  var _a, _b;
  const id = typeof itemId === "string" ? itemId : "";
  const economy = {
    version: ECONOMY_SCHEMA_VERSION,
    balance,
    totalEarned: balance,
    purchasedIds: ownedIds.filter((x) => getShopItemById(x) !== null)
  };
  const res = purchaseShopItem(economy, id, progressionFromKeys(validatedKeys));
  return {
    ok: res.ok,
    item: res.item,
    price: (_b = (_a = res.item) == null ? void 0 : _a.price) != null ? _b : 0,
    errorCode: res.errorCode,
    message: res.message
  };
}
var COSMETIC_POOL = SHOP_CATALOG.filter((i) => i.category !== "roles").map((i) => i.id);
var BOOSTERS = [
  {
    id: "reliquaire",
    name: "Reliquaire du Chapitre",
    description: "Contient une finition d\u2019arme ou une livr\xE9e de Chapitre au hasard. Les plus pr\xE9cieuses sont les plus rares ; un doublon est converti en Sceaux.",
    icon: "\u{1F381}",
    price: 90,
    pool: COSMETIC_POOL,
    duplicateRefundRate: 0.5
  }
];
function getBoosterById(id) {
  var _a;
  return (_a = BOOSTERS.find((b) => b.id === id)) != null ? _a : null;
}
function boosterWeights(booster, validatedKeys, ownedIds = []) {
  const progression = validatedKeys ? progressionFromKeys(validatedKeys) : null;
  const probeEconomy = progression ? {
    version: ECONOMY_SCHEMA_VERSION,
    balance: Number.MAX_SAFE_INTEGER,
    totalEarned: Number.MAX_SAFE_INTEGER,
    purchasedIds: ownedIds.filter((x) => getShopItemById(x) !== null)
  } : null;
  const eligible = booster.pool.map((itemId) => getShopItemById(itemId)).filter((item) => {
    if (!item) return false;
    if (!progression || !probeEconomy) return true;
    const evalState = getShopItemState(item, probeEconomy, progression);
    return evalState.status !== "locked";
  });
  const source = eligible.length > 0 ? eligible : booster.pool.map((itemId) => getShopItemById(itemId)).filter((item) => item !== null);
  return source.map((item) => ({
    itemId: item.id,
    weight: Math.max(1, Math.round(12e3 / item.price))
  }));
}
function rollBooster(booster, ownedIds, rng, validatedKeys) {
  var _a, _b;
  const weights = boosterWeights(booster, validatedKeys, ownedIds);
  const total = weights.reduce((s, w) => s + w.weight, 0);
  let ticket = Math.min(total - 1, Math.floor(rng() * total));
  let picked = weights[weights.length - 1];
  for (const w of weights) {
    if (ticket < w.weight) {
      picked = w;
      break;
    }
    ticket -= w.weight;
  }
  const duplicate = ownedIds.includes(picked.itemId);
  const price = (_b = (_a = getShopItemById(picked.itemId)) == null ? void 0 : _a.price) != null ? _b : 0;
  return {
    itemId: picked.itemId,
    duplicate,
    refund: duplicate ? Math.floor(price * booster.duplicateRefundRate) : 0
  };
}
function evaluateLegacyImportAvailability(env, nowMs = Date.now()) {
  var _a, _b;
  const flag = ((_a = env.enabled) != null ? _a : "").trim().toLowerCase();
  if (flag !== "1" && flag !== "true") {
    return {
      ok: false,
      status: 403,
      code: "LEGACY_IMPORT_DISABLED",
      message: "L\u2019import d\u2019ancienne \xE9conomie locale est d\xE9sactiv\xE9 sur ce serveur."
    };
  }
  const rawUntil = ((_b = env.until) != null ? _b : "").trim();
  if (!rawUntil) {
    return {
      ok: false,
      status: 403,
      code: "LEGACY_IMPORT_UNTIL_INVALID",
      message: "Date limite d\u2019import manquante (variable serveur LEGACY_IMPORT_UNTIL requise)."
    };
  }
  const normalizedUntil = /^\d{4}-\d{2}-\d{2}$/.test(rawUntil) ? `${rawUntil}T23:59:59.999Z` : rawUntil;
  const deadlineMs = Date.parse(normalizedUntil);
  if (!Number.isFinite(deadlineMs)) {
    return {
      ok: false,
      status: 403,
      code: "LEGACY_IMPORT_UNTIL_INVALID",
      message: "Date limite d\u2019import invalide (LEGACY_IMPORT_UNTIL doit \xEAtre une date ISO-8601)."
    };
  }
  if (nowMs > deadlineMs) {
    return {
      ok: false,
      status: 410,
      code: "LEGACY_IMPORT_EXPIRED",
      message: "La p\xE9riode d\u2019import de l\u2019ancienne \xE9conomie locale est expir\xE9e."
    };
  }
  return { ok: true };
}
function computeLegacyImport(raw, validatedKeys = [], ownedIds = [], cap = ECONOMY_LIMITS.legacyImportCap) {
  const o = raw && typeof raw === "object" ? raw : {};
  const ids = Array.isArray(o.purchasedIds) ? o.purchasedIds : [];
  const progression = progressionFromKeys(validatedKeys);
  const probeEconomy = {
    version: ECONOMY_SCHEMA_VERSION,
    balance: Number.MAX_SAFE_INTEGER,
    totalEarned: Number.MAX_SAFE_INTEGER,
    purchasedIds: ownedIds.filter((x) => getShopItemById(x) !== null)
  };
  const items = Array.from(new Set(ids)).map((id) => getShopItemById(String(id))).filter((item) => {
    if (!item) return false;
    if (item.category === "roles" || item.id.startsWith("role:")) return false;
    return getShopItemState(item, probeEconomy, progression).status === "available";
  }).sort((a, b) => a.price - b.price);
  let spent = 0;
  const itemIds = [];
  for (const item of items) {
    if (spent + item.price > cap) break;
    spent += item.price;
    itemIds.push(item.id);
  }
  const balance = clampInt(o.balance, 0, Math.max(0, cap - spent));
  return { itemIds, balance };
}
