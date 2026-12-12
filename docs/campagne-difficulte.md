# Campagne dynamique et courbe de difficulté

Ce document spécifie la génération déterministe de la campagne dynamique de **Terra Nullius** à partir du catalogue de seeds [`public/seed_catalog.json`](../public/seed_catalog.json), implémentée dans [`src/game/campaign.ts`](../src/game/campaign.ts).

---

## 1. Courbe de difficulté (`computeCampaignCurvePoint`)

Pour toute position `i` (`0, 1, 2, ...`, 0-based ; carte affichée `#(i + 1)`), la fonction pure et déterministe `computeCampaignCurvePoint(i, config, availableTiers)` calcule le palier visé sans `Math.random` ni état global :

1. **Montée régulière** :
   $$\text{baseTier}(i) = \min\left(5,\ 1 + \left\lfloor \frac{i}{\text{tierStepMaps}} \right\rfloor\right)$$
   Avec la valeur par défaut `tierStepMaps = 40` :
   - positions `0..39` (cartes `1..40`) : palier de base `1` (*Recrue*),
   - positions `40..79` (cartes `41..80`) : palier de base `2` (*Standard*),
   - positions `80..119` (cartes `81..120`) : palier de base `3` (*Vétéran*),
   - positions `120..159` (cartes `121..160`) : palier de base `4` (*Critique*),
   - positions `160+` (cartes `161+`) : palier de base `5` (*Suicidaire*).

2. **Pic mineur** :
   Déclenché lorsque `spikeEveryMaps > 0`, `spikeTierDelta > 0`, `i > 0` et `i % spikeEveryMaps === 0` (défaut : toutes les `10` cartes, `+1` palier).

3. **Pic majeur** :
   Déclenché lorsque `bigSpikeEveryMaps > 0`, `bigSpikeTierDelta > 0`, `i > 0` et `i % bigSpikeEveryMaps === 0` (défaut : toutes les `20` cartes, `+2` paliers).

4. **Cumul (`spikeCumulative`)** :
   Quand les deux règles coïncident (par ex. à `i = 20, 40, 60, ...` avec `10` et `20`) :
   - si `spikeCumulative = true` (défaut) : $\Delta = \text{spikeTierDelta} + \text{bigSpikeTierDelta}$ (ex. `+3` à `i = 20` → palier `1 + 3 = 4`) ;
   - si `spikeCumulative = false` : $\Delta = \max(\text{spikeTierDelta}, \text{bigSpikeTierDelta})$ (ex. `+2` à `i = 20` → palier `1 + 2 = 3`).

5. **Bornage et repli de palier** :
   - Le palier visé est borné à $[1, 5]$ : $\text{targetTier} = \min(5, \max(1, \text{baseTier} + \Delta))$.
   - Si `targetTier` ne contient aucune entrée disponible dans le catalogue, la courbe redescend au palier inférieur le plus haut effectivement peuplé (`resolveAvailableTier`). Si aucun palier $\le \text{targetTier}$ n'est peuplé (cas synthétique), elle sélectionne le plus bas palier supérieur peuplé afin de ne jamais renvoyer de résultat vide.

---

## 2. Paramètres réglables et bornes

Les paramètres sont regroupés dans `CampaignCurveConfig` ([`src/game/campaign.ts`](../src/game/campaign.ts)), normalisés par `sanitizeCampaignCurveConfig`, persistés dans `localStorage` (`terranullius_campaign_curve_v1`) et modifiables depuis **Paramètres → Rythme des contrats → Courbe de difficulté de la campagne** ([`src/pages/SettingsPage.tsx`](../src/pages/SettingsPage.tsx)).

| Paramètre | Signification | Défaut | Borne min | Borne max |
| :--- | :--- | :---: | :---: | :---: |
| `tierStepMaps` | Nombre de cartes avant hausse du palier de base | `40` | `1` | `200` |
| `spikeEveryMaps` | Fréquence des pics mineurs (`0` = désactivé) | `10` | `0` | `100` |
| `spikeTierDelta` | Écart de palier du pic mineur | `1` | `0` | `4` |
| `bigSpikeEveryMaps` | Fréquence des pics majeurs (`0` = désactivé) | `20` | `0` | `200` |
| `bigSpikeTierDelta` | Écart de palier du pic majeur | `2` | `0` | `4` |
| `spikeCumulative` | Additionner les pics simultanés (`true`) ou garder le plus fort (`false`) | `true` | `false` | `true` |

---

## 3. Séquence et ordre de priorité des contraintes

`generateCampaignSequence(catalog, length, options)` construit une séquence déterministe (indexée par `i` via `mixSeed`) selon l'ordre de priorité strict suivant :

1. **Unicité de seed** (priorité maximale) : aucune seed déjà utilisée dans le cycle courant n'est re-tirée tant qu'il reste des seeds inutilisées dans la plage de paliers autorisée (`<= targetTier`).
2. **Variété des types (`missionType`)** :
   - Évite deux contrats consécutifs du même type (`type !== prevType`) et limite la série consécutive à `maxTypeRun = 2`.
   - En outre, lorsque un type représente plus de `50 %` des entrées restantes d'un palier (cas du palier 1 dans le catalogue actuel avec `90/119` `ASSASSINATION`), ce type majoritaire est alterné dès que `prevType !== majorityType`, évitant d'épuiser les types minoritaires dès les premières dizaines de cartes.
   - À défaut de contrainte contraire, les cycles `A-B-A-B` sont aussi évités via `prevType2`.
3. **Palier exact** : vise `targetTier`, ou à défaut le palier inférieur le plus haut contenant des entrées disponibles.

---

## 4. Comportement en cas de pénurie et de repli

- **Pénurie de variété dans un palier** : si toutes les entrées inutilisées d'un palier partagent le même `missionType` que la carte précédente, la contrainte de variété est relâchée (`relaxedVariety = true`) **plutôt que de répéter une seed**.
- **Pénurie d'un palier (ex. Palier 5 = 6 entrées)** : après consommation des 6 entrées du palier 5 (positions `40`, `60`, `80`, `100`, `120`, `130` avec la config par défaut), toute nouvelle demande de palier 5 redescend au palier 4 (`987` entrées) sans jamais bloquer la séquence.
- **Épuisement complet d'une plage de paliers (séquence longue / infinie)** : si tous les paliers $\le \text{targetTier}$ présents dans le catalogue ont été entièrement consommés (par ex. au-delà de `2 015` cartes sur le catalogue complet, ou sur un petit catalogue de test), les seeds de cette plage sont recyclées en début de cycle (en évitant de répéter immédiatement la seed `i - 1`), sans casser la courbe de difficulté.
- **Catalogue absent ou périmé** : si `seed_catalog.json` est absent (`404` / `null`), invalide ou porte un `balanceHash` / `generatorVersion` différent du code actif, `generateCampaignSequence` renvoie `source: 'fallback'` et la page **Contrats** bascule automatiquement sur la grille séquentielle standard (`Contrats #1 – #20` via `getProceduralMission`).

---

## 5. Exemple de séquence (positions 0 à 60, config par défaut)

Séquence générée sur `public/seed_catalog.json` (`balanceHash=f41e1e776205f530`, `2 015` entrées) avec `DEFAULT_CAMPAIGN_CURVE_CONFIG` (`40 / 10 / 20`, `spikeCumulative = true`) :

| Pos. `i` | Carte | Base | Visé | Résolu | Pic | Seed | Type | $D$ |
| :---: | :---: | :---: | :---: | :---: | :--- | :---: | :--- | :---: |
| `0` | `#1` | 1 | 1 | 1 (Recrue) | — | `972` | `ASSASSINATION` | `26.6` |
| `1` | `#2` | 1 | 1 | 1 (Recrue) | — | `514` | `BOX_RETRIEVAL` | `29.7` |
| `2` | `#3` | 1 | 1 | 1 (Recrue) | — | `1062` | `ASSASSINATION` | `25.41` |
| `3` | `#4` | 1 | 1 | 1 (Recrue) | — | `4` | `DEFEND` | `16.04` |
| `4` | `#5` | 1 | 1 | 1 (Recrue) | — | `2839` | `ASSASSINATION` | `25.19` |
| `5` | `#6` | 1 | 1 | 1 (Recrue) | — | `1067` | `PURGE_ROOM` | `28.53` |
| `6` | `#7` | 1 | 1 | 1 (Recrue) | — | `1251` | `ASSASSINATION` | `28.22` |
| `7` | `#8` | 1 | 1 | 1 (Recrue) | — | `2031` | `BOX_RETRIEVAL` | `29.11` |
| `8` | `#9` | 1 | 1 | 1 (Recrue) | — | `1128` | `ASSASSINATION` | `23.79` |
| `9` | `#10` | 1 | 1 | 1 (Recrue) | — | `1663` | `PURGE_ROOM` | `18.16` |
| `10` | `#11` | 1 | **2** | **2 (Standard)** | **Mineur (+1)** | `1538` | `BOX_RETRIEVAL` | `39.57` |
| `11` | `#12` | 1 | 1 | 1 (Recrue) | — | `2608` | `ASSASSINATION` | `19.34` |
| `12` | `#13` | 1 | 1 | 1 (Recrue) | — | `1006` | `PURGE_ROOM` | `23.92` |
| `13` | `#14` | 1 | 1 | 1 (Recrue) | — | `1063` | `ASSASSINATION` | `22.62` |
| `14` | `#15` | 1 | 1 | 1 (Recrue) | — | `2366` | `KILL_COUNT` | `27.99` |
| `15` | `#16` | 1 | 1 | 1 (Recrue) | — | `1041` | `ASSASSINATION` | `18.55` |
| `16` | `#17` | 1 | 1 | 1 (Recrue) | — | `2073` | `PURGE_ROOM` | `27.72` |
| `17` | `#18` | 1 | 1 | 1 (Recrue) | — | `2637` | `ASSASSINATION` | `21.69` |
| `18` | `#19` | 1 | 1 | 1 (Recrue) | — | `1216` | `KILL_COUNT` | `16.45` |
| `19` | `#20` | 1 | 1 | 1 (Recrue) | — | `1337` | `ASSASSINATION` | `22.93` |
| `20` | `#21` | 1 | **4** | **4 (Critique)** | **Cumulé (+3)** | `357` | `DEFEND` | `67.04` |
| `21` | `#22` | 1 | 1 | 1 (Recrue) | — | `1137` | `ASSASSINATION` | `20.48` |
| `22` | `#23` | 1 | 1 | 1 (Recrue) | — | `1866` | `KILL_COUNT` | `26.93` |
| `23` | `#24` | 1 | 1 | 1 (Recrue) | — | `2242` | `ASSASSINATION` | `18.91` |
| `24` | `#25` | 1 | 1 | 1 (Recrue) | — | `1292` | `PURGE_ROOM` | `26.16` |
| `25` | `#26` | 1 | 1 | 1 (Recrue) | — | `2808` | `ASSASSINATION` | `20.17` |
| `26` | `#27` | 1 | 1 | 1 (Recrue) | — | `1243` | `KILL_COUNT` | `29.0` |
| `27` | `#28` | 1 | 1 | 1 (Recrue) | — | `2556` | `ASSASSINATION` | `20.69` |
| `28` | `#29` | 1 | 1 | 1 (Recrue) | — | `1433` | `PURGE_ROOM` | `29.96` |
| `29` | `#30` | 1 | 1 | 1 (Recrue) | — | `2783` | `ASSASSINATION` | `28.4` |
| `30` | `#31` | 1 | **2** | **2 (Standard)** | **Mineur (+1)** | `18` | `SECURE` | `40.7` |
| `31` | `#32` | 1 | 1 | 1 (Recrue) | — | `67` | `ASSASSINATION` | `29.08` |
| `32` | `#33` | 1 | 1 | 1 (Recrue) | — | `828` | `KILL_COUNT` | `24.66` |
| `33` | `#34` | 1 | 1 | 1 (Recrue) | — | `486` | `ASSASSINATION` | `21.98` |
| `34` | `#35` | 1 | 1 | 1 (Recrue) | — | `1652` | `PURGE_ROOM` | `20.42` |
| `35` | `#36` | 1 | 1 | 1 (Recrue) | — | `1282` | `ASSASSINATION` | `20.32` |
| `36` | `#37` | 1 | 1 | 1 (Recrue) | — | `2876` | `KILL_COUNT` | `23.06` |
| `37` | `#38` | 1 | 1 | 1 (Recrue) | — | `93` | `ASSASSINATION` | `21.42` |
| `38` | `#39` | 1 | 1 | 1 (Recrue) | — | `1951` | `PURGE_ROOM` | `27.16` |
| `39` | `#40` | 1 | 1 | 1 (Recrue) | — | `1267` | `ASSASSINATION` | `29.26` |
| `40` | `#41` | **2** | **5** | **5 (Suicidaire)** | **Cumulé (+3)** | `3089` | `KILL_COUNT` | `78.01` |
| `41` | `#42` | 2 | 2 | 2 (Standard) | — | `1776` | `DEFEND` | `44.9` |
| `42` | `#43` | 2 | 2 | 2 (Standard) | — | `2238` | `PURGE_ROOM` | `41.45` |
| `43` | `#44` | 2 | 2 | 2 (Standard) | — | `1038` | `BOX_RETRIEVAL` | `40.41` |
| `44` | `#45` | 2 | 2 | 2 (Standard) | — | `1384` | `ASSASSINATION` | `33.36` |
| `45` | `#46` | 2 | 2 | 2 (Standard) | — | `313` | `DEFEND` | `44.39` |
| `46` | `#47` | 2 | 2 | 2 (Standard) | — | `704` | `BOX_RETRIEVAL` | `42.71` |
| `47` | `#48` | 2 | 2 | 2 (Standard) | — | `2992` | `ASSASSINATION` | `34.94` |
| `48` | `#49` | 2 | 2 | 2 (Standard) | — | `468` | `DEFEND` | `39.96` |
| `49` | `#50` | 2 | 2 | 2 (Standard) | — | `2087` | `PURGE_ROOM` | `44.05` |
| `50` | `#51` | 2 | **3** | **3 (Vétéran)** | **Mineur (+1)** | `3036` | `ASSASSINATION` | `58.89` |
| `51` | `#52` | 2 | 2 | 2 (Standard) | — | `2101` | `DEFEND` | `42.78` |
| `52` | `#53` | 2 | 2 | 2 (Standard) | — | `919` | `PURGE_ROOM` | `39.3` |
| `53` | `#54` | 2 | 2 | 2 (Standard) | — | `8` | `BOX_RETRIEVAL` | `32.32` |
| `54` | `#55` | 2 | 2 | 2 (Standard) | — | `331` | `ASSASSINATION` | `30.46` |
| `55` | `#56` | 2 | 2 | 2 (Standard) | — | `113` | `PURGE_ROOM` | `36.0` |
| `56` | `#57` | 2 | 2 | 2 (Standard) | — | `1936` | `KILL_COUNT` | `43.63` |
| `57` | `#58` | 2 | 2 | 2 (Standard) | — | `1377` | `ASSASSINATION` | `33.76` |
| `58` | `#59` | 2 | 2 | 2 (Standard) | — | `2933` | `BOX_RETRIEVAL` | `43.46` |
| `59` | `#60` | 2 | 2 | 2 (Standard) | — | `1738` | `PURGE_ROOM` | `31.82` |
| `60` | `#61` | 2 | **5** | **5 (Suicidaire)** | **Cumulé (+3)** | `48` | `ASSASSINATION` | `79.03` |
