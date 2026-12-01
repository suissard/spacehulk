import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import type { ChapterPreset } from '../domain/paintPalette';
import type { ProgressionData } from '../domain/progression';
import { applyWeaponFinishToPalette, type WeaponFinishDef } from '../game/shop';
import type { SquadLoadoutMap } from '../game/squad';
import type { SoundId } from '../game/types';
import type { SyncPayloads } from '../net/syncMerge';
import {
  cloneSquadPaintConfig,
  getTerminatorNamesByCode,
  loadSquadPaintConfig,
  saveSquadPaintConfig,
  type SquadPaintConfig,
} from '../paint/storage';
import { loadSquadLoadoutConfig, saveSquadLoadoutConfig } from '../storage/squadStorage';
import {
  loadAiSpeed,
  loadCleanMode,
  loadTimerEnabled,
  loadTimerSeconds,
  nextAiSpeed,
  saveAiSpeed,
  saveCleanMode,
  saveTimerEnabled,
  saveTimerSeconds,
  type AiSpeed,
  type CleanModePref,
} from '../utils/preferences';
import { loadProgression, saveProgression } from '../utils/progression';
import { useAudio } from './useAudio';
import { CloudSyncContext, useCloudSync, type CloudSyncApi } from './useCloudSync';
import { useDocumentVisible } from './useDocumentVisible';
import { useReducedMotion } from './useReducedMotion';
import { useUiOverlay } from './useUiOverlayContext';

export interface PreferencesContextValue {
  audioEnabled: boolean;
  initAudio: () => void;
  playSounds: (sounds: SoundId[]) => void;
  toggleAudio: () => void;
  updateAmbientTension: (stealers: number, reducedMotion: boolean) => void;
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
  progression: ProgressionData;
  progressionRef: MutableRefObject<ProgressionData>;
  setProgression: (next: ProgressionData) => void;
  paintConfig: SquadPaintConfig;
  squadLoadouts: SquadLoadoutMap | null;
  cloud: CloudSyncApi;
  /** Enregistre les hooks de liaison avec la session de jeu (application des noms & état en cours). */
  registerSessionBridge: (bridge: {
    applyNames: (namesByCode: Record<string, string>) => void;
    isInPlay: () => boolean;
  }) => void;
  applyPaintConfig: (next: SquadPaintConfig) => void;
  applySquadEditorConfig: (
    nextPaint: SquadPaintConfig,
    nextLoadouts: SquadLoadoutMap | null,
  ) => void;
  equipChapterToSquad: (preset: ChapterPreset) => void;
  equipWeaponFinishToSquad: (finish: WeaponFinishDef) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { notify } = useUiOverlay();
  const { audioEnabled, initAudio, playSounds, toggleAudio, updateAmbientTension } = useAudio();
  const reducedMotion = useReducedMotion();
  const docVisible = useDocumentVisible();

  const [aiSpeed, setAiSpeed] = useState<AiSpeed>(() => loadAiSpeed());
  const [timerEnabled, setTimerEnabledState] = useState(() => loadTimerEnabled());
  const [timerSeconds, setTimerSecondsState] = useState(() => loadTimerSeconds());
  const [cleanModePref, setCleanModePrefState] = useState<CleanModePref>(() => loadCleanMode());

  const [progression, setProgressionState] = useState<ProgressionData>(() => loadProgression());
  const progressionRef = useRef(progression);
  useEffect(() => {
    progressionRef.current = progression;
  }, [progression]);

  const setProgression = useCallback((next: ProgressionData) => {
    progressionRef.current = next;
    setProgressionState(next);
  }, []);

  const [paintConfig, setPaintConfig] = useState<SquadPaintConfig>(() => loadSquadPaintConfig());
  const [squadLoadouts, setSquadLoadouts] = useState<SquadLoadoutMap | null>(() =>
    loadSquadLoadoutConfig(),
  );

  const sessionBridgeRef = useRef<{
    applyNames: (namesByCode: Record<string, string>) => void;
    isInPlay: () => boolean;
  }>({
    applyNames: () => {},
    isInPlay: () => false,
  });

  const registerSessionBridge = useCallback(
    (bridge: { applyNames: (namesByCode: Record<string, string>) => void; isInPlay: () => boolean }) => {
      sessionBridgeRef.current = bridge;
    },
    [],
  );

  const cloudValues = useMemo<SyncPayloads>(
    () => ({ progression, squad_loadout: squadLoadouts, paint: paintConfig }),
    [progression, squadLoadouts, paintConfig],
  );

  const cloud = useCloudSync(cloudValues, {
    progression: (next) => {
      progressionRef.current = next;
      saveProgression(next);
      setProgressionState(next);
    },
    squad_loadout: (next) => {
      saveSquadLoadoutConfig(next);
      setSquadLoadouts(next);
    },
    paint: (next) => {
      saveSquadPaintConfig(next);
      setPaintConfig(next);
      sessionBridgeRef.current.applyNames(getTerminatorNamesByCode(next));
    },
  });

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

  const applyPaintConfig = useCallback(
    (next: SquadPaintConfig) => {
      setPaintConfig(next);
      saveSquadPaintConfig(next);
      sessionBridgeRef.current.applyNames(getTerminatorNamesByCode(next));
      notify('🎨 Personnalisation de l’escouade appliquée.', 'success');
    },
    [notify],
  );

  const applySquadEditorConfig = useCallback(
    (nextPaint: SquadPaintConfig, nextLoadouts: SquadLoadoutMap | null) => {
      setPaintConfig(nextPaint);
      saveSquadPaintConfig(nextPaint);
      setSquadLoadouts(nextLoadouts);
      saveSquadLoadoutConfig(nextLoadouts);
      sessionBridgeRef.current.applyNames(getTerminatorNamesByCode(nextPaint));
      const inPlay = sessionBridgeRef.current.isInPlay();
      notify(
        inPlay
          ? '⚔️ Escouade enregistrée (couleurs/noms appliqués, armes au prochain déploiement).'
          : "⚔️ Composition et apparence de l'escouade appliquées.",
        'success',
      );
    },
    [notify],
  );

  const equipChapterToSquad = useCallback(
    (preset: ChapterPreset) => {
      const next = cloneSquadPaintConfig(paintConfig);
      for (const code of Object.keys(next.terminators)) {
        next.terminators[code] = {
          ...next.terminators[code],
          palette: { ...preset.palette },
        };
      }
      applyPaintConfig(next);
      notify(`🎨 Chapitre « ${preset.name} » appliqué à toute l’escouade.`, 'success');
    },
    [applyPaintConfig, notify, paintConfig],
  );

  const equipWeaponFinishToSquad = useCallback(
    (finish: WeaponFinishDef) => {
      const next = cloneSquadPaintConfig(paintConfig);
      for (const code of Object.keys(next.terminators)) {
        next.terminators[code] = {
          ...next.terminators[code],
          palette: applyWeaponFinishToPalette(next.terminators[code].palette, finish),
        };
      }
      applyPaintConfig(next);
      notify(`✨ Finition « ${finish.name} » appliquée aux armes de l’escouade.`, 'success');
    },
    [applyPaintConfig, notify, paintConfig],
  );

  const value = useMemo<PreferencesContextValue>(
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
      progression,
      progressionRef,
      setProgression,
      paintConfig,
      squadLoadouts,
      cloud,
      registerSessionBridge,
      applyPaintConfig,
      applySquadEditorConfig,
      equipChapterToSquad,
      equipWeaponFinishToSquad,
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
      progression,
      setProgression,
      paintConfig,
      squadLoadouts,
      cloud,
      registerSessionBridge,
      applyPaintConfig,
      applySquadEditorConfig,
      equipChapterToSquad,
      equipWeaponFinishToSquad,
    ],
  );

  return createElement(
    PreferencesContext.Provider,
    { value },
    createElement(CloudSyncContext.Provider, { value: cloud }, children),
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used inside <PreferencesProvider>');
  }
  return ctx;
}
