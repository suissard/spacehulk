# Banc d’analyse — Comparateur de puissance des monstruosités

Document de conception pour l’outil d’administration `/admin/duel`.

---

## 1. Objectif et périmètre

Le banc de duel est un **comparateur de puissance des monstruosités** : il mesure l’issue d’un **duel individuel en couloir droit** entre **un seul Ferrailleur** (dotation et armure personnalisables) et **une seule des 6 monstruosités** du catalogue (`spored`, `spored_grappler`, `spored_creeper`, `spored_creeper_veiled`, `spored_brute`, `mycelium_mother`), à plusieurs distances de départ.

Ce module est un **banc d’analyse autonome** : il ne modifie ni les règles du moteur, ni l’équilibrage des unités, ni l’IA du jeu normal (`src/game/salvagerAi.ts`). Tout ce qui est spécifique au duel vit dans son propre module (`src/game/sim/duel.ts` et `src/game/sim/duelMatrix.ts`).

### Pourquoi 1 Ferrailleur × distances plutôt qu’escouade × monstruosité
- **Duel d’individus (`1 vs 1`)** : opposer une escouade de 5 Ferrailleurs à 1 seul monstre sature les résultats à ~100 % de victoire partout ; un tableau qui ne discrimine rien ne mesure rien. Le face-à-face `1 vs 1` mesure la puissance intrinsèque de chaque monstruosité.
- **Distance comme second axe** : la distance décide de la nature du combat — à 1–2 cases c’est du corps à corps immédiat, à 6–12 cases c’est du tir et de l’Alerte sur une ligne de vue parfaitement dégagée. Croiser monstruosités et distances révèle quel monstre domine au contact et lequel domine à portée.

---

## 2. Géométrie du duel (`buildDuelMission`)

### Construction de l’arène
- **Couloir droit horizontal** de largeur utile **1 case** (`y = 1`), encadré de cloisons pleines (`TileType = 0`) sur les lignes `y = 0` et `y = 2`, et aux extrémités `x = 0` et `x = cols - 1`.
- Pour `K` assaillants (`1 ≤ K ≤ 5`, **défaut `1`**, et imposé à `1` dans l’interface `/admin/duel`) et une distance de départ `D` (`1 ≤ D ≤ 12`) :
  - Cases marchables (`TileType = 1`) : `x = 1 .. K + D`, `y = 1`.
  - Dimensions totales de la grille : `cols = K + D + 2`, `rows = 3`.
  - **Aucun sas** (`doors: []`, `wideDoors: []`), **aucune échelle**, **aucun point d’entrée** (`TileType = 5` absent, donc aucun renfort en cours de duel), **aucune case en feu**, **aucune Boîte Noire**.
  - L’arène est **étanche** : toutes les cases adjacentes hors de la ligne `y = 1, x ∈ [1, K + D]` sont des cloisons infranchissables, avec des **lignes de vue parfaitement dégagées** (aucun couvert).

### Placement et garantie de distance au tour 1
- **Ferrailleur** : en `1 vs 1` (`K = 1`), placé en `x_front = 1`, `y = 1`, orienté vers l’Est (`dir = 1`, face à l’ennemi). (Si `K > 1` via appel programmatique, les `K` unités sont placées en file indienne de `x = K` à `x = 1`.)
- **Monstruosité** : placée directement en `x_enemy = K + D`, `y = 1`, orientée vers l’Ouest (`dir = 3`, face au Ferrailleur), sans passer par un Écho (`initialBlips: []`).
- **Distance réelle** : la distance de Tchebychev (et de Manhattan) entre le Ferrailleur `(1, 1)` et la monstruosité `(1 + D, 1)` vaut exactement `D` au début du tour 1.
- **Condition de fin** : `winType: 'KILL_COUNT'`, `winTarget: 1` (victoire dès que la monstruosité est abattue ; défaite dès que le Ferrailleur est hors combat via `squadWiped`).

### Cas limites
- **Distance `D = 1` (au contact)** : `K = 1` ⇒ Ferrailleur en `x = 1`, monstruosité en `x = 2` (`cols = 4`). Les deux camps sont adjacents dès le premier tour : le corps à corps et le tir à bout portant sont immédiatement possibles.
- **Distance `D = 12` (longue portée)** : `K = 1` ⇒ Ferrailleur en `x = 1`, monstruosité en `x = 13` (`cols = 15`). La ligne de vue est parfaitement dégagée et le Ferrailleur passe en Alerte dès le tour 1.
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

## 5. Ce que le banc mesure — et ce qu’il ne mesure pas

Ce banc mesure **uniquement** un duel `1 vs 1` en couloir droit dégagé de largeur 1 case :
- **Ce qu’il mesure** :
  - le **taux de victoire** du Ferrailleur configuré contre chaque monstruosité, avec son intervalle de confiance ;
  - **qui meurt** (taux de perte du Ferrailleur vs taux de perte de la monstruosité) ;
  - **en combien de tours** le duel se conclut ;
  - **si le combat a basculé au corps à corps ou au tir** (nombre moyen de tirs, tirs d’Alerte, mises en Alerte, et assauts en mêlée).
- **Ce qu’il ne mesure pas** (hors périmètre, à ne jamais extrapoler comme taux de victoire en contrat) :
  - le **couvert** et les modificateurs de terrain (couloirs larges, angles, obstacles, cases en feu) ;
  - les **objectifs** de contrat (Boîte Noire, Purge, Survie, extraction) ;
  - les **sas fermés**, échelles et contournements tactiques ;
  - la **présence de plusieurs ennemis** simultanés, les échos de renfort ou les synergies d’escouade à 5 Ferrailleurs.

---

## 6. Tableau croisé et lecture statistique

- **En-tête** : l’unité Ferrailleur testée (nom libre, dotation, armure). Plusieurs configurations d’unité peuvent être enregistrées dans une liste pour comparer leurs résultats l’une après l’autre sans transformer le tableau en cube 3D.
- **Dimensions du tableau** :
  - **Lignes** : distances sélectionnées (sélection paramétrable parmi `1..12`, par défaut `2, 4, 6, 8`, ou jeu complet `1, 2, 3, 4, 6, 8, 10, 12`).
  - **Colonnes** : monstruosités sélectionnées (les `6` par défaut, ou `1` ciblée).
  - **Ligne de synthèse** : moyenne sur les distances affichées par monstruosité, pour classer rapidement la puissance globale des monstres face à l’unité testée.
- **Contenu de chaque cellule** :
  - Taux de victoire du Ferrailleur (%) + **intervalle de confiance de Wilson à 95 %** (`wilson(wins, n)`), indispensable lorsque `N` est faible ou le taux proche de `0 %` / `100 %`.
  - Tours moyens, qui meurt (pertes Ferrailleur / Monstruosité), et indicateur tir vs mêlée (tirs / mêlées).
- **Code couleur** :
  - Rouge : taux de victoire `< 40 %`
  - Ambre : taux de victoire entre `40 %` et `60 %` inclus
  - Vert : taux de victoire `> 60 %`
- **Détail au clic** : cliquer une cellule affiche le détail complet (victoires/défaites/interruptions, IC 95 %, tours moyens, pertes moyennes par camp, tirs, tirs d’Alerte, mises en Alerte, mêlées).
