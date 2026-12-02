/// <reference path="../pb_data/types.d.ts" />

/**
 * Migration incrémentale Terra Nullius : met à jour les métadonnées applicatives
 * sur les bases PocketBase existantes tout en conservant intactes les collections
 * et colonnes SQLite (`wallets`, `inventory`, `ledger`, `mission_runs`,
 * `progression`, `squad_loadout`, `paint`) pour préserver les sauvegardes.
 */
migrate(
  (app) => {
    const settings = app.settings();
    settings.meta.appName = 'Terra Nullius';
    settings.meta.appURL = 'http://127.0.0.1:5173/terra-nullius';
    settings.meta.senderName = 'Terra Nullius';
    settings.meta.senderAddress = 'noreply@terranullius.local';
    app.save(settings);
  },
  (app) => {
    const settings = app.settings();
    settings.meta.appName = 'Terra Nullius';
    settings.meta.appURL = 'http://127.0.0.1:5173/terra-nullius';
    settings.meta.senderName = 'Terra Nullius';
    settings.meta.senderAddress = 'noreply@terranullius.local';
    app.save(settings);
  },
);
