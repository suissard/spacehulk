# Architecture `LevelBlueprint`, `GameLevelAdapter` et Extraction Duale (Jalon 2)

- **Branche** : `feat/procgen-jalon-2`
- **Modules principaux** : [blueprint.ts](file:///home/admini/spacehulk/src/game/generator/blueprint.ts), [adapter.ts](file:///home/admini/spacehulk/src/game/generator/adapter.ts), [assemble.ts](file:///home/admini/spacehulk/src/game/generator/segments/assemble.ts), [validation.ts](file:///home/admini/spacehulk/src/game/generator/validation.ts)

---

## 1. Modèle intermédiaire `LevelBlueprint`

[`LevelBlueprint`](file:///home/admini/spacehulk/src/game/generator/blueprint.ts#L59-L90) est un objet purement JSON-sérialisable produit par [`generateSegmentMap`](file:///home/admini/spacehulk/src/game/generator/segments/assemble.ts#L168-L216) avant toute traduction vers le moteur :

| Champ | Type | Rôle |
| :--- | :--- | :--- |
| `version` | `1` | Version de schéma du blueprint |
| `seed`, `level`, `cols`, `rows` | `number` | Paramètres de génération et dimensions |
| `tiles` | `TileType[][]` | Grille de tuiles (`0` cloison/vide, `1` coursive/salle, `3` baie spéciale, `4` `ENTRY`, `5` brèche `SPAWN`) |
| `doorEdges` | `BlueprintDoorEdge[]` | Arêtes de sas (`SINGLE` ou `WIDE`) indexées par `getEdgeKey` |
| `entry` | `{ tiles, salvagers }` | Zone `ENTRY` dimensionnée pour 5 Ferrailleurs (`{ x, y, dir }`) |
| `extraction` | `{ isExtractionAtEntry, tiles }` | Zone `EXTRACTION` confondue avec `ENTRY` (`true`) ou salle distante (`false`) |
| `spawns` | `Point[]` | Brèches d'accès ennemies (`5`) |
| `initialBlips` | `Point[]` | Échos initiaux placés hors LoS au tour 1 |
| `rewards` | `BlueprintReward[]` | Butin optionnel (`1..3`) avec `detourTiles` mesuré par rapport au chemin critique |
| `objective` | `{ winType, winTarget, maxTurns, blackBoxPos, purgeRoomCenter, controlRoomTiles }` | Métadonnées d'objectif |
| `tier`, `difficultyBudget`, `balance` | — | Courbe d'équilibrage et paramètres de mission |
| `title`, `shortObj`, `desc`, `myceliumMother`, `layout` | — | Textes, boss et tracé des tronçons `7×7` |

### Hachage déterministe `hashBlueprint`
[`hashBlueprint`](file:///home/admini/spacehulk/src/game/generator/blueprint.ts#L96-L101) applique deux passes FNV-1a 32 bits sur la sérialisation JSON canonique du blueprint complet (`16` caractères hexadécimaux), garantissant qu'un aller-retour `JSON.parse(JSON.stringify(bp))` ou deux générations d'une même `(seed, winType, isExtractionAtEntry)` produisent exactement la même empreinte.

---

## 2. Dualité topologique : murs sur tuiles vs sas sur arêtes

Comme relevé dans l'[audit](file:///home/admini/spacehulk/docs/procgen-audit.md#L14-L32), le moteur sépare strictement :
1. **Cloisons et vide (`tiles[y][x] === 0`)** : portés par les tuiles, infranchissables et opaques à la ligne de vue.
2. **Sas étanches (`doorEdges`)** : portés par des **arêtes** entre deux cases orthogonales `(x1, y1)` et `(x2, y2)`, indexées par la clé canonique [`getEdgeKey`](file:///home/admini/spacehulk/src/game/board.ts#L22-L25) (`"minX,minY|maxX,maxY"`).
   - `SINGLE` : une arête unique (`edge`).
   - `WIDE` : deux arêtes jumelles synchronisées (`edge` + `twinEdge`, `key` + `twinKey` via `getWideDoorTwinEdge`).

Les gabarits existants (`ROOM_TEMPLATES`, `PURGE_ROOM_TEMPLATES`, `BLACK_BOX_ROOM_TEMPLATES`, `SEGMENT_LIBRARY`, `buildCorridor`, `buildRoom`, `buildBreach`, `buildDeploy`) restent la source architecturale unique de `buildCandidate`, préservant intégralement la variété des tronçons `7×7`.

---

## 3. Adaptateur `GameLevelAdapter`

[`GameLevelAdapter.toMissionDef`](file:///home/admini/spacehulk/src/game/generator/adapter.ts#L31-L85) (`adaptBlueprintToMissionDef`) traduit `LevelBlueprint → MissionDef` :
- `doorEdges` est ventilé en `doors` (`SINGLE`) et `wideDoors` (`WIDE`) dans l'ordre exact d'assemblage.
- `entry.salvagers` alimente `MissionDef.salvagers`.
- `extraction` alimente `extractionZone` et `isExtractionAtEntry` :
  - lorsque `isExtractionAtEntry === true` et `winType !== 'BOX_RETRIEVAL'`, `extractionZone` et `isExtractionAtEntry` restent omis pour préserver à l'identique les structures historiques ;
  - lorsque `isExtractionAtEntry === false`, `extractionZone` contient la salle d'extraction distante (`3×3`, disjointe de `ENTRY`) et `isExtractionAtEntry: false` est posé explicitement.
- `creaturePool` est calculé via `computeMissionCreaturePoolSpec`.
- `rewards` reste isolé sur le sous-flux `rng.fork(0x52455744)` sans altérer `MissionDef.loot` par défaut (`includeRewardsAsLoot = false`), afin de ne pas modifier le placement dynamique `generateMissionLoot` des contrats existants.

---

## 4. Extraction duale (`isExtractionAtEntry: false`)

1. **Génération** : lorsque `isExtractionAtEntry === false`, `buildCandidate` réserve une macro-cellule dédiée `extractionCell` (hors `deploy`, `breaches` et `objective`, en privilégiant `macroDist >= 2` et un trajet triangulaire maximal avec `objective`) et la creuse via `EXTRACTION_ROOM_TEMPLATE` (`3×3` cases praticables).
2. **Règles de victoire** :
   - [`getEffectiveExtractionZone` / `isInExtractionZone`](file:///home/admini/spacehulk/src/game/victory/boxRetrieval.ts#L12-L44) : si `isExtractionAtEntry === false`, vérifie exclusivement `mission.extractionZone` (jamais `grid[y][x] === 4`) ; sinon, vérifie `mission.extractionZone` avec repli sur `grid[y][x] === 4` pour les anciennes sauvegardes.
   - [`boxRetrieval`](file:///home/admini/spacehulk/src/game/victory/boxRetrieval.ts#L47-L63) applique ce contrôle pour `BOX_RETRIEVAL`.
   - [`evaluateEndConditions`](file:///home/admini/spacehulk/src/game/victory/index.ts#L59-L70) et [`extractAfterObjective`](file:///home/admini/spacehulk/src/game/victory/extractAfterObjective.ts) gèrent la transition `IN_PROGRESS → objectiveComplete → EXTRACTED` pour `PURGE_ROOM`, `KILL_COUNT` et `SURVIVE_TURNS` lorsque `isExtractionAtEntry === false`.
3. **IA escouade ([salvagerAi.ts](file:///home/admini/spacehulk/src/game/salvagerAi.ts))** :
   - `extDist`, `goalFor`, `pickPrimary`, `isSprinter` et `relayCandidate` utilisent `getEffectiveExtractionZone` / `isInExtractionZone` et visent la zone d'extraction distante une fois la Boîte Noire portée ou `objectiveComplete === true`.
4. **Rendu & Légende** :
   - [drawBoard.ts](file:///home/admini/spacehulk/src/render/drawBoard.ts) distingue visuellement la zone d'extraction distante (tuiles `#0b2c2a`, losange émeraude, contour animé et libellé `ZONE D'EXTRACTION` / `DÉPOSER LA BALISE` / `REPLI EXTRACTION`) et étiquette la baie `4` `DÉPLOIEMENT`.
   - [Board.tsx](file:///home/admini/spacehulk/src/components/Board.tsx) affiche une légende discrète (`Déploiement`, `Zone d'extraction`, `Balise B-09`) uniquement quand `isExtractionAtEntry === false`.

---

## 5. Validation statique (`PA_opt`, détours `REWARD`) et réparation locale

1. **Calcul exact de `PA_opt`** :
   - [`computeOptimalApToTargets`](file:///home/admini/spacehulk/src/game/movePreview.ts#L708-L768) réutilise `exploreSalvagerGraph` (Dijkstra à seaux sur `(x, y, dir)` avec les coûts exacts de `actions.ts` : pas `1 PA`, recul `2 PA`, pivot `1 PA`, ouverture de sas `1 PA`, échelle `1 PA`).
   - [`computeMissionOptimalAp`](file:///home/admini/spacehulk/src/game/generator/validation.ts#L101-L197) somme `PA(ENTRY → Objectif) + PA_action_objectif + PA(Objectif → EXTRACTION)` en conservant ouverts sur le second trajet les sas ouverts à l'aller.
   - **Critère** : `PA_opt <= 0.65 × PA_max_mission`, où `PA_max_mission = RULES.salvagerAp × effectiveMaxTurns`.
   - **Marge / approximation documentée** :
     - Pour `PURGE_ROOM`, le trajet vise directement une tuile `3` (`+ 2 PA` de tir `TORCH`) plutôt qu'une case de ligne de vue en amont — borne supérieure conservatrice de `1..3 PA`.
     - `PA_max_mission` est calculé pour un **unique** coureur sans dépenser aucun Point de Commandement (marge conservatrice supplémentaire) ; pour `SURVIVE_TURNS` à extraction distante (`maxTurns === null`), la durée nominale retenue est `max(20, winTarget + 14)` tours car `winTarget` est la durée de tenue avant repli.
2. **Détour des récompenses (`REWARD`)** :
   - [`computeCriticalPathDetours`](file:///home/admini/spacehulk/src/game/generator/blueprint.ts#L172-L221) calcule le surcoût BFS de chaque case par rapport au trajet critique. Chaque `REWARD` doit respecter `[4..12]` cases (`REWARD_DETOUR_BOUNDS`).
3. **Réparation locale (`repairBlueprint`)** :
   - [`repairBlueprint`](file:///home/admini/spacehulk/src/game/generator/validation.ts#L957-L989) tente jusqu'à `MAX_LOCAL_REPAIRS = 3` corrections déterministes avant rejet :
     1. ajout d'un sas manquant sur une sortie de déploiement (`4 → non-4`) ;
     2. ajout d'un sas coupe-ligne sur une ligne droite `> 8` cases ;
     3. déplacement d'une brèche `5` trop proche de `ENTRY` (`< minSpawnDistance` ou adjacente à `4`) vers une impasse / paroi périphérique distante ;
     4. relocalisation d'un Écho initial trop proche ou visible au tour 1 ;
     5. relocalisation ou ajout d'un `REWARD` dans la fenêtre de détour `[4..12]`.

---

## 6. Stratégie de rétrocompatibilité

- **Contrats existants (`1..50` et campagne)** : `isExtractionAtEntry` vaut `true` par défaut, `rewards` utilise un flux isolé `rng.fork(0x52455744)` sans toucher à la géométrie ni à `MissionDef.loot`, et les échecs topologiques structurels (`topologie trop linéaire`) restent rejetés sans altérer l'ordre des tentatives : les 50 cartes de référence sont **strictement identiques** bit pour bit.
- **Sauvegardes (`savegame.ts`)** : les sauvegardes v2..v4 sans `extractionZone` ni `isExtractionAtEntry` se rechargent sans erreur (`boxRetrieval` retombe sur `grid[y][x] === 4`) ; les sauvegardes à extraction distante conservent `extractionZone`, `isExtractionAtEntry: false` et `objectiveComplete`.
- **Accès URL (`/jeu?seed=...`)** : inactif quand le paramètre `seed` est absent ([gameUrlSeed.ts](file:///home/admini/spacehulk/src/utils/gameUrlSeed.ts)).
