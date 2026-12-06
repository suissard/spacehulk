# Compte rendu — Comparateur de puissance des monstruosités (`/admin/duel`)

- **Branche** : `feat/admin-duel-puissance` (depuis `main` = `b868081`)
- **Date** : 2026-12-06
- **Objectif** : recentrer l’outil `/admin/duel` sur son usage réel — comparer la puissance intrinsèque des 6 monstruosités en duel `1 vs 1` contre un Ferrailleur personnalisable, selon la distance (corps à corps vs tir dégagé).

---

## Étape 0 — Mise à jour de `docs/admin-duel.md` (`3f97317`)

- Repositionnement du document comme **comparateur de puissance des monstruosités** (`1 Ferrailleur vs 1 monstruosité`).
- Définition des axes du tableau croisé : **distances en lignes** (`1..12`, défaut `2, 4, 6, 8`), **monstruosités en colonnes** (les 6), **unité testée en en-tête**, avec ligne de synthèse par monstre.
- Justification du `1 vs 1 × distances` par rapport à l’ancien tableau `escouade × monstruosité` qui saturait les résultats à ~100 %.
- Documentation explicite de ce que mesure une cellule (taux de victoire + IC Wilson 95 %, qui meurt, tours, tirs / Alerte / mêlées) et de ce que le banc **ne mesure pas** (couvert, terrain, objectifs de contrat, sas, plusieurs ennemis).

---

## Étape 1 — Unité unique (`attackerCount = 1`) et axe distance (`94eee30`)

- **`src/game/sim/duel.ts`** : `DUEL_DEFAULT_ATTACKERS = 1` ; `validateDuelMissionConfig` impose `1` assaillant par défaut.
- **`src/game/sim/duelMatrix.ts`** : refonte autour de `DuelUnitDef` (un seul Ferrailleur : nom, dotation, armure), `DEFAULT_DUEL_DISTANCES = [2, 4, 6, 8]`, `duelCellKey(unitId, distance, monstrosity)`, agrégation `(unité × distance × monstruosité)` avec `summaryByMonstrosity` (synthèse toutes distances), et `attackerCount = 1` imposé dans `expandDuelTasks` / `runDuelMatrix` / `runDuelUnitMatrix`.
- **`src/workers/simWorker.ts` & `src/hooks/useDuelRunner.ts`** : propagation de `attackerCount` et `unitId`.
- **Tests (`duel.test.ts`, `duelMatrix.test.ts`)** : vérification du `1 vs 1` par défaut, du tri/validation des distances, et de la variation effective entre distance `1` (corps à corps, `0` Alerte) et distance `10` (tir, Alerte > 0) pour `HEAVY_RIVETER` vs `spored_brute`.

---

## Étape 2 — Interface `/admin/duel` (`c525d78`)

- **Éditeur d’unité unique (`SingleUnitEditor`)** : nom libre, sélecteur de dotation (`LOADOUT_ORDER`) et sélecteur d’armure (`ARMOR_ORDER`) avec profil effectif et alerte d’incompatibilité réglementaire, en remplacement du tableau d’escouade à 5 emplacements.
- **Choix des distances** : cases à cocher `1..12` et raccourcis prédéfinis (`Défaut (2, 4, 6, 8)`, `Échelle large (1, 2, 3, 4, 6, 8, 10, 12)`, `Contact & Tir (1, 2, 6, 10)`).
- **Liste de configurations** : ajout, duplication et suppression de configurations d’unité, avec onglets de sélection au-dessus du tableau pour comparer plusieurs unités sans transformer le tableau en cube 3D.
- **Tableau croisé (`DuelCrossTable`)** : lignes = distances, colonnes = monstruosités (icône + nom), ligne `Synthèse` en pied de tableau pour classer la puissance, code couleur, IC 95 %, tours / tirs / mêlées, et panneau de détail au clic.
- **Tests (`DuelPage.test.ts`)** : couverture du rendu par défaut (`960 duels`), des lignes de distances, de la ligne `Synthèse`, des codes couleur et du panneau de détail.

---

## Étape 3 — Vérification réelle (`test(duel): …`)

Mesures exécutées avec `runDuelUnitMatrix` sur **20 itérations** (graines `1..20`) aux distances **2 cases** (contact / tir immédiat) et **8 cases** (tir / Alerte en couloir dégagé), contre les 6 monstruosités.

### 1. Ferrailleur standard (`FOREMAN_CUTTER`, armure par défaut)

| Distance | Sporulé Infesté | Agrippeur Spore | Rampeur Spore | Rampeur Voilé | Souche Noueuse | Mycète-Mère |
| --- | --- | --- | --- | --- | --- | --- |
| **2 cases** | **100 %** (IC 84–100 %, 1,0 t., 2,3 tir, 0,0 CàC) | **100 %** (IC 84–100 %, 1,0 t., 2,3 tir, 0,0 CàC) | **100 %** (IC 84–100 %, 1,0 t., 2,3 tir, 0,0 CàC) | **100 %** (IC 84–100 %, 1,0 t., 2,3 tir, 0,0 CàC) | **90 %** (IC 70–97 %, 1,0 t., 4,7 tir, 0,5 CàC) | **50 %** (IC 30–70 %, 1,0 t., 5,5 tir, 0,6 CàC) |
| **8 cases** | **100 %** (IC 84–100 %, 3,0 t., 2,3 tir OW, 0,0 CàC) | **100 %** (IC 84–100 %, 3,0 t., 2,3 tir OW, 0,0 CàC) | **100 %** (IC 84–100 %, 1,0 t., 2,3 tir OW, 0,0 CàC) | **100 %** (IC 84–100 %, 1,0 t., 2,3 tir OW, 0,0 CàC) | **100 %** (IC 84–100 %, 1,9 t., 5,6 tir OW, 0,0 CàC) | **100 %** (IC 84–100 %, 2,4 t., 7,0 tir OW, 0,0 CàC) |
| **Synthèse** | **100 %** | **100 %** | **100 %** | **100 %** | **95 %** | **75 %** |

### 2. Riveuse lourde (`HEAVY_RIVETER`, armure par défaut)

| Distance | Sporulé Infesté | Agrippeur Spore | Rampeur Spore | Rampeur Voilé | Souche Noueuse | Mycète-Mère |
| --- | --- | --- | --- | --- | --- | --- |
| **2 cases** | **100 %** (IC 84–100 %, 1,0 t., 2,5 tir, 0,0 CàC) | **100 %** (IC 84–100 %, 1,0 t., 2,5 tir, 0,0 CàC) | **100 %** (IC 84–100 %, 1,0 t., 2,4 tir, 0,1 CàC) | **100 %** (IC 84–100 %, 1,0 t., 2,4 tir, 0,1 CàC) | **60 %** (IC 39–78 %, 1,0 t., 4,8 tir, 0,5 CàC) | **30 %** (IC 15–52 %, 1,0 t., 4,7 tir, 0,7 CàC) |
| **8 cases** | **100 %** (IC 84–100 %, 3,0 t., 2,4 tir OW, 0,0 CàC) | **100 %** (IC 84–100 %, 3,0 t., 2,4 tir OW, 0,0 CàC) | **100 %** (IC 84–100 %, 1,1 t., 2,5 tir OW, 0,1 CàC) | **100 %** (IC 84–100 %, 1,1 t., 2,4 tir OW, 0,1 CàC) | **100 %** (IC 84–100 %, 1,9 t., 5,8 tir OW, 0,0 CàC) | **100 %** (IC 84–100 %, 2,5 t., 7,3 tir OW, 0,0 CàC) |
| **Synthèse** | **100 %** | **100 %** | **100 %** | **100 %** | **80 %** | **65 %** |

---

## Constats, écarts et limites

1. **Classement de puissance effectif** : à 2 cases, la **Mycète-Mère** est nettement la monstruosité la plus dangereuse (`30 %` face à `HEAVY_RIVETER`, `50 %` face à `FOREMAN_CUTTER`), suivie de la **Souche Noueuse** (`60 %` / `90 %`).
2. **Effet net de la distance** : à 8 cases en couloir droit dégagé, la mise en Alerte systématique permet d’abattre même la Mycète-Mère et la Souche Noueuse avant tout assaut au corps à corps (`100 %` de victoire, `0,0 CàC`, `5,6 à 7,3` tirs d’Alerte). À 2 cases, le combat bascule au contact (`0,5 à 0,7 CàC`) et fait chuter le taux de victoire du Ferrailleur.
3. **Limite de discrimination sur les 4 monstres légers** : en `1 vs 1` contre un tireur standard ou lourd (`FOREMAN_CUTTER` ou `HEAVY_RIVETER`), les 4 monstruosités légères (`spored`, `spored_grappler`, `spored_creeper`, `spored_creeper_veiled`) tombent à `100 %` dès le tour 1 à 2 cases comme à 8 cases. Pour comparer ces 4 monstres entre eux, il faut tester des dotations plus spécialisées au corps à corps (ex. `BREACH_SAW`, `DUAL_SHEARS`, `RAM_SHIELD`) ou des configurations moins armées.
4. **Hors périmètre** : ces chiffres ne mesurent pas le couvert, les angles, les sas, les objectifs ni les vagues d’ennemis multiples.
