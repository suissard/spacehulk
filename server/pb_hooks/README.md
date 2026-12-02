# pb_hooks

Routes serveur PocketBase (JS, runtime goja), chargées automatiquement au démarrage.

- `economy.pb.js` : routes `/api/economy/*` (état, contrats, achats, conteneurs scellés, import).
- `backups.pb.js` : commande CLI `backups create [nom.zip]` appelée par `server/backup.sh`.
- `config.pb.js` : applique au démarrage `PB_TRUSTED_PROXY_HEADERS`, `PB_APP_*` et `PB_SMTP_*`.
- `lib/server.cjs` : helpers d'accès aux données, requis depuis chaque handler.
- `lib/economy.cjs` : **généré** par `npm run build:hooks` depuis `src/economy/rules.ts`
  (ne pas éditer à la main ; un test Vitest vérifie qu'il est à jour).

Voir `docs/backend-pocketbase.md`.
