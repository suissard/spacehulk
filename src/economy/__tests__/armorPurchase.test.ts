import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type PocketBase from 'pocketbase';
import { describe, expect, it, vi } from 'vitest';
import { ArmorArmory } from '../../components/ArmorArmory';
import { GameProvider } from '../../hooks/useGame';
import {
  createServerEconomyController,
  type EconomyApiClient,
  type StorageLike,
} from '../../hooks/useServerEconomy';
import type { ServerEconomyState } from '../../net/economyApi';
import { PwaProvider } from '../../pwa/usePwa';
import {
  armorCount,
  armorStockToStorageEntries,
  depositArmors,
  evaluateArmorPurchase,
  sanitizeArmorStock,
} from '../armors';
import { countCompletedContracts, progressionFromKeys } from '../rules';
import { getCompletedLevelsCount } from '../../domain/progression';

const MIGRATIONS = import.meta.glob('/server/pb_migrations/*.js', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const ECONOMY_HOOK = import.meta.glob('/server/pb_hooks/economy.pb.js', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const ADMIN_HOOK = import.meta.glob('/server/pb_hooks/admin.pb.js', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const SERVER_HELPER = import.meta.glob('/server/pb_hooks/lib/server.cjs', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function makeState(overrides: Partial<ServerEconomyState> = {}): ServerEconomyState {
  return {
    balance: 200,
    totalEarned: 200,
    legacyImported: true,
    inventory: [],
    validatedMissions: [],
    kits: {},
    armors: {},
    ...overrides,
  };
}

describe('achat d’armures (boutique ⇄ serveur PocketBase)', () => {
  it('chaque motif ledger utilisé par economy.pb.js (dont armor_purchase) est autorisé par les migrations PocketBase', () => {
    const hookSrc = Object.values(ECONOMY_HOOK)[0] ?? '';
    expect(hookSrc).toContain("reason: 'armor_purchase'");

    // Collecter tous les motifs passés à applyDelta dans economy.pb.js
    const usedReasons = new Set<string>();
    for (const match of hookSrc.matchAll(/reason:\s*'([a-z_]+)'/g)) {
      usedReasons.add(match[1]);
    }
    expect(usedReasons.has('armor_purchase')).toBe(true);

    // Simuler les valeurs finales de ledger.reason après exécution ordonnée des migrations
    const allMigrations = Object.entries(MIGRATIONS)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, src]) => src)
      .join('\n');

    const allowedReasons = new Set<string>();
    for (const match of allMigrations.matchAll(
      /['"](mission|purchase|booster|booster_refund|legacy_import|kit_purchase|armor_purchase|loot)['"]/g,
    )) {
      // Vérifie que le motif apparaît bien dans une liste de valeurs ou ajout à ledger.reason
      allowedReasons.add(match[1]);
    }
    // Vérification stricte : le motif armor_purchase doit figurer dans une migration ledger
    const hasArmorReasonMigration = Object.entries(MIGRATIONS).some(
      ([file, src]) =>
        !file.includes('1764633600') && src.includes('ledger') && src.includes('armor_purchase'),
    );
    expect(hasArmorReasonMigration).toBe(true);
    for (const reason of usedReasons) {
      expect(allowedReasons.has(reason)).toBe(true);
    }
  });

  it('évalue, stocke et sérialise correctement un achat d’armure (intégration règles)', () => {
    const decision = evaluateArmorPurchase('HEAVY', 2, 100, {}, 0);
    expect(decision.ok).toBe(true);
    expect(decision.price).toBe(50);

    const added = Array.from({ length: decision.quantity }, () => decision.armor!.armorId);
    const nextStock = depositArmors({}, added);
    expect(armorCount(nextStock, 'HEAVY')).toBe(2);

    const entries = armorStockToStorageEntries(nextStock);
    expect(entries).toEqual({ 'armor:HEAVY': 2 });
    expect(sanitizeArmorStock(entries)).toEqual({ HEAVY: 2 });
  });

  it('met à jour le solde, le stock d’armures et renvoie le message utilisateur en mode serveur', async () => {
    const buyArmorMock = vi.fn<NonNullable<EconomyApiClient['buyArmor']>>(
      async (_c, armorId, quantity) => ({
        purchase: {
          message: `${quantity} × Exosquelette « Cargo MK-IV » (Lourde) ajouté à l’armurerie pour 25 ¤.`,
        },
        state: makeState({
          balance: 175,
          armors: { [armorId]: quantity },
        }),
      }),
    );

    const api: EconomyApiClient = {
      state: vi.fn(async () => makeState()),
      buy: vi.fn(async (_c, itemId) => ({
        purchase: { itemId, message: 'OK' },
        state: makeState(),
      })),
      openBooster: vi.fn(async (_c, boosterId) => ({
        booster: { boosterId, itemId: 'skin:x', duplicate: false, refund: 0 },
        state: makeState(),
      })),
      startMission: vi.fn(async () => ({ token: null, rewardable: false })),
      completeMission: vi.fn(async () => ({
        reward: {
          base: 0,
          firstClearBonus: 0,
          killsBonus: 0,
          intactBonus: 0,
          total: 0,
          isFirstClear: false,
          isTutorial: false,
        },
        state: makeState(),
      })),
      legacyImport: vi.fn(async () => ({
        imported: { itemIds: [], balance: 0 },
        state: makeState(),
      })),
      buyArmor: buyArmorMock,
    };

    const ctrl = createServerEconomyController('user-1', {
      client: {} as PocketBase,
      api,
      storage: createMemoryStorage(),
      keyGen: () => 'idem-key-12345678',
    });

    const res = await ctrl.buyArmor('HEAVY', 1);
    expect(res.ok).toBe(true);
    expect(res.message).toContain('Cargo MK-IV');
    expect(buyArmorMock).toHaveBeenCalledWith(expect.anything(), 'HEAVY', 1, 'idem-key-12345678');
    expect(ctrl.getState()?.balance).toBe(175);
    expect(ctrl.getState()?.armors).toEqual({ HEAVY: 1 });
  });

  it('rend ArmorArmory avec les boutons d’achat et affiche les prérequis', () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/shop'] },
        createElement(
          PwaProvider,
          null,
          createElement(
            GameProvider,
            null,
            createElement(ArmorArmory, { onFeedback: () => undefined }),
          ),
        ),
      ),
    );
    expect(html).toContain('Cargo MK-IV');
    expect(html).toContain('×1 (25 ¤)');
    expect(html).toContain('Prérequis : 2 contrats remplis');
  });

  it('A3 : exclut les tutoriels (tuto:*) du décompte client et partagé pour les prérequis d’armure', () => {
    const tutoOnlyKeys = ['tuto:tuto1', 'tuto:tuto2', 'tuto:tuto3'];
    expect(countCompletedContracts(tutoOnlyKeys)).toBe(0);
    expect(getCompletedLevelsCount(progressionFromKeys(tutoOnlyKeys))).toBe(0);
    expect(evaluateArmorPurchase('SUPER_HEAVY', 1, 500, {}, countCompletedContracts(tutoOnlyKeys))).toMatchObject({
      ok: false,
      errorCode: 'LEVEL_LOCKED',
    });

    const mixedKeys = ['tuto:tuto1', 'tuto:tuto2', 'proc:1', 'proc:2'];
    expect(countCompletedContracts(mixedKeys)).toBe(2);
    expect(getCompletedLevelsCount(progressionFromKeys(mixedKeys))).toBe(2);
    expect(evaluateArmorPurchase('SUPER_HEAVY', 1, 500, {}, countCompletedContracts(mixedKeys))).toMatchObject({
      ok: true,
      price: 40,
    });
  });

  it('A3/A17 : le hook serveur filtre les tutoriels dans /armors/buy et fige survivingArmors en pending', () => {
    const hookSource = Object.values(ECONOMY_HOOK)[0] ?? '';
    expect(hookSource).toContain('countCompletedContracts');
    expect(hookSource).not.toContain('validatedMissionKeys(txApp, userId).length');
    expect(hookSource).toContain('survivingKits, survivingArmors');
    expect(hookSource).not.toContain('b.outcome.survivingArmors : null,\n      );\n      const armors = s.settleRunArmors');
  });

  it('A18 : isole les clés d’idempotence par motif et lit snapshot(txApp) dans runInTransaction', () => {
    const economyHook = Object.values(ECONOMY_HOOK)[0] ?? '';
    const adminHook = Object.values(ADMIN_HOOK)[0] ?? '';
    const serverHelper = Object.values(SERVER_HELPER)[0] ?? '';

    // Aucun handler transactionnel ne doit lire snapshot hors transaction (seul GET /economy/state est hors tx).
    const economyOutsideTxSnapshots = economyHook.match(/s\.snapshot\(e\.app,/g) ?? [];
    expect(economyOutsideTxSnapshots).toHaveLength(1);
    expect(adminHook).not.toContain('s.snapshot(e.app,');
    expect(economyHook).toContain('s.snapshot(txApp, userId)');
    expect(adminHook).toContain('s.snapshot(txApp, userId)');

    // L'helper serveur doit préfixer/scoper la clé par motif et filtrer sur reason.
    expect(serverHelper).toContain('scopedIdempotencyKey');
    expect(serverHelper).toContain('reason = {:r}');
  });
});
