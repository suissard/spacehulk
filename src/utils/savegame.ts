import {
  createInitialSalvagerD100State,
  createInitialSporedD100State,
} from '../game/d100';
import { normalizeLegacySpored } from '../game/enemyProfile';
import type { GameState } from '../game/types';

/** Clé localStorage de la partie en cours. Changer `SAVE_VERSION` invalide les anciennes sauvegardes. */
export const SAVE_KEY = 'terranullius_save_v2';
export const SAVE_VERSION = 2;

interface SaveEnvelope {
  version: number;
  savedAt: number;
  game: GameState;
}

/** Une partie est sauvegardable tant qu'elle est en cours. */
export function isResumableGame(game: GameState): boolean {
  return game.started && (game.phase === 'SALVAGERS' || game.phase === 'SPORED');
}

export function serializeGame(game: GameState, savedAt: number): string {
  const envelope: SaveEnvelope = { version: SAVE_VERSION, savedAt, game: { ...game, fx: [] } };
  return JSON.stringify(envelope);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/**
 * Valide une sauvegarde brute. Toute anomalie renvoie `null` (sauvegarde ignorée)
 * plutôt que de risquer de charger un état incohérent.
 */
export function parseSavedGame(raw: string | null): GameState | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(data) || data.version !== SAVE_VERSION || !isObject(data.game)) return null;
  const g = data.game;
  const valid =
    g.started === true &&
    (g.phase === 'SALVAGERS' || g.phase === 'SPORED') &&
    Array.isArray(g.grid) &&
    g.grid.length > 0 &&
    Array.isArray(g.salvagers) &&
    Array.isArray(g.spored) &&
    Array.isArray(g.blips) &&
    Array.isArray(g.logs) &&
    isObject(g.doors) &&
    isObject(g.mission) &&
    Array.isArray((g.mission as Record<string, unknown>).map) &&
    typeof g.rngState === 'number' &&
    typeof g.turn === 'number' &&
    typeof g.turnTimeLimit === 'number' &&
    typeof g.timeLeft === 'number';
  if (!valid) return null;
  const game = g as unknown as GameState;
  // Sauvegardes antérieures : normalisation des compositions et hydratation d100.
  return {
    ...game,
    salvagers: game.salvagers.map((m) =>
      m.d100 ? m : { ...m, d100: createInitialSalvagerD100State(m) },
    ),
    spored: game.spored.map((st) => {
      const normalized = normalizeLegacySpored(st);
      return normalized.d100 ? normalized : { ...normalized, d100: createInitialSporedD100State(normalized) };
    }),
    fx: [],
  };
}

export function loadSavedGame(): GameState | null {
  try {
    return parseSavedGame(window.localStorage.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}

export function saveGame(game: GameState, savedAt = Date.now()): void {
  try {
    if (isResumableGame(game)) {
      window.localStorage.setItem(SAVE_KEY, serializeGame(game, savedAt));
    } else {
      window.localStorage.removeItem(SAVE_KEY);
    }
  } catch {
    // Stockage indisponible (navigation privée / quota) : on joue sans sauvegarde.
  }
}

export function clearSavedGame(): void {
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
