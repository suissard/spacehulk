# Compte rendu — Jalon 2 : `LevelBlueprint`, `GameLevelAdapter` et Extraction Duale

- **Branche** : `feat/procgen-jalon-2` (base `main` = `08c330d`)
- **Date** : 2026-12-12
- **Périmètre** : Jalon 2 du cahier des charges [cahier-des-charges-procgen.md](file:///home/admini/spacehulk/docs/cahier-des-charges-procgen.md), recadré par [procgen-audit.md](file:///home/admini/spacehulk/docs/procgen-audit.md) (§ 6.3).

---

## 1. Étapes réalisées (1 commit par étape)

1. `1ad0002` — `test(procgen): figer les empreintes de référence des graines 1..50` : capture avant refonte de `hashMission` et `hashFullMission` pour les 50 premiers contrats dans [procgenBaseline50.ts](file:///home/admini/spacehulk/src/game/__fixtures__/procgenBaseline50.ts).
2. `5ae4017` — `feat(procgen): introduire LevelBlueprint et GameLevelAdapter` : création de [blueprint.ts](file:///home/admini/spacehulk/src/game/generator/blueprint.ts) (`LevelBlueprint`, `hashBlueprint`, `computeCriticalPathDetours`, `selectBlueprintRewards`) et [adapter.ts](file:///home/admini/spacehulk/src/game/generator/adapter.ts) (`GameLevelAdapter`), refactoring de [assemble.ts](file:///home/admini/spacehulk/src/game/generator/segments/assemble.ts).
3. `40e1f80` — `feat(procgen): supporter l'extraction duale et la zone d'extraction distante` : règles de victoire ([boxRetrieval.ts](file:///home/admini/spacehulk/src/game/victory/boxRetrieval.ts), [extractAfterObjective.ts](file:///home/admini/spacehulk/src/game/victory/extractAfterObjective.ts), [victory/index.ts](file:///home/admini/spacehulk/src/game/victory/index.ts)), IA escouade ([salvagerAi.ts](file:///home/admini/spacehulk/src/game/salvagerAi.ts)), sauvegardes ([savegame.ts](file:///home/admini/spacehulk/src/utils/savegame.ts)), libellés ([uxHelpers.ts](file:///home/admini/spacehulk/src/utils/uxHelpers.ts)) et rendu/légende ([drawBoard.ts](file:///home/admini/spacehulk/src/render/drawBoard.ts), [Board.tsx](file:///home/admini/spacehulk/src/components/Board.tsx)).
4. `1c2a3e7` — `feat(procgen): valider PA_opt, détours REWARD et réparation locale` : calcul exact `computeOptimalApToTargets` dans [movePreview.ts](file:///home/admini/spacehulk/src/game/movePreview.ts), validation `PA_opt <= 0.65 × PA_max_mission`, contrôle de détour `[4..12]` et `repairBlueprint` (`<= 3` corrections) dans [validation.ts](file:///home/admini/spacehulk/src/game/generator/validation.ts).
5. `12f9202` — `feat(procgen): permettre le chargement par graine via URL sur /jeu` : parseur [gameUrlSeed.ts](file:///home/admini/spacehulk/src/utils/gameUrlSeed.ts) branché dans [useUiOverlayContext.ts](file:///home/admini/spacehulk/src/hooks/useUiOverlayContext.ts) et [useGameSession.ts](file:///home/admini/spacehulk/src/hooks/useGameSession.ts).
6. `9f5331c` — `test(procgen): couvrir blueprint, extraction duale, validation PA_opt, réparation locale et URL` : suite [procgenJalon2.test.ts](file:///home/admini/spacehulk/src/game/__tests__/procgenJalon2.test.ts) et contrôle `hashBlueprint` dans [procgenBaseline50.test.ts](file:///home/admini/spacehulk/src/game/__tests__/procgenBaseline50.test.ts).

---

## 2. Preuves chiffrées et comparaison des 50 empreintes (`1..50`)

- **Non-régression stricte `1..50`** : **50 / 50** graines produisent exactement la même `MissionDef` (`hashMission` et `hashFullMission` inchangés à l'octet près) qu'avant la refonte.
- **Échantillon `1..200` (`isExtractionAtEntry = true`)** : **0** rejet `PA_opt > 0.65 × PA_max_mission` (ratio maximal mesuré : `57.2 %` sur `1..200`, `54.2 %` sur `1..50`), **0** carte sans récompense `REWARD` dans `[4..12]`.
- **Échantillon `1..50` (`BOX_RETRIEVAL`, `isExtractionAtEntry = false`)** : **0** fallback, ratio `PA_opt / PA_max` maximal mesuré : `51.3 %`.
- **Tests** : progression de **117 fichiers / 825 tests** (base `08c330d`) à **119 fichiers / 838 tests** verts.

### Tableau des 50 graines de référence (`1..50`)

| Seed | `winType` | Grille | `hashMission` (inchangé) | `hashBlueprint` | `PA_opt / PA_max` | `REWARD` (détours) |
| ---: | :--- | :---: | :--- | :--- | :---: | :--- |
| 1 | `PURGE_ROOM` | 21×14 | `b9a5f289549e26ac` | `95c3893893ba9079` | 19/92 (20.7%) | 3 (10,12,8) |
| 2 | `KILL_COUNT` | 21×14 | `e149c77cbb1d304b` | `462a4db376eea495` | 0/68 (0.0%) | 3 (4,4,10) |
| 3 | `BOX_RETRIEVAL` | 21×14 | `532c0cee07e3af6c` | `49940ed82f26df2e` | 35/108 (32.4%) | 2 (6,12) |
| 4 | `SURVIVE_TURNS` | 28×14 | `c9e3b96f7f253681` | `80a00220f50522bd` | 0/20 (0.0%) | 2 (5,5) |
| 5 | `SURVIVE_TURNS` | 28×14 | `ac956a001f031fbc` | `bdd19dc3fd731341` | 0/24 (0.0%) | 2 (4,12) |
| 6 | `PURGE_ROOM` | 28×14 | `b249c05c6af84555` | `5831f1fdf7bf2e31` | 25/104 (24.0%) | 3 (6,4,4) |
| 7 | `BOX_RETRIEVAL` | 28×14 | `b266dc07db0e3171` | `193e0cb2b1e0854a` | 50/120 (41.7%) | 3 (6,6,11) |
| 8 | `BOX_RETRIEVAL` | 28×14 | `93270305bc6fb297` | `7916d50224ccf42d` | 65/120 (54.2%) | 3 (10,4,8) |
| 9 | `KILL_COUNT` | 21×21 | `021b4f32d40b4c25` | `8fc945a99df593b3` | 0/76 (0.0%) | 3 (4,8,12) |
| 10 | `BOX_RETRIEVAL` | 21×21 | `bf4cdfb764f2b6cc` | `f66dbf76a1e88cf3` | 48/128 (37.5%) | 3 (10,12,10) |
| 11 | `BOX_RETRIEVAL` | 21×21 | `5b3428833c8df3c3` | `ef0ed04e8919787f` | 47/128 (36.7%) | 3 (12,8,8) |
| 12 | `PURGE_ROOM` | 21×21 | `eb7cd31947d75fd1` | `fcc996787dca42cd` | 25/112 (22.3%) | 3 (4,6,12) |
| 13 | `SURVIVE_TURNS` | 21×21 | `5830fdd920534079` | `fd64e5247c88ac09` | 0/28 (0.0%) | 3 (4,8,12) |
| 14 | `SURVIVE_TURNS` | 21×21 | `4809d4540ed1f270` | `cb7fb69f639a07de` | 0/28 (0.0%) | 2 (4,8) |
| 15 | `PURGE_ROOM` | 21×21 | `81fb55c99c78e2e8` | `8e5108d9c850002c` | 19/112 (17.0%) | 3 (4,6,8) |
| 16 | `SURVIVE_TURNS` | 21×21 | `aacd962b6b9e5b68` | `492e06f537d46dba` | 0/28 (0.0%) | 3 (8,4,4) |
| 17 | `KILL_COUNT` | 21×21 | `8cf21dc913c5ba4b` | `7c24e1e32343a9d1` | 0/88 (0.0%) | 3 (4,10,8) |
| 18 | `SURVIVE_TURNS` | 21×21 | `9e50a4305ad73bf1` | `9e74459810e94c65` | 0/28 (0.0%) | 3 (12,4,6) |
| 19 | `SURVIVE_TURNS` | 28×21 | `9c2d9a532e207495` | `7840df2a799146bf` | 0/28 (0.0%) | 3 (4,12,12) |
| 20 | `SURVIVE_TURNS` | 28×21 | `f6fa6bd81ce3e6c3` | `1316f5dc045208f4` | 0/28 (0.0%) | 3 (8,6,4) |
| 21 | `PURGE_ROOM` | 28×21 | `ad05087ef7a3ae81` | `ac0cf2808d832932` | 32/128 (25.0%) | 3 (12,4,6) |
| 22 | `SURVIVE_TURNS` | 28×21 | `bdf947472b742f81` | `8c4755b1d3b269ab` | 0/28 (0.0%) | 2 (10,12) |
| 23 | `SURVIVE_TURNS` | 28×21 | `a92d70939ee47a74` | `f98110b3393bad14` | 0/32 (0.0%) | 3 (8,4,12) |
| 24 | `PURGE_ROOM` | 28×21 | `5e1e5778a6fdb3ae` | `0eecf54ce5fde3ed` | 33/128 (25.8%) | 3 (4,6,4) |
| 25 | `KILL_COUNT` | 28×21 | `f5ad68e1cdf10578` | `2174a0055efc15d9` | 0/92 (0.0%) | 3 (6,6,10) |
| 26 | `KILL_COUNT` | 28×21 | `18883d4a8d07cb38` | `9157af173f41745d` | 0/96 (0.0%) | 3 (10,10,4) |
| 27 | `KILL_COUNT` | 28×21 | `894835ad3a53bb74` | `440b62512ed81f91` | 0/96 (0.0%) | 3 (4,4,9) |
| 28 | `PURGE_ROOM` | 28×21 | `9d7b8620c46f5380` | `ba290a7bf54fdb0b` | 25/128 (19.5%) | 3 (7,6,8) |
| 29 | `SURVIVE_TURNS` | 28×21 | `59e8d22ff960eda6` | `86a14be6a122830c` | 0/32 (0.0%) | 3 (4,6,4) |
| 30 | `PURGE_ROOM` | 28×21 | `b95a3e2dd2a4fb55` | `65f5f52e5846e045` | 33/128 (25.8%) | 3 (8,10,4) |
| 31 | `KILL_COUNT` | 28×21 | `2cfa235c65dcba43` | `a1ee2a6490dcb372` | 0/96 (0.0%) | 3 (4,4,10) |
| 32 | `PURGE_ROOM` | 28×21 | `c7d1259e332a5530` | `b1c75ce402850209` | 33/128 (25.8%) | 3 (8,8,12) |
| 33 | `BOX_RETRIEVAL` | 28×21 | `e5b1b659c6a2397d` | `c483f6fccfd95433` | 59/152 (38.8%) | 3 (8,4,6) |
| 34 | `KILL_COUNT` | 28×21 | `81709f6623ce237e` | `ab680371a23c81f6` | 0/100 (0.0%) | 3 (12,8,4) |
| 35 | `SURVIVE_TURNS` | 28×21 | `49209998b3395f5e` | `e6452a8d9f4e0b1b` | 0/32 (0.0%) | 3 (10,4,6) |
| 36 | `SURVIVE_TURNS` | 28×21 | `2561719aef66bbb2` | `4abdfabdd9e9943b` | 0/32 (0.0%) | 3 (11,8,7) |
| 37 | `SURVIVE_TURNS` | 28×21 | `23d787777c1599ea` | `b7974a6ed9a179c9` | 0/32 (0.0%) | 3 (12,4,4) |
| 38 | `SURVIVE_TURNS` | 28×21 | `81335ca26478a2de` | `c3dfb35a4c4bce87` | 0/32 (0.0%) | 3 (4,12,4) |
| 39 | `KILL_COUNT` | 28×21 | `93df98037747134a` | `29fbbc90d55d3740` | 0/100 (0.0%) | 2 (8,4) |
| 40 | `BOX_RETRIEVAL` | 28×21 | `21e91f4c4c408d83` | `0cf4023c077720e1` | 53/152 (34.9%) | 3 (6,8,12) |
| 41 | `KILL_COUNT` | 28×21 | `674fb80dccf771f8` | `efa150f29e304bfd` | 0/100 (0.0%) | 3 (6,9,6) |
| 42 | `KILL_COUNT` | 28×21 | `efb8a0c0ffb9b953` | `331612e52126c6b7` | 0/100 (0.0%) | 3 (6,12,4) |
| 43 | `KILL_COUNT` | 28×21 | `6f7de68a25ab3abd` | `ef058582e8a987ed` | 0/100 (0.0%) | 2 (12,4) |
| 44 | `BOX_RETRIEVAL` | 28×21 | `31d50ff5c0c108f1` | `26b9bbc0f0ca88eb` | 50/152 (32.9%) | 3 (10,6,6) |
| 45 | `KILL_COUNT` | 28×21 | `b0a7127caf116aed` | `e010fd9a5e5c522f` | 0/104 (0.0%) | 3 (4,4,10) |
| 46 | `SURVIVE_TURNS` | 28×21 | `24ab1cc6238a7005` | `8352ab8d4bb1f963` | 0/32 (0.0%) | 3 (12,6,12) |
| 47 | `PURGE_ROOM` | 28×21 | `3daed6c8c24e1da0` | `f3a9161b433b9161` | 25/128 (19.5%) | 3 (8,8,10) |
| 48 | `SURVIVE_TURNS` | 28×21 | `b7b12331029a9862` | `1fca09aee084e24e` | 0/36 (0.0%) | 3 (12,4,4) |
| 49 | `KILL_COUNT` | 28×21 | `21b3e578334f9845` | `cb11106710681b49` | 0/104 (0.0%) | 3 (12,8,7) |
| 50 | `BOX_RETRIEVAL` | 28×21 | `d25df45b23f894fd` | `2aa64c4c8d60fa93` | 56/152 (36.8%) | 3 (10,4,4) |

---

## 3. Écarts et décisions de cadrage

- Pour préserver strictement les contrats en cours (`loot.test.ts` et les 50 empreintes de référence), `LevelBlueprint.rewards` calcule les emplacements de butin en détour (`4..12` cases) sur un sous-flux dédié (`0x52455744`) sans écraser `MissionDef.loot` sur `getProceduralMission(n)`.
- Les nouveaux objectifs complets du Jalon 3 (`ASSASSINATION`, `DEFEND`, `PURGE` multi-secteurs, `SECURE`) ne font pas partie du périmètre Jalon 2 mais disposent désormais de la brique d'extraction duale et de `objectiveComplete`.

---

## 4. Procédure de vérification visuelle

1. Lancer l'application en local et ouvrir les URL suivantes :
   - **Extraction distante (`RETRIEVAL`)** : `/jeu?seed=42&type=RETRIEVAL` (ou `/jeu?seed=11&type=RETRIEVAL&level=12`)
     - *À vérifier* :
       - la légende en haut à gauche du plateau indique `Déploiement`, `Zone d'extraction` et `Balise B-09` ;
       - la baie de départ porte le libellé `DÉPLOIEMENT` (tuiles sombres bleutées) ;
       - une salle `3×3` distincte et éloignée porte des losanges émeraude, le contour pointillé et l'étiquette `ZONE D'EXTRACTION` ;
       - après ramassage de la balise cyan `B-09`, le contour passe en mode actif (`DÉPOSER LA BALISE`) ; revenir sur `DÉPLOIEMENT` ne termine pas la partie, seule l'entrée dans `ZONE D'EXTRACTION` accorde la victoire.
   - **Extraction à l'entrée (rétrocompatibilité)** : `/jeu?seed=42&type=RETRIEVAL&extraction=entry` ou `/jeu?seed=3`
     - *À vérifier* : pas de légende de séparation, le sas de déploiement et la zone d'extraction restent confondus comme avant.
   - **Purge avec extraction distante** : `/jeu?seed=17&type=PURGE`
     - *À vérifier* : après tir de Chalumeau dans la Baie `PURGE`, le journal annonce `Objectif accompli ! Repliez l'escouade vers la zone d'extraction`, le libellé passe à `REPLI EXTRACTION`, et rejoindre la zone émeraude déclenche la victoire.
