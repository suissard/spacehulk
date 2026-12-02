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
