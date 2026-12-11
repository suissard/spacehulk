# Rééquilibrage du générateur procédural (post-jalon 3a)

Ce document décrit l'intégration des six types de contrat (`PURGE_ROOM`, `KILL_COUNT`, `BOX_RETRIEVAL`, `SURVIVE_TURNS`, `ASSASSINATION`, `SECURE`) dans la rotation procédurale normale, les règles de pondération par palier, la régénération de la base d'empreintes `1..50` et la procédure de vérification.

---

## 1. Règles de pondération par palier

La contrainte temporaire du jalon 3a (qui limitait `1..50` aux 4 types historiques et réservait `ASSASSINATION` / `SECURE` aux graines `> 50`) est levée dans [`src/game/generator/naming.ts`](../src/game/generator/naming.ts) (`chooseWinType`, `chooseWinTypeByTier`, `WIN_TYPE_WEIGHTS_BY_TIER`) et [`src/game/generator/segments/assemble.ts`](../src/game/generator/segments/assemble.ts).

### Règle de sélection (`proceduralWinType` / `chooseWinType`)
1. **Contrats d'ouverture `#1..#4`** : séquence fixe sur les 4 mécaniques fondamentales (`#1 PURGE_ROOM`, `#2 KILL_COUNT`, `#3 BOX_RETRIEVAL`, `#4 SURVIVE_TURNS`). Le joueur découvre ainsi les 4 types de base avant d'affronter les contrats lourds, et aucun contrat du palier 1 (`Initiation`, `#1..#3`) ne propose une « Cible Alpha » (`ASSASSINATION`) ou un scellement multi-brèches (`SECURE`).
2. **Contrats `#5+` et appels directs `generateSegmentMap({ seed, level })`** : tirage pondéré déterministe via `chooseWinTypeByTier(tier, rng)` selon `WIN_TYPE_WEIGHTS_BY_TIER` :

| Palier | Contrats | `PURGE_ROOM` | `KILL_COUNT` | `BOX_RETRIEVAL` | `SURVIVE_TURNS` | `ASSASSINATION` | `SECURE` | Part cumulée des types lourds |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1 — Initiation** | `#1..#3` | 1 | 1 | 1 | 1 | **0** | **0** | **0,0 %** |
| **2 — Escarmouche** | `#4..#8` | 2 | 2 | 2 | 2 | **1** | **1** | **20,0 %** |
| **3 — Incursion** | `#9..#18` | 3 | 3 | 3 | 3 | **2** | **2** | **25,0 %** |
| **4 — Assaut** | `#19..#34` | 4 | 4 | 4 | 4 | **3** | **3** | **27,3 %** |
| **5 — Cauchemar** | `#35+` | 1 | 1 | 1 | 1 | **1** | **1** | **33,3 %** |

---

## 2. Distribution mesurée sur 500 graines (`1..500`)

Mesure effectuée sur `buildProceduralMissionDetailed(1..500)` (`0` fallback, `0` échec de validation statique) :

### Par palier et au total (`1..500`)

| Palier | Total | `PURGE_ROOM` | `KILL_COUNT` | `BOX_RETRIEVAL` | `SURVIVE_TURNS` | `ASSASSINATION` | `SECURE` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1 — Initiation** (`1..3`) | 3 | 1 (33,3 %) | 1 (33,3 %) | 1 (33,3 %) | 0 (0,0 %) | 0 (0,0 %) | 0 (0,0 %) |
| **2 — Escarmouche** (`4..8`) | 5 | 1 (20,0 %) | 0 (0,0 %) | 0 (0,0 %) | 3 (60,0 %) | 1 (20,0 %) | 0 (0,0 %) |
| **3 — Incursion** (`9..18`) | 10 | 2 (20,0 %) | 2 (20,0 %) | 0 (0,0 %) | 2 (20,0 %) | 1 (10,0 %) | 3 (30,0 %) |
| **4 — Assaut** (`19..34`) | 16 | 4 (25,0 %) | 4 (25,0 %) | 2 (12,5 %) | 1 (6,3 %) | 3 (18,8 %) | 2 (12,5 %) |
| **5 — Cauchemar** (`35..500`) | 466 | 77 (16,5 %) | 85 (18,2 %) | 83 (17,8 %) | 75 (16,1 %) | 78 (16,7 %) | 68 (14,6 %) |
| **Total `1..500`** | **500** | **85 (17,0 %)** | **92 (18,4 %)** | **86 (17,2 %)** | **81 (16,2 %)** | **83 (16,6 %)** | **73 (14,6 %)** |
| *Sous-ensemble `1..50`* | *50* | *9 (18,0 %)* | *9 (18,0 %)* | *7 (14,0 %)* | *6 (12,0 %)* | *10 (20,0 %)* | *9 (18,0 %)* |

Tous les types se situent entre **14,6 % et 18,4 %** sur `1..500` (et entre **12,0 % et 20,0 %** dès `1..50`) : aucun type n'est quasi absent ni dominant.

### Métriques de génération et marge `PA_opt` (`1..500`)

| Type de contrat | Tentatives moy. | Tentatives max | `PA_opt / PA_max` moy. | `PA_opt / PA_max` max | Plafond |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `PURGE_ROOM` | 1,01 | 2 | 0,248 | 0,328 | ≤ 0,650 |
| `KILL_COUNT` | 1,04 | 2 | 0,000 | 0,000 | ≤ 0,650 |
| `BOX_RETRIEVAL` | 1,02 | 2 | 0,390 | 0,612 | ≤ 0,650 |
| `SURVIVE_TURNS` | 1,09 | 3 | 0,000 | 0,000 | ≤ 0,650 |
| `ASSASSINATION` | 1,07 | 3 | 0,218 | 0,350 | ≤ 0,650 |
| `SECURE` | 2,25 | 6 | 0,575 | 0,645 | ≤ 0,650 |

---

## 3. Décision sur la base d'empreintes `PROCGEN_BASELINE_50`

- [`src/game/__fixtures__/procgenBaseline50.ts`](../src/game/__fixtures__/procgenBaseline50.ts) est régénéré pour refléter la nouvelle rotation des 6 types sur les graines `1..50`, avec ajout du champ `hashBlueprint` en plus de `hashMission` et `hashFull`.
- **Justification vérifiée des écarts** :
  - `19` graines dont le `winType` n'a pas changé (`1..4, 6, 9, 12, 15, 17, 21, 24, 26, 30, 31, 32, 34, 42, 43, 47`) conservent des empreintes `hashMission` et `hashFull` **strictement identiques à l'octet près** par rapport à la base pré-rééquilibrage.
  - Les `31` autres graines de `1..50` ont changé uniquement parce que `chooseWinType` leur attribue désormais un autre `WinType` (`SURVIVE_TURNS`, `ASSASSINATION`, `SECURE`, etc.).
- **Sens du test [`src/game/__tests__/procgenBaseline50.test.ts`](../src/game/__tests__/procgenBaseline50.test.ts)** : il ne vérifie plus l'immobilité pré-jalon-3a, mais **protège contre toute régression future** — une modification accidentelle du générateur sur `1..50` échoue immédiatement sous `npm test` tant que la fixture n'est pas mise à jour dans le même commit. Un test dédié confirme en outre qu'une mutation d'un seul champ de mission, de tuile ou de récompense de blueprint invalide les empreintes.

---

## 4. Rétrocompatibilité des sauvegardes et interface

- **Sauvegardes en cours** : [`parseSavedSession`](../src/utils/savegame.ts) et [`GameSessionProvider`](../src/hooks/useGameSession.ts) rechargent la `MissionDef` embarquée dans la sauvegarde sans jamais interroger `buildProceduralMission` ni `getProceduralMission`. Une partie commencée avant le rééquilibrage sur un contrat dont le `winType` a changé (ex. `#5` anciennement `SURVIVE_TURNS`, désormais `ASSASSINATION`) se recharge et se termine sans erreur.
- **Libellés, icônes et statistiques** :
  - `WIN_TYPE_LABELS` dans [`src/game/sim/aggregate.ts`](../src/game/sim/aggregate.ts) (réutilisé également par [`src/pages/admin/ExperimentResultsPanel.tsx`](../src/pages/admin/ExperimentResultsPanel.tsx)) couvre les 7 `WinType`.
  - `getObjectiveIcon` déplacé dans [`src/utils/uxHelpers.ts`](../src/utils/uxHelpers.ts) et consommé par [`src/pages/MissionsPage.tsx`](../src/pages/MissionsPage.tsx) associe une icône distincte à chacun des 7 `WinType`.

---

## 5. Procédure de vérification

```bash
npm run lint
npm test
npm run build
```

Vérification ciblée des suites générateur, empreintes et bornes :
```bash
npx vitest run src/game/__tests__/procgenBaseline50.test.ts src/game/__tests__/procgenRebalancing.test.ts src/game/__tests__/missionsAssassinationSecure.test.ts src/game/__tests__/segmentGenerator.test.ts src/game/__tests__/generator.test.ts
```
