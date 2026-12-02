import type PocketBase from 'pocketbase';
import { ClientResponseError } from 'pocketbase';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchRemoteDoc,
  isNetworkError,
  loadSyncMeta,
  pushRemoteDoc,
  saveSyncMeta,
} from '../../net/cloudSync';
import { EconomyError, economyApi } from '../../net/economyApi';
import { createDefaultSyncMeta, createDefaultPayload } from '../../net/syncMerge';
import { describeAuthError } from '../useCloudSync';

function makePbError(status: number, data: Record<string, unknown> = {}): ClientResponseError {
  return new ClientResponseError({
    status,
    response: { data, message: typeof data.message === 'string' ? data.message : '' },
  });
}

describe('useCloudSync & cloudSync transport (M9)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps auth errors to clear French messages for login and register', () => {
    expect(describeAuthError(new TypeError('Failed to fetch'), 'login')).toContain('injoignable');
    expect(describeAuthError(makePbError(0), 'register')).toContain('injoignable');
    expect(describeAuthError(makePbError(400), 'login')).toContain('Email ou mot de passe');
    expect(describeAuthError(makePbError(429), 'login')).toContain('Trop de tentatives');
    expect(
      describeAuthError(makePbError(400, { email: { code: 'validation_not_unique' } }), 'register'),
    ).toContain('existe déjà');
    expect(
      describeAuthError(makePbError(400, { email: { code: 'validation_invalid_email' } }), 'register'),
    ).toContain('email invalide');
    expect(
      describeAuthError(makePbError(400, { password: { code: 'validation_min_text' } }), 'register'),
    ).toContain('8 caractères');
    expect(describeAuthError(new Error('boom'), 'login')).toContain('inattendue');
  });

  it('distinguishes network errors from HTTP errors', () => {
    expect(isNetworkError(new TypeError('network'))).toBe(true);
    expect(isNetworkError(makePbError(0))).toBe(true);
    expect(isNetworkError(makePbError(400))).toBe(false);
    expect(isNetworkError(new Error('other'))).toBe(false);
  });

  it('persists and recovers SyncMeta safely', () => {
    const map = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => map.set(k, v),
      },
    });

    const meta = {
      ...createDefaultSyncMeta(),
      userId: 'user-42',
    };
    saveSyncMeta(meta);
    expect(loadSyncMeta().userId).toBe('user-42');
  });

  it('fetches and pushes remote docs with 404 fallback to create and 400 unique-index conflict resolution', async () => {
    const getList = vi.fn();
    const update = vi.fn();
    const create = vi.fn();
    const client = {
      filter: (expr: string) => expr,
      collection: () => ({ getList, update, create }),
    } as unknown as PocketBase;

    const env = { v: 1 as const, updatedAt: 1000, payload: createDefaultPayload('progression') };

    // 1. fetchRemoteDoc vide
    getList.mockResolvedValueOnce({ items: [] });
    expect(await fetchRemoteDoc(client, 'progression', 'u1')).toBeNull();

    // 2. fetchRemoteDoc trouvé
    getList.mockResolvedValueOnce({ items: [{ id: 'rec1', data: env }] });
    const fetched = await fetchRemoteDoc(client, 'progression', 'u1');
    expect(fetched?.recordId).toBe('rec1');
    expect(fetched?.envelope?.updatedAt).toBe(1000);

    // 3. pushRemoteDoc : update 404 → fallback create
    update.mockRejectedValueOnce(makePbError(404));
    create.mockResolvedValueOnce({ id: 'rec-new' });
    const id1 = await pushRemoteDoc(client, 'progression', 'u1', env, 'stale-id');
    expect(id1).toBe('rec-new');
    expect(create).toHaveBeenCalledTimes(1);

    // 4. pushRemoteDoc : create 400 (index unique déjà pris par un autre appareil) → fetch puis update
    create.mockRejectedValueOnce(makePbError(400));
    getList.mockResolvedValueOnce({ items: [{ id: 'rec-other', data: env }] });
    update.mockResolvedValueOnce({ id: 'rec-other' });
    const id2 = await pushRemoteDoc(client, 'progression', 'u1', env);
    expect(id2).toBe('rec-other');
    expect(update).toHaveBeenLastCalledWith('rec-other', { data: env });
  });

  it('wraps PocketBase errors into EconomyError with status and code', async () => {
    const send = vi.fn().mockRejectedValueOnce(
      new ClientResponseError({
        status: 422,
        response: { code: 'RUN_TOO_FAST', message: 'Trop rapide' },
      }),
    );
    const fakePb = { send } as unknown as PocketBase;

    await expect(
      economyApi.completeMission(fakePb, 'tok_123456789012345678901234', {
        kills: 1,
        salvagersAlive: 1,
        squadTotal: 1,
        turns: 1,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof EconomyError &&
        err.status === 422 &&
        err.code === 'RUN_TOO_FAST' &&
        !err.isNetwork,
    );
  });
});
