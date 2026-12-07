import {
  VETERAN_STORAGE_KEY,
  createEmptyVeteranState,
  parseVeteranState,
  type VeteranProgressionState,
} from '../game/veterans';

export function loadVeteranState(): VeteranProgressionState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyVeteranState();
    }
    return parseVeteranState(window.localStorage.getItem(VETERAN_STORAGE_KEY));
  } catch {
    return createEmptyVeteranState();
  }
}

export function saveVeteranState(state: VeteranProgressionState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(VETERAN_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Stockage indisponible (navigation privée / quota)
  }
}
