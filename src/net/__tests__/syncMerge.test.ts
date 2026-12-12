import { describe, expect, it } from 'vitest';
import {
  SESSION_STORAGE_KEYS,
  SYNC_KINDS,
  createDefaultPayload,
  createDefaultSyncMeta,
  mergeProgression,
  parseEnvelope,
  parseSyncMeta,
  purgeSessionStorage,
  resolveDoc,
  type LocalDocMeta,
} from '../syncMerge';
import { assignPoolIndividualToSlot, createDefaultIndividualsState } from '../../game/individuals';
import { createDefaultSquadPaintConfig } from '../../paint/storage';
import { createEmptyProgression, recordMissionVictory } from '../../utils/progression';
import { UNLOCK_ALL_UI_KEY } from '../../utils/preferences';

const win = (key: string, turns: number, kills: number, at: string) =>
  recordMissionVictory(createEmptyProgression(), {
    missionKey: key,
    turns,
    kills,
    salvagersAlive: 3,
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
    const res = resolveDoc('squad_loadout', { A: 'HEAVY_RIVETER' }, dirty, null, true);
    expect(res).toMatchObject({ push: true, changedLocally: false });
  });

  it('fait gagner le serveur pour les données d’un autre compte', () => {
    const remote = { v: 1 as const, updatedAt: 1, payload: { A: 'ROTARY_AUTOCANNON' } as const };
    const res = resolveDoc('squad_loadout', { A: 'HEAVY_RIVETER' }, dirty, remote, false);
    expect(res).toMatchObject({ value: remote.payload, push: false, changedLocally: true });
  });

  it('réinitialise sur les valeurs par défaut sans pousser si aucun document distant et propriétaire différent (anti-fuite B5)', () => {
    // Progression locale remplie (joueur A) + compte neuf joueur B (remote = null, sameOwner = false)
    const localProg = win('proc:4', 8, 12, '2026-03-01T00:00:00Z');
    const progRes = resolveDoc('progression', localProg, dirty, null, false);
    expect(progRes).toEqual({
      value: createEmptyProgression(),
      push: false,
      changedLocally: true,
      updatedAt: 0,
    });

    // Dotations d'équipe locales remplies
    const loadoutRes = resolveDoc('squad_loadout', { L: 'CEM_OPERATOR' }, dirty, null, false);
    expect(loadoutRes).toEqual({
      value: null,
      push: false,
      changedLocally: true,
      updatedAt: 0,
    });

    // Peinture locale personnalisée
    const customPaint = createDefaultSquadPaintConfig();
    customPaint.salvagers.L = {
      ...customPaint.salvagers.L,
      name: 'Ferrailleur A',
    };
    const paintRes = resolveDoc('paint', customPaint, dirty, null, false);
    expect(paintRes).toEqual({
      value: createDefaultPayload('paint'),
      push: false,
      changedLocally: true,
      updatedAt: 0,
    });

    // Déjà aux valeurs par défaut : ne marque pas changedLocally et ne pousse rien
    const alreadyClean = resolveDoc('progression', createEmptyProgression(), clean, null, false);
    expect(alreadyClean).toEqual({
      value: createEmptyProgression(),
      push: false,
      changedLocally: false,
      updatedAt: 0,
    });
  });

  it('dernière écriture gagnante pour l’équipe', () => {
    const remoteOld = { v: 1 as const, updatedAt: 2000, payload: { A: 'ROTARY_AUTOCANNON' } as const };
    expect(
      resolveDoc('squad_loadout', { A: 'HEAVY_RIVETER' }, dirty, remoteOld, true),
    ).toMatchObject({ value: { A: 'HEAVY_RIVETER' }, push: true });
    const remoteNew = { ...remoteOld, updatedAt: 9000 };
    expect(
      resolveDoc('squad_loadout', { A: 'HEAVY_RIVETER' }, dirty, remoteNew, true),
    ).toMatchObject({ value: remoteNew.payload, push: false, changedLocally: true });
  });

  it('prend le serveur si rien n’a changé localement', () => {
    const remote = { v: 1 as const, updatedAt: 1, payload: { A: 'ROTARY_AUTOCANNON' } as const };
    expect(resolveDoc('squad_loadout', { A: 'HEAVY_RIVETER' }, clean, remote, true).value).toEqual(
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

describe('purgeSessionStorage', () => {
  it('purge les clés liées au compte sans toucher aux préférences UI ni à l’onboarding', () => {
    const store = new Map<string, string>([
      ['terranullius_progression_v1', '{"version":1,"completed":{"proc:1":{}}}'],
      ['terranullius_squad_loadout_v1', '{"L":"CEM_OPERATOR"}'],
      ['terranullius.paint.v1', '{"version":1}'],
      ['terranullius_economy_server_v1', '{"userId":"u1"}'],
      ['terranullius_mission_run_v1', '{"token":"secret"}'],
      ['terranullius_save_v2', '{"version":2}'],
      ['terranullius_sync_meta_v1', '{"userId":"u1"}'],
      // Préférences appareil conservées
      ['terranullius_ai_speed_v1', '2'],
      ['terranullius_timer_seconds_v1', '180'],
      ['terranullius_timer_enabled_v1', '1'],
      ['terranullius_clean_mode_v1', 'on'],
      ['terranullius_onboarding_seen_v1', '1'],
    ]);

    purgeSessionStorage({
      removeItem: (key: string) => {
        store.delete(key);
      },
    });

    for (const key of SESSION_STORAGE_KEYS) {
      expect(store.has(key)).toBe(false);
    }
    expect(store.get('terranullius_ai_speed_v1')).toBe('2');
    expect(store.get('terranullius_timer_seconds_v1')).toBe('180');
    expect(store.get('terranullius_timer_enabled_v1')).toBe('1');
    expect(store.get('terranullius_clean_mode_v1')).toBe('on');
    expect(store.get('terranullius_onboarding_seen_v1')).toBe('1');
  });

  it('purge aussi le vivier d’individus, les armures d’équipe, le stock d’armures et unlockAllUi (A23)', () => {
    const store = new Map<string, string>([
      ['terranullius_individuals_v1', '{"version":2,"assignedByCode":{}}'],
      ['terranullius_squad_armor_v1', '{"L":"HEAVY"}'],
      ['terranullius_armor_stock_v1', '{"HEAVY":3}'],
      [UNLOCK_ALL_UI_KEY, '1'],
      ['terranullius_audio_enabled_v1', 'true'],
    ]);

    purgeSessionStorage({
      removeItem: (key: string) => {
        store.delete(key);
      },
    });

    expect(SESSION_STORAGE_KEYS).toContain(UNLOCK_ALL_UI_KEY);
    expect(store.has('terranullius_individuals_v1')).toBe(false);
    expect(store.has('terranullius_squad_armor_v1')).toBe(false);
    expect(store.has('terranullius_armor_stock_v1')).toBe(false);
    expect(store.has(UNLOCK_ALL_UI_KEY)).toBe(false);
    expect(store.get('terranullius_audio_enabled_v1')).toBe('true');
  });

  it('couvre l’intégralité des clés localStorage de session déclarées dans src/ (A23)', () => {
    const RAW_SRC = import.meta.glob<string>('/src/**/*.{ts,tsx}', {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    // Clés volontairement conservées hors session (préférences d'appareil ou économie locale hors ligne).
    const ALLOWED_NON_SESSION_KEYS = new Set([
      'terranullius_ai_speed_v1',
      'terranullius_timer_seconds_v1',
      'terranullius_timer_enabled_v1',
      'terranullius_clean_mode_v1',
      'terranullius_unlock_all_ui_v1',
      'terranullius_use_seed_catalog_v1',
      'terranullius_campaign_curve_v1',
      'terranullius_difficulty_ladder_v1',
      'terranullius_combat_model_v1',
      'terranullius_onboarding_seen_v1',
      'terranullius_audio_enabled_v1',
      'terranullius_economy_v1',
      'terranullius_resources_v1',
      'terranullius_squad_presets_v1',
    ]);

    const discovered = new Set<string>();
    const keyRe = /['"](terranullius[_ .][a-z0-9_.-]+)['"]/gi;
    for (const [file, content] of Object.entries(RAW_SRC)) {
      if (file.includes('__tests__')) continue;
      for (const match of content.matchAll(keyRe)) {
        discovered.add(match[1]);
      }
    }

    const sessionSet = new Set(SESSION_STORAGE_KEYS);
    const unclassified = [...discovered].filter(
      (k) => !sessionSet.has(k) && !ALLOWED_NON_SESSION_KEYS.has(k),
    );
    expect(unclassified).toEqual([]);
  });

  it('nettoie un payload individuals distant (sans palette) et l’applique en reprise multi-appareils (A4)', () => {
    expect(SYNC_KINDS).toContain('individuals');
    const base = createDefaultIndividualsState(777);
    const promoted = assignPoolIndividualToSlot(base, 'L', base.pool[0].id);
    const dirtyRemotePayload = {
      ...promoted,
      assignedByCode: {
        ...promoted.assignedByCode,
        L: {
          ...promoted.assignedByCode.L,
          name: 'Vane Cloud',
          palette: { armor: '#112233' },
        },
      },
    };

    const parsed = parseEnvelope('individuals', {
      v: 1,
      updatedAt: 5000,
      payload: dirtyRemotePayload,
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.payload.assignedByCode.L.name).toBe('Vane Cloud');
    expect('palette' in (parsed?.payload.assignedByCode.L ?? {})).toBe(false);

    const localDefault = createDefaultPayload('individuals');
    const resolved = resolveDoc('individuals', localDefault, { updatedAt: 0, dirty: false }, parsed, true);
    expect(resolved.changedLocally).toBe(true);
    expect(resolved.push).toBe(false);
    expect(resolved.value.assignedByCode.L.id).toBe(base.pool[0].id);
    expect(resolved.value.assignedByCode.L.name).toBe('Vane Cloud');

    const crossAccount = resolveDoc(
      'individuals',
      promoted,
      { updatedAt: 9999, dirty: true },
      null,
      false,
    );
    expect(crossAccount.changedLocally).toBe(true);
    expect(crossAccount.push).toBe(false);
    expect(crossAccount.value.assignedByCode.L.name).not.toBe(promoted.assignedByCode.L.name);
  });
});
