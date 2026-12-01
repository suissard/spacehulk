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
  KIT_CATALOG: () => KIT_CATALOG,
  KIT_LIMITS: () => KIT_LIMITS,
  STANDARD_ISSUE_LOADOUTS: () => STANDARD_ISSUE_LOADOUTS,
  applyKitBudget: () => applyKitBudget,
  boosterWeights: () => boosterWeights,
  checkMissionEligibility: () => checkMissionEligibility,
  computeLegacyImport: () => computeLegacyImport,
  computeServerReward: () => computeServerReward,
  depositKits: () => depositKits,
  evaluateKitPurchase: () => evaluateKitPurchase,
  evaluateLegacyImportAvailability: () => evaluateLegacyImportAvailability,
  evaluatePurchase: () => evaluatePurchase,
  getBoosterById: () => getBoosterById,
  getKitDef: () => getKitDef,
  isConsumableKit: () => isConsumableKit,
  isRoleUnlockedForKits: () => isRoleUnlockedForKits,
  kitCount: () => kitCount,
  kitsValue: () => kitsValue,
  minRunDurationMs: () => minRunDurationMs,
  missingKits: () => missingKits,
  missionOutcomeBounds: () => missionOutcomeBounds,
  parseMissionKey: () => parseMissionKey,
  progressionFromKeys: () => progressionFromKeys,
  rollBooster: () => rollBooster,
  sanitizeKitList: () => sanitizeKitList,
  sanitizeKitStock: () => sanitizeKitStock,
  sanitizeOutcome: () => sanitizeOutcome,
  settleKits: () => settleKits,
  withdrawKits: () => withdrawKits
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

// src/domain/progression.ts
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

// src/economy/catalogMeta.ts
var ECONOMY_SCHEMA_VERSION = 1;
var CURRENCY_SYMBOL = "\u269C";
var LOADOUT_LABELS = {
  SERGEANT_SWORD: { roleLabel: "Sergent", weaponLabel: "Fulgurant & \xC9p\xE9e \xC9nerg\xE9tique" },
  STORM_BOLTER: { roleLabel: "Tactique", weaponLabel: "Fulgurant & Gantelet \xC9nerg\xE9tique" },
  HEAVY_FLAMER: { roleLabel: "Sp\xE9cialiste Flamme", weaponLabel: "Lance-Flammes Lourd" },
  ASSAULT_CANNON: { roleLabel: "Arme Lourde", weaponLabel: "Canon d\u2019Assaut" },
  CHAINFIST: { roleLabel: "Br\xE8che", weaponLabel: "Fulgurant & Poing Tron\xE7onneur" },
  LIGHTNING_CLAWS: { roleLabel: "Assaut", weaponLabel: "Griffes \xC9clair" },
  THUNDER_HAMMER: { roleLabel: "Bouclier", weaponLabel: "Marteau Tonnerre & Bouclier Temp\xEAte" },
  LIBRARIAN: { roleLabel: "Archiviste", weaponLabel: "Hache de Force & Pouvoirs Psi" }
};
var SHOP_CATALOG_META = [
  { id: "role:HEAVY_FLAMER", category: "roles", name: "Sp\xE9cialiste Flamme", price: 75, requiredLevels: 0, loadoutId: "HEAVY_FLAMER" },
  { id: "role:CHAINFIST", category: "roles", name: "Br\xE8che", price: 110, requiredLevels: 0, loadoutId: "CHAINFIST" },
  { id: "role:ASSAULT_CANNON", category: "roles", name: "Arme Lourde", price: 150, requiredLevels: 1, loadoutId: "ASSAULT_CANNON" },
  { id: "role:LIGHTNING_CLAWS", category: "roles", name: "Assaut", price: 200, requiredLevels: 2, loadoutId: "LIGHTNING_CLAWS" },
  { id: "role:THUNDER_HAMMER", category: "roles", name: "Bouclier", price: 260, requiredLevels: 3, loadoutId: "THUNDER_HAMMER" },
  { id: "role:LIBRARIAN", category: "roles", name: "Archiviste", price: 340, requiredLevels: 4, loadoutId: "LIBRARIAN" },
  { id: "weapon:bolter-or", category: "armes", name: "Dorure Relique", price: 60, requiredLevels: 0 },
  { id: "weapon:plasma-emeraude", category: "armes", name: "Champ \xC9meraude", price: 90, requiredLevels: 1 },
  { id: "weapon:pyro-forge", category: "armes", name: "Forge Pyroclaste", price: 120, requiredLoadout: "HEAVY_FLAMER" },
  { id: "weapon:warp-amethyste", category: "armes", name: "Relique Warp", price: 160, requiredLoadout: "LIBRARIAN" },
  { id: "skin:sanguinary-gold", category: "apparences", name: "Garde Sanguinienne", price: 80, requiredLevels: 0 },
  { id: "skin:death-company", category: "apparences", name: "Compagnie de la Mort", price: 110, requiredLevels: 1 },
  { id: "skin:legion-damned", category: "apparences", name: "L\xE9gion des Damn\xE9s", price: 150, requiredLevels: 3 },
  { id: "skin:custodes-auramite", category: "apparences", name: "Auramite Imp\xE9riale", price: 220, requiredLevels: 5 }
];
var META_BY_ID = Object.fromEntries(
  SHOP_CATALOG_META.map((item) => [item.id, item])
);
function getShopItemMetaById(id) {
  var _a;
  return (_a = META_BY_ID[id]) != null ? _a : null;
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
function getPurchasedLoadoutIdsFromMeta(economy) {
  const result = [];
  for (const id of economy.purchasedIds) {
    const item = META_BY_ID[id];
    if (item == null ? void 0 : item.loadoutId) {
      result.push(item.loadoutId);
    }
  }
  return result;
}
function getShopItemMetaState(item, economy, progression) {
  const purchasedSet = new Set(economy.purchasedIds);
  const purchasedLoadouts = getPurchasedLoadoutIdsFromMeta(economy);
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
    const reqMeta = LOADOUT_LABELS[item.requiredLoadout];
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
function purchaseShopItemMeta(economy, itemId, progression) {
  const item = getShopItemMetaById(itemId);
  if (!item) {
    return {
      ok: false,
      economy,
      item: null,
      errorCode: "UNKNOWN_ITEM",
      message: "Article introuvable dans le catalogue."
    };
  }
  const evaluation = getShopItemMetaState(item, economy, progression);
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

// src/economy/missionMeta.ts
var TUTORIAL_MISSION_META = [
  {
    id: "tuto1",
    winType: "REACH_EXIT",
    winTarget: 1,
    marineCount: 1,
    initialBlipCount: 0,
    reinforcePerTurn: 0,
    maxActiveStealers: 0,
    maxBlipSize: 1
  },
  {
    id: "tuto2",
    winType: "KILL_COUNT",
    winTarget: 2,
    marineCount: 2,
    initialBlipCount: 2,
    reinforcePerTurn: 0,
    maxActiveStealers: 4,
    maxBlipSize: 1
  },
  {
    id: "tuto3",
    winType: "KILL_COUNT",
    winTarget: 3,
    marineCount: 2,
    initialBlipCount: 2,
    reinforcePerTurn: 1,
    maxActiveStealers: 5,
    maxBlipSize: 2
  },
  {
    id: "tuto4",
    winType: "PURGE_ROOM",
    winTarget: 1,
    marineCount: 3,
    initialBlipCount: 1,
    reinforcePerTurn: 0,
    maxActiveStealers: 4,
    maxBlipSize: 2
  }
];
var CLASSIC_MISSION_META = [
  {
    id: "mission1",
    winType: "PURGE_ROOM",
    winTarget: 1,
    marineCount: 5,
    initialBlipCount: 2,
    broodlord: false
  },
  {
    id: "mission2",
    winType: "KILL_COUNT",
    winTarget: 10,
    marineCount: 5,
    initialBlipCount: 3,
    broodlord: false
  },
  {
    id: "mission3",
    winType: "CAT_RETRIEVAL",
    winTarget: 1,
    marineCount: 5,
    initialBlipCount: 3,
    broodlord: false
  },
  {
    id: "mission4",
    winType: "SURVIVE_TURNS",
    winTarget: 6,
    marineCount: 5,
    initialBlipCount: 3,
    broodlord: true
  }
];

// src/economy/kits.ts
var KIT_LIMITS = {
  /** Stock maximal par type de dotation (évite la thésaurisation illimitée). */
  maxStockPerKit: 10,
  /** Quantité maximale par achat. */
  maxPerPurchase: 5,
  /** Taille maximale d'escouade déclarée au lancement. */
  maxDeployed: 5,
  /** Dotations offertes avec l'achat d'une licence de rôle en boutique. */
  licenceStarterKits: 1
};
var STANDARD_ISSUE_LOADOUTS = ["STORM_BOLTER", "SERGEANT_SWORD"];
var KIT_CATALOG = [
  { loadoutId: "HEAVY_FLAMER", name: "Lance-Flammes Lourd", price: 15 },
  { loadoutId: "CHAINFIST", name: "Poing Tron\xE7onneur", price: 15 },
  { loadoutId: "ASSAULT_CANNON", name: "Canon d\u2019Assaut", price: 20 },
  { loadoutId: "LIGHTNING_CLAWS", name: "Griffes \xC9clair", price: 20 },
  { loadoutId: "THUNDER_HAMMER", name: "Marteau Tonnerre", price: 25 },
  { loadoutId: "LIBRARIAN", name: "Hache de Force", price: 30 }
];
var KIT_BY_ID = new Map(KIT_CATALOG.map((k) => [k.loadoutId, k]));
function getKitDef(id) {
  var _a;
  return typeof id === "string" ? (_a = KIT_BY_ID.get(id)) != null ? _a : null : null;
}
function isConsumableKit(id) {
  return getKitDef(id) !== null;
}
function kitCount(stock, id) {
  const n = stock == null ? void 0 : stock[id];
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}
function sanitizeKitStock(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const o = raw;
  for (const kit of KIT_CATALOG) {
    const n = o[kit.loadoutId];
    if (typeof n === "number" && Number.isFinite(n) && n > 0) {
      out[kit.loadoutId] = Math.floor(n);
    }
  }
  return out;
}
function sanitizeKitList(raw, max = KIT_LIMITS.maxDeployed) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const id of raw) {
    if (out.length >= max) break;
    if (isConsumableKit(id)) out.push(id);
  }
  return out;
}
function countList(list) {
  var _a;
  const counts = /* @__PURE__ */ new Map();
  for (const id of list) counts.set(id, ((_a = counts.get(id)) != null ? _a : 0) + 1);
  return counts;
}
function missingKits(stock, list) {
  const missing = [];
  for (const [id, need] of countList(list)) {
    const lack = need - kitCount(stock, id);
    for (let i = 0; i < lack; i += 1) missing.push(id);
  }
  return missing;
}
function withdrawKits(stock, list) {
  const next = __spreadValues({}, sanitizeKitStock(stock));
  for (const [id, n] of countList(list)) {
    next[id] = Math.max(0, kitCount(next, id) - n);
  }
  return sanitizeKitStock(next);
}
function depositKits(stock, list) {
  const next = __spreadValues({}, sanitizeKitStock(stock));
  for (const [id, n] of countList(list)) {
    next[id] = kitCount(next, id) + n;
  }
  return sanitizeKitStock(next);
}
function settleKits(deployedRaw, survivorsRaw, marinesAlive) {
  var _a;
  const deployed = sanitizeKitList(deployedRaw);
  const survivors = sanitizeKitList(survivorsRaw);
  const available = countList(deployed);
  const cap = Math.max(0, Math.floor(Number.isFinite(marinesAlive) ? marinesAlive : 0));
  const returned = [];
  for (const id of survivors) {
    if (returned.length >= cap) break;
    const left = (_a = available.get(id)) != null ? _a : 0;
    if (left <= 0) continue;
    available.set(id, left - 1);
    returned.push(id);
  }
  const lost = [];
  for (const [id, n] of available) {
    for (let i = 0; i < n; i += 1) lost.push(id);
  }
  return { returned, lost };
}
function evaluateKitPurchase(loadoutId, quantityRaw, balance, stock, roleUnlocked) {
  const kit = getKitDef(loadoutId);
  const fail = (errorCode, message, quantity2 = 0) => ({
    ok: false,
    kit,
    quantity: quantity2,
    price: 0,
    errorCode,
    message
  });
  if (!kit) return fail("UNKNOWN_KIT", "Dotation inconnue.");
  const quantity = typeof quantityRaw === "number" ? quantityRaw : Number.NaN;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > KIT_LIMITS.maxPerPurchase) {
    return fail("INVALID_QUANTITY", `Quantit\xE9 invalide (1 \xE0 ${KIT_LIMITS.maxPerPurchase}).`);
  }
  if (!roleUnlocked) {
    return fail(
      "ROLE_LOCKED",
      `R\xF4le verrouill\xE9 : d\xE9bloquez-le (victoires ou boutique) avant d\u2019acheter des ${kit.name}.`,
      quantity
    );
  }
  const owned = kitCount(stock, kit.loadoutId);
  if (owned + quantity > KIT_LIMITS.maxStockPerKit) {
    return fail(
      "STOCK_FULL",
      `Arsenal plein : ${owned}/${KIT_LIMITS.maxStockPerKit} ${kit.name}.`,
      quantity
    );
  }
  const price = kit.price * quantity;
  if (balance < price) {
    return fail(
      "INSUFFICIENT_FUNDS",
      `Solde insuffisant : il manque ${price - balance} \u269C (${balance}/${price}).`,
      quantity
    );
  }
  return {
    ok: true,
    kit,
    quantity,
    price,
    message: `${quantity} \xD7 ${kit.name} ajout\xE9${quantity > 1 ? "s" : ""} \xE0 l\u2019arsenal pour ${price} \u269C.`
  };
}
function applyKitBudget(loadoutByCode, codes, stock, lent = {}, fallback = "STORM_BOLTER") {
  var _a, _b, _c, _d;
  const map = __spreadValues({}, loadoutByCode);
  const lentLeft = /* @__PURE__ */ new Map();
  const stockLeft = /* @__PURE__ */ new Map();
  for (const kit of KIT_CATALOG) {
    lentLeft.set(kit.loadoutId, kitCount(lent, kit.loadoutId));
    stockLeft.set(kit.loadoutId, kitCount(stock, kit.loadoutId));
  }
  const deployed = [];
  const lentCodes = [];
  const downgradedCodes = [];
  for (const code of codes) {
    const id = map[code];
    if (!isConsumableKit(id)) continue;
    if (((_a = lentLeft.get(id)) != null ? _a : 0) > 0) {
      lentLeft.set(id, ((_b = lentLeft.get(id)) != null ? _b : 0) - 1);
      lentCodes.push(code);
    } else if (((_c = stockLeft.get(id)) != null ? _c : 0) > 0) {
      stockLeft.set(id, ((_d = stockLeft.get(id)) != null ? _d : 0) - 1);
      deployed.push(id);
    } else {
      map[code] = fallback;
      downgradedCodes.push(code);
    }
  }
  return { map, deployed, lentCodes, downgradedCodes };
}
function kitsValue(list) {
  return list.reduce((sum, id) => {
    var _a, _b;
    return sum + ((_b = (_a = getKitDef(id)) == null ? void 0 : _a.price) != null ? _b : 0);
  }, 0);
}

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
var TUTORIAL_BY_ID = new Map(TUTORIAL_MISSION_META.map((m) => [m.id, m]));
var CLASSIC_BY_ID = new Map(CLASSIC_MISSION_META.map((m) => [m.id, m]));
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
  if (mission.kind === "tutorial") {
    const def = TUTORIAL_BY_ID.get(mission.key.slice(5));
    const hasNoEnemies = def !== void 0 && def.initialBlipCount === 0 && def.maxActiveStealers === 0 && def.reinforcePerTurn === 0;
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
  var _a;
  if (mission.kind === "tutorial") {
    const def = TUTORIAL_BY_ID.get(mission.key.slice(5));
    if (!def) {
      return {
        maxKills: ECONOMY_LIMITS.maxKills,
        maxSquad: ECONOMY_LIMITS.maxSquad,
        maxTurns: 60
      };
    }
    const maxSquad = Math.min(ECONOMY_LIMITS.maxSquad, Math.max(1, def.marineCount));
    const reinforce = def.reinforcePerTurn;
    const maxActive = def.maxActiveStealers;
    const maxBlipSize = def.maxBlipSize;
    let maxKills;
    if (def.initialBlipCount === 0 && reinforce === 0 && maxActive === 0) {
      maxKills = 0;
    } else if (def.winType === "KILL_COUNT") {
      maxKills = def.winTarget + 3;
    } else {
      maxKills = def.initialBlipCount * maxBlipSize + reinforce * 6 + 2;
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
    const maxSquad = Math.min(ECONOMY_LIMITS.maxSquad, Math.max(1, def.marineCount));
    let maxKills;
    if (def.winType === "KILL_COUNT") {
      maxKills = def.winTarget + 5;
    } else if (def.winType === "SURVIVE_TURNS") {
      maxKills = def.initialBlipCount * 3 + def.winTarget * 4 + (def.broodlord ? 1 : 0) + 5;
    } else {
      maxKills = def.initialBlipCount * 3 + 24;
    }
    const maxTurns = def.winType === "SURVIVE_TURNS" ? def.winTarget + 4 : 120;
    return {
      maxKills: Math.min(ECONOMY_LIMITS.maxKills, maxKills),
      maxSquad,
      maxTurns: Math.min(ECONOMY_LIMITS.maxTurns, maxTurns)
    };
  }
  const profile = computeDifficultyProfile((_a = mission.missionNumber) != null ? _a : 1);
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
    purchasedIds: ownedIds.filter((x) => getShopItemMetaById(x) !== null)
  };
  const res = purchaseShopItemMeta(economy, id, progressionFromKeys(validatedKeys));
  return {
    ok: res.ok,
    item: res.item,
    price: (_b = (_a = res.item) == null ? void 0 : _a.price) != null ? _b : 0,
    errorCode: res.errorCode,
    message: res.message
  };
}
function isRoleUnlockedForKits(loadoutId, ownedIds, validatedKeys) {
  const purchased = [];
  for (const id of ownedIds) {
    const item = getShopItemMetaById(id);
    if (item == null ? void 0 : item.loadoutId) purchased.push(item.loadoutId);
  }
  return isLoadoutUnlocked(loadoutId, progressionFromKeys(validatedKeys), purchased);
}
var COSMETIC_POOL = SHOP_CATALOG_META.filter((i) => i.category !== "roles").map((i) => i.id);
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
    purchasedIds: ownedIds.filter((x) => getShopItemMetaById(x) !== null)
  } : null;
  const eligible = booster.pool.map((itemId) => getShopItemMetaById(itemId)).filter((item) => {
    if (!item) return false;
    if (!progression || !probeEconomy) return true;
    const evalState = getShopItemMetaState(item, probeEconomy, progression);
    return evalState.status !== "locked";
  });
  const source = eligible.length > 0 ? eligible : booster.pool.map((itemId) => getShopItemMetaById(itemId)).filter((item) => item !== null);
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
  const price = (_b = (_a = getShopItemMetaById(picked.itemId)) == null ? void 0 : _a.price) != null ? _b : 0;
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
    purchasedIds: ownedIds.filter((x) => getShopItemMetaById(x) !== null)
  };
  const items = Array.from(new Set(ids)).map((id) => getShopItemMetaById(String(id))).filter((item) => {
    if (!item) return false;
    if (item.category === "roles" || item.id.startsWith("role:")) return false;
    return getShopItemMetaState(item, probeEconomy, progression).status === "available";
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
