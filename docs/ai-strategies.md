# Stratégies et heuristiques de l'IA — la Verdure (`ai.ts` / `aiPlanning.ts`)

Ce document décrit les mécaniques décisionnelles de la contamination fongique (**Échos**, **Sporulés** et **Mycète-Mère**) implémentées dans `src/game/aiPlanning.ts` et `src/game/ai.ts`.

## 1. Architecture en trois briques

1. **Champ de distance multi-sources (`computeSalvagerDistanceField`)** :
   - Calculé en Dijkstra depuis chaque **Ferrailleur** vivant (8 directions et échelles), en traversant les sas fermés (coût `+1 PA`) et en contournant flammes persistantes et barrières CEM.
   - Fournit un gradient global fiable pour éviter que les **Sporulés** restent bloqués derrière un goulot encombré.
2. **Portée d'activation exacte (programmation dynamique)** :
   - Explore `(x, y, orientation, PA dépensés)` en respectant les coûts stricts de rotation (`90°` gratuit après un pas, `1 PA` sur place), pas latéraux (`1 PA`), recul (`2 PA`) et ouverture de sas (`1 PA`).
   - Replanification dynamique à chaque pas dans `ai.ts` : l'IA réagit aux sas ouverts, aux tirs d'**État d'Alerte** et aux éventuels enrayages.
3. **Évaluation pondérée (`AI_WEIGHTS`)** :
   - `kill: 1000` (pondéré par probabilité exacte de victoire en mêlée via `getMeleeOdds`),
   - `death: 300`, `distance: 12`,
   - exposition au tir d'**Alerte** : mode prudent (`exposureCautious: 30`, `endWatchedCautious: 18`) puis mode assaut après `AI_PATIENCE_TURNS = 2` tours sans attaque (`exposureAggressive: 6`, `endWatchedAggressive: 4`),
   - bonus d'embuscade (`ambush: 20`) hors ligne de vue directe et continuité de cible (`keepTarget: 3`),
   - `grapplePin: 25` (unité à saisie qui finit tournée vers un Ferrailleur au contact) et `toughExposure: 0.35` (facteur sur le risque des tirs pour une unité exigeant plusieurs touches).

### Profil propre à chaque unité

Chaque Sporulé porte une **composition** (corps + appendices du catalogue). `getEnemyProfile`
(`src/game/enemyProfile.ts`) en tire PA, coût du recul, dés et bonus de mêlée, décompte du score,
touches requises, immunités (feu, CEM, éclats), saisie et voile de spores. Le planificateur
(`planSpored`, `PlanContext.enemy`) utilise ce profil : portée d'activation selon les PA et le coût
du recul, cotes de mêlée exactes du profil, cases en feu ignorées par les unités insensibles,
exposition comptée seulement pour les tireurs à portée du voile. Un Écho se planifie avec le profil
du Sporulé par défaut (ou celui du Mycète-Mère s'il va le révéler).

## 2. Profils comportementaux

### Conversion & placement des Échos Sonar
- Les **Échos** restent masqués tant qu'aucun Ferrailleur n'a de ligne de vue directe et se révèlent automatiquement en `1–3` **Sporulés** dès que l'angle de vue ou la proximité l'impose.
- Les réserves hors plateau sont injectées selon les baies d'émergence disponibles, avec priorité aux accès contournant la ligne de tir principale des Rivetiers.

### Sporulés en meute & gestion de l'Alerte
- En phase prudente, les Sporulés cherchent des cases hors champ de tir ou saturant un sas fermé avant d'engager au tour suivant.
- Si plusieurs Sporulés peuvent charger une même cible ou submerger un tireur en **Alerte** (pour provoquer une consommation d'enrayage / perte d'Alerte avant l'assaut suivant), le mode assaut accepte l'exposition calculée.
- Les zones enflammées par le **Chalumeau Purgeur** et les cases bloquées par une **Barrière CEM** sont traitées comme infranchissables ou coûteuses selon les règles du plateau.

### Compositions de la Verdure
- **Rampant Filandreux** (8 PA, recul 1 PA, 2D6) : comble les distances ; variante **voilée**
  (Sacs à Spores) qu'on ne peut viser qu'à 6 cases ou moins.
- **Sporulé Agrippeur** : ses Vrilles empêchent de reculer le Ferrailleur qu'il regarde au contact.
- **Souche Noueuse** (4 PA, 2 touches, +1 en mêlée, Vrilles) : lente, elle s'expose davantage.
- Apparition pondérée par palier (`ENEMY_ROSTER_WEIGHTS`, `src/game/generator/difficulty.ts`),
  tirée par hachage de `GameState.enemySeed` et de l'identifiant de l'unité (`enemyRoster.ts`) :
  déterministe sans consommer les dés. Palier 1, tutoriels et contrats fixes : Sporulé seul.

### Mycète-Mère
- Composition du catalogue (corps `mycelium_mother` : 2 touches, insensible au feu, à la CEM et aux
  éclats ; Faux : meilleur + pire dé de face).
- Privilégie les cibles isolées ou dépourvues de bonus défensif de face (`Bouclier de Coque`, `Découpeur Plasma`, `Pique CEM`), tout en évitant d'exposer gratuitement son profil à `2` touches face à un **Autocanon Rotatif** à portée courte.

## 3. IA des Ferrailleurs (`salvagerAi.ts`)

Politique gloutonne, pure et déterministe, utilisée pour la simulation IA contre IA.

- **API** : `chooseSalvagerAction(state, policy)` renvoie la prochaine action du tour de l'équipe (dont `SELECT_SALVAGER`, `SPEND_CP`, `REROLL_CP` et `END_SALVAGER_TURN`) ; `chooseReaction(state, policy)` répond aux fenêtres de la phase Sporulée (placement, PC, tireurs en Alerte) ; `playSalvagerTurn` et `playSporedPhase` enchaînent les actions via `applyGameAction` / `applyAiStep` avec garde-fou.
- **Validation** : chaque action est vérifiée par `checkSalvagerAction` avant d'être émise — l'IA ne provoque aucun refus du moteur.
- **Activation séquentielle** : le Ferrailleur actif continue tant qu'il a une action utile ; ensuite les attaques passent d'abord, puis les déplacements du plus proche de l'objectif au plus éloigné (le Chalumeau d'une purge ferme la marche, le coureur de la Boîte Noire ouvre la marche), puis les postures.
- **Déplacement** : Dijkstra sur (case, orientation) avec les vrais coûts en PA (pivots, reculs, sas), surcoût des cases couvertes par la Verdure et des cases occupées (on attend qu'un équipier libère la voie plutôt que de faire des allers-retours).
- **Prudence** : un pas vers une case couverte (portée des Sporulés, des Échos + 1 case, des brèches avec renforts) n'est fait que s'il reste `stanceApReserve` PA pour l'Alerte, sauf victoire immédiate ou délai pressant. Sans objectif (contrat de survie), l'équipe tient sa position.
- **Postures** : orientation vers l'arc qui couvre le plus de cases menacées, puis Alerte (ou Garde, ou fermeture du sas pour un Ferrailleur sans tir).
- **PC** : relance du Chef si le tirage est faible, PC dépensés pour une victoire immédiate ou un tir sur une menace au contact (au-delà de `cpReserve`), et en réaction pour tirer sur le Sporulé qui vient d'agir. Le coureur d'un contrat à déplacement dispose de tous les PC (voir ci-dessous).
- **Profils** (`SALVAGER_AI_PROFILES`) : `prudent` et `offensif`, poids exposés (`kill`, `death`, `objective`, `danger`, `allyBlock`) et seuils (`minAttackScore`, `stanceApReserve`, `cpReserve`, `torchMinTargets`, `reactionRange`…).

### Contrats à déplacement (Boîte Noire, Purge)

**Diagnostic** (parties visionnées avec `createMatchStepper`) : presque toute la carte est « couverte » par la portée des Échos et des brèches. Chaque Ferrailleur fait donc 2 pas puis se met en Alerte : l'équipe avance d'environ 2 cases par tour. Un aller-retour vers la Boîte Noire (de 2 × 11 à 2 × 28 cases) demande ainsi 10 à 25 tours, alors que l'équipe ne tient qu'environ 8 à 10 tours face aux renforts continus (`maxActiveSpored` de 8 à 10). Les 68 parties Boîte Noire du lot se terminaient toutes par « équipe submergée », le plus souvent avant d'avoir atteint la boîte. En purge, le Chalumeau rampait derrière l'escorte ; il prenait parfois une route libre mais isolée pour éviter les cases occupées par ses équipiers, et il y mourait.

Faire avancer toute l'équipe à pleine vitesse est pire : elle est submergée au corps-à-corps dès le tour 3 ou 4. Ce qui fonctionne :

- **Coureur** (`getObjectiveRunnerId`) : le Ferrailleur qui va chercher ou porte la Boîte Noire (le plus proche de la boîte en pas, équipiers en travers ignorés), ou le Chalumeau d'une purge. Ses pas sont « décisifs » : il dispose de **tous les PC de l'équipe** pour avancer, et sa réserve d'Alerte se compte en PA + PC. L'escorte garde le comportement prudent. C'est le levier principal : sans les PC en zone couverte, le gain disparaît (Boîte 1 %, Purge 15 % sur le lot élargi).
- **Relais de la Boîte Noire** (`GIVE_ITEM`, 1 PA) : le porteur passe la boîte à un équipier orthogonalement adjacent, plus proche de l'extraction (pivot compris, pas à travers un sas fermé). Un équipier pas encore activé repart aussitôt avec la boîte, ce qui fait gagner tout son trajet. Une passe vers un équipier déjà dans la zone d'extraction remporte le contrat. Sans relais, la Boîte tombe de 9 % à 4 % sur le lot élargi.
- **Escorte du porteur** : une fois la boîte récupérée, l'escorte se poste juste devant le porteur (à `escortRadius` + 1 pas au plus, sur la route de l'extraction) au lieu de courir vers l'extraction. Elle couvre la progression du porteur et reçoit la boîte en relais. Le coureur, puis le porteur, s'active avant l'escorte.

Pistes écartées après mesure : escorte qui reste au départ, escorte collée au coureur, un seul équipier qui l'accompagne, postes intermédiaires sur la route, Alerte payée en PC par le coureur, relais intégré au planificateur (coût résiduel par case de relais), postes de tir du Chalumeau (cases d'où la Baie est en vue), Chalumeau en tête de colonne. Aucune ne fait mieux, et certaines font nettement moins bien.

**Mesure** : `runMatch` via `expandJob` / `runTask` (`src/game/sim/`), profil `prudent` sauf mention, réactions actives, graine de lot `baseSeed = 12345`, 4 parties par carte, limite de 40 tours. Le lot fixe compte 160 parties : campagne 1 à 12, `generateSegmentMap` graines 1 à 12, plus des cartes à tronçons à contrat imposé (Boîte Noire graines 101 à 108, Purge graines 201 à 208). Aucun refus du moteur et aucune fin de tour forcée, avant comme après.

| Contrat (lot fixe, 160 parties) | Avant | Après |
|---|---|---|
| Boîte Noire | 0/68 (0 %) | **4/68 (6 %)** |
| Purge de la Baie | 9/52 (17 %) | **18/52 (35 %)** |
| Abattages | 15/16 (94 %) | 15/16 (94 %) |
| Survie | 22/24 (92 %) | 22/24 (92 %) |
| Total | 46/160 (29 %) | **59/160 (37 %)** |
| Total, profil `offensif` | 44/160 (28 %) | **55/160 (34 %)** (Boîte 1 → 3, Purge 7 → 16, autres inchangés) |

Lot élargi, pour réduire le bruit (Boîte Noire graines 101 à 172, Purge graines 201 à 272, plus les cartes du lot fixe de ces deux types) :

| Contrat (lot élargi) | Avant | Après (IC de Wilson à 95 %) |
|---|---|---|
| Boîte Noire | 0/324 (0 %) | **29/324 (9 %, 6 à 13 %)** |
| Purge de la Baie | 41/308 (13 %, 10 à 18 %) | **70/308 (23 %, 18 à 28 %)** |

Les parties Boîte Noire restent difficiles : la boîte est ramassée dans environ un tiers des parties, puis le porteur est souvent rattrapé au retour, et toutes les défaites restent « équipe submergée ». En purge, la moitié des défaites vient encore de la perte du Chalumeau.
