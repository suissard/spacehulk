# pb_hooks

Routes serveur PocketBase (JS, runtime goja), chargées automatiquement au démarrage.

- `economy.pb.js` : routes `/api/economy/*` (état, missions, achats, reliquaires, import).
- `lib/server.cjs` : helpers d'accès aux données, requis depuis chaque handler.
- `lib/economy.cjs` : **généré** par `npm run build:hooks` depuis `src/economy/rules.ts`
  (ne pas éditer à la main ; un test Vitest vérifie qu'il est à jour).

Voir `docs/backend-pocketbase.md`.
