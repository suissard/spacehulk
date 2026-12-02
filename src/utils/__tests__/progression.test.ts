import { describe, expect, it } from 'vitest';
import {
  PROGRESSION_SCHEMA_VERSION,
  PROGRESSION_STORAGE_KEY,
  buildProceduralMissionDropdownOptions,
  createEmptyProgression,
  getMissionProgressKey,
  getNextUncompletedMission,
  loadProgression,
  parseProgression,
  recordMissionVictory,
  saveProgression,
} from '../progression';

describe('progression storage (versioned localStorage, stats, resilience)', () => {
  it('records victories and tracks best turns, kills, salvagers alive and completion count', () => {
    let data = createEmptyProgression();
    expect(data.version).toBe(PROGRESSION_SCHEMA_VERSION);

    data = recordMissionVictory(data, {
      missionKey: 'proc:5',
      missionNumber: 5,
      turns: 9,
      kills: 7,
      salvagersAlive: 4,
      completedAt: '2026-11-27T18:00:00.000Z',
    });

    expect(data.completed['proc:5']).toEqual({
      missionKey: 'proc:5',
      missionNumber: 5,
      bestTurns: 9,
      bestKills: 7,
      bestSalvagersAlive: 4,
      completions: 1,
      lastCompletedAt: '2026-11-27T18:00:00.000Z',
    });

    // Deuxième victoire plus rapide mais avec moins de kills -> conserve le meilleur de chaque métrique
    data = recordMissionVictory(data, {
      missionKey: 'proc:5',
      missionNumber: 5,
      turns: 6,
      kills: 5,
      salvagersAlive: 5,
      completedAt: '2026-11-27T19:00:00.000Z',
    });

    expect(data.completed['proc:5']).toEqual({
      missionKey: 'proc:5',
      missionNumber: 5,
      bestTurns: 6,
      bestKills: 7,
      bestSalvagersAlive: 5,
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
      salvagersAlive: 5,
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
          bestSalvagersAlive: 5,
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

describe('getNextUncompletedMission & procedural dropdown ordering', () => {
  const win = (
    data: ReturnType<typeof createEmptyProgression>,
    missionNumber: number,
  ) =>
    recordMissionVictory(data, {
      missionKey: `proc:${missionNumber}`,
      missionNumber,
      turns: 6,
      kills: 5,
      salvagersAlive: 5,
      completedAt: '2026-11-28T10:00:00.000Z',
    });

  it('returns 1 for empty progression or classic-only progression', () => {
    const empty = createEmptyProgression();
    expect(getNextUncompletedMission(empty)).toBe(1);

    const classicOnly = recordMissionVictory(empty, {
      missionKey: 'classic:mission1',
      turns: 8,
      kills: 6,
      salvagersAlive: 4,
    });
    expect(getNextUncompletedMission(classicOnly)).toBe(1);
  });

  it('handles consecutive completions, gaps, and full ranges', () => {
    let consecutive = createEmptyProgression();
    for (let i = 1; i <= 6; i++) consecutive = win(consecutive, i);
    expect(getNextUncompletedMission(consecutive)).toBe(7);

    // Trou à la mission #3
    let withGap = createEmptyProgression();
    for (const n of [1, 2, 4, 5, 9]) withGap = win(withGap, n);
    expect(getNextUncompletedMission(withGap)).toBe(3);

    // Trou dès la mission #1
    const missingFirst = win(win(createEmptyProgression(), 2), 3);
    expect(getNextUncompletedMission(missingFirst)).toBe(1);

    // Toutes réussies 1..15 -> 16
    let allFifteen = createEmptyProgression();
    for (let i = 1; i <= 15; i++) allFifteen = win(allFifteen, i);
    expect(getNextUncompletedMission(allFifteen)).toBe(16);
  });

  it('builds a strictly ascending, deduplicated dropdown including completed, next and selected missions', () => {
    let prog = createEmptyProgression();
    for (const n of [1, 2, 3, 5, 25]) prog = win(prog, n);
    // Next uncompleted is #4, user currently selected #42
    const options = buildProceduralMissionDropdownOptions(prog, 42, 10);

    const nums = options.map((o) => o.missionNumber);
    // Ordre strictement croissant sans doublon
    for (let i = 1; i < nums.length; i++) {
      expect(nums[i]).toBeGreaterThan(nums[i - 1]);
    }

    expect(nums).toContain(1);
    expect(nums).toContain(4);
    expect(nums).toContain(25);
    expect(nums).toContain(42);

    const nextItems = options.filter((o) => o.isNextUncompleted);
    expect(nextItems).toHaveLength(1);
    expect(nextItems[0].missionNumber).toBe(4);
    expect(nextItems[0].completed).toBe(false);

    expect(options.find((o) => o.missionNumber === 25)?.completed).toBe(true);
    expect(options.find((o) => o.missionNumber === 42)?.completed).toBe(false);
  });
});
