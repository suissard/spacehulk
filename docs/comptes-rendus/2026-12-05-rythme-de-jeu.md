# Compte rendu — Rythme de jeu (P1 à P7)

Date : 2026-12-05
Branche : `feat/rythme-de-jeu` (depuis `main` = `d964607`)
Plan associé : `docs/rythme-de-jeu.md` (`af98e85`)

Tous les points **P1 à P7** ont été livrés dans l'ordre imposé (P3 → P4 → P5 → P7 → P6 → P2 → P1), avec un commit dédié par point et les trois validations (`npm run lint`, `npm test`, `npm run build`) vertes à chaque étape. Aucun paquet npm ajouté, aucun serveur lancé, aucun `git push`.

---

## P3 — Placement des Sporulés toujours automatique (`c8b3e37`)
Dans `src/game/ai.ts`, `convertBlipToSpored` ne crée plus `state.placement` : dès qu'un Écho est révélé, les Sporulés supplémentaires sont placés immédiatement par `pickAutoPlacementTile` (priorité aux cases hors de vue des Ferrailleurs, puis distance maximale, puis ordre `(y, x)` déterministe). Les cas limites (aucune case libre, plusieurs échos révélés d'affilée dans `checkSalvagerRevealBlips`) sont résolus sans jamais bloquer le jeu, avec un message non bloquant dans le journal (« 📡 Écho révélé : N Sporulés ! »). Le bandeau manuel de placement a été retiré de `src/components/TacticalPrompts.tsx`.
- **Tests** : `src/game/__tests__/ai.test.ts` — 2 tests existants ajustés car ils encodaient l'ancien placement manuel (`placement.remaining === 2` et `spored.length === 1` après révélation d'un écho de valeur 2), + nouveau test de révélation de plusieurs échos d'affilée et de déterminisme ; le test « aucune case libre » reste vert.

## P4 — Tir d'alerte résolu automatiquement par tous les tireurs éligibles (`9cadd51`)
Dans `src/game/ai.ts`, `getEligibleOverwatchSalvagers` (désormais exportée) trie les Ferrailleurs éligibles de manière déterministe : du plus proche au plus loin (distance de Chebyshev, puis Manhattan), puis par code d'emplacement (`code`) et `id`. Les fonctions `endCpReaction` et `afterSporedAction` n'ouvrent plus l'étape interactive `OVERWATCH` : tous les tireurs éligibles rejoignent directement `ai.overwatchQueue` et tirent successivement sans aucune question. Le panneau « Alertes croisées » a été retiré de `src/components/TacticalPrompts.tsx`. Aucune consommation supplémentaire de PA ou de PC.
- **Tests** : `src/game/__tests__/cahierDesCharges.test.ts` — remplacement du test qui encodait l'ancienne sélection manuelle (`REACTION_TOGGLE_SHOOTER`) par un test moteur avec 3 Ferrailleurs en Alerte dont 2 éligibles et 1 sans ligne de vue, vérifiant que les 2 éligibles tirent dans l'ordre déterministe sans étape interactive et que le 3e ne tire pas.

## P5 — Désenrayement proposé automatiquement contre des PC, sans casser l'Alerte (`4fef62f`)
Ajout de l'étape de réaction `stage: 'UNJAM'` (avec `unjamSalvagerId`) dans `src/game/types.ts` et de l'action `REACTION_UNJAM` dans `src/game/engine.ts`. Dès qu'une arme s'enraye (en tir d'Alerte dans `src/game/ai.ts`, ou en tir normal sans PA restant dans `src/game/engine.ts`) et que `cp >= RULES.salvagerCosts.unjam`, la fenêtre à un appui s'ouvre immédiatement dans `src/components/TacticalPrompts.tsx` (`🔧 Désenrayer (1 PC)` / `Laisser enrayé [Espace]`), avec support clavier (`src/hooks/useKeyboard.ts`, `src/router/AppLayouts.tsx`) et IA (`src/game/salvagerAi.ts`). Accepter débloque l'outil, débite 1 PC, incrémente `cpSpent` et conserve `overwatch` ; refuser conserve `overwatch` sans relancer la fenêtre ; si les PC manquent, rien n'est proposé.
- **Tests** : `src/game/__tests__/cahierDesCharges.test.ts` — test moteur couvrant (a) enrayage en Alerte + PC disponibles ⇒ proposition immédiate, acceptation (débloqué, PC débités et tracés, `overwatch` conservé), refus (`overwatch` conservé, pas de boucle) ; (b) PC insuffisants ⇒ aucune proposition, jeu non bloqué.

## P7 — Comportement des Sporulés : cible la plus proche, jamais de repli à portée de griffe (`4e44928`)
Dans `src/game/aiPlanning.ts`, `planSpored` sélectionne désormais `bestAttack` de façon déterministe en priorisant les attaques sans traversée de feu, puis le coût d'accès minimal (`node.ap + atk.cost`), puis la distance géométrique minimale (Chebyshev), puis le score tactique à cible égale (ce qui préserve l'attaque de flanc à coût égal) ou l'ordre `code` / `id`. Dès qu'une cible est atteignable hors flammes mortelles, `planSpored` retourne systématiquement `bestAttack` sans jamais se replier ni chercher d'abri.
- **Correctif connexe** : `applyRangedAffinityHit` dans `src/game/individuals.ts` bornait `baseHit` à `6` même lorsque `rangedHitMod === 0`, ce qui annulait la surcharge de test `hit: 7` dans `src/game/__tests__/simulation.test.ts` (révélé par le changement de trajectoire IA). Retourner `baseHit` tel quel quand `mod === 0` corrige ce bug latent.
- **Tests** : tous les tests existants d'IA restent verts ; 2 nouveaux tests ajoutés dans `src/game/__tests__/ai.test.ts` (cible la plus proche attaquée en priorité face à une cible plus faible et plus loin ; aucune fuite vers une case abritée quand une proie est à portée de griffe).

## P6 — Action combinée « tirer puis avancer » (`38a3c08`)
Ajout de `SHOOT_AND_MOVE` dans `src/game/types.ts`, `src/game/actions.ts` et `src/game/engine.ts`. Coût : `getActionCost('SHOOT_AND_MOVE') = RULES.salvagerCosts.shoot + RULES.salvagerCosts.forward = 2 PA` (aucune action gratuite). L'action effectue le tir standard sur le Sporulé visible le plus proche, puis tente une avance d'une case tout droit (`FWD`, sans changement de direction ni pas de côté). Si un obstacle bloque l'avance, le tir reste acquis, l'avance est refusée sans exception avec un message non bloquant (`toast` + journal) et seul le PA du tir est débité. Bouton `🔥→ Tir & Avance` exposé dans `src/components/MobileControls.tsx` avec `variant="combat"` (`src/utils/actionVariants.ts`), uniquement lorsque l'action est possible et pertinente (`src/utils/uxHelpers.ts`).
- **Tests** : `src/game/__tests__/combat.test.ts` (tir + avance réussis pour 2 PA ; obstacle devant ⇒ tir effectué, avance refusée, toast non bloquant, 1 PA débité ; refus à 1 PA) et `src/components/__tests__/actionVariants.test.ts` (`'shoot-and-move' => 'combat'`).

## P2 — Zoom par défaut montrant 10 cases de large (`4c05887`)
Ajout de `DEFAULT_VISIBLE_COLS = 10`, `computeDefaultZoomScale`, `computeZoomPresets` et `clampZoomIndex` dans `src/render/canvasMetrics.ts`. Sur toute carte de largeur > 10 cases, le niveau par défaut règle l'échelle pour afficher environ 10 cases en largeur (en portrait comme en paysage), encadré par des paliers de dézoom (carte entière, ~15 cases) et de zoom (~7 cases). Sur une carte ≤ 10 cases, la carte entière est affichée sans zoom forcé (`scale = 1`). Dans `src/components/Board.tsx`, le zoom revient au défaut à chaque changement de contrat/dimensions, conserve le centre de vue lors des zooms manuels et recentre sur le Ferrailleur sélectionné.
- **Tests** : `src/render/__tests__/canvasMetrics.test.ts` — test unitaire vérifiant le nombre de cases visibles (~10) en portrait (380×560) et paysage (1200×700) sur une carte large (24×16), la présence de paliers de dézoom et de zoom, et l'absence de zoom forcé sur une carte étroite (8×8).

## P1 — Bords de carte lisibles sur mobile (`c499567`)
Ajout des tokens `--board-void: #030507` et `--board-perimeter: #94a3b8` dans `src/styles/tokens.css`. Dans `src/render/drawBoard.ts`, le fond hors-carte est rempli en `#030507` avec hachures diagonales discrètes (`rgba(148, 163, 184, 0.09)`), et `drawBoardPerimeter` trace une bordure périmétrique épaisse (`#94a3b8`, `>= 2,5 px`, distincte des murs `#334155` et des portes) sur toutes les arêtes donnant sur le hors-carte, **après** le brouillard tactique et **avant** les portes, unités et libellés de porte. Le contraste bord/hors-carte passe de **~1,9:1** (`#334155` sur `#08090a`) à **~8,1:1** (`#94a3b8` sur `#030507`, et ~6,9:1 sur les tuiles sombres `#101419`). Bordure du canvas renforcée dans `src/components/Board.tsx`.
- **Tests** : `src/render/__tests__/boardPerimeter.test.ts` — vérification du ratio de contraste WCAG et test de rendu sur contexte mocké à 16 px (mobile 390 px sans zoom) et 40 px (bureau / zoomé) confirmant l'ordre fond → hachures → brouillard → bordure périmétrique.

---

## Points arbitrés seul
1. **P6 (coût en cas d'avance bloquée)** : 2 PA sont requis pour déclencher `SHOOT_AND_MOVE`, mais si l'avance tout droit échoue après le tir, seul le PA du tir (`1 PA`) est consommé pour ne pas pénaliser le joueur d'un déplacement refusé.
2. **P2 (paliers de zoom)** : paliers dynamiques `[vue entière, ~15 cases (si cols > 15), ~10 cases (défaut), ~7 cases]` sur grandes cartes, et `[1, 1.4, 1.85]` avec défaut à `1` sur les cartes ≤ 10 cases.
3. **P1 (brouillard tactique)** : opacité du brouillard maintenue à `rgba(2, 5, 14, 0.76)` pour ne pas casser `entryInfestation.test.ts`, le gain de lisibilité étant porté par le hors-carte `#030507` hachuré et le périmètre `#94a3b8` (8,1:1).
4. **P7 (flammes mortelles)** : un Sporulé non immunisé au feu ne se jette pas dans une case en flammes pour attaquer si le coût de survie rend l'action suicidaire, tout en attaquant systématiquement dès qu'une proie est atteignable sans feu.
5. **P5 (portée de la proposition `UNJAM`)** : déclenchée lors d'un enrayage en tir d'Alerte et également lors d'un enrayage en tir normal quand le Ferrailleur n'a plus assez de PA mais dispose de PC.
6. **`enemyComposition.test.ts`** : aucun timeout constaté sur les exécutions, aucun ajustement de timeout n'a donc été nécessaire.
