/// <reference path="../pb_data/types.d.ts" />

/**
 * B1 — Active les sauvegardes automatiques intégrées de PocketBase.
 *
 * - Cron quotidien à 03h00 (`0 3 * * *`)
 * - Rétention : 14 archives compressées (.zip par défaut dans pb_data/backups/)
 * - Ne touche pas à la configuration S3 existante (hors-machine à configurer
 *   par le propriétaire).
 */
migrate(
  (app) => {
    const settings = app.settings();
    settings.backups.cron = '0 3 * * *';
    settings.backups.cronMaxKeep = 14;
    app.save(settings);
  },
  (app) => {
    const settings = app.settings();
    settings.backups.cron = '';
    settings.backups.cronMaxKeep = 3;
    app.save(settings);
  },
);
