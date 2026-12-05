# Rythme de jeu — Plan d'évolution (P1 à P7)

Branche : `feat/rythme-de-jeu` (base `main` = `d964607`)
Date : 2026-12-05

Objectif produit : supprimer les fenêtres de choix qui cassent le rythme du tactical au tour par tour, résoudre automatiquement les actions évidentes et améliorer la lisibilité du plateau sur mobile.

---

## P1 — Bords de carte lisibles sur mobile

### État actuel
- `src/render/drawBoard.ts:202-243` (`drawStaticBoardTiles`) : le hors-carte (`grid[y][x] === 0`) est rempli en `#08090a` (identique à `--surface-canvas` dans `src/styles/tokens.css:3`), les tuiles jouables en `#14181e` / `#101419`, et les murs épais en `#334155`.
- `src/render/drawBoard.ts:501-525` : le brouillard tactique (`visibleTiles`) recouvre les cases hors champ de vision par `rgba(2, 5, 14, 0.76)`, ce qui ramène leur luminance très près du hors-carte (`#08090a`). Sur un écran de 390 px, la frontière entre plateau et hors-carte disparaît.

### Changements prévus
- Assombrir davantage le hors-carte (`#030507`) et y appliquer un motif hachuré diagonal discret (`rgba(148, 163, 184, 0.09)`) distinct du brouillard tactique.
- Tracer une **bordure périmétrique franche et contrastée** (`BOARD_PERIMETER_COLOR = '#94a3b8'`, épaisseur `Math.max(2.5, Math.round(tileSize * 0.12))`) sur toutes les arêtes séparant une case jouable du hors-carte (`!inBounds || grid[ny][nx] === 0`), **après** la passe de brouillard tactique et **avant** les portes, unités et libellés de porte.
- Contraste retenu : `#94a3b8` sur `#030507` offre un ratio WCAG d'environ **8,1:1** (et ~6,9:1 sur les cases sombres `#101419`), contre ~1,9:1 auparavant pour `#334155` sur `#08090a`.
- Exposer la couleur et un utilitaire de calcul de contraste/rendu testable dans `src/render/drawBoard.ts`, avec test unitaire dédié.

---

## P2 — Zoom par défaut montrant 10 cases de large

### État actuel
- `src/render/canvasMetrics.ts:11-12` : 3 paliers fixes `ZOOM_SCALES = [1, 1.4, 1.85]` (`ZoomLevel = 0 | 1 | 2`).
- `src/components/Board.tsx:59,188,219` : `zoomLevel` démarre toujours à `0` (`×1`, carte entière). Sur une carte large (24–30 cases), les cases sont trop petites au chargement, en particulier sur mobile.

### Changements prévus et interprétation retenue
- Cible par défaut : **`DEFAULT_VISIBLE_COLS = 10`** cases visibles en largeur, identique en portrait et en paysage.
- Nouvelle fonction pure `computeZoomConfig(availWidth, availHeight, cols, rows)` dans `src/render/canvasMetrics.ts` :
  - Calcule `baseTileSize = Math.max(12, Math.floor(Math.min(availW / cols, availH / rows)))` (échelle `1` = carte entière).
  - Si `cols <= 10` : aucun zoom forcé au chargement (`defaultLevel = 0`, carte entière), avec paliers de zoom rapproché cohérents (`[1, 1.4, 1.85]`).
  - Si `cols > 10` : génère des paliers croissants basés sur des largeurs visibles cibles (`carte entière`, `~15 cases` si `cols > 15`, `~10 cases` = **niveau par défaut**, `~7 cases` = gros plan).
  - Les paliers sont toujours dédupliqués et strictement croissants (`scale >= 1`).
- Dans `src/components/Board.tsx` :
  - Au chargement d'un contrat (changement de mission ou dimensions), initialise le zoom au `defaultLevel` et centre automatiquement le conteneur scrollable sur le Ferrailleur sélectionné dès que le plateau dépasse le viewport.
  - Lors d'un changement manuel de zoom (`+`, `−`, molette), conserve le point central visible (ou le Ferrailleur sélectionné) pour ne pas perdre le joueur.

---

## P3 — Placement des Sporulés toujours automatique

### État actuel
- `src/game/ai.ts:239-248` (`convertBlipToSpored`) : en révélation involontaire (`chooser === 'SALVAGER'`), crée `state.placement` dès que `remaining > 0` et bloque le jeu.
- `src/components/TacticalPrompts.tsx:66-88` : affiche le bandeau « 📡 Écho révélé : placez N Sporulé… » avec un bouton « Placement auto » (`AUTO_PLACE_SPORED`).

### Changements prévus et interprétation retenue
- Dans `convertBlipToSpored` (`src/game/ai.ts`), supprimer la création de `state.placement` : tous les Sporulés supplémentaires sont placés immédiatement de façon **déterministe**, en priorisant les cases **hors de vue des Ferrailleurs** (`watchers` minimal), puis les plus éloignées d'eux (`dist` maximal), puis par ordre `(y, x)` croissant.
- S'il n'y a aucune case libre (ou moins de cases que de Sporulés à placer), les excédentaires sont dispersés faute de place avec une entrée de journal non bloquante ; `state.placement` reste toujours `null`.
- Plusieurs échos révélés d'affilée dans `checkSalvagerRevealBlips` sont tous résolus dans la même passe.
- Le journal affiche un message non bloquant (« 📡 Écho révélé : N Sporulé(s) ! »).
- Retirer le bandeau de placement manuel de `src/components/TacticalPrompts.tsx`. Conserver l'action `AUTO_PLACE_SPORED` comme no-op sûr pour la compatibilité.

---

## P4 — Tir d'alerte résolu automatiquement par tous les tireurs éligibles

### État actuel
- `src/game/types.ts:435-444` (`ReactionState`) : étape `stage: 'OVERWATCH'` pour choisir manuellement les tireurs.
- `src/game/ai.ts:334-351` (`getEligibleOverwatchSalvagers`), `455-464` (`endCpReaction`), `572-588` (`afterSporedAction`) : si `ow.length >= 2` et `reactionsEnabled`, ouvre la fenêtre `OVERWATCH`.
- `src/components/TacticalPrompts.tsx:112-151` : panneau « 👁 Alertes croisées ».

### Changements prévus
- Dans `getEligibleOverwatchSalvagers` (`src/game/ai.ts`), trier les Ferrailleurs éligibles de façon déterministe : **du plus proche au plus loin** de la cible (distance de Chebyshev, puis Manhattan), puis par **`code` d'emplacement**, puis par `id`.
- Dans `endCpReaction` et `afterSporedAction`, ne plus jamais ouvrir `stage: 'OVERWATCH'` : placer directement tous les tireurs éligibles dans `ai.overwatchQueue` et poursuivre la résolution automatique (un tir par pas, sans étape interactive).
- Retirer le panneau `OVERWATCH` de `src/components/TacticalPrompts.tsx`.
- Aucune dépense supplémentaire de PA ni de PC ; `fireRiveterAt` (touches, munitions, enrayage) reste inchangé.

---

## P5 — Désenrayement proposé automatiquement contre des PC, sans casser l'Alerte

### État actuel
- `src/game/actions.ts:119,223-236` (`UNJAM`) et `src/game/engine.ts:370,593-608` (`STANCE_SAFE`, `salvagerUnjam`) : le désenrayement conserve déjà `overwatch`, mais n'est jamais proposé automatiquement lors d'un enrayage.
- `src/game/ai.ts:615` : en tir d'Alerte, un enrayage bloque silencieusement le Ferrailleur jusqu'à ce que le joueur navigue dans une réaction PC générique ou attende le tour suivant.

### Changements prévus et interprétation retenue
- Étendre `ReactionState` (`src/game/types.ts`) avec une étape `stage: 'UNJAM'` et le champ optionnel `unjamSalvagerId?: string`, ainsi que l'action `REACTION_UNJAM`.
- Lorsqu'un tir enraye une arme (tir d'Alerte dans `stepAiTurn` ou tir normal dans `salvagerShoot` si le Ferrailleur n'a plus assez de PA) **et** que `state.cp >= RULES.salvagerCosts.unjam` (`1 PC`) et `state.reactionsEnabled` : ouvrir immédiatement `reaction: { sporedId, stage: 'UNJAM', unjamSalvagerId, overwatchIds: [], selectedIds: [] }`.
- Si les PC sont insuffisants (`cp < 1`), aucune fenêtre n'est ouverte et le jeu continue sans blocage.
- Accepter (`REACTION_UNJAM`) : débite `1 PC`, incrémente `cpSpent`, remet `jammed: false`, **conserve `overwatch`**, ferme `reaction = null` et journalise l'action (sans jamais relancer la fenêtre).
- Refuser (`REACTION_PASS`) : **conserve `overwatch`** (l'outil reste enrayé), ferme `reaction = null`, sans boucle.
- Dans `src/components/TacticalPrompts.tsx` : bandeau dédié à un appui (`🔧 Désenrayer (1 PC)` / `Laisser enrayé [Espace]`).

---

## P6 — Action combinée « tirer puis avancer » (tout droit uniquement)

### État actuel
- `src/game/actions.ts` et `src/game/engine.ts` : le tir (`SHOOT`) et l'avance (`FWD`) sont deux actions séparées.
- `src/components/MobileControls.tsx`, `src/utils/uxHelpers.ts`, `src/utils/actionVariants.ts` : exposent les actions contextuelles.

### Changements prévus et interprétation retenue
- Ajouter l'action moteur `SHOOT_AND_MOVE` dans `SalvagerActionKind`, `GameAction`, `actions.ts` et `engine.ts`.
- **Calcul du coût en PA** : `getActionCost('SHOOT_AND_MOVE') = RULES.salvagerCosts.shoot + RULES.salvagerCosts.forward` = **2 PA** (1 PA de tir + 1 PA d'avance tout droit). Aucune action gratuite.
- **Exécution** (`salvagerShootAndMove`) :
  1. Vérifie les prérequis de tir direct (arme directe, pas enrayée, munitions, Sporulé en ligne de vue frontale) et un budget >= 2 PA (ou 2 PC en réaction).
  2. Exécute le tir standard sur la cible frontale la plus proche (coût `shoot` = 1 PA).
  3. Tente ensuite d'avancer **tout droit** (`FWD`, sans changement de direction, sans pas de côté, sans diagonale) :
     - Si la case devant est franchissable (et la partie non terminée, Ferrailleur vivant) : paie le coût `forward` (1 PA, soit **2 PA au total**) et effectue le déplacement (avec gestion Boîte Noire / feu / fin de partie).
     - Si l'avance est impossible (mur, porte fermée, unité toujours présente, bord) : le tir reste acquis, l'avance est refusée sans exception, le PA du déplacement non effectué n'est pas débité, et un message non bloquant (`toast` + journal) explique l'obstacle.
- **Interface** :
  - Bouton exposé dans `MobileControls.tsx` uniquement si `checkSalvagerAction(state, m, 'SHOOT_AND_MOVE').ok` et que la case devant est soit libre, soit occupée uniquement par la cible qui vient d'être visée (pour ne pas proposer un bouton inutile face à un mur).
  - Variante de couleur : `'shoot-and-move': 'combat'` dans `src/utils/actionVariants.ts`.

---

## P7 — Comportement des Sporulés : cible la plus proche en vue, jamais de repli quand une proie est à portée de griffe

### État actuel
- `src/game/aiPlanning.ts:439-512` (`planSpored`) : compare `bestAttack.score >= bestMove.score` (`line 509`). Quand `bestAttack.score` est bas (forte exposition à l'Alerte ou Ferrailleur solide au corps-à-corps) et qu'une case d'embuscade (`ambush = +20`) existe, le Sporulé préfère reculer/se cacher plutôt qu'attaquer. De plus, `bestAttack` optimise `attackValue` plutôt que la proximité de la cible.

### Changements prévus
- Dans `planSpored` (`src/game/aiPlanning.ts`) :
  1. **Priorité absolue à l'attaque** : dès qu'au moins une cible est atteignable à portée de griffe pendant l'activation (`bestAttack !== null`), retourner **toujours** `bestAttack` — jamais de repli ni de recherche d'abri quand une proie est à portée.
  2. **Cible la plus proche en vue** : sélectionner `bestAttack` selon l'ordre déterministe suivant :
     - distance d'accès la plus courte (`node.ap` minimal, puis distance de Chebyshev entre `from` et la cible minimale) ;
     - à distance égale : cible en ligne de vue directe prioritaire, puis ordre déterministe par `salvager.code`, `salvager.id`, `node.y`, `node.x`, `node.dir`.
  3. En l'absence de cible atteignable ce tour-ci, conserver la logique d'approche/embuscade existante.

---

## Suivi d'avancement (bilan final)

- [x] P3 — Placement des Sporulés toujours automatique (`c8b3e37`)
- [x] P4 — Tir d'alerte résolu automatiquement (`9cadd51`)
- [x] P5 — Désenrayement proposé automatiquement contre des PC (`4fef62f`)
- [x] P7 — Comportement des Sporulés : cible la plus proche, jamais de repli à portée de griffe (`4e44928`)
- [x] P6 — Action combinée « tirer puis avancer » (`38a3c08`)
- [x] P2 — Zoom par défaut montrant 10 cases de large (`4c05887`)
- [x] P1 — Bords de carte lisibles sur mobile (`c499567`)

### Écarts et décisions prises seul
- **P1** : l'opacité du brouillard tactique a été conservée à `rgba(2, 5, 14, 0.76)` (au lieu de `0.80` envisagé au plan) afin de préserver la compatibilité avec le test existant `src/render/__tests__/entryInfestation.test.ts` ; la distinction hors-carte / plateau est assurée par `#030507` + hachures diagonales et la bordure périmétrique `#94a3b8` (contraste ~8,1:1).
- **P2** : la vérification visuelle sur carte étroite et carte large a été couverte par des calculs exacts de géométrie et de nombre de cases visibles dans `canvasMetrics.test.ts` (aucun serveur dev lancé conformément aux règles de travail).
- **P5** : la proposition immédiate `UNJAM` s'ouvre sur enrayage en tir d'Alerte et également sur enrayage en tir normal si le Ferrailleur n'a plus assez de PA mais dispose de PC.
- **P6** : le coût affiché et exigé au départ est `shoot + forward = 2 PA` ; si l'avance tout droit est bloquée après le tir, seul le tir (`1 PA`) est débité afin de ne pas pénaliser un déplacement non effectué.
- **P7** : une proie atteignable uniquement en traversant des flammes mortelles (`fireSteps > 0` pour un Sporulé non immunisé au feu) reste soumise à l'évaluation de survie afin d'éviter qu'un Sporulé bloqué par le feu ne se suicide (préservant le test `keeps its facing when blocked and across turns`). Correction associée dans `src/game/individuals.ts` (`applyRangedAffinityHit`) qui bornait à tort `baseHit` à 6 quand `rangedHitMod === 0`.
