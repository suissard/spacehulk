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
  syncIndividualNamesFromPaint,
  type SquadIndividualsState,
} from '../game/individuals';
import {
  createEmptyVeteranState,
  recordCombatData,
  type MissionCombatDataReport,
  type SalvagerCombatDataEntry,
  type VeteranProgressionState,
} from '../game/veterans';
import { applyWeaponFinishToPalette, type WeaponFinishDef } from '../game/shop';
import {
  addExtractedResources,
  createEmptyResourceState,
  type ResourceGain,
  type ResourceState,
} from '../game/resources';
import type { LootItem } from '../game/types';
import { loadResourceState, saveResourceState } from '../storage/resourceStorage';
import type { SquadLoadoutMap } from '../game/squad';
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
  loadVeteranState,
  saveVeteranState,
} from '../storage/veteranStorage';
import {
  loadSquadArmorMap,
  loadSquadLoadoutConfig,
  saveSquadArmorMap,
  saveSquadLoadoutConfig,
} from '../storage/squadStorage';
import { loadProgression, saveProgression } from '../utils/progression';
import { CloudSyncContext, useCloudSync, type CloudSyncApi } from './useCloudSync';
import { useUiOverlay } from './useUiOverlayContext';

export interface PlayerProfileContextValue {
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
  veteranState: VeteranProgressionState;
  lastCombatDataReport: MissionCombatDataReport | null;
  recordMissionCombatData: (
    totalData: number,
    entries: SalvagerCombatDataEntry[],
  ) => void;
  resetCombatDataReport: () => void;
  /** Stock durable de ressources (nature × rareté). */
  resourceState: ResourceState;
  /** Ressources gagnées au dernier contrat réussi (bilan de fin). */
  lastResourceGains: ResourceGain[];
  recordExtractedResources: (items: readonly Pick<LootItem, 'kind' | 'rarity'>[]) => void;
  resetResourceState: () => void;
  clearSquadArmors: () => void;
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

const PlayerProfileContext = createContext<PlayerProfileContextValue | null>(null);

/**
 * Profil joueur lié au compte : progression, peinture, dotations/armures d'escouade,
 * vivier d'individus et synchronisation cloud PocketBase (`useCloudSync`).
 */
export function PlayerProfileProvider({ children }: { children: ReactNode }) {
  const { notify } = useUiOverlay();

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
  const [veteranState, setVeteranState] = useState<VeteranProgressionState>(() =>
    loadVeteranState(),
  );
  const veteranStateRef = useRef(veteranState);
  useEffect(() => {
    veteranStateRef.current = veteranState;
  }, [veteranState]);
  const [lastCombatDataReport, setLastCombatDataReport] =
    useState<MissionCombatDataReport | null>(null);

  const resetCombatDataReport = useCallback(() => {
    setLastCombatDataReport(null);
  }, []);

  const recordMissionCombatData = useCallback(
    (totalData: number, entries: SalvagerCombatDataEntry[]) => {
      const prev = veteranStateRef.current;
      const res = recordCombatData(prev, totalData, totalData > 0);
      veteranStateRef.current = res.next;
      saveVeteranState(res.next);
      setVeteranState(res.next);
      setLastCombatDataReport({
        totalDataEarned: res.addedData,
        previousLevel: res.previousLevel,
        nextLevel: res.nextLevel,
        entries,
      });
    },
    [],
  );

  const [resourceState, setResourceState] = useState<ResourceState>(() => loadResourceState());
  const resourceStateRef = useRef(resourceState);
  const [lastResourceGains, setLastResourceGains] = useState<ResourceGain[]>([]);
  const recordExtractedResources = useCallback(
    (items: readonly Pick<LootItem, 'kind' | 'rarity'>[]) => {
      const res = addExtractedResources(resourceStateRef.current, items);
      resourceStateRef.current = res.next;
      saveResourceState(res.next);
      setResourceState(res.next);
      setLastResourceGains(res.gains);
    },
    [],
  );

  const resetResourceState = useCallback(() => {
    const empty = createEmptyResourceState();
    resourceStateRef.current = empty;
    saveResourceState(empty);
    setResourceState(empty);
    setLastResourceGains([]);
  }, []);

  const clearSquadArmors = useCallback(() => {
    saveSquadArmorMap(null);
    setSquadArmors(null);
  }, []);

  const setIndividualsState = useCallback((next: SquadIndividualsState) => {
    setIndividualsStateRaw(next);
    saveIndividualsState(next);
  }, []);
  const rotateIndividualsPool = useCallback(() => {
    const level = veteranStateRef.current.baseLevel;
    setIndividualsStateRaw((prev) => {
      const next = rotateIndividualPool(prev, 6, level);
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
    () => ({
      progression,
      squad_loadout: squadLoadouts,
      paint: paintConfig,
      individuals: individualsState,
      veterans: veteranState,
    }),
    [progression, squadLoadouts, paintConfig, individualsState, veteranState],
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
      individuals: (next) => {
        saveIndividualsState(next);
        setIndividualsStateRaw(next);
      },
      veterans: (next) => {
        veteranStateRef.current = next;
        saveVeteranState(next);
        setVeteranState(next);
      },
    },
    {
      onLogout: () => {
        setSquadArmors(null);
        setIndividualsStateRaw(createDefaultIndividualsState());
        const emptyVet = createEmptyVeteranState();
        veteranStateRef.current = emptyVet;
        setVeteranState(emptyVet);
        setLastCombatDataReport(null);
      },
    },
  );

  const applyPaintConfig = useCallback(
    (next: SquadPaintConfig) => {
      const namesByCode = getSalvagerNamesByCode(next);
      setPaintConfig(next);
      saveSquadPaintConfig(next);
      setIndividualsStateRaw((prev) => {
        const synced = syncIndividualNamesFromPaint(prev, namesByCode);
        if (synced !== prev) saveIndividualsState(synced);
        return synced;
      });
      sessionBridgeRef.current.applyNames(namesByCode);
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
      const namesByCode = getSalvagerNamesByCode(nextPaint);
      setPaintConfig(nextPaint);
      saveSquadPaintConfig(nextPaint);
      setSquadLoadouts(nextLoadouts);
      saveSquadLoadoutConfig(nextLoadouts);
      if (nextArmors !== undefined) {
        setSquadArmors(nextArmors);
        saveSquadArmorMap(nextArmors);
      }
      setIndividualsStateRaw((prev) => {
        const synced = syncIndividualNamesFromPaint(prev, namesByCode);
        if (synced !== prev) saveIndividualsState(synced);
        return synced;
      });
      sessionBridgeRef.current.applyNames(namesByCode);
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

  const value = useMemo<PlayerProfileContextValue>(
    () => ({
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
      veteranState,
      lastCombatDataReport,
      recordMissionCombatData,
      resetCombatDataReport,
      resourceState,
      lastResourceGains,
      recordExtractedResources,
      resetResourceState,
      clearSquadArmors,
      cloud,
      registerSessionBridge,
      applyPaintConfig,
      applySquadEditorConfig,
      equipConsortiumToSquad,
      equipWeaponFinishToSquad,
    }),
    [
      progression,
      setProgression,
      paintConfig,
      squadLoadouts,
      squadArmors,
      individualsState,
      setIndividualsState,
      rotateIndividualsPool,
      assignIndividualToSlot,
      veteranState,
      lastCombatDataReport,
      recordMissionCombatData,
      resetCombatDataReport,
      resourceState,
      lastResourceGains,
      recordExtractedResources,
      resetResourceState,
      clearSquadArmors,
      cloud,
      registerSessionBridge,
      applyPaintConfig,
      applySquadEditorConfig,
      equipConsortiumToSquad,
      equipWeaponFinishToSquad,
    ],
  );

  return createElement(
    PlayerProfileContext.Provider,
    { value },
    createElement(CloudSyncContext.Provider, { value: cloud }, children),
  );
}

export function usePlayerProfile(): PlayerProfileContextValue {
  const ctx = useContext(PlayerProfileContext);
  if (!ctx) {
    throw new Error('usePlayerProfile must be used inside <PlayerProfileProvider>');
  }
  return ctx;
}
