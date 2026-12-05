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
import type { ConsortiumPreset } from '../domain/paintPalette';
import type { ProgressionData } from '../domain/progression';
import type { SquadArmorMap } from '../game/armors';
import {
  assignPoolIndividualToSlot,
  createDefaultIndividualsState,
  rotateIndividualPool,
  type SquadIndividualsState,
} from '../game/individuals';
import { applyWeaponFinishToPalette, type WeaponFinishDef } from '../game/shop';
import type { SquadLoadoutMap } from '../game/squad';
import type { CombatModel, SoundId } from '../game/types';
import type { SyncPayloads } from '../net/syncMerge';
import {
  cloneSquadPaintConfig,
  getSalvagerNamesByCode,
  loadSquadPaintConfig,
  saveSquadPaintConfig,
  type SquadPaintConfig,
} from '../paint/storage';
import {
  loadIndividualsState,
  saveIndividualsState,
} from '../storage/individualStorage';
import {
  loadSquadArmorMap,
  loadSquadLoadoutConfig,
  saveSquadArmorMap,
  saveSquadLoadoutConfig,
} from '../storage/squadStorage';
import {
  loadAiSpeed,
  loadCleanMode,
  loadCombatModel,
  loadTimerEnabled,
  loadTimerSeconds,
  nextAiSpeed,
  saveAiSpeed,
  saveCleanMode,
  saveCombatModel,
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
  combatModel: CombatModel;
  setCombatModel: (model: CombatModel) => void;
  progression: ProgressionData;
  progressionRef: MutableRefObject<ProgressionData>;
  setProgression: (next: ProgressionData) => void;
  paintConfig: SquadPaintConfig;
  squadLoadouts: SquadLoadoutMap | null;
  squadArmors: SquadArmorMap | null;
  individualsState: SquadIndividualsState;
  setIndividualsState: (next: SquadIndividualsState) => void;
  rotateIndividualsPool: () => void;
  assignIndividualToSlot: (slotCode: string, recruitId: string) => void;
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
    nextArmors?: SquadArmorMap | null,
  ) => void;
  equipConsortiumToSquad: (preset: ConsortiumPreset) => void;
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
  const [combatModel, setCombatModelState] = useState<CombatModel>(() => loadCombatModel());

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
  const [squadArmors, setSquadArmors] = useState<SquadArmorMap | null>(() =>
    loadSquadArmorMap(),
  );
  const [individualsState, setIndividualsStateRaw] = useState<SquadIndividualsState>(() =>
    loadIndividualsState(getSalvagerNamesByCode(paintConfig)),
  );
  const setIndividualsState = useCallback((next: SquadIndividualsState) => {
    setIndividualsStateRaw(next);
    saveIndividualsState(next);
  }, []);
  const rotateIndividualsPool = useCallback(() => {
    setIndividualsStateRaw((prev) => {
      const next = rotateIndividualPool(prev);
      saveIndividualsState(next);
      return next;
    });
  }, []);
  const assignIndividualToSlot = useCallback((slotCode: string, recruitId: string) => {
    setIndividualsStateRaw((prev) => {
      const next = assignPoolIndividualToSlot(prev, slotCode, recruitId);
      saveIndividualsState(next);
      return next;
    });
  }, []);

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

  const cloud = useCloudSync(
    cloudValues,
    {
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
        sessionBridgeRef.current.applyNames(getSalvagerNamesByCode(next));
      },
    },
    {
      onLogout: () => {
        setSquadArmors(null);
        setIndividualsStateRaw(createDefaultIndividualsState());
      },
    },
  );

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

  const setCombatModel = useCallback((model: CombatModel) => {
    setCombatModelState(model);
    saveCombatModel(model);
  }, []);

  const applyPaintConfig = useCallback(
    (next: SquadPaintConfig) => {
      setPaintConfig(next);
      saveSquadPaintConfig(next);
      sessionBridgeRef.current.applyNames(getSalvagerNamesByCode(next));
      notify('🎨 Personnalisation de l’équipe appliquée.', 'success');
    },
    [notify],
  );

  const applySquadEditorConfig = useCallback(
    (
      nextPaint: SquadPaintConfig,
      nextLoadouts: SquadLoadoutMap | null,
      nextArmors?: SquadArmorMap | null,
    ) => {
      setPaintConfig(nextPaint);
      saveSquadPaintConfig(nextPaint);
      setSquadLoadouts(nextLoadouts);
      saveSquadLoadoutConfig(nextLoadouts);
      if (nextArmors !== undefined) {
        setSquadArmors(nextArmors);
        saveSquadArmorMap(nextArmors);
      }
      sessionBridgeRef.current.applyNames(getSalvagerNamesByCode(nextPaint));
      const inPlay = sessionBridgeRef.current.isInPlay();
      notify(
        inPlay
          ? '⚔️ Équipe enregistrée (couleurs/noms appliqués, armures/armes au prochain déploiement).'
          : "⚔️ Composition, armures et apparence de l'équipe appliquées.",
        'success',
      );
    },
    [notify],
  );

  const equipConsortiumToSquad = useCallback(
    (preset: ConsortiumPreset) => {
      const next = cloneSquadPaintConfig(paintConfig);
      for (const code of Object.keys(next.salvagers)) {
        next.salvagers[code] = {
          ...next.salvagers[code],
          palette: { ...preset.palette },
        };
      }
      applyPaintConfig(next);
      notify(`🎨 Consortium « ${preset.name} » appliqué à toute l’équipe.`, 'success');
    },
    [applyPaintConfig, notify, paintConfig],
  );

  const equipWeaponFinishToSquad = useCallback(
    (finish: WeaponFinishDef) => {
      const next = cloneSquadPaintConfig(paintConfig);
      for (const code of Object.keys(next.salvagers)) {
        next.salvagers[code] = {
          ...next.salvagers[code],
          palette: applyWeaponFinishToPalette(next.salvagers[code].palette, finish),
        };
      }
      applyPaintConfig(next);
      notify(`✨ Finition « ${finish.name} » appliquée aux armes de l’équipe.`, 'success');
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
      combatModel,
      setCombatModel,
      progression,
      progressionRef,
      setProgression,
      paintConfig,
      squadLoadouts,
      squadArmors,
      individualsState,
      setIndividualsState,
      rotateIndividualsPool,
      assignIndividualToSlot,
      cloud,
      registerSessionBridge,
      applyPaintConfig,
      applySquadEditorConfig,
      equipConsortiumToSquad,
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
      combatModel,
      setCombatModel,
      progression,
      setProgression,
      paintConfig,
      squadLoadouts,
      squadArmors,
      individualsState,
      setIndividualsState,
      rotateIndividualsPool,
      assignIndividualToSlot,
      cloud,
      registerSessionBridge,
      applyPaintConfig,
      applySquadEditorConfig,
      equipConsortiumToSquad,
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
