import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyGameAction, createInitialState } from '../../game/engine';
import {
  LEGACY_SAVE_VERSION,
  SAVE_KEY,
  SAVE_VERSION,
  clearSavedGame,
  isResumableGame,
  loadSavedGame,
  loadSavedSession,
  parseSavedGame,
  parseSavedSession,
  saveGame,
  serializeGame,
} from '../savegame';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';

function startedState() {
  return applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission: REFERENCE_MISSIONS[0],
    timerEnabled: true,
    seed: 123,
  }).state;
}

describe('savegame serialization & recovery (M9)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects resumable games only during SALVAGERS or SPORED phases', () => {
    const menu = createInitialState(0, REFERENCE_MISSIONS[0]);
    expect(isResumableGame(menu)).toBe(false);

    const active = startedState();
    expect(isResumableGame(active)).toBe(true);
    expect(isResumableGame({ ...active, phase: 'SPORED' })).toBe(true);
    expect(isResumableGame({ ...active, phase: 'GAMEOVER' })).toBe(false);
    expect(isResumableGame({ ...active, started: false })).toBe(false);
  });

  it('roundtrips a valid game state and strips transient fx', () => {
    const active = {
      ...startedState(),
      fx: [{ kind: 'SHAKE' as const, intensity: 4, durationMs: 200 }],
    };
    const raw = serializeGame(active, 1_700_000_000_000);
    const parsed = parseSavedGame(raw);
    expect(parsed).not.toBeNull();
    expect(parsed!.fx).toEqual([]);
    expect(parsed!.turn).toBe(active.turn);
    expect(parsed!.rngState).toBe(active.rngState);
    expect(parsed!.salvagers.length).toBe(active.salvagers.length);
  });

  it('rejects malformed, wrong-version, or structurally invalid payloads safely', () => {
    expect(parseSavedGame(null)).toBeNull();
    expect(parseSavedGame('')).toBeNull();
    expect(parseSavedGame('{bad json')).toBeNull();
    expect(
      parseSavedGame(JSON.stringify({ version: 1, game: startedState() })),
    ).toBeNull();
    expect(
      parseSavedGame(JSON.stringify({ version: SAVE_VERSION + 1, game: startedState() })),
    ).toBeNull();
    expect(
      parseSavedGame(
        JSON.stringify({
          version: SAVE_VERSION,
          game: createInitialState(0, REFERENCE_MISSIONS[0]),
        }),
      ),
    ).toBeNull();
    expect(
      parseSavedGame(
        JSON.stringify({
          version: SAVE_VERSION,
          game: { ...startedState(), grid: [] },
        }),
      ),
    ).toBeNull();
    expect(
      parseSavedGame(
        JSON.stringify({
          version: SAVE_VERSION,
          game: { ...startedState(), rngState: 'nan' },
        }),
      ),
    ).toBeNull();
  });

  it('persists, loads, clears and handles hostile localStorage without throwing', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });

    const active = startedState();
    saveGame(active, 42);
    expect(store.has(SAVE_KEY)).toBe(true);
    expect(loadSavedGame()?.rngState).toBe(active.rngState);

    // Sauvegarder un état GAMEOVER supprime la sauvegarde existante
    saveGame({ ...active, phase: 'GAMEOVER' });
    expect(store.has(SAVE_KEY)).toBe(false);
    expect(loadSavedGame()).toBeNull();

    saveGame(active);
    clearSavedGame();
    expect(store.has(SAVE_KEY)).toBe(false);

    // Stockage hostile (QuotaExceededError) : aucune exception propagée
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
        removeItem: () => {
          throw new Error('denied');
        },
      },
    });
    expect(saveGame(active)).toEqual({ ok: false, reason: 'quota' });
    expect(loadSavedGame()).toBeNull();
    expect(() => clearSavedGame()).not.toThrow();
  });

  it('persiste lentCodes / lentArmorCodes et migre les sauvegardes v2 sans rien perdre (A24)', () => {
    const active = startedState();
    const rawV3 = serializeGame(active, 1_700_000_000_000, {
      lentCodes: ['G', 'G', 'D'],
      lentArmorCodes: ['G'],
    });
    const session = parseSavedSession(rawV3);
    expect(session).not.toBeNull();
    expect(session!.lentCodes).toEqual(['G', 'D']);
    expect(session!.lentArmorCodes).toEqual(['G']);

    // Sauvegarde v2 existante (sans lentCodes/lentArmorCodes) : migrée sans perte
    const legacyV2 = JSON.stringify({
      version: LEGACY_SAVE_VERSION,
      savedAt: 1_699_000_000_000,
      game: active,
    });
    const migrated = parseSavedSession(legacyV2);
    expect(migrated).not.toBeNull();
    expect(migrated!.game.rngState).toBe(active.rngState);
    expect(migrated!.game.turn).toBe(active.turn);
    expect(migrated!.lentCodes).toEqual([]);
    expect(migrated!.lentArmorCodes).toEqual([]);

    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });
    expect(saveGame(active, 42, { lentCodes: ['G'], lentArmorCodes: ['G'] })).toEqual({ ok: true });
    expect(loadSavedSession()?.lentCodes).toEqual(['G']);
    expect(loadSavedSession()?.lentArmorCodes).toEqual(['G']);
  });
});
