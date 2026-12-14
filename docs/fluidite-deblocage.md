# Fluidité tactique, retrait du vivier, tir automatique et déblocage du matériel

Ce document décrit les règles et choix techniques introduits sur la branche `feat/fluidite-deblocage` (depuis `main` = `c085bb2`) pour les quatre chantiers : invite de points de commandement, suppression du vivier, tir automatique par case avancée et correction du déblocage des armes et armures.

---

## 1. Points de commandement : invite limitée au moment critique

### Règle de déclenchement (`src/game/ai.ts`, `src/game/types.ts`)

Pendant le tour des Sporulés, la fonction `afterSporedAction` sépare désormais strictement deux mécanismes :

1. **État d'Alerte (Overwatch)** : inchangé. Dès qu'un Sporulé agit ou se déplace dans le champ de tir d'un Ferrailleur en État d'Alerte, le tir d'Alerte se déclenche automatiquement, sans interruption modale.
2. **Invite de points de commandement (`stage: 'CP'`)** : ne s'ouvre **que** si toutes les conditions suivantes sont réunies :
   - `reactionsEnabled === true` et `state.cp > 0` ;
   - au moins un Ferrailleur vivant peut agir (`salvagers.some((m) => m.alive)`) ;
   - **le Sporulé actif est à portée réelle d'attaque** (`isSporedInAttackRange(state, spored, meleeSalvagerId) === true`) :
     - soit le Sporulé vient d'engager un assaut (`meleeSalvagerId` fourni),
     - soit il se trouve sur une case adjacente (distance de Chebyshev `1`, sans sas fermé entre les deux cases, ni mur bloquant en diagonale) à un Ferrailleur vivant,
     - soit il partage une liaison verticale praticable (échelle) avec un Ferrailleur vivant ;
   - **aucune invite de PC n'a encore été proposée durant ce tour IA** (`!ai.cpPromptOfferedThisTurn`).

### Conséquences sur le rythme de jeu

- **Entrée en vue sans menace imminente** : un Sporulé qui apparaît à 3 ou 4 cases dans un couloir ne déclenche **aucune invite de PC**. Le tour ennemi se déroule sans coupure.
- **Unicité par tour** : le drapeau `AiTurnState.cpPromptOfferedThisTurn` (initialisé à `false` dans `initAiTurn`) passe à `true` dès l'ouverture de l'invite. Si trois Sporulés arrivent au contact au cours du même tour, une seule proposition s'affiche. Le quota se réinitialise automatiquement au tour ennemi suivant.
- **Ignorable sans blocage** : le bouton `Ignorer [Espace]` (action `REACTION_PASS`, `src/components/TacticalPrompts.tsx`) referme immédiatement l'invite sans dépenser de PC et laisse le tour des Sporulés reprendre normalement.

---

## 2. Suppression du système de vivier (`creaturePool`)

Le vivier représentait une réserve globale finie d'ennemis par mission qui ralentissait les apparitions jusqu'à épuisement. Il est retiré du jeu ; seuls les **renforts par tour** (`reinforcePerTurn`, `reinforceRampTurn`), la **courbe en cloche du bruit** (`computeBellCurveFactor`) et le **plafond d'ennemis simultanés** (`maxActiveSpored`) régulent désormais la pression. Aucun système de R&D n'a été ajouté ni simulé.

### Ce qui est retiré activement

- **Génération de mission** : plus aucun champ `creaturePool` n'est généré ni injecté par `src/game/generator/adapter.ts`, `src/game/generator/fallback.ts`, `src/game/tutorial.ts`, `src/game/__fixtures__/referenceMissions.ts`, `src/editor/mapEditor.ts` et `src/game/sim/duel.ts`.
- **Phase de renforts (`src/game/ai.ts`)** : la phase `REINFORCE` ne consulte plus `state.creaturePool`, ne décrémente plus de réserve et n'affiche plus de message d'épuisement du vivier. Les renforts sont tirés à la demande selon les poids du palier de difficulté (`drawReinforcementPresets` dans `src/game/noise.ts`, basé sur `ENEMY_ROSTER_WEIGHTS`), avec la garde d'unicité sur la Mère Mycélium (`mycelium_mother`).
- **Planification IA (`src/game/aiPlanning.ts`)** : `canAlphaExpectAllies` ne dépend plus d'une réserve `creaturePool`, mais de la présence de points d'entrée non scellés lorsque les renforts sont actifs.
- **Interface** : suppression complète de l'affichage du vivier dans `NoiseGauge.tsx`, `Hud.tsx`, `CampPage.tsx` et du texte correspondant dans le tutoriel V (`src/game/tutorial.ts`).

### Champs et fonctions neutralisés (conservés pour compatibilité des sauvegardes)

Les types et helpers ci-dessous restent présents mais **n'ont plus aucun effet** sur le moteur ou l'équilibrage :

| Symbole | Fichier | Comportement actuel | Raison du maintien |
| :--- | :--- | :--- | :--- |
| `CreaturePoolSpec`, `CreaturePoolState` | `src/game/types.ts` | Marqués `@deprecated` | Désérialisation sans erreur des sauvegardes `v2`–`v4` contenant un champ `creaturePool` |
| `MissionDef.creaturePool`, `GameState.creaturePool` | `src/game/types.ts` | Optionnels, `@deprecated`, jamais lus par le moteur | Compatibilité descendante des instantanés locaux et replays historiques |
| `computePoolDepletionFactor` | `src/game/noise.ts` | Retourne toujours `1` (aucun frein d'épuisement) | Évite de casser les appels externes ou outils d'analyse hérités |
| `computeSpawnProbability(noise, _pool?, params?)` | `src/game/noise.ts` | Ignore `_pool` et renvoie directement `computeBellCurveFactor(noise, params)` | Conservation de la signature publique tout en neutralisant le facteur de vivier |
| `computeMissionCreaturePoolSpec`, `buildCreaturePoolForMission` | `src/game/noise.ts` | Retournent une réserve vide `{ total: 0, remaining: {}, initialTotal: 0 }` | Neutralisation complète des anciens points d'entrée |
| `drawCreaturesFromPool` | `src/game/noise.ts` | Ne consomme plus de réserve (retourne `[]` et un clone intact) | Empêche toute comptabilité résiduelle |
| `normalizeCreaturePoolState` | `src/game/noise.ts` | Conservé pour tolérer d'anciennes sauvegardes lors de leur chargement | Migration douce sans perte de partie en cours |
| `PURGE_MULTI_SECTOR_PACING.poolCap2` / `poolCapStep`, `resolvePurgeMultiSectorPoolCap` | `src/game/generator/difficulty.ts` | Neutralisés (`null` / `0`), la fonction renvoie toujours `null` | Compatibilité des types de profil de difficulté sans plafond de réserve |
| `NoiseGaugeProps.creaturePool` | `src/components/NoiseGauge.tsx` | Prop optionnelle ignorée au rendu | Compatibilité des appels de composants existants |

Les tests historiques (`noiseAndPool.test.ts`, `missionsDefendAndPurge.test.ts`, `noiseGaugeHud.test.ts`) n'ont pas été supprimés : ils ont été adaptés pour vérifier explicitement que toute valeur de vivier n'a plus d'effet sur la probabilité d'apparition, les vagues et l'interface.

---

## 3. Tir automatique : 1 tir par case avancée, précision réduite à `×0,3`

### Règles mises à jour (`src/game/rules.ts`, `src/game/engine.ts`)

- **Cadence** : `salvagerMoveToTile` ne limite plus le tir automatique à 1 tir par action. Chaque pas vers l'avant (`FWD`, `DIAG_L`, `DIAG_R`) déclenche `tryAutoFireAfterMoveStep` si un Sporulé est en ligne de vue frontale. Un déplacement de **3 cases** peut donc déclencher **jusqu'à 3 tirs**, un par case parcourue.
- **Invariants conservés** :
  - **0 PA supplémentaire** (coût du déplacement uniquement) ;
  - **armes directes à munitions uniquement** (`mode === 'DIRECT'` et `ammo !== null`) ;
  - **1 munition consommée par tir** (arrêt automatique si `ammo === 0`, si l'arme s'enraye, si la mission se termine ou si un Écho de taille `≥ 2` déclenche un placement manuel) ;
  - **jamais en reculant** (`BACK`, `BACK_L`, `BACK_R`) ni lors d'une rotation sur place.
- **Nouvelle précision (`RULES.moveAndShoot.accuracyMultiplier = 0.3`)** : abaissée de `0.5` à **`0.3`** (`-40 %` relatif sur chaque tir en mouvement).

### Justification chiffrée de `accuracyMultiplier = 0.3`

Tripler la cadence maximale sans compenser la précision transformerait une avance de 3 cases en salve gratuite. Avec `0.3` :

- **Coût / rendement tactique** : sur 1 case, un tir auto (`0,3×`) est nettement moins fiable qu'un tir posé (`1,0×`) ; sur 3 cases sous ligne de vue, l'espérance cumulée (`3 × 0,3 = 0,9×`) reste inférieure à un tir posé tout en consommant **3 munitions** (30 % du chargeur d'un Autocanon Rotatif) et en exposant à **3 jets d'enrayement**. Le tir à l'arrêt reste donc indispensable pour économiser les munitions et assurer un éliminé.
- **Mesure sur 12 missions (escouade par défaut, 30 simulations/mission)** :
  - Avant (`1 tir/action × 0,5`, post-vivier) : `W = 18,9 %`, `L = 85,9 %`, `Tours = 6,93`, `D = 69,90`.
  - Après (`1 tir/case × 0,3`) : `W = 19,2 %` (`+0,3 pt`), `L = 85,6 %` (`-0,3 pt`), `Tours = 6,92`, `D = 69,67`.
- **Test de stress escouade 3× Autocanon Rotatif (12 missions, 15 simulations/mission)** : même dans le cas extrême où les trois Ferrailleurs portent une arme directe à munitions, `W = 36,1 %` (43,3 % hors les 2 missions `PURGE_ROOM` non faisables sans chalumeau) et `L = 68,9 %` — très en dessous du seuil d'alerte de **55–60 %**, sans effondrement des pertes. Le tir automatique ne devient donc pas la stratégie dominante unique.

### Lisibilité dans l'aperçu de déplacement (`src/game/movePreview.ts`, `src/render/drawBoard.ts`, `src/components/Board.tsx`)

- `planSalvagerMove` simule le stock de munitions pas à pas (`predictAutoMoveShotsOnSteps`) et expose `autoShots: MovePreviewAutoShot[]` et `autoShotCount` (`0`, `1`, `2`, `3`…).
- `computeSalvagerReachableTiles` annote chaque case atteignable avec `autoShotCount`.
- Sur le plateau (`drawBoard.ts`), toutes les lignes de visée prévues sont tracées, les cases atteignables affichent `🎯` ou `🎯×2`/`🎯×3`, et la case survolée affiche `· 🎯×N`.
- Dans le bandeau d'aperçu (`Board.tsx`), `formatMovePreviewAutoShotLabel` annonce explicitement le nombre exact de tirs : `0 tir auto` (arme compatible sans cible sur le trajet), `1 tir auto (…)` ou `2`/`3 tirs auto (…)`.

---

## 4. Cause racine du bug de déblocage du matériel (armes et armures)

Symptôme rapporté : *« à la mission 6, aucune arme nouvelle n'est disponible alors que la chronologie des récompenses indique que oui ; les armures doivent figurer dans la chronologie ; changer d'armure ne fait pas apparaître les armes disponibles »*.

L'audit par la donnée a mis en évidence **cinq causes cumulatives** (expliquant pourquoi la première passe `7dc73fb` n'avait pas suffi) :

1. **Mode invité (`guest`) figé à 0 contrat dans `useEconomyContext.ts`** :
   Lorsque PocketBase est configuré (cas par défaut en production) mais que le joueur n'est pas connecté, `serverEconomy.mode === 'guest'`. Or `shopProgression` renvoyait `{ version: 1, completed: {} }` (0 contrat !) dès que `mode !== 'local'` et `serverState === null`. Résultat : la chronologie (qui lisait `usePlayerProfile().progression`, soit 5 contrats en mission 6) affichait les armes débloquées, tandis que `SquadPage`, le sélecteur d'équipement et la boutique voyaient **0 contrat**.
2. **Double source de progression entre chronologie et boutique** :
   `HomePage.tsx`, `MissionsPage.tsx` et `TimelinePage.tsx` lisaient `progression` (profil local) au lieu de `shopProgression` (`useEconomy()`). En mode connecté/hors-ligne comme en mode invité, la chronologie et le catalogue d'achat pouvaient lire deux compteurs distincts.
3. **Verrou contradictoire sur les armures dans `SquadPage.tsx`** :
   `SquadPage` passait `armorsSystemUnlocked={navUnlocks.squadArmors}` (débloqué seulement au **contrat 4**) à `MemberEquipmentPickerModal`, alors que `ARMOR_CATALOG`, `ARMOR_KIT_CATALOG`, `unlockTimeline.ts`, `ArmorArmory` et les hooks serveur (`economy.pb.js`) définissent `LIGHT: 0`, `MEDIUM: 0`, `HEAVY: 0`, `SUPER_HEAVY: 2`. Ce verrou masquait `HEAVY` aux contrats 1–3 et empêchait donc de voir ou d'équiper `TORCH_PURGER` (contrat 1, requiert `HEAVY`).
4. **Visibilité insuffisante des armures sur la chronologie des récompenses** :
   - Le rail `UnlockTimelineRail` n'affichait qu'une seule icône représentative par jalon (toujours un `role`, jamais l'armure du même palier).
   - Le compteur d'en-tête de `MissionsPage` et `HomePage` ne comptait que les rôles/armes.
   - `TimelinePage` et `MissionsPage` ne présentaient pas de récapitulatif explicite des 4 châssis d'armure avec leur contrat de déblocage.
5. **Défauts de réactivité temps réel sans rechargement de page** :
   - `SquadPage` initialisait `loadoutDraft` et `armorDraft` une seule fois dans `useState(() => ...)` sans les resynchroniser lorsque `squadLoadouts`, `squadArmors`, `targetMission` ou `unlockedLoadouts` évoluaient après un retour de mission ou une victoire (tant qu'aucune édition locale non enregistrée n'est en cours).
   - `useEconomyContext.ts` ne mettait à jour `economyRef.current` et `roleProgressionRef.current` que dans un `useEffect` asynchrone, laissant une fenêtre périmée lors d'actions immédiates.

### Correctifs appliqués

- **Source unique de vérité** : `shopProgression` dans `src/hooks/useEconomyContext.ts` retourne désormais `progression` en mode `local` **et** `guest`, et `serverState ? progressionFromKeys(serverState.validatedMissions) : progression` en mode `online`/`offline`. `HomePage`, `MissionsPage`, `TimelinePage`, `SquadPage` et `buyShopItem` consomment tous cette même progression et les helpers partagés `getUnlockedLoadoutList` / `getUnlockedArmorList` (`src/economy/unlockState.ts`).
- **Armures alignées et visibles** : `SquadPage` n'applique plus le verrou artificiel `contrat 4` sur le sélecteur d'armure (`armorsSystemUnlocked={true}`), `UnlockTimelineRail` affiche un badge armure dédié (`🛡️`, `data-milestone-armor-badge`) sur les jalons contenant un châssis, et `MissionsPage` / `TimelinePage` exposent explicitement les 4 armures avec leur contrat de déblocage (`Départ` pour `LIGHT`/`MEDIUM`/`HEAVY`, `Contrat 2` pour `SUPER_HEAVY`).
- **Réactivité immédiate** : synchronisation synchrone de `economyRef` / `roleProgressionRef` au rendu, exposition de `unlockedArmors` dans `EconomyContextValue`, et `useEffect` de resynchronisation dans `SquadPage` au changement de progression ou de mission.
- **Préservation de la progression existante** : les clés historiques `classic:*` et procédurales `proc:*` continuent d'être agrégées par `getCompletedLevelsCount`, sans migration destructive.
