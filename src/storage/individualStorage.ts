import {
  DEFAULT_SLOT_CODES,
  INDIVIDUAL_ROSTER_STORAGE_KEY,
  parseAndMigrateIndividualsState,
  type SquadIndividualsState,
} from '../game/individuals';

export function loadIndividualsState(
  legacyNamesByCode?: Readonly<Record<string, string>>,
): SquadIndividualsState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return parseAndMigrateIndividualsState(null, DEFAULT_SLOT_CODES, legacyNamesByCode);
    }
    const raw = window.localStorage.getItem(INDIVIDUAL_ROSTER_STORAGE_KEY);
    return parseAndMigrateIndividualsState(raw, DEFAULT_SLOT_CODES, legacyNamesByCode);
  } catch {
    return parseAndMigrateIndividualsState(null, DEFAULT_SLOT_CODES, legacyNamesByCode);
  }
}

export function saveIndividualsState(state: SquadIndividualsState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(INDIVIDUAL_ROSTER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode failures
  }
}
