import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyGameAction, createInitialState } from '../../game/engine';
import {
  SAVE_KEY,
  SAVE_VERSION,
  clearSavedGame,
  isResumableGame,
  loadSavedGame,
  parseSavedGame,
  saveGame,
  serializeGame,
} from '../savegame';

function startedState() {
  return applyGameAction(createInitialState(0), {
    type: 'START_MISSION',
    missionIndex: 0,
    timerEnabled: true,
    seed: 123,
  }).state;
}

describe('savegame serialization & recovery (M9)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects resumable games only during MARINES or STEALERS phases', () => {
    const menu = createInitialState(0);
    expect(isResumableGame(menu)).toBe(false);

    const active = startedState();
    expect(isResumableGame(active)).toBe(true);
    expect(isResumableGame({ ...active, phase: 'STEALERS' })).toBe(true);
    expect(isResumableGame({ ...active, phase: 'GAMEOVER' })).toBe(false);
    expect(isResumableGame({ ...active, started: false })).toBe(false);
  });

  it('roundtrips a valid game state and strips transient fx', () => {
    const active = {
      ...startedState(),
      fx: [{ kind: 'FLOATING_TEXT' as const, x: 1, y: 1, text: 'HIT', color: '#fff' }],
    };
    const raw = serializeGame(active, 1_700_000_000_000);
    const parsed = parseSavedGame(raw);
    expect(parsed).not.toBeNull();
    expect(parsed!.fx).toEqual([]);
    expect(parsed!.turn).toBe(active.turn);
    expect(parsed!.rngState).toBe(active.rngState);
    expect(parsed!.marines.length).toBe(active.marines.length);
  });

  it('rejects malformed, wrong-version, or structurally invalid payloads safely', () => {
    expect(parseSavedGame(null)).toBeNull();
    expect(parseSavedGame('')).toBeNull();
    expect(parseSavedGame('{bad json')).toBeNull();
    expect(parseSavedGame(JSON.stringify({ version: SAVE_VERSION + 1, game: startedState() }))).toBeNull();
    expect(parseSavedGame(JSON.stringify({ version: SAVE_VERSION, game: createInitialState(0) }))).toBeNull();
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
    expect(() => saveGame(active)).not.toThrow();
    expect(loadSavedGame()).toBeNull();
    expect(() => clearSavedGame()).not.toThrow();
  });
});
