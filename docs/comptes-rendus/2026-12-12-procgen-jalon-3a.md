# Compte-rendu Jalon 3a — Missions `ASSASSINATION` et `SECURE`

- **Date** : 2026-12-12
- **Branche** : `feat/procgen-jalon-3a` (depuis `main` = `b18721a`)
- **Objectif** : implémenter de bout en bout les deux types de contrat manquants — `ASSASSINATION` (Cible Alpha en salle dédiée) et `SECURE` (scellement définitif de brèches via `SEAL_SPAWN`) — sans modifier à l'octet près les 50 cartes de référence `1..50`.

---

## 1. Étapes et historique des commits

| Étape | Commit | Périmètre |
| :--- | :--- | :--- |
| 1. Cœur moteur & transverses | `59718a0` | `types.ts`, `rules.ts`, `noise.ts`, `board.ts`, `actions.ts`, `victory/` (`assassination.ts`, `secureSpawns.ts`, `extractAfterObjective.ts`, `index.ts`), `engine.ts`, `savegame.ts`, `sim/aggregate.ts`, `ExperimentResultsPanel.tsx`, `MissionsPage.tsx` |
| 2. Générateur & contrat 1..50 | `f3b6e9d` | `generator/naming.ts`, `generator/blueprint.ts`, `generator/adapter.ts`, `generator/validation.ts`, `generator/fallback.ts`, `generator/segments/library.ts`, `carve.ts`, `index.ts`, `assemble.ts` |
| 3. IA ennemis & escouade | `5f05c52` | `ai.ts` (`REINFORCE` et `BLIPS` ignorent les brèches scellées), `salvagerAi.ts` (`pickPrimary`, `goalFor`, `sporedValue`, `threatDirection`, `SEAL_SPAWN`, `isSprinter`, `getObjectiveRunnerId`) |
| 4. Rendu, UI, raccourcis & URL | `a8ae598` | `render/drawUnits.ts`, `render/entryInfestation.ts`, `render/drawBoard.ts`, `render/effects.ts`, `Board.tsx`, `EnemyInfoCard.tsx`, `MobileControls.tsx`, `useKeyboard.ts`, `uxHelpers.ts`, `actionVariants.ts`, `gameUrlSeed.ts`, `simMapForm.ts`, `MapEditorPage.tsx` |
| 5. Tests & exposition libellés | `15736cd` | `missionsAssassinationSecure.test.ts`, mise à jour `generator.test.ts` et `segmentGenerator.test.ts`, export `WIN_TYPE_LABELS` dans `sim/aggregate.ts` |
| 6. Documentation & compte-rendu | *(ce commit)* | [`docs/missions-assassination-et-secure.md`](../missions-assassination-et-secure.md) et le présent compte-rendu |

*(Le hash final du commit de documentation est visible via `git log --oneline main..HEAD`.)*

---

## 2. Preuves techniques et vérifications

### Comparaison des 50 empreintes historiques (`1..50`)
- `git diff main -- src/game/__fixtures__/procgenBaseline50.ts` : **aucune modification** du fichier de référence.
- Exécution de [`src/game/__tests__/procgenBaseline50.test.ts`](../../src/game/__tests__/procgenBaseline50.test.ts) : **vert** (chaque graine `1..50` produit exactement la même `MissionDef` et le même `hashBlueprint` qu'avant le jalon 3a).
- Vérification dédiée dans [`src/game/__tests__/missionsAssassinationSecure.test.ts`](../../src/game/__tests__/missionsAssassinationSecure.test.ts) :
  - les graines `1..50` ne tirent que parmi les 4 types historiques (`PURGE_ROOM`, `KILL_COUNT`, `BOX_RETRIEVAL`, `SURVIVE_TURNS`) ;
  - les graines `51..120` incluent `ASSASSINATION` et `SECURE`.

### Couverture fonctionnelle ajoutée ([`missionsAssassinationSecure.test.ts`](../../src/game/__tests__/missionsAssassinationSecure.test.ts))
- **Déterminisme** : même graine ⇒ même salle `BOSS_ROOM` (≥ 16 cases praticables), même Boss (`mycelium_mother` ou `spored_brute`), même escorte, mêmes brèches `SECURE` (3 à 5 brèches toutes atteignables en BFS depuis le déploiement et espacées d'au moins 6 cases entre extrêmes).
- **`ASSASSINATION`** : tuer l'escorte ou une autre `mycelium_mother` non-Boss ne valide pas la victoire ; abattre l'entité suivie par `state.bossId` déclenche la victoire (ou `objectiveComplete = true` suivi de l'extraction quand `isExtractionAtEntry === false`).
- **`SECURE`** :
  - refus explicites de `SEAL_SPAWN` sur brèche hors de portée, PA insuffisants (< `2 PA`), brèche occupée par un ennemi, ou brèche déjà scellée ;
  - preuve moteur sur `ai.ts` (`initAiTurn` / `runAiTurnToCompletion` / `stepAiTurn`) : une brèche scellée bloque effectivement `REINFORCE` et les Échos en réserve `blipReserve` sans consommer le vivier fongique ni produire aucun Écho/Sporulé sur cette brèche ;
  - victoire déclenchée uniquement lorsque `sealedEntries.length >= winTarget`.
- **IA escouade (`salvagerAi`)** : `chooseSalvagerAction` / `playSalvagerTurn` réduisent la distance ou engagent le Boss dès le tour 1 en `ASSASSINATION`, et exécutent `SEAL_SPAWN` jusqu'à la victoire en `SECURE`.
- **Sauvegardes** : round-trip complet `serializeGame` → `parseSavedSession` pour `ASSASSINATION` (`bossId`, `bossRoomTiles`, victoire post-rechargement) et `SECURE` (`sealedEntries` et blocage post-rechargement), ainsi que chargement rétrocompatible sans erreur d'une sauvegarde dépourvue de `bossId` et `sealedEntries`.

### Suites exécutées
- `npm run lint` : **0 erreur**.
- `npm test` : **120 fichiers de test / 851 tests passés** (base précédente : 838 tests, `+13` tests, 0 échec, 0 ignoré).
- `npm run build` (`build:hooks && tsc -b && vite build`) : **vert** sans erreur TypeScript ni bundle.

---

## 3. Décisions et écarts éventuels

- **Extraction au sas par défaut (`isExtractionAtEntry`)** : identique aux types `PURGE_ROOM`, `KILL_COUNT` et `SURVIVE_TURNS`, les contrats `ASSASSINATION` et `SECURE` déclenchent la victoire dès la complétion de l'objectif lorsque `isExtractionAtEntry !== false`, tout en supportant nativement l'extraction distante (`&extraction=distant`) via `markObjectiveComplete` et `extractAfterObjective`.
- **Ajustement de tests générateur existants** : dans [`src/game/__tests__/generator.test.ts`](../../src/game/__tests__/generator.test.ts) et [`src/game/__tests__/segmentGenerator.test.ts`](../../src/game/__tests__/segmentGenerator.test.ts), l'assertion sur le nombre de `WinType` distincts observés sur les graines `1..200` (et `1..150`) est passée de `4` à `6` puisque les graines `> 50` tirent désormais aussi `ASSASSINATION` et `SECURE`, et l'invariant de déploiement sûr au tour 1 autorise la présence pré-placée du Boss (tout en exigeant une distance BFS `>= 8` comme pour les Échos et 0 Écho révélé).

---

## 4. Procédure de vérification visuelle

Lancer un serveur local (`npm run dev`, sans le laisser actif après test) et ouvrir les URL suivantes dans le navigateur :

1. **`ASSASSINATION` (extraction immédiate après élimination)** :
   - URL : `/jeu?seed=77&type=ASSASSINATION`
   - À vérifier visuellement :
     - HUD : objectif `Éliminer …` puis `Cible Alpha : XX/XX PV` (icône `🎯` dans le sélecteur/archives).
     - Plateau : salle `BOSS_ROOM` teintée (`ANTRE ALPHA`) éloignée du déploiement, Boss nettement plus grand (`1.18×`) avec halo carmin, crochets d'angle dorés et écusson `✦` (y compris si le mode épuré est activé) ; badge `CIBLE` dans `EnemyInfoCard` au survol.
   - Variante avec extraction obligatoire : `/jeu?seed=77&type=ASSASSINATION&extraction=distant` (fait apparaître la zone d'extraction verte distante et la bannière `Objectif accompli — Rejoindre la zone d'extraction` après la mort du Boss).

2. **`SECURE` (scellement des brèches)** :
   - URL : `/jeu?seed=88&type=SECURE`
   - À vérifier visuellement :
     - HUD : `Brèches scellées : 0/M` (icône `🔒`).
     - Plateau : 3 à 5 brèches actives vert acide accessibles depuis le réseau principal ; à portée avec ≥ 2 PA, apparition de la pastille `🔒 2 PA`, du bouton contextuel `🔒 Sceller` et du raccourci clavier `K`.
     - Au survol d'une brèche non scellable (trop loin, < 2 PA, occupée), affichage explicite du motif de refus dans la fiche haut-droite.
     - Une fois scellée, la brèche affiche une barricade métallique en croix avec loquet cyan/acier (`drawSealedEntryVisual`), distincte des brèches vertes actives et lisible même hors ligne de vue et en mode épuré ; la barre `Tour Verdure` n'engendre aucun renfort sur les brèches scellées.
