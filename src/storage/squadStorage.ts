import {
  SQUAD_LOADOUT_STORAGE_KEY,
  parseSquadLoadoutConfig,
  type SquadLoadoutMap,
} from '../game/squad';

export function loadSquadLoadoutConfig(): SquadLoadoutMap | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SQUAD_LOADOUT_STORAGE_KEY);
    if (!raw) return null;
    return parseSquadLoadoutConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveSquadLoadoutConfig(config: SquadLoadoutMap | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!config) {
      window.localStorage.removeItem(SQUAD_LOADOUT_STORAGE_KEY);
      return;
    }
    const parsed = parseSquadLoadoutConfig(config);
    if (!parsed) {
      window.localStorage.removeItem(SQUAD_LOADOUT_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(SQUAD_LOADOUT_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota or private mode failures
  }
}
