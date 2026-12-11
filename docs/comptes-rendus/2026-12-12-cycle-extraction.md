# Compte-rendu — Cycle générique « objectif → extraction »

- **Date** : 2026-12-12
- **Branche** : `feat/cycle-extraction` (depuis `main` = `31f9c52`)
- **Objectif** : généraliser le cycle `IN_PROGRESS → OBJECTIVE_COMPLETE → EXTRACTED` à toutes les missions hors tutoriels, garantir la présence d'une zone d'extraction (entrée ou distante) pour tous les contrats procéduraux, adapter l'IA escouade, vérifier la rétrocompatibilité des sauvegardes et mesurer l'impact sur l'équilibrage et le calibrage `corpus-v1`.

---

## 1. Étapes et historique des commits

| Étape | Commit | Périmètre |
| :--- | :--- | :--- |
| 1. Cycle générique objectif → extraction | `6b065f4` | `victory/{extractAfterObjective,index,purgeRoom,killCount,surviveTurns,assassination,secureSpawns}.ts`, `generator/{segments/assemble,adapter,fallback,validation}.ts`, `editor/mapEditor.ts`, `utils/{savegame,uxHelpers}.ts`, `components/{Board,Hud}.tsx`, `render/drawBoard.ts` |
| 2. IA escouade en repli post-objectif | `3094068` | `src/game/salvagerAi.ts` (`isExtractingAfterObjective`, priorité au coureur vers l'extraction, suppression des détours butin post-objectif, couverture arrière `OVERWATCH`/`GUARD`) |
| 3. Suite de tests et non-régression | `cec0d29` | `src/game/__tests__/extractionCycle.test.ts` (`16` tests), mise à jour de `procgenBaseline50.{ts,test.ts}`, `segmentGenerator.test.ts`, `missionsAssassinationSecure.test.ts`, `missionsDefendAndPurge.test.ts`, `procgenJalon2.test.ts`, `uxHelpers.test.ts`, correctifs `savegame.ts` et `drawBoard.ts` (`898` tests verts) |
| 4. Documentation & compte-rendu | *(ce commit)* | [`docs/cycle-extraction.md`](../cycle-extraction.md) et le présent compte-rendu |

*(Le hash final du commit de documentation est visible via `git log --oneline main..HEAD`.)*

---

## 2. Tableau comparatif avant/après sur 24 graines (`K = 30`, `720` parties)

Protocole identique au Jalon 4 ([`2026-12-12-procgen-jalon-4.md`](./2026-12-12-procgen-jalon-4.md)) : `getProceduralMission(seed)` puis `30` simulations (`deriveSubSeed(seed * 101, 'SIM'|'LOOT', i)`, `lootAttemptRatio: 0.5`, politique `prudent`, `reactions: true`) agrégées via `summarizeDangerResults`.
Empreinte d'équilibrage active : `balanceHash = f41e1e776205f530` (vs `560b00268b71f415` au Jalon 4, incluant le passage du Colosse à 4 PA sur `main` et l'ajustement `maxTurns` de `SECURE`).

Légende des causes de défaite (`causes`) : `SW` = `SQUAD_WIPED`, `TL` = `TORCH_LOST` (`PURGE_ROOM`), `TO` = `TURN_LIMIT` (sur `30` simulations par graine).

| Graine | Palier | Type | Extraction | `W` (Avant → Après) | `L` (Avant → Après) | `D` (Avant → Après) | Tours moy. (Avant → Après) | Causes défaites | Verdict |
| :---: | :---: | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| `#1` | 1 | `PURGE_ROOM` | Distante | 100,0 % → **100,0 %** (+0,0 pts) | 12,0 % → 10,0 % (-2,0) | 12,31 → **10,82** (-1,49) | 8,63 → 7,33 (-1,30) | — | Acceptée |
| `#2` | 1 | `KILL_COUNT` | Entrée | 86,7 % → **86,7 %** (-0,0 pts) | 3,3 % → 4,7 % (+1,4) | 16,59 → **17,63** (+1,04) | 7,40 → 8,23 (+0,83) | TO:4 | Acceptée |
| `#3` | 1 | `BOX_RETRIEVAL` | Distante | 83,3 % → **100,0 %** (+16,7 pts) | 27,3 % → 6,7 % (-20,6) | 25,82 → **8,87** (-16,95) | 11,90 → 5,20 (-6,70) | — | Acceptée |
| `#4` | 2 | `DEFEND` | Distante | 100,0 % → **96,7 %** (-3,3 pts) | 10,7 % → 12,0 % (+1,3) | 9,96 → **12,10** (+2,14) | 6,80 → 5,60 (-1,20) | SW:1 | Acceptée |
| `#5` | 2 | `ASSASSINATION` | Entrée | 86,7 % → **83,3 %** (-3,4 pts) | 25,3 % → 28,0 % (+2,7) | 20,89 → **23,64** (+2,75) | 4,27 → 4,73 (+0,46) | SW:5 | Acceptée |
| `#6` | 2 | `PURGE_ROOM` | Entrée | 96,7 % → **90,0 %** (-6,7 pts) | 19,3 % → 32,0 % (+12,7) | 16,47 → **23,80** (+7,33) | 9,47 → 10,83 (+1,36) | SW:2, TL:1 | Acceptée |
| `#7` | 2 | `BOX_RETRIEVAL` | Distante | 56,7 % → **50,0 %** (-6,7 pts) | 56,0 % → 44,0 % (-12,0) | 47,16 → **49,41** (+2,25) | 10,17 → 19,47 (+9,30) | SW:4, TO:11 | Acceptée |
| `#8` | 2 | `BOX_RETRIEVAL` | Entrée | 86,7 % → **86,7 %** (-0,0 pts) | 26,7 % → 26,7 % (-0,0) | 24,43 → **24,43** (+0,00) | 13,37 → 13,37 (-0,00) | SW:1, TO:3 | Acceptée |
| `#9` | 3 | `KILL_COUNT` | Entrée | 86,7 % → **86,7 %** (-0,0 pts) | 47,3 % → 47,3 % (+0,0) | 30,17 → **30,59** (+0,42) | 8,07 → 8,83 (+0,76) | SW:3, TO:1 | Acceptée |
| `#10` | 3 | `ASSASSINATION` | Distante | 26,7 % → **46,7 %** (+20,0 pts) | 83,3 % → 56,7 % (-26,6) | 66,87 → **49,47** (-17,40) | 5,07 → 5,43 (+0,36) | SW:16 | Acceptée |
| `#11` | 3 | `BOX_RETRIEVAL` | Distante | 46,7 % → **56,7 %** (+10,0 pts) | 78,7 % → 76,0 % (-2,7) | 57,81 → **52,23** (-5,58) | 9,13 → 9,50 (+0,37) | SW:13 | Acceptée |
| `#12` | 3 | `PURGE_ROOM` | Entrée | 90,0 % → **86,7 %** (-3,3 pts) | 44,7 % → 53,3 % (+8,6) | 27,47 → **31,96** (+4,49) | 10,57 → 12,53 (+1,96) | SW:1, TL:3 | Acceptée |
| `#13` | 3 | `SECURE` | Distante | 63,3 % → **36,7 %** (-26,6 pts) | 56,7 % → 76,0 % (+19,3) | 41,77 → **60,73** (+18,96) | 7,77 → 9,33 (+1,56) | SW:19 | Acceptée |
| `#14` | 3 | `SECURE` | Distante | 33,3 % → **43,3 %** (+10,0 pts) | 75,3 % → 68,7 % (-6,6) | 62,40 → **54,96** (-7,44) | 8,57 → 9,40 (+0,83) | SW:17 | Acceptée |
| `#15` | 3 | `PURGE_ROOM` | Distante | 20,0 % → **26,7 %** (+6,7 pts) | 73,3 % → 52,7 % (-20,6) | 67,42 → **56,61** (-10,81) | 9,77 → 6,43 (-3,34) | SW:4, TL:18 | Acceptée |
| `#16` | 3 | `ASSASSINATION` | Entrée | 80,0 % → **76,7 %** (-3,3 pts) | 54,7 % → 56,7 % (+2,0) | 35,07 → **37,23** (+2,16) | 4,67 → 5,13 (+0,46) | SW:7 | Acceptée |
| `#17` | 3 | `KILL_COUNT` | Distante | 96,7 % → **50,0 %** (-46,7 pts) | 40,0 % → 68,0 % (+28,0) | 24,58 → **55,84** (+31,26) | 8,90 → 11,47 (+2,57) | SW:15 | Acceptée |
| `#18` | 3 | `SECURE` | Entrée | 76,7 % → **66,7 %** (-10,0 pts) | 51,3 % → 56,0 % (+4,7) | 35,86 → **40,96** (+5,10) | 8,50 → 9,93 (+1,43) | SW:10 | Acceptée |
| `#19` | 4 | `SECURE` | Distante | 13,3 % → **30,0 %** (+16,7 pts) | 93,3 % → 80,0 % (-13,3) | 76,38 → **63,90** (-12,48) | 8,97 → 10,00 (+1,03) | SW:21 | Acceptée |
| `#20` | 4 | `SECURE` | Entrée | 6,7 % → **10,0 %** (+3,3 pts) | 95,3 % → 96,7 % (+1,4) | 78,26 → **77,55** (-0,71) | 8,83 → 7,90 (-0,93) | SW:27 | **Rejetée** (`TOO_PUNITIVE`) |
| `#21` | 4 | `PURGE_ROOM` | Distante | 40,0 % → **23,3 %** (-16,7 pts) | 55,3 % → 49,3 % (-6,0) | 53,80 → **57,57** (+3,77) | 12,50 → 8,63 (-3,87) | SW:7, TL:16 | Acceptée |
| `#22` | 4 | `ASSASSINATION` | Distante | 96,7 % → **63,3 %** (-33,4 pts) | 13,3 % → 53,3 % (+40,0) | 11,03 → **41,55** (+30,52) | 3,50 → 5,07 (+1,57) | SW:11 | Acceptée |
| `#35` | 5 | `SECURE` | Entrée | 0,0 % → **0,0 %** (+0,0 pts) | 100,0 % → 100,0 % (+0,0) | 82,73 → **82,18** (-0,55) | 6,50 → 6,70 (+0,20) | SW:30 | **Rejetée** (`TOO_PUNITIVE`) |
| `#36` | 5 | `ASSASSINATION` | Distante | 100,0 % → **56,7 %** (-43,3 pts) | 25,3 % → 68,7 % (+43,4) | 13,82 → **51,43** (+37,61) | 2,50 → 5,30 (+2,80) | SW:13 | Acceptée |

### Synthèse des 24 graines (`720` parties)

- **Moyennes globales** :
  - Taux de victoire moyen `W` : **`65,57 % → 60,56 %`** (**`-5,01 pts`**) ; `436 / 720` victoires, `0` partie bloquée (`ABORTED = 0`).
  - Taux de pertes `L` : **`48,68 % → 50,97 %`** (**`+2,29 pts`**).
  - Score de dangerosité moyen `D` : **`39,13 → 42,31`** (**`+3,18 pts`**).
  - Durée moyenne : **`8,16 → 8,60` tours** (**`+0,44` tour**).
  - Rejets de faisabilité (`W < 15 %`) : **`3 → 2` graines** (`#20` à `10,0 %` et `#35` à `0,0 %`, toutes deux `SECURE` aux paliers 4–5 ; `#19` remonte à `30,0 %`).
  - Butin ramassé : `349 / 720` tentatives (`48,5 %`), **`607` objets** (`7 092 ¤`).
- **Diagnostic sur `TURN_LIMIT`** : **`TURN_LIMIT` ne devient PAS la cause de défaite dominante.**
  Sur les `284` défaites observées :
  - `SQUAD_WIPED` : **`227 / 284` (`79,9 %`)** ;
  - `TORCH_LOST` (`PURGE_ROOM`) : **`38 / 284` (`13,4 %`)** ;
  - `TURN_LIMIT` : **`19 / 284` (`6,7 %`)** — concentré sur `#7` (`BOX_RETRIEVAL`, `11/30`), `#2` (`KILL_COUNT`, `4/30`), `#8` (`BOX_RETRIEVAL`, `3/30`) et `#9` (`KILL_COUNT`, `1/30`).
- **Effet principal du repli obligatoire** : les contrats où l'escouade gagnait instantanément loin du point d'extraction subissent une hausse nette de durée et de létalité lors de l'extraction (en particulier `ASSASSINATION` distante `#36` `100,0 % → 56,7 %` et `#22` `96,7 % → 63,3 %`, ainsi que `KILL_COUNT` distante `#17` `96,7 % → 50,0 %` et `SECURE` distante `#13` `63,3 % → 36,7 %`).

---

## 3. Taux de victoire du bot par type de mission

Mesure complémentaire sur cartes générées (`generateSegmentMission`, graines `mSeed * 17 + level`, `mSeed = 1..5`, `3` simulations par carte, niveaux `[2, 6, 12, 25]` ou `[6, 12, 25]` pour `DEFEND`/`ASSASSINATION`/`SECURE` = **`315` parties**, `0` `ABORTED`) :

| Type | Parties | Victoires | `W` global | `W` Entrée | `W` Distante | Tours moy. | `SW` | `TL` | `TO` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `KILL_COUNT` | 60 | 50 | **83,3 %** | 83,3 % (20/24) | 83,3 % (30/36) | 8,42 | 7 | 0 | 3 |
| `ASSASSINATION` | 45 | 35 | **77,8 %** | 90,5 % (19/21) | 66,7 % (16/24) | 4,96 | 10 | 0 | 0 |
| `DEFEND` | 45 | 34 | **75,6 %** | 66,7 % (14/21) | 83,3 % (20/24) | 8,22 | 11 | 0 | 0 |
| `BOX_RETRIEVAL` | 60 | 44 | **73,3 %** | 62,5 % (15/24) | 80,6 % (29/36) | 7,53 | 15 | 0 | 1 |
| `PURGE_ROOM` | 60 | 38 | **63,3 %** | 50,0 % (12/24) | 72,2 % (26/36) | 8,53 | 8 | 13 | 1 |
| `SECURE` | 45 | 27 | **60,0 %** | 57,1 % (12/21) | 62,5 % (15/24) | 9,56 | 18 | 0 | 0 |
| **Total** | **315** | **228** | **72,4 %** | **68,1 % (92/135)** | **75,6 % (136/180)** | **7,93** | **69** | **13** | **5** |

*(À noter pour `SURVIVE_TURNS` hors procédural : `mission4` obtient `70,0 %` sur le banc `corpus-v1`, soit `28 / 40` victoires et `0` `ABORTED`.)*

---

## 4. Mesure `corpus-v1` (références figées non modifiées)

Exécution de `node scripts/calibrate-d100.mjs --no-write` (`320` parties, politique `prudent`, `40` parties par scénario) face à la référence [`docs/calibrage/corpus-v1-d6.json`](../calibrage/corpus-v1-d6.json) laissée **intacte** :

| Scénario | Type | Référence figée | Mesuré (`feat/cycle-extraction`) | Écart | Tours moy. | Pertes moy. |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `proc-1` | `PURGE_ROOM` | 35,0 % | **100,0 %** (40/40) | +65,0 pts | 7,35 | 0,53 |
| `proc-2` | `KILL_COUNT` | 97,5 % | **85,0 %** (34/40) | **-12,5 pts** | 9,05 | 0,15 |
| `proc-3` | `BOX_RETRIEVAL` | 55,0 % | **100,0 %** (40/40) | +45,0 pts | 5,48 | 0,38 |
| `proc-4` | `DEFEND` | 97,5 % | **97,5 %** (39/40) | +0,0 pts | 5,73 | 0,48 |
| `proc-5` | `ASSASSINATION` | 80,0 % | **80,0 %** (32/40) | +0,0 pts | 4,38 | 1,63 |
| `proc-6` | `PURGE_ROOM` | 35,0 % | **100,0 %** (40/40) | +65,0 pts | 10,40 | 1,73 |
| `mission2` (`CONTRAT II`) | `KILL_COUNT` | 85,0 % | **97,5 %** (39/40) | +12,5 pts | 6,05 | 0,45 |
| `mission4` (`CONTRAT IV`) | `SURVIVE_TURNS` | 27,5 % | **70,0 %** (28/40) | +42,5 pts | 6,43 | 2,38 |
| **Global** | — | **64,1 %** | **91,3 %** (292/320) | **+27,2 pts** (`NON ATTEINT`) | **6,86** | **0,96** |

- **Intervalle de Wilson global** : `[87,6 % ; 93,9 %]`, taux de défaite `8,4 %`.
- **Écart de calibration documenté** : `corpus-v1-d6.json` reste figé antérieurement aux jalons 3b, Colosse à 4 PA et au cycle d'extraction ; il n'a pas été réécrit silencieusement. Sous l'effet direct du repli post-objectif, `proc-2` (`KILL_COUNT`) recule de `-12,5 pts` (`85,0 %`). Sur `mission2` (`CONTRAT II`), la graine `38` produit `1` partie `ABORTED` (escouade campée près des brèches à `6/10` éliminations avant `turnLimit`).

---

## 5. Écarts, limites connues et vérifications

1. **Migration de `procgenBaseline50.ts` et `segmentGenerator.test.ts`** : le tirage explicite de `isExtractionAtEntry` (et l'ajustement `maxTurns` de `SECURE`) modifie la carte et les empreintes de référence `1..50` (`24` extractions à l'entrée, `26` distantes). Les fixtures de non-régression structurelle ont été réactualisées en conséquence dans le commit `cec0d29`.
2. **Sémantique de zone en `objectiveComplete`** : conformément au Jalon 2/3, un seul Ferrailleur vivant atteignant `extractionZone` après `objectiveComplete` conclut la partie ; si un survivant se tenait déjà dans la zone au moment de la validation (cas fréquent avec `isExtractionAtEntry === true` lorsqu'un membre reste en arrière), la victoire s'enchaîne immédiatement après marquage de l'objectif.
3. **Pression persistante en `SECURE` paliers 4–5** : bien que le budget `PA_opt` et la limite de tours (`maxTurns`) ne bloquent plus les 500 graines du générateur, les graines `#20` (`10,0 %`) et `#35` (`0,0 %`) restent rejetées par `SQUAD_WIPED` sous le flux de renforts.
4. **Vérifications finales** : `npm run lint`, `npm test` (`124` fichiers, `898` tests verts contre `882` initialement) et `npm run build` validés sur `HEAD`.
