import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json';
import { publicPbUrlError } from './src/net/pbUrlGuard';
import { APP_CACHE_PREFIX, buildNavigateFallbackDenylist } from './src/pwa/pwaConfig';

declare const process: { env: Record<string, string | undefined>; cwd: () => string };

function normalizeBase(raw: string): string {
  const stripped = raw.trim().replace(/^\/+|\/+$/g, '');
  return stripped ? `/${stripped}/` : '/';
}

function resolveReproducibleBuildId(): string {
  return (
    process.env.GIT_SHA?.trim() ||
    process.env.GITHUB_SHA?.trim() ||
    process.env.BUILD_DATE?.trim() ||
    'dev'
  );
}

const APP_BUILD = resolveReproducibleBuildId();

export default defineConfig(({ command, mode }) => {
  // Mêmes sources que le client (.env, .env.local, .env.[mode], variables du shell) :
  // `process.env` seul ignore .env / .env.local et désynchronisait BASE et le denylist du SW.
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const BASE = normalizeBase(env.VITE_APP_BASE ?? process.env.VITE_APP_BASE ?? '/terra-nullius/');
  const pbUrl = env.VITE_PB_URL;
  // Hébergement actuel 100 % local : l'URL locale est acceptée. Pour une mise en
  // ligne, `npm run build:public` (REQUIRE_PUBLIC_PB=1) refuse une URL locale.
  if (command === 'build') {
    const error = publicPbUrlError(pbUrl, process.env.REQUIRE_PUBLIC_PB);
    if (error) throw new Error(error);
  }
  const DENYLIST = buildNavigateFallbackDenylist(BASE, pbUrl);

  return {
    // Base configurable via VITE_APP_BASE (défaut '/terra-nullius/' pour déploiement
    // sous préfixe, ou '/' pour la racine d'un sous-domaine dédié). Source unique
    // pour les assets, le manifest PWA et le navigateFallback du service worker.
    base: BASE,
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __APP_BUILD__: JSON.stringify(APP_BUILD),
    },
    build: {
      rollupOptions: {
        output: {
          // Préfixe `admin-` uniquement pour les chunks non-entrée contenant exclusivement
          // du code admin/simulation, afin de ne jamais perturber le graphe de découpage
          // joueur tout en les excluant du précache Service Worker (A14).
          chunkFileNames(chunkInfo) {
            const isAdminOnlyModule = (id: string) => {
              const normalized = id.replace(/\\/g, '/');
              return (
                normalized.includes('/src/pages/admin/') ||
                normalized.includes('/src/editor/') ||
                normalized.includes('/src/game/sim/') ||
                normalized.includes('/src/game/salvagerAi.ts') ||
                normalized.includes('/src/hooks/useSimulationRunner.ts') ||
                normalized.includes('/src/net/devTools.ts')
              );
            };
            const isAdminChunk =
              !chunkInfo.isEntry &&
              chunkInfo.moduleIds.length > 0 &&
              chunkInfo.moduleIds.every(isAdminOnlyModule);
            return isAdminChunk ? 'assets/admin-[name]-[hash].js' : 'assets/[name]-[hash].js';
          },
          manualChunks(id) {
            const normalized = id.replace(/\\/g, '/');
            if (
              normalized.includes('node_modules/tone') ||
              normalized.includes('node_modules/standardized-audio-context')
            ) {
              return 'vendor-tone';
            }
            if (normalized.includes('node_modules/pocketbase')) {
              return 'vendor-pocketbase';
            }
            if (
              normalized.includes('node_modules/react/') ||
              normalized.includes('node_modules/react-dom/') ||
              normalized.includes('node_modules/react-router') ||
              normalized.includes('node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            return undefined;
          },
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeManifestIcons: false,
        manifestFilename: 'manifest.webmanifest',
        manifest: {
          name: 'Terra Nullius — Salvage Tactique',
          short_name: 'Terra Nullius',
          description:
            'Jeu de plateau tactique Terra Nullius (2300) : Ferrailleurs de l’espace contre la Verdure fongique dans des épaves en dérive, jouable hors ligne.',
          lang: 'fr',
          start_url: BASE,
          scope: BASE,
          display: 'standalone',
          background_color: '#08090a',
          theme_color: '#0c0e10',
          orientation: 'any',
          categories: ['games'],
          icons: [
            {
              src: 'icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icons/icon-maskable-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: 'icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cacheId: APP_CACHE_PREFIX,
          // Exclut manifest.webmanifest (déjà injecté une fois par VitePWA) et les icônes PNG (437 Kio)
          globPatterns: ['**/*.{js,css,html,woff2,svg}'],
          // Tone.js (340 Ko) est chargé paresseusement (runtimeCaching) ; les chunks admin
          // et simWorker (~400 Ko) sont chargés à la demande uniquement pour les administrateurs.
          globIgnores: [
            '**/vendor-tone-*.js',
            '**/admin-*.js',
            '**/simWorker-*.js',
            '**/manifest.webmanifest',
          ],
          runtimeCaching: [
            {
              urlPattern: /\/assets\/vendor-tone-.*\.js$/,
              handler: 'CacheFirst',
              options: {
                cacheName: `${APP_CACHE_PREFIX}-runtime-audio`,
                expiration: { maxEntries: 4, maxAgeSeconds: 60 * 60 * 24 * 60 },
              },
            },
            {
              urlPattern: /\/icons\/.*\.png$/,
              handler: 'CacheFirst',
              options: {
                cacheName: `${APP_CACHE_PREFIX}-runtime-icons`,
                expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 60 },
              },
            },
          ],
          navigateFallback: `${BASE}index.html`,
          // Ne jamais servir index.html à la place des API PocketBase (racine ou préfixe).
          navigateFallbackDenylist: DENYLIST,
          cleanupOutdatedCaches: true,
          clientsClaim: false,
          skipWaiting: false,
        },
      }),
    ],
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  };
});
