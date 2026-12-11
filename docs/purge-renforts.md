# Échelonnement des renforts `PURGE_ROOM` multi-secteurs

Ce document formalise la règle d'échelonnement des renforts sur les contrats `PURGE_ROOM` à plusieurs secteurs (`infestedSectors.length >= 2`), sa justification par le budget de trajet et ses bornes d'application.

> **Invariant de conception maintenu :** le plancher strict à **`2` secteurs minimum hors palier 1** (et `1` secteur en Initiation `#1..#3`) reste inchangé. On ajuste la pression des renforts, jamais la topologie multi-secteurs.

---

## 1. Diagnostic : pourquoi le multi-secteurs saturait les paliers 4–5

Sur `PURGE_ROOM` à `k ∈ {2, 3}` secteurs :

1. **Un porteur thermique unique sur des branches distinctes (`BFS >= 5`)** : contrairement aux contrats à objectif ponctuel (`BOX_RETRIEVAL`, `ASSASSINATION`, `DEFEND`), `Zora` (`TORCH_PURGER`) doit visiter en série `k` salles sur des branches séparées puis rejoindre la zone d'extraction (`PA_opt = 63..96`, soit `10..14` tours effectifs sous feu ennemi).
2. **Inertie de `reinforceRampTurn` au palier 5** : dans [`computeDifficultyProfile`](../src/game/generator/difficulty.ts), dès que `difficultyBudget >= 85` (contrats `#39+`, palier 5), `reinforcePerTurn = 2` et `reinforceRampTurn = 1`. Or [`stepAiTurn`](../src/game/ai.ts) calcule :
   $$\text{desiredReinforce} = \begin{cases} 0 & \text{si } \text{activeEnemies} \ge \text{maxActiveSpored} \\ \min(2,\ \text{reinforcePerTurn} + 1) & \text{si } \text{turn} \ge \text{reinforceRampTurn} \\ \text{reinforcePerTurn} & \text{sinon} \end{cases}$$
   Lorsque `reinforcePerTurn = 2`, allonger `reinforceRampTurn` seul n'a **strictement aucun effet** (`2` avant comme après le seuil).
3. **Inflation du vivier avec `walkableTiles`** : les cartes à 2–3 secteurs comptent `160..211` cases praticables (contre `70..100` à 1 secteur). La formule de base `round(walkableTiles * 0.24) + 2*(tier - 1) + 4 + 2*(k - 1)` portait `creaturePool.total` à **`53..64` créatures** aux paliers 3–5, empêchant la décroissance $\sqrt{\text{remaining}/\text{total}}$ d'amortir les vagues avant que l'escouade ne soit submergée.

---

## 2. Justification par le budget de trajet

Soit $k \ge 1$ le nombre de secteurs infestés et $e = \max(0, k - 1)$ le nombre de secteurs supplémentaires au-delà du premier :

- Chaque branche supplémentaire ajoute environ **`+18..30 PA`** d'aller-retour plus `2 PA` de tir `TORCH`, soit **`+3` à `+5` tours** d'exposition continue pendant lesquels l'escouade ne peut pas camper en défense statique.
- Plus la marche est longue ($e$ grand) et plus chaque vague est létale (poids croissants de `spored_brute`, `spored_creeper_veiled`, `spored_grappler` dans `ENEMY_ROSTER_WEIGHTS` et présence du `mycelium_mother` dès le palier 3, avec `4..5` échos initiaux aux paliers 4–5), moins l'escouade peut absorber d'échos simultanés avant d'achever la purge et d'atteindre l'extraction.
- L'échelonnement ajuste donc trois leviers uniquement lorsque `winType === 'PURGE_ROOM'` et $k \ge 2$ :
  1. **`reinforcePerTurn = min(1, profile.reinforcePerTurn)`** : restaure une phase d'ouverture à `1` écho/tour avant l'accélération à `2` échos/tour (sans affecter les profils à `0`).
  2. **`reinforceRampTurn`** : retardé proportionnellement à $e$ et au palier (`PURGE_MULTI_SECTOR_PACING`), afin que l'accélération à `2` échos/tour survienne après la percée du premier secteur aux paliers 4–5.
  3. **`maxActiveSpored` et plafond du vivier `creaturePool.total`** : modérés aux paliers 3–5 proportionnellement à $e$, pour borner le pic simultané en coursive et permettre l'épuisement progressif du vivier sur la durée du trajet.

---

## 3. Règle paramétrique et bornes (`PURGE_MULTI_SECTOR_PACING`)

Définie dans [`src/game/generator/difficulty.ts`](../src/game/generator/difficulty.ts) via `PURGE_MULTI_SECTOR_PACING`, [`resolveMissionReinforceBalance`](../src/game/generator/difficulty.ts) et [`resolvePurgeMultiSectorPoolCap`](../src/game/generator/difficulty.ts), puis consommée dans [`assemble.ts`](../src/game/generator/segments/assemble.ts), [`fallback.ts`](../src/game/generator/fallback.ts) et [`computeMissionCreaturePoolSpec`](../src/game/noise.ts).

### Formules par palier (pour $k \ge 2$, $e = k - 1$)

| Palier | `reinforcePerTurn` | `reinforceRampTurn` | Plafond `maxActiveSpored` | Plafond `creaturePool.total` | Exemple `k = 2` (`e = 1`) | Exemple `k = 3` (`e = 2`) |
| :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **1** *(Initiation)* | `min(1, base)` | `base + 1·e` *(non atteint : `k=1`)* | inchangé | aucun | — *(exempté : 1 secteur)* | — |
| **2** *(Escarmouche)* | `1` | `base + 1·e` | inchangé (`10`) | aucun (`#6 = 31`) | `ramp = 4`, `act = 10`, `pool = 31` | `ramp = 5`, `act = 10` |
| **3** *(Incursion)* | `1` | `base + 1·e` | `max(6, min(base, 12 − e))` | `max(12, 40 − 4·(e − 1))` | `ramp = 3..4`, `act = 11`, `pool <= 40` | `ramp = 4..5`, `act = 10`, `pool <= 36` |
| **4** *(Assaut)* | `1` | `6 + 2·e` | `max(6, min(base, 11 − e))` | `max(12, 30 − 3·(e − 1))` | `ramp = 8`, `act = 10`, `pool <= 30` | `ramp = 10`, `act = 9`, `pool <= 27` |
| **5** *(Cauchemar)* | `1` | `8 + 3·e` | `max(6, min(base, 9 − e))` | `max(12, 24 − 2·(e − 1))` | `ramp = 11`, `act = 8`, `pool <= 24` | `ramp = 14`, `act = 7`, `pool <= 22` |

### Bornes et périmètre d'isolation

1. **Isolation stricte par type de contrat** : pour `KILL_COUNT`, `BOX_RETRIEVAL`, `DEFEND`, `ASSASSINATION`, `SECURE` et `SURVIVE_TURNS`, `resolveMissionReinforceBalance` et `computeMissionCreaturePoolSpec` restituent **exactement** les valeurs historiques de `profile`.
2. **Isolation `PURGE_ROOM` à 1 secteur** : lorsque `sectorCount <= 1` (`#1`, `Tuto IV`, `REFERENCE_MISSIONS[0]`), `extraSectors = 0` — aucune valeur n'est modifiée.
3. **Planchers de sécurité** : `maxActiveSpored >= 6`, `creaturePool.total >= 12` (hors tutoriels sans renfort et arènes de duel), `reinforcePerTurn <= 1` lorsque $k \ge 2$.
4. **Stabilité de `balanceHash`** : les tables globales hachées par `computeBalanceHash()` (`DIFFICULTY_BOUNDS`, `NOISE_SPAWN_PARAMS`, `ENEMY_ROSTER_WEIGHTS`, règles de combat d100) sont inchangées ; la référence [`corpus-v2-d100.json`](./calibrage/corpus-v2-d100.json) reste directement comparable sans réécriture.
