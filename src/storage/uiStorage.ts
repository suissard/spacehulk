export const ONBOARDING_STORAGE_KEY = 'terranullius_onboarding_seen_v1';
export const AUDIO_ENABLED_STORAGE_KEY = 'terranullius_audio_enabled_v1';

/** Marque l'écran de présentation / camp de base comme vu sur cet appareil. */
export function writeOnboardingSeen(): void {
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

/** Charge l'activation audio locale de l'appareil (activée par défaut). */
export function loadAudioEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const raw = window.localStorage.getItem(AUDIO_ENABLED_STORAGE_KEY);
    if (raw === 'false' || raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

/** Persiste l'activation audio locale sur l'appareil. */
export function saveAudioEnabled(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(AUDIO_ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Stockage indisponible (navigation privée / quota)
  }
}
