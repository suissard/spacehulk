# Compte-rendu — Rééquilibrage du générateur procédural (post-jalon 3a)

- **Date** : 2026-12-12
- **Branche** : `feat/procgen-reequilibrage` (depuis `main` = `526095c`)
- **Objectif** : intégrer `ASSASSINATION` et `SECURE` dans la rotation normale pour toutes les graines avec pondération par palier, régénérer la base d'empreintes `1..50` en garde-fou anti-régression, vérifier la rétrocompatibilité des sauvegardes et valider les bornes sur un large échantillon.

---

## 1. Étapes et historique des commits

| Étape | Commit | Périmètre |
| :--- | :--- | :--- |
| 1. Rotation & pondération par palier | `44db4ff` | `generator/naming.ts` (`WIN_TYPE_WEIGHTS_BY_TIER`, `chooseWinTypeByTier`, `chooseWinType`), `generator/segments/assemble.ts`, `generator/index.ts`, `utils/uxHelpers.ts` (`getObjectiveIcon`), `pages/MissionsPage.tsx`, `pages/admin/ExperimentResultsPanel.tsx` (réutilisation de `WIN_TYPE_LABELS`) |
| 2. Fixtures, distribution & bornes | `a66882a` | `__fixtures__/procgenBaseline50.ts` (50 empreintes régénérées + `hashBlueprint`), `__tests__/procgenBaseline50.test.ts`, `__tests__/procgenRebalancing.test.ts`, mise à jour `__tests__/missionsAssassinationSecure.test.ts`, `__tests__/segmentGenerator.test.ts`, `__tests__/generator.test.ts` |
| 3. Documentation & compte-rendu | *(ce commit)* | [`docs/procgen-reequilibrage.md`](../procgen-reequilibrage.md) et le présent compte-rendu |

*(Les hashs complets sont consultables via `git log --oneline main..HEAD`.)*

---

## 2. Chiffres vérifiés (500 graines et bornes par type)

### Distribution observée (`1..500` et `1..50`)

| Type | `1..50` | % (`1..50`) | `1..500` | % (`1..500`) | Paliers (`T1 / T2 / T3 / T4 / T5`) |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `PURGE_ROOM` | 9 | 18,0 % | 85 | 17,0 % | `1 / 1 / 2 / 4 / 77` |
| `KILL_COUNT` | 9 | 18,0 % | 92 | 18,4 % | `1 / 0 / 2 / 4 / 85` |
| `BOX_RETRIEVAL` | 7 | 14,0 % | 86 | 17,2 % | `1 / 0 / 0 / 2 / 83` |
| `SURVIVE_TURNS` | 6 | 12,0 % | 81 | 16,2 % | `0 / 3 / 2 / 1 / 75` |
| `ASSASSINATION` | 10 | 20,0 % | 83 | 16,6 % | `0 / 1 / 1 / 3 / 78` |
| `SECURE` | 9 | 18,0 % | 73 | 14,6 % | `0 / 0 / 3 / 2 / 68` |
| **Total** | **50** | **100 %** | **500** | **100 %** | **`3 / 5 / 10 / 16 / 466`** |

### Bornes structurelles et validation statique

- **Validation `1..500`** ([`procgenRebalancing.test.ts`](../../src/game/__tests__/procgenRebalancing.test.ts)) : `500/500` cartes valides, `0` passage en fallback, `PA_opt <= 0.65 × PA_max_mission` respecté sur chaque graine (max observé : `0,645` sur `SECURE`, `0,612` sur `BOX_RETRIEVAL`, `0,350` sur `ASSASSINATION`, `0,328` sur `PURGE_ROOM`).
- **Bornes `ASSASSINATION`** (`1..500` + `125` cartes forcées sur les 5 paliers) : salle `BOSS_ROOM` présente, `16..25` cases praticables, emprise `>= 4×4`, distance BFS du Boss `>= minSpawnDistance` (`>= 8`), exactement `1` unité suivie par `state.bossId`, escorte bornée à `0..2` unités (`0` au palier 1).
- **Bornes `SECURE`** (`1..500` + `125` cartes forcées sur les 5 paliers) : `3..5` brèches (`4..5` en rotation `1..500`), toutes atteignables en BFS depuis le déploiement (`>= minSpawnDistance`), espacement inter-brèches `>= 3` Manhattan (`>= 5` BFS, diamètre `>= 6` Manhattan), objectif `M_seal` dans `[3..4]` et toujours `<= entryPoints.length`.
- **Empreintes `1..50`** : `19/50` graines au `WinType` inchangé conservent leur `hashMission` et `hashFull` à l'octet près ; les `31/50` autres reflètent uniquement le changement de `WinType` issu de la rotation pondérée.

---

## 3. Suites exécutées et écarts éventuels

- `npm run lint` : **0 erreur, 0 avertissement**.
- `npm test` : **121 fichiers de test / 858 tests passés** (`+7` tests par rapport à la base de `851`, `0` échec, `0` ignoré).
- `npm run build` (`build:hooks && tsc -b && vite build`) : **vert**.
- **Écarts / ajustements** :
  - Pour éviter tout timeout RPC de worker Vitest (`onTaskUpdate`) lors du balayage complet `1..500` sous charge parallèle, les deux boucles longues de [`procgenRebalancing.test.ts`](../../src/game/__tests__/procgenRebalancing.test.ts) cèdent régulièrement la boucle d'événements (`setTimeout(..., 0)`).
  - Les anciens tests qui imposaient la restriction historique `1..50` à 4 types dans [`missionsAssassinationSecure.test.ts`](../../src/game/__tests__/missionsAssassinationSecure.test.ts) et [`segmentGenerator.test.ts`](../../src/game/__tests__/segmentGenerator.test.ts) ont été alignés sur la rotation complète des 6 types.
