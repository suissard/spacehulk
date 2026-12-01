import { describe, expect, it, vi } from 'vitest';
import {
  ONLINE_POLL_MS,
  OFFLINE_RETRY_MS,
  createServerStatusStore,
  isServerUsable,
} from '../serverStatus';
import { passwordMismatchError } from '../../utils/accountForm';

function manualScheduler() {
  const jobs: { fn: () => void; delayMs: number; cancelled: boolean }[] = [];
  return {
    jobs,
    schedule: (fn: () => void, delayMs: number) => {
      const job = { fn, delayMs, cancelled: false };
      jobs.push(job);
      return () => {
        job.cancelled = true;
      };
    },
    live: () => jobs.filter((j) => !j.cancelled),
    runNext: () => {
      const job = jobs.find((j) => !j.cancelled);
      if (!job) throw new Error('aucune tâche planifiée');
      job.cancelled = true;
      job.fn();
    },
  };
}

describe('suivi de connexion au serveur', () => {
  it('sans serveur configuré : disabled, aucun contrôle', async () => {
    const store = createServerStatusStore({ check: null });
    store.start();
    expect(store.getSnapshot().status).toBe('disabled');
    expect(await store.checkNow()).toBe('disabled');
    expect(isServerUsable('disabled')).toBe(false);
  });

  it('checking → online, puis contrôle périodique', async () => {
    const sched = manualScheduler();
    const check = vi.fn(async () => ({ code: 200 }));
    const store = createServerStatusStore({ check, schedule: sched.schedule, now: () => 42 });
    expect(store.getSnapshot().status).toBe('checking');
    const listener = vi.fn();
    store.subscribe(listener);

    store.start();
    await vi.waitFor(() => expect(store.getSnapshot().status).toBe('online'));
    expect(store.getSnapshot().lastCheckedAt).toBe(42);
    expect(listener).toHaveBeenCalled();
    expect(isServerUsable('online')).toBe(true);
    expect(sched.live()).toHaveLength(1);
    expect(sched.live()[0].delayMs).toBe(ONLINE_POLL_MS);
  });

  it('serveur injoignable : offline avec nouvelles tentatives espacées, puis retour en ligne', async () => {
    const sched = manualScheduler();
    let up = false;
    const check = vi.fn(async () => {
      if (!up) throw new Error('ECONNREFUSED');
      return { code: 200 };
    });
    const store = createServerStatusStore({ check, schedule: sched.schedule });
    store.start();
    await vi.waitFor(() => expect(store.getSnapshot().status).toBe('offline'));
    expect(sched.live()[0].delayMs).toBe(OFFLINE_RETRY_MS[0]);

    sched.runNext();
    await vi.waitFor(() => expect(sched.live()[0]?.delayMs).toBe(OFFLINE_RETRY_MS[1]));

    up = true;
    sched.runNext();
    await vi.waitFor(() => expect(store.getSnapshot().status).toBe('online'));
    expect(sched.live()[0].delayMs).toBe(ONLINE_POLL_MS);
  });

  it('une erreur réseau signalée déclenche un contrôle immédiat et dédupliqué', async () => {
    const sched = manualScheduler();
    let up = true;
    const check = vi.fn(async () => {
      if (!up) throw new Error('down');
    });
    const store = createServerStatusStore({ check, schedule: sched.schedule });
    store.start();
    await vi.waitFor(() => expect(store.getSnapshot().status).toBe('online'));
    check.mockClear();

    up = false;
    store.reportNetworkFailure();
    store.reportNetworkFailure();
    await vi.waitFor(() => expect(store.getSnapshot().status).toBe('offline'));
    expect(check).toHaveBeenCalledTimes(1);
    // Une seule relance planifiée à la fois.
    expect(sched.live()).toHaveLength(1);
  });

  it('stop annule le contrôle planifié', async () => {
    const sched = manualScheduler();
    const store = createServerStatusStore({ check: async () => ({}), schedule: sched.schedule });
    store.start();
    await vi.waitFor(() => expect(sched.live()).toHaveLength(1));
    store.stop();
    expect(sched.live()).toHaveLength(0);
  });
});

describe('confirmation du mot de passe à la création de compte', () => {
  it('exige deux mots de passe identiques uniquement à l’inscription', () => {
    expect(passwordMismatchError('register', 'motdepasse1', 'motdepasse2')).toBe(
      'Les mots de passe ne correspondent pas.',
    );
    expect(passwordMismatchError('register', 'motdepasse1', 'motdepasse1')).toBeNull();
    expect(passwordMismatchError('login', 'motdepasse1', '')).toBeNull();
  });
});
