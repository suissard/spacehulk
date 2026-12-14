# IA alignée sur les mécanismes joueur, comportement Alpha et révélation d'écho

Ce document spécifie les règles appliquées à l'IA d'escouade (`src/game/salvagerAi.ts`), à l'IA fongique (`src/game/ai.ts`, `src/game/aiPlanning.ts`) et au moteur de déplacement (`src/game/engine.ts`) sur la branche `feat/ia-mecanismes-joueur`.

---

## 1. Pipeline joueur unique (`checkSalvagerAction` + `payAction`)

Toute action coûteuse émise par l'IA d'escouade passe exactement par le même pipeline que les actions d'un joueur humain : **validation et calcul du coût via `checkSalvagerAction`**, puis **débit effectif des PA/PC et règles d'activation via `payAction`**.

### Chemins privilégiés et contournements supprimés

| Fichier & point d'entrée | Avant (contournement) | Après (pipeline joueur unifié) |
| :--- | :--- | :--- |
| `src/game/engine.ts` (`spendCommandPoint`) | Validait `SPEND_CP` via `checkSalvagerAction`, puis débitait `cp` et créditait `ap` directement sans passer par `payAction`. | Passe par `validateSalvagerAction(..., 'SPEND_CP')` puis `payAction(..., 'SPEND_CP', check.cost)`. |
| `src/game/engine.ts` (`acceptReactionUnjam`) | Vérifiait `salvager.jammed` et `state.cp < cost` à la main puis débitait `cp` directement sans `checkSalvagerAction` ni `payAction`. | Passe par `validateSalvagerAction(..., 'UNJAM')` puis `payAction(..., 'UNJAM', check.cost)`. |
| `src/game/engine.ts` (`salvagerMoveToTile`) | Exécutait `TURN` et `MOVE` en appelant `payAction` sans validation `checkSalvagerAction` par étape. | Valide `TURN`, `OPEN_DOOR` et chaque `MOVE` (hors case d'allié traversée en transit) via `validateSalvagerAction` avant `payAction`. |
| `src/game/salvagerAi.ts` (`ok`, `SEAL_SPAWN`) | Fabriquait un clone de Ferrailleur au budget gonflé (`{ ...m, ap: budget }`) et un état falsifié (`{ ...state, cp: ... }`) pour tester les actions. | Valide directement `checkSalvagerAction(state, m, ...)` sur le vrai Ferrailleur quand `cost <= m.ap`, et exige `checkSalvagerAction(state, m, 'SPEND_CP').ok` pour planifier une action financée par PC. |
| `src/game/salvagerAi.ts` (`emit`) | Émettait `{ type: 'SPEND_CP' }` sans vérifier `checkSalvagerAction(state, m, 'SPEND_CP').ok`. | Vérifie explicitement `checkSalvagerAction(state, m, 'SPEND_CP').ok` avant d'émettre `SPEND_CP`. |
| `src/game/salvagerAi.ts` (`chooseSalvagerAction`, mode `TORCH`) | Émettait `CANVAS_CLICK` en mode Chalumeau sans vérifier `checkSalvagerAction(..., 'TORCH')` ni `checkTorchTarget`. | Valide `checkSalvagerAction(view, m, 'TORCH')` et `checkTorchTarget(view, m, x, y) === null` avant de cliquer. |
| `src/game/salvagerAi.ts` (`chooseReaction`, étape `UNJAM`) | Comparait directement `state.cp >= RULES.salvagerCosts.unjam`. | Valide via `checkSalvagerAction(view, jammedSalvager, 'UNJAM').ok`. |
| `src/game/salvagerAi.ts` (`playSalvagerTurn`) et `src/game/sim/duel.ts` (`playDuelSalvagerTurn`) | En garde-fou de fin de tour, mutait directement `current = { ...current, targetMode: null }` hors moteur. | Annule le mode de ciblage via `applyGameAction` (`SHOOT_BUTTON` ou `CEM_TARGET`). |
| `src/game/salvagerAi.ts` (`chooseSalvagerAction`, étape 4) | Un Ferrailleur `DONE` ayant acheté des PA par PC ne pouvait plus les dépenser dès que `spareCp` tombait à `0` (PA achetés gaspillés). | Un Ferrailleur `DONE` disposant de `m.ap > 0` consomme légalement les PA qu'il a achetés avant la fin du tour. |

### Instrumentation de non-régression

`src/game/engine.ts` expose `withActionPipelineObserver(observer, fn)` (observateur pur, sans effet sur l'état ni sur le PRNG). Les tests automatisés instrumentent des parties complètes et échouent immédiatement si une action IA modifie l'état coûteux d'un Ferrailleur sans passer par `check` puis `pay`.

---

## 2. Véritable État d'Alerte (Overwatch)

Suite à la restriction des réactions de PC au contact (1×/tour, portée d'attaque réelle), la défense à distance de l'IA repose désormais sur le **véritable État d'Alerte** aux mêmes coûts et conditions que le joueur (`2 PA`, fin d'activation `DONE`, arme directe compatible `overwatch: true`, munition disponible, non enrayée) :

- **Arbitrage tir actif vs Alerte à `2 PA`** : avec 4 PA, un tireur peut tirer 2 fois puis basculer en Alerte à `2 PA` face à une menace à distance (`≥ 2` cases, dans `weaponOverwatchRange`) au lieu de consommer ses 2 derniers PA en tirs actifs et de laisser le couloir sans défense. Au contact (`≤ 1` case), sur la cible d'Assassinat ou pour un abattage victorieux immédiat, le tir actif reste prioritaire.
- **Portée et valeur de couverture réelles** : `watchValue` utilise la vraie portée d'Alerte de l'arme (`weaponOverwatchRange`, 12 cases pour Rivetier et Autocanon) plutôt qu'une constante fixe de 10 cases.
- **Préservation de la posture en étape 9** : l'IA ne sacrifie plus 2 PA en pivotant pour retomber à 1 PA incapable d'entrer en Alerte si son arc actuel couvre déjà la menace ; elle exploite le premier quart de tour gratuit (`0 PA` hors `SUPER_HEAVY`) et peut financer légalement le complément de PA par `SPEND_CP` (sans prélever les PC réservés au coureur Boîte Noire / extraction).
- **Progression groupée sous couverture** : sur `ASSASSINATION` et `SECURE`, l'escouade n'envoie plus un coureur solitaire en première ligne consommer tous les PC ; elle progresse par bonds coordonnés (`2 cases + Alerte`) en réservant les PC aux tirs décisifs, à l'Alerte et au scellement de brèche.

---

## 3. Politique d'information strictement visible

L'IA d'escouade ne consulte jamais l'état brut : `chooseSalvagerAction`, `chooseReaction` et `getObjectiveRunnerId` projettent d'abord l'état via `projectPlayerVisibleState(state)`.

| Donnée dans `GameState` | Visible joueur humain ? | Traitement par `projectPlayerVisibleState` |
| :--- | :---: | :--- |
| Position `(x, y)` d'un Écho (`blips`) | Oui (`?` lidar sur le plateau) | Conservée (`id`, `x`, `y`, `alive`). |
| Effectif `b.count`, compositions `b.presets`, `b.dir`, `b.idleTurns` | **Non** | **Masqués** (`count` normalisé à `1`, `presets`/`dir`/`idleTurns` supprimés). `bestTorch` compte chaque `?` comme `1` contact inconnu (ne lit plus `b.count`). |
| Pastilles de réserve (`blipReserve`) | Seulement présence + état prêt/verrouillé | `count` et `presets` supprimés ; `availableTurn` réduit au binaire prêt (`<= turn`) vs verrouillé (`> turn`). `computeThreats` n'anticipe plus `turn + 1`. |
| État interne de l'IA adverse (`state.ai`, dont `pendingMeleeSalvagerId`) | **Non** | **Supprimé (`ai: null`)**. En réaction, la menace de mêlée imminente est inférée uniquement de la géométrie visible (`isDirectlyInFront` + absence de sas fermé). |
| Champs internes sur `spored` (`alphaWaitTurns`, `alphaCommitted`, `idleTurns`, `spawnOrigin`) | **Non** | **Supprimés** de la vue d'escouade. |
| Pioche d'échos (`blipDeck`), graine PRNG (`rngState`, `enemySeed`) | **Non** | **Neutralisés** (`[]`, `0`). |

Les décisions restent **strictement déterministes** (zéro `Math.random`, zéro horloge).

---

## 4. Comportement des Sporulés vs Chitine Alpha

### Sporulés ordinaires (inchangés)
Les Sporulés standards (`spored_host`, `spored_grappler`, `spored_creeper`, `spored_brute`) conservent intacte leur identité de **fonceurs** : ils avancent et chargent même face à plusieurs Ferrailleurs en Alerte, ne reculent pas et ne temporisent jamais (hormis le ralliement ponctuel vers une Alpha en cours de regroupement dans un rayon de 8 cases).

### Chitine Alpha (`mycelium_mother`, `profile.alpha === true`)
La Chitine Alpha reste une **menace de corps-à-corps** (elle ne campe pas et n'agit pas en tireur embusqué), mais son engagement est plus prudent et coordonné :

1. **Temporisation et ralliement garantis** (`alphaWaitTurns` / `alphaCommitted`) : tant que `alphaCommitted` n'est pas validé en début de phase `SPORED` (seuil de `2` alliés ralliés dans un rayon de `4` cases, ou plafond anti-blocage `maxWaitTurns = 2`, ou absence totale d'alliés possibles), l'Alpha ne charge pas seule. Elle n'est plus différée en fin de file (`deferredIds`) lorsqu'elle temporise hors vue, ce qui corrige le cas où elle se réveillait en fin de tour 1 pour charger seule après que ses alliés avaient dépensé leurs PA.
2. **Avant-garde d'abord** (`sortSporedActivationOrder`) : lors de l'assaut, les Sporulés ordinaires s'activent avant l'Alpha afin d'engager la ligne d'Alerte en premier ; en couloir étroit d'une case, le différé `deferredIds` empêche tout blocage.
3. **Prudence et cohésion en assaut** (`planSpored`) : même engagée (`alphaCommitted = true`), l'Alpha conserve une aversion modérée aux lignes d'Alerte (`exposureAggressive = 6`, `endWatchedAggressive = 4`) et un bonus de cohésion de meute (`+6` par allié à distance ≤ 2, plafonné à 2 alliés) sans jamais renoncer à une attaque au contact atteignable.

---

## 5. Règle de révélation de blip pendant un déplacement

**Règle** : découvrir un Écho radar (`checkSalvagerRevealBlips`) en cours de déplacement est une **information**, jamais une interruption de l'élan.

- **Points corrigés** :
  - `src/game/engine.ts` (`salvagerMoveToTile`) : suppression des ruptures anticipées sur `cur.placement` en début d'itération, après `OPEN_DOOR` et après chaque pas `MOVE` ; ajout de `checkSalvagerRevealBlips` après un `TURN` interne au trajet (sans rupture).
  - `src/game/engine.ts` (`salvagerMove`, `salvagerShootAndMove`, `tryAutoFireAfterMoveStep`) et `src/game/ai.ts` (`checkSalvagerRevealBlips`) : suppression des gardes obsolètes liées à `state.placement` qui annulaient le tir automatique ou la révélation en chaîne.
- **Ce qui subsiste** :
  - la conversion immédiate et déterministe de l'Écho en Sporulés (`convertBlipToSpored`), son ping visuel (`RADAR_PING`), le son (`SCREECH`) et le journal ;
  - la réaction légitime du tir automatique en avançant (`tryAutoFireAfterMoveStep`) si le Ferrailleur porte une arme directe à munitions ;
  - le **blocage physique réel** : avant chaque pas, `stepValid` (`canSalvagerTransitTo`) valide les murs, les sas et l'occupation réelle du plateau — un Ferrailleur ne peut jamais traverser un Sporulé nouvellement révélé qui occuperait physiquement la case suivante (il s'arrête alors devant le contact sans payer le pas bloqué).
