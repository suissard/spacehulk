import { describe, expect, it } from 'vitest';
import {
  PROGRESSION_SCHEMA_VERSION,
  PROGRESSION_STORAGE_KEY,
  createEmptyProgression,
  getMissionProgressKey,
  loadProgression,
  parseProgression,
  recordMissionVictory,
  saveProgression,
} from '../progression';

describe('progression storage (versioned localStorage, stats, resilience)', () => {
  it('records victories and tracks best turns, kills, marines alive and completion count', () => {
    let data = createEmptyProgression();
    expect(data.version).toBe(PROGRESSION_SCHEMA_VERSION);

    data = recordMissionVictory(data, {
      missionKey: 'proc:5',
      missionNumber: 5,
      turns: 9,
      kills: 7,
      marinesAlive: 4,
      completedAt: '2026-11-27T18:00:00.000Z',
    });

    expect(data.completed['proc:5']).toEqual({
      missionKey: 'proc:5',
      missionNumber: 5,
      bestTurns: 9,
      bestKills: 7,
      bestMarinesAlive: 4,
      completions: 1,
      lastCompletedAt: '2026-11-27T18:00:00.000Z',
    });

    // Deuxième victoire plus rapide mais avec moins de kills -> conserve le meilleur de chaque métrique
    data = recordMissionVictory(data, {
      missionKey: 'proc:5',
      missionNumber: 5,
      turns: 6,
      kills: 5,
      marinesAlive: 5,
      completedAt: '2026-11-27T19:00:00.000Z',
    });

    expect(data.completed['proc:5']).toEqual({
      missionKey: 'proc:5',
      missionNumber: 5,
      bestTurns: 6,
      bestKills: 7,
      bestMarinesAlive: 5,
      completions: 2,
      lastCompletedAt: '2026-11-27T19:00:00.000Z',
    });
  });

  it('persists and reloads versioned progression cleanly through a storage backend', () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    const key = getMissionProgressKey({ id: 'proc-12', isProcedural: true, missionNumber: 12 });
    expect(key).toBe('proc:12');

    const updated = recordMissionVictory(createEmptyProgression(), {
      missionKey: key,
      missionNumber: 12,
      turns: 8,
      kills: 11,
      marinesAlive: 5,
      completedAt: '2026-11-27T19:30:00.000Z',
    });

    expect(saveProgression(updated, mockStorage)).toBe(true);
    expect(store.has(PROGRESSION_STORAGE_KEY)).toBe(true);

    const reloaded = loadProgression(mockStorage);
    expect(reloaded).toEqual(updated);
  });

  it('falls back safely to empty progression on missing, corrupted, wrong-version or quota-exceeded storage', () => {
    // Stockage absent (SSR / mode privé bloqué)
    expect(loadProgression(null)).toEqual(createEmptyProgression());
    expect(saveProgression(createEmptyProgression(), null)).toBe(false);

    // JSON corrompu
    expect(parseProgression('{not valid json')).toEqual(createEmptyProgression());
    // Type racine invalide
    expect(parseProgression('[]')).toEqual(createEmptyProgression());
    // Version future / inconnue
    expect(parseProgression(JSON.stringify({ version: 99, completed: {} }))).toEqual(
      createEmptyProgression(),
    );

    // Entrée partiellement corrompue ignorée sans perdre les entrées valides
    const mixed = JSON.stringify({
      version: 1,
      completed: {
        bad: { missionKey: 123 },
        'proc:1': {
          missionKey: 'proc:1',
          missionNumber: 1,
          bestTurns: 5,
          bestKills: 4,
          bestMarinesAlive: 5,
          completions: 1,
          lastCompletedAt: '2026-11-27T19:00:00.000Z',
        },
      },
    });
    const parsed = parseProgression(mixed);
    expect(Object.keys(parsed.completed)).toEqual(['proc:1']);

    // Erreur de quota / sécurité à l'écriture et à la lecture -> aucun crash
    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadProgression(throwingStorage)).toEqual(createEmptyProgression());
    expect(saveProgression(createEmptyProgression(), throwingStorage)).toBe(false);
  });
});
