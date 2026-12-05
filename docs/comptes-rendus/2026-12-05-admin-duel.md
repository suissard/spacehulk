# Compte rendu — Banc d’analyse « Duel en couloir » (`/admin/duel`)

- **Branche** : `feat/admin-duel` (depuis `main` = `b32e6f4`)
- **Date** : 2026-12-05

---

## Étape 0 — Conception (`06ff267`)

- Rédaction de [`docs/admin-duel.md`](../admin-duel.md) :
  - géométrie du couloir rectiligne et étanche de largeur 1 case (`rows = 3`, `cols = K + D + 2`), placement en file indienne et garantie de distance exacte au tour 1 (`1..12`), cas limites `D = 1` et `D = 12` ;
  - adaptateur de politique d’IA propre au banc (Alerte si `> 2` cases, sinon tir/mêlée sans Alerte), sans modification de `src/game/salvagerAi.ts` ni de `src/game/sim/runMatch.ts` ;
  - déterminisme par graines `1..N`, limites de représentativité du banc, et spécification du tableau croisé (IC de Wilson à 95 %, code couleur `< 40 %` / `40–60 %` / `> 60 %`).

---

## Étape 1 — Module pur de duel (`0020a37`)

- Création de [`src/game/sim/duel.ts`](../../src/game/sim/duel.ts) :
  - `buildDuelMission(config)` : construit la mission-couloir sans sas, sans échelle et sans point d’entrée ;
  - `createDuelInitialState(config)` : initialise les Ferrailleurs (1 à 5) et la monstruosité choisie parmi les 6 presets à la distance exacte ;
  - `chooseDuelSalvagerAction(state, policy)` : applique la règle d’Alerte `> 2` cases et délègue `≤ 2` cases avec masquage de l’Alerte ;
  - `runDuel(config)` : joue la rencontre complète et renvoie `DuelResult` (vainqueur, issue, tours, pertes des deux camps, tirs, tirs d’Alerte, mises en Alerte, mêlées).
- Tests unitaires dans [`src/game/__tests__/duel.test.ts`](../../src/game/__tests__/duel.test.ts) (8 tests verts : validation des bornes, distances `1, 2, 5, 12`, étanchéité du couloir, règle d’Alerte `> 2` vs `≤ 2`, déterminisme et couverture des 6 monstruosités).

---

## Étape 2 — Calcul du tableau croisé (`042018c`)

- Création de [`src/game/sim/duelMatrix.ts`](../../src/game/sim/duelMatrix.ts) :
  - `aggregateDuelCell`, `buildDuelMatrix`, `expandDuelTasks`, `runDuelMatrix` ;
  - réutilisation de `wilson` (`src/game/sim/aggregate.ts`) pour les intervalles de confiance à 95 %.
- Tests unitaires dans [`src/game/__tests__/duelMatrix.test.ts`](../../src/game/__tests__/duelMatrix.test.ts) (4 tests verts : dimensions lignes × colonnes, agrégation exacte, cohérence des bornes Wilson, dépliage déterministe `1..N`).

---

## Étape 3 — Page d’administration `/admin/duel` (`42ebcec`)

- Déclaration de `ROUTES.adminDuel` (`/admin/duel`), entrée `ADMIN_NAV_ITEMS` et métadonnées `adminOnly: true` dans [`src/domain/routes.ts`](../../src/domain/routes.ts).
- Chargement paresseux (`React.lazy`) sous `AdminGuard` dans [`src/router/routeObjects.ts`](../../src/router/routeObjects.ts).
- Extension de [`src/workers/simWorker.ts`](../../src/workers/simWorker.ts) (`type: 'runDuel'`) et création de [`src/hooks/useDuelRunner.ts`](../../src/hooks/useDuelRunner.ts) (pool de Web Workers + repli par lots asynchrones `< 80 ms` par tranche si `Worker` est indisponible).
- Création de [`src/pages/admin/DuelPage.tsx`](../../src/pages/admin/DuelPage.tsx) :
  - gestion multi-troupes (ajout, duplication, suppression, nom éditable, 5 emplacements dotation + armure via `CompositionTable`) ;
  - sélection monstruosité (« Les 6 monstruosités » par défaut), distance (`1..12`), itérations (`40` par défaut, plafond `200`), barre de progression et annulation ;
  - états vides et erreurs explicites ;
  - tableau croisé avec icônes/noms, taux + IC 95 %, code couleur rouge/ambre/vert, et panneau de détail au clic.
- Tests de rendu dans [`src/pages/admin/__tests__/DuelPage.test.ts`](../../src/pages/admin/__tests__/DuelPage.test.ts) et mise à jour de [`src/router/__tests__/adminAccess.test.ts`](../../src/router/__tests__/adminAccess.test.ts).

---

## Étape 4 — Vérification par simulation réelle

Exécution réelle via `runDuelMatrix` : **1 troupe standard** (`DEFAULT_SQUAD_LOADOUT`, 5 Ferrailleurs) contre les **6 monstruosités**, à **6 cases**, sur **20 itérations** (`graines 1..20`) :

| Monstruosité | Victoires | Taux (IC 95 %) | Tours moy. | Pertes Ferr. | Pertes Monstr. | Mises en Alerte | Tirs (dont Alerte) | Mêlées |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sporulé Infesté (`spored`) | 20/20 | 100 % (84–100 %) | 1,00 | 0,00 | 1,00 | 3,00 | 2,25 (2,25) | 0,00 |
| Sporulé Agrippeur (`spored_grappler`) | 20/20 | 100 % (84–100 %) | 1,00 | 0,00 | 1,00 | 3,00 | 2,25 (2,25) | 0,00 |
| Rampant Filandreux (`spored_creeper`) | 20/20 | 100 % (84–100 %) | 1,00 | 0,00 | 1,00 | 3,00 | 2,30 (2,30) | 0,00 |
| Rampant Voilé (`spored_creeper_veiled`) | 20/20 | 100 % (84–100 %) | 1,00 | 0,00 | 1,00 | 3,00 | 2,30 (2,30) | 0,00 |
| Souche Noueuse (`spored_brute`) | 20/20 | 100 % (84–100 %) | 2,05 | 0,00 | 1,00 | 7,00 | 5,75 (5,70) | 0,00 |
| Mycète-Mère (`mycelium_mother`) | 20/20 | 100 % (84–100 %) | 1,60 | 0,90 | 1,00 | 4,35 | 6,65 (6,40) | 1,15 |

- À **6 cases**, la troupe standard entre systématiquement en Alerte dès le tour 1 (`3,00` à `7,00` mises en Alerte par duel) ; aucune interruption (`aborted = 0`).
- À **2 cases** en 1 contre 1 (`runDuel({ distance: 2, attackerCount: 1, monstrosity: 'spored', seed: 1 })`), `overwatchEntered = 0` : aucune mise en Alerte n’est déclenchée.

---

## Écarts et limites

- **File indienne de 5 Ferrailleurs** : dans un couloir de largeur 1 case, seul le Ferrailleur de tête dispose d’une ligne de vue directe tant qu’il est vivant (les unités occupées bloquent la ligne de vue). Les troupes de 5 Ferrailleurs écrasent facilement une monstruosité isolée à 6 cases grâce à la relève en file indienne.
- **Équipement sans Alerte** : les unités équipées uniquement de mêlée ou du chalumeau ne peuvent pas entrer en Alerte à `> 2` cases ; la politique les place en `GUARD` sans avancer, en attendant que la monstruosité réduise la distance.
- **Portée du banc** : aucun couvert, aucun sas, aucun renfort ni objectif de contrat ; les résultats mesurent uniquement une rencontre frontale pure.
