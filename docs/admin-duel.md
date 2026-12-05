# Banc d’analyse — Simulateur de duel en couloir

Document de conception pour l’outil d’administration `/admin/duel`.

---

## 1. Objectif et périmètre

Le banc de duel mesure l’issue d’une **rencontre frontale en couloir droit** entre une troupe de Ferrailleurs (jusqu’à 5 emplacements `L`, `Z`, `G`, `D`, `N`, chacun doté d’une dotation et d’une armure) et une des **6 monstruosités** du catalogue (`spored`, `spored_grappler`, `spored_creeper`, `spored_creeper_veiled`, `spored_brute`, `mycelium_mother`).

Ce module est un **banc d’analyse autonome** : il ne modifie ni les règles du moteur, ni l’équilibrage des unités, ni l’IA du jeu normal (`src/game/salvagerAi.ts`). Tout ce qui est spécifique au duel vit dans son propre module (`src/game/sim/duel.ts` et `src/game/sim/duelMatrix.ts`).

---

## 2. Géométrie du duel (`buildDuelMission`)

### Construction de l’arène
- **Couloir droit horizontal** de largeur utile **1 case** (`y = 1`), encadré de cloisons pleines (`TileType = 0`) sur les lignes `y = 0` et `y = 2`, et aux extrémités `x = 0` et `x = cols - 1`.
- Pour `K` assaillants (`1 ≤ K ≤ 5`, défaut `5`) et une distance de départ `D` (`1 ≤ D ≤ 12`) :
  - Cases marchables (`TileType = 1`) : `x = 1 .. K + D`, `y = 1`.
  - Dimensions totales de la grille : `cols = K + D + 2`, `rows = 3`.
  - **Aucun sas** (`doors: []`, `wideDoors: []`), **aucune échelle**, **aucun point d’entrée** (`TileType = 5` absent, donc aucun renfort en cours de duel), **aucune case en feu**, **aucune Boîte Noire**.
  - L’arène est **étanche** : toutes les cases adjacentes hors de la ligne `y = 1, x ∈ [1, K + D]` sont des cloisons infranchissables.

### Placement et garantie de distance au tour 1
- **Ferrailleurs** : placés en file indienne sur `y = 1`, orientés vers l’Est (`dir = 1`, face à l’ennemi).
  - L’assaillant de tête (index `0`, emplacement `L`) est en `x_front = K`, les suivants en `K - 1, …, 1`.
- **Monstruosité** : placée directement en `x_enemy = K + D`, `y = 1`, orientée vers l’Ouest (`dir = 3`, face aux Ferrailleurs), sans passer par un Écho (`initialBlips: []`).
- **Distance réelle** : la distance de Tchebychev (et de Manhattan) entre l’assaillant de tête `(K, 1)` et la monstruosité `(K + D, 1)` vaut exactement `D` au début du tour 1.
- **Condition de fin** : `winType: 'KILL_COUNT'`, `winTarget: 1` (victoire dès que la monstruosité est abattue ; défaite dès que tous les Ferrailleurs sont hors combat via `squadWiped`).

### Cas limites
- **Distance `D = 1` (au contact)** : `K = 5` ⇒ tête de colonne en `x = 5`, monstruosité en `x = 6` (`cols = 8`). Les deux camps sont adjacents dès le premier tour : le corps-à-corps et le tir à bout portant sont immédiatement possibles.
- **Distance `D = 12` (longue portée)** : `K = 5` ⇒ tête de colonne en `x = 5`, monstruosité en `x = 17` (`cols = 19`). La ligne de vue est dégagée pour l’assaillant de tête (les autres sont derrière lui), et les Ferrailleurs passent en Alerte dès le tour 1.
- **Configuration invalide** (`D < 1`, `D > 12`, `K < 1`, `K > 5`, ou preset inconnu) : rejetée explicitement par une erreur.

---

## 3. Politique d’IA du banc de duel

La règle imposée est appliquée par un **adaptateur de politique** propre au harnais de duel (`chooseDuelSalvagerAction` / `playDuelSalvagerTurn`), sans modifier `src/game/salvagerAi.ts` :

1. **Ennemi à plus de 2 cases (`chebyshev(m, ennemi) > 2`)** :
   - Le Ferrailleur `m` cherche **exclusivement** à se mettre en **Alerte** (`OVERWATCH`) face à l’ennemi :
     - s’il est enrayé et peut désenrayer (`UNJAM`), il désenraye d’abord ;
     - s’il n’est pas orienté vers l’ennemi, il pivote (`TURN_SALVAGER`) ;
     - s’il est à sec et peut recharger (`RELOAD`), il recharge ;
     - s’il peut passer en Alerte (`OVERWATCH`), il le fait ;
     - s’il est déjà en Alerte, son tour est terminé (il n’avance pas et ne tire pas en action normale) ;
     - si son équipement ne permet pas l’Alerte (arme de mêlée pure ou lance-flammes thermique), il prend la posture `GUARD` si disponible puis termine son tour sans avancer.
2. **Ennemi à 2 cases ou moins (`chebyshev(m, ennemi) ≤ 2`)** :
   - L’adaptateur délègue à `chooseSalvagerAction(maskedState, policy)` avec toutes les options offensives (tir direct, tir de zone, corps-à-corps, déplacement au contact), **en empêchant toute mise en Alerte** (via un masque en lecture seule `overwatch: true` sur les unités à `≤ 2` cases et filtrage de `OVERWATCH`).
3. **Phase Sporulée** : les fenêtres de réaction (tirs d’Alerte, relance/réaction PC) utilisent `chooseReaction(state, policy)` standard.

---

## 4. Déterminisme

- Chaque itération `i ∈ [1..N]` reçoit la graine `seed = i` (1 à N).
- L’état initial est créé avec `timerEnabled: false` et `seed`, puis le moteur propage son PRNG interne (`rngState`) de manière purement déterministe.
- À configuration et graine identiques, `runDuel(config)` produit strictement le même `DuelResult`.

---

## 5. Limites et réalisme du banc

Ce banc mesure **uniquement** une rencontre frontale pure en couloir droit de largeur 1 case :
- **Ce qu’il mesure** : la létalité brute face-à-face, la tenue d’une ligne d’Alerte à distance `D`, l’efficacité des armes et armures en duel frontal, et la capacité d’arrêt contre chaque monstruosité.
- **Ce qu’il ne mesure pas** : le couvert latéral, les contournements, les sas fermés, les multiples couloirs, la pression des échos de renfort, ni la gestion des objectifs de contrat (Boîte Noire, Purge, Survie).

Les résultats ne doivent donc pas être interprétés comme un taux de victoire global en contrat réel.

---

## 6. Tableau croisé et lecture statistique

- **Dimensions** :
  - **Lignes** : troupes configurées par l’administrateur (`1..M`).
  - **Colonnes** : monstruosités sélectionnées (`1` ou les `6`).
- **Contenu de chaque cellule** :
  - Taux de victoire des Ferrailleurs (%) + **intervalle de confiance de Wilson à 95 %** (`wilson(wins, n)`), indispensable lorsque `N` est faible ou le taux proche de `0 %` / `100 %`.
  - Tours moyens, pertes moyennes Ferrailleurs, pertes moyennes monstruosité.
- **Code couleur** :
  - Rouge : taux de victoire `< 40 %`
  - Ambre : taux de victoire entre `40 %` et `60 %` inclus
  - Vert : taux de victoire `> 60 %`
- **Détail au clic** : cliquer une cellule affiche le détail complet (victoires/défaites/interruptions, IC 95 %, tours moyens, pertes moyennes par camp, tirs, tirs d’Alerte, mises en Alerte, mêlées).
