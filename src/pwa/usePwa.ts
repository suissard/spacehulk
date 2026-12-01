import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  SW_UPDATE_THROTTLE_MS,
  createBrowserReloadDeps,
  forceServerReload,
  getInstallAvailability,
  isIosDevice,
  isStandaloneDisplayMode,
  type BeforeInstallPromptEvent,
  type InstallAvailability,
  type ServiceWorkerStatus,
} from './pwaHelpers';

export interface PwaContextValue {
  version: string;
  buildDate: string;
  swStatus: ServiceWorkerStatus;
  swError: string | null;
  needRefresh: boolean;
  offlineReady: boolean;
  isOnline: boolean;
  isStandalone: boolean;
  installAvailability: InstallAvailability;
  isUpdating: boolean;
  isReloadingFromServer: boolean;
  serverReloadError: string | null;
  applyUpdate: () => Promise<void>;
  promptInstall: () => Promise<'accepted' | 'dismissed' | null>;
  triggerForceServerReload: () => Promise<void>;
  clearServerReloadError: () => void;
}

const PwaContext = createContext<PwaContextValue | null>(null);

function isServiceWorkerSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const [swStatus, setSwStatus] = useState<ServiceWorkerStatus>(() =>
    isServiceWorkerSupported() ? 'registering' : 'unsupported',
  );
  const [swError, setSwError] = useState<string | null>(null);
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isStandalone, setIsStandalone] = useState<boolean>(() => isStandaloneDisplayMode());
  const [isIos] = useState<boolean>(() => isIosDevice());
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const [isUpdating, setIsUpdating] = useState(false);
  const [isReloadingFromServer, setIsReloadingFromServer] = useState(false);
  const [serverReloadError, setServerReloadError] = useState<string | null>(null);

  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastUpdateCheckRef = useRef<number>(0);

  const checkForUpdate = useCallback((force = false) => {
    const reg = registrationRef.current;
    if (!reg) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const now = Date.now();
    if (!force && now - lastUpdateCheckRef.current < SW_UPDATE_THROTTLE_MS) return;
    lastUpdateCheckRef.current = now;
    void reg.update().catch(() => {
      // Hors ligne ou serveur temporairement indisponible
    });
  }, []);

  // Enregistrement du Service Worker via vite-plugin-pwa (mode prompt)
  useEffect(() => {
    if (!isServiceWorkerSupported()) {
      return;
    }

    let cancelled = false;
    let installingWorker: ServiceWorker | null = null;
    let onInstallingStateChange: (() => void) | null = null;

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        if (cancelled) return;
        setNeedRefresh(true);
        setSwStatus('update-available');
      },
      onOfflineReady() {
        if (cancelled) return;
        setOfflineReady(true);
        setSwStatus((prev) => (prev === 'update-available' ? prev : 'active'));
      },
      onRegisteredSW(_swUrl, registration) {
        if (cancelled) return;
        registrationRef.current = registration ?? null;

        if (!registration) {
          if (navigator.serviceWorker.controller) {
            setSwStatus((prev) => (prev === 'update-available' ? prev : 'active'));
          }
          return;
        }

        if (registration.waiting) {
          setNeedRefresh(true);
          setSwStatus('update-available');
          return;
        }

        if (registration.active) {
          setOfflineReady(true);
          setSwStatus((prev) => (prev === 'update-available' ? prev : 'active'));
          return;
        }

        if (registration.installing) {
          installingWorker = registration.installing;
          onInstallingStateChange = () => {
            if (cancelled || !installingWorker) return;
            if (installingWorker.state === 'activated') {
              setOfflineReady(true);
              setSwStatus((prev) => (prev === 'update-available' ? prev : 'active'));
            }
          };
          installingWorker.addEventListener('statechange', onInstallingStateChange);
        }
      },
      onRegisterError(error) {
        if (cancelled) return;
        setSwStatus('error');
        setSwError(
          error instanceof Error ? error.message : 'Erreur inconnue lors de l’activation du SW.',
        );
      },
    });

    updateSwRef.current = updateSW;

    return () => {
      cancelled = true;
      if (installingWorker && onInstallingStateChange) {
        installingWorker.removeEventListener('statechange', onInstallingStateChange);
      }
    };
  }, []);

  // Suivi de l'état en ligne / hors ligne + vérification de mise à jour SW au retour (visibilitychange / online)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsOnline(true);
      checkForUpdate(true);
    };
    const handleOffline = () => setIsOnline(false);
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        checkForUpdate(false);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [checkForUpdate]);

  // Détection mode standalone + capture de `beforeinstallprompt` et `appinstalled`
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;
    const handleDisplayModeChange = () => {
      setIsStandalone(isStandaloneDisplayMode());
    };
    mq?.addEventListener('change', handleDisplayModeChange);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      mq?.removeEventListener('change', handleDisplayModeChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const applyUpdate = useCallback(async () => {
    if (isUpdating) return;
    setIsUpdating(true);

    let reloaded = false;
    const handleControllerChange = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };

    const hasSw = isServiceWorkerSupported();
    if (hasSw) {
      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    }

    try {
      if (updateSwRef.current) {
        await updateSwRef.current(true);
      } else if (registrationRef.current?.waiting) {
        registrationRef.current.waiting.postMessage({ type: 'SKIP_WAITING' });
      } else {
        setIsUpdating(false);
        if (hasSw) {
          navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
        }
      }
    } catch {
      setIsUpdating(false);
      if (hasSw) {
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      }
    }
  }, [isUpdating]);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | null> => {
    if (!deferredPrompt) return null;
    const promptEvent = deferredPrompt;
    setDeferredPrompt(null);

    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        setIsStandalone(true);
      }
      return outcome;
    } catch {
      return null;
    }
  }, [deferredPrompt]);

  const triggerForceServerReload = useCallback(async () => {
    if (isReloadingFromServer) return;
    setIsReloadingFromServer(true);
    setServerReloadError(null);

    try {
      await forceServerReload(createBrowserReloadDeps());
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      setServerReloadError(
        `Échec du rechargement forcé : ${detail}. Le cache n’a peut-être pas été entièrement vidé.`,
      );
      setIsReloadingFromServer(false);
    }
  }, [isReloadingFromServer]);

  const clearServerReloadError = useCallback(() => {
    setServerReloadError(null);
  }, []);

  const installAvailability = useMemo(
    () =>
      getInstallAvailability({
        isStandalone,
        hasInstallPrompt: deferredPrompt !== null,
        isIos,
      }),
    [isStandalone, deferredPrompt, isIos],
  );

  const value = useMemo<PwaContextValue>(
    () => ({
      version: __APP_VERSION__,
      buildDate: __APP_BUILD__,
      swStatus,
      swError,
      needRefresh,
      offlineReady,
      isOnline,
      isStandalone,
      installAvailability,
      isUpdating,
      isReloadingFromServer,
      serverReloadError,
      applyUpdate,
      promptInstall,
      triggerForceServerReload,
      clearServerReloadError,
    }),
    [
      swStatus,
      swError,
      needRefresh,
      offlineReady,
      isOnline,
      isStandalone,
      installAvailability,
      isUpdating,
      isReloadingFromServer,
      serverReloadError,
      applyUpdate,
      promptInstall,
      triggerForceServerReload,
      clearServerReloadError,
    ],
  );

  return createElement(PwaContext.Provider, { value }, children);
}

export function usePwa(): PwaContextValue {
  const ctx = useContext(PwaContext);
  if (!ctx) {
    throw new Error('usePwa must be used inside <PwaProvider>');
  }
  return ctx;
}
