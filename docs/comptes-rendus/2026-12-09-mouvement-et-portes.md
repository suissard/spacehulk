# Compte-rendu — Mouvement fluide, prévisualisation et gestion des portes

Date : 2026-12-09  
Branche : `feat/mouvement-et-portes` (base `main` = `70500a0`)  
Périmètre : Axes 1 (déplacement fluide & prévisualisation) et 2 (soudure, destruction à distance & bris de porte par la Souche Noueuse).

---

## Journal des commits

| Hash | Message |
| :--- | :--- |
| `2e15c7b` | `docs(mouvement): documenter la conception du mouvement et des portes` |
| `efeb832` | `feat(mouvement): déplacement fluide par chemin et prévisualisation à double validation` |
| `c1b1d65` | `feat(portes): soudure, destruction à distance et bris de porte par la Souche` |
| `bec8f61` | `test: couvrir soudure, tirs sur portes, bris par la Souche et migration v3` |

---

## Axe 1 — Déplacement fluide et prévisualisation

### Réalisations
- **Source unique de vérité (`src/game/movePreview.ts`)** : `planSalvagerMove(state, salvager, tx, ty)` calcule le plus court chemin en `(x, y, dir)` à l'aide des mêmes transitions et coûts que le moteur (`getActionCost`, `canStepTo`, `getLadderPartner`, `getGrapplingSpored`). Les mouvements adjacents en 1 pas restent marqués `isImmediateAdjacentStep: true`. Les déplacements impossibles retournent un diagnostic explicite (PA insuffisants, case occupée, sas fermé/soudé, barrière CEM, agrippement, cloison).
- **Exécution moteur (`src/game/engine.ts`)** : `dispatchGameAction({ type: 'MOVE_TO_TILE', x, y })` exécute étape par étape le plan issu de `planSalvagerMove` (via le helper mutualisé `applyPaidStepOutcome`) et émet un événement visuel `MOVE_PATH` sans poser de verrou `isAnimating`.
- **Animation case par case (`src/render/moveAnim.ts`, `src/render/effects.ts`)** :
  - `MOVE_STEP_DURATION_MS = 150` ms/case (avec `MOVE_TURN_DURATION_MS = 80` ms pour un pivot préalable), interpolation segment par segment sans jamais couper à travers une cloison, courbe d'aisance douce et prise en charge de `reducedMotion`.
  - `chainMoveTrack` raccorde un nouveau trajet enchaîné en cours d'animation depuis la position courante sans bloquer les entrées ni téléporter le pion.
- **Validation non bloquante souris / tactile (`src/utils/movePreviewController.ts`, `src/components/Board.tsx`, `src/hooks/useKeyboard.ts`, `src/render/drawBoard.ts`)** :
  - `drawMovePreviewPath` trace les cases du trajet (vert/neutre + coût PA si possible, rouge + `✕` sinon) et `Board.tsx` affiche un bandeau non bloquant en bas du plateau.
  - Souris : le survol prévisualise automatiquement ; un 1er clic arme la destination, un 2e clic (ou `Entrée`) confirme ; `Échap` annule.
  - Mobile / tactile : pas de survol — le 1er appui arme l'aperçu, le 2e appui sur la même case confirme.
  - Rétrocompatibilité : tout pas adjacent déjà validable en 1 clic (`EXECUTE_ADJACENT`) s'exécute toujours en un seul appui.

### Preuves (tests Axe 1)
- [src/game/__tests__/movePreview.test.ts](file:///home/admini/spacehulk/src/game/__tests__/movePreview.test.ts) (4 tests) : exactitude PA multi-cases et émission `MOVE_PATH`, contournement d'angle avec pivots à coût identique, refus motivés (PA insuffisants, case occupée, sas fermé/soudé), rétrocompatibilité pas adjacent.
- [src/render/__tests__/moveAnim.test.ts](file:///home/admini/spacehulk/src/render/__tests__/moveAnim.test.ts) (3 tests) : suivi strict des cases sans traversée de cloison et atteinte de la destination finale, enchaînement en cours d'animation sans coupure, intégration `updateRenderAnimations` + `reducedMotion`.
- [src/utils/__tests__/movePreviewController.test.ts](file:///home/admini/spacehulk/src/utils/__tests__/movePreviewController.test.ts) (5 tests) : souris (survol + 2 clics / `Entrée`), mobile tactile (pas de survol + 1er tap prévisualise + 2e tap exécute + changement de cible), exécution en 1 appui pour un pas adjacent, annulation `Échap`.

### Écarts mineurs par rapport au document de conception initial
- Le pas d'animation a été nommé `MOVE_STEP_DURATION_MS` (`src/render/moveAnim.ts`) et le champ d'armement `armedTarget` (`src/utils/movePreviewController.ts`), sans impact fonctionnel.

---

## Axe 2 — Gestion des portes

### Réalisations
- **Modèle & règles (`src/game/rules.ts`, `src/game/types.ts`, `src/game/board.ts`)** :
  - Ajout de `RULES.salvagerCosts.weld = 2` et `RULES.door = { baseHp: 30, weldBonusHp: 30 }`.
  - Chaque `Door` possède `open`, `welded?`, `destroyed?`, `hp?`, `maxHp?`, initialisés à la création du plateau et synchronisés sur les sas de 2 cases par `setDoorState`.
- **Souder une porte (`WELD_DOOR` — `src/game/actions.ts`, `src/game/engine.ts`, `src/hooks/useKeyboard.ts`, `src/components/MobileControls.tsx`)** :
  - Ferrailleur adjacent à un sas intact non soudé, coût `2 PA` (bouton contextuel `🔩 Souder` ou touche `B`).
  - Ferme et verrouille le sas (`welded: true`), ajoute `+30 PV` de structure (`60 PV`), bloque `TOGGLE_DOOR`, le déplacement et la ligne de vue des deux camps, ainsi que l'ouverture par les Échos et Sporulés ordinaires.
- **Détruire une porte à distance (`SHOOT_DOOR` — `src/game/pathfinding.ts`, `src/game/d100/adapter.ts`, `src/game/combat.ts`, `src/components/Board.tsx`)** :
  - Les sas fermés ou soudés en ligne de vue frontale (`canSeeDoor`, `getShootableDoorsForSalvager`) sont ciblables au clic sur l'arête ou via le bouton `🎯 Tirer sas`.
  - Résolution via `resolveAttack` avec le profil dédié `buildDoorSnapshot` (`src/game/d100/adapter.ts`) : un sas soudé bénéficie de la structure majorée (`+30 PV`) et d'une résistance renforcée (RD `6` et absorption `25 %` contre RD `3` et `15 %` pour un sas standard). Une fois `hp <= 0`, le sas passe à `{ open: true, destroyed: true, welded: false, hp: 0 }`, dégageant passage, ligne de vue et couverture et déclenchant `checkSalvagerRevealBlips`.
- **Souche Noueuse (« Gros Spore », `spored_brute`) brise les portes (`src/game/catalog/types.ts`, `src/game/catalog/bodies.ts`, `src/game/enemyProfile.ts`, `src/game/aiPlanning.ts`, `src/game/ai.ts`)** :
  - Capacité portée par `canBreakDoors: true` sur `BODY_CATALOG.spored_brute.baseStats` et `EnemyProfile`.
  - `computeSalvagerDistanceField`, `computeSporedReach` et `planSpored` autorisent l'approche des sas bloquants (y compris soudés) et planifient l'étape `BREAK_DOOR`. L'exécution dans `stepAiTurn` consacre le reste du tour de la Souche (`ap = 0`) à détruire le sas bloquant (sans aucun aléa supplémentaire) ; les sas déjà ouverts sont traversés sans destruction.
- **Rendu, infobulle & sauvegarde (`src/render/drawBoard.ts`, `src/components/Board.tsx`, `src/utils/savegame.ts`)** :
  - `drawEdgeDoor` affiche un rendu distinctif pour les sas soudés (plaques orangées + croix de soudure), une jauge de structure en cas de dégâts, et uniquement des montants brisés lorsque le sas est détruit.
  - Le survol d'une porte sur le canvas affiche son état, ses PV de structure et son statut dans une infobulle en haut à droite.
  - `SAVE_VERSION` passe à `4` avec lecture et hydratation automatiques des sauvegardes historiques v2 et v3 (`hp`/`maxHp` par défaut si absents, conservation complète de `welded` et `destroyed`).

### Preuves (tests Axe 2 & intégration)
- [src/game/__tests__/doorsAndBrute.test.ts](file:///home/admini/spacehulk/src/game/__tests__/doorsAndBrute.test.ts) (7 tests) :
  - soudure (débit `2 PA`, verrouillage mutuel Ferrailleurs / Sporulés, refus `TOGGLE_DOOR` & aperçu bloqué) ;
  - contrôles contextuels (`weld-door`, `shoot-door`, `fire` inchangé) ;
  - tirs à distance sur porte (dégâts d100 sur la structure, ouverture passage + vue + pathfinding à la destruction, porte soudée significativement plus résistante) ;
  - Souche Noueuse brisant un sas fermé puis un sas soudé bloquant en y consacrant son tour, respectant une porte déjà ouverte, avec reproductibilité stricte sous graine identique.
- [src/utils/__tests__/savegame.test.ts](file:///home/admini/spacehulk/src/utils/__tests__/savegame.test.ts) : migration des sauvegardes v3 sans champs structure + conservation v4 des sas soudés et détruits.
- Banc de duel (`src/game/__tests__/duel.test.ts`) : 11/11 tests verts, fonctionnement inchangé.

### Écarts mineurs par rapport au document de conception initial
- Plutôt que d'ajouter une entrée de porte dans `D100_BODIES` (ce qui l'exposerait aux sélections aléatoires d'attaquants dans `resolver.test.ts`), le snapshot d100 des portes est construit à la volée par `buildDoorSnapshot(door)` dans `src/game/d100/adapter.ts`.
- Le nombre total de tests exécutés atteint **731 tests sur 102 fichiers** (hausse de +19 tests par rapport aux 712 tests initiaux).

---

## Vérification finale

Commandes exécutées sur le dernier état du code :
- `npm run lint` : vert (0 erreur, 0 avertissement)
- `npm test` : **102 fichiers / 731 tests passés** (0 échec, 0 test ignoré)
- `npm run build` : vert (`build:hooks`, `tsc -b`, `vite build`)

---

## Procédure de vérification visuelle

1. **Prévisualisation & animation fluide (souris)** :
   - Lancer une mission de contrat et sélectionner le premier Ferrailleur.
   - Ouvrir le premier sas devant lui (un seul clic sur le sas ou une case adjacente valide continue d'agir immédiatement).
   - Survolez à la souris une case située 3 à 4 cases plus loin derrière un angle de couloir :
     - **À observer** : un tracé vert contourne l'angle case par case avec une bulle indiquant le coût exact en PA.
   - Survolez une case hors de portée (ou occupée) :
     - **À observer** : le tracé devient rouge et le bandeau inférieur affiche explicitement la raison (`Pas assez de PA…`, `Case occupée…`, etc.).
   - Cliquez une 1re fois sur une case valide distante :
     - **À observer** : le pion ne bouge pas encore, l'aperçu reste armé (`cliquez à nouveau ou Entrée pour confirmer`), aucune fenêtre modale n'apparaît.
   - Cliquez une 2e fois (ou appuyez sur `Entrée`) et cliquez aussitôt une autre case valide sans attendre la fin du glissement :
     - **À observer** : le pion glisse régulièrement de case en case le long du couloir sans traverser les murs, puis enchaîne le second trajet sans blocage des entrées.
2. **Mode mobile / tactile (émulation DevTools)** :
   - Activez le mode tactile du navigateur, appuyez une 1re fois sur une case distante : l'aperçu vert + coût PA apparaît au premier tap ; un 2e tap sur la même case exécute le glissement.
3. **Soudure de porte** :
   - Placez un Ferrailleur avec au moins `2 PA` à côté d'un sas et cliquez sur `🔩 Souder` (ou touche `B`).
   - **À observer** : `2 PA` sont débités, le sas devient brun-orangé barré de croix de soudure, son infobulle au survol indique `🔩 Sas soudé` et `60/60 PV (renforcé)`, et un clic normal dessus ne permet plus de l'ouvrir.
4. **Destruction de porte à distance** :
   - Placez un tireur à Rivetier/Autocanon face à un sas fermé ou soudé et cliquez sur l'arête du sas (ou sur `🎯 Tirer sas`).
   - **À observer** : des traceurs frappent le sas, une jauge de structure apparaît sous le battant jusqu'à `0 PV`, puis le sas disparaît en laissant deux moignons de chambranle gris et une ligne de vue ouverte.
5. **Bris de porte par la Souche Noueuse** :
   - Face à un sas fermé ou soudé, laissez une Souche Noueuse (`spored_brute`) activer son tour :
   - **À observer** : elle se place devant le sas, déclenche une secousse + texte flottant `💥 SAS BRISÉ`, laisse le passage ouvert pour le tour suivant, tandis que les Sporulés ordinaires restent bloqués devant un sas soudé.
