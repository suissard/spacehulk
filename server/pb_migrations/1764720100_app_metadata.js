/// <reference path="../pb_data/types.d.ts" />

/**
 * B4 — Métadonnées applicatives Terra Nullius + valeur sûre par défaut pour trustedProxy.
 *
 * - Remplace les valeurs par défaut PocketBase (« Acme » / `http://localhost:8090`).
 * - Laisse `trustedProxy.headers` vide par défaut (exposition directe sûre) ;
 *   derrière un reverse proxy, configurer `PB_TRUSTED_PROXY_HEADERS` (voir
 *   `server/pb_hooks/config.pb.js` et `docs/backend-pocketbase.md`).
 */
migrate(
  (app) => {
    const settings = app.settings();
    settings.meta.appName = 'Terra Nullius';
    settings.meta.appURL = 'http://127.0.0.1:5173/terra-nullius';
    settings.meta.senderName = 'Terra Nullius';
    settings.meta.senderAddress = 'noreply@terranullius.local';
    settings.trustedProxy.headers = [];
    settings.trustedProxy.useLeftmostIP = false;
    app.save(settings);
  },
  (app) => {
    const settings = app.settings();
    settings.meta.appName = 'Acme';
    settings.meta.appURL = 'http://localhost:8090';
    settings.meta.senderName = 'Support';
    settings.meta.senderAddress = 'support@example.com';
    app.save(settings);
  },
);
