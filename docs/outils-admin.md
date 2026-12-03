# Outils d'administration — équilibrage & cartes

Pages réservées aux administrateurs du jeu :

| Page | Route | Rôle |
| --- | --- | --- |
| Banc de simulation | `/admin/simulation` | Parties IA contre IA en série, statistiques (victoires par contrat / carte, durée, pertes, efficacité des armes). |
| Éditeur d'épaves | `/admin/editeur` | Création et modification de cartes et de tronçons. |

Les deux pages sont chargées à la demande (`React.lazy`) : leur code n'est pas dans le
bundle téléchargé par les joueurs. Accès : icônes 🧪 / 🧱 de la barre de navigation
(desktop) ou section « Outils d'administration » des Paramètres.

## Sas de 2 cases

Un sas de 2 cases est une paire d'arêtes de porte jumelées (`Door.pair`) qui s'ouvrent, se
ferment et se détruisent ensemble. Une carte les déclare dans `MissionDef.wideDoors` :
chaque entrée est l'arête du premier battant (en haut / à gauche), le second est décalé d'une
case le long de l'arête (`getWideDoorTwinEdge`). Toute écriture d'état de porte passe par
`setDoorState` (`src/game/board.ts`). Tests : `src/game/__tests__/wideDoors.test.ts`.

## Générateur de cartes par tronçons

`generateSegmentMap({ seed, level?, winType?, cells?, wideChance?, roomChance?,
customChance?, customSegments? })` (`src/game/generator/segments/`) : même graine et mêmes
options ⇒ même carte. Le générateur de la campagne (`generateMission`) est inchangé ; les
cartes à tronçons portent `generator: 'segments'` et ne donnent jamais de récompense.

1. Grille de macro-cellules de 7 × 7 cases (3 × 2 à 4 × 3 selon le palier) ; baie de
   déploiement à l'Ouest.
2. Arbre couvrant aléatoire (Prim) puis boucles tactiques.
3. Chaque raccord reçoit sa **prise** avant le creusement : 1 case (offset 3) ou 2 cases
   (offsets 2-3 ou 3-4, probabilité `wideChance`). Les deux tronçons voisins s'alignent donc
   par construction.
4. Objectif (Baie des Réacteurs, Boîte Noire) au plus loin, brèches dans les impasses
   éloignées, salles / couloirs / tronçons dessinés ailleurs.
5. Sas aux raccords (sas de 2 cases sur les prises larges), découpe des lignes droites de
   plus de 8 cases, Échos initiaux hors de vue, miroirs, validation
   (`validateGeneratedMission`, bornes élargies) et nouvelles tentatives sur graine dérivée.

### Format d'un tronçon (bibliothèque et éditeur)

7 lignes de 7 caractères : `#` cloison, `.` coursive, `R` Baie des Réacteurs, `B` brèche,
`X` coursive portant la Boîte Noire. Les prises sont déduites des bords : une ouverture
centrée par côté, de 1 case (offset 3) ou 2 cases (offsets 2-3 ou 3-4). Le générateur essaie
les 8 orientations d'un tronçon dessiné. Exemple (embranchement en T) :

```
#######
#######
#.....#
.......
#.....#
###.###
###.###
```

Bibliothèque intégrée : `SEGMENT_LIBRARY`, `ROOM_TEMPLATES`, `PURGE_ROOM_TEMPLATES`,
`BLACK_BOX_ROOM_TEMPLATES` (`library.ts`) ; couloirs, alcôves de brèche et déploiement sont
creusés à la volée (`carve.ts`).

## IA des Ferrailleurs

`src/game/salvagerAi.ts`, profils `prudent` et `offensif` : voir `docs/ai-strategies.md` §3.

## Banc de simulation

- `src/game/sim/runMatch.ts` : partie complète IA contre IA, pure et déterministe (carte,
  escouade, profil, graine des dés) ; `createMatchStepper` pour le visionnage pas à pas.
- Le moteur émet des **événements de jeu** structurés (`GameEvent` : tirs, tirs de zone,
  mêlées, décharges CEM, pertes, explosions, apparitions et abattages d'ennemis), transitoires comme `fx`, renvoyés par
  `applyGameAction` / `applyAiStep` et jamais conservés dans l'état.
- `src/game/sim/jobs.ts` : lots sérialisables (contrats classiques, campagne, tronçons, cartes
  de l'éditeur) ; graines des parties dérivées de la graine de base (lot reproductible).
- `src/game/sim/aggregate.ts` : victoires (intervalle de Wilson à 95 %) par origine, type de
  contrat et carte ; durées ; pertes ; efficacité des armes (tirs, abattages par tir, Alerte,
  enrayements, tirs fratricides) ; corps-à-corps ; survie par dotation ; par type d'ennemi
  (apparus, abattus, duels, Ferrailleurs tués) ; causes de perte ;
  export CSV.
- Page : mode **rapide** sur un pool de Web Workers (`src/workers/simWorker.ts`, cœurs − 1,
  8 au plus) et mode **visionnage** sur le rendu canvas du jeu. Les rapports s'enregistrent
  dans `dev_sim_reports`.

## Éditeur d'épaves

- Logique pure dans `src/editor/mapEditor.ts` (outils, historique, conversion, validation).
- Mode carte : tuiles, sas, sas de 2 cases (bleu), Ferrailleurs orientés (sur le
  déploiement, 5 au plus), Échos initiaux, Boîte Noire ; validation en direct avec les
  invariants du générateur ; base générée par graine ou contrat existant ; import / export
  JSON ; enregistrement dans `dev_maps` ; visionnage et simulation de la carte.
- Mode tronçon : grille 7 × 7, prises affichées, enregistrement dans `dev_segments`, aperçu
  dans une carte générée. Les tronçons enregistrés sont proposés au générateur du banc de
  simulation (« Tronçons de l'éditeur »).
- Pas de partie jouable depuis l'éditeur : le lancement d'un contrat passe par l'économie
  serveur, qui ne connaît pas ces cartes.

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
  masquage des liens et des métadonnées, contenu de la migration et des hooks),
  `src/game/__tests__/wideDoors.test.ts`, `segmentGenerator.test.ts` (déterminisme,
  invariants sur 150 graines, sas de 2 cases, non-régression de la campagne),
  `salvagerAi.test.ts`, `simulation.test.ts`, `src/editor/__tests__/mapEditor.test.ts`.
- Intégration serveur (PocketBase lancé) :

```bash
python3 -I server/tests/admin_api_test.py
```
