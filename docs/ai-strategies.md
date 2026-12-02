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
   - bonus d'embuscade (`ambush: 20`) hors ligne de vue directe et continuité de cible (`keepTarget: 3`).

## 2. Profils comportementaux

### Conversion & placement des Échos Sonar
- Les **Échos** restent masqués tant qu'aucun Ferrailleur n'a de ligne de vue directe et se révèlent automatiquement en `1–3` **Sporulés** dès que l'angle de vue ou la proximité l'impose.
- Les réserves hors plateau sont injectées selon les baies d'émergence disponibles, avec priorité aux accès contournant la ligne de tir principale des Rivetiers.

### Sporulés en meute & gestion de l'Alerte
- En phase prudente, les Sporulés cherchent des cases hors champ de tir ou saturant un sas fermé avant d'engager au tour suivant.
- Si plusieurs Sporulés peuvent charger une même cible ou submerger un tireur en **Alerte** (pour provoquer une consommation d'enrayage / perte d'Alerte avant l'assaut suivant), le mode assaut accepte l'exposition calculée.
- Les zones enflammées par le **Chalumeau Purgeur** et les cases bloquées par une **Barrière CEM** sont traitées comme infranchissables ou coûteuses selon les règles du plateau.

### Mycète-Mère
- Privilégie les cibles isolées ou dépourvues de bonus défensif de face (`Bouclier de Coque`, `Découpeur Plasma`, `Pique CEM`), tout en évitant d'exposer gratuitement son profil à `2` touches face à un **Autocanon Rotatif** à portée courte.

## 3. IA des Ferrailleurs (`salvagerAi.ts`)

Politique gloutonne, pure et déterministe, utilisée pour la simulation IA contre IA.

- **API** : `chooseSalvagerAction(state, policy)` renvoie la prochaine action du tour de l'équipe (dont `SELECT_SALVAGER`, `SPEND_CP`, `REROLL_CP` et `END_SALVAGER_TURN`) ; `chooseReaction(state, policy)` répond aux fenêtres de la phase Sporulée (placement, PC, tireurs en Alerte) ; `playSalvagerTurn` et `playSporedPhase` enchaînent les actions via `applyGameAction` / `applyAiStep` avec garde-fou.
- **Validation** : chaque action est vérifiée par `checkSalvagerAction` avant d'être émise — l'IA ne provoque aucun refus du moteur.
- **Activation séquentielle** : le Ferrailleur actif continue tant qu'il a une action utile ; ensuite les attaques passent d'abord, puis les déplacements du plus proche de l'objectif au plus éloigné (le Chalumeau d'une purge ferme la marche), puis les postures.
- **Déplacement** : Dijkstra sur (case, orientation) avec les vrais coûts en PA (pivots, reculs, sas), surcoût des cases couvertes par la Verdure et des cases occupées (on attend qu'un équipier libère la voie plutôt que de faire des allers-retours).
- **Prudence** : un pas vers une case couverte (portée des Sporulés, des Échos + 1 case, des brèches avec renforts) n'est fait que s'il reste `stanceApReserve` PA pour l'Alerte, sauf victoire immédiate ou délai pressant. Sans objectif (contrat de survie), l'équipe tient sa position.
- **Postures** : orientation vers l'arc qui couvre le plus de cases menacées, puis Alerte (ou Garde, ou fermeture du sas pour un Ferrailleur sans tir).
- **PC** : relance du Chef si le tirage est faible, PC dépensés pour une victoire immédiate ou un tir sur une menace au contact (au-delà de `cpReserve`), et en réaction pour tirer sur le Sporulé qui vient d'agir.
- **Profils** (`SALVAGER_AI_PROFILES`) : `prudent` et `offensif`, poids exposés (`kill`, `death`, `objective`, `danger`, `allyBlock`) et seuils (`minAttackScore`, `stanceApReserve`, `cpReserve`, `torchMinTargets`, `reactionRange`…).
