# Compte-rendu Jalon 4 — Évaluateur de dangerosité, bot butin et `balanceHash`

- **Date** : 2026-12-12
- **Branche** : `feat/procgen-jalon-4` (depuis `main` = `4356780`)
- **Objectif** : doter le bot escouade d'une prise de butin optionnel (`PICKUP_LOOT`) consciente du risque et tirée déterministement (~50 % des simulations), implémenter l'agrégateur du score de dangerosité `D ∈ [0, 100]` avec pondérations externalisées et filtrage de faisabilité, et calculer `balanceHash`.

---

## 1. Étapes et historique des commits

| Étape | Commit | Périmètre |
| :--- | :--- | :--- |
| 1. Bot butin (`PICKUP_LOOT`) et comptabilisation | `48785ea` | `types.ts` (`LOOT_PICKUP`), `rng.ts` (`deriveSubSeed`), `loot.ts`, `salvagerAi.ts` (`computeLocalLootDanger`, `chooseSafeLootDetour`, `SalvagerAiOptions`), `sim/runMatch.ts` (`attemptLoot`, `lootAttemptRatio`, `lootTaken`, `lootValue`, `lootAttempted`, `turnLimit`) |
| 2. Score `D`, filtrage et `balanceHash` | `6a05864` | `generator/index.ts`, `sim/aggregate.ts` (`computeBalanceHash`, `computeDangerScore`, `evaluateFeasibility`, `summarizeDangerResults`, `evaluateMissionDanger`, `DEFAULT_DANGER_WEIGHTS`, `DEFAULT_FEASIBILITY_THRESHOLDS`) |
| 3. Suite de tests Jalon 4 | `c3edaed` | `src/game/__tests__/dangerScore.test.ts` (formule, pondérations, filtrage, déterminisme `MissionDef`/`LevelBlueprint`, bot butin, `balanceHash`, non-régression) |
| 4. Documentation & compte-rendu | *(ce commit)* | [`docs/danger-score.md`](../danger-score.md) et le présent compte-rendu |

*(Le hash final du commit de documentation est visible via `git log --oneline main..HEAD`.)*

---

## 2. `balanceHash` et variance statistique sur `K = 30`

- **Empreinte d'équilibrage active** : `balanceHash = 560b00268b71f415` (FNV-1a 64 bits sur JSON canonique de `RULES`, catalogues d'armes/armures, tables d100, `COVER_PENALTIES`, stats d'unités, `ENEMY_ROSTER_WEIGHTS`, bornes du générateur, pondérations de types de contrats, modèle de bruit et `LOOT_CATALOG`).
- **Avertissement explicite sur l'incertitude statistique (`N = 30`)** :
  Avec $N = 30$ simulations par graine, l'écart-type binomial du taux de victoire $W$ atteint $\sigma_W \approx 9{,}1\,\text{pts}$ autour de $W = 50\,\%$ (intervalle de Wilson à 95 % large de **33,6 points**, soit $[33{,}2\,\% ; 66{,}8\,\%]$). Comme la composante $45 \cdot (1 - W)$ pèse 45 points dans `D`, une variation d'échantillonnage sur 30 parties déplace couramment `D` de **$\pm 7$ à $\pm 9$ points** (comme en témoignent les intervalles `IC95(W)` ci-dessous). Un score brut tel que `D = 52` sur $N = 30$ reste donc une **estimation bruitée** et ne doit pas être lu sans son `N` ni son intervalle de confiance (`winRateCi`).

---

## 3. Résultats mesurés sur un échantillon de 24 graines (`K = 30` simulations/graine, `720` parties)

Protocole : `getProceduralMission(seed)` suivi de `evaluateMissionDanger(mission, { seed: seed * 101, simulations: 30 })` avec politique `prudent`, `reactions: true`, `lootAttemptRatio: 0.5` (exécuté en parallèle sur 4 *workers*, durée totale `599,6 s`, `0` partie sans fin / `balanceHash = 560b00268b71f415`).

| Graine | Palier | Type de mission | `N` | `W` | `IC95(W)` | `L` | `T_ratio` | `P_combat` | `D` | Tours moy. | Butin pris (`¤`) | Tentatives butin | Verdict |
| :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `#1` | 1 | `PURGE_ROOM` | 30 | 100,0 % | [88,7 % ; 100,0 %] | 12,0 % | 0,375 | 0,308 | **12,31** | 8,63 | 33 (354 ¤) | 19/30 | Acceptée |
| `#2` | 1 | `KILL_COUNT` | 30 | 86,7 % | [70,3 % ; 94,7 %] | 3,3 % | 0,435 | 0,306 | **16,59** | 7,40 | 25 (292 ¤) | 12/30 | Acceptée |
| `#3` | 1 | `BOX_RETRIEVAL` | 30 | 83,3 % | [66,4 % ; 92,7 %] | 27,3 % | 0,441 | 0,351 | **25,82** | 11,90 | 11 (138 ¤) | 9/30 | Acceptée |
| `#4` | 2 | `DEFEND` | 30 | 100,0 % | [88,7 % ; 100,0 %] | 10,7 % | 0,243 | 0,312 | **9,96** | 6,80 | 27 (310 ¤) | 15/30 | Acceptée |
| `#5` | 2 | `ASSASSINATION` | 30 | 86,7 % | [70,3 % ; 94,7 %] | 25,3 % | 0,147 | 0,508 | **20,89** | 4,27 | 20 (226 ¤) | 16/30 | Acceptée |
| `#6` | 2 | `PURGE_ROOM` | 30 | 96,7 % | [83,3 % ; 99,4 %] | 19,3 % | 0,326 | 0,427 | **16,47** | 9,47 | 29 (312 ¤) | 15/30 | Acceptée |
| `#7` | 2 | `BOX_RETRIEVAL` | 30 | 56,7 % | [39,2 % ; 72,6 %] | 56,0 % | 0,339 | 0,578 | **47,16** | 10,17 | 43 (550 ¤) | 19/30 | Acceptée |
| `#8` | 2 | `BOX_RETRIEVAL` | 30 | 86,7 % | [70,3 % ; 94,7 %] | 26,7 % | 0,446 | 0,375 | **24,43** | 13,37 | 35 (466 ¤) | 15/30 | Acceptée |
| `#9` | 3 | `KILL_COUNT` | 30 | 86,7 % | [70,3 % ; 94,7 %] | 47,3 % | 0,425 | 0,360 | **30,17** | 8,07 | 17 (182 ¤) | 15/30 | Acceptée |
| `#10` | 3 | `ASSASSINATION` | 30 | 26,7 % | [14,2 % ; 44,5 %] | 83,3 % | 0,169 | 0,634 | **66,87** | 5,07 | 7 (62 ¤) | 11/30 | Acceptée |
| `#11` | 3 | `BOX_RETRIEVAL` | 30 | 46,7 % | [30,2 % ; 63,9 %] | 78,7 % | 0,285 | 0,593 | **57,81** | 9,13 | 39 (438 ¤) | 17/30 | Acceptée |
| `#12` | 3 | `PURGE_ROOM` | 30 | 90,0 % | [74,4 % ; 96,5 %] | 44,7 % | 0,311 | 0,491 | **27,47** | 10,57 | 21 (230 ¤) | 14/30 | Acceptée |
| `#13` | 3 | `SECURE` | 30 | 63,3 % | [45,5 % ; 78,1 %] | 56,7 % | 0,243 | 0,463 | **41,77** | 7,77 | 41 (488 ¤) | 15/30 | Acceptée |
| `#14` | 3 | `SECURE` | 30 | 33,3 % | [19,2 % ; 51,2 %] | 75,3 % | 0,268 | 0,578 | **62,40** | 8,57 | 37 (400 ¤) | 17/30 | Acceptée |
| `#15` | 3 | `PURGE_ROOM` | 30 | 20,0 % | [9,5 % ; 37,3 %] | 73,3 % | 0,287 | 0,511 | **67,42** | 9,77 | 17 (182 ¤) | 11/30 | Acceptée |
| `#16` | 3 | `ASSASSINATION` | 30 | 80,0 % | [62,7 % ; 90,5 %] | 54,7 % | 0,156 | 0,734 | **35,07** | 4,67 | 13 (146 ¤) | 14/30 | Acceptée |
| `#17` | 3 | `KILL_COUNT` | 30 | 96,7 % | [83,3 % ; 99,4 %] | 40,0 % | 0,405 | 0,501 | **24,58** | 8,90 | 11 (114 ¤) | 12/30 | Acceptée |
| `#18` | 3 | `SECURE` | 30 | 76,7 % | [59,1 % ; 88,2 %] | 51,3 % | 0,266 | 0,598 | **35,86** | 8,50 | 43 (482 ¤) | 14/30 | Acceptée |
| `#19` | 4 | `SECURE` | 30 | 13,3 % | [5,3 % ; 29,7 %] | 93,3 % | 0,236 | 0,584 | **76,38** | 8,97 | 36 (402 ¤) | 17/30 | **Rejetée** (`TOO_PUNITIVE`, `W < 15 %`) |
| `#20` | 4 | `SECURE` | 30 | 6,7 % | [1,9 % ; 21,3 %] | 95,3 % | 0,233 | 0,418 | **78,26** | 8,83 | 20 (216 ¤) | 17/30 | **Rejetée** (`TOO_PUNITIVE`, `W < 15 %`) |
| `#21` | 4 | `PURGE_ROOM` | 30 | 40,0 % | [24,6 % ; 57,7 %] | 55,3 % | 0,329 | 0,527 | **53,80** | 12,50 | 25 (276 ¤) | 11/30 | Acceptée |
| `#22` | 4 | `ASSASSINATION` | 30 | 96,7 % | [83,3 % ; 99,4 %] | 13,3 % | 0,100 | 0,403 | **11,03** | 3,50 | 23 (252 ¤) | 12/30 | Acceptée |
| `#35` | 5 | `SECURE` | 30 | 0,0 % | [0,0 % ; 11,4 %] | 100,0 % | 0,171 | 0,516 | **82,73** | 6,50 | 30 (366 ¤) | 21/30 | **Rejetée** (`TOO_PUNITIVE`, `W < 15 %`) |
| `#36` | 5 | `ASSASSINATION` | 30 | 100,0 % | [88,7 % ; 100,0 %] | 25,3 % | 0,071 | 0,515 | **13,82** | 2,50 | 9 (108 ¤) | 11/30 | Acceptée |

### Synthèse de l'échantillon
- **Tentatives de butin par construction** : `350` simulations en mode recherche de butin sur `720` (**`48,6 %`**, pour une cible configurée à `50 %`), avec **`612` objets ramassés** (`7 016 ¤` au total).
- **Rejets détectés** : `3 / 24` graines rejetées (`#19`, `#20`, `#35`, toutes trois des contrats `SECURE` de paliers 4–5 avec `W < 15 %`). Aucune graine n'a été rejetée comme triviale : même les graines à `W = 100 %` (`#1`, `#4`, `#36`) subissent des pertes réelles (`L ∈ [10,7 % ; 25,3 %] >= 5 %`).
- **Disparité palier vs dangerosité réelle** : le palier seul est un mauvais prédicteur de difficulté réelle — par exemple `#36` (`ASSASSINATION`, palier 5) donne `D = 13,82` (`2,5` tours), tandis que `#15` (`PURGE_ROOM`, palier 3) atteint `D = 67,42`. Cela confirme directement l'utilité de l'indexation par `D` au Jalon 5.

---

## 4. Écarts et observations

1. **Pression élevée sur `SECURE` aux paliers 4–5** : les 3 seuls rejets de l'échantillon portent sur `SECURE` (où l'escouade doit atteindre et sceller plusieurs brèches éloignées sous flux de renforts). L'outil de *baking* du Jalon 5 filtrera automatiquement ces graines punitives du catalogue final.
2. **Non-régression stricte de `runMatch`** : `runMatch` sans `attemptLoot` / `lootAttemptRatio` conserve `attemptLoot = false` par défaut afin de ne pas altérer les références de calibrage existantes (`corpus-v1`), la page simulation ni les plans d'expérience ; `evaluateMissionDanger` active explicitement le tirage à `50 %` par sous-graine `LOOT`.
3. **Vérifications finales** : voir les sorties de `npm run lint`, `npm test` et `npm run build` exécutées en fin de jalon.
