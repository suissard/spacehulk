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
import { useLocation, useNavigate } from 'react-router-dom';
import { isGameRoutePath, ROUTES } from '../domain/routes';
import type { MissionDef, ToastTone } from '../game/types';
import { writeOnboardingSeen } from '../storage/uiStorage';

export { writeOnboardingSeen };

export type { ToastTone } from '../game/types';

export interface ToastMessage {
  id: number;
  text: string;
  tone: ToastTone;
}

export interface TurnBannerInfo {
  id: number;
  title: string;
  subtitle: string;
  tone: 'salvagers' | 'spored';
}

export interface LocatorPing {
  seq: number;
  salvagerId: string;
}

export type AppScreen = 'home' | 'game';
/** Onglets de l'Atelier (cosmétiques) : `armes` = finitions d'outils, `apparences` = livrées de consortium. */
export type WorkshopCategory = 'armes' | 'apparences';
export type MissionsTab = 'tutorial' | 'procedural';

export interface UiOverlayContextValue {
  cleanPathname: string;
  locationSearch?: string;
  inGameRoute: boolean;
  activeScreen: AppScreen;
  workshopCategory: WorkshopCategory;
  setWorkshopCategory: (cat: WorkshopCategory) => void;
  missionsTab: MissionsTab;
  setMissionsTab: (tab: MissionsTab) => void;
  missionsProcNumber: number;
  setMissionsProcNumber: (num: number) => void;
  missionsTutorialIdx: number;
  setMissionsTutorialIdx: (idx: number) => void;
  toast: ToastMessage | null;
  turnBanner: TurnBannerInfo | null;
  locatorPing: LocatorPing | null;
  showOnboarding: boolean;
  showMissions: boolean;
  showWorkshop: boolean;
  showPaint: boolean;
  showRules: boolean;
  showSettings: boolean;
  showLog: boolean;
  paused: boolean;
  pausedRef: MutableRefObject<boolean>;
  setPaused: (v: boolean) => void;
  togglePause: () => void;
  endDismissed: boolean;
  setEndDismissed: (v: boolean) => void;
  dismissEndModal: () => void;
  reopenEndModal: () => void;
  paintTargetMission: MissionDef | null;
  setPaintTargetMission: (m: MissionDef | null) => void;
  paintReturnToRef: MutableRefObject<'missions' | 'onboarding' | 'workshop' | null>;
  notify: (text: string, tone?: ToastTone) => void;
  flashBanner: (title: string, subtitle: string, tone: 'salvagers' | 'spored') => void;
  pingSalvagerLocator: (salvagerId: string) => void;
  goHome: () => void;
  resumeGame: () => void;
  openOnboarding: () => void;
  completeOnboarding: (openMissionPicker?: boolean) => void;
  openMissions: () => void;
  closeMissions: () => void;
  openMissionsFromEnd: () => void;
  openWorkshop: () => void;
  closeWorkshop: () => void;
  openPaint: (
    returnTo?: 'missions' | 'onboarding' | 'workshop' | null,
    targetMission?: MissionDef | null,
  ) => void;
  closePaint: () => void;
  openRules: () => void;
  closeRules: () => void;
  openSettings: () => void;
  closeSettings: () => void;
  openLog: () => void;
  closeLog: () => void;
  detailSalvagerId: string | null;
  openUnitDetail: (salvagerId: string) => void;
  closeUnitDetail: () => void;
}

const UiOverlayContext = createContext<UiOverlayContextValue | null>(null);

export interface UiOverlayInitialTabs {
  missionsTab?: MissionsTab;
  missionsProcNumber?: number;
  missionsTutorialIdx?: number;
}

export function UiOverlayProvider({
  initialTabs,
  children,
}: {
  initialTabs?: UiOverlayInitialTabs;
  children: ReactNode;
}) {
  const location = useLocation();
  const navigate = useNavigate();

  const cleanPathname =
    location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : location.pathname || '/';
  const locationSearch = location.search;
  const inGameRoute = isGameRoutePath(cleanPathname);
  const activeScreen: AppScreen = inGameRoute ? 'game' : 'home';

  const inGameRouteRef = useRef(inGameRoute);
  useEffect(() => {
    inGameRouteRef.current = inGameRoute;
  }, [inGameRoute]);

  const [workshopCategory, setWorkshopCategory] = useState<WorkshopCategory>('armes');
  const [missionsTab, setMissionsTab] = useState<MissionsTab>(
    () => initialTabs?.missionsTab ?? 'procedural',
  );
  const [missionsProcNumber, setMissionsProcNumber] = useState<number>(
    () => initialTabs?.missionsProcNumber ?? 1,
  );
  const [missionsTutorialIdx, setMissionsTutorialIdx] = useState<number>(
    () => initialTabs?.missionsTutorialIdx ?? 0,
  );

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);

  const [turnBanner, setTurnBanner] = useState<TurnBannerInfo | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const bannerSeqRef = useRef(0);

  const [locatorPing, setLocatorPing] = useState<LocatorPing | null>(null);
  const locatorTimerRef = useRef<number | null>(null);
  const locatorSeqRef = useRef(0);

  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const [endDismissed, setEndDismissed] = useState(false);
  const [detailSalvagerId, setDetailSalvagerId] = useState<string | null>(null);
  const openUnitDetail = useCallback((salvagerId: string) => setDetailSalvagerId(salvagerId), []);
  const closeUnitDetail = useCallback(() => setDetailSalvagerId(null), []);
  const [paintTargetMission, setPaintTargetMission] = useState<MissionDef | null>(null);
  const paintReturnToRef = useRef<'missions' | 'onboarding' | 'workshop' | null>(null);

  const showOnboarding = cleanPathname === ROUTES.camp || cleanPathname === ROUTES.gameCamp;
  const showMissions = cleanPathname === ROUTES.missions || cleanPathname === ROUTES.gameMissions;
  const showWorkshop = cleanPathname === ROUTES.workshop || cleanPathname === ROUTES.gameWorkshop;
  const showPaint = cleanPathname === ROUTES.squad || cleanPathname === ROUTES.gameSquad;
  const showRules = cleanPathname === ROUTES.codex || cleanPathname === ROUTES.gameCodex;
  const showSettings = cleanPathname === ROUTES.settings || cleanPathname === ROUTES.gameSettings;
  const showLog = cleanPathname === ROUTES.gameLog;

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      if (locatorTimerRef.current !== null) window.clearTimeout(locatorTimerRef.current);
    };
  }, []);

  const notify = useCallback((text: string, tone: ToastTone = 'info') => {
    toastSeqRef.current += 1;
    setToast({ id: toastSeqRef.current, text, tone });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  const flashBanner = useCallback(
    (title: string, subtitle: string, tone: 'salvagers' | 'spored') => {
      bannerSeqRef.current += 1;
      setTurnBanner({ id: bannerSeqRef.current, title, subtitle, tone });
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      bannerTimerRef.current = window.setTimeout(() => {
        setTurnBanner(null);
        bannerTimerRef.current = null;
      }, 2100);
    },
    [],
  );

  const pingSalvagerLocator = useCallback((salvagerId: string) => {
    locatorSeqRef.current += 1;
    setLocatorPing({ seq: locatorSeqRef.current, salvagerId });
    if (locatorTimerRef.current !== null) {
      window.clearTimeout(locatorTimerRef.current);
    }
    locatorTimerRef.current = window.setTimeout(() => {
      setLocatorPing(null);
      locatorTimerRef.current = null;
    }, 950);
  }, []);

  const togglePause = useCallback(() => {
    setPaused((p) => !p);
  }, []);

  const completeOnboarding = useCallback(
    (openMissionPicker = false) => {
      writeOnboardingSeen();
      if (openMissionPicker) {
        navigate(inGameRouteRef.current ? ROUTES.gameMissions : ROUTES.missions);
      } else {
        navigate(inGameRouteRef.current ? ROUTES.game : ROUTES.home);
      }
    },
    [navigate],
  );

  const goHome = useCallback(() => navigate(ROUTES.home), [navigate]);
  const resumeGame = useCallback(() => navigate(ROUTES.game), [navigate]);
  const openWorkshop = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.gameWorkshop : ROUTES.workshop),
    [navigate],
  );
  const closeWorkshop = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.game : ROUTES.home),
    [navigate],
  );
  const openPaint = useCallback(
    (
      returnTo: 'missions' | 'onboarding' | 'workshop' | null = null,
      targetMission: MissionDef | null = null,
    ) => {
      paintReturnToRef.current = returnTo;
      setPaintTargetMission(targetMission ?? null);
      navigate(inGameRouteRef.current ? ROUTES.gameSquad : ROUTES.squad);
    },
    [navigate],
  );
  const closePaint = useCallback(() => {
    setPaintTargetMission(null);
    const target = paintReturnToRef.current;
    paintReturnToRef.current = null;
    const inGame = inGameRouteRef.current;
    if (target === 'missions') {
      navigate(inGame ? ROUTES.gameMissions : ROUTES.missions);
      return;
    }
    if (target === 'onboarding') {
      navigate(inGame ? ROUTES.gameCamp : ROUTES.camp);
      return;
    }
    if (target === 'workshop') {
      navigate(inGame ? ROUTES.gameWorkshop : ROUTES.workshop);
      return;
    }
    navigate(inGame ? ROUTES.game : ROUTES.home);
  }, [navigate]);

  const openOnboarding = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.gameCamp : ROUTES.camp),
    [navigate],
  );
  const openMissions = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.gameMissions : ROUTES.missions),
    [navigate],
  );
  const closeMissions = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.game : ROUTES.home),
    [navigate],
  );
  const openMissionsFromEnd = useCallback(() => {
    setEndDismissed(true);
    navigate(ROUTES.gameMissions);
  }, [navigate]);
  const openRules = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.gameCodex : ROUTES.codex),
    [navigate],
  );
  const closeRules = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.game : ROUTES.home),
    [navigate],
  );
  const openSettings = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.gameSettings : ROUTES.settings),
    [navigate],
  );
  const closeSettings = useCallback(
    () => navigate(inGameRouteRef.current ? ROUTES.game : ROUTES.home),
    [navigate],
  );
  const openLog = useCallback(() => navigate(ROUTES.gameLog), [navigate]);
  const closeLog = useCallback(() => navigate(ROUTES.game), [navigate]);
  const dismissEndModal = useCallback(() => setEndDismissed(true), []);
  const reopenEndModal = useCallback(() => setEndDismissed(false), []);

  const value = useMemo<UiOverlayContextValue>(
    () => ({
      cleanPathname,
      locationSearch,
      inGameRoute,
      activeScreen,
      workshopCategory,
      setWorkshopCategory,
      missionsTab,
      setMissionsTab,
      missionsProcNumber,
      setMissionsProcNumber,
      missionsTutorialIdx,
      setMissionsTutorialIdx,
      toast,
      turnBanner,
      locatorPing,
      showOnboarding,
      showMissions,
      showWorkshop,
      showPaint,
      showRules,
      showSettings,
      showLog,
      paused,
      pausedRef,
      setPaused,
      togglePause,
      endDismissed,
      setEndDismissed,
      dismissEndModal,
      reopenEndModal,
      paintTargetMission,
      setPaintTargetMission,
      paintReturnToRef,
      notify,
      flashBanner,
      pingSalvagerLocator,
      goHome,
      resumeGame,
      openOnboarding,
      completeOnboarding,
      openMissions,
      closeMissions,
      openMissionsFromEnd,
      openWorkshop,
      closeWorkshop,
      openPaint,
      closePaint,
      openRules,
      closeRules,
      openSettings,
      closeSettings,
      openLog,
      closeLog,
      detailSalvagerId,
      openUnitDetail,
      closeUnitDetail,
    }),
    [
      cleanPathname,
      locationSearch,
      inGameRoute,
      activeScreen,
      workshopCategory,
      missionsTab,
      missionsProcNumber,
      missionsTutorialIdx,
      toast,
      turnBanner,
      locatorPing,
      showOnboarding,
      showMissions,
      showWorkshop,
      showPaint,
      showRules,
      showSettings,
      showLog,
      paused,
      togglePause,
      endDismissed,
      dismissEndModal,
      reopenEndModal,
      paintTargetMission,
      notify,
      flashBanner,
      pingSalvagerLocator,
      goHome,
      resumeGame,
      openOnboarding,
      completeOnboarding,
      openMissions,
      closeMissions,
      openMissionsFromEnd,
      openWorkshop,
      closeWorkshop,
      openPaint,
      closePaint,
      openRules,
      closeRules,
      openSettings,
      closeSettings,
      openLog,
      closeLog,
      detailSalvagerId,
      openUnitDetail,
      closeUnitDetail,
    ],
  );

  return createElement(UiOverlayContext.Provider, { value }, children);
}

export function useUiOverlay(): UiOverlayContextValue {
  const ctx = useContext(UiOverlayContext);
  if (!ctx) {
    throw new Error('useUiOverlay must be used inside <UiOverlayProvider>');
  }
  return ctx;
}
