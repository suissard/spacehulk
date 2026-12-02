import type PocketBase from 'pocketbase';
import { describe, expect, it, vi } from 'vitest';
import { ECONOMY_LIMITS } from '../../economy/rules';
import { EconomyError, type ServerEconomyState } from '../../net/economyApi';
import { MISSION_RUN_STORAGE_KEY, PENDING_COMPLETIONS_STORAGE_KEY } from '../../net/syncMerge';
import {
  createServerEconomyController,
  pendingRetryDelayMs,
  RETRY_MARGIN_MS,
  type EconomyApiClient,
  type StorageLike,
} from '../useServerEconomy';

function createMemoryStorage(): StorageLike & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

const FAKE_PB = {} as PocketBase;

function makeState(overrides: Partial<ServerEconomyState> = {}): ServerEconomyState {
  return {
    balance: 200,
    totalEarned: 200,
    legacyImported: true,
    inventory: [],
    validatedMissions: [],
    ...overrides,
  };
}

function makeMockApi(overrides: Partial<EconomyApiClient> = {}): EconomyApiClient {
  return {
    state: vi.fn(async () => makeState()),
    buy: vi.fn(async (_c, itemId) => ({
      purchase: { itemId, message: 'Acheté' },
      state: makeState({ balance: 100, inventory: [itemId] }),
    })),
    openBooster: vi.fn(async (_c, boosterId) => ({
      booster: { boosterId, itemId: 'skin:laiton-lourd', duplicate: false, refund: 0 },
      state: makeState({ balance: 110, inventory: ['skin:laiton-lourd'] }),
    })),
    startMission: vi.fn(async (_c, missionKey) => ({
      token: `tok_${missionKey}_12345678901234567890`,
      rewardable: true,
    })),
    completeMission: vi.fn(async () => ({
      reward: {
        base: 50,
        firstClearBonus: 30,
        killsBonus: 10,
        intactBonus: 15,
        total: 105,
        isFirstClear: true,
        isTutorial: false,
      },
      state: makeState({ balance: 305, totalEarned: 305, validatedMissions: ['classic:1'] }),
    })),
    legacyImport: vi.fn(async () => ({
      imported: { itemIds: [], balance: 0 },
      state: makeState(),
    })),
    ...overrides,
  };
}

describe('useServerEconomy controller (M1/M2)', () => {
  it('preserves idempotencyKey across network errors and clears it on success or 4xx (M2)', async () => {
    const storage = createMemoryStorage();
    let keyCounter = 0;
    const keys: string[] = [];

    const buyMock = vi
      .fn<EconomyApiClient['buy']>()
      .mockImplementationOnce(async (_c, _id, key) => {
        keys.push(key);
        throw new EconomyError('Serveur injoignable', 0);
      })
      .mockImplementationOnce(async (_c, itemId, key) => {
        keys.push(key);
        return {
          purchase: { itemId, message: 'Acheté' },
          state: makeState({ balance: 110, inventory: [itemId] }),
        };
      })
      .mockImplementationOnce(async (_c, _id, key) => {
        keys.push(key);
        throw new EconomyError('Fonds insuffisants', 400);
      })
      .mockImplementationOnce(async (_c, itemId, key) => {
        keys.push(key);
        return {
          purchase: { itemId, message: 'Acheté' },
          state: makeState({ balance: 10, inventory: [itemId] }),
        };
      });

    const ctrl = createServerEconomyController('u1', {
      client: FAKE_PB,
      api: makeMockApi({ buy: buyMock }),
      storage,
      keyGen: () => `idem-${++keyCounter}`,
    });

    // 1er essai : erreur réseau → clé conservée et mode bascule offline
    const r1 = await ctrl.buy('skin:noir-carbone');
    expect(r1.ok).toBe(false);
    expect(ctrl.getMode()).toBe('offline');

    // 2e essai : même clé réutilisée, succès → clé effacée et mode repasse online
    const r2 = await ctrl.buy('skin:noir-carbone');
    expect(r2.ok).toBe(true);
    expect(ctrl.getMode()).toBe('online');
    expect(keys[0]).toBe(keys[1]);

    // 3e essai sur autre article : erreur métier 400 → nouvelle clé puis effacée
    const r3 = await ctrl.buy('skin:braise-soudure');
    expect(r3.ok).toBe(false);
    const r4 = await ctrl.buy('skin:braise-soudure');
    expect(r4.ok).toBe(true);
    expect(keys[2]).not.toBe(keys[0]);
    expect(keys[3]).not.toBe(keys[2]);
  });

  it('prevents concurrent double-spend via synchronous busy guard (M2)', async () => {
    const storage = createMemoryStorage();
    let resolveCall!: () => void;
    const openBooster = vi.fn<EconomyApiClient['openBooster']>(
      () =>
        new Promise((resolve) => {
          resolveCall = () =>
            resolve({
              booster: {
                boosterId: 'conteneur-scelle',
                itemId: 'skin:laiton-lourd',
                duplicate: false,
                refund: 0,
              },
              state: makeState({ balance: 110 }),
            });
        }),
    );

    const ctrl = createServerEconomyController('u1', {
      client: FAKE_PB,
      api: makeMockApi({ openBooster }),
      storage,
      keyGen: () => 'idem-fixed',
    });

    const p1 = ctrl.openBooster('conteneur-scelle');
    const p2 = ctrl.openBooster('conteneur-scelle');
    expect(ctrl.getBusy()).toBe(true);
    const r2 = await p2;
    expect(r2.ok).toBe(false);
    expect(openBooster).toHaveBeenCalledTimes(1);

    resolveCall();
    const r1 = await p1;
    expect(r1.ok).toBe(true);
    expect(ctrl.getBusy()).toBe(false);
  });

  it('ignores stale startMission responses when a newer mission starts first (M2)', async () => {
    const storage = createMemoryStorage();
    let resolveA!: (v: { token: string; rewardable: boolean }) => void;
    let resolveB!: (v: { token: string; rewardable: boolean }) => void;

    const startMission = vi
      .fn<EconomyApiClient['startMission']>()
      .mockImplementationOnce(() => new Promise((r) => (resolveA = r)))
      .mockImplementationOnce(() => new Promise((r) => (resolveB = r)));

    const ctrl = createServerEconomyController('u1', {
      client: FAKE_PB,
      api: makeMockApi({ startMission }),
      storage,
      tabId: 'tab-1',
    });

    const pA = ctrl.startMission('classic:1');
    const pB = ctrl.startMission('classic:2');

    // Mission B répond en premier
    resolveB({ token: 'tok_B_000000000000000000000000', rewardable: true });
    await pB;
    // Mission A (plus lente) répond ensuite — ne doit PAS écraser B !
    resolveA({ token: 'tok_A_000000000000000000000000', rewardable: true });
    await pA;

    const stored = JSON.parse(storage.getItem(MISSION_RUN_STORAGE_KEY)!);
    expect(stored.missionKey).toBe('classic:2');
    expect(stored.token).toBe('tok_B_000000000000000000000000');
  });

  it('queues offline completions separately so a new startMission never destroys pending rewards (M2)', async () => {
    const storage = createMemoryStorage();
    const onLateReward = vi.fn();
    let failComplete = true;

    const api = makeMockApi({
      completeMission: vi.fn(async () => {
        if (failComplete) throw new EconomyError('Hors ligne', 0);
        return {
          reward: {
            base: 50,
            firstClearBonus: 30,
            killsBonus: 5,
            intactBonus: 15,
            total: 100,
            isFirstClear: true,
            isTutorial: false,
          },
          state: makeState({ balance: 300, validatedMissions: ['classic:1'] }),
        };
      }),
    });

    const ctrl = createServerEconomyController('u1', {
      client: FAKE_PB,
      api,
      storage,
      now: () => 1_000_000,
      getCallbacks: () => ({ onLateReward }),
    });

    await ctrl.startMission('classic:1');
    const comp = await ctrl.completeMission('classic:1', {
      kills: 4,
      salvagersAlive: 5,
      squadTotal: 5,
      turns: 6,
    });
    expect(comp.reward).toBeNull();
    expect(comp.note).toContain('retour de la connexion');

    // Démarrer une nouvelle mission hors ligne ne doit PAS effacer la file pendingCompletions
    (api.startMission as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new EconomyError('Hors ligne', 0),
    );
    await ctrl.startMission('classic:2');

    const queue = JSON.parse(storage.getItem(PENDING_COMPLETIONS_STORAGE_KEY)!);
    expect(queue).toHaveLength(1);
    expect(queue[0].missionKey).toBe('classic:1');

    // Retour en ligne → refresh vide la file et crédite la récompense en retard
    failComplete = false;
    await ctrl.refresh();
    expect(onLateReward).toHaveBeenCalledTimes(1);
    expect(onLateReward.mock.calls[0][0].total).toBe(100);
    expect(storage.getItem(PENDING_COMPLETIONS_STORAGE_KEY)).toBeNull();
  });

  it('notifies multi-tab conflict when another tab replaces the active run token (M2)', async () => {
    const storage = createMemoryStorage();
    const onMultiTabConflict = vi.fn();

    const ctrl = createServerEconomyController('u1', {
      client: FAKE_PB,
      api: makeMockApi(),
      storage,
      tabId: 'tab-A',
      getCallbacks: () => ({ onMultiTabConflict }),
    });

    await ctrl.startMission('classic:1');
    expect(ctrl.getActiveTabToken()).toBeTruthy();

    // Un autre onglet (tab-B) démarre une mission pour le même joueur
    ctrl.handleExternalRunChange(
      JSON.stringify({
        userId: 'u1',
        missionKey: 'classic:2',
        token: 'tok_other_tab_00000000000000000',
        tabId: 'tab-B',
        note: null,
      }),
    );

    expect(onMultiTabConflict).toHaveBeenCalledWith('classic:2');
    expect(ctrl.getActiveTabToken()).toBeNull();
  });

  it('detects expired resumed mission tokens (> 3h) via inspectResumedRun (M1)', async () => {
    const storage = createMemoryStorage();
    let currentTime = 10_000;

    const ctrl = createServerEconomyController('u1', {
      client: FAKE_PB,
      api: makeMockApi(),
      storage,
      now: () => currentTime,
    });

    await ctrl.startMission('classic:1');
    expect(ctrl.inspectResumedRun('classic:1').status).toBe('ok');

    currentTime += ECONOMY_LIMITS.runTtlMs + 1000;
    const check = ctrl.inspectResumedRun('classic:1');
    expect(check.status).toBe('expired');
    expect(check.note).toContain('expiré');
  });

  it('retains RUN_TOO_FAST completions in pending queue and handles local/guest modes cleanly (M9)', async () => {
    const storage = createMemoryStorage();
    const onLateReward = vi.fn();
    let tooFast = true;

    const api = makeMockApi({
      completeMission: vi.fn(async () => {
        if (tooFast) throw new EconomyError('Mission terminée trop rapidement', 422, 'RUN_TOO_FAST');
        return {
          reward: {
            base: 25,
            intactBonus: 0,
            killsBonus: 0,
            total: 25,
            isFirstClear: true,
          },
          state: makeState({ balance: 225, validatedMissions: ['tuto:tuto1'] }),
        };
      }),
    });

    const ctrl = createServerEconomyController('u1', {
      client: FAKE_PB,
      api,
      storage,
      now: () => 50_000,
      getCallbacks: () => ({ onLateReward }),
    });

    await ctrl.startMission('tuto:tuto1');
    const res = await ctrl.completeMission('tuto:tuto1', {
      kills: 0,
      salvagersAlive: 1,
      squadTotal: 1,
      turns: 2,
    });
    expect(res.reward).toBeNull();
    expect(res.note).toContain('trop rapidement');
    expect(JSON.parse(storage.getItem(PENDING_COMPLETIONS_STORAGE_KEY)!)).toHaveLength(1);

    // Une fois le délai passé, refresh() valide la victoire en file
    tooFast = false;
    await ctrl.refresh();
    expect(onLateReward).toHaveBeenCalledTimes(1);
    expect(storage.getItem(PENDING_COMPLETIONS_STORAGE_KEY)).toBeNull();

    // Mode local (client null) & mode guest (userId null)
    const localCtrl = createServerEconomyController(null, { client: null, storage });
    expect(localCtrl.getMode()).toBe('local');
    const guestCtrl = createServerEconomyController(null, { client: FAKE_PB, storage });
    expect(guestCtrl.getMode()).toBe('guest');
    expect((await guestCtrl.buy('weapon:cuivre-usine')).ok).toBe(false);
    expect((await guestCtrl.openBooster('conteneur-scelle')).ok).toBe(false);
  });
});

describe('relance programmée des victoires en attente (N2/N7)', () => {
  const OUTCOME = { kills: 0, salvagersAlive: 1, squadTotal: 1, turns: 2 };
  const REWARD = { base: 25, intactBonus: 0, killsBonus: 0, total: 25, isFirstClear: true };

  function manualScheduler() {
    const jobs: { fn: () => void; delayMs: number; cancelled: boolean }[] = [];
    const schedule = (fn: () => void, delayMs: number) => {
      const job = { fn, delayMs, cancelled: false };
      jobs.push(job);
      return () => {
        job.cancelled = true;
      };
    };
    const runPending = () => {
      for (const job of jobs.splice(0)) if (!job.cancelled) job.fn();
    };
    return { jobs, schedule, runPending };
  }

  it('pendingRetryDelayMs ajoute une marge et borne le délai', () => {
    expect(pendingRetryDelayMs(10_000)).toBe(10_000 + RETRY_MARGIN_MS);
    expect(pendingRetryDelayMs(0)).toBe(1_000);
    expect(pendingRetryDelayMs(undefined)).toBe(15_000);
    expect(pendingRetryDelayMs(10 * ECONOMY_LIMITS.runTtlMs)).toBe(ECONOMY_LIMITS.runTtlMs);
  });

  it('RUN_TOO_FAST programme une relance qui crédite sans action du joueur', async () => {
    const storage = createMemoryStorage();
    const onLateReward = vi.fn();
    const sched = manualScheduler();
    let tooFast = true;
    const api = makeMockApi({
      completeMission: vi.fn(async () => {
        if (tooFast) {
          throw new EconomyError('Mission terminée trop rapidement', 422, 'RUN_TOO_FAST', 8_000);
        }
        return { reward: REWARD, state: makeState({ balance: 25 }) };
      }),
    });
    const ctrl = createServerEconomyController('u1', {
      client: FAKE_PB,
      api,
      storage,
      now: () => 50_000,
      schedule: sched.schedule,
      getCallbacks: () => ({ onLateReward }),
    });

    await ctrl.startMission('tuto:tuto1');
    const res = await ctrl.completeMission('tuto:tuto1', OUTCOME);
    expect(res.reward).toBeNull();
    expect(sched.jobs).toHaveLength(1);
    expect(sched.jobs[0].delayMs).toBe(8_000 + RETRY_MARGIN_MS);

    // Le joueur enchaîne une autre mission : la victoire en file n'est pas perdue.
    await ctrl.startMission('tuto:tuto2');

    tooFast = false;
    sched.runPending();
    await vi.waitFor(() => expect(onLateReward).toHaveBeenCalledWith(REWARD));
    expect(storage.getItem(PENDING_COMPLETIONS_STORAGE_KEY)).toBeNull();
    expect(ctrl.getState()?.balance).toBe(25);
  });

  it('HOURLY_LIMIT est conservé en file et reprogrammé tant que le serveur refuse', async () => {
    const storage = createMemoryStorage();
    const sched = manualScheduler();
    const api = makeMockApi({
      completeMission: vi.fn(async () => {
        throw new EconomyError('Limite horaire', 429, 'HOURLY_LIMIT', 120_000);
      }),
    });
    const ctrl = createServerEconomyController('u1', {
      client: FAKE_PB,
      api,
      storage,
      now: () => 50_000,
      schedule: sched.schedule,
    });

    await ctrl.startMission('classic:1');
    const res = await ctrl.completeMission('classic:1', OUTCOME);
    expect(res.note).toContain('Limite horaire');
    expect(JSON.parse(storage.getItem(PENDING_COMPLETIONS_STORAGE_KEY)!)).toHaveLength(1);
    expect(sched.jobs[0].delayMs).toBe(120_000 + RETRY_MARGIN_MS);

    sched.runPending();
    await vi.waitFor(() => expect(sched.jobs).toHaveLength(1));
    expect(JSON.parse(storage.getItem(PENDING_COMPLETIONS_STORAGE_KEY)!)).toHaveLength(1);
  });

  it('changer de compte ou démonter annule la relance programmée', async () => {
    const storage = createMemoryStorage();
    const sched = manualScheduler();
    const api = makeMockApi({
      completeMission: vi.fn(async () => {
        throw new EconomyError('Trop rapide', 422, 'RUN_TOO_FAST', 5_000);
      }),
    });
    const ctrl = createServerEconomyController('u1', {
      client: FAKE_PB,
      api,
      storage,
      now: () => 50_000,
      schedule: sched.schedule,
    });
    await ctrl.startMission('tuto:tuto1');
    await ctrl.completeMission('tuto:tuto1', OUTCOME);
    expect(sched.jobs[0].cancelled).toBe(false);
    ctrl.setUserId('u2');
    expect(sched.jobs[0].cancelled).toBe(true);
    ctrl.dispose();
  });
});
