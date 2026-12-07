/**
 * Modèles d'équipement réutilisables : une composition (arme + armure par emplacement)
 * enregistrée sous un nom, que le joueur réapplique en un geste dans l'Escouade.
 * Module pur : parsing défensif, aucune dépendance au DOM.
 */
import { parseSquadArmorMap, type SquadArmorMap } from './armors';
import { parseSquadLoadoutConfig, type SquadLoadoutMap } from './squad';

export const SQUAD_PRESETS_STORAGE_KEY = 'terranullius_squad_presets_v1';
export const MAX_SQUAD_PRESETS = 8;
export const MAX_PRESET_NAME_LENGTH = 32;

export interface SquadPreset {
  id: string;
  name: string;
  loadouts: SquadLoadoutMap;
  armors: SquadArmorMap;
  /** Horodatage ISO de la dernière sauvegarde. */
  savedAt: string;
}

export function sanitizePresetName(raw: unknown, fallback = 'Modèle'): string {
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  return (text || fallback).slice(0, MAX_PRESET_NAME_LENGTH);
}

function parsePreset(raw: unknown): SquadPreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) return null;
  const loadouts = parseSquadLoadoutConfig(o.loadouts);
  if (!loadouts) return null;
  return {
    id: o.id.slice(0, 64),
    name: sanitizePresetName(o.name),
    loadouts,
    armors: parseSquadArmorMap(o.armors) ?? {},
    savedAt: typeof o.savedAt === 'string' ? o.savedAt : new Date(0).toISOString(),
  };
}

/** Lit une liste de modèles (entrées invalides ignorées, doublons d'id écartés, plafond respecté). */
export function parseSquadPresets(raw: unknown): SquadPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: SquadPreset[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const preset = parsePreset(item);
    if (!preset || seen.has(preset.id)) continue;
    seen.add(preset.id);
    out.push(preset);
    if (out.length >= MAX_SQUAD_PRESETS) break;
  }
  return out;
}

/**
 * Enregistre une composition. Un modèle du même nom (casse ignorée) est remplacé ;
 * sinon il est ajouté en tête, dans la limite de `MAX_SQUAD_PRESETS`.
 */
export function upsertSquadPreset(
  presets: readonly SquadPreset[],
  input: { name: string; loadouts: SquadLoadoutMap; armors: SquadArmorMap },
  now: Date = new Date(),
): { presets: SquadPreset[]; replaced: boolean } | { error: string } {
  const loadouts = parseSquadLoadoutConfig(input.loadouts);
  if (!loadouts) return { error: 'Composition invalide : rien à enregistrer.' };
  const name = sanitizePresetName(input.name);
  const existing = presets.find((p) => p.name.toLowerCase() === name.toLowerCase());
  const preset: SquadPreset = {
    id: existing?.id ?? `preset-${now.getTime().toString(36)}-${presets.length}`,
    name,
    loadouts,
    armors: parseSquadArmorMap(input.armors) ?? {},
    savedAt: now.toISOString(),
  };
  if (existing) {
    return { presets: presets.map((p) => (p.id === existing.id ? preset : p)), replaced: true };
  }
  if (presets.length >= MAX_SQUAD_PRESETS) {
    return { error: `${MAX_SQUAD_PRESETS} modèles maximum : supprimez-en un d’abord.` };
  }
  return { presets: [preset, ...presets], replaced: false };
}

export function removeSquadPreset(presets: readonly SquadPreset[], id: string): SquadPreset[] {
  return presets.filter((p) => p.id !== id);
}
