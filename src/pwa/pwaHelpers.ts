import { APP_CACHE_PREFIX, buildNavigateFallbackDenylist } from './pwaConfig';

export { APP_CACHE_PREFIX, buildNavigateFallbackDenylist };

/** Intervalle minimal (15 min) entre deux vérifications automatiques de mise à jour du SW. */
export const SW_UPDATE_THROTTLE_MS = 15 * 60 * 1000;

export type ServiceWorkerStatus =
  | 'unsupported'
  | 'registering'
  | 'active'
  | 'update-available'
  | 'error';

export type InstallAvailability = 'installed' | 'prompt-ready' | 'ios-manual' | 'unavailable';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

export interface ServiceWorkerRegistrationLike {
  scope?: string;
  unregister: () => Promise<boolean>;
}

export interface CacheStorageLike {
  keys: () => Promise<string[]>;
  delete: (cacheName: string) => Promise<boolean>;
}

export interface ForceServerReloadDeps {
  /**
   * Liste (ou fournisseur asynchrone) de toutes les `ServiceWorkerRegistration` à inspecter.
   */
  registrations:
    | readonly ServiceWorkerRegistrationLike[]
    | (() => Promise<readonly ServiceWorkerRegistrationLike[]>);
  /** Instance de Cache Storage (ou null/undefined si indisponible dans le navigateur). */
  caches: CacheStorageLike | null | undefined;
  /** Fonction déclenchant le rechargement final (`() => window.location.reload()`). */
  reload: () => void;
  /** Préfixe des caches appartenant à l'app (défaut : `APP_CACHE_PREFIX`). */
  cachePrefix?: string;
  /**
   * Scope attendu pour les Service Workers de l'application (ex. `https://host/terra-nullius/`).
   * Si renseigné, seuls les SW dont `reg.scope` commence par ce scope sont désinscrits.
   */
  appScope?: string;
}

export interface ForceServerReloadResult {
  unregisteredCount: number;
  deletedCaches: string[];
}

export interface AppBuildDisplay {
  versionLabel: string;
  buildDateLabel: string;
}

export interface StandaloneEnv {
  matchMedia?: (query: string) => { matches: boolean };
  navigatorStandalone?: boolean;
}

export interface IosDetectionEnv {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
}

export interface InstallAvailabilityInput {
  isStandalone: boolean;
  hasInstallPrompt: boolean;
  isIos: boolean;
}

/**
 * Détermine si un nom de cache dans `window.caches` appartient à l'application Terra Nullius.
 * Ne correspond jamais aux caches d'autres applications partageant la même origine.
 */
export function isAppCacheKey(cacheKey: string, cachePrefix: string = APP_CACHE_PREFIX): boolean {
  if (!cacheKey || !cachePrefix) return false;
  return cacheKey.startsWith(cachePrefix);
}

/** Normalise un scope complet `<origin><baseUrl>` avec un slash final unique. */
export function normalizeAppScope(origin: string, baseUrl = '/'): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const strippedBase = baseUrl.trim().replace(/^\/+|\/+$/g, '');
  return strippedBase ? `${cleanOrigin}/${strippedBase}/` : `${cleanOrigin}/`;
}

/**
 * Vérifie si une registration SW appartient au scope de l'application.
 * Ne désinscrit jamais les SW d'autres applications hébergées sur la même origine.
 */
export function isRegistrationInScope(
  reg: ServiceWorkerRegistrationLike,
  appScope?: string,
): boolean {
  if (!appScope) return true;
  if (!reg.scope) return true;
  const normalizedTarget = appScope.endsWith('/') ? appScope : `${appScope}/`;
  const normalizedReg = reg.scope.endsWith('/') ? reg.scope : `${reg.scope}/`;
  return normalizedReg.startsWith(normalizedTarget);
}

/**
 * Orchestre un rechargement forcé complet depuis le serveur :
 * 1. désinscrit uniquement les `ServiceWorkerRegistration` du scope de l'app ;
 * 2. supprime uniquement les caches de l'application (matching `cachePrefix`) ;
 * 3. déclenche `reload()` uniquement si les étapes précédentes ont réussi.
 *
 * En cas d'erreur, lève une exception explicite sans appeler `reload()`.
 */
export async function forceServerReload(
  deps: ForceServerReloadDeps,
): Promise<ForceServerReloadResult> {
  const cachePrefix = deps.cachePrefix ?? APP_CACHE_PREFIX;

  const regs =
    typeof deps.registrations === 'function' ? await deps.registrations() : deps.registrations;
  const scopedRegs = regs.filter((reg) => isRegistrationInScope(reg, deps.appScope));

  let unregisteredCount = 0;
  for (const reg of scopedRegs) {
    const ok = await reg.unregister();
    if (!ok) {
      throw new Error('Impossible de désinscrire un service worker actif.');
    }
    unregisteredCount += 1;
  }

  const deletedCaches: string[] = [];
  if (deps.caches) {
    const allKeys = await deps.caches.keys();
    const appKeys = allKeys.filter((key) => isAppCacheKey(key, cachePrefix));
    for (const key of appKeys) {
      const deleted = await deps.caches.delete(key);
      if (!deleted) {
        throw new Error(`Impossible de supprimer le cache local « ${key} ».`);
      }
      deletedCaches.push(key);
    }
  }

  deps.reload();
  return { unregisteredCount, deletedCaches };
}

/**
 * Construit les dépendances navigateur réelles pour `forceServerReload`.
 */
export function createBrowserReloadDeps(
  cachePrefix: string = APP_CACHE_PREFIX,
  appScope?: string,
): ForceServerReloadDeps {
  const resolvedScope =
    appScope ??
    (typeof window !== 'undefined'
      ? normalizeAppScope(window.location.origin, import.meta.env?.BASE_URL ?? '/')
      : undefined);

  return {
    registrations: async () => {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
        return [];
      }
      return navigator.serviceWorker.getRegistrations();
    },
    caches: typeof window !== 'undefined' && 'caches' in window ? window.caches : null,
    reload: () => {
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    },
    cachePrefix,
    appScope: resolvedScope,
  };
}

/** Formate la version applicative (ex. `"1.0.0"` → `"v1.0.0"`). */
export function formatAppVersion(version: string): string {
  const trimmed = version.trim();
  if (!trimmed) return 'v0.0.0';
  return trimmed.startsWith('v') ? trimmed : `v${trimmed}`;
}

/** Formate un identifiant de build (horodatage ISO ou empreinte Git SHA) pour l'affichage. */
export function formatBuildDate(
  buildIso: string,
  locale = 'fr-FR',
  timeZone?: string,
): string {
  const trimmed = buildIso?.trim() ?? '';
  if (!trimmed) return 'Inconnue';
  if (trimmed === 'dev') return 'Développement';
  if (/^[0-9a-f]{7,40}$/i.test(trimmed)) {
    return `#${trimmed.slice(0, 7)}`;
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return 'Inconnue';
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

/** Formate conjointement version et date de build pour l'affichage dans les paramètres. */
export function formatAppBuildInfo(
  version: string,
  buildIso: string,
  locale = 'fr-FR',
  timeZone?: string,
): AppBuildDisplay {
  return {
    versionLabel: formatAppVersion(version),
    buildDateLabel: formatBuildDate(buildIso, locale, timeZone),
  };
}

/**
 * Détecte si l'application s'exécute déjà en mode PWA installée (`display-mode: standalone`
 * ou `navigator.standalone` sur iOS Safari).
 */
export function isStandaloneDisplayMode(env?: StandaloneEnv): boolean {
  const matchMediaFn =
    env !== undefined
      ? env.matchMedia
      : typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia.bind(window)
        : undefined;

  const navStandalone =
    env !== undefined
      ? env.navigatorStandalone
      : typeof navigator !== 'undefined'
        ? (navigator as Navigator & { standalone?: boolean }).standalone
        : undefined;

  if (navStandalone === true) return true;
  if (typeof matchMediaFn === 'function') {
    try {
      return Boolean(matchMediaFn('(display-mode: standalone)').matches);
    } catch {
      return false;
    }
  }
  return false;
}

/** Détecte un appareil iOS / iPadOS (où `beforeinstallprompt` n'existe pas). */
export function isIosDevice(env?: IosDetectionEnv): boolean {
  const ua = env?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const platform = env?.platform ?? (typeof navigator !== 'undefined' ? navigator.platform : '');
  const maxTouchPoints =
    env?.maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0);

  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  if (platform === 'MacIntel' && maxTouchPoints > 1) return true;
  return false;
}

/**
 * Détermine l'état d'installation PWA à présenter dans les paramètres :
 * - `'installed'` : déjà installée en mode standalone ;
 * - `'prompt-ready'` : événement `beforeinstallprompt` capturé, bouton cliquable ;
 * - `'ios-manual'` : iOS hors standalone, afficher l'aide manuelle ;
 * - `'unavailable'` : aucun événement reçu, masquer le bouton d'installation.
 */
export function getInstallAvailability(input: InstallAvailabilityInput): InstallAvailability {
  if (input.isStandalone) return 'installed';
  if (input.hasInstallPrompt) return 'prompt-ready';
  if (input.isIos) return 'ios-manual';
  return 'unavailable';
}

/** Indique s'il faut afficher le bouton natif « Installer l'application ». */
export function shouldOfferInstallPrompt(input: InstallAvailabilityInput): boolean {
  return getInstallAvailability(input) === 'prompt-ready';
}

/** Libellé lisible en français pour l'état courant du service worker. */
export function getServiceWorkerStatusLabel(status: ServiceWorkerStatus): string {
  switch (status) {
    case 'active':
      return 'Actif (prêt hors ligne)';
    case 'update-available':
      return 'Mise à jour en attente';
    case 'registering':
      return 'Activation en cours…';
    case 'error':
      return 'Erreur d’enregistrement';
    case 'unsupported':
      return 'Désactivé (navigateur non compatible)';
  }
}
