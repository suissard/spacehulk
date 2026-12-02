import { describe, expect, it, vi } from 'vitest';
import {
  APP_CACHE_PREFIX,
  buildNavigateFallbackDenylist,
  forceServerReload,
  formatAppBuildInfo,
  formatAppVersion,
  formatBuildDate,
  getInstallAvailability,
  getServiceWorkerStatusLabel,
  isAppCacheKey,
  isIosDevice,
  isRegistrationInScope,
  isStandaloneDisplayMode,
  normalizeAppScope,
  shouldOfferInstallPrompt,
  type CacheStorageLike,
  type ServiceWorkerRegistrationLike,
} from '../pwaHelpers';

describe('isAppCacheKey', () => {
  it('identifie uniquement les caches portant le préfixe de Terra Nullius', () => {
    expect(isAppCacheKey('terranullius-precache-v2-https://server-mini.tail6fe568.ts.net/terra-nullius/')).toBe(
      true,
    );
    expect(isAppCacheKey('terranullius-runtime')).toBe(true);
    expect(isAppCacheKey('other-app-precache-v2')).toBe(false);
    expect(isAppCacheKey('workbox-precache-v2-https://server-mini.tail6fe568.ts.net/')).toBe(false);
    expect(isAppCacheKey('')).toBe(false);
  });

  it('accepte un préfixe personnalisé', () => {
    expect(isAppCacheKey('custom-v1', 'custom-')).toBe(true);
    expect(isAppCacheKey('terranullius-v1', 'custom-')).toBe(false);
  });
});

describe('forceServerReload', () => {
  it('désinscrit tous les SW, supprime uniquement les caches de l’app puis recharge dans cet ordre', async () => {
    const callOrder: string[] = [];

    const reg1: ServiceWorkerRegistrationLike = {
      unregister: vi.fn(async () => {
        callOrder.push('unregister:1');
        return true;
      }),
    };
    const reg2: ServiceWorkerRegistrationLike = {
      unregister: vi.fn(async () => {
        callOrder.push('unregister:2');
        return true;
      }),
    };

    const caches: CacheStorageLike = {
      keys: vi.fn(async () => {
        callOrder.push('caches.keys');
        return [
          `${APP_CACHE_PREFIX}-precache-v2-https://host/terra-nullius/`,
          'other-app-v1',
          `${APP_CACHE_PREFIX}-assets`,
          'root-site-cache',
        ];
      }),
      delete: vi.fn(async (key: string) => {
        callOrder.push(`caches.delete:${key}`);
        return true;
      }),
    };

    const reload = vi.fn(() => {
      callOrder.push('reload');
    });

    const result = await forceServerReload({
      registrations: async () => [reg1, reg2],
      caches,
      reload,
    });

    expect(result).toEqual({
      unregisteredCount: 2,
      deletedCaches: [
        `${APP_CACHE_PREFIX}-precache-v2-https://host/terra-nullius/`,
        `${APP_CACHE_PREFIX}-assets`,
      ],
    });
    expect(reg1.unregister).toHaveBeenCalledTimes(1);
    expect(reg2.unregister).toHaveBeenCalledTimes(1);
    expect(caches.delete).toHaveBeenCalledTimes(2);
    expect(caches.delete).not.toHaveBeenCalledWith('other-app-v1');
    expect(caches.delete).not.toHaveBeenCalledWith('root-site-cache');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual([
      'unregister:1',
      'unregister:2',
      'caches.keys',
      `caches.delete:${APP_CACHE_PREFIX}-precache-v2-https://host/terra-nullius/`,
      `caches.delete:${APP_CACHE_PREFIX}-assets`,
      'reload',
    ]);
  });

  it('fonctionne sans erreur quand aucun SW ni cache n’est présent', async () => {
    const reload = vi.fn();
    const result = await forceServerReload({
      registrations: [],
      caches: null,
      reload,
    });

    expect(result).toEqual({ unregisteredCount: 0, deletedCaches: [] });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ne recharge pas et remonte l’erreur si la désinscription d’un SW échoue (exception)', async () => {
    const reload = vi.fn();
    const caches: CacheStorageLike = {
      keys: vi.fn(async () => []),
      delete: vi.fn(async () => true),
    };

    await expect(
      forceServerReload({
        registrations: [
          {
            unregister: vi.fn(async () => {
              throw new Error('SW bloqué');
            }),
          },
        ],
        caches,
        reload,
      }),
    ).rejects.toThrow('SW bloqué');

    expect(caches.keys).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('ne recharge pas et remonte une erreur si unregister() renvoie false', async () => {
    const reload = vi.fn();

    await expect(
      forceServerReload({
        registrations: [{ unregister: vi.fn(async () => false) }],
        caches: null,
        reload,
      }),
    ).rejects.toThrow(/désinscrire/i);

    expect(reload).not.toHaveBeenCalled();
  });

  it('ne recharge pas et remonte l’erreur si la suppression d’un cache échoue', async () => {
    const reload = vi.fn();
    const caches: CacheStorageLike = {
      keys: vi.fn(async () => ['terranullius-precache-v2']),
      delete: vi.fn(async () => {
        throw new Error('Quota / accès refusé');
      }),
    };

    await expect(
      forceServerReload({
        registrations: [{ unregister: vi.fn(async () => true) }],
        caches,
        reload,
      }),
    ).rejects.toThrow('Quota / accès refusé');

    expect(reload).not.toHaveBeenCalled();
  });

  it('ne recharge pas et remonte une erreur si caches.delete() renvoie false', async () => {
    const reload = vi.fn();
    const caches: CacheStorageLike = {
      keys: vi.fn(async () => ['terranullius-precache-v2']),
      delete: vi.fn(async () => false),
    };

    await expect(
      forceServerReload({
        registrations: [],
        caches,
        reload,
      }),
    ).rejects.toThrow(/terranullius-precache-v2/);

    expect(reload).not.toHaveBeenCalled();
  });
  it('ne désinscrit que les SW correspondant au scope de l’application (M8)', async () => {
    const appReg: ServiceWorkerRegistrationLike = {
      scope: 'https://host.example/terra-nullius/',
      unregister: vi.fn(async () => true),
    };
    const otherAppReg: ServiceWorkerRegistrationLike = {
      scope: 'https://host.example/other-app/',
      unregister: vi.fn(async () => true),
    };
    const reload = vi.fn();

    const result = await forceServerReload({
      registrations: [appReg, otherAppReg],
      caches: null,
      reload,
      appScope: normalizeAppScope('https://host.example', '/terra-nullius/'),
    });

    expect(result.unregisteredCount).toBe(1);
    expect(appReg.unregister).toHaveBeenCalledTimes(1);
    expect(otherAppReg.unregister).not.toHaveBeenCalled();
    expect(isRegistrationInScope(appReg, 'https://host.example/terra-nullius/')).toBe(true);
    expect(isRegistrationInScope(otherAppReg, 'https://host.example/terra-nullius/')).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('buildNavigateFallbackDenylist (M8)', () => {
  it('protège /api/, /_/ ainsi que les préfixes BASE et VITE_PB_URL', () => {
    const deny = buildNavigateFallbackDenylist('/terra-nullius/', '/pb');
    const isDenied = (path: string) => deny.some((re) => re.test(path));

    expect(isDenied('/api/economy/state')).toBe(true);
    expect(isDenied('/_/')).toBe(true);
    expect(isDenied('/terra-nullius/api/economy/state')).toBe(true);
    expect(isDenied('/terra-nullius/_/')).toBe(true);
    expect(isDenied('/pb/api/collections/users/records')).toBe(true);
    expect(isDenied('/pb/_/')).toBe(true);
    expect(isDenied('/terra-nullius/boutique')).toBe(false);
    expect(isDenied('/terra-nullius/jeu')).toBe(false);
  });

  it('prend en charge une URL absolue avec chemin dans VITE_PB_URL', () => {
    const deny = buildNavigateFallbackDenylist('/', 'https://example.ts.net/sh-pb/');
    expect(deny.some((re) => re.test('/sh-pb/api/health'))).toBe(true);
    expect(deny.some((re) => re.test('/missions'))).toBe(false);
  });
});

describe('formatage version et date de build', () => {
  it('normalise la version avec le préfixe v', () => {
    expect(formatAppVersion('1.0.0')).toBe('v1.0.0');
    expect(formatAppVersion('v2.3.4')).toBe('v2.3.4');
    expect(formatAppVersion('  ')).toBe('v0.0.0');
  });

  it('formate une date ISO valide, un GIT_SHA court et gère les dates invalides ou absentes', () => {
    const formatted = formatBuildDate('2026-11-28T18:30:00.000Z', 'fr-FR', 'UTC');
    expect(formatted).toContain('2026');
    expect(formatted).toContain('18:30');
    expect(formatBuildDate('71db264abcdef123')).toBe('#71db264');
    expect(formatBuildDate('not-a-date')).toBe('Inconnue');
    expect(formatBuildDate('')).toBe('Inconnue');
  });

  it('produit le couple version + date via formatAppBuildInfo', () => {
    const info = formatAppBuildInfo('1.2.0', '2026-11-28T18:30:00.000Z', 'fr-FR', 'UTC');
    expect(info.versionLabel).toBe('v1.2.0');
    expect(info.buildDateLabel).toContain('2026');
  });
});

describe('détection du mode standalone', () => {
  it('détecte display-mode: standalone via matchMedia', () => {
    const matchMedia = vi.fn((query: string) => ({
      matches: query === '(display-mode: standalone)',
    }));
    expect(isStandaloneDisplayMode({ matchMedia, navigatorStandalone: false })).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith('(display-mode: standalone)');
  });

  it('retourne false hors mode standalone', () => {
    const matchMedia = vi.fn(() => ({ matches: false }));
    expect(isStandaloneDisplayMode({ matchMedia, navigatorStandalone: false })).toBe(false);
  });

  it('détecte navigator.standalone sur iOS Safari même si matchMedia retourne false', () => {
    const matchMedia = vi.fn(() => ({ matches: false }));
    expect(isStandaloneDisplayMode({ matchMedia, navigatorStandalone: true })).toBe(true);
  });

  it('retourne false proprement quand matchMedia est absent ou lève une exception', () => {
    expect(isStandaloneDisplayMode({ matchMedia: undefined, navigatorStandalone: false })).toBe(
      false,
    );
    expect(
      isStandaloneDisplayMode({
        matchMedia: () => {
          throw new Error('non supporté');
        },
      }),
    ).toBe(false);
  });
});

describe('logique de proposition d’installation PWA', () => {
  it('masque l’installation si l’app est déjà installée en standalone', () => {
    const input = { isStandalone: true, hasInstallPrompt: true, isIos: false };
    expect(getInstallAvailability(input)).toBe('installed');
    expect(shouldOfferInstallPrompt(input)).toBe(false);
  });

  it('masque le bouton si beforeinstallprompt n’a jamais été reçu (hors iOS)', () => {
    const input = { isStandalone: false, hasInstallPrompt: false, isIos: false };
    expect(getInstallAvailability(input)).toBe('unavailable');
    expect(shouldOfferInstallPrompt(input)).toBe(false);
  });

  it('propose le bouton natif quand beforeinstallprompt est disponible hors standalone', () => {
    const input = { isStandalone: false, hasInstallPrompt: true, isIos: false };
    expect(getInstallAvailability(input)).toBe('prompt-ready');
    expect(shouldOfferInstallPrompt(input)).toBe(true);
  });

  it('renvoie les instructions manuelles sur iOS hors standalone sans événement natif', () => {
    const input = { isStandalone: false, hasInstallPrompt: false, isIos: true };
    expect(getInstallAvailability(input)).toBe('ios-manual');
    expect(shouldOfferInstallPrompt(input)).toBe(false);
  });

  it('détecte iPhone, iPad et iPadOS desktop UA', () => {
    expect(
      isIosDevice({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
        platform: 'iPhone',
        maxTouchPoints: 5,
      }),
    ).toBe(true);
    expect(
      isIosDevice({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
    ).toBe(true);
    expect(
      isIosDevice({
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0.0.0',
        platform: 'Linux x86_64',
        maxTouchPoints: 0,
      }),
    ).toBe(false);
  });

  it('retourne des libellés français cohérents pour tous les états du SW', () => {
    expect(getServiceWorkerStatusLabel('active')).toContain('Actif');
    expect(getServiceWorkerStatusLabel('update-available')).toContain('Mise à jour');
    expect(getServiceWorkerStatusLabel('unsupported')).toContain('Désactivé');
    expect(getServiceWorkerStatusLabel('registering')).toContain('Activation');
    expect(getServiceWorkerStatusLabel('error')).toContain('Erreur');
  });
});
