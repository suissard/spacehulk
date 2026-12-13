import type PocketBase from 'pocketbase';
import { ClientResponseError } from 'pocketbase';
import type { MissionRewardBreakdown } from '../game/shop';
import type {
  ArmorSettlement,
  ArmorStock,
  KitSettlement,
  KitStock,
  LootRewardBreakdown,
  MissionOutcome,
} from '../economy/rules';
import type { ArmorId, LoadoutId } from '../game/types';

/** État économique autoritaire renvoyé par le serveur. */
export interface ServerEconomyState {
  balance: number;
  totalEarned: number;
  legacyImported: boolean;
  inventory: string[];
  validatedMissions: string[];
  /** Dotations d'armes en stock (absent sur un serveur antérieur aux dotations). */
  kits?: KitStock;
  /** Armures consommables en stock. */
  armors?: ArmorStock;
}

export interface MissionStartResult {
  token: string | null;
  rewardable: boolean;
  reason?: string;
  code?: string;
  expiresAt?: number;
  /** Dotations réservées par le serveur. */
  kits?: LoadoutId[];
  /** Armures réservées par le serveur. */
  armors?: ArmorId[];
}

export interface BoosterResult {
  boosterId: string;
  itemId: string;
  duplicate: boolean;
  refund: number;
}

/** Erreur métier lisible (message serveur en français) ou réseau. */
export class EconomyError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    /** Délai conseillé avant de réessayer (ms), pour les refus non destructifs. */
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'EconomyError';
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }

  /** Victoire conservée côté serveur (`pending`) : à revalider après `retryAfterMs`. */
  get isDeferredCompletion(): boolean {
    return this.code === 'RUN_TOO_FAST' || this.code === 'HOURLY_LIMIT';
  }
}

function toEconomyError(err: unknown): EconomyError {
  if (err instanceof ClientResponseError) {
    if (err.status === 0) {
      return new EconomyError('Serveur injoignable : action impossible hors connexion.', 0);
    }
    const data = (err.response ?? {}) as {
      message?: string;
      code?: string;
      retryAfterMs?: unknown;
    };
    const retryAfterMs =
      typeof data.retryAfterMs === 'number' && Number.isFinite(data.retryAfterMs)
        ? Math.max(0, data.retryAfterMs)
        : undefined;
    return new EconomyError(
      data.message || 'Le serveur a refusé l’opération.',
      err.status,
      data.code,
      retryAfterMs,
    );
  }
  return new EconomyError('Serveur injoignable : action impossible hors connexion.', 0);
}

async function send<T>(client: PocketBase, path: string, body?: unknown): Promise<T> {
  try {
    return await client.send<T>(path, {
      method: body === undefined ? 'GET' : 'POST',
      body: body === undefined ? undefined : body,
    });
  } catch (err) {
    throw toEconomyError(err);
  }
}

/** Clé d'idempotence : un double clic ou un renvoi réseau ne débite qu'une fois. */
export function newIdempotencyKey(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const economyApi = {
  state: (client: PocketBase) => send<ServerEconomyState>(client, '/api/economy/state'),

  buy: (client: PocketBase, itemId: string, idempotencyKey: string) =>
    send<{ purchase: { itemId: string; message: string }; state: ServerEconomyState }>(
      client,
      '/api/economy/shop/buy',
      { itemId, idempotencyKey },
    ),

  openBooster: (client: PocketBase, boosterId: string, idempotencyKey: string) =>
    send<{ booster: BoosterResult; state: ServerEconomyState }>(
      client,
      '/api/economy/boosters/open',
      { boosterId, idempotencyKey },
    ),

  buyKit: (client: PocketBase, loadoutId: LoadoutId, quantity: number, idempotencyKey: string) =>
    send<{
      purchase: { loadoutId: LoadoutId; quantity: number; message: string };
      state: ServerEconomyState;
    }>(client, '/api/economy/kits/buy', { loadoutId, quantity, idempotencyKey }),

  buyArmor: (client: PocketBase, armorId: ArmorId, quantity: number, idempotencyKey: string) =>
    send<{
      purchase: { armorId: ArmorId; quantity: number; message: string };
      state: ServerEconomyState;
    }>(client, '/api/economy/armors/buy', { armorId, quantity, idempotencyKey }),

  startMission: (
    client: PocketBase,
    missionKey: string,
    kits: readonly LoadoutId[] = [],
    armors: readonly ArmorId[] = [],
  ) =>
    send<MissionStartResult>(client, '/api/economy/missions/start', { missionKey, kits, armors }),

  completeMission: (client: PocketBase, token: string, outcome: MissionOutcome) =>
    send<{
      reward: MissionRewardBreakdown;
      loot?: LootRewardBreakdown;
      kits?: KitSettlement;
      armors?: ArmorSettlement;
      state: ServerEconomyState;
    }>(client, '/api/economy/missions/complete', { token, outcome }),

  failMission: (client: PocketBase, token: string, outcome: MissionOutcome) =>
    send<{ kits: KitSettlement; armors?: ArmorSettlement; state: ServerEconomyState }>(
      client,
      '/api/economy/missions/fail',
      { token, outcome },
    ),

  /** Admin : crédite son propre portefeuille de `packs` × 10 000 ¤ (serveur : rôle relu en base). */
  adminGrant: (client: PocketBase, packs: number, idempotencyKey: string) =>
    send<{ state: ServerEconomyState }>(client, '/api/admin/economy/grant', {
      packs,
      idempotencyKey,
    }),

  /** Admin : remet son propre solde à zéro. */
  adminReset: (client: PocketBase, idempotencyKey: string) =>
    send<{ state: ServerEconomyState }>(client, '/api/admin/economy/reset', { idempotencyKey }),

  legacyImport: (client: PocketBase, economy: unknown) =>
    send<{ imported: { itemIds: string[]; balance: number }; state: ServerEconomyState }>(
      client,
      '/api/economy/legacy-import',
      { economy },
    ),

  /** Remise à zéro granulaire côté serveur (portefeuille, inventaire, stocks, courses). */
  reset: (
    client: PocketBase,
    domains: readonly ('progression' | 'economy' | 'squad' | 'stats')[],
    idempotencyKey: string,
  ) =>
    send<{ resetDomains: string[]; state: ServerEconomyState }>(client, '/api/economy/reset', {
      domains: [...domains],
      idempotencyKey,
    }),
};
