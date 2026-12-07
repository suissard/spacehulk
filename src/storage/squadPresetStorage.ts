import {
  SQUAD_PRESETS_STORAGE_KEY,
  parseSquadPresets,
  type SquadPreset,
} from '../game/squadPresets';

export function loadSquadPresets(): SquadPreset[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(SQUAD_PRESETS_STORAGE_KEY);
    return raw ? parseSquadPresets(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveSquadPresets(presets: readonly SquadPreset[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      SQUAD_PRESETS_STORAGE_KEY,
      JSON.stringify(parseSquadPresets(presets)),
    );
  } catch {
    // Quota ou navigation privée : le modèle reste en mémoire pour la session.
  }
}
