# Outils d'administration — équilibrage & cartes

Pages réservées aux administrateurs du jeu :

| Page | Route | Rôle |
| --- | --- | --- |
| Banc de simulation | `/admin/simulation` | Parties IA contre IA en série, statistiques (victoires par contrat / carte, durée, pertes, efficacité des armes). |
| Plan d'expérience | `/admin/hypotheses` | Croisement de plusieurs paramètres (plan factoriel complet) et classement de leur impact sur la victoire. |
| Éditeur d'épaves | `/admin/editeur` | Création et modification de cartes et de tronçons. |

Les pages sont chargées à la demande (`React.lazy`) : leur code n'est pas dans le
bundle téléchargé par les joueurs. Accès : icônes 🧪 / 🔬 / 🧱 de la barre de navigation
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
options ⇒ même carte. C'est **le seul générateur des contrats du jeu** :
`buildProceduralMission(n)` (`src/game/generator/index.ts`) produit le contrat `CONTRAT #n`
(clé `proc:<n>`) avec `generateSegmentMap({ seed: n, level: n, winType })`, le type de contrat
étant fixé par le numéro (`proceduralWinType` : les 4 types sur les contrats 1 à 4, puis tiré
par la graine). Les cartes à tronçons générées depuis les outils admin portent
`generator: 'segments'` et ne donnent jamais de récompense. L'ancien générateur de campagne
(`synthesis.ts`) et les 4 contrats faits main ont été retirés du jeu ; ces derniers restent
comme jeux d'essai des tests (`src/game/__fixtures__/referenceMissions.ts`).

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
- `src/game/sim/jobs.ts` : lots sérialisables (contrats du jeu, tronçons, cartes
  de l'éditeur) ; graines des parties dérivées de la graine de base (lot reproductible).
- `src/game/sim/aggregate.ts` : victoires (intervalle de Wilson à 95 %) par origine, type de
  contrat et carte ; durées ; pertes ; efficacité des armes (tirs, abattages par tir, Alerte,
  enrayements, tirs fratricides) ; corps-à-corps ; survie par dotation ; par type d'ennemi
  (apparus, abattus, duels, Ferrailleurs tués) ; causes de perte ;
  export CSV.
- `src/game/sim/variants.ts` : **variantes** comparées dans un même lot (mêmes cartes, mêmes
  graines) — dotation et armure par emplacement, statistiques d'armures et d'armes de tir,
  coûts en PA (`RULES.salvagerCosts`), ajustements du contrat (tours supplémentaires,
  renforts, PC bonus, taille des Échos, ennemis actifs, palier). Les catalogues sont modifiés
  le temps d'une partie puis restaurés (`withStatOverrides`).
- Page : graphiques (issues, comparaison des variantes avec IC 95 %, durées par issue, taux
  par contrat / carte / profil d'IA, armes, corps-à-corps, survie, ennemis, causes de perte),
  tableaux repliables sous chaque graphique.
- Page : mode **rapide** sur un pool de Web Workers (`src/workers/simWorker.ts`, cœurs − 1,
  8 au plus) et mode **visionnage** sur le rendu canvas du jeu. Les rapports s'enregistrent
  dans `dev_sim_reports`.

## Plan d'expérience

On pose une hypothèse (« moins de renforts et plus de tours rendent la Purge jouable ») sous
forme de **facteurs** (paramètres) et de **niveaux** (valeurs testées). Le plan factoriel
complet joue toutes les combinaisons sur les mêmes cartes et graines (comparaison appariée).

- `src/game/sim/experiment.ts` : catalogue des facteurs (contrat, coûts en PA, armures, armes,
  dotation / armure par emplacement), construction des cellules, échantillons compacts
  (`packSamples`, ~20 octets par partie pour tenir dans `dev_sim_reports`) et analyse :
  - **effets principaux** : moyenne et IC 95 % par niveau ;
  - **η²** : part de la variance de la métrique expliquée par chaque facteur (classement
    d'impact) ; **écart** meilleur / pire niveau ; **corrélation** r pour les facteurs
    numériques (sens de l'effet) ; écart **significatif** si les IC des niveaux extrêmes
    sont disjoints ;
  - **interactions** deux à deux : η² de l'écart au modèle additif, et carte de chaleur du
    couple ;
  - classement des combinaisons.
- **Escouade de base** : composition (dotation et armure par emplacement) appliquée à toutes
  les combinaisons, avec « Armure pour tous » ; les facteurs d'emplacement priment. Un facteur
  d'armure indique quels emplacements portent le châssis visé (et prévient s'il est sans
  effet). Sauvegardée avec le plan.
- Métriques : taux de victoire, pertes, durée, abattages ; filtre par type de contrat.
- Hypothèses prêtes : Purge et Boîte Noire (cartes à tronçons du type visé + 4 facteurs).
- **Facteurs de génération** (`minSpawnDistance`, Échos initiaux, brèches d'entrée) : la carte
  est régénérée (même graine) avec le profil modifié (`GenerationOverrides`, passé à
  `buildProceduralMissionDetailed` et à `generateSegmentMap` via `profileOverrides`).
  - Tronçons : le placement des Échos et l'orientation finale utilisent des tirages dérivés
    (`rng.fork`) ; changer la distance ou le nombre d'Échos garde **la même disposition**, seuls
    les Échos initiaux bougent (les brèches font partie de la disposition). Le nombre de
    brèches, lui, change la carte. Vrai aussi pour les contrats du jeu, qui sont des cartes à
    tronçons.
  - Sur les tronçons, les Échos initiaux sont posés en priorité sur les brèches, déjà loin du
    déploiement : une distance inférieure à celle des brèches n'a donc pas d'effet (l'encadré
    l'indique).
  - L'encadré « Effet sur les cartes » régénère les cartes du plan et indique, pour chaque
    réglage, si la disposition est identique, le nombre d'Échos placés, les distances réelles
    au déploiement et les éventuels contrats de secours.
- Plafonds : 400 combinaisons, 20 000 parties par plan. Les ajustements « Contrat » et de
  génération sont sans effet sur les cartes de l'éditeur.
- Les plans s'enregistrent dans `dev_sim_reports` (`data.experiment`) et s'exportent /
  s'importent en JSON ; le banc de simulation les ignore dans sa liste de rapports.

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

## Crédits de test

Dans les Paramètres (section « Outils d'administration »), un admin connecté peut :

- **+10 000 ¤** : `POST /api/admin/economy/grant` (`packs` de 1 à 10, 1 par défaut) ;
- **Remettre à zéro** son solde (avec confirmation) : `POST /api/admin/economy/reset`.

Côté serveur (`server/pb_hooks/admin.pb.js`, `lib/admin.cjs`) : rôle relu en base, toujours
sur le portefeuille du compte connecté (jamais celui d'un autre joueur), transaction et clé
d'idempotence comme les achats, trace dans `ledger` avec les motifs `admin_grant` /
`admin_reset` (migration `1765238400_admin_credits.js`). Les crédits admin ne comptent pas
dans `totalEarned` (gains de jeu).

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
- Les liens « Simulation », « Hypothèses » et « Éditeur » de la navigation n'apparaissent qu'aux admins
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
  invariants sur 150 graines, sas de 2 cases, non-régression des contrats 1 à 20),
  `salvagerAi.test.ts`, `simulation.test.ts`, `experiment.test.ts`, `src/editor/__tests__/mapEditor.test.ts`.
- Intégration serveur (PocketBase lancé) :

```bash
python3 -I server/tests/admin_api_test.py
```
