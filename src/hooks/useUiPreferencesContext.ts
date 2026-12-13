import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_CAMPAIGN_CURVE_CONFIG,
  sanitizeCampaignCurveConfig,
  type CampaignCurveConfig,
} from '../game/campaign';
import {
  cloneDefaultDifficultyLadder,
  sanitizeDifficultyLadder,
  type DifficultyLadder,
  type DifficultyLadderValidationResult,
  type DifficultyTierStep,
} from '../game/difficultyLadder';
import type { SoundId } from '../game/types';
import {
  clearCampaignIndex as clearStoredCampaignIndex,
  loadAiSpeed,
  loadCampaignCurveConfig,
  loadCampaignIndex,
  loadCleanMode,
  loadDifficultyLadder,
  loadTimerEnabled,
  loadTimerSeconds,
  loadUnlockAllUi,
  loadUseSeedCatalog,
  nextAiSpeed,
  saveAiSpeed,
  saveCampaignCurveConfig,
  saveCampaignIndex,
  saveCleanMode,
  saveDifficultyLadder,
  saveTimerEnabled,
  saveTimerSeconds,
  saveUnlockAllUi,
  saveUseSeedCatalog,
  type AiSpeed,
  type CleanModePref,
} from '../utils/preferences';
import { useAudio } from './useAudio';
import { useDocumentVisible } from './useDocumentVisible';
import { useReducedMotion } from './useReducedMotion';

export interface UiPreferencesContextValue {
  audioEnabled: boolean;
  initAudio: () => void;
  playSounds: (sounds: SoundId[]) => void;
  toggleAudio: () => void;
  updateAmbientTension: (spored: number, reducedMotion: boolean) => void;
  reducedMotion: boolean;
  docVisible: boolean;
  aiSpeed: AiSpeed;
  cycleAiSpeed: () => void;
  timerEnabled: boolean;
  setTimerEnabled: (enabled: boolean) => void;
  timerSeconds: number;
  setTimerSeconds: (seconds: number) => void;
  cleanModePref: CleanModePref;
  setCleanModePref: (pref: CleanModePref) => void;
  unlockAllUi: boolean;
  setUnlockAllUi: (enabled: boolean) => void;
  useSeedCatalog: boolean;
  setUseSeedCatalog: (enabled: boolean) => void;
  campaignCurveConfig: CampaignCurveConfig;
  setCampaignCurveConfig: (next: Partial<CampaignCurveConfig>) => void;
  resetCampaignCurveConfig: () => void;
  difficultyLadder: DifficultyTierStep[];
  setDifficultyLadder: (next: DifficultyLadder) => DifficultyLadderValidationResult;
  resetDifficultyLadder: () => void;
  campaignIndex: number | null;
  setCampaignIndex: (index: number) => void;
  clearCampaignIndex: () => void;
}

const UiPreferencesContext = createContext<UiPreferencesContextValue | null>(null);

/**
 * Préférences locales d'interface et d'audio propres à l'appareil
 * (indépendantes du compte joueur et de la synchronisation cloud).
 */
export function UiPreferencesProvider({ children }: { children: ReactNode }) {
  const { audioEnabled, initAudio, playSounds, toggleAudio, updateAmbientTension } = useAudio();
  const reducedMotion = useReducedMotion();
  const docVisible = useDocumentVisible();

  const [aiSpeed, setAiSpeed] = useState<AiSpeed>(() => loadAiSpeed());
  const [timerEnabled, setTimerEnabledState] = useState(() => loadTimerEnabled());
  const [timerSeconds, setTimerSecondsState] = useState(() => loadTimerSeconds());
  const [cleanModePref, setCleanModePrefState] = useState<CleanModePref>(() => loadCleanMode());
  const [unlockAllUi, setUnlockAllUiState] = useState<boolean>(() => loadUnlockAllUi());
  const [useSeedCatalog, setUseSeedCatalogState] = useState<boolean>(() => loadUseSeedCatalog());
  const [campaignCurveConfig, setCampaignCurveConfigState] = useState<CampaignCurveConfig>(() =>
    loadCampaignCurveConfig(),
  );
  const [difficultyLadder, setDifficultyLadderState] = useState<DifficultyTierStep[]>(() =>
    loadDifficultyLadder(),
  );
  const [campaignIndex, setCampaignIndexState] = useState<number | null>(() => loadCampaignIndex());

  const cycleAiSpeed = useCallback(() => {
    setAiSpeed((s) => {
      const next = nextAiSpeed(s);
      saveAiSpeed(next);
      return next;
    });
  }, []);

  const setTimerEnabled = useCallback((enabled: boolean) => {
    setTimerEnabledState(enabled);
    saveTimerEnabled(enabled);
  }, []);

  const setTimerSeconds = useCallback((seconds: number) => {
    setTimerSecondsState(seconds);
    saveTimerSeconds(seconds);
  }, []);

  const setCleanModePref = useCallback((pref: CleanModePref) => {
    setCleanModePrefState(pref);
    saveCleanMode(pref);
  }, []);

  const setUnlockAllUi = useCallback((enabled: boolean) => {
    setUnlockAllUiState(enabled);
    saveUnlockAllUi(enabled);
  }, []);

  const setUseSeedCatalog = useCallback((enabled: boolean) => {
    setUseSeedCatalogState(enabled);
    saveUseSeedCatalog(enabled);
  }, []);

  const setCampaignCurveConfig = useCallback((next: Partial<CampaignCurveConfig>) => {
    setCampaignCurveConfigState((prev) => {
      const merged = sanitizeCampaignCurveConfig({ ...prev, ...next });
      saveCampaignCurveConfig(merged);
      return merged;
    });
  }, []);

  const resetCampaignCurveConfig = useCallback(() => {
    const def = { ...DEFAULT_CAMPAIGN_CURVE_CONFIG };
    setCampaignCurveConfigState(def);
    saveCampaignCurveConfig(def);
  }, []);

  const setDifficultyLadder = useCallback(
    (next: DifficultyLadder): DifficultyLadderValidationResult => {
      const result = saveDifficultyLadder(next);
      if (result.valid) {
        setDifficultyLadderState(sanitizeDifficultyLadder(next));
      }
      return result;
    },
    [],
  );

  const resetDifficultyLadder = useCallback(() => {
    const def = cloneDefaultDifficultyLadder();
    setDifficultyLadderState(def);
    saveDifficultyLadder(def);
  }, []);

  const setCampaignIndex = useCallback((index: number) => {
    const normalized = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
    setCampaignIndexState(normalized);
    saveCampaignIndex(normalized);
  }, []);

  const clearCampaignIndex = useCallback(() => {
    setCampaignIndexState(null);
    clearStoredCampaignIndex();
  }, []);

  const value = useMemo<UiPreferencesContextValue>(
    () => ({
      audioEnabled,
      initAudio,
      playSounds,
      toggleAudio,
      updateAmbientTension,
      reducedMotion,
      docVisible,
      aiSpeed,
      cycleAiSpeed,
      timerEnabled,
      setTimerEnabled,
      timerSeconds,
      setTimerSeconds,
      cleanModePref,
      setCleanModePref,
      unlockAllUi,
      setUnlockAllUi,
      useSeedCatalog,
      setUseSeedCatalog,
      campaignCurveConfig,
      setCampaignCurveConfig,
      resetCampaignCurveConfig,
      difficultyLadder,
      setDifficultyLadder,
      resetDifficultyLadder,
      campaignIndex,
      setCampaignIndex,
      clearCampaignIndex,
    }),
    [
      audioEnabled,
      initAudio,
      playSounds,
      toggleAudio,
      updateAmbientTension,
      reducedMotion,
      docVisible,
      aiSpeed,
      cycleAiSpeed,
      timerEnabled,
      setTimerEnabled,
      timerSeconds,
      setTimerSeconds,
      cleanModePref,
      setCleanModePref,
      unlockAllUi,
      setUnlockAllUi,
      useSeedCatalog,
      setUseSeedCatalog,
      campaignCurveConfig,
      setCampaignCurveConfig,
      resetCampaignCurveConfig,
      difficultyLadder,
      setDifficultyLadder,
      resetDifficultyLadder,
      campaignIndex,
      setCampaignIndex,
      clearCampaignIndex,
    ],
  );

  return createElement(UiPreferencesContext.Provider, { value }, children);
}

export function useUiPreferences(): UiPreferencesContextValue {
  const ctx = useContext(UiPreferencesContext);
  if (!ctx) {
    throw new Error('useUiPreferences must be used inside <UiPreferencesProvider>');
  }
  return ctx;
}
