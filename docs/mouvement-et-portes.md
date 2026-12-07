# Conception — Mouvement fluide, prévisualisation et gestion des portes

Document de conception des axes 1 et 2 sur `feat/mouvement-et-portes` (Terra Nullius — Salvage Tactique · 2300).

---

## 1. Axe 1 — Déplacement fluide et prévisualisation

### 1.1. Source unique de vérité : calcul de chemin et coût (`src/game/movePreview.ts`)

Le moteur historique (`getSalvagerMoveOptions`) ne calculait que les 6 pas adjacents et l'échelle. Pour prendre en charge les déplacements sur plusieurs cases sans divergence entre prévisualisation et exécution, une fonction pure unique **`planSalvagerMove(state, salvager, tx, ty)`** réalise un Dijkstra déterministe dans l'espace d'états `(x, y, dir)` :

- **Transitions autorisées** :
  - pivot de 90° (`TURN`, `-1` ou `+1`), coût `getActionCost('TURN')` (`1 PA`) ;
  - pas orthogonal ou diagonal (`FWD`, `DIAG_L`, `DIAG_R`, `BACK`, `BACK_L`, `BACK_R`), validé par `canStepTo` (murs, barrières CEM, sas fermés/soudés, règle des coins en diagonale, occupation par unité) et contrainte d'agrippement au départ (`getGrapplingSpored`), coût `getActionCost(moveType)` ;
  - échelle (`LADDER`), validée par `getLadderPartner` + case libre, coût `getActionCost('LADDER')` (`1 PA`).
- **Ordre de priorité à coût égal** :
  1. éviter les cases en feu (`fireTiles`) si un chemin sûr de même coût en PA existe ;
  2. minimiser le nombre d'actions (éviter les pivots superflus) ;
  3. préférer finir en pas avant.
- **Double passe pour la prévisualisation** :
  - On recherche d'abord sans limite de budget (plafond 24 PA) puis on compare au budget réel `getSpendableAp(state, salvager)`.
  - Si un chemin physique existe avec `cost <= budget` → `possible: true`, `steps`, `tiles`, `cost`.
  - Si un chemin physique existe avec `cost > budget` → `possible: false`, chemin rouge tracé et raison explicite : `Pas assez de PA (X PA requis, Y PA disponibles).`
  - Si la cible est bloquée (cloison, barrière CEM, case occupée, agrippement, sas fermé ou soudé) → `possible: false` et raison explicite dédiée (`Case occupée…`, `Sas soudé…`, `Sas fermé…`, `Cloison infranchissable.`, `Agrippé…`).
- **Exécution moteur (`MOVE_TO_TILE`)** :
  - `dispatchGameAction` traite `{ type: 'MOVE_TO_TILE', x, y }` en appelant exactement `planSalvagerMove(state, sel, x, y)`.
  - Chaque étape (`TURN`, `MOVE`) est exécutée dans l'ordre avec les mêmes helpers de coût (`payAction`), de ramassage de la Boîte Noire, de danger thermique (`resolveSalvagerFireStep`), de fin de contrat (`evaluateEndConditions`) et de révélation d'Échos (`checkSalvagerRevealBlips`).
  - **Cas limite d'interruption en cours de trajet** : si une case intermédiaire en feu met le Ferrailleur hors combat, ou si une révélation d'Écho pose un Sporulé sur une case restante du trajet, le déplacement s'interrompt proprement sur la dernière case atteinte (seules les étapes exécutées sont débitées).

### 1.2. Animation fluide case par case sans blocage des entrées

- **Principe** : l'état logique (`GameState`) est mis à jour immédiatement lors du dispatch (aucun verrou `isAnimating` pour les déplacements Ferrailleurs, le joueur peut enchaîner d'autres actions ou un second déplacement sans attendre).
- **Trajectoire visuelle (`src/render/moveAnim.ts` + `src/render/effects.ts`)** :
  - Le moteur émet un événement visuel `MOVE_PATH` contenant la liste ordonnée des points de passage `{ x, y, dir }`.
  - Chaque pas dure `150 ms` (`STEP_DURATION_MS`, dans la plage 120–180 ms) avec une courbe d'accélération/décélération douce (`easeInOutQuad` sur l'ensemble du trajet, puis interpolation linéaire **strictement le long de chaque segment `[P_k, P_{k+1}]`**).
  - Un déplacement autour d'un angle suit fidèlement toutes les cases intermédiaires sans jamais couper à travers une cloison.
  - **Enchaînement avant fin d'animation** : si une nouvelle piste `MOVE_PATH` arrive alors que l'unité est encore en mouvement, la position courante (sur le segment actif) et les points de passage restants sont conservés avant d'y concaténer les nouveaux points — aucune téléportation ni traversée de mur.
  - Si `reducedMotion` est activé, le pion se place instantanément à destination.

### 1.3. Machine à états de validation (souris / tactile / rétrocompatibilité)

Module pur `src/utils/movePreviewController.ts` :

- **Modes d'entrée** : `'mouse'` (détecté sur mouvement de pointeur non tactile) et `'touch'` (pas de survol).
- **Rétrocompatibilité des pas adjacents (`isImmediateAdjacentStep === true`)** :
  - Les cases immédiatement atteignables en 1 pas (`getSalvagerMoveOptions`) restent déjà surlignées sur le plateau avec leur coût en PA : un **seul appui** les exécute directement (aucun double appui ajouté pour un pas simple).
- **Déplacements multi-étapes (ou avec pivot préalable) / cibles non adjacentes** :
  - **Souris (`'mouse'`)** :
    1. Le survol trace le chemin (vert/cyan + coût en PA si possible, rouge + raison sinon) et invite à confirmer sans aucune fenêtre bloquante.
    2. Le **1er clic** sur la case destination verrouille/arme la destination (`pendingDestination`), sans déplacer le pion.
    3. Le **2e clic** sur la même destination (ou la touche **`Entrée`** au clavier dès que la destination est survolée ou armée) confirme et exécute `MOVE_TO_TILE`.
  - **Tactile (`'touch'`)** :
    1. Le survol n'existe pas : le **1er appui** sur la case destination crée l'aperçu (`pendingDestination`) et affiche le chemin + coût (ou la raison du refus).
    2. Le **2e appui** sur la même destination valide et exécute `MOVE_TO_TILE`.
  - Cliquer une autre case déplace `pendingDestination` vers la nouvelle case ; `Échap`, le changement de Ferrailleur, la fin de tour ou toute autre action réinitialise `pendingDestination`.

---

## 2. Axe 2 — Gestion des portes

### 2.1. Modèle de porte avec structure et états (`src/game/types.ts`, `src/game/rules.ts`, `src/game/board.ts`)

Chaque `Door` porte désormais :
- `open: boolean`
- `destroyed?: boolean` (détruite définitivement, ouverte en permanence)
- `welded?: boolean` (soudée : fermée, impossible à ouvrir normalement, structure renforcée)
- `hp?: number` et `maxHp?: number` (points de structure)
- `pair?: string` (arête jumelle des sas de 2 cases ; `setDoorState` propage toujours `open`, `destroyed`, `welded`, `hp`, `maxHp` aux deux battants ensemble)

Constantes centralisées dans `RULES` :
- `RULES.salvagerCosts.weld = 2` (coût en PA pour souder une porte).
- `RULES.door.baseHp = 30` (structure nominale d'un sas fermé).
- `RULES.door.weldBonusHp = 30` (bonus de structure ajouté par la soudure → `maxHp = 60`).

### 2.2. Souder une porte (`WELD_DOOR`)

- **Conditions (`checkSalvagerAction(..., 'WELD_DOOR')`)** :
  - Ferrailleur vivant, adjacent à la porte (arc frontal ou case bordant directement l'arête).
  - La porte n'est ni `destroyed` ni déjà `welded`.
  - Budget `>= 2 PA` (ou `2 PC` en réaction).
- **Effet** :
  - Débite `2 PA`, passe la porte à `{ open: false, welded: true, hp: currentHp + 30, maxHp: currentMaxHp + 30 }`.
  - Une porte soudée ne peut plus être ouverte par `TOGGLE_DOOR`, ni par l'IA des Échos ou des Sporulés ordinaires (elle reste franchissable uniquement après destruction à distance, cisaillement ou bris par la Souche Noueuse).
- **Rendu & infobulle** :
  - Sur le canvas (`drawEdgeDoor`), les portes soudées affichent des plaques orangées de chantier et des cordons de soudure croisés (`#f97316` / `#fbbf24`), ainsi qu'une jauge de structure si endommagées.
  - Au survol d'une porte (`DoorInfoCard`), affichage de l'état (`Fermé`, `Ouvert`, `Soudé`, `Détruit`), de la structure (`hp/maxHp PV`) et des actions possibles.

### 2.3. Détruire une porte à distance (`SHOOT_DOOR`)

- **Ciblage** :
  - Un Ferrailleur équipé d'une arme de tir directe (`isDirectWeapon`, non enrayée, munitions disponibles, `>= 1 PA`) peut viser toute porte fermée ou soudée intacte en ligne de vue frontale jusqu'à `weaponRange(weapon)`.
  - La ligne de vue vers une porte (`canSeeDoor`) vérifie que l'arête de la porte est dans l'arc frontal et que la case côté tireur est visible sans obstruction intermédiaire.
  - Sur le plateau, cliquer l'arête d'une porte soudée ou d'une porte fermée à distance (ou le bouton contextuel `🎯 Tirer sas`) déclenche `SHOOT_DOOR`.
- **Résolution d100 (`fireDoorAt` dans `src/game/combat.ts`)** :
  - Utilise le résolveur d100 officiel (`resolveAttack`) avec `D100_BODIES.door_standard` / `door_welded` et `D100_DOOR_ARMORS.door_standard` / `door_welded` (`baseDodge: 0`, `RD: 3` normal / `RD: 6` soudé, `Absorption: 15%` normal / `25%` soudé, vulnérabilité Plasma/Antimatière, résistance Électrique).
  - Si `finalDefenderHP <= 0` : porte détruite (`{ open: true, destroyed: true, welded: false, hp: 0 }`).
  - La destruction appelle ensuite `finishAction` → `checkSalvagerRevealBlips`, révélant immédiatement d'éventuels Échos cachés derrière le sas.

### 2.4. La Souche Noueuse (« Gros Spore », `spored_brute`) casse les portes

- **Attribut catalogue (`canBreakDoors: true`)** :
  - Porté par `BODY_CATALOG.spored_brute.baseStats.canBreakDoors = true` et exposé sur `EnemyProfile.canBreakDoors`.
- **Planification IA (`computeSalvagerDistanceField`, `computeSporedReach`, `planSpored`)** :
  - Contrairement aux autres unités fongiques, le champ de distance et la portée de la Souche Noueuse prennent en compte les portes fermées **et soudées** (`includeWeldedDoors: true`, `canBreakDoors: true`).
  - Lorsqu'une porte fermée ou soudée lui barre la route vers les Ferrailleurs, elle se positionne devant (pivot compris si besoin) et planifie l'étape `BREAK_DOOR`.
  - L'exécution de `BREAK_DOOR` dans `src/game/ai.ts` lui consacre le reste de son tour (`ap = 0`), détruit définitivement la porte (`{ open: true, destroyed: true, welded: false, hp: 0 }`) et libère le passage pour le tour suivant (et ses alliés).
  - Si la porte est **déjà ouverte** (ou détruite), aucun `BREAK_DOOR` n'est généré : elle la traverse normalement.
  - Aucun tirage aléatoire supplémentaire n'est consommé pour briser la porte : le comportement est strictement déterministe.

### 2.5. Cohérence globale & sauvegarde (`SAVE_VERSION = 4`)

- `isDoorClosedBetween` vérifie `!door.open && !door.destroyed`.
- Une porte détruite n'obstrue plus `hasLineOfSight`, `computeCover`, `canPassBetween`, `canStepTo`, `getStepNeighbors`, ni le rendu (`drawEdgeDoor` dessine uniquement les montants brisés).
- `SAVE_VERSION` passe de `3` à `4` dans `src/utils/savegame.ts` avec migration transparente des sauvegardes v2 et v3 (hydratation de `hp`/`maxHp` par défaut sur les portes existantes).
