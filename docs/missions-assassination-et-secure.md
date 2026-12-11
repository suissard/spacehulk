# Missions `ASSASSINATION` et `SECURE` (Jalon 3a)

Ce document précise les règles, coûts, contraintes de génération, comportements d'IA, rendu et décisions d'architecture pour les deux types de mission ajoutés au jalon 3a (`ASSASSINATION` et `SECURE`).

---

## 1. Compatibilité ascendante des graines 1 à 50

- Les 50 cartes de référence figées dans [`src/game/__fixtures__/procgenBaseline50.ts`](../src/game/__fixtures__/procgenBaseline50.ts) restent **strictement identiques à l'octet près**.
- Dans [`src/game/generator/naming.ts`](../src/game/generator/naming.ts) (`chooseWinType`) et [`src/game/generator/segments/assemble.ts`](../src/game/generator/segments/assemble.ts) :
  - pour `seed <= 50` (et `missionNumber <= 50`), le tirage aléatoire reste restreint aux 4 types historiques (`PURGE_ROOM`, `KILL_COUNT`, `BOX_RETRIEVAL`, `SURVIVE_TURNS`) ;
  - pour `seed > 50`, le tirage porte sur les 6 types (`ALL_WIN_TYPES`, incluant `ASSASSINATION` et `SECURE`) ;
  - les deux nouveaux types restent sélectionnables à la demande sur n'importe quelle graine via `options.winType` (`generateSegmentMission({ seed, winType })`) ou via les paramètres d'URL (`?seed=…&type=ASSASSINATION` / `?seed=…&type=SECURE` dans [`src/utils/gameUrlSeed.ts`](../src/utils/gameUrlSeed.ts)).
- Sur le plan de la sérialisation de blueprint ([`src/game/generator/blueprint.ts`](../src/game/generator/blueprint.ts)), `boss` et `bossRoomTiles` ne sont attachés qu'aux contrats qui en définissent, afin de conserver inchangés tous les hashs des contrats existants.

---

## 2. `ASSASSINATION` — Cible Alpha en `BOSS_ROOM`

### Règles et suivi d'entité
- **`GameState.bossId`** ([`src/game/types.ts`](../src/game/types.ts)) : identifiant unique de l'unité Boss pré-placée au démarrage (`startMission` dans [`src/game/engine.ts`](../src/game/engine.ts)). Ce suivi explicite empêche toute confusion avec un Écho spore révélé aléatoirement ou une deuxième `mycelium_mother` apparue plus tard.
- **`MissionDef.boss`** (`MissionBossSpec`) et **`MissionDef.bossRoomTiles`** : spécifient le preset (`'mycelium_mother' | 'spored_brute'`), la case de départ, l'orientation, l'escorte éventuelle et l'empreinte des cases de la salle du Boss.
- Si `presetId === 'mycelium_mother'`, `startMission` active immédiatement `motherDeployed = true` et [`computeMissionCreaturePoolSpec`](../src/game/noise.ts) retire le slot additionnel de Mère du vivier tout en ajoutant `+2` créatures au vivier nominal.
- **`EndRule` [`assassination`](../src/game/victory/assassination.ts)** (`isBossDefeated`) : évalue `KILL`, `MOVE` et `TORCH`. Tant que `state.bossId` est en vie, la mission ne peut pas être gagnée (même si l'escorte ou une autre unité lourde meurt).

### Génération et placement déterministe (`BOSS_ROOM`)
- Un tronçon `BOSS_ROOM` dédié issu de `BOSS_ROOM_TEMPLATES` ([`src/game/generator/segments/library.ts`](../src/game/generator/segments/library.ts)) offre au moins `4×4` cases praticables (surface ≥ 16 cases).
- La salle est choisie parmi les cellules feuilles les plus éloignées du déploiement (à une distance BFS respectant `minSpawnDistance`).
- Le Boss est déterminé par la graine (`profile.tier >= 3` → 65 % `mycelium_mother` / 35 % `spored_brute`, sinon 35 % / 65 %) et centré dans `BOSS_ROOM`, avec une escorte déterministe de 0 à 2 unités (`spored` / `spored_creeper`) selon le palier.
- Les Échos initiaux sont écartés de la zone du Boss pour éviter les collisions au démarrage, tout en respectant les symétries `flipX`/`flipY` appliquées au plateau final.

### Cycle objectif → extraction
- Comme pour `PURGE_ROOM`, `KILL_COUNT` et `SURVIVE_TURNS` :
  - **Par défaut (`isExtractionAtEntry !== false`)** : l'élimination du Boss entraîne une **victoire immédiate**.
  - **Extraction distante (`isExtractionAtEntry === false`)** : à la mort du Boss, `markObjectiveComplete` ([`src/game/victory/index.ts`](../src/game/victory/index.ts)) passe `objectiveComplete = true` (alerte HUD et pastille dédiée), puis la victoire est validée lorsqu'un Ferrailleur vivant rejoint `extractionZone` (`extractAfterObjective`).

### IA et rendu
- **IA escouade ([`src/game/salvagerAi.ts`](../src/game/salvagerAi.ts))** : `pickPrimary` et `goalFor` ciblent `state.bossId` en priorité (même hors ligne de vue initiale) en visant une case à portée de tir (`<= 2` cases) du Boss ; `sporedValue` applique un multiplicateur `2.5×` sur `bossId`.
- **Rendu ([`src/render/drawUnits.ts`](../src/render/drawUnits.ts), [`src/render/drawBoard.ts`](../src/render/drawBoard.ts), [`src/components/EnemyInfoCard.tsx`](../src/components/EnemyInfoCard.tsx))** :
  - sol de `BOSS_ROOM` teinté (`#241118` / `#1d0d13`) avec filigrane `ANTRE ALPHA` ;
  - gabarit du Boss agrandi (`scaleBoost = 1.18`), auréolé d'un halo carmin et encadré de crochets d'angle dorés + écusson `✦` par `drawBossIndicator` (lisible également en mode épuré) ;
  - fiche d'inspection `EnemyInfoCard` badgée `CIBLE`.

---

## 3. `SECURE` — Scellement définitif des brèches

### Coûts, action `SEAL_SPAWN` et bruit
- **Coût en PA** : `RULES.salvagerCosts.sealSpawn = 2` PA ([`src/game/rules.ts`](../src/game/rules.ts)), cohérent avec la soudure de sas (`weldDoor = 2` PA) face à l'ouverture de sas (`1` PA).
- **Émission de bruit** : `NOISE_EMISSIONS.sealSpawn = 10` ([`src/game/noise.ts`](../src/game/noise.ts)).
- **Validation ([`src/game/actions.ts`](../src/game/actions.ts)) et helpers ([`src/game/board.ts`](../src/game/board.ts))** :
  - le Ferrailleur doit être sur la case de brèche ou adjacent (`isEntryInSealRange`, distance de Manhattan ≤ 1 sans sas fermé bloquant, y compris en diagonale si au moins un coin intermédiaire est dégagé) ;
  - la brèche ne doit pas être déjà scellée (`!isEntrySealed`) ni occupée par un Sporulé ou un Écho actif ;
  - les PA disponibles (+ PC dépensables) doivent être `>= 2`.
  - Chaque refus retourne un libellé français explicite affiché dans le journal moteur / l'info-bulle de survol (jamais de clic muet).
- **État (`GameState.sealedEntries`)** : tableau de coordonnées `{ x, y }` conservé à la sauvegarde.

### Effet moteur réel sur les renforts
- Dans [`src/game/ai.ts`](../src/game/ai.ts) :
  - l'étape `REINFORCE` filtre `state.entryPoints` via `!isEntrySealed(current, p.x, p.y)` et n'émet aucun Écho sur une brèche scellée (si toutes les brèches sont scellées, aucun renfort n'entre en jeu) ;
  - l'étape `BLIPS` ignore les Échos en réserve dont la brèche est scellée (`isEntrySealed(current, entry.x, entry.y)`), même s'ils avaient été mis en file d'attente au tour précédent.

### Génération, cible `M_seal` et cycle de victoire
- [`src/game/generator/segments/assemble.ts`](../src/game/generator/segments/assemble.ts) place **3 à 5 brèches actives** réparties entre feuilles accessibles et salles de transit (`buildSecureBreachRoom` dans [`carve.ts`](../src/game/generator/segments/carve.ts)), garantissant qu'elles sont toutes joignables en BFS depuis le déploiement sans être confinées à un unique cul-de-sac.
- **Cible `M_seal` (`winTarget`)** : égale à `spawnTiles.length - 1` dès que 4 ou 5 brèches sont présentes, ou `spawnTiles.length` pour 3 brèches (`M_seal <= nombre de brèches générées`). Le vivier reçoit `+4` créatures dans `computeMissionCreaturePoolSpec`.
- **`EndRule` [`secureSpawns`](../src/game/victory/secureSpawns.ts)** : déclenche la victoire sur `SEAL_SPAWN` dès que `(state.sealedEntries?.length ?? 0) >= state.mission.winTarget` (ou marque `objectiveComplete = true` si `isExtractionAtEntry === false`, suivi de `extractAfterObjective`).

### IA escouade, contrôles et rendu
- **IA escouade ([`src/game/salvagerAi.ts`](../src/game/salvagerAi.ts))** : sélectionne la brèche non scellée atteignable en `goalFor`, déclenche `{ type: 'SEAL_SPAWN', entryPos }` dès qu'elle est à portée (`<= 1` sans ennemi dessus) et exclut les brèches scellées de `threatDirection`.
- **Contrôles ([`Board.tsx`](../src/components/Board.tsx), [`MobileControls.tsx`](../src/components/MobileControls.tsx), [`useKeyboard.ts`](../src/hooks/useKeyboard.ts), [`uxHelpers.ts`](../src/utils/uxHelpers.ts))** :
  - pastille interactive `🔒 2 PA` sur les brèches à portée ;
  - bouton contextuel `🔒 Sceller` et raccourci clavier `K` ;
  - compteur HUD `Brèches scellées : X/M_seal` et info-carte au survol d'une brèche expliquant son statut (scellée, scellable à 2 PA, ou motif de refus exact).
- **Rendu ([`src/render/entryInfestation.ts`](../src/render/entryInfestation.ts), [`src/render/drawBoard.ts`](../src/render/drawBoard.ts))** : une brèche scellée remplace l'aura verte et les yeux tapis dans l'ombre par une barricade d'acier soudée en croix avec loquet central bleu-acier (`drawSealedEntryVisual`), redessinée par-dessus le brouillard tactique pour rester distincte en mode normal comme en mode épuré.

---

## 4. Sauvegardes et statistiques transverses

- **Sauvegardes ([`src/utils/savegame.ts`](../src/utils/savegame.ts))** : `bossId`, `mission.bossRoomTiles` et `sealedEntries` sont validés et réhydratés. Les sauvegardes antérieures sans ces champs se rechargent sans erreur (`bossId` absent / `sealedEntries` vide traités comme absents/vides par les règles et helpers).
- **Transverses** : `WIN_TYPE_LABELS` ([`aggregate.ts`](../src/game/sim/aggregate.ts), [`ExperimentResultsPanel.tsx`](../src/pages/admin/ExperimentResultsPanel.tsx)), `getObjectiveIcon` ([`MissionsPage.tsx`](../src/pages/MissionsPage.tsx)), sélecteurs d'outils admin ([`simMapForm.ts`](../src/pages/admin/simMapForm.ts), [`MapEditorPage.tsx`](../src/pages/admin/MapEditorPage.tsx)) mis à jour exhaustivement pour `ASSASSINATION` (`🎯` / *Assassinat*) et `SECURE` (`🔒` / *Sécurisation*).
