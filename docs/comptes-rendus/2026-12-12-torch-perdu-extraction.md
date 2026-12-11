# Compte-rendu — Perte du chalumeau et extraction de secours (`FAILED_EXTRACTED`)

- **Date** : 2026-12-12
- **Branche** : `feat/torch-perdu-extraction` (depuis `main` = `883e799`)
- **Objectif** : transformer `TORCH_LOST` d'une défaite immédiate en état `objectiveImpossible`, permettre aux survivants de s'extraire en échec (`FAILED_EXTRACTED`) avec le comportement IA dédié, et mesurer l'impact réel sur les graines `PURGE_ROOM` problématiques.

---

## 1. Historique des commits

| Étape | Commit | Périmètre |
| :--- | :--- | :--- |
| 1. Mécanique, UI, sauvegarde & agrégateur | `837867e` | `types.ts`, `engine.ts`, `victory/*`, `savegame.ts`, `uxHelpers.ts`, `Hud.tsx`, `EndDialog.tsx`, `Board.tsx`, `drawBoard.ts`, `sim/runMatch.ts`, `sim/aggregate.ts`, `sim/calibration.ts`, `simCharts.tsx` |
| 2. IA escouade (repli d'urgence) | `8a9e72c` | `src/game/salvagerAi.ts` (`emergencyRetreating`, rupture de combat, couverture arrière, combat si encerclée, correctifs `!door.welded` et `getGrapplingSpored` dans `planPath`) |
| 3. Couverture de tests | `8871e52` | `torchLostExtraction.test.ts`, `hudImpossibleObjective.test.ts`, `engine.test.ts`, `simulation.test.ts`, `calibration.test.ts` |
| 4. Documentation & mesure | *(ce commit)* | [`docs/torch-perdu-extraction.md`](../torch-perdu-extraction.md) et le présent compte-rendu |

---

## 2. Mesure comparative avant/après sur `PURGE_ROOM` (`12` graines, `120` parties)

Protocole identique à [`2026-12-12-corpus-v2.md`](./2026-12-12-corpus-v2.md) : `getProceduralMission(seed)` suivi de `10` simulations (`deriveSubSeed(seed * 101, 'SIM' | 'LOOT', i)`, `lootAttemptRatio: 0.5`, politique `prudent`, `reactions: true`, plancher à `2` secteurs hors palier 1 maintenu intact).

- **Avant** : chiffres mesurés sur `main` (`883e799`) dans `2026-12-12-corpus-v2.md` (où la perte de Zora terminait la partie instantanément en `TORCH_LOST`).
- **Après** : même protocole sur `feat/torch-perdu-extraction` (`0` refus moteur, `0` partie `ABORTED`, `0` `forcedEnd` sur les `120` parties).

Légende des colonnes : `V` = victoires (`VICTORY`), `FE` = échecs extraits (`FAILED_EXTRACTED`), `SW` = massacres (`SQUAD_WIPED`), `TO` = limite de tours (`TURN_LIMIT`), `TL` = parties ayant subi la perte du chalumeau (`objectiveImpossibleReason === 'TORCH_LOST'`), `Surv. échec` = total de Ferrailleurs survivants comptabilisés en fin de partie sur les échecs.

| Graine | Palier | Secteurs | Extraction | `W` (`Avant → Après`) | `L` (`Avant → Après`) | Tours (`Avant → Après`) | `D` (`Avant → Après`) | Issues Après (`V / FE / SW / TO`) | `TL` → `FE` | `Surv. échec` | Rejet `W < 15 %` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `#1` | 1 | 1 | Distante | 100,0 % → **100,0 %** | 10,0 % → **10,0 %** | 7,20 → **7,20** | 10,73 → **10,73** | `10 / 0 / 0 / 0` | `0 → 0` | `0` | Non → Non |
| `#6` | 2 | 2 | Entrée | 100,0 % → **100,0 %** | 24,0 % → **24,0 %** | 10,80 → **10,80** | 16,81 → **16,81** | `10 / 0 / 0 / 0` | `0 → 0` | `0` | Non → Non |
| `#12` | 3 | 3 | Entrée | 90,0 % → **90,0 %** | 42,0 % → **44,0 %** | 12,00 → **12,00** | 26,72 → **27,39** | `9 / 0 / 1 / 0` | `1 → 0` | `0` | Non → Non |
| `#15` | 3 | 2 | Distante | 40,0 % → **40,0 %** | 42,0 % → **56,0 %** | 6,40 → **7,20** | 46,89 → **52,26** | `4 / 4 / 2 / 0` | `6 → 4` | `7` | Non → Non |
| **`#21`** | 4 | 3 | Distante | 20,0 % → **20,0 %** | 40,0 % → **48,0 %** | 7,70 → **8,60** | 56,30 → **59,15** | `2 / 6 / 2 / 0` | **`6 → 6`** | **`18`** | Non → Non |
| `#24` | 4 | 3 | Distante | 40,0 % → **40,0 %** | 60,0 % → **62,0 %** | 16,80 → **17,10** | 56,00 → **56,73** | `4 / 1 / 4 / 1` | `2 → 1` | `5` | Non → Non |
| **`#30`** | 4 | 2 | Entrée | 0,0 % → **0,0 %** | 78,0 % → **96,0 %** | 9,00 → **9,90** | 77,72 → **83,47** | `0 / 1 / 9 / 0` | `7 → 1` | `2` | **Oui → Oui** |
| `#32` | 4 | 2 | Entrée | 20,0 % → **20,0 %** | 50,0 % → **52,0 %** | 9,10 → **9,70** | 60,20 → **60,68** | `2 / 5 / 3 / 0` | **`5 → 5`** | **`16`** | Non → Non |
| **`#47`** | 5 | 2 | Distante | 0,0 % → **0,0 %** | 64,0 % → **82,0 %** | 7,30 → **8,20** | 73,85 → **79,38** | `0 / 3 / 7 / 0` | `7 → 3` | **`9`** | **Oui → Oui** |
| **`#52`** | 5 | 2 | Entrée | 0,0 % → **0,0 %** | 46,0 % → **68,0 %** | 11,10 → **12,70** | 68,50 → **75,81** | `0 / 5 / 5 / 0` | `9 → 5` | **`16`** | **Oui → Oui** |
| **`#69`** | 5 | 3 | Distante | 0,0 % → **0,0 %** | 64,0 % → **100,0 %** | 8,00 → **9,60** | 72,42 → **84,64** | `0 / 0 / 10 / 0` | `8 → 0` | `0` | **Oui → Oui** |
| **`#74`** | 5 | 2 | Entrée | 20,0 % → **20,0 %** | 64,0 % → **90,0 %** | 11,90 → **12,80** | 65,71 → **73,93** | `2 / 0 / 8 / 0` | `6 → 0` | `0` | Non → Non |
| **Sous-total (6 graines cibles)** | `4–5` | — | — | **6,67 % → 6,67 %** | **59,33 % → 80,67 %** | **9,17 → 10,30** | **69,08 → 76,06** | `4 / 15 / 41 / 0` | **`43 → 15`** | **`45`** | **4/6 → 4/6** |
| **Total (12 graines)** | `1..5` | — | — | **35,83 % → 35,83 %** | **47,00 % → 60,33 %** | **9,44 → 10,27** | **54,32 → 59,46** | `43 / 25 / 51 / 1` | **`57 → 25`** | **`73`** | **4/12 → 4/12** |

---

## 3. Analyse des écarts et constat sur le plancher à 2 secteurs

### Pourquoi `W` est strictement identique et pourquoi `L` / `Tours` / `D` montent sur certaines graines

1. **Aucune victoire déguisée (`W` inchangé à `35,83 %`)** : la perte du chalumeau avant l'incinération de tous les secteurs rend toujours la victoire impossible. Les `25` extractions réussies après perte du chalumeau sont comptabilisées comme **`FAILED_EXTRACTED`** (échec du contrat), jamais comme victoires.
2. **Effet de la fin de l'arrêt instantané sur `L`, `Tours` et `D`** : auparavant, la mort de Zora figeait instantanément la partie (`GAMEOVER`), comptabilisant comme « vivants » des Ferrailleurs encore coincés au cœur de l'épave. Désormais, la partie continue et l'escouade doit **réellement traverser l'épave sous feu ennemi** pour atteindre l'extraction :
   - Cela rallonge logiquement la durée moyenne des parties ayant perdu le chalumeau (`9,44 → 10,27` tours au total ; `+0,8` à `+1,6` tour sur `#15, #21, #30, #47, #52, #69, #74`).
   - Sur les graines où le repli réussit bien (`#21` : **`6/6`** `TL → FE`, `18` survivants ; `#32` : **`5/5`**, `16` survivants ; `#15` : **`4/6`**, `7` survivants ; `#52` : **`5/9`**, `16` survivants ; `#47` : **`3/7`**, `9` survivants), une large part des escouades évite le massacre et sauve ses survivants (`25 / 57` pertes de chalumeau = **`43,9 %`** converties en `FAILED_EXTRACTED`, sauvant `73` Ferrailleurs au total sur les échecs).
   - À l'inverse, lorsque les survivants étaient déjà submergés au moment où Zora tombe (`#30` : `1/7`, `#69` : `0/8`, `#74` : `0/6`), le repli s'achève par des pertes supplémentaires avant l'extraction, faisant grimper `L` (`59,33 % → 80,67 %` sur les 6 graines cibles) et `D` (`69,08 → 76,06`).

### Constat honnête sur le plancher `PURGE_ROOM` à 2 secteurs

- Conformément aux contraintes, le plancher de **`2` secteurs minimum hors palier 1** n'a été ni abaissé ni relevé.
- **Verdict chiffré** : même avec l'extraction de secours fonctionnelle (`FAILED_EXTRACTED`), **le plancher à 2–3 secteurs reste trop punitif aux paliers 4 et 5** :
  - `W` sur les 6 graines cibles (`#21, #30, #47, #52, #69, #74`) plafonne à **`6,67 %`** (`4/60` victoires), avec **`4 / 6` graines rejetées** par le filtre `TOO_PUNITIVE` (`#30, #47, #52, #69` à `W = 0,0 %`).
  - Sur le palier 5 en particulier (`#47, #52, #69, #74`), `3` graines sur `4` restent à `0 %` de victoires, et l'intensité des renforts de palier 5 (`myceliumMother`, `reinforceRampTurn = 1..2`) entraîne encore **`30 / 40` massacres (`SQUAD_WIPED`)** contre `8 / 40` `FAILED_EXTRACTED`.
  - La sortie de secours transforme donc efficacement la perte du chalumeau en repli jouable aux paliers 3–4 (`#15, #21, #32`) et sur une partie du palier 5 (`#47, #52`), mais **ne compense pas à elle seule** la létalité structurelle du trajet multi-secteurs avec un unique porteur thermique aux paliers 4–5.

---

## 4. Non-régression sur le banc `corpus-v2` (`320` parties)

- `node scripts/calibrate-d100.mjs --no-write` : **`0,0 pt`** d'écart global (`91,3 %`, `292/320`), verdict **`ÉQUIVALENCE DÉMONTRÉE`**.

---

## 5. Limites connues

1. **Extension aux autres raisons d'impossibilité** : le type `ObjectiveImpossibleReason` prévoit déjà `'BLACK_BOX_LOST'` et `'INSUFFICIENT_RESOURCES'`, mais seule `'TORCH_LOST'` est déclenchée par le moteur aujourd'hui (sur `BOX_RETRIEVAL`, la Boîte Noire reste indestructible au sol).
2. **Échantillon `N = 10` par graine** : suffisant pour détecter les tendances nettes et vérifier `0` blocage, mais soumis à une variance binomiale importante sur une graine isolée (ex. `0` extraction sur `#74` avec `10` graines alors que `25/57` extraient globalement).
