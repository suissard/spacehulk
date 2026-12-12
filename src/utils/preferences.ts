import {
  DEFAULT_CAMPAIGN_CURVE_CONFIG,
  sanitizeCampaignCurveConfig,
  type CampaignCurveConfig,
} from '../game/campaign';
import { RULES } from '../game/rules';

/** Multiplicateur de vitesse d'animation de la phase Sporulée. */
export type AiSpeed = 1 | 2 | 4;
export const AI_SPEEDS: readonly AiSpeed[] = [1, 2, 4];

/** Durées de chrono proposées (secondes). */
export const TIMER_PRESETS: readonly number[] = [90, 180, 300, 600];

/** Meilleur temps disponible par tour (secondes). */
export const BEST_TIMER_SECONDS: number = Math.max(...TIMER_PRESETS);

/** Mode d'affichage épuré du plateau (masque les pastilles/surcouches secondaires). */
export type CleanModePref = 'auto' | 'on' | 'off';
export const CLEAN_MODE_PREFS: readonly CleanModePref[] = ['auto', 'on', 'off'];
/** Seuil de largeur viewport (px) en dessous duquel le mode épuré s'active en mode `auto`. */
export const CLEAN_MODE_VIEWPORT_MAX = 480;
/** Seuil de taille de case (px) en dessous duquel le mode épuré s'active en mode `auto`. */
export const CLEAN_MODE_TILE_MIN = 26;

const AI_SPEED_KEY = 'terranullius_ai_speed_v1';
const TIMER_SECONDS_KEY = 'terranullius_timer_seconds_v1';
const TIMER_ENABLED_KEY = 'terranullius_timer_enabled_v1';
const CLEAN_MODE_KEY = 'terranullius_clean_mode_v1';
export const UNLOCK_ALL_UI_KEY = 'terranullius_unlock_all_ui_v1';
export const USE_SEED_CATALOG_KEY = 'terranullius_use_seed_catalog_v1';
export const CAMPAIGN_CURVE_CONFIG_KEY = 'terranullius_campaign_curve_v1';
export const CAMPAIGN_INDEX_KEY = 'terranullius_campaign_index_v1';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Stockage indisponible : préférence non persistée.
  }
}

export function loadAiSpeed(): AiSpeed {
  const n = Number(read(AI_SPEED_KEY));
  return (AI_SPEEDS as readonly number[]).includes(n) ? (n as AiSpeed) : 1;
}

export function saveAiSpeed(speed: AiSpeed): void {
  write(AI_SPEED_KEY, String(speed));
}

export function nextAiSpeed(speed: AiSpeed): AiSpeed {
  const i = AI_SPEEDS.indexOf(speed);
  return AI_SPEEDS[(i + 1) % AI_SPEEDS.length];
}

export function loadTimerSeconds(): number {
  const n = Number(read(TIMER_SECONDS_KEY));
  return TIMER_PRESETS.includes(n) ? n : RULES.turnTimerSeconds;
}

export function saveTimerSeconds(seconds: number): void {
  write(TIMER_SECONDS_KEY, String(seconds));
}

export function loadTimerEnabled(): boolean {
  return read(TIMER_ENABLED_KEY) === '1';
}

export function saveTimerEnabled(enabled: boolean): void {
  write(TIMER_ENABLED_KEY, enabled ? '1' : '0');
}

export function formatTimerPreset(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s === 0 ? `${m} min` : `${m} min ${s}`;
}

export function loadCleanMode(): CleanModePref {
  const v = read(CLEAN_MODE_KEY);
  return v === 'on' || v === 'off' || v === 'auto' ? v : 'auto';
}

export function saveCleanMode(mode: CleanModePref): void {
  write(CLEAN_MODE_KEY, mode);
}

export function loadUnlockAllUi(): boolean {
  return read(UNLOCK_ALL_UI_KEY) === '1';
}

export function saveUnlockAllUi(enabled: boolean): void {
  write(UNLOCK_ALL_UI_KEY, enabled ? '1' : '0');
}

export function loadUseSeedCatalog(): boolean {
  return read(USE_SEED_CATALOG_KEY) !== '0';
}

export function saveUseSeedCatalog(enabled: boolean): void {
  write(USE_SEED_CATALOG_KEY, enabled ? '1' : '0');
}

export function loadCampaignCurveConfig(): CampaignCurveConfig {
  const raw = read(CAMPAIGN_CURVE_CONFIG_KEY);
  if (!raw) return { ...DEFAULT_CAMPAIGN_CURVE_CONFIG };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_CAMPAIGN_CURVE_CONFIG };
    }
    return sanitizeCampaignCurveConfig(parsed as Partial<CampaignCurveConfig>);
  } catch {
    return { ...DEFAULT_CAMPAIGN_CURVE_CONFIG };
  }
}

export function saveCampaignCurveConfig(config: CampaignCurveConfig): void {
  write(CAMPAIGN_CURVE_CONFIG_KEY, JSON.stringify(sanitizeCampaignCurveConfig(config)));
}

export function loadCampaignIndex(): number | null {
  const raw = read(CAMPAIGN_INDEX_KEY);
  if (raw === null) return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export function saveCampaignIndex(index: number): void {
  const normalized = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  write(CAMPAIGN_INDEX_KEY, String(normalized));
}

/**
 * Détermine si le mode épuré doit être actif selon la préférence joueur,
 * la largeur d'écran et la taille effective d'une case du plateau.
 */
export function resolveCleanMode(
  pref: CleanModePref,
  viewportWidth: number,
  tileSize: number,
): boolean {
  if (pref === 'on') return true;
  if (pref === 'off') return false;
  return viewportWidth <= CLEAN_MODE_VIEWPORT_MAX || tileSize < CLEAN_MODE_TILE_MIN;
}
