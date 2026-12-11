# Compte-rendu Jalon 5 — Catalogue de seeds, CLI de baking et `MissionSelector`

- **Date** : 2026-12-12
- **Branche** : `feat/seed-catalog` (depuis `main` = `71ac99b`)
- **Objectif** : implémenter le modèle `seed_catalog.json` sans géométrie, le CLI parallélisé et reprenable [`scripts/bake-seeds.mjs`](../../scripts/bake-seeds.mjs), la classification en 5 paliers de dangerosité avec rapport de rejet, le sélecteur côté jeu [`MissionSelector`](../../src/game/missionSelector.ts) avec stockage local et repli automatique, ainsi que la suite de tests et la documentation.

---

## 1. Étapes et historique des commits

| Étape | Commit | Périmètre |
| :--- | :--- | :--- |
| 1. Modèle & CLI reprenable | `8d032f8` | [`src/game/balanceHash.ts`](../../src/game/balanceHash.ts), [`src/game/generator/index.ts`](../../src/game/generator/index.ts) (`GENERATOR_VERSION`, `buildProceduralMissionWithBlueprint`), [`src/game/seedCatalog.ts`](../../src/game/seedCatalog.ts), [`src/game/sim/aggregate.ts`](../../src/game/sim/aggregate.ts), [`src/game/sim/baking.ts`](../../src/game/sim/baking.ts), [`scripts/bake-seeds.mjs`](../../scripts/bake-seeds.mjs) |
| 2. Sélecteur & intégration client | `d97b7b0` | [`src/game/missionSelector.ts`](../../src/game/missionSelector.ts), [`src/utils/seedCatalogClient.ts`](../../src/utils/seedCatalogClient.ts), [`src/utils/preferences.ts`](../../src/utils/preferences.ts), [`src/hooks/useUiPreferencesContext.ts`](../../src/hooks/useUiPreferencesContext.ts), [`src/pages/SettingsPage.tsx`](../../src/pages/SettingsPage.tsx), [`src/pages/MissionsPage.tsx`](../../src/pages/MissionsPage.tsx) |
| 3. Suite de tests Jalon 5 | `6cfe7ad` | [`src/game/__tests__/seedCatalog.test.ts`](../../src/game/__tests__/seedCatalog.test.ts) (7 axes : schéma, déterminisme, reprise par fichier partiel, rejet, péremption, sélecteur, budget taille), [`src/pages/__tests__/interactivePages.test.ts`](../../src/pages/__tests__/interactivePages.test.ts) |
| 4. Documentation & échantillon | *(ce commit)* | [`docs/seed-catalog.md`](../seed-catalog.md), [`docs/calibrage/seed-catalog-exemple.json`](../calibrage/seed-catalog-exemple.json) et le présent compte-rendu |

*(Voir `git log --oneline main..HEAD` pour le hash final du commit de documentation.)*

---

## 2. Empreintes et versions actives

- **`generatorVersion`** : `1.0.0` (`GENERATOR_VERSION` dans [`src/game/generator/index.ts`](../../src/game/generator/index.ts))
- **`balanceHash`** : `f41e1e776205f530` (identique à la référence figée [`docs/calibrage/corpus-v2-d100.json`](../calibrage/corpus-v2-d100.json) — aucune dérive introduite sur les tables d'équilibrage)
- **Séparation des chunks Vite (`vite.config.ts`)** : l'extraction de `computeBalanceHash` vers [`src/game/balanceHash.ts`](../../src/game/balanceHash.ts) permet à [`MissionSelector`](../../src/game/missionSelector.ts) de vérifier l'empreinte côté joueur sans importer `src/game/sim/` ni `src/game/salvagerAi.ts` dans le bundle principal (les chunks `admin-*` restent strictement isolés).

---

## 3. Mesures sur l'échantillon réel (`--count=3 --sims=2 --threads=4`)

Commande exécutée :

```bash
node scripts/bake-seeds.mjs \
  --count=3 \
  --sims=2 \
  --threads=4 \
  --output=docs/calibrage/seed-catalog-exemple.json
```

### Débit et durée mesurés
- **Graines évaluées** : `89` (lots `#1..#12`, plage `1..96` arrêtée dès que les 6 types de mission ont atteint `>= 3` entrées acceptées), soit `178` simulations.
- **Durée totale** : **`270,59 s`** sur `4` workers `node:worker_threads`.
- **Débit moyen mesuré** : **`0,71 sims/s`** sur l'ensemble des 12 lots (`1,34 sims/s` sur les petites cartes d'initiation `seeds 1..8`, puis `0,49` à `0,83 sims/s` sur les grandes cartes multi-secteurs de paliers 4–5).
- **Taille de [`docs/calibrage/seed-catalog-exemple.json`](../calibrage/seed-catalog-exemple.json)** : **`7 883` octets** (`7,70 Ko`) pour **`42` entrées** (`~181,3` octets/entrée hors en-tête) → projection à **`~363 Ko` pour `2 000` entrées**, largement sous le plafond de **500 Ko** (`512 000` octets).

### Répartition acceptées / rejetées et paliers sur l'échantillon

| Indicateur | Valeur mesurée |
| :--- | :--- |
| Acceptées | **`42`** (`47,2 %`) |
| Rejetées | **`47`** (`52,8 %`) : `TOO_PUNITIVE = 33`, `TOO_TRIVIAL = 5`, `OUT_OF_RANGE_LOW = 9`, `OUT_OF_RANGE_HIGH = 0` |
| Répartition par type | `PURGE_ROOM = 9`, `KILL_COUNT = 9`, `BOX_RETRIEVAL = 5`, `DEFEND = 3`, `ASSASSINATION = 9`, `SECURE = 7` |
| Répartition par palier | `T1 Recrue = 10`, `T2 Standard = 4`, `T3 Vétéran = 28`, `T4 Critique = 0`, `T5 Suicidaire = 0` |

### Analyse de la distribution (`T4 = 0, T5 = 0` sur `sims = 2`)
Avec `K = 2` simulations par graine, le taux de victoire $W$ ne peut prendre que trois valeurs : `{0 ; 0,5 ; 1,0}`.
- Tout $W = 0$ est rejeté par `TOO_PUNITIVE` ($W < 15\,\%$).
- Tout $W = 0{,}5$ place $45 \cdot (1 - W) = 22{,}5$, situant $D$ typiquement entre `37` et `61` (paliers `T2` et `T3`).
- Tout $W = 1{,}0$ place $45 \cdot (1 - W) = 0$, situant $D$ entre `4` (`OUT_OF_RANGE_LOW` / `TOO_TRIVIAL`) et `32` (`T1` et `T2`).

Les paliers `T4 [62, 78[` et `T5 [78, 90]` ne deviennent donc accessibles qu'à partir de $K \ge 10$ (et de façon régulière avec la recommandation de production **`--count=500 --sims=20`** où $W \in \{0{,}15 ; 0{,}20 ; \dots ; 0{,}45\}$ passe le filtre de faisabilité).

---

## 4. Écarts et observations

1. **Performance réelle vs cahier des charges** : le débit mesuré confirme que la production complète (`--count=500 --sims=20` sur 4 workers) représente plusieurs heures de calcul (~5 h 30), justifiant pleinement la sauvegarde incrémentale atomique (`*.partial.json` à chaque lot) et l'arrêt propre sur `SIGINT`/`SIGTERM`.
2. **Adaptation `node:worker_threads` + `.svg?raw`** : comme `src/game/catalog/` importe des `.svg?raw` et que `tsconfig.app.json` cible le navigateur sans `@types/node`, [`scripts/bake-seeds.mjs`](../../scripts/bake-seeds.mjs) génère un bundle ESM temporaire unique via `esbuild` (plugin `raw-svg-stub`) partagé par le processus principal et les *workers*, sans polluer `src/` ni ajouter de dépendance npm.
3. **Vérifications finales** : voir les sorties de `git log --oneline main..HEAD`, `git status --porcelain`, `npm run lint`, `npm test` et `npm run build` exécutées en clôture du jalon.
