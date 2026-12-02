/// <reference path="../pb_data/types.d.ts" />
/**
 * B1 — Sous-commande CLI `backups create [nom.zip]` pour déclencher une
 * sauvegarde cohérente à chaud (VACUUM INTO + archive .zip PocketBase)
 * depuis `server/backup.sh` sans avoir besoin d'identifiants superuser.
 *
 * Exemple :
 *   ./server/pocketbase.sh backups create terranullius_20261201_030000.zip
 */
const backupsCmd = new Command({
  use: 'backups',
  short: 'Gère les sauvegardes locales PocketBase',
});

backupsCmd.addCommand(
  new Command({
    use: 'create [name]',
    short: 'Crée immédiatement une sauvegarde compressée (.zip) dans pb_data/backups/',
    run: (_cmd, args) => {
      const name = args && args.length > 0 && args[0] ? String(args[0]) : '';
      if (name && !/^[A-Za-z0-9._-]+\.zip$/.test(name)) {
        throw new Error(`Nom de sauvegarde invalide : "${name}" (attendu : [A-Za-z0-9._-]+.zip)`);
      }
      $app.createBackup(new Context(), name);
    },
  }),
);

$app.rootCmd.addCommand(backupsCmd);
