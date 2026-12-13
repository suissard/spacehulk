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
  ARMOR_KIT_CATALOG: () => ARMOR_KIT_CATALOG,
  ARMOR_LIMITS: () => ARMOR_LIMITS,
  BOOSTERS: () => BOOSTERS,
  ECONOMY_LIMITS: () => ECONOMY_LIMITS,
  KIT_CATALOG: () => KIT_CATALOG,
  KIT_LIMITS: () => KIT_LIMITS,
  LOOT_CATALOG: () => LOOT_CATALOG,
  MAX_LOOT_CREDITS_PER_MISSION: () => MAX_LOOT_CREDITS_PER_MISSION,
  MAX_LOOT_ITEMS_PER_MISSION: () => MAX_LOOT_ITEMS_PER_MISSION,
  STANDARD_ISSUE_LOADOUTS: () => STANDARD_ISSUE_LOADOUTS,
  applyArmorBudget: () => applyArmorBudget,
  applyKitBudget: () => applyKitBudget,
  armorCount: () => armorCount,
  armorStockToStorageEntries: () => armorStockToStorageEntries,
  armorsValue: () => armorsValue,
  boosterWeights: () => boosterWeights,
  checkMissionEligibility: () => checkMissionEligibility,
  computeLegacyImport: () => computeLegacyImport,
  computeLootCredits: () => computeLootCredits,
  computeServerReward: () => computeServerReward,
  countCompletedContracts: () => countCompletedContracts,
  depositArmors: () => depositArmors,
  depositKits: () => depositKits,
  evaluateArmorPurchase: () => evaluateArmorPurchase,
  evaluateKitPurchase: () => evaluateKitPurchase,
  evaluateLegacyImportAvailability: () => evaluateLegacyImportAvailability,
  evaluatePurchase: () => evaluatePurchase,
  getArmorKitDef: () => getArmorKitDef,
  getBoosterById: () => getBoosterById,
  getKitDef: () => getKitDef,
  isConsumableArmor: () => isConsumableArmor,
  isConsumableKit: () => isConsumableKit,
  isRoleUnlockedForKits: () => isRoleUnlockedForKits,
  kitCount: () => kitCount,
  kitsValue: () => kitsValue,
  minRunDurationMs: () => minRunDurationMs,
  missingArmors: () => missingArmors,
  missingKits: () => missingKits,
  missionOutcomeBounds: () => missionOutcomeBounds,
  parseMissionKey: () => parseMissionKey,
  progressionFromKeys: () => progressionFromKeys,
  rollBooster: () => rollBooster,
  sanitizeArmorList: () => sanitizeArmorList,
  sanitizeArmorStock: () => sanitizeArmorStock,
  sanitizeKitList: () => sanitizeKitList,
  sanitizeKitStock: () => sanitizeKitStock,
  sanitizeLootList: () => sanitizeLootList,
  sanitizeLootOutcome: () => sanitizeLootOutcome,
  sanitizeOutcome: () => sanitizeOutcome,
  settleArmors: () => settleArmors,
  settleKits: () => settleKits,
  withdrawArmors: () => withdrawArmors,
  withdrawKits: () => withdrawKits
});
module.exports = __toCommonJS(rules_exports);

// src/game/generator/difficulty.ts
var DIFFICULTY_BOUNDS = {
  MIN_BUDGET: 18,
  MAX_BUDGET: 100,
  MAX_INITIAL_BLIPS: 5,
  MAX_ENTRY_POINTS: 6,
  MAX_ACTIVE_SPORED: 16,
  MAX_REINFORCE_PER_TURN: 2,
  MAX_KILL_TARGET: 18,
  MAX_SURVIVE_TURNS: 9
};
var GENERATION_OVERRIDE_BOUNDS = {
  minSpawnDistance: [2, 24],
  initialBlipCount: [0, DIFFICULTY_BOUNDS.MAX_INITIAL_BLIPS],
  entryPointCount: [1, DIFFICULTY_BOUNDS.MAX_ENTRY_POINTS]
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
  const maxActiveSpored = Math.min(
    DIFFICULTY_BOUNDS.MAX_ACTIVE_SPORED,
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
  const defendTarget = Math.min(
    5,
    Math.max(3, Math.round(3 + (difficultyBudget - 18) / 82 * 2))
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
    maxActiveSpored,
    minSpawnDistance,
    colsRange,
    rowsRange,
    initialBlipCount,
    entryPointCount,
    extraLoops,
    roomBudget,
    killTarget,
    surviveTarget,
    defendTarget
  };
}

// src/domain/progression.ts
var PROGRESSION_SCHEMA_VERSION = 1;
function getTutorialProgressKey(tutorialId) {
  return `tuto:${tutorialId}`;
}
function countCompletedContracts(keys) {
  let count = 0;
  for (const key of keys) {
    if (!key.startsWith("tuto:")) count += 1;
  }
  return count;
}
function getCompletedLevelsCount(data) {
  return countCompletedContracts(Object.keys(data.completed));
}

// src/game/unlocks.ts
var ROLE_UNLOCK_SCHEDULE = [
  {
    loadoutId: "HEAVY_RIVETER",
    minLevelsCompleted: 0,
    shortRequirement: "D\xE9part"
  },
  {
    loadoutId: "FOREMAN_CUTTER",
    minLevelsCompleted: 0,
    shortRequirement: "D\xE9part"
  },
  {
    loadoutId: "TORCH_PURGER",
    minLevelsCompleted: 1,
    altTutorialId: "tuto4",
    shortRequirement: "Tuto IV ou 1 niv."
  },
  {
    loadoutId: "BREACH_SAW",
    minLevelsCompleted: 2,
    shortRequirement: "2 niv."
  },
  {
    loadoutId: "PULSE_CARBINE",
    minLevelsCompleted: 4,
    shortRequirement: "4 niv."
  },
  {
    loadoutId: "ROTARY_AUTOCANNON",
    minLevelsCompleted: 6,
    shortRequirement: "6 niv."
  },
  {
    loadoutId: "ARC_PROJECTOR",
    minLevelsCompleted: 8,
    shortRequirement: "8 niv."
  },
  {
    loadoutId: "DUAL_SHEARS",
    minLevelsCompleted: 10,
    shortRequirement: "10 niv."
  },
  {
    loadoutId: "CRYO_FLECHETTE",
    minLevelsCompleted: 12,
    shortRequirement: "12 niv."
  },
  {
    loadoutId: "RAM_SHIELD",
    minLevelsCompleted: 14,
    shortRequirement: "14 niv."
  },
  {
    loadoutId: "COHERENT_BEAM",
    minLevelsCompleted: 16,
    shortRequirement: "16 niv."
  },
  {
    loadoutId: "CEM_OPERATOR",
    minLevelsCompleted: 18,
    shortRequirement: "18 niv."
  },
  {
    loadoutId: "SONIC_CANNON",
    minLevelsCompleted: 20,
    shortRequirement: "20 niv."
  },
  {
    loadoutId: "HELIO_PLASMA",
    minLevelsCompleted: 22,
    shortRequirement: "22 niv."
  },
  {
    loadoutId: "THERMAL_LANCE",
    minLevelsCompleted: 24,
    shortRequirement: "24 niv."
  },
  {
    loadoutId: "SWARM_MISSILES",
    minLevelsCompleted: 26,
    shortRequirement: "26 niv."
  },
  {
    loadoutId: "MAG_RAIL",
    minLevelsCompleted: 28,
    shortRequirement: "28 niv."
  },
  {
    loadoutId: "GRAVITY_LANCE",
    minLevelsCompleted: 30,
    shortRequirement: "30 niv."
  }
];
var RULE_BY_LOADOUT = Object.fromEntries(
  ROLE_UNLOCK_SCHEDULE.map((r) => [r.loadoutId, r])
);
function getRoleUnlockRule(loadoutId) {
  return RULE_BY_LOADOUT[loadoutId];
}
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
function describeLoadoutUnlockRequirement(loadoutId, progression, purchasedLoadouts) {
  var _a;
  const rule = RULE_BY_LOADOUT[loadoutId];
  if (!rule || rule.minLevelsCompleted <= 0) return "Disponible d\xE8s le d\xE9but.";
  if ((_a = toPurchasedSet(purchasedLoadouts)) == null ? void 0 : _a.has(loadoutId)) {
    return "Acquis par achat anticip\xE9.";
  }
  const done = getCompletedLevelsCount(progression);
  if (rule.altTutorialId) {
    return `D\xE9bloqu\xE9 au contrat ${rule.minLevelsCompleted} ou via le Chantier IV (${done}/${rule.minLevelsCompleted}).`;
  }
  return `D\xE9bloqu\xE9 au contrat ${rule.minLevelsCompleted} (${done}/${rule.minLevelsCompleted} contrats remplis).`;
}

// src/economy/unlockCore.ts
function progressionFromKeys(keys) {
  const completed = {};
  for (const key of keys) {
    completed[key] = {
      missionKey: key,
      bestTurns: 1,
      bestKills: 0,
      bestSalvagersAlive: 0,
      completions: 1,
      lastCompletedAt: "1970-01-01T00:00:00.000Z"
    };
  }
  return { version: PROGRESSION_SCHEMA_VERSION, completed };
}
function isConsumableRoleUnlocked(loadoutId, progression) {
  return isLoadoutUnlocked(loadoutId, progression);
}
function formatContractUnlockRequirement(requiredContracts, completedContracts) {
  if (requiredContracts <= 0) return "Disponible d\xE8s le d\xE9but.";
  return `D\xE9bloqu\xE9 au contrat ${requiredContracts} \u2014 Pr\xE9requis : ${requiredContracts} contrat${requiredContracts > 1 ? "s" : ""} rempli${requiredContracts > 1 ? "s" : ""} (${completedContracts}/${requiredContracts}).`;
}
function computeConsumableUnlockState(params) {
  const {
    spec,
    unknownCode,
    unknownMessage,
    quantityRaw,
    balance,
    ownedCount,
    currencySymbol = "\xA4",
    canTransact = true,
    transactBlockedReason = "Connexion requise pour acheter cet \xE9quipement."
  } = params;
  if (!spec) {
    return {
      ok: false,
      status: "locked",
      owned: false,
      unlocked: false,
      canBuy: false,
      quantity: 0,
      unitPrice: 0,
      price: 0,
      errorCode: unknownCode,
      message: unknownMessage,
      unlockRequirementText: null
    };
  }
  const quantity = typeof quantityRaw === "number" ? quantityRaw : Number.NaN;
  const maxQ = spec.maxPerPurchase;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxQ) {
    return {
      ok: false,
      status: !spec.unlocked ? "locked" : ownedCount > 0 ? "owned" : "unlocked",
      owned: ownedCount > 0,
      unlocked: spec.unlocked,
      canBuy: false,
      quantity: 0,
      unitPrice: spec.price,
      price: 0,
      errorCode: "INVALID_QUANTITY",
      message: `Quantit\xE9 invalide (1 \xE0 ${maxQ}).`,
      unlockRequirementText: spec.unlockRequirementText
    };
  }
  if (!spec.unlocked) {
    return {
      ok: false,
      status: "locked",
      owned: false,
      unlocked: false,
      canBuy: false,
      quantity,
      unitPrice: spec.price,
      price: 0,
      errorCode: spec.lockedErrorCode,
      message: spec.lockedMessage,
      unlockRequirementText: spec.unlockRequirementText
    };
  }
  if (spec.isFreeStandard) {
    return {
      ok: false,
      status: "owned",
      owned: true,
      unlocked: true,
      canBuy: false,
      quantity,
      unitPrice: 0,
      price: 0,
      errorCode: "FREE_STANDARD",
      message: "Dotation standard gratuite et illimit\xE9e.",
      unlockRequirementText: spec.unlockRequirementText
    };
  }
  const owned = ownedCount > 0;
  const status = owned ? "owned" : "unlocked";
  if (ownedCount >= spec.maxStock) {
    return {
      ok: false,
      status: "owned",
      owned: true,
      unlocked: true,
      canBuy: false,
      quantity,
      unitPrice: spec.price,
      price: 0,
      errorCode: "STOCK_FULL",
      message: `Stock maximal atteint (${ownedCount}/${spec.maxStock} ${spec.name}).`,
      unlockRequirementText: spec.unlockRequirementText
    };
  }
  if (ownedCount + quantity > spec.maxStock) {
    const room = spec.maxStock - ownedCount;
    return {
      ok: false,
      status,
      owned,
      unlocked: true,
      canBuy: false,
      quantity,
      unitPrice: spec.price,
      price: 0,
      errorCode: "STOCK_FULL",
      message: `Plafond de r\xE9serve d\xE9pass\xE9 : ${room} emplacement${room > 1 ? "s" : ""} libre${room > 1 ? "s" : ""} sur ${spec.maxStock}.`,
      unlockRequirementText: spec.unlockRequirementText
    };
  }
  const totalPrice = spec.price * quantity;
  if (!canTransact) {
    return {
      ok: false,
      status,
      owned,
      unlocked: true,
      canBuy: false,
      quantity,
      unitPrice: spec.price,
      price: totalPrice,
      errorCode: "CANNOT_TRANSACT",
      message: transactBlockedReason,
      unlockRequirementText: spec.unlockRequirementText
    };
  }
  if (balance < totalPrice) {
    return {
      ok: false,
      status,
      owned,
      unlocked: true,
      canBuy: false,
      quantity,
      unitPrice: spec.price,
      price: totalPrice,
      errorCode: "INSUFFICIENT_FUNDS",
      message: `Solde insuffisant : ${totalPrice} ${currencySymbol} requis (${balance} ${currencySymbol} disponibles).`,
      unlockRequirementText: spec.unlockRequirementText
    };
  }
  return {
    ok: true,
    status,
    owned,
    unlocked: true,
    canBuy: true,
    quantity,
    unitPrice: spec.price,
    price: totalPrice,
    message: `${quantity} \xD7 ${spec.unitLabelPlural} achet\xE9${quantity > 1 ? "s" : ""} (${totalPrice} ${currencySymbol}).`,
    unlockRequirementText: spec.unlockRequirementText
  };
}
function computeShopUnlockState(item, purchasedIds, balance, progression, roleLabelOf, currencySymbol = "\xA4", canTransact = true, transactBlockedReason = "Connexion requise pour acheter cet article.") {
  if (purchasedIds.includes(item.id)) {
    return {
      status: "owned",
      ownedViaProgression: false,
      canBuy: false,
      reason: "D\xE9j\xE0 acquis dans votre inventaire.",
      unlockRequirementText: null
    };
  }
  const completedLevels = getCompletedLevelsCount(progression);
  if (item.requiredLevels !== void 0 && completedLevels < item.requiredLevels) {
    const reqText = formatContractUnlockRequirement(item.requiredLevels, completedLevels);
    return {
      status: "locked",
      ownedViaProgression: false,
      canBuy: false,
      reason: reqText,
      unlockRequirementText: reqText
    };
  }
  if (item.requiredLoadout && !isLoadoutUnlocked(item.requiredLoadout, progression)) {
    const rule = getRoleUnlockRule(item.requiredLoadout);
    const reqDetail = describeLoadoutUnlockRequirement(item.requiredLoadout, progression);
    const roleLabel = roleLabelOf(item.requiredLoadout);
    const contractText = rule ? `D\xE9bloqu\xE9 au contrat ${rule.minLevelsCompleted} (requiert ${roleLabel})` : `Requiert ${roleLabel}`;
    return {
      status: "locked",
      ownedViaProgression: false,
      canBuy: false,
      reason: `Requiert le r\xF4le \xAB ${roleLabel} \xBB \u2014 ${reqDetail}`,
      unlockRequirementText: contractText
    };
  }
  if (!canTransact) {
    return {
      status: "available",
      ownedViaProgression: false,
      canBuy: false,
      reason: transactBlockedReason,
      unlockRequirementText: null
    };
  }
  if (balance < item.price) {
    return {
      status: "insufficient_funds",
      ownedViaProgression: false,
      canBuy: false,
      reason: `Solde insuffisant (${item.price} ${currencySymbol} requis, ${balance} ${currencySymbol} disponibles).`,
      unlockRequirementText: null
    };
  }
  return {
    status: "available",
    ownedViaProgression: false,
    canBuy: true,
    reason: `Achetable pour ${item.price} ${currencySymbol}.`,
    unlockRequirementText: null
  };
}

// src/economy/catalogMeta.ts
var ECONOMY_SCHEMA_VERSION = 1;
var CURRENCY_SYMBOL = "\xA4";
var LOADOUT_LABELS = {
  FOREMAN_CUTTER: { roleLabel: "Chef d'\xE9quipe", weaponLabel: "Rivetier + D\xE9coupeur Plasma" },
  HEAVY_RIVETER: { roleLabel: "Ferrailleur", weaponLabel: "Rivetier + Pince Hydraulique" },
  TORCH_PURGER: { roleLabel: "Op\xE9rateur Thermique", weaponLabel: "Chalumeau Purgeur" },
  ROTARY_AUTOCANNON: { roleLabel: "Arme Lourde", weaponLabel: "Autocanon Rotatif" },
  BREACH_SAW: { roleLabel: "Br\xE8che", weaponLabel: "Rivetier + Scie de Br\xE8che" },
  DUAL_SHEARS: { roleLabel: "D\xE9coupeur", weaponLabel: "Doubles Cisailles" },
  RAM_SHIELD: { roleLabel: "Bouclier", weaponLabel: "B\xE9lier Pneumatique + Bouclier de Coque" },
  CEM_OPERATOR: { roleLabel: "Op\xE9rateur CEM", weaponLabel: "Rivetier + Pique CEM" },
  PULSE_CARBINE: { roleLabel: "Op\xE9rateur Lyre", weaponLabel: "Carabine \xE0 Impulsions \xAB Lyre \xBB" },
  ARC_PROJECTOR: { roleLabel: "\xC9lectro-Soudeur", weaponLabel: "Projecteur \xE0 Arc \xAB Voltigeur \xBB" },
  CRYO_FLECHETTE: { roleLabel: "Cryo-Tireur", weaponLabel: "Fusil \xE0 Fl\xE9chettes Cryo" },
  COHERENT_BEAM: { roleLabel: "Pointeur Laser", weaponLabel: "Faisceau Coh\xE9rent L-9" },
  SONIC_CANNON: { roleLabel: "Sonicien", weaponLabel: "Canon Sonique \xAB Glas \xBB" },
  HELIO_PLASMA: { roleLabel: "Plasmiste", weaponLabel: "Torche Plasma H\xE9liaque" },
  THERMAL_LANCE: { roleLabel: "Thermiste Arc", weaponLabel: "Projecteur Thermique \xAB Arc-Bleu \xBB" },
  SWARM_MISSILES: { roleLabel: "Artilleur Frelon", weaponLabel: "Nu\xE9e de Micro-Missiles \xAB Frelon \xBB" },
  MAG_RAIL: { roleLabel: "Tireur Magn\xE9tique", weaponLabel: "Fusil Magn\xE9tique \xAB Aiguillon \xBB" },
  GRAVITY_LANCE: { roleLabel: "Gravitiste", weaponLabel: "Lance \xE0 Singularit\xE9" }
};
var SHOP_CATALOG_META = [
  { id: "weapon:cuivre-usine", category: "armes", name: "Cuivre Usin\xE9", price: 60, requiredLevels: 0 },
  { id: "weapon:neon-cyan", category: "armes", name: "Arc Lidar Cyan", price: 90, requiredLevels: 1 },
  { id: "weapon:chalumeau-forge", category: "armes", name: "Forge Industrielle", price: 120, requiredLoadout: "TORCH_PURGER" },
  { id: "weapon:bobine-cem", category: "armes", name: "Bobinage CEM", price: 160, requiredLoadout: "CEM_OPERATOR" },
  { id: "skin:laiton-lourd", category: "apparences", name: "Directoire Laiton", price: 80, requiredLevels: 0 },
  { id: "skin:noir-carbone", category: "apparences", name: "\xC9quipe Nuit-Z\xE9ro", price: 110, requiredLevels: 1 },
  { id: "skin:braise-soudure", category: "apparences", name: "Syndicat Pyro-Soudure", price: 150, requiredLevels: 3 },
  { id: "skin:chrome-directoire", category: "apparences", name: "Corps Inspecteur", price: 220, requiredLevels: 5 }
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
  const salvagersAlive = Math.max(0, Math.min(squadTotal, Math.floor(params.salvagersAlive)));
  const intactBonus = salvagersAlive === squadTotal ? 15 : 0;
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
function getLoadoutRoleLabel(loadoutId) {
  var _a, _b;
  return (_b = (_a = LOADOUT_LABELS[loadoutId]) == null ? void 0 : _a.roleLabel) != null ? _b : loadoutId;
}
function getShopItemMetaState(item, economy, progression, canTransact = true, transactBlockedReason) {
  const res = computeShopUnlockState(
    item,
    economy.purchasedIds,
    economy.balance,
    progression,
    getLoadoutRoleLabel,
    CURRENCY_SYMBOL,
    canTransact,
    transactBlockedReason
  );
  return {
    status: res.status,
    ownedViaProgression: res.ownedViaProgression,
    canBuy: res.canBuy,
    reason: res.reason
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
    salvagerCount: 1,
    initialBlipCount: 0,
    reinforcePerTurn: 0,
    maxActiveSpored: 0,
    maxBlipSize: 1
  },
  {
    id: "tuto2",
    winType: "KILL_COUNT",
    winTarget: 2,
    salvagerCount: 2,
    initialBlipCount: 2,
    reinforcePerTurn: 0,
    maxActiveSpored: 4,
    maxBlipSize: 1
  },
  {
    id: "tuto3",
    winType: "KILL_COUNT",
    winTarget: 3,
    salvagerCount: 2,
    initialBlipCount: 2,
    reinforcePerTurn: 1,
    maxActiveSpored: 5,
    maxBlipSize: 2
  },
  {
    id: "tuto4",
    winType: "PURGE_ROOM",
    winTarget: 1,
    salvagerCount: 3,
    initialBlipCount: 1,
    reinforcePerTurn: 0,
    maxActiveSpored: 4,
    maxBlipSize: 2
  },
  {
    id: "tuto5",
    winType: "REACH_EXIT",
    winTarget: 1,
    salvagerCount: 2,
    initialBlipCount: 1,
    reinforcePerTurn: 1,
    maxActiveSpored: 3,
    maxBlipSize: 1
  }
];

// src/game/lootCatalog.ts
var LOOT_KINDS = ["SAMPLE", "RELIC", "CAPACITOR"];
var MAX_LOOT_ITEMS_PER_MISSION = 4;
var MAX_LOOT_CREDITS_PER_MISSION = 72;
var LOOT_CATALOG = {
  SAMPLE: {
    kind: "SAMPLE",
    name: "\xC9chantillon myc\xE9lien",
    shortLabel: "\xC9CH",
    description: "Pr\xE9l\xE8vement biologique scell\xE9 d\u2019\xE9pave (10 \xA4 \xE0 l\u2019extraction).",
    value: 10,
    weight: 50,
    color: "#10b981",
    accentColor: "#a7f3d0",
    energyBoost: 0
  },
  RELIC: {
    kind: "RELIC",
    name: "Relique technique",
    shortLabel: "REL",
    description: "Calculateur de bord ancien r\xE9cup\xE9r\xE9 intact (18 \xA4 \xE0 l\u2019extraction).",
    value: 18,
    weight: 25,
    color: "#f59e0b",
    accentColor: "#fde68a",
    energyBoost: 0
  },
  CAPACITOR: {
    kind: "CAPACITOR",
    name: "Capsule d\u2019\xE9nergie",
    shortLabel: "CAP",
    description: "Cellule de r\xE9serve scell\xE9e (8 \xA4 \xE0 l\u2019extraction).",
    value: 8,
    weight: 25,
    color: "#06b6d4",
    accentColor: "#a5f3fc",
    energyBoost: 15
  }
};
var VALID_LOOT_KIND_SET = new Set(LOOT_KINDS);
function isLootKind(value) {
  return typeof value === "string" && VALID_LOOT_KIND_SET.has(value);
}
function sanitizeLootList(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const entry of raw) {
    if (out.length >= MAX_LOOT_ITEMS_PER_MISSION) break;
    if (isLootKind(entry)) {
      out.push(entry);
    }
  }
  return out;
}
function computeLootCredits(kinds) {
  let total = 0;
  for (const k of kinds.slice(0, MAX_LOOT_ITEMS_PER_MISSION)) {
    const def = LOOT_CATALOG[k];
    if (def) total += def.value;
  }
  return Math.min(MAX_LOOT_CREDITS_PER_MISSION, Math.max(0, Math.floor(total)));
}

// src/economy/kits.ts
var KIT_LIMITS = {
  /** Stock maximal par type de dotation (évite la thésaurisation illimité). */
  maxStockPerKit: 10,
  /** Quantité maximale par achat. */
  maxPerPurchase: 3,
  /** Taille maximale d'équipe déclarée au lancement. */
  maxDeployed: 3
};
var STANDARD_ISSUE_LOADOUTS = ["HEAVY_RIVETER", "FOREMAN_CUTTER"];
var KIT_CATALOG = [
  { loadoutId: "TORCH_PURGER", name: "Chalumeau Purgeur", price: 15 },
  { loadoutId: "BREACH_SAW", name: "Scie de Br\xE8che", price: 15 },
  { loadoutId: "ROTARY_AUTOCANNON", name: "Autocanon Rotatif", price: 20 },
  { loadoutId: "DUAL_SHEARS", name: "Doubles Cisailles", price: 20 },
  { loadoutId: "RAM_SHIELD", name: "B\xE9lier Pneumatique", price: 25 },
  { loadoutId: "CEM_OPERATOR", name: "Pique & Modules CEM", price: 30 },
  { loadoutId: "PULSE_CARBINE", name: "Carabine \xE0 Impulsions \xAB Lyre \xBB", price: 15 },
  { loadoutId: "ARC_PROJECTOR", name: "Projecteur \xE0 Arc \xAB Voltigeur \xBB", price: 20 },
  { loadoutId: "CRYO_FLECHETTE", name: "Fusil \xE0 Fl\xE9chettes Cryo", price: 20 },
  { loadoutId: "COHERENT_BEAM", name: "Faisceau Coh\xE9rent L-9", price: 20 },
  { loadoutId: "SONIC_CANNON", name: "Canon Sonique \xAB Glas \xBB", price: 20 },
  { loadoutId: "HELIO_PLASMA", name: "Torche Plasma H\xE9liaque", price: 25 },
  { loadoutId: "THERMAL_LANCE", name: "Projecteur Thermique \xAB Arc-Bleu \xBB", price: 25 },
  { loadoutId: "SWARM_MISSILES", name: "Nu\xE9e de Micro-Missiles \xAB Frelon \xBB", price: 25 },
  { loadoutId: "MAG_RAIL", name: "Fusil Magn\xE9tique \xAB Aiguillon \xBB", price: 25 },
  { loadoutId: "GRAVITY_LANCE", name: "Lance \xE0 Singularit\xE9", price: 25 }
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
function settleKits(deployedRaw, survivorsRaw, salvagersAlive) {
  var _a;
  const deployed = sanitizeKitList(deployedRaw);
  const survivors = sanitizeKitList(survivorsRaw);
  const available = countList(deployed);
  const cap = Math.max(0, Math.floor(Number.isFinite(salvagersAlive) ? salvagersAlive : 0));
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
  const owned = kit ? kitCount(stock, kit.loadoutId) : 0;
  const decision = computeConsumableUnlockState({
    spec: kit ? {
      id: kit.loadoutId,
      name: kit.name,
      price: kit.price,
      maxStock: KIT_LIMITS.maxStockPerKit,
      maxPerPurchase: KIT_LIMITS.maxPerPurchase,
      unlocked: roleUnlocked,
      lockedErrorCode: "ROLE_LOCKED",
      lockedMessage: `Qualification verrouill\xE9e : terminez les contrats requis avant d\u2019acheter des ${kit.name}.`,
      unlockRequirementText: `Qualification requise avant d\u2019acheter des ${kit.name}.`,
      unitLabelPlural: kit.name
    } : null,
    unknownCode: "UNKNOWN_KIT",
    unknownMessage: "Dotation inconnue.",
    quantityRaw,
    balance,
    ownedCount: owned
  });
  if (!decision.ok) {
    return {
      ok: false,
      kit,
      quantity: decision.quantity,
      price: 0,
      errorCode: decision.errorCode,
      message: decision.message
    };
  }
  return {
    ok: true,
    kit,
    quantity: decision.quantity,
    price: decision.price,
    message: `${decision.quantity} \xD7 ${kit.name} ajout\xE9${decision.quantity > 1 ? "s" : ""} \xE0 l\u2019armurerie pour ${decision.price} \xA4.`
  };
}
function applyKitBudget(loadoutByCode, codes, stock, lent = {}, fallback = "HEAVY_RIVETER") {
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

// src/economy/armors.ts
var ARMOR_LIMITS = {
  /** Stock maximal par catégorie d'armure. */
  maxStockPerArmor: 10,
  /** Quantité maximale par achat. */
  maxPerPurchase: 3,
  /** Taille maximale d'équipe déployée. */
  maxDeployed: 3
};
var ARMOR_KIT_CATALOG = [
  {
    armorId: "LIGHT",
    storageKey: "armor:LIGHT",
    name: "Combinaison \xAB P\xE9trel \xBB (L\xE9g\xE8re)",
    price: 15,
    requiredLevels: 0
  },
  {
    armorId: "HEAVY",
    storageKey: "armor:HEAVY",
    name: "Exosquelette \xAB Cargo MK-IV \xBB (Lourde)",
    price: 25,
    requiredLevels: 0
  },
  {
    armorId: "SUPER_HEAVY",
    storageKey: "armor:SUPER_HEAVY",
    name: "Ch\xE2ssis \xAB Colosse \xBB (Super-Lourde)",
    price: 40,
    requiredLevels: 2
  }
];
var ARMOR_KIT_BY_ID = new Map(
  ARMOR_KIT_CATALOG.map((a) => [a.armorId, a])
);
var ARMOR_KIT_BY_STORAGE_KEY = new Map(
  ARMOR_KIT_CATALOG.map((a) => [a.storageKey, a])
);
function getArmorKitDef(id) {
  var _a, _b;
  if (typeof id !== "string") return null;
  return (_b = (_a = ARMOR_KIT_BY_ID.get(id)) != null ? _a : ARMOR_KIT_BY_STORAGE_KEY.get(id)) != null ? _b : null;
}
function isConsumableArmor(id) {
  return getArmorKitDef(id) !== null;
}
function armorCount(stock, id) {
  const n = stock == null ? void 0 : stock[id];
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}
function sanitizeArmorStock(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const o = raw;
  for (const def of ARMOR_KIT_CATALOG) {
    const direct = o[def.armorId];
    const prefixed = o[def.storageKey];
    const n = typeof direct === "number" ? direct : prefixed;
    if (typeof n === "number" && Number.isFinite(n) && n > 0) {
      out[def.armorId] = Math.floor(n);
    }
  }
  return out;
}
function armorStockToStorageEntries(stock) {
  const out = {};
  for (const def of ARMOR_KIT_CATALOG) {
    const n = armorCount(stock, def.armorId);
    if (n > 0) out[def.storageKey] = n;
  }
  return out;
}
function sanitizeArmorList(raw, max = ARMOR_LIMITS.maxDeployed) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const id of raw) {
    if (out.length >= max) break;
    const def = getArmorKitDef(id);
    if (def) out.push(def.armorId);
  }
  return out;
}
function countArmorList(list) {
  var _a;
  const counts = /* @__PURE__ */ new Map();
  for (const id of list) counts.set(id, ((_a = counts.get(id)) != null ? _a : 0) + 1);
  return counts;
}
function missingArmors(stock, list) {
  const missing = [];
  for (const [id, need] of countArmorList(list)) {
    const lack = need - armorCount(stock, id);
    for (let i = 0; i < lack; i += 1) missing.push(id);
  }
  return missing;
}
function withdrawArmors(stock, list) {
  const next = __spreadValues({}, sanitizeArmorStock(stock));
  for (const [id, n] of countArmorList(list)) {
    next[id] = Math.max(0, armorCount(next, id) - n);
  }
  return sanitizeArmorStock(next);
}
function depositArmors(stock, list) {
  const next = __spreadValues({}, sanitizeArmorStock(stock));
  for (const [id, n] of countArmorList(list)) {
    next[id] = armorCount(next, id) + n;
  }
  return sanitizeArmorStock(next);
}
function settleArmors(deployedRaw, survivorsRaw, salvagersAlive) {
  var _a;
  const deployed = sanitizeArmorList(deployedRaw);
  const survivors = sanitizeArmorList(survivorsRaw);
  const available = countArmorList(deployed);
  const cap = Math.max(0, Math.floor(Number.isFinite(salvagersAlive) ? salvagersAlive : 0));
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
function evaluateArmorPurchase(armorId, quantityRaw, balance, stock, completedLevels) {
  const armor = getArmorKitDef(armorId);
  const owned = armor ? armorCount(stock, armor.armorId) : 0;
  const reqText = armor ? formatContractUnlockRequirement(armor.requiredLevels, completedLevels) : "";
  const decision = computeConsumableUnlockState({
    spec: armor ? {
      id: armor.armorId,
      name: armor.name,
      price: armor.price,
      maxStock: ARMOR_LIMITS.maxStockPerArmor,
      maxPerPurchase: ARMOR_LIMITS.maxPerPurchase,
      unlocked: completedLevels >= armor.requiredLevels,
      lockedErrorCode: "LEVEL_LOCKED",
      lockedMessage: reqText,
      unlockRequirementText: reqText,
      unitLabelPlural: armor.name
    } : null,
    unknownCode: "UNKNOWN_ARMOR",
    unknownMessage: "Armure inconnue.",
    quantityRaw,
    balance,
    ownedCount: owned
  });
  if (!decision.ok) {
    return {
      ok: false,
      armor,
      quantity: decision.quantity,
      price: 0,
      errorCode: decision.errorCode,
      message: decision.message
    };
  }
  return {
    ok: true,
    armor,
    quantity: decision.quantity,
    price: decision.price,
    message: `${decision.quantity} \xD7 ${armor.name} ajout\xE9${decision.quantity > 1 ? "s" : ""} \xE0 l\u2019armurerie pour ${decision.price} \xA4.`
  };
}
function applyArmorBudget(desired, activeCodes, stock, lent = {}) {
  var _a;
  const remStock = __spreadValues({}, sanitizeArmorStock(stock));
  const remLent = __spreadValues({}, sanitizeArmorStock(lent));
  const map = __spreadValues({}, desired);
  const deployed = [];
  const lentCodes = [];
  const downgradedCodes = [];
  for (const code of activeCodes) {
    const id = (_a = desired[code]) != null ? _a : "MEDIUM";
    if (!isConsumableArmor(id)) continue;
    if (armorCount(remLent, id) > 0) {
      remLent[id] = armorCount(remLent, id) - 1;
      lentCodes.push(code);
    } else if (armorCount(remStock, id) > 0) {
      remStock[id] = armorCount(remStock, id) - 1;
      deployed.push(id);
    } else {
      map[code] = "MEDIUM";
      downgradedCodes.push(code);
    }
  }
  return { map, deployed, lentCodes, downgradedCodes };
}
function armorsValue(list) {
  return list.reduce((sum, id) => {
    var _a, _b;
    return sum + ((_b = (_a = getArmorKitDef(id)) == null ? void 0 : _a.price) != null ? _b : 0);
  }, 0);
}

// src/economy/rules.ts
var ECONOMY_LIMITS = {
  /** Durée de validité d'un jeton de contrat (tolère une coupure réseau en fin de partie). */
  runTtlMs: 3 * 60 * 60 * 1e3,
  /** Durée minimale plausible d'une victoire, par type de contrat. */
  minRunMs: {
    /** Chantier court sans ennemi (Tuto I). */
    tutorialShort: 1e4,
    /** Modules de combat (Tuto II à IV). */
    tutorial: 2e4,
    /** Contrats procéduraux par palier (tier 1..5). */
    proceduralByTier: [35e3, 45e3, 55e3, 65e3, 75e3]
  },
  /** Victoires récompensées max par heure glissante et par joueur. */
  maxRewardedRunsPerHour: 12,
  /** Contrats procéduraux récompensés : jusqu'à max(base, plus haut validé + marge). */
  procBaseCount: 10,
  procSlack: 5,
  procMaxNumber: 1e5,
  /** Bornes globales des valeurs de fin de partie (affinées par contrat dans `missionOutcomeBounds`). */
  maxKills: 60,
  maxSquad: 3,
  maxTurns: 150,
  /** Plafond de l'import unique de l'ancienne économie locale (< moitié du catalogue, hors rôles). */
  legacyImportCap: 500
};
var TUTORIAL_BY_ID = new Map(TUTORIAL_MISSION_META.map((m) => [m.id, m]));
function parseMissionKey(raw) {
  if (typeof raw !== "string" || raw.length > 64) return null;
  const sep = raw.indexOf(":");
  if (sep <= 0) return null;
  const prefix = raw.slice(0, sep);
  const rest = raw.slice(sep + 1);
  if (prefix === "tuto") {
    return TUTORIAL_BY_ID.has(rest) ? { key: raw, kind: "tutorial", tier: 1 } : null;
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
    const hasNoEnemies = def !== void 0 && def.initialBlipCount === 0 && def.maxActiveSpored === 0 && def.reinforcePerTurn === 0;
    return hasNoEnemies ? ECONOMY_LIMITS.minRunMs.tutorialShort : ECONOMY_LIMITS.minRunMs.tutorial;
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
    const maxSquad = Math.min(ECONOMY_LIMITS.maxSquad, Math.max(1, def.salvagerCount));
    const reinforce = def.reinforcePerTurn;
    const maxActive = def.maxActiveSpored;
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
  const profile = computeDifficultyProfile((_a = mission.missionNumber) != null ? _a : 1);
  const plausibleEnemies = profile.initialBlipCount * profile.maxBlipSize + profile.maxActiveSpored + profile.reinforcePerTurn * 6 + 4;
  return {
    maxKills: Math.min(ECONOMY_LIMITS.maxKills, plausibleEnemies),
    maxSquad: ECONOMY_LIMITS.maxSquad,
    maxTurns: ECONOMY_LIMITS.maxTurns
  };
}
function sanitizeLootOutcome(rawOutcome, mission, salvagersAlive) {
  if ((mission == null ? void 0 : mission.kind) === "tutorial") return [];
  if (salvagersAlive !== void 0 && salvagersAlive <= 0) return [];
  const rawLoot = rawOutcome && typeof rawOutcome === "object" ? rawOutcome.loot : null;
  return sanitizeLootList(rawLoot);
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
  const aliveRaw = o.salvagersAlive;
  return {
    kills: clampInt(o.kills, 0, bounds.maxKills),
    salvagersAlive: clampInt(aliveRaw, 0, squadTotal),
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
    salvagersAlive: outcome.salvagersAlive,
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
function isRoleUnlockedForKits(loadoutId, _ownedIds, validatedKeys) {
  return isConsumableRoleUnlocked(loadoutId, progressionFromKeys(validatedKeys));
}
var COSMETIC_POOL = SHOP_CATALOG_META.map((i) => i.id);
var BOOSTERS = [
  {
    id: "conteneur-scelle",
    name: "Conteneur Scell\xE9 du Consortium",
    description: "Contient une finition d\u2019outil ou une livr\xE9e de consortium au hasard. Les plus rares ont moins de chances de sortir ; un doublon est converti en Cr\xE9dits.",
    icon: "\u{1F4E6}",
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
