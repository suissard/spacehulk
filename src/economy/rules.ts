/**
 * Règles économiques partagées front ⇄ serveur.
 *
 * Ce module est importé par le front ET bundlé (esbuild → CommonJS) dans
 * `server/pb_hooks/lib/economy.cjs` pour les routes PocketBase. Il doit rester
 * pur : aucun accès DOM, réseau ou stockage, aucun état global.
 *
 * Le serveur fait foi : prix, prérequis, barème et tirages sont toujours
 * recalculés ici côté serveur, jamais acceptés depuis le client.
 */
import { computeDifficultyProfile } from '../game/generator/difficulty';
import {
  ECONOMY_SCHEMA_VERSION,
  SHOP_CATALOG_META,
  calculateMissionReward,
  getShopItemMetaById,
  getShopItemMetaState,
  purchaseShopItemMeta,
  type EconomyData,
  type MissionRewardBreakdown,
  type PurchaseErrorCode,
  type ShopItemMeta,
} from './catalogMeta';
import { CLASSIC_MISSION_META, TUTORIAL_MISSION_META } from './missionMeta';
import { PROGRESSION_SCHEMA_VERSION, type ProgressionData } from '../utils/progression';
import { isLoadoutUnlocked } from '../game/unlocks';
import type { ArmorId, LoadoutId } from '../game/types';

export * from './kits';
export * from './armors';

export const ECONOMY_LIMITS = {
  /** Durée de validité d'un jeton de contrat (tolère une coupure réseau en fin de partie). */
  runTtlMs: 3 * 60 * 60 * 1000,
  /** Durée minimale plausible d'une victoire, par type de contrat. */
  minRunMs: {
    /** Chantier court sans ennemi (Tuto I). */
    tutorialShort: 10_000,
    /** Modules de combat (Tuto II à IV). */
    tutorial: 20_000,
    /** Contrats classiques (I à IV). */
    classic: 45_000,
    /** Contrats procéduraux par palier (tier 1..5). */
    proceduralByTier: [35_000, 45_000, 55_000, 65_000, 75_000] as readonly number[],
  },
  /** Victoires récompensées max par heure glissante et par joueur. */
  maxRewardedRunsPerHour: 12,
  /** Contrats procéduraux récompensés : jusqu'à max(base, plus haut validé + marge). */
  procBaseCount: 10,
  procSlack: 5,
  procMaxNumber: 100_000,
  /** Bornes globales des valeurs de fin de partie (affinées par contrat dans `missionOutcomeBounds`). */
  maxKills: 60,
  maxSquad: 5,
  maxTurns: 150,
  /** Plafond de l'import unique de l'ancienne économie locale (< moitié du catalogue, hors rôles). */
  legacyImportCap: 500,
} as const;

// ---------------------------------------------------------------------------
// Contrats
// ---------------------------------------------------------------------------

export type MissionKind = 'tutorial' | 'procedural' | 'classic';

export interface ParsedMissionKey {
  key: string;
  kind: MissionKind;
  missionNumber?: number;
  tier: number;
}

const TUTORIAL_BY_ID = new Map(TUTORIAL_MISSION_META.map((m) => [m.id, m]));
const CLASSIC_BY_ID = new Map(CLASSIC_MISSION_META.map((m) => [m.id, m]));

/** Valide une clé de contrat (`tuto:<id>`, `classic:<id>`, `proc:<n>`). */
export function parseMissionKey(raw: unknown): ParsedMissionKey | null {
  if (typeof raw !== 'string' || raw.length > 64) return null;
  const sep = raw.indexOf(':');
  if (sep <= 0) return null;
  const prefix = raw.slice(0, sep);
  const rest = raw.slice(sep + 1);
  if (prefix === 'tuto') {
    return TUTORIAL_BY_ID.has(rest) ? { key: raw, kind: 'tutorial', tier: 1 } : null;
  }
  if (prefix === 'classic') {
    return CLASSIC_BY_ID.has(rest) ? { key: raw, kind: 'classic', tier: 1 } : null;
  }
  if (prefix === 'proc') {
    if (!/^[1-9][0-9]{0,5}$/.test(rest)) return null;
    const n = Number(rest);
    if (n > ECONOMY_LIMITS.procMaxNumber) return null;
    return {
      key: raw,
      kind: 'procedural',
      missionNumber: n,
      tier: computeDifficultyProfile(n).tier,
    };
  }
  return null;
}

/** Progression minimale reconstruite à partir des clés de contrats validés par le serveur. */
export function progressionFromKeys(keys: readonly string[]): ProgressionData {
  const completed: ProgressionData['completed'] = {};
  for (const key of keys) {
    completed[key] = {
      missionKey: key,
      bestTurns: 1,
      bestKills: 0,
      bestSalvagersAlive: 0,
      completions: 1,
      lastCompletedAt: '1970-01-01T00:00:00.000Z',
    };
  }
  return { version: PROGRESSION_SCHEMA_VERSION, completed };
}

export interface Eligibility {
  ok: boolean;
  reason?: string;
}

/**
 * Un contrat ne peut être récompensé que s'il est atteignable depuis la
 * progression validée par le serveur (empêche de « sauter » au contrat 5000).
 */
export function checkMissionEligibility(
  mission: ParsedMissionKey,
  validatedKeys: readonly string[],
): Eligibility {
  if (mission.kind !== 'procedural') return { ok: true };
  let highest = 0;
  for (const key of validatedKeys) {
    if (!key.startsWith('proc:')) continue;
    const n = Number(key.slice(5));
    if (Number.isFinite(n) && n > highest) highest = n;
  }
  const limit = Math.max(ECONOMY_LIMITS.procBaseCount, highest + ECONOMY_LIMITS.procSlack);
  if ((mission.missionNumber ?? 0) > limit) {
    return {
      ok: false,
      reason: `Secteur ${mission.missionNumber} hors de portée de votre progression validée (max ${limit}).`,
    };
  }
  return { ok: true };
}

export function minRunDurationMs(mission: ParsedMissionKey): number {
  if (mission.kind === 'tutorial') {
    const def = TUTORIAL_BY_ID.get(mission.key.slice(5));
    const hasNoEnemies =
      def !== undefined &&
      def.initialBlipCount === 0 &&
      def.maxActiveSpored === 0 &&
      def.reinforcePerTurn === 0;
    return hasNoEnemies ? ECONOMY_LIMITS.minRunMs.tutorialShort : ECONOMY_LIMITS.minRunMs.tutorial;
  }
  if (mission.kind === 'classic') {
    return ECONOMY_LIMITS.minRunMs.classic;
  }
  const byTier = ECONOMY_LIMITS.minRunMs.proceduralByTier;
  const idx = Math.max(0, Math.min(byTier.length - 1, Math.floor(mission.tier) - 1));
  return byTier[idx];
}

export interface MissionOutcomeBounds {
  maxKills: number;
  maxSquad: number;
  maxTurns: number;
}

/**
 * Calcule les bornes plausibles de fin de partie pour un contrat donné
 * (nombre d'ennemis plausible + marge, taille d'équipe, nombre de tours).
 * Toute valeur client hors bornes est écrêtée dans `sanitizeOutcome`.
 */
export function missionOutcomeBounds(mission: ParsedMissionKey): MissionOutcomeBounds {
  if (mission.kind === 'tutorial') {
    const def = TUTORIAL_BY_ID.get(mission.key.slice(5));
    if (!def) {
      return {
        maxKills: ECONOMY_LIMITS.maxKills,
        maxSquad: ECONOMY_LIMITS.maxSquad,
        maxTurns: 60,
      };
    }
    const maxSquad = Math.min(ECONOMY_LIMITS.maxSquad, Math.max(1, def.salvagerCount));
    const reinforce = def.reinforcePerTurn;
    const maxActive = def.maxActiveSpored;
    const maxBlipSize = def.maxBlipSize;
    let maxKills: number;
    if (def.initialBlipCount === 0 && reinforce === 0 && maxActive === 0) {
      maxKills = 0;
    } else if (def.winType === 'KILL_COUNT') {
      maxKills = def.winTarget + 3;
    } else {
      maxKills = def.initialBlipCount * maxBlipSize + reinforce * 6 + 2;
    }
    return {
      maxKills: Math.min(ECONOMY_LIMITS.maxKills, maxKills),
      maxSquad,
      maxTurns: 60,
    };
  }

  if (mission.kind === 'classic') {
    const def = CLASSIC_BY_ID.get(mission.key.slice(8));
    if (!def) {
      return {
        maxKills: ECONOMY_LIMITS.maxKills,
        maxSquad: ECONOMY_LIMITS.maxSquad,
        maxTurns: 120,
      };
    }
    const maxSquad = Math.min(ECONOMY_LIMITS.maxSquad, Math.max(1, def.salvagerCount));
    let maxKills: number;
    if (def.winType === 'KILL_COUNT') {
      maxKills = def.winTarget + 5;
    } else if (def.winType === 'SURVIVE_TURNS') {
      maxKills = def.initialBlipCount * 3 + def.winTarget * 4 + (def.myceliumMother ? 1 : 0) + 5;
    } else {
      maxKills = def.initialBlipCount * 3 + 24;
    }
    const maxTurns = def.winType === 'SURVIVE_TURNS' ? def.winTarget + 4 : 120;
    return {
      maxKills: Math.min(ECONOMY_LIMITS.maxKills, maxKills),
      maxSquad,
      maxTurns: Math.min(ECONOMY_LIMITS.maxTurns, maxTurns),
    };
  }

  const profile = computeDifficultyProfile(mission.missionNumber ?? 1);
  const plausibleEnemies =
    profile.initialBlipCount * profile.maxBlipSize +
    profile.maxActiveSpored +
    profile.reinforcePerTurn * 6 +
    4;
  return {
    maxKills: Math.min(ECONOMY_LIMITS.maxKills, plausibleEnemies),
    maxSquad: ECONOMY_LIMITS.maxSquad,
    maxTurns: ECONOMY_LIMITS.maxTurns,
  };
}

export interface MissionOutcome {
  kills: number;
  salvagersAlive: number;
  squadTotal: number;
  turns: number;
  /** Dotations portées par les Ferrailleurs survivants (rendues au stock). */
  survivingKits?: LoadoutId[];
  /** Armures consommables portées par les Ferrailleurs survivants (rendues au stock). */
  survivingArmors?: ArmorId[];
}

function clampInt(v: unknown, min: number, max: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : min;
  return Math.max(min, Math.min(max, n));
}

/**
 * Assainit et écrête (sans rejeter) les valeurs de fin de partie envoyées par le client.
 * Si `mission` est fourni, utilise ses bornes spécifiques (`missionOutcomeBounds`).
 */
export function sanitizeOutcome(raw: unknown, mission?: ParsedMissionKey): MissionOutcome {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const bounds: MissionOutcomeBounds = mission
    ? missionOutcomeBounds(mission)
    : {
        maxKills: ECONOMY_LIMITS.maxKills,
        maxSquad: ECONOMY_LIMITS.maxSquad,
        maxTurns: ECONOMY_LIMITS.maxTurns,
      };
  const squadTotal = clampInt(o.squadTotal, 1, bounds.maxSquad);
  const aliveRaw = o.salvagersAlive;
  return {
    kills: clampInt(o.kills, 0, bounds.maxKills),
    salvagersAlive: clampInt(aliveRaw, 0, squadTotal),
    squadTotal,
    turns: clampInt(o.turns, 1, bounds.maxTurns),
  };
}

export function computeServerReward(
  mission: ParsedMissionKey,
  isFirstClear: boolean,
  rawOutcome: unknown,
): MissionRewardBreakdown {
  const outcome = sanitizeOutcome(rawOutcome, mission);
  return calculateMissionReward({
    isTutorial: mission.kind === 'tutorial',
    isProcedural: mission.kind === 'procedural',
    tier: mission.tier,
    isFirstClear,
    kills: outcome.kills,
    salvagersAlive: outcome.salvagersAlive,
    squadTotal: outcome.squadTotal,
  });
}

// ---------------------------------------------------------------------------
// Comptoir
// ---------------------------------------------------------------------------

export interface PurchaseDecision {
  ok: boolean;
  item: ShopItemMeta | null;
  price: number;
  errorCode?: PurchaseErrorCode;
  message: string;
}

/** Décide d'un achat à partir de l'état serveur (solde, inventaire, contrats validés). */
export function evaluatePurchase(
  itemId: unknown,
  balance: number,
  ownedIds: readonly string[],
  validatedKeys: readonly string[],
): PurchaseDecision {
  const id = typeof itemId === 'string' ? itemId : '';
  const economy: EconomyData = {
    version: ECONOMY_SCHEMA_VERSION,
    balance,
    totalEarned: balance,
    purchasedIds: ownedIds.filter((x) => getShopItemMetaById(x) !== null),
  };
  const res = purchaseShopItemMeta(economy, id, progressionFromKeys(validatedKeys));
  return {
    ok: res.ok,
    item: res.item,
    price: res.item?.price ?? 0,
    errorCode: res.errorCode,
    message: res.message,
  };
}

/**
 * Qualification utilisable pour les dotations : débloquée par les contrats validés
 * par le serveur ou par une licence `role:*` acquise.
 */
export function isRoleUnlockedForKits(
  loadoutId: LoadoutId,
  ownedIds: readonly string[],
  validatedKeys: readonly string[],
): boolean {
  const purchased: LoadoutId[] = [];
  for (const id of ownedIds) {
    const item = getShopItemMetaById(id);
    if (item?.loadoutId) purchased.push(item.loadoutId);
  }
  return isLoadoutUnlocked(loadoutId, progressionFromKeys(validatedKeys), purchased);
}

// ---------------------------------------------------------------------------
// Conteneurs scellés (boosters)
// ---------------------------------------------------------------------------

export interface BoosterDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  price: number;
  /** Objets tirables. */
  pool: readonly string[];
  /** Part du prix de l'objet remboursée en ¤ si l'objet est déjà possédé. */
  duplicateRefundRate: number;
}

const COSMETIC_POOL = SHOP_CATALOG_META.filter((i) => i.category !== 'roles').map((i) => i.id);

export const BOOSTERS: readonly BoosterDef[] = [
  {
    id: 'conteneur-scelle',
    name: 'Conteneur Scellé du Consortium',
    description:
      'Contient une finition d’outil ou une livrée de consortium au hasard. Les plus rares ont moins de chances de sortir ; un doublon est converti en Crédits.',
    icon: '📦',
    price: 90,
    pool: COSMETIC_POOL,
    duplicateRefundRate: 0.5,
  },
];

export function getBoosterById(id: unknown): BoosterDef | null {
  return BOOSTERS.find((b) => b.id === id) ?? null;
}

/**
 * Poids de tirage : inversement proportionnel au prix (le précieux est rare).
 * Lorsque `validatedKeys` est fourni, seuls les cosmétiques dont les prérequis
 * (`requiredLevels` / `requiredLoadout`) sont satisfaits peuvent être tirés.
 */
export function boosterWeights(
  booster: BoosterDef,
  validatedKeys?: readonly string[],
  ownedIds: readonly string[] = [],
): { itemId: string; weight: number }[] {
  const progression = validatedKeys ? progressionFromKeys(validatedKeys) : null;
  const probeEconomy: EconomyData | null = progression
    ? {
        version: ECONOMY_SCHEMA_VERSION,
        balance: Number.MAX_SAFE_INTEGER,
        totalEarned: Number.MAX_SAFE_INTEGER,
        purchasedIds: ownedIds.filter((x) => getShopItemMetaById(x) !== null),
      }
    : null;

  const eligible = booster.pool
    .map((itemId) => getShopItemMetaById(itemId))
    .filter((item): item is ShopItemMeta => {
      if (!item) return false;
      if (!progression || !probeEconomy) return true;
      const evalState = getShopItemMetaState(item, probeEconomy, progression);
      return evalState.status !== 'locked';
    });

  const source =
    eligible.length > 0
      ? eligible
      : booster.pool
          .map((itemId) => getShopItemMetaById(itemId))
          .filter((item): item is ShopItemMeta => item !== null);

  return source.map((item) => ({
    itemId: item.id,
    weight: Math.max(1, Math.round(12_000 / item.price)),
  }));
}

export interface BoosterRoll {
  itemId: string;
  duplicate: boolean;
  refund: number;
}

/**
 * Tire un objet. `rng` doit renvoyer un flottant uniforme dans [0, 1).
 * Si `validatedKeys` est fourni (obligatoire côté serveur), respecte les prérequis
 * de contrat et de rôle de chaque cosmétique.
 */
export function rollBooster(
  booster: BoosterDef,
  ownedIds: readonly string[],
  rng: () => number,
  validatedKeys?: readonly string[],
): BoosterRoll {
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
  const price = getShopItemMetaById(picked.itemId)?.price ?? 0;
  return {
    itemId: picked.itemId,
    duplicate,
    refund: duplicate ? Math.floor(price * booster.duplicateRefundRate) : 0,
  };
}

// ---------------------------------------------------------------------------
// Import unique de l'ancienne économie locale
// ---------------------------------------------------------------------------

export interface LegacyImport {
  itemIds: string[];
  balance: number;
}

export type LegacyImportErrorCode =
  | 'LEGACY_IMPORT_DISABLED'
  | 'LEGACY_IMPORT_UNTIL_INVALID'
  | 'LEGACY_IMPORT_EXPIRED'
  | 'LEGACY_ALREADY_IMPORTED';

export type LegacyImportAvailability =
  | { ok: true }
  | { ok: false; status: number; code: LegacyImportErrorCode; message: string };

/**
 * Vérifie côté serveur si la route `/api/economy/legacy-import` est ouverte.
 * Désactivée par défaut : requiert `LEGACY_IMPORT_ENABLED=1` ET une date limite
 * ISO valide `LEGACY_IMPORT_UNTIL` non dépassée.
 */
export function evaluateLegacyImportAvailability(
  env: { enabled?: string | null; until?: string | null },
  nowMs: number = Date.now(),
): LegacyImportAvailability {
  const flag = (env.enabled ?? '').trim().toLowerCase();
  if (flag !== '1' && flag !== 'true') {
    return {
      ok: false,
      status: 403,
      code: 'LEGACY_IMPORT_DISABLED',
      message: 'L’import d’ancienne économie locale est désactivé sur ce serveur.',
    };
  }
  const rawUntil = (env.until ?? '').trim();
  if (!rawUntil) {
    return {
      ok: false,
      status: 403,
      code: 'LEGACY_IMPORT_UNTIL_INVALID',
      message: 'Date limite d’import manquante (variable serveur LEGACY_IMPORT_UNTIL requise).',
    };
  }
  const normalizedUntil = /^\d{4}-\d{2}-\d{2}$/.test(rawUntil)
    ? `${rawUntil}T23:59:59.999Z`
    : rawUntil;
  const deadlineMs = Date.parse(normalizedUntil);
  if (!Number.isFinite(deadlineMs)) {
    return {
      ok: false,
      status: 403,
      code: 'LEGACY_IMPORT_UNTIL_INVALID',
      message: 'Date limite d’import invalide (LEGACY_IMPORT_UNTIL doit être une date ISO-8601).',
    };
  }
  if (nowMs > deadlineMs) {
    return {
      ok: false,
      status: 410,
      code: 'LEGACY_IMPORT_EXPIRED',
      message: 'La période d’import de l’ancienne économie locale est expirée.',
    };
  }
  return { ok: true };
}

/**
 * Convertit l'ancienne économie locale (non vérifiable) en crédit plafonné :
 * - exclut toujours les rôles (`role:*`) ;
 * - n'importe que les cosmétiques dont les prérequis de contrat sont satisfaits
 *   (mêmes règles que `/shop/buy`, à partir des contrats validés par le serveur) ;
 * - objets les moins chers d'abord tant que leur valeur cumulée tient sous le
 *   plafond, puis le solde dans la marge restante.
 */
export function computeLegacyImport(
  raw: unknown,
  validatedKeys: readonly string[] = [],
  ownedIds: readonly string[] = [],
  cap: number = ECONOMY_LIMITS.legacyImportCap,
): LegacyImport {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const ids = Array.isArray(o.purchasedIds) ? o.purchasedIds : [];
  const progression = progressionFromKeys(validatedKeys);
  const probeEconomy: EconomyData = {
    version: ECONOMY_SCHEMA_VERSION,
    balance: Number.MAX_SAFE_INTEGER,
    totalEarned: Number.MAX_SAFE_INTEGER,
    purchasedIds: ownedIds.filter((x) => getShopItemMetaById(x) !== null),
  };
  const items = Array.from(new Set(ids))
    .map((id) => getShopItemMetaById(String(id)))
    .filter((item): item is ShopItemMeta => {
      if (!item) return false;
      if (item.category === 'roles' || item.id.startsWith('role:')) return false;
      return getShopItemMetaState(item, probeEconomy, progression).status === 'available';
    })
    .sort((a, b) => a.price - b.price);
  let spent = 0;
  const itemIds: string[] = [];
  for (const item of items) {
    if (spent + item.price > cap) break;
    spent += item.price;
    itemIds.push(item.id);
  }
  const balance = clampInt(o.balance, 0, Math.max(0, cap - spent));
  return { itemIds, balance };
}
