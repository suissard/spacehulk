# Audit de mapping ProcGen — Terra Nullius (Jalon 0)

- **Dépôt** : `/home/admini/spacehulk` (Terra Nullius — Salvage Tactique · 2300)
- **Référence** : [cahier-des-charges-procgen.md](file:///home/admini/spacehulk/docs/cahier-des-charges-procgen.md)
- **Branche** : `feat/procgen-jalon-0-1` (base `main` = `4c71d1c` + versement du cahier des charges `e0ad51b`)
- **Date** : 2026-12-11

> **Constat d'ouverture :** Le cahier des charges a manifestement été rédigé pour un projet générique sans inspection préalable de ce dépôt. Plusieurs briques qu'il demande d'introduire existent **déjà** en production (PRNG déterministe, générateur procédural par tronçons, moteur découplé du rendu, simulateur *headless* IA contre IA), tandis que d'autres hypothèses du document contredisent l'architecture réelle (notamment sur la topologie de la grille, les sas sur arêtes et les objectifs avancés).

---

## 1. Représentation de la carte et chargement d'un niveau

### 1.1. Grille de tuiles et convention de murs
- **Format de grille** : matrice `TileType[][]` (`rows × cols`) définie dans [types.ts](file:///home/admini/spacehulk/src/game/types.ts#L6) et instanciée par [`buildBoardFromMission`](file:///home/admini/spacehulk/src/game/board.ts#L723-L796).
- **Codes de tuiles (`TileType = 0 | 1 | 3 | 4 | 5`)** :
  - `0` : cloison / vide (mur **sur tuile**, infranchissable, opaque à la ligne de vue).
  - `1` : coursive ou baie praticable.
  - `3` : salle d'objectif spéciale (Baie des Réacteurs pour `PURGE_ROOM`, Baie d'Objectif pour `REACH_EXIT` dans les tutoriels).
  - `4` : baie de déploiement **et** zone d'extraction (`BOX_RETRIEVAL`).
  - `5` : brèche d'accès ennemie (`entryPoints` extraits dans [`buildBoardFromMission`](file:///home/admini/spacehulk/src/game/board.ts#L775-L779)).
- **Sections et échelles** :
  - [`computeSections`](file:///home/admini/spacehulk/src/game/board.ts#L223-L321) découpe les tuiles praticables en sections logiques (`GameState.sections: number[][]`, `-1` pour `0`) bornées par les sas (salles `>= 2×2`, couloirs droits plafonnés à `MAX_CORRIDOR_SECTION = 6`, coudes, carrefours). Sert au ciblage de zone (Chalumeau Purgeur, Décharge CEM de section).
  - `MissionDef.ladders` / `GameState.ladders: LadderLink[]` relient deux cases orthogonales à distance quelconque (changement de niveau).
- **Effets de plateau temporaires** : `fireTiles: Record<string, boolean>` (flammes persistantes jusqu'à la fin de la phase `SPORED`) et `barrierTiles: Record<string, boolean>` (Barrière CEM, 1 tour).

### 1.2. Portes / sas étanches (sur arêtes)
- Contrairement aux murs (sur tuiles), les sas sont définis **sur des arêtes** entre deux cases orthogonales `(x1, y1)` et `(x2, y2)`, indexés par clé canonique [`getEdgeKey`](file:///home/admini/spacehulk/src/game/board.ts#L22-L25) (`"minX,minY|maxX,maxY"`).
- Structure [`Door`](file:///home/admini/spacehulk/src/game/types.ts#L13-L32) :
  - `open: boolean`, `destroyed?: boolean`, `welded?: boolean`, `hp?: number`, `maxHp?: number` (`RULES.door.baseHp = 30`, `weldBonusHp = 30`).
  - `pair?: string` : les sas larges de 2 cases (`MissionDef.wideDoors`) créent deux arêtes jumelles synchronisées par [`setDoorState`](file:///home/admini/spacehulk/src/game/board.ts#L113-L123).
- Les portes sont déjà ouvrables/fermables (`1 PA`), soudables (`2 PA`, `WELD_DOOR`), cisaillables/enfonçables au corps-à-corps (`attackDoor` : `17 %` au d100 ou automatique à la Scie de Brèche ; dégâts d100 sur porte soudée), destructibles à distance (`fireDoorAt` via le résolveur d100) et brisables par certains ennemis (`canBreakDoors`, ex. Souche Noueuse).

### 1.3. Zones de déploiement et d'extraction
- **Déploiement** : cases de type `4` et liste ordonnée `MissionDef.salvagers: MissionSalvagerSpawn[]` (`{ x, y, dir }`, 5 emplacements par défaut, baie `2×3` dans [`buildDeploy`](file:///home/admini/spacehulk/src/game/generator/segments/carve.ts#L372-L401)).
- **Extraction** : `MissionDef.extractionZone?: Point[]` est renseigné pour `BOX_RETRIEVAL` comme la liste des tuiles `4`, **mais** [`boxRetrieval`](file:///home/admini/spacehulk/src/game/victory/boxRetrieval.ts#L4-L14) vérifie exclusivement `state.grid[u.y][u.x] === 4` (`EXTRACTION_TILE`). Il n'existe aujourd'hui **aucune** tuile ni logique d'extraction séparée du point d'entrée (`isExtractionAtEntry = false` n'est pas supporté).

### 1.4. Points d'apparition ennemis (`initialBlips` et brèches `5`)
- **Échos initiaux** (`MissionDef.initialBlips: Point[]`) : instanciés dans [`startMission`](file:///home/admini/spacehulk/src/game/engine.ts#L363-L375) en tirant leur taille cachée (`1..maxBlipSize`) depuis la pioche mélangée `blipDeck` ([`RULES.blipDeck`](file:///home/admini/spacehulk/src/game/rules.ts#L69) : `9×1, 4×2, 9×3`).
- **Renforts par brèches** (`GameState.entryPoints`, tuiles `5`) : gérés à l'étape `'REINFORCE'` de [`stepAiTurn`](file:///home/admini/spacehulk/src/game/ai.ts#L906-L994). Le flux dépend de :
  - l'équilibrage du contrat (`MissionBalanceConfig` : `reinforcePerTurn`, `reinforceRampTurn`, `maxActiveSpored`, `maxBlipSize`),
  - la jauge de bruit (`noise ∈ [0, 100]`) et la courbe en cloche [`computeSpawnProbability`](file:///home/admini/spacehulk/src/game/noise.ts#L157-L170),
  - le vivier fini de la carte (`creaturePool: CreaturePoolState`, construit par [`buildCreaturePoolForMission`](file:///home/admini/spacehulk/src/game/noise.ts#L255-L267)),
  - le verrouillage de proximité : si un Ferrailleur vivant est à distance de Tchebychev `<= RULES.entryLockDistance` (`6`), le renfort entre en réserve avec `availableTurn = turn + 1` (et reste bloqué si la brèche est occupée, en feu ou en ligne de vue).

### 1.5. Objets ramassables (`blackBoxPos` et `loot`)
- **Objet de contrat** : `MissionDef.blackBoxPos: Point | null` (Boîte Noire B-09 pour `BOX_RETRIEVAL`). Ramassage automatique au passage sur la case ([`applyPaidStepOutcome`](file:///home/admini/spacehulk/src/game/engine.ts#L554-L560)), transfert à un équipier devant (`GIVE_ITEM`), chute au sol au décès du porteur ([`killSalvager`](file:///home/admini/spacehulk/src/game/combat.ts#L253)).
- **Butin optionnel** : `GameState.loot?: LootItem[]` (`SAMPLE`, `RELIC`, `CAPACITOR` avec rareté `BASIC | RARE | EPIC | LEGENDARY` dans [lootCatalog.ts](file:///home/admini/spacehulk/src/game/lootCatalog.ts) et [resources.ts](file:///home/admini/spacehulk/src/game/resources.ts)).
  - Généré de manière déterministe dans [`generateMissionLoot`](file:///home/admini/spacehulk/src/game/loot.ts#L63-L136) via `createRng(mixSeed(baseSeed, matchSeed ^ 0x4c4f4f54))` sur des tuiles `1` (ou `3` hors `REACH_EXIT`) à distance BFS `>= 3` des Ferrailleurs et espacées d'au moins 3 cases (repli 1).
  - Ramassé manuellement via l'action `PICKUP_LOOT` (`1 PA`, sur la case ou case adjacente libre via [`collectLootAction`](file:///home/admini/spacehulk/src/game/loot.ts#L243-L326)) et converti en crédits/ressources uniquement en cas de victoire avec porteur survivant ([`getExtractedLoot`](file:///home/admini/spacehulk/src/game/loot.ts#L332-L352)).

### 1.6. Générateur existant et chemin de chargement d'un niveau
- Le dépôt possède **déjà** un générateur procédural complet dans `src/game/generator/` :
  - [difficulty.ts](file:///home/admini/spacehulk/src/game/generator/difficulty.ts) : 5 paliers (`Initiation`, `Escarmouche`, `Incursion`, `Assaut`, `Cauchemar`), budget monotone borné `[18..100]`, bornes géométriques (`MAP_BOUNDS`, `CORRIDOR_BOUNDS`).
  - [segments/assemble.ts](file:///home/admini/spacehulk/src/game/generator/segments/assemble.ts) : assemblage sur grille de macro-cellules `7×7` (`SEGMENT_SIZE = 7`) via arbre couvrant (Prim) + boucles tactiques (`extraLoops`), découpage de lignes droites `> 8`, placement d'objectif, brèches en impasses, `initialBlips` hors ligne de vue au tour 1, miroirs aléatoires.
  - [validation.ts](file:///home/admini/spacehulk/src/game/generator/validation.ts) : `validateGeneratedMission` (bornes, zone de déploiement protégée par sas, connectivité BFS à 100 %, distances minimales `minSpawnDistance`, absence de moignons de 1 case, bornes de portes, cohérence d'objectif) avec jusqu'à `MAX_GEN_ATTEMPTS = 40` tentatives et repli sur [`buildGuaranteedFallbackMission`](file:///home/admini/spacehulk/src/game/generator/fallback.ts).
- **Chemin de chargement** :
  1. Campagne : [`getMissionByIndex`](file:///home/admini/spacehulk/src/game/missions.ts#L30-L32) → [`getProceduralMission`](file:///home/admini/spacehulk/src/game/missions.ts#L20-L27) → [`buildProceduralMission`](file:///home/admini/spacehulk/src/game/generator/index.ts#L52-L57) → `MissionDef`.
  2. Tutoriels : `TUTORIAL_MISSIONS` dans [tutorial.ts](file:///home/admini/spacehulk/src/game/tutorial.ts).
  3. Simulation / Éditeur : [`resolveMap`](file:///home/admini/spacehulk/src/game/sim/jobs.ts#L141-L147) (source `'campaign' | 'segments' | 'mission'`).
  4. Initialisation partie : [`launchMission`](file:///home/admini/spacehulk/src/hooks/useGameSession.ts#L231-L311) dispatche `{ type: 'START_MISSION', ... }` → [`storeReducer`](file:///home/admini/spacehulk/src/hooks/gameStore.ts#L132-L216) → [`applyGameAction`](file:///home/admini/spacehulk/src/game/engine.ts#L1642-L1648) → [`startMission`](file:///home/admini/spacehulk/src/game/engine.ts#L253-L380).
  5. Sauvegarde : [`serializeGame` / `parseSavedSession`](file:///home/admini/spacehulk/src/utils/savegame.ts#L63-L188) stocke `GameState` (y compris `mission` et `rngState`) dans `localStorage` (`SAVE_KEY = 'terranullius_save_v2'`, `SAVE_VERSION = 4`) avec migration ascendante v2→v4.

---

## 2. Moteur de règles et de combat

| Mécanique | Fichiers & symboles principaux | Détails d'implémentation vérifiés |
| :--- | :--- | :--- |
| **Pathfinding joueur & prévisualisation** | [movePreview.ts](file:///home/admini/spacehulk/src/game/movePreview.ts) (`exploreSalvagerGraph`, `planSalvagerMove`, `computeSalvagerReachableTiles`), [pathfinding.ts](file:///home/admini/spacehulk/src/game/pathfinding.ts) (`canPassBetween`, `canStepTo`, `canSalvagerTransitTo`, `getSalvagerMoveOptions`) | Dijkstra à file à seaux sur `(x, y, dir)` avec coûts exacts de rotation (`1 PA`), pas avant/diag (`1 PA`), recul (`2 PA`, interdit si agrippé), ouverture de sas en transit (`1 PA`), traversée d'alliés `LIGHT`/`MEDIUM` (`canSalvagerCrossAlly`), échelles (`1 PA`). |
| **Pathfinding IA ennemie** | [aiPlanning.ts](file:///home/admini/spacehulk/src/game/aiPlanning.ts) (`computeSalvagerDistanceField`, `computeSporedReach`, `computeBlipReach`, `planSpored`, `planBlipMove`) | Champ de distance multi-sources par file à seaux (`8` directions + échelles, sas fermé `+1 PA`) ; DP sur `(x, y, dir, ap)` intégrant le pivot gratuit de 90° après un pas, l'exposition Overwatch, le feu et le bris de sas (`BREAK_DOOR`). |
| **Pathfinding IA escouade (bots)** | [salvagerAi.ts](file:///home/admini/spacehulk/src/game/salvagerAi.ts) (`distanceField`, `planPath` avec `MinHeap`) | Recherche de plus court chemin sur `(x, y, dir)` pondérée par le danger (`threats.sporedTiles`, `threats.blipTiles`), l'occupation temporaire d'alliés et les cases en feu. |
| **BFS d'analyse statique** | [gridAnalysis.ts](file:///home/admini/spacehulk/src/game/generator/gridAnalysis.ts) (`computeBfsDistances`) | BFS 4-directionnel à travers toutes les tuiles non nulles (utilisé pour la validation et le placement du butin). |
| **Lignes de vue (LoS)** | [pathfinding.ts](file:///home/admini/spacehulk/src/game/pathfinding.ts#L110-L281) (`isInFrontArc`, `getUnitLosOcclusion`, `hasLineOfSight`, `getSquadVisibleTileKeys`, `canSeeDoor`) | Arc frontal de 90° ; traversée **DDA rationnelle exacte** sans dérive flottante ; règle des coins (minimum des 2 cases latérales) ; occlusion cumulée (`RULES.lineOfSight.threshold = 2` : unité standard `1`, armures `HEAVY`/`SUPER_HEAVY` et `spored_brute`/`mycelium_mother` `2`) ; feu, barrières CEM et sas fermés opaques ; échelles toujours en vue. |
| **Points d'Action (PA) & PC** | [rules.ts](file:///home/admini/spacehulk/src/game/rules.ts), [armors.ts](file:///home/admini/spacehulk/src/game/armors.ts) (`getSalvagerMaxAp`), [actions.ts](file:///home/admini/spacehulk/src/game/actions.ts) (`getActionCost`, `checkSalvagerAction`), [engine.ts](file:///home/admini/spacehulk/src/game/engine.ts#L425-L481) (`payAction`, `spendCommandPoint`), [ai.ts](file:///home/admini/spacehulk/src/game/ai.ts#L465-L600) (`computeTurnCommandPoints`) | Budgets par armure (`LIGHT = 5`, `MEDIUM = 4`, `HEAVY = 4`, `SUPER_HEAVY = 3`) ; activation séquentielle `FRESH → ACTIVE → DONE` ; PC déterministes par tour (`alive + cpPerTurnBonus + cpBonus`, plafonnés à `12`). |
| **Overwatch (État d'Alerte)** | [engine.ts](file:///home/admini/spacehulk/src/game/engine.ts#L828-L840) (`salvagerOverwatch`), [aiPlanning.ts](file:///home/admini/spacehulk/src/game/aiPlanning.ts#L868-L874) (`canOverwatchShoot`), [ai.ts](file:///home/admini/spacehulk/src/game/ai.ts#L437-L462,L801-L903) (`getEligibleOverwatchSalvagers`, `afterSporedAction`, étape 0 de `stepAiTurn`) | Coût `2 PA`, clôt l'activation ; portée `weaponOverwatchRange` (défaut `12`, bornée par `sporeVeilRange`) ; déclenchement à chaque action d'un Sporulé en vue, résolution par `fireRiveterAt(..., true, { rng })` avec enrayement éventuel et fenêtre `UNJAM` en PC. |
| **Résolution tirs & corps-à-corps** | [combat.ts](file:///home/admini/spacehulk/src/game/combat.ts) (`fireRiveterAt`, `fireTorchAt`, `resolveCloseAssault`, `resolveCemSurge`, `attackDoor`, `fireDoorAt`, `explodeAutocannon`), [d100/resolver.ts](file:///home/admini/spacehulk/src/game/d100/resolver.ts) (`getHitPreview`, `resolveAttack`), [d100/adapter.ts](file:///home/admini/spacehulk/src/game/d100/adapter.ts), [d100/cover.ts](file:///home/admini/spacehulk/src/game/d100/cover.ts) (`computeCover`) | Pipeline d100 unifié : calcul de couvert géométrique par DDA (`NONE = 0`, `PARTIAL = -5`, `FULL = -12`), seuils `[5..95]` et critiques, jets de dégâts bruts continus, pénétration/RD/absorption/intégrité/résistances de type, drainage énergétique, statuts (`BLEED`, `BURN`, `SEVERE_BURN`, `STUN`, `SERVO_LOCK`, `KNOCKBACK`), effets spéciaux d'arme (`CHAIN`, `PIERCE`, `REPEL`, `BLAST`). |

---

## 3. Couplage moteur / rendu

**Verdict : le moteur et la simulation sont déjà intégralement découplés du rendu, de l'audio, de React et du DOM.**

- **Architecture pure du moteur** : [`applyGameAction`](file:///home/admini/spacehulk/src/game/engine.ts#L1642-L1648) et [`applyAiStep`](file:///home/admini/spacehulk/src/game/engine.ts#L1651-L1653) sont des reducers purs `(GameState, Action) → { state, sounds, toast, fx, events }`. Les effets visuels (`FxEvent[]`), sons (`SoundId[]`) et événements analytiques (`GameEvent[]`) sont produits sous forme de **valeurs sérialisables sans horodatage** (`GameState` ne contient ni timer réel ni callback UI), puis consommés en aval par [gameStore.ts](file:///home/admini/spacehulk/src/hooks/gameStore.ts) (`pushFxEvents(..., act.now, ...)`), [useGameSession.ts](file:///home/admini/spacehulk/src/hooks/useGameSession.ts) et `src/render/`.
- **`runMatch.ts` ne contourne aucune dépendance DOM** : [`runMatch`](file:///home/admini/spacehulk/src/game/sim/runMatch.ts#L235-L237) et [`createMatchStepper`](file:///home/admini/spacehulk/src/game/sim/runMatch.ts#L333-L385) appellent directement `createInitialState`, `applyGameAction`, `applyAiStep`, `playSalvagerTurn` et `playSporedPhase`. Le fichier `vite.config.ts` configure d'ailleurs `test.environment: 'node'` ([vite.config.ts](file:///home/admini/spacehulk/vite.config.ts#L187)) et un Web Worker dédié ([simWorker.ts](file:///home/admini/spacehulk/src/workers/simWorker.ts)) exécute les lots de simulation sans accès DOM.
- **Vérification des imports de `src/game/`** :
  - **Zéro import** vers `src/render/`, `src/audio/`, `src/components/`, `src/hooks/`, `src/pages/`, `src/storage/`, `src/utils/`, `src/router/`, `src/pwa/`, `react`, `react-dom`, `tone` ou `pocketbase` dans tout `src/game/` (hors tests UI comme `veterans.test.ts`).
  - **Point de vigilance technique (non bloquant pour le navigateur/Vitest, critique pour un futur CLI Node brut)** :
    - [src/game/catalog/bodies.ts](file:///home/admini/spacehulk/src/game/catalog/bodies.ts#L1-L8) importe 8 fichiers `../../paint/units/*.svg?raw`.
    - [src/game/catalog/equipment.ts](file:///home/admini/spacehulk/src/game/catalog/equipment.ts#L1-L36) importe 36 fichiers `../../paint/units/*.svg?raw` et `./assets/*.svg?raw`.
    - Ces chaînes SVG brutes n'entraînent aucune dépendance DOM/Canvas/window, mais utilisent le suffixe de requête Vite `?raw` : pour exécuter un futur outil CLI (`bake-seeds`, Jalon 5) directement sous Node.js sans Vite/esbuild, il faudra soit bundler le CLI avec `esbuild` (comme `build:hooks`), soit charger/stubber `?raw`, soit isoler les métadonnées SVG hors des modules importés par la simulation.
  - **Autres imports hors `src/game/` dans `src/game/`** (tous purs, sans DOM) :
    - [src/game/engine.ts](file:///home/admini/spacehulk/src/game/engine.ts#L73) → `../domain/naming` (`sanitizeSalvagerName`).
    - [src/game/shop.ts](file:///home/admini/spacehulk/src/game/shop.ts#L5-L10) → `../domain/paintPalette` et `../domain/progression` (`shop.ts` n'est pas importé par la simulation).

---

## 4. Sources d'aléatoire dans les règles et la simulation

### 4.1. PRNG déterministe déjà en place
- [src/game/rng.ts](file:///home/admini/spacehulk/src/game/rng.ts) implémente déjà un PRNG portable **Mulberry32** (`createRng`, `SeededRng`, `createRngStream`, `seedRngState`) avec mélange SplitMix32/Murmur3 (`mixSeed`, `deriveSeed`) et empreinte FNV-1a (`hashString`, `hashMission`).
- [`withGameRng`](file:///home/admini/spacehulk/src/game/engine.ts#L1606-L1635) crée un flux déterministe `createRngStream(state.rngState)` à chaque appel de `applyGameAction` / `applyAiStep`, injecte `{ rng: stream.next }` via `EngineDeps` et réenregistre l'état final dans `GameState.rngState`.
- Les tirages secondaires sont déjà isolés par sous-graines pour préserver l'indépendance du flux de dés :
  - Butin : [`generateMissionLoot`](file:///home/admini/spacehulk/src/game/loot.ts#L108-L123) (`0x4c4f4f54` et `0x52415245`).
  - Compositions ennemies : [`rollEnemyPresetId`](file:///home/admini/spacehulk/src/game/enemyRoster.ts#L47-L56) (`ROSTER_SALT = 0x5e0f_ba11`, basé sur `state.enemySeed`).
  - Effets visuels cosmétiques : [`emitSporedKillFx`](file:///home/admini/spacehulk/src/game/combat.ts#L137-L148), [`emitSporedSplashFx`](file:///home/admini/spacehulk/src/game/combat.ts#L173-L183), [`createCosmeticBurstRng`](file:///home/admini/spacehulk/src/game/combat.ts#L349-L359).

### 4.2. Inventaire exhaustif des appels `Math.random`, `performance.now`, `Date.now`, `crypto` et `Map`/`Set`

| Fichier | Ligne(s) | Appel / Construction | Chemin d'exécution & statut |
| :--- | :--- | :--- | :--- |
| [src/game/engine.ts](file:///home/admini/spacehulk/src/game/engine.ts#L275) | 275 | `const rng = deps.rng ?? Math.random;` (`startMission`) | Fallback si appelé directement sans `deps.rng`. **Contourné** par `applyGameAction` (`withGameRng` injecte `stream.next`). |
| [src/game/engine.ts](file:///home/admini/spacehulk/src/game/engine.ts#L575) | 575 | `deps.rng ?? Math.random` (`applyPaidStepOutcome`) | Fallback si appelé sans `deps.rng`. **Contourné** par `applyGameAction`. |
| [src/game/combat.ts](file:///home/admini/spacehulk/src/game/combat.ts#L555) | 555 | `const rng = deps.rng ?? Math.random;` (`attackDoor`) | Fallback. **Contourné** par `applyGameAction`. |
| [src/game/combat.ts](file:///home/admini/spacehulk/src/game/combat.ts#L640) | 640 | `const rng = deps.rng ?? Math.random;` (`fireDoorAt`) | Fallback. **Contourné** par `applyGameAction`. |
| [src/game/combat.ts](file:///home/admini/spacehulk/src/game/combat.ts#L846) | 846 | `rng: () => number = Math.random` (`resolveSalvagerFireStep`) | Fallback. **Contourné** par `applyGameAction`. |
| [src/game/combat.ts](file:///home/admini/spacehulk/src/game/combat.ts#L1056) | 1056 | `const rng = deps.rng ?? Math.random;` (`explodeAutocannon`) | Fallback. **Contourné** par `applyGameAction` / `applyAiStep`. |
| [src/game/combat.ts](file:///home/admini/spacehulk/src/game/combat.ts#L1388) | 1388 | `const rng = deps.rng ?? Math.random;` (`fireRiveterAt`) | Fallback. **Contourné** par `applyGameAction` / `applyAiStep`. |
| [src/game/combat.ts](file:///home/admini/spacehulk/src/game/combat.ts#L1597) | 1597 | `const rng = deps.rng ?? Math.random;` (`fireTorchAt`) | Fallback. **Contourné** par `applyGameAction`. |
| [src/game/combat.ts](file:///home/admini/spacehulk/src/game/combat.ts#L1746) | 1746 | `const rng = deps.rng ?? Math.random;` (`resolveCloseAssault`) | Fallback. **Contourné** par `applyGameAction` / `applyAiStep`. |
| [src/game/combat.ts](file:///home/admini/spacehulk/src/game/combat.ts#L1944) | 1944 | `const rng = deps.rng ?? Math.random;` (`resolveCemSurge`) | Fallback. **Contourné** par `applyGameAction`. |
| [src/game/ai.ts](file:///home/admini/spacehulk/src/game/ai.ts#L194) | 194 | `rng: () => number = Math.random` (`resolveSporedFireStep`) | Fallback. **Contourné** par `applyAiStep`. |
| [src/game/ai.ts](file:///home/admini/spacehulk/src/game/ai.ts#L755) | 755 | `const rng = deps.rng ?? Math.random;` (`stepAiTurn`) | Fallback. **Contourné** par `applyAiStep`. |
| [src/game/sim/duelModifiers.ts](file:///home/admini/spacehulk/src/game/sim/duelModifiers.ts#L350) | 350 | `Math.random().toString(36).slice(2, 6)` (`instantiateModifierPreset`) | **Appel direct non injectable** dans `src/game/sim/` (utilisé pour générer l'ID côté UI de duel, non invoqué par `runMatch`). **À rendre injectable** en Jalon 1 (`rng = Math.random`). |
| [src/game/squad.ts](file:///home/admini/spacehulk/src/game/squad.ts#L582) | 582 | `rng: () => number = Math.random` (`generateRandomSquadLoadout`) | Déjà injectable ; utilisé uniquement par l'UI (`SquadPage.tsx:324`) et les tests. |
| [src/game/sim/calibration.ts](file:///home/admini/spacehulk/src/game/sim/calibration.ts#L259) | 259 | `const now = options.now ?? (() => performance.now());` | Mesure de temps d'exécution uniquement (injectable, sans incidence sur les règles ni `MatchResult`). |
| [src/economy/rules.ts](file:///home/admini/spacehulk/src/economy/rules.ts#L503) | 503 | `nowMs: number = Date.now()` | Règles d'économie serveur, hors simulation. |
| [src/hooks/useGameSession.ts](file:///home/admini/spacehulk/src/hooks/useGameSession.ts#L61-L63,L216,L306) | 61, 63, 216, 306 | `crypto.getRandomValues`, `Math.random`, `Date.now` | Graine aléatoire de nouvelle partie et horodatage UI, hors simulation. |
| `Map` / `Set` dans `src/game/` | — | `salvagerAi.ts`, `aiPlanning.ts`, `combat.ts`, `board.ts`, `runMatch.ts`, `enemyProfile.ts`, `missions.ts` | En JS (ES2015+), `Map` et `Set` itèrent strictement dans l'ordre d'insertion. Toutes les insertions suivent des boucles déterministes (`y`, `x`, tableaux fixes) ou sont explicitement triées (`adjacentSpored`, `doorKeys.sort()`, `getEligibleOverwatchSalvagers`, `drawCreaturesFromPool`). Aucune source de divergence détectée. |

---

## 5. Système d'objectifs existants (`WinType`) vs Cahier des Charges

Le type [`WinType`](file:///home/admini/spacehulk/src/game/types.ts#L267-L272) définit actuellement **5 identifiants**, évalués par [`END_RULES`](file:///home/admini/spacehulk/src/game/victory/index.ts#L21-L30) :
- `PURGE_ROOM` ([purgeRoom.ts](file:///home/admini/spacehulk/src/game/victory/purgeRoom.ts)) — procédural + tuto4
- `KILL_COUNT` ([killCount.ts](file:///home/admini/spacehulk/src/game/victory/killCount.ts)) — procédural + tuto2/3
- `BOX_RETRIEVAL` ([boxRetrieval.ts](file:///home/admini/spacehulk/src/game/victory/boxRetrieval.ts)) — procédural
- `SURVIVE_TURNS` ([surviveTurns.ts](file:///home/admini/spacehulk/src/game/victory/surviveTurns.ts)) — procédural
- `REACH_EXIT` ([reachZone.ts](file:///home/admini/spacehulk/src/game/victory/reachZone.ts)) — tutoriels `tuto1` et `tuto5` uniquement (exclu du générateur)

### Comparatif détaillé avec les 6 missions du cahier des charges

| Objectif CdC | Équivalent actuel | État réel | Écarts techniques & fichiers à toucher pour l'ajouter / l'aligner |
| :--- | :--- | :--- | :--- |
| **`ELIMINATION`** | `KILL_COUNT` (`killCount.ts`) | **Existant (variante sans extraction)** | Remporte la victoire immédiatement dès `state.kills >= winTarget` (pas de phase d'extraction finale). Si le cycle `OBJECTIVE_COMPLETE → EXTRACTED` du CdC est imposé, il faudrait suivre un drapeau d'objectif rempli et exiger le repli sur `EXTRACTION` ; sinon, l'existant couvre déjà le cœur du contrat (avec `4..6` brèches et `winTarget` progressif dans `difficulty.ts`). |
| **`RETRIEVAL`** | `BOX_RETRIEVAL` (`boxRetrieval.ts`) | **Partiel (extraction = entrée uniquement)** | La logique ramassage (`blackBoxPos`) + transfert (`GIVE_ITEM`) + retour (`EXTRACTION_TILE = 4`) existe. En revanche, `isExtractionAtEntry = false` (salle d'extraction distante distincte de `ENTRY`) n'existe pas : `boxRetrieval.ts` teste `grid[u.y][u.x] === 4` (confondu avec le déploiement). Toucher : `TileType` (ou `GameState.extractionZone`), `boxRetrieval.ts`, `salvagerAi.ts` (`goalFor`), rendu plateau (`drawBoard.ts`), générateur (`assemble.ts`, `validation.ts`). |
| **`PURGE`** | `PURGE_ROOM` (`purgeRoom.ts`) | **Partiel (1 seule salle, pas d'extraction)** | La mécanique de feu existe (`fireTiles`, `TORCH_PURGER`, `THERMAL_LANCE`, événement `TORCH`), **mais** `PURGE_ROOM` ne gère qu'**une seule** Baie des Réacteurs (`3`) et donne la victoire instantanément au premier jet de flammes sans extraction. Le CdC exige **1 à 3 secteurs distincts** (`INFESTED_SECTOR`) répartis sur différentes branches, puis extraction. Toucher : `GameState` (`infestedSectors` / `purgedSectors`), `purgeRoom.ts`, `salvagerAi.ts` (multi-cibles), générateur + validation + rendu. |
| **`DEFEND`** | `SURVIVE_TURNS` (`surviveTurns.ts`) | **Partiel (survie globale sans `HOLD_ZONE`)** | `SURVIVE_TURNS` compte simplement `state.turn > winTarget` n'importe où sur la carte. Il n'existe **aucune** salle centrale `HOLD_ZONE` (`3×3` ou `4×4` avec 2–4 accès à portes), ni mécanisme d'activation, ni compteur de tours consécutifs (`T_hold`) avec au moins 1 Ferrailleur dans la zone, ni extraction finale. Toucher : `types.ts`, `engine.ts`/`ai.ts` (incrément/reset en `TURN_END`), `victory/defendZone.ts`, `salvagerAi.ts` (`goalFor` vers `HOLD_ZONE` au lieu de `null`), générateur + rendu. |
| **`ASSASSINATION`** | *(Aucun)* | **Absent** | Les ennemis lourds/Alpha existent (`mycelium_mother`, `spored_brute`), mais aujourd'hui le Mycète-Mère apparaît aléatoirement via un Écho de valeur 3 (`mission.myceliumMother`). Il n'existe **aucune** `BOSS_ROOM`, aucun pré-placement de Boss au démarrage (`startMission`), aucun suivi d'entité Boss (`bossId` dans `GameState`), ni `WinType` / `EndRule`, ni ciblage IA `salvagerAi.ts` vers le Boss. |
| **`SECURE`** | *(Aucun)* | **Totalement absent** | **Aucune** mécanique de scellement/cloisonnement de point d'apparition (`SPAWN`, tuile `5`) n'existe. Aujourd'hui un Ferrailleur peut seulement retarder un renfort de 1 tour à `<= 6` cases (`entryLockDistance`). Ajouter `SECURE` exige : une nouvelle action (`SEAL_SPAWN`), son coût en PA, la validation dans `actions.ts`, l'état `sealedEntries` dans `GameState`, le filtrage dans `ai.ts` (`REINFORCE`), le rendu des brèches scellées, le guidage `salvagerAi.ts`, la génération de brèches accessibles à l'escouade (plus seulement en impasses reculées), et une nouvelle `EndRule`. |

### Points transverses à toucher lors de l'ajout d'un `WinType`
Un ajout dans `WinType` impose de mettre à jour au minimum :
1. [src/game/types.ts](file:///home/admini/spacehulk/src/game/types.ts#L267) (`WinType`, `MissionDef`, `GameState`) et [src/utils/savegame.ts](file:///home/admini/spacehulk/src/utils/savegame.ts) (hydratation rétrocompatible).
2. [src/game/victory/index.ts](file:///home/admini/spacehulk/src/game/victory/index.ts) + nouvelle `EndRule`.
3. [src/game/engine.ts](file:///home/admini/spacehulk/src/game/engine.ts) & [src/game/actions.ts](file:///home/admini/spacehulk/src/game/actions.ts) (si nouvelle action ou état de zone/phase d'extraction).
4. [src/game/salvagerAi.ts](file:///home/admini/spacehulk/src/game/salvagerAi.ts#L350) (`goalFor`, `pickPrimary`, comportement contextuel).
5. [src/game/noise.ts](file:///home/admini/spacehulk/src/game/noise.ts#L205) (`computeMissionCreaturePoolSpec`).
6. [src/game/generator/](file:///home/admini/spacehulk/src/game/generator/naming.ts) (`chooseWinType`, `makeMissionTitle`, `assemble.ts`, `validation.ts`, `difficulty.ts`).
7. Exhaustivités UI/Stats : `WIN_TYPE_LABELS` dans [src/game/sim/aggregate.ts](file:///home/admini/spacehulk/src/game/sim/aggregate.ts#L129) et `getObjectiveIcon` dans [src/pages/MissionsPage.tsx](file:///home/admini/spacehulk/src/pages/MissionsPage.tsx#L38).

---

## 6. Écarts et plan

### 6.1. Passation en revue des exigences du cahier des charges

| Exigence du cahier des charges | État réel | Preuve / Détail | Taille du chantier |
| :--- | :--- | :--- | :--- |
| **§1.1 Rétrocompatibilité niveaux & sauvegardes** | **Déjà satisfait** | [savegame.ts](file:///home/admini/spacehulk/src/utils/savegame.ts) (migration v2→v4), `MissionDef` conservé. À maintenir lors des jalons suivants. | **S** (vigilance continue) |
| **§1.2 / §3 PRNG déterministe portable (`IRng`), sous-flux par hachage** | **Déjà satisfait** | [rng.ts](file:///home/admini/spacehulk/src/game/rng.ts) (`createRng`, `mixSeed`, `createRngStream`, `hashString`, `hashMission`), [engine.ts](file:///home/admini/spacehulk/src/game/engine.ts#L1606) (`withGameRng`), [loot.ts](file:///home/admini/spacehulk/src/game/loot.ts#L108), [enemyRoster.ts](file:///home/admini/spacehulk/src/game/enemyRoster.ts#L54). Seul `duelModifiers.ts:350` avait un `Math.random` non injectable (traité au Jalon 1). | **S** (Jalon 1) |
| **§2 / §4 Modèle intermédiaire `LevelBlueprint` + `GameLevelAdapter`** | **Partiel (autre approche en place)** | Le générateur existant ([segments/assemble.ts](file:///home/admini/spacehulk/src/game/generator/segments/assemble.ts)) assemble des `PlacedSegment` directement en `MissionDef` sans `LevelBlueprint` topologique générique ni `GameLevelAdapter` séparé. | **M** |
| **§4.1 `ENTRY`, `SPAWN`, `DOOR`, `REWARD`** | **Déjà satisfait (hors `EXTRACTION` distincte)** | Tuiles `4` (`ENTRY`), `5` (`SPAWN`), `Door`/`wideDoors`, `loot.ts` (`REWARD` placés hors chemin critique ? *Partiel* : aujourd'hui placement aléatoire BFS `>= 3`, sans garantie d'être en impasse/détour de `4..12` cases). | **S–M** |
| **§4.1 `EXTRACTION` duale (`isExtractionAtEntry` true/false)** | **Absent** | Aujourd'hui extraction = tuiles `4` (`boxRetrieval.ts`). Pas de zone d'extraction distante ni de phase d'extraction générique après objectif. | **M** |
| **§4.2 Contraintes géométriques (`3×3..5×5`, boucles, `D_safe`, couloirs `3..9`)** | **Déjà satisfait (adapté au jeu)** | `difficulty.ts` (`extraLoops >= 1`, `minSpawnDistance = 8..11`), `CORRIDOR_BOUNDS.MAX_UNBROKEN_STRAIGHT = 8`, salles `3×3` à `5×5` dans `library.ts`. | **S** (ajustements mineurs) |
| **§4.3 Les 6 types de missions & cycle `OBJECTIVE_COMPLETE → EXTRACTED`** | **Partiel / Lacunes majeures** | `KILL_COUNT` (ok sans extraction), `BOX_RETRIEVAL` (ok si `isExtractionAtEntry=true`), `PURGE_ROOM` (1 salle au lieu de 1–3 secteurs), `SURVIVE_TURNS` (sans `HOLD_ZONE`), `ASSASSINATION` (absent), `SECURE` (absent), cycle extraction générique (absent). | **L** (multi-fichiers règles + IA + rendu + gen) |
| **§5 Validation statique (`PA_opt <= 0.65 * PA_max`, détour récompenses, réparation locale)** | **Partiel** | [validation.ts](file:///home/admini/spacehulk/src/game/generator/validation.ts) vérifie connectivité BFS 100 %, `minSpawnDistance`, LoS tour 1, géométrie et objectif. **Manquent** : le calcul de budget `PA_opt` avec coûts réels (`planSalvagerMove` / `movePreview.ts`), le contrôle de détour des récompenses (`4..12` cases) et la réparation locale (`<= 3` corrections) avant rejet. | **M** |
| **§6.1 Simulation *headless* sur les vraies règles** | **Déjà satisfait** | [runMatch.ts](file:///home/admini/spacehulk/src/game/sim/runMatch.ts) exécute directement `applyGameAction` + `applyAiStep` sans DOM ni rendu. | **S** (tests Jalon 1) |
| **§6.2 IA Ennemie + Bot Escouade heuristique** | **Déjà satisfait (pour les 4 objectifs actuels)** | `ai.ts` + `aiPlanning.ts` (ennemis) et `salvagerAi.ts` (escouade : tir, Overwatch, fermeture de porte, objectif, escorte). À étendre pour `DEFEND`, `ASSASSINATION`, `SECURE`, multi-`PURGE`, extraction post-objectif et **prise de risque `REWARD` dans ~50 % des simulations** (actuellement le bot ne ramasse jamais le `loot` optionnel !). | **M** (extensions ciblées) |
| **§6.3 Score de dangerosité `D` & filtrage faisabilité** | **Absent** | `sim/aggregate.ts` calcule taux de victoire/pertes/tours (avec Wilson), mais pas la formule `D ∈ [0, 100]` à poids externalisés ni le rejet `W < 0.15` / `(W > 0.98 && L < 0.05)`. | **S** |
| **§7 `SeedCatalog`, `balanceHash`, `MissionSelector`** | **Absent** | Aujourd'hui `getProceduralMission(n)` génère à la volée pour la graine `n` (`1..N`) sans catalogue de difficulté classée ni `balanceHash` des catalogues d100/armes/règles. | **M** |
| **§8 CLI de baking parallélisé (`bake-seeds`)** | **Absent** | Seul un Web Worker navigateur existe (`src/workers/simWorker.ts`). Aucun script CLI multi-thread Node (`worker_threads`) et attention aux imports `.svg?raw` de `catalog/`. | **M** |

### 6.2. Points où le cahier des charges se trompe sur l'existant
Pour éviter tout travail redondant ou destructeur, les jalons 2 à 5 doivent corriger les postulats suivants du cahier des charges :
1. **« Phase 0 / Jalon 1 : Introduire un PRNG déterministe `IRng` »** : faux, [src/game/rng.ts](file:///home/admini/spacehulk/src/game/rng.ts) (`createRng`, `SeededRng`, `createRngStream`, `mixSeed`) existe déjà et irrigue déjà `engine.ts`, `combat.ts`, `ai.ts`, `loot.ts` et `generator/`. Il ne faut **pas** le réécrire ni dupliquer une interface `IRng` parallèle.
2. **« §6.1 : Instancier avec un NullRenderer / NullAudio ou extraire les règles hors de la vue »** : faux, le moteur est déjà un reducer fonctionnel pur totalement indépendant du rendu et de l'audio (aucune interface `NullRenderer` à créer).
3. **« §4.2 : Respecter les conventions de blocage (murs sur tuiles vs murs sur arêtes) »** : le jeu utilise **les deux simultanément** (murs = tuiles `0`, portes/sas = arêtes indexées par `getEdgeKey`). Le futur `LevelBlueprint` doit modéliser explicitement cette dualité.
4. **« §4.3 : Purger / Flammes lié à la mécanique feu du jeu, sinon l'implémenter »** : la mécanique feu (`fireTiles`, `TORCH_PURGER`, `THERMAL_LANCE`, `PURGE_ROOM`) existe déjà — ce qui manque est l'aspect multi-secteurs et l'extraction finale.
5. **« §2 : Nouveau module `procgen/` à brancher sur le jeu existant »** : le jeu a déjà `src/game/generator/` et `src/game/sim/`. Créer un second générateur déconnecté casserait la cohérence avec `MapEditorPage`, `SimulationPage`, `ExperimentPage` et `MissionsPage` : il faut faire évoluer `src/game/generator/` et `src/game/sim/` en place (ou sous-modules clairs) en gardant `getProceduralMission(n)` et les sauvegardes rétrocompatibles.
6. **« §8 : CLI Node exécutant directement les sources »** : `catalog/bodies.ts` et `catalog/equipment.ts` importent des `.svg?raw` (convention Vite) — le futur CLI devra passer par un bundle `esbuild` ou un loader `.svg?raw`.

### 6.3. Découpage recommandé pour les jalons 2 à 5

- **Jalon 2 — `LevelBlueprint`, `GameLevelAdapter` et extraction duale** :
  - Introduire `LevelBlueprint` (avec tuiles, arêtes de sas simples/larges, `ENTRY`, `EXTRACTION` distincte ou confondue via `isExtractionAtEntry`, `SPAWN`, `REWARD` en détour).
  - Construire l'adaptateur `LevelBlueprint → MissionDef` (en réutilisant les tronçons/gabarits de `src/game/generator/` pour préserver la richesse architecturale actuelle) + support dans `reachZone`/`boxRetrieval`/rendu d'une tuile ou zone `EXTRACTION` distincte sans casser les cartes existantes.
- **Jalon 3 — Extension des 6 missions, validation `PA_opt` et réparation locale** :
  - Implémenter les mécaniques manquantes dans le moteur/IA/UI : phase générique `OBJECTIVE_COMPLETE → EXTRACTED`, `ASSASSINATION` (`BOSS_ROOM` + spawn Boss déterministe), `DEFEND` (`HOLD_ZONE` + compteur `T_hold`), `PURGE` multi-secteurs, `SECURE` (action `SEAL_SPAWN` + état `sealedEntries`), et étendre `salvagerAi.ts` (y compris prise optionnelle de `PICKUP_LOOT`).
  - Enrichir `validation.ts` avec le calcul `PA_opt <= 0.65 * PA_max_mission` (réutilisant les coûts réels de `movePreview.ts`/`actions.ts`), le contrôle de détour des `REWARD` (`4..12` cases) et la boucle de réparation locale (`<= 3` corrections déterministes).
- **Jalon 4 — Évaluateur de dangerosité & `balanceHash`** :
  - Ajouter l'agrégateur de score `D ∈ [0, 100]` (poids configurables, filtrage `W < 0.15` et `W > 0.98 && L < 0.05`) sur la base de `runMatchDetailed` / `src/game/sim/` (incluant une variante bot prenant les `REWARD` à 50 %).
  - Implémenter `computeBalanceHash()` à partir des tables immuables (`RULES`, `ARMOR_CATALOG`, `RANGED_WEAPONS`, `D100_*`, `ENEMY_ROSTER_WEIGHTS`, `DIFFICULTY_BOUNDS`).
- **Jalon 5 — CLI de baking multi-cœur & `MissionSelector`** :
  - Créer le script CLI `bake-seeds` (bundlé `esbuild` ou loader `?raw`, `node:worker_threads` pour `--threads`, options `--count`, `--sims`, `--output`) générant `seed_catalog.json` sans données de grille.
  - Exposer `MissionSelector` côté client et le brancher dans `MissionsPage` / campagne tout en conservant l'accès rétrocompatible aux sauvegardes et aux contrats existants.
