import { describe, expect, it } from 'vitest';
import {
  createDefaultSyncMeta,
  mergeProgression,
  parseEnvelope,
  parseSyncMeta,
  resolveDoc,
  type LocalDocMeta,
} from '../syncMerge';
import { createEmptyProgression, recordMissionVictory } from '../../utils/progression';

const win = (key: string, turns: number, kills: number, at: string) =>
  recordMissionVictory(createEmptyProgression(), {
    missionKey: key,
    turns,
    kills,
    marinesAlive: 3,
    completedAt: at,
  });

describe('mergeProgression', () => {
  it('unit les missions et garde les meilleurs scores sans additionner les victoires', () => {
    const a = mergeProgression(
      win('proc:1', 10, 4, '2026-01-01T00:00:00Z'),
      win('classic:a', 8, 2, '2026-01-02T00:00:00Z'),
    );
    const b = win('proc:1', 7, 2, '2026-02-01T00:00:00Z');
    const merged = mergeProgression(a, b);
    expect(Object.keys(merged.completed).sort()).toEqual(['classic:a', 'proc:1']);
    expect(merged.completed['proc:1']).toMatchObject({
      bestTurns: 7,
      bestKills: 4,
      completions: 1,
      lastCompletedAt: '2026-02-01T00:00:00Z',
    });
  });

  it('est idempotente', () => {
    const p = win('proc:2', 5, 5, '2026-01-01T00:00:00Z');
    expect(mergeProgression(p, p)).toEqual(p);
  });
});

describe('resolveDoc', () => {
  const clean: LocalDocMeta = { updatedAt: 1000, dirty: false };
  const dirty: LocalDocMeta = { updatedAt: 5000, dirty: true };

  it('envoie le local quand le serveur est vide', () => {
    const res = resolveDoc('squad_loadout', { A: 'STORM_BOLTER' }, dirty, null, true);
    expect(res).toMatchObject({ push: true, changedLocally: false });
  });

  it('fait gagner le serveur pour les données d’un autre compte', () => {
    const remote = { v: 1 as const, updatedAt: 1, payload: { A: 'ASSAULT_CANNON' } as const };
    const res = resolveDoc('squad_loadout', { A: 'STORM_BOLTER' }, dirty, remote, false);
    expect(res).toMatchObject({ value: remote.payload, push: false, changedLocally: true });
  });

  it('dernière écriture gagnante pour l’escouade', () => {
    const remoteOld = { v: 1 as const, updatedAt: 2000, payload: { A: 'ASSAULT_CANNON' } as const };
    expect(
      resolveDoc('squad_loadout', { A: 'STORM_BOLTER' }, dirty, remoteOld, true),
    ).toMatchObject({ value: { A: 'STORM_BOLTER' }, push: true });
    const remoteNew = { ...remoteOld, updatedAt: 9000 };
    expect(
      resolveDoc('squad_loadout', { A: 'STORM_BOLTER' }, dirty, remoteNew, true),
    ).toMatchObject({ value: remoteNew.payload, push: false, changedLocally: true });
  });

  it('prend le serveur si rien n’a changé localement', () => {
    const remote = { v: 1 as const, updatedAt: 1, payload: { A: 'ASSAULT_CANNON' } as const };
    expect(resolveDoc('squad_loadout', { A: 'STORM_BOLTER' }, clean, remote, true).value).toEqual(
      remote.payload,
    );
  });

  it('fusionne la progression et ne renvoie que si le serveur doit changer', () => {
    const local = win('proc:1', 5, 1, '2026-01-01T00:00:00Z');
    const remoteSame = { v: 1 as const, updatedAt: 1, payload: local };
    expect(resolveDoc('progression', local, dirty, remoteSame, true).push).toBe(false);
    const remoteOther = {
      v: 1 as const,
      updatedAt: 1,
      payload: win('proc:2', 5, 1, '2026-01-01T00:00:00Z'),
    };
    const res = resolveDoc('progression', local, dirty, remoteOther, true);
    expect(res.push).toBe(true);
    expect(res.changedLocally).toBe(true);
    expect(Object.keys(res.value.completed).sort()).toEqual(['proc:1', 'proc:2']);
  });
});

describe('parsing', () => {
  it('rejette une enveloppe invalide et assainit le payload', () => {
    expect(parseEnvelope('progression', { v: 2, updatedAt: 1, payload: {} })).toBeNull();
    expect(parseEnvelope('progression', 'x')).toBeNull();
    const env = parseEnvelope('progression', { v: 1, updatedAt: 3, payload: { junk: true } });
    expect(env?.payload).toEqual(createEmptyProgression());
    expect(
      parseEnvelope('squad_loadout', { v: 1, updatedAt: 3, payload: { A: 'NOPE' } })?.payload,
    ).toBeNull();
  });

  it('retombe sur la méta par défaut si corrompue', () => {
    expect(parseSyncMeta('{oops')).toEqual(createDefaultSyncMeta());
    const meta = parseSyncMeta(
      JSON.stringify({
        userId: 'u1',
        docs: { paint: { updatedAt: 5, dirty: false, recordId: 'r' } },
      }),
    );
    expect(meta.userId).toBe('u1');
    expect(meta.docs.paint).toEqual({ updatedAt: 5, dirty: false, recordId: 'r' });
    expect(meta.docs.progression.dirty).toBe(true);
  });
});
