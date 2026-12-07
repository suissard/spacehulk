import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultIndividualsState } from '../../game/individuals';
import { createEmptyVeteranState } from '../../game/veterans';
import { createDefaultSquadPaintConfig } from '../../paint/storage';
import { createEmptyProgression, recordMissionVictory } from '../../utils/progression';
import { SYNC_META_STORAGE_KEY } from '../../net/syncMerge';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useCloudSync — course logout pendant syncAll (A7)', () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('annule une synchronisation en vol si logout() survient avant la réponse réseau (aucune écriture ni réinjection)', async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => {
          storage.set(k, v);
        },
        removeItem: (k: string) => {
          storage.delete(k);
        },
      },
      clearTimeout: () => {},
      setTimeout: () => 1,
      addEventListener: () => {},
      removeEventListener: () => {},
    });

    const authStore = {
      isValid: true,
      record: { id: 'user-A', email: 'a@test.local' } as { id: string; email: string } | null,
      clear() {
        this.isValid = false;
        this.record = null;
      },
      onChange: () => () => {},
    };

    const fetchGate = deferred<{
      recordId: string;
      envelope: {
        v: 1;
        updatedAt: number;
        payload: ReturnType<typeof createEmptyProgression>;
      };
    } | null>();

    const fetchRemoteDocMock = vi.fn().mockImplementation(() => fetchGate.promise);
    const pushRemoteDocMock = vi.fn().mockResolvedValue('rec-pushed');

    vi.doMock('../../net/pocketbase', () => ({
      pb: { authStore },
    }));
    vi.doMock('../../net/cloudSync', async (importOriginal) => {
      const actual = await importOriginal<typeof import('../../net/cloudSync')>();
      return {
        ...actual,
        fetchRemoteDoc: fetchRemoteDocMock,
        pushRemoteDoc: pushRemoteDocMock,
      };
    });

    const { useCloudSync } = await import('../useCloudSync');

    const applyProgression = vi.fn();
    const applyLoadout = vi.fn();
    const applyPaint = vi.fn();
    const applyIndividuals = vi.fn();
    const applyVeterans = vi.fn();
    const onLogout = vi.fn();
    const statuses: string[] = [];

    let api: ReturnType<typeof useCloudSync> | null = null;
    function Probe() {
      api = useCloudSync(
        {
          progression: createEmptyProgression(),
          squad_loadout: null,
          paint: createDefaultSquadPaintConfig(),
          individuals: createDefaultIndividualsState(),
          veterans: createEmptyVeteranState(),
        },
        {
          progression: applyProgression,
          squad_loadout: applyLoadout,
          paint: applyPaint,
          individuals: applyIndividuals,
          veterans: applyVeterans,
        },
        {
          onLogout,
          onStatusChange: (s) => statuses.push(s),
        },
      );
      return null;
    }

    renderToStaticMarkup(createElement(Probe));
    expect(api).not.toBeNull();

    // Démarre une synchronisation pour user-A (bloquée sur le premier fetchRemoteDoc)
    api!.syncNow();
    expect(fetchRemoteDocMock).toHaveBeenCalledTimes(1);

    // Déconnexion en vol avant résolution du fetch réseau
    api!.logout();
    applyProgression.mockClear();
    applyLoadout.mockClear();
    applyPaint.mockClear();
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(storage.has(SYNC_META_STORAGE_KEY)).toBe(false);

    // La réponse réseau de user-A arrive tardivement : elle doit être ignorée totalement
    const remoteAccountA = recordMissionVictory(createEmptyProgression(), {
      missionKey: 'proc:9',
      turns: 5,
      kills: 10,
      salvagersAlive: 5,
      completedAt: '2026-12-05T10:00:00Z',
    });
    fetchGate.resolve({
      recordId: 'rec-A',
      envelope: { v: 1, updatedAt: 999999, payload: remoteAccountA },
    });

    // Laisse les micro-tâches de syncAll() se terminer
    await new Promise((r) => setTimeout(r, 10));

    expect(applyProgression).not.toHaveBeenCalled();
    expect(applyLoadout).not.toHaveBeenCalled();
    expect(applyPaint).not.toHaveBeenCalled();
    expect(pushRemoteDocMock).not.toHaveBeenCalled();
    expect(storage.has(SYNC_META_STORAGE_KEY)).toBe(false);
    expect(statuses).toEqual(['syncing', 'guest']);
    expect(statuses).not.toContain('synced');
  });
});
