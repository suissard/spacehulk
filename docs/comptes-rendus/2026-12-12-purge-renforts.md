# Compte-rendu — Échelonnement des renforts `PURGE_ROOM` multi-secteurs

- **Date** : 2026-12-12
- **Branche** : `feat/purge-renforts-echalonnes` (depuis `main` = `2a3b10e`)
- **Objectif** : adoucir la pression des renforts sur les contrats `PURGE_ROOM` multi-secteurs pour sortir les paliers 4–5 du `W = 0 %` et des massacres systématiques, sans rendre les paliers 2–3 triviaux, sans modifier le plancher à `2` secteurs, et sans altérer aucun autre type de mission.

---

## 1. Historique des commits

| Étape | Commit | Périmètre |
| :--- | :--- | :--- |
| 1. Échelonnement multi-secteurs | `13f95f0` | [`src/game/generator/difficulty.ts`](../../src/game/generator/difficulty.ts) (`PURGE_MULTI_SECTOR_PACING`, `resolveMissionReinforceBalance`, `resolvePurgeMultiSectorPoolCap`), [`assemble.ts`](../../src/game/generator/segments/assemble.ts), [`fallback.ts`](../../src/game/generator/fallback.ts), [`noise.ts`](../../src/game/noise.ts), [`generator/index.ts`](../../src/game/generator/index.ts) |
| 2. Fixture `1..50` & tests | `865914e` | [`src/game/__fixtures__/procgenBaseline50.ts`](../../src/game/__fixtures__/procgenBaseline50.ts) (8 graines `PURGE_ROOM` multi-secteurs régénérées), [`src/game/__tests__/segmentGenerator.test.ts`](../../src/game/__tests__/segmentGenerator.test.ts) (`#6, #12, #15`), [`src/game/__tests__/missionsDefendAndPurge.test.ts`](../../src/game/__tests__/missionsDefendAndPurge.test.ts) |
| 3. Documentation & mesures | *(ce commit)* | [`docs/purge-renforts.md`](../purge-renforts.md) et le présent compte-rendu |

---

## 2. Pourquoi un réglage unique sur `reinforceRampTurn` ne suffisait pas

1. **Inertie au palier 5** : dès `difficultyBudget >= 85` (`#39+`), `computeDifficultyProfile` fixe `reinforcePerTurn = 2` et `reinforceRampTurn = 1`. Dans [`ai.ts`](../../src/game/ai.ts), la formule `current.turn >= reinforceRampTurn ? min(2, reinforcePerTurn + 1) : reinforcePerTurn` renvoie `2` avant comme après `reinforceRampTurn` — allonger `reinforceRampTurn` seul n'a donc aucun effet au palier 5.
2. **Test d'étape intermédiaire (échelonnement du rythme seul sans plafond de vivier/actifs)** : en forçant `reinforcePerTurn = 1` et en décalant `reinforceRampTurn` (`+1·e` aux paliers 2–3, `+2·e` aux paliers 4–5), le palier 4 décolle (`#30` : `0 % → 30 %`, `#21` : `20 % → 50 %`), mais **3 graines sur 4 au palier 5 restent à `0 %`** (`#52` `0/6/4/0`, `#69` `0/0/10/0`, `#74` `0/0/9/1`), car le vivier de `54..56` créatures et `maxActiveSpored = 15..16` maintiennent la saturation dès que la rampe est franchie.
3. **Règle retenue (`PURGE_MULTI_SECTOR_PACING`)** : échelonnement par palier (`2..5`) et par secteur supplémentaire ($e = k - 1$) combinant `reinforcePerTurn = min(1, base)`, retard progressif de `reinforceRampTurn`, modération de `maxActiveSpored` (paliers 3–5) et plafond du vivier `creaturePool.total` (paliers 3–5), détaillé dans [`docs/purge-renforts.md`](../purge-renforts.md).

---

## 3. Mesure comparative avant / après (`9` graines, `10` simulations chacune)

Protocole identique à [`2026-12-12-torch-perdu-extraction.md`](./2026-12-12-torch-perdu-extraction.md) : `evaluateMissionDanger(mission, { seed: seed * 101, simulations: 10 })` (`lootAttemptRatio: 0.5`, politique `prudent`, `reactions: true`), avec `runMatch` sur les mêmes sous-graines pour extraire `VICTORY / FAILED_EXTRACTED / SQUAD_WIPED / TURN_LIMIT` (`V / FE / SW / TO`).

- **Avant** : `main` (`2a3b10e`), `0` partie `ABORTED`.
- **Après** : `feat/purge-renforts-echalonnes`, `0` partie `ABORTED`, `0` rejet `TOO_PUNITIVE` ou `TOO_TRIVIAL`.

### Paramètres générés (`Avant → Après`)

| Graine | Palier | Secteurs | `reinforcePerTurn` | `reinforceRampTurn` | `maxActiveSpored` | `creaturePool.total` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `#6` *(témoin)* | 2 | 2 | `1 → 1` | `3 → 4` | `10 → 10` | `31 → 31` |
| `#12` *(témoin)* | 3 | 3 | `1 → 1` | `3 → 5` | `11 → 10` | `43 → 36` |
| `#15` *(témoin)* | 3 | 2 | `1 → 1` | `2 → 3` | `12 → 11` | `53 → 40` |
| `#21` *(cible)* | 4 | 3 | `1 → 1` | `2 → 10` | `13 → 9` | `64 → 27` |
| `#30` *(cible)* | 4 | 2 | `1 → 1` | `2 → 8` | `14 → 10` | `63 → 30` |
| `#47` *(cible)* | 5 | 2 | `2 → 1` | `1 → 11` | `15 → 8` | `56 → 24` |
| `#52` *(cible)* | 5 | 2 | `2 → 1` | `1 → 11` | `15 → 8` | `55 → 24` |
| `#69` *(cible)* | 5 | 3 | `2 → 1` | `1 → 14` | `16 → 7` | `54 → 22` |
| `#74` *(cible)* | 5 | 2 | `2 → 1` | `1 → 11` | `16 → 8` | `55 → 24` |

### Résultats `evaluateMissionDanger` (`Avant → Après`)

| Graine | Palier | `W` (`Avant → Après`) | `L` (`Avant → Après`) | `D` (`Avant → Après`) | Tours (`Avant → Après`) | Issues `V/FE/SW/TO` (`Avant → Après`) | Rejet (`Avant → Après`) |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `#6` | 2 | `100,0 % → 100,0 %` | `24,0 % → 24,0 %` | `16,81 → 16,72` | `10,80 → 10,80` | `10/0/0/0 → 10/0/0/0` | Non → Non |
| `#12` | 3 | `90,0 % → 100,0 %` | `44,0 % → 36,0 %` | `27,39 → 19,68` | `12,00 → 12,20` | `9/0/1/0 → 10/0/0/0` | Non → Non |
| `#15` | 3 | `40,0 % → 50,0 %` | `56,0 % → 66,0 %` | `52,26 → 50,63` | `7,20 → 7,50` | `4/4/2/0 → 5/1/4/0` | Non → Non |
| **`#21`** | 4 | `20,0 % → 40,0 %` | `48,0 % → 48,0 %` | `59,15 → 49,88` | `8,60 → 10,30` | `2/6/2/0 → 4/5/1/0` | Non → Non |
| **`#30`** | 4 | `0,0 % → 30,0 %` | `96,0 % → 84,0 %` | `83,47 → 65,89` | `9,90 → 11,20` | `0/1/9/0 → 3/1/6/0` | **Oui → Non** |
| **`#47`** | 5 | `0,0 % → 40,0 %` | `82,0 % → 64,0 %` | `79,38 → 54,47` | `8,20 → 10,80` | `0/3/7/0 → 4/2/4/0` | **Oui → Non** |
| **`#52`** | 5 | `0,0 % → 60,0 %` | `68,0 % → 38,0 %` | `75,81 → 38,04` | `12,70 → 13,30` | `0/5/5/0 → 6/3/1/0` | **Oui → Non** |
| **`#69`** | 5 | `0,0 % → 20,0 %` | `100,0 % → 80,0 %` | `84,64 → 69,04` | `9,60 → 10,70` | `0/0/10/0 → 2/3/5/0` | **Oui → Non** |
| **`#74`** | 5 | `20,0 % → 40,0 %` | `90,0 % → 62,0 %` | `73,93 → 54,99` | `12,80 → 13,60` | `2/0/8/0 → 4/3/3/0` | Non → Non |
| **Témoins (`2–3`)** | `2–3` | `76,67 % → 83,33 %` | `41,33 % → 42,00 %` | `32,15 → 29,01` | `10,00 → 10,17` | `23/4/3/0 → 25/1/4/0` | `0/3 → 0/3` |
| **Cibles (`4–5`)** | `4–5` | **`6,67 % → 38,33 %`** | `80,67 % → 62,67 %` | `76,06 → 55,38` | `10,30 → 11,65` | **`4/15/41/0 → 23/17/20/0`** | **`4/6 → 0/6`** |
| **Palier 5 seul** | `5` | **`5,00 % → 40,00 %`** | `85,00 % → 61,00 %` | `78,44 → 54,14` | `10,82 → 12,10` | **`2/8/30/0 → 16/11/13/0`** | **`3/4 → 0/4`** |
| **Total (`9` graines)** | `2–5` | `30,00 % → 53,33 %` | `67,56 % → 55,78 %` | `61,43 → 46,59` | `10,20 → 11,16` | `27/19/44/0 → 48/18/24/0` | `4/9 → 0/9` |

---

## 4. Verdict par palier

- **Palier 1 *(Initiation, 1 secteur)* — Inchangé** : `sectorCount = 1`, aucune valeur modifiée (`#1` conservé à l'identique).
- **Paliers 2–3 *(témoins `#6, #12, #15`)* — Tension préservée, non trivial** :
  - `#6` reste à `100 %` avec `L = 24,0 %` et `10,80` tours (`D = 16,72`, identique à la ligne de base).
  - `#12` reste exigeant (`L = 36,0 %`, `12,20` tours, `D = 19,68`) ; `#15` reste sous tension (`W = 50,0 %`, `L = 66,0 %`, `D = 50,63`).
  - Aucune graine ne chute en partie triviale à 3 tours.
- **Palier 4 *(cibles `#21, #30`)* — Sortie du `W = 0 %`** :
  - `#30` sort de `TOO_PUNITIVE` (`0,0 % → 30,0 %`), `#21` double (`20,0 % → 40,0 %`), tout en restant exigeants (`L = 48..84 %`, `10,3..11,2` tours).
- **Palier 5 *(cibles `#47, #52, #69, #74`)* — Sortie nette du `W = 0 %` et repli jouable** :
  - `0 / 4` graine à `W = 0 %` (contre `3 / 4` avant) : `W = 20 %..60 %` (`40,0 %` en moyenne), `0 / 4` rejet `TOO_PUNITIVE`.
  - Les massacres `SQUAD_WIPED` passent de **`30 / 40` à `13 / 40`** (`16` victoires, `11` `FAILED_EXTRACTED`). Lorsque Zora tombe, l'escouade dispose désormais d'assez d'espace pour extraire ses survivants dans `11 / 24` des défaites (`45,8 %`).

---

## 5. Non-régression : autres types, `500` graines, empreintes `1..50` et `corpus-v2`

### Autres types de contrat
- Testé unitairement et sur cartes générées au palier 5 (`missionsDefendAndPurge.test.ts`) : `KILL_COUNT`, `BOX_RETRIEVAL`, `DEFEND`, `ASSASSINATION`, `SECURE` et `SURVIVE_TURNS` conservent exactement `profile.reinforcePerTurn`, `profile.reinforceRampTurn`, `profile.maxActiveSpored` et leur `creaturePool` d'origine.

### Validation des `500` graines (`1..500`)
- `procgenRebalancing.test.ts` passe intégralement : `0` fallback sur `1..500`, `0` violation dans `validateGeneratedMission` (connectivité, sécurité initiale `minSpawnDistance`, détours `REWARD` dans `[4..12]`, `PA_opt <= 0,65 * PA_max`), plancher `>= 2` secteurs respecté hors palier 1.

### Empreintes `1..50` (`PROCGEN_BASELINE_50`)
- **Graines modifiées : exactement `8 / 50`** (`#6`, `#12`, `#15`, `#21`, `#24`, `#30`, `#32`, `#47`), c'est-à-dire uniquement les `8` contrats `PURGE_ROOM` multi-secteurs de la plage `1..50`.
- **Ce qui change** : uniquement les champs `balance` (`reinforcePerTurn` plafonné à `1` sur `#47`, `reinforceRampTurn` allongé sur les 8 graines, `maxActiveSpored` modéré sur `#12..#47`) et `creaturePool` (plafonné sur `#12..#47`), ce qui met à jour `hashMission`, `hashFull` et `hashBlueprint` pour ces 8 graines.
- **Graines strictement inchangées : `42 / 50`**, dont `#1` (`PURGE_ROOM` à `1` secteur) et les `41` contrats non-`PURGE_ROOM` ; dans [`segmentGenerator.test.ts`](../../src/game/__tests__/segmentGenerator.test.ts) (`1..20`), seules `#6`, `#12` et `#15` sont mises à jour en conséquence.

### Comparaison contre `corpus-v2` (`320` parties, référence non réécrite)

Exécution de `node scripts/calibrate-d100.mjs --no-write` contre [`docs/calibrage/corpus-v2-d100.json`](../calibrage/corpus-v2-d100.json) (`balanceHash` inchangé) :

| Contrat | Type | Réf. `corpus-v2` | Mesuré après | Écart (`pts`) | Tours moy. | Pertes moy. |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `proc-1` | `PURGE_ROOM` *(1 secteur)* | 100,0 % | **100,0 %** | `+0,0` | 7,35 | 0,53 |
| `proc-2` | `KILL_COUNT` | 85,0 % | **85,0 %** | `+0,0` | 9,05 | 0,15 |
| `proc-3` | `BOX_RETRIEVAL` | 100,0 % | **100,0 %** | `+0,0` | 5,48 | 0,38 |
| `proc-4` | `DEFEND` | 97,5 % | **97,5 %** | `+0,0` | 5,73 | 0,48 |
| `proc-5` | `ASSASSINATION` | 80,0 % | **80,0 %** | `+0,0` | 4,38 | 1,63 |
| **`proc-6`** | `PURGE_ROOM` *(2 secteurs, T2)* | 100,0 % | **97,5 %** | **`-2,5`** | 10,40 | 1,48 |
| `mission2` | `KILL_COUNT` | 97,5 % | **97,5 %** | `+0,0` | 6,05 | 0,45 |
| `mission4` | `SURVIVE_TURNS` | 70,0 % | **70,0 %** | `+0,0` | 6,43 | 2,38 |
| **Global** | `320` parties | **91,3 %** | **90,9 %** | **`-0,3`** | **6,86** | **0,93** |

- **Verdict `calibrate-d100.mjs`** : **`ÉQUIVALENCE DÉMONTRÉE`** (`proc-6` perd `2,5 pts` par variance RNG après passage `reinforceRampTurn : 3 → 4`, avec `10,40` tours et `1,48` pertes moyennes — confirmant que le palier 2 n'est pas trivialisé).

---

## 6. Limites honnêtes

1. **Échantillon `N = 10` par graine sur `evaluateMissionDanger`** : adapté au calibrage par graine et à la détection des `0 %`, mais sensible à la variance binomiale (`±25..30 pts` sur une graine isolée ; ex. `proc-6` passe de `100,0 %` à `97,5 %` sur `N = 40`).
2. **Plafond de vivier fixe par palier (`22..24` au palier 5)** : évite la submersion sur les cartes multi-secteurs de `160..210` cases, mais réduit aussi le nombre maximal d'ennemis disponibles si un joueur cherche à épuiser la carte pour maximiser les données de combat.
3. **Porteur unique du chalumeau (`Zora`)** : si `Zora` tombe tôt sur une carte à `3` secteurs en palier 5 (`#69` : `20 %` `W`, `7` `TORCH_LOST`), l'extraction de secours évite une partie des massacres (`3/8` `FAILED_EXTRACTED`), mais la survie de l'escouade reste fortement dépendante de la protection du porteur thermique sur les embranchements longs.
