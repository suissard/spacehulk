# Outils d'administration — équilibrage & cartes

Pages réservées aux administrateurs du jeu :

| Page | Route | Rôle |
| --- | --- | --- |
| Banc de simulation | `/admin/simulation` | Parties IA contre IA en série, statistiques (victoires par contrat / carte, durée, pertes, efficacité des armes). |
| Éditeur d'épaves | `/admin/editeur` | Création et modification de cartes et de tronçons. |

Les deux pages sont chargées à la demande (`React.lazy`) : leur code n'est pas dans le
bundle téléchargé par les joueurs.

## Contrôle d'accès

### Côté serveur (fait foi)

- Migration `server/pb_migrations/1765065600_admin_role.js` :
  - champ `users.role` (`player` ou vide = joueur, `admin`) ;
  - règles `users` : `createRule` et `updateRule` refusent toute requête dont le corps
    contient `role` (`@request.body.role:isset = false`) — un joueur ne peut pas se promouvoir ;
  - collections `dev_maps`, `dev_segments`, `dev_sim_reports` : toutes les règles exigent
    `@request.auth.role = "admin"`, et `author` doit être le compte connecté.
- Hooks `server/pb_hooks/admin.pb.js` (+ `lib/admin.cjs`) :
  - `GET /api/admin/whoami` → `{ admin: boolean }`, rôle relu en base ;
  - seconde barrière sur toute lecture / écriture des collections `dev_*` (rôle relu en
    base : même si une règle était assouplie par erreur dans le tableau de bord, la requête
    est refusée en 403) ;
  - refus de `role` dans le corps des requêtes `users` hors superuser.
- Une révocation de rôle prend effet immédiatement, même avec un jeton encore valide.

### Côté client (affichage seulement)

- `src/net/adminAccess.ts` : `resolveAdminAccess` décide `checking` / `granted` / `denied`.
  Sans backend, sans session ou sans rôle local : `denied` sans appel réseau. Avec le rôle
  local : attente du verdict de `/api/admin/whoami` (un rôle falsifié dans le stockage local
  ne donne donc rien).
- `src/hooks/useAdminAccess.ts` : magasin partagé, recalculé à chaque changement de session.
- `src/router/AdminGuard.tsx` : un non-admin voit la 404 standard ; le titre et le fil
  d'Ariane de la page ne sont pas révélés (`resolveRouteMeta(path, { isAdmin })`).
- Les liens « Simulation » et « Éditeur » de la navigation n'apparaissent qu'aux admins
  (`withAdminNavItems`).
- Sans backend (`VITE_PB_URL` vide, mode 100 % local), les outils sont invisibles.

## Attribuer le rôle admin

Le compte doit exister (inscription normale dans le jeu). Puis, PocketBase lancé :

```bash
./scripts/grant-admin.sh joueur@example.com
```

```bash
./scripts/grant-admin.sh joueur@example.com --revoke
```

Le script utilise l'API superuser (`SUPERUSER_EMAIL` / `SUPERUSER_PASSWORD`, sinon
`server/pb_data/dev-superuser.env`) ; `PB_URL` vise un autre serveur que
`http://127.0.0.1:8091`. On peut aussi modifier le champ `role` depuis le tableau de bord
PocketBase (`/_/`).

## Tests

- Vitest : `src/router/__tests__/adminAccess.test.ts` (décision d'accès, garde de route,
  masquage des liens et des métadonnées, contenu de la migration et des hooks).
- Intégration serveur (PocketBase lancé) :

```bash
python3 -I server/tests/admin_api_test.py
```
