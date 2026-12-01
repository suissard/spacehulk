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
import { MISSIONS } from '../game/missions';
import {
  ECONOMY_SCHEMA_VERSION,
  SHOP_CATALOG,
  calculateMissionReward,
  getShopItemById,
  getShopItemState,
  purchaseShopItem,
  type EconomyData,
  type MissionRewardBreakdown,
  type PurchaseErrorCode,
  type ShopItemDef,
} from '../game/shop';
import { TUTORIAL_MISSIONS } from '../game/tutorial';
import { PROGRESSION_SCHEMA_VERSION, type ProgressionData } from '../utils/progression';

export const ECONOMY_LIMITS = {
  /** Durée de validité d'un jeton de mission (tolère une coupure réseau en fin de partie). */
  runTtlMs: 3 * 60 * 60 * 1000,
  /** Durée minimale plausible d'une victoire. */
  minRunMs: { tutorial: 30_000, standard: 90_000 },
  /** Victoires récompensées max par heure glissante et par joueur. */
  maxRewardedRunsPerHour: 12,
  /** Missions procédurales récompensées : jusqu'à max(base, plus haute validée + marge). */
  procBaseCount: 10,
  procSlack: 5,
  procMaxNumber: 100_000,
  /** Bornes des valeurs de fin de partie envoyées par le client. */
  maxKills: 80,
  maxSquad: 5,
  maxTurns: 500,
  /** Plafond de l'import unique de l'ancienne économie locale (< moitié du catalogue, hors rôles). */
  legacyImportCap: 500,
} as const;

// ---------------------------------------------------------------------------
// Missions
// ---------------------------------------------------------------------------

export type MissionKind = 'tutorial' | 'procedural' | 'classic';

export interface ParsedMissionKey {
  key: string;
  kind: MissionKind;
  missionNumber?: number;
  tier: number;
}

const TUTORIAL_IDS = new Set(TUTORIAL_MISSIONS.map((m) => m.id));
const CLASSIC_IDS = new Set(MISSIONS.map((m) => m.id));

/** Valide une clé de mission (`tuto:<id>`, `classic:<id>`, `proc:<n>`). */
export function parseMissionKey(raw: unknown): ParsedMissionKey | null {
  if (typeof raw !== 'string' || raw.length > 64) return null;
  const sep = raw.indexOf(':');
  if (sep <= 0) return null;
  const prefix = raw.slice(0, sep);
  const rest = raw.slice(sep + 1);
  if (prefix === 'tuto') {
    return TUTORIAL_IDS.has(rest) ? { key: raw, kind: 'tutorial', tier: 1 } : null;
  }
  if (prefix === 'classic') {
    return CLASSIC_IDS.has(rest) ? { key: raw, kind: 'classic', tier: 1 } : null;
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

/** Progression minimale reconstruite à partir des clés de missions validées par le serveur. */
export function progressionFromKeys(keys: readonly string[]): ProgressionData {
  const completed: ProgressionData['completed'] = {};
  for (const key of keys) {
    completed[key] = {
      missionKey: key,
      bestTurns: 1,
      bestKills: 0,
      bestMarinesAlive: 0,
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
 * Une mission ne peut être récompensée que si elle est atteignable depuis la
 * progression validée par le serveur (empêche de « sauter » à la mission 5000).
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
  return mission.kind === 'tutorial'
    ? ECONOMY_LIMITS.minRunMs.tutorial
    : ECONOMY_LIMITS.minRunMs.standard;
}

export interface MissionOutcome {
  kills: number;
  marinesAlive: number;
  squadTotal: number;
  turns: number;
}

function clampInt(v: unknown, min: number, max: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : min;
  return Math.max(min, Math.min(max, n));
}

/** Assainit les valeurs de fin de partie envoyées par le client. */
export function sanitizeOutcome(raw: unknown): MissionOutcome {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const squadTotal = clampInt(o.squadTotal, 1, ECONOMY_LIMITS.maxSquad);
  return {
    kills: clampInt(o.kills, 0, ECONOMY_LIMITS.maxKills),
    marinesAlive: clampInt(o.marinesAlive, 0, squadTotal),
    squadTotal,
    turns: clampInt(o.turns, 1, ECONOMY_LIMITS.maxTurns),
  };
}

export function computeServerReward(
  mission: ParsedMissionKey,
  isFirstClear: boolean,
  rawOutcome: unknown,
): MissionRewardBreakdown {
  const outcome = sanitizeOutcome(rawOutcome);
  return calculateMissionReward({
    isTutorial: mission.kind === 'tutorial',
    isProcedural: mission.kind === 'procedural',
    tier: mission.tier,
    isFirstClear,
    kills: outcome.kills,
    marinesAlive: outcome.marinesAlive,
    squadTotal: outcome.squadTotal,
  });
}

// ---------------------------------------------------------------------------
// Boutique
// ---------------------------------------------------------------------------

export interface PurchaseDecision {
  ok: boolean;
  item: ShopItemDef | null;
  price: number;
  errorCode?: PurchaseErrorCode;
  message: string;
}

/** Décide d'un achat à partir de l'état serveur (solde, inventaire, missions validées). */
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
    purchasedIds: ownedIds.filter((x) => getShopItemById(x) !== null),
  };
  const res = purchaseShopItem(economy, id, progressionFromKeys(validatedKeys));
  return {
    ok: res.ok,
    item: res.item,
    price: res.item?.price ?? 0,
    errorCode: res.errorCode,
    message: res.message,
  };
}

// ---------------------------------------------------------------------------
// Reliquaires (boosters)
// ---------------------------------------------------------------------------

export interface BoosterDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  price: number;
  /** Objets tirables. */
  pool: readonly string[];
  /** Part du prix de l'objet remboursée en ⚜ si l'objet est déjà possédé. */
  duplicateRefundRate: number;
}

const COSMETIC_POOL = SHOP_CATALOG.filter((i) => i.category !== 'roles').map((i) => i.id);

export const BOOSTERS: readonly BoosterDef[] = [
  {
    id: 'reliquaire',
    name: 'Reliquaire du Chapitre',
    description:
      'Contient une finition d’arme ou une livrée de Chapitre au hasard. Les plus précieuses sont les plus rares ; un doublon est converti en Sceaux.',
    icon: '🎁',
    price: 90,
    pool: COSMETIC_POOL,
    duplicateRefundRate: 0.5,
  },
];

export function getBoosterById(id: unknown): BoosterDef | null {
  return BOOSTERS.find((b) => b.id === id) ?? null;
}

/** Poids de tirage : inversement proportionnel au prix (le précieux est rare). */
export function boosterWeights(booster: BoosterDef): { itemId: string; weight: number }[] {
  return booster.pool
    .map((itemId) => getShopItemById(itemId))
    .filter((item): item is ShopItemDef => item !== null)
    .map((item) => ({ itemId: item.id, weight: Math.max(1, Math.round(12_000 / item.price)) }));
}

export interface BoosterRoll {
  itemId: string;
  duplicate: boolean;
  refund: number;
}

/** Tire un objet. `rng` doit renvoyer un flottant uniforme dans [0, 1). */
export function rollBooster(
  booster: BoosterDef,
  ownedIds: readonly string[],
  rng: () => number,
): BoosterRoll {
  const weights = boosterWeights(booster);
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
  const price = getShopItemById(picked.itemId)?.price ?? 0;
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
 * - n'importe que les cosmétiques dont les prérequis de mission sont satisfaits
 *   (mêmes règles que `/shop/buy`, à partir des missions validées par le serveur) ;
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
    purchasedIds: ownedIds.filter((x) => getShopItemById(x) !== null),
  };
  const items = Array.from(new Set(ids))
    .map((id) => getShopItemById(String(id)))
    .filter((item): item is ShopItemDef => {
      if (!item) return false;
      if (item.category === 'roles' || item.id.startsWith('role:')) return false;
      return getShopItemState(item, probeEconomy, progression).status === 'available';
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
