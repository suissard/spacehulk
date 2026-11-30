import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json';

declare const process: { env: Record<string, string | undefined> };

function normalizeBase(raw: string): string {
  const stripped = raw.trim().replace(/^\/+|\/+$/g, '');
  return stripped ? `/${stripped}/` : '/';
}

const BASE = normalizeBase(process.env.VITE_APP_BASE ?? '/spacehulk/');

export default defineConfig({
  // Base configurable via VITE_APP_BASE (défaut '/spacehulk/' pour déploiement
  // sous préfixe, ou '/' pour la racine d'un sous-domaine dédié). Source unique
  // pour les assets, le manifest PWA et le navigateFallback du service worker.
  base: BASE,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_BUILD__: JSON.stringify(new Date().toISOString()),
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
        name: 'Space Hulk — Édition Tactique',
        short_name: 'Space Hulk',
        description:
          'Jeu de plateau tactique Space Hulk : Terminators Blood Angels contre Genestealers, jouable hors ligne.',
        lang: 'fr',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        background_color: '#05030a',
        theme_color: '#0b0710',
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
        cacheId: 'spacehulk',
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,webmanifest}'],
        navigateFallback: `${BASE}index.html`,
        // Ne jamais servir index.html à la place des API PocketBase si elles partagent l'origine.
        navigateFallbackDenylist: [/^\/api\//, /^\/_\//],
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
});
