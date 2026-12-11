# Missions `DEFEND` et `PURGE` multi-secteurs (Jalon 3b)

Ce document précise les règles, compteurs, contraintes topologiques de génération, choix d'extraction, comportements d'IA, rendu et décisions d'architecture pour les deux objectifs finalisés au jalon 3b : **`DEFEND`** (`HOLD_ZONE`) et **`PURGE_ROOM`** multi-secteurs (`1..3` `INFESTED_SECTOR`).

---

## 1. `DEFEND` — Tenir une `HOLD_ZONE` pendant `T_hold` tours consécutifs

### Séparation avec `SURVIVE_TURNS` (tutoriels)
- Le type historique **`SURVIVE_TURNS`** reste **strictement inchangé** (`state.turn > winTarget`) pour les missions tutoriels (`TUTORIAL_MISSIONS`) et les sauvegardes existantes qui s'y réfèrent.
- Les contrats procéduraux utilisent désormais **`DEFEND`** ([`src/game/types.ts`](../src/game/types.ts)), avec son propre libellé (*Défense de zone*) et son icône dédiée (`🏰` dans [`getObjectiveIcon`](../src/utils/uxHelpers.ts)).

### Zone tenue (`HOLD_ZONE`) et génération topologique
- **Gabarit (`HOLD_ZONE_TEMPLATES` dans [`src/game/generator/segments/library.ts`](../src/game/generator/segments/library.ts))** : salle praticable de **`3×3` à `4×4` cases** (`holdZoneTiles` sur `MissionDef` / `LevelBlueprint`).
- **Position et accès ([`src/game/generator/segments/assemble.ts`](../src/game/generator/segments/assemble.ts))** :
  - placée sur un **carrefour structurant central** de la grille macro (`2 <= degree <= 4`), distinct du déploiement (`deploy`) ;
  - munie de **2 à 4 accès comportant chacun une porte/sas effective** dans `board.doors` (vérifié explicitement par [`validateGeneratedMission`](../src/game/generator/validation.ts) et sans brèche ennemie à l'intérieur de la salle) ;
  - reliée à des **brèches ennemies proches** (sélectionnées par distance macro minimale depuis la salle tenue), garantissant une pression réelle de la Verdure pendant la défense tout en conservant les échos hors vue au tour 1.
- **Cible `T_hold` (`winTarget` / `profile.defendTarget`)** : `3` tours consécutifs aux paliers 1–2, `4` tours aux paliers 3–4, `5` tours au palier 5 ([`src/game/generator/difficulty.ts`](../src/game/generator/difficulty.ts)).

### Règle du compteur consécutif `T_hold` (`holdTurns`)
- Évaluée en fin de tour (`TURN_END` via [`updateDefendHoldState`](../src/game/victory/defendZone.ts) appelé dans [`src/game/engine.ts`](../src/game/engine.ts)) :
  - si **au moins un Ferrailleur vivant** se tient dans `holdZoneTiles` (`isHoldZoneOccupied`), `state.holdTurns` s'incrémente (`+1`) jusqu'à `winTarget` ;
  - si la zone est **vide** à la fin du tour et `holdTurns > 0`, **`holdTurns` repart strictement à `0`** (et un message `⚠️ Zone évacuée : compteur remis à zéro !` est journalisé). Rester hors zone ne fait jamais avancer le compteur et ne permet jamais de gagner.
- La règle [`defendZone`](../src/game/victory/defendZone.ts) déclenche ensuite le **cycle à 2 phases** dès que `holdTurns >= winTarget` :
  - `markObjectiveComplete` ([`src/game/victory/index.ts`](../src/game/victory/index.ts)) passe `state.objectiveComplete = true` (figeant `holdTurns`) ;
  - la mission exige ensuite le **repli vers la zone d'extraction** ([`getEffectiveExtractionZone`](../src/game/victory/extractAfterObjective.ts)) : sas d'entrée si `isExtractionAtEntry !== false`, ou `extractionZone` distante si `isExtractionAtEntry === false`.
- **Décision sur l'extraction `DEFEND`** : contrairement à `PURGE_ROOM`, `KILL_COUNT`, `ASSASSINATION` ou `SECURE`, un contrat `DEFEND` ne se gagne jamais sur place dans `HOLD_ZONE` — puisque la zone tenue est distincte de la zone d'extraction (sas ou `extractionZone`), l'escouade doit systématiquement rompre l'encerclement et rejoindre l'extraction une fois `T_hold` accompli (`extractAfterObjective`).

### Rendu permanent et lisibilité
- Dans [`src/render/drawBoard.ts`](../src/render/drawBoard.ts) (`drawHoldZoneOverlay`, exécuté après le brouillard tactique et compatible avec le mode épuré `cleanMode`) et [`src/components/Board.tsx`](../src/components/Board.tsx) :
  - sol de `HOLD_ZONE` teinté d'une trame ambre/acier en cache statique ;
  - périmètre entouré en permanence d'un liseré lumineux reflétant l'état instantané : **ambre** si aucun Ferrailleur n'est en zone (`T_hold` à l'arrêt / à risque de reset), **cyan** pendant la tenue active (`holdTurns/T_hold`), **émeraude** une fois l'objectif accompli (`Repli`);
  - badge supérieur persistant `ZONE X/T` (ou `ACCOMPLI — REPLI`) et légende dédiée dans `Board.tsx`.

### IA escouade (`salvagerAi`)
- Avant `objectiveComplete` ([`src/game/salvagerAi.ts`](../src/game/salvagerAi.ts)) :
  - les Ferrailleurs visent les **cases intérieures de `HOLD_ZONE` éloignées des seuils** tant que personne n'occupe durablement la salle ou pour sécuriser la tenue, en gardant les accès à portée de tir/vigilance et en ouvrant/refermant les sas tactiques ;
  - ils n'évacuent pas la zone prématurément avant `objectiveComplete`.
- Après `objectiveComplete` : `salvagerAi` bascule immédiatement sur `getEffectiveExtractionZone(state)` pour guider le repli.

---

## 2. `PURGE_ROOM` — Purge multi-secteurs (`1..3` `INFESTED_SECTOR`)

### Modèle de données et rétrocompatibilité `1` secteur
- Nouveau type `InfestedSectorSpec` (`id`, `label`, `center`, `tiles`) sur `MissionDef.infestedSectors` et `LevelBlueprint.objective.infestedSectors` ([`src/game/types.ts`](../src/game/types.ts), [`src/game/generator/blueprint.ts`](../src/game/generator/blueprint.ts)).
- État moteur **`GameState.purgedSectors?: string[]`** mémorisant les identifiants des secteurs effectivement touchés par le Chalumeau / arme thermique (`updatePurgedSectorsState` dans [`src/game/victory/purgeRoom.ts`](../src/game/victory/purgeRoom.ts)).
- **Rétrocompatibilité stricte** : [`getEffectiveInfestedSectors`](../src/game/victory/purgeRoom.ts) synthétise automatiquement un secteur unique (`id: 'sector-1'`, `label: 'Baie des Réacteurs'`) à partir des tuiles `3` dès que `mission.infestedSectors` est absent (tutoriel `tuto4`, mission `mission1`, anciennes sauvegardes). Une carte à `1` secteur se comporte donc exactement comme avant.

### Génération sur branches distinctes (`1..3` secteurs)
- **Nombre de secteurs selon le palier** ([`assemble.ts`](../src/game/generator/segments/assemble.ts)) :
  - palier 1 (Initiation) : **1 secteur** ;
  - palier 2 (Escarmouche) : **2 secteurs** ;
  - paliers 3 à 5 : **2 ou 3 secteurs** (`45 %` / `55 %`), avec `winTarget = infestedSectors.length`.
- **Séparation topologique** :
  - pour 2 ou 3 secteurs, l'assembleur privilégie des cellules appartenant à **des branches distinctes** de l'arbre couvrant (`branchOf.get(a) !== branchOf.get(b)`) ou, à défaut sur grille `3×2`/`4×2`, espacées d'au moins `2` cellules macro et **jamais adjacentes ni chevauchantes** (garanti également par [`validateGeneratedMission`](../src/game/generator/validation.ts)) ;
  - les tuiles de chaque secteur sont marquées en baie de réacteur (`tile = 3`) avec des libellés distincts (`Secteur Nord-Est`, `Secteur Sud-Ouest`, etc.).
- **Budget flamme (`ammo` du Chalumeau) et `PA_opt`** :
  - `TORCH_PURGER` dispose d'au moins `max(5, infestedSectors.length + 2)` munitions thermiques au départ (`startMission` dans [`src/game/engine.ts`](../src/game/engine.ts)) et le vivier reçoit `+2 × (nbSecteurs - 1)` créatures (`computeMissionCreaturePoolSpec` dans [`src/game/noise.ts`](../src/game/noise.ts)) ;
  - `computeMissionOptimalAp` ([`src/game/generator/validation.ts`](../src/game/generator/validation.ts)) calcule la tournée multi-secteurs par plus proche voisin (+ retour éventuel vers `extractionZone`) afin de garantir que la marge `PA_opt / PA_max <= 0,65` reste respectée.

### Condition de victoire et choix d'extraction
- Tant que [`areAllSectorsPurged`](../src/game/victory/purgeRoom.ts) est faux (`purgedSectors.length < infestedSectors.length`), purger un secteur enregistre son `id` dans `purgedSectors`, journalise la progression (`🔥 Secteur purgé : ... (k/N)`), mais **ne termine pas la partie** (`phase` reste `'SALVAGERS'`).
- **Décision sur l'extraction après le dernier secteur purgé** :
  - **`isExtractionAtEntry !== false` (contrats standard)** : **victoire immédiate** dès le dernier secteur purgé (`purgeRoom` -> `victory: true`). Ce choix préserve la continuité exacte avec l'historique du jeu sur `mission1`, `tuto4` et la matrice d'extraction du jalon 2 (où `isExtractionAtEntry = true` ne requiert de repli post-objectif que pour `BOX_RETRIEVAL` et `DEFEND`) ;
  - **`isExtractionAtEntry === false` (variante extraction distante / `?type=PURGE` ou `&extraction=distant`)** : le dernier secteur valide `markObjectiveComplete`, puis impose le **repli** vers `extractionZone` via `extractAfterObjective`.

### Rendu et IA escouade
- **Rendu (`drawInfestedSectorsOverlay` dans [`src/render/drawBoard.ts`](../src/render/drawBoard.ts))**, tracé après le brouillard tactique et en mode épuré :
  - secteurs non purgés : contour orange/rouge pulsant et écusson `🔥 S1`, `🔥 S2`, `🔥 S3` (badge numéroté en tête de secteur) ;
  - secteurs purgés : contour émeraude atténué et badge `✓ S1 PURGÉ`, permettant de distinguer à distance et d'un coup d'œil les secteurs restants.
- **IA escouade ([`src/game/salvagerAi.ts`](../src/game/salvagerAi.ts))** :
  - `getRemainingInfestedSectors` sélectionne en priorité le secteur non purgé le plus proche (distance de Manhattan / chemin) pour le `TORCH_PURGER` (`isTorch`) ;
  - `bestTorch` réserve les munitions thermiques nécessaires aux secteurs restants (`reserveNeeded = Math.max(0, remainingSectors.length)`) lorsqu'il évalue un tir purement combatif, et déclenche la purge dès qu'un secteur non purgé entre dans le gabarit de flamme ;
  - une fois tous les secteurs purgés (si `isExtractionAtEntry === false`), l'escouade se replie vers `extractionZone`.

---

## 3. Rotation, pondération et distribution sur 500 graines (`1..500`)

### Règle de rotation ([`src/game/generator/naming.ts`](../src/game/generator/naming.ts))
- **Ouverture `#1..#4`** : `#1 PURGE_ROOM`, `#2 KILL_COUNT`, `#3 BOX_RETRIEVAL`, `#4 DEFEND` (`SURVIVE_TURNS` remplacé par `DEFEND` en contrat normal).
- **Palier 1 (Initiation, `#1..#3`)** : `WIN_TYPE_WEIGHTS_BY_TIER[1]` met **`DEFEND: 0`**, **`ASSASSINATION: 0`** et **`SECURE: 0`** (seuls les 3 objectifs de base sont proposés au palier 1).
- **Paliers 2 à 5** : progression graduelle jusqu'au tirage uniforme (`1:1:1:1:1:1`) au palier 5 :

| Palier | Contrats | `PURGE_ROOM` | `KILL_COUNT` | `BOX_RETRIEVAL` | `DEFEND` | `ASSASSINATION` | `SECURE` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **1 — Initiation** | `#1..#3` | 1 | 1 | 1 | **0** | **0** | **0** |
| **2 — Escarmouche** | `#4..#8` | 2 | 2 | 2 | **1** | 1 | 1 |
| **3 — Incursion** | `#9..#18` | 3 | 3 | 3 | **2** | 2 | 2 |
| **4 — Assaut** | `#19..#34` | 4 | 4 | 4 | **3** | 3 | 3 |
| **5 — Cauchemar** | `#35+` | 1 | 1 | 1 | **1** | 1 | 1 |

### Distribution observée sur `1..500` (`buildProceduralMissionDetailed(1..500)`, `0` fallback)

| Palier | Total | `PURGE_ROOM` | `KILL_COUNT` | `BOX_RETRIEVAL` | `DEFEND` | `ASSASSINATION` | `SECURE` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1 — Initiation** (`1..3`) | 3 | 1 (33,3 %) | 1 (33,3 %) | 1 (33,3 %) | **0 (0,0 %)** | 0 (0,0 %) | 0 (0,0 %) |
| **2 — Escarmouche** (`4..8`) | 5 | 1 (20,0 %) | 0 (0,0 %) | 2 (40,0 %) | **1 (20,0 %)** | 1 (20,0 %) | 0 (0,0 %) |
| **3 — Incursion** (`9..18`) | 10 | 2 (20,0 %) | 2 (20,0 %) | 1 (10,0 %) | **0 (0,0 %)** | 2 (20,0 %) | 3 (30,0 %) |
| **4 — Assaut** (`19..34`) | 16 | 4 (25,0 %) | 5 (31,3 %) | 1 (6,3 %) | **1 (6,3 %)** | 3 (18,8 %) | 2 (12,5 %) |
| **5 — Cauchemar** (`35..500`) | 466 | 77 (16,5 %) | 85 (18,2 %) | 83 (17,8 %) | **75 (16,1 %)** | 78 (16,7 %) | 68 (14,6 %) |
| **Total `1..500`** | **500** | **85 (17,0 %)** | **93 (18,6 %)** | **88 (17,6 %)** | **77 (15,4 %)** | **84 (16,8 %)** | **73 (14,6 %)** |

- Répartition des secteurs `PURGE_ROOM` sur les 85 contrats tirés : **1 secteur = 1**, **2 secteurs = 38**, **3 secteurs = 46** (tous sur branches/zones disjointes et valides).
- Tous les types se situent entre **14,6 % et 18,6 %** sur `1..500`, avec **`0` fallback** et `PA_opt / PA_max <= 0,645` (plafond `0,650`).

| Type de contrat | Nombre (`1..500`) | Tentatives moy. | Tentatives max | `PA_opt / PA_max` moy. | `PA_opt / PA_max` max | Plafond |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `PURGE_ROOM` | 85 | 1,25 | 5 | 0,514 | 0,645 | ≤ 0,650 |
| `KILL_COUNT` | 93 | 1,04 | 2 | 0,000 | 0,000 | ≤ 0,650 |
| `BOX_RETRIEVAL` | 88 | 1,03 | 2 | 0,393 | 0,612 | ≤ 0,650 |
| `DEFEND` | 77 | 1,05 | 2 | 0,255 | 0,338 | ≤ 0,650 |
| `ASSASSINATION` | 84 | 1,07 | 3 | 0,218 | 0,350 | ≤ 0,650 |
| `SECURE` | 73 | 2,25 | 6 | 0,575 | 0,645 | ≤ 0,650 |

---

## 4. Sauvegardes, transverses et URLs de test

- **Sauvegardes ([`src/utils/savegame.ts`](../src/utils/savegame.ts))** : `holdTurns`, `purgedSectors`, `mission.holdZoneTiles` et `mission.infestedSectors` sont sérialisés, validés et réhydratés. Une sauvegarde antérieure dépourvue de ces champs se recharge sans erreur (`holdTurns = 0`, `purgedSectors = []`, secteur unique `PURGE_ROOM` synthétisé depuis les tuiles `3`, et `SURVIVE_TURNS` préservé tel quel).
- **Transverses** : `WIN_TYPE_LABELS` ([`src/game/sim/aggregate.ts`](../src/game/sim/aggregate.ts)), `getObjectiveIcon` ([`src/utils/uxHelpers.ts`](../src/utils/uxHelpers.ts)), éditeur de cartes ([`src/editor/mapEditor.ts`](../src/editor/mapEditor.ts), [`src/pages/admin/MapEditorPage.tsx`](../src/pages/admin/MapEditorPage.tsx)) et formulaire de simulation ([`src/pages/admin/simMapForm.ts`](../src/pages/admin/simMapForm.ts)) mis à jour pour `DEFEND`.
- **URLs ([`src/utils/gameUrlSeed.ts`](../src/utils/gameUrlSeed.ts))** : `?type=DEFEND` active un contrat `DEFEND` avec repli vers `extractionZone` distante par défaut (`defaultAtEntry: false`, surchargeable avec `&extraction=entry`), et `?type=PURGE` / `?type=PURGE_ROOM` sélectionnent les cartes multi-secteurs selon `level`.
