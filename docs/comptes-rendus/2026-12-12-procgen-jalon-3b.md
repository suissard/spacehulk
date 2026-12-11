# Compte-rendu Jalon 3b — Missions `DEFEND` et `PURGE` multi-secteurs

- **Date** : 2026-12-12
- **Branche** : `feat/procgen-jalon-3b` (depuis `main` = `d60470f`)
- **Objectif** : achever les deux types d'objectifs encore partiels — **`DEFEND`** (`HOLD_ZONE` à tenir avec compteur consécutif remis à zéro si la zone est vidée, suivi d'extraction) et **`PURGE_ROOM`** multi-secteurs (`1..3` `INFESTED_SECTOR` sur branches distinctes) — et les intégrer à la rotation pondérée par palier.

---

## 1. Étapes et historique des commits

| Étape | Commit | Périmètre |
| :--- | :--- | :--- |
| 1. Types, règles `DEFEND`/`PURGE` & sauvegardes | `fba1826` | `types.ts`, `noise.ts`, `victory/defendZone.ts`, `victory/purgeRoom.ts`, `victory/extractAfterObjective.ts`, `victory/torchLost.ts`, `victory/index.ts`, `engine.ts`, `savegame.ts`, `sim/aggregate.ts`, `uxHelpers.ts`, `mapEditor.ts`, `MapEditorPage.tsx`, `simMapForm.ts` |
| 2. Générateur & rotation pondérée | `3100ffd` | `generator/difficulty.ts`, `generator/segments/library.ts`, `segments/index.ts`, `generator/blueprint.ts`, `generator/adapter.ts`, `generator/naming.ts`, `segments/assemble.ts`, `generator/validation.ts`, `generator/fallback.ts`, `generator/index.ts`, `procgenRebalancing.test.ts` |
| 3. IA escouade (`salvagerAi`) | `1d6965b` | `salvagerAi.ts` (`buildCtx`, `pickPrimary`, `goalFor`, `bestTorch`, `bestCandidate`, `isSprinter`, `getObjectiveRunnerId`) |
| 4. Rendu permanent, légendes & URLs | `bb408ef` | `render/boardDecals.ts`, `render/drawBoard.ts`, `components/Board.tsx`, `utils/gameUrlSeed.ts` |
| 5a. Tests `DEFEND`/`PURGE` & empreintes | `78c1a5d` | `missionsDefendAndPurge.test.ts`, régénération de `procgenBaseline50.ts`, mise à jour `procgenJalon2.test.ts`, `segmentGenerator.test.ts`, `procgenRebalancing.test.ts` |
| 5b. Ajustements suite complète (`hooks`, rendu, escorte IA) | `0352eab` | `server/pb_hooks/lib/economy.cjs`, `salvagerAi.ts` (escorte `PURGE_ROOM`), `drawBoard.ts` (repli `ctx.measureText` sans DOM canvas), `procgenDeterminismAndHeadless.test.ts`, `uxHelpers.test.ts` |
| 5c. Nettoyage lint | `ad6da44` | `missionsDefendAndPurge.test.ts` (imports inutilisés) |
| 6. Documentation & compte-rendu | *(ce commit)* | [`docs/missions-defend-et-purge.md`](../missions-defend-et-purge.md) et le présent compte-rendu |

*(Le hash final du commit de documentation est visible via `git log --oneline main..HEAD`.)*

---

## 2. Chiffres clés et preuves techniques

### Régénération des 50 empreintes (`PROCGEN_BASELINE_50`)
- [`src/game/__fixtures__/procgenBaseline50.ts`](../../src/game/__fixtures__/procgenBaseline50.ts) est régénéré pour refléter l'entrée de `DEFEND` (`#4`, `#33`) et des cartes `PURGE_ROOM` multi-secteurs dès le palier 2 (`#6`, `#12`, `#15`, `#21`, `#24`, `#30`, `#32`, `#47`).
- [`src/game/__tests__/procgenBaseline50.test.ts`](../../src/game/__tests__/procgenBaseline50.test.ts) vérifie à l'octet près les 50 trios `(hashMission, hashFull, hashBlueprint)`.

### Distribution sur 500 graines (`1..500`, `0` fallback)

| Palier | Contrats | Total | `PURGE_ROOM` | `KILL_COUNT` | `BOX_RETRIEVAL` | `DEFEND` | `ASSASSINATION` | `SECURE` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1 — Initiation** | `1..3` | 3 | 1 (33,3 %) | 1 (33,3 %) | 1 (33,3 %) | **0 (0,0 %)** | 0 (0,0 %) | 0 (0,0 %) |
| **2 — Escarmouche** | `4..8` | 5 | 1 (20,0 %) | 0 (0,0 %) | 2 (40,0 %) | **1 (20,0 %)** | 1 (20,0 %) | 0 (0,0 %) |
| **3 — Incursion** | `9..18` | 10 | 2 (20,0 %) | 2 (20,0 %) | 1 (10,0 %) | **0 (0,0 %)** | 2 (20,0 %) | 3 (30,0 %) |
| **4 — Assaut** | `19..34` | 16 | 4 (25,0 %) | 5 (31,3 %) | 1 (6,3 %) | **1 (6,3 %)** | 3 (18,8 %) | 2 (12,5 %) |
| **5 — Cauchemar** | `35..500` | 466 | 77 (16,5 %) | 85 (18,2 %) | 83 (17,8 %) | **75 (16,1 %)** | 78 (16,7 %) | 68 (14,6 %) |
| **Total `1..500`** | `1..500` | **500** | **85 (17,0 %)** | **93 (18,6 %)** | **88 (17,6 %)** | **77 (15,4 %)** | **84 (16,8 %)** | **73 (14,6 %)** |

- **Secteurs `PURGE_ROOM` (`85` contrats)** : `1` secteur = `1`, `2` secteurs = `38`, `3` secteurs = `46`.
- **Marges `PA_opt / PA_max`** : `DEFEND` moy. `0,255` (max `0,338`) ; `PURGE_ROOM` moy. `0,514` (max `0,645`), sous le plafond `0,650`.

### Couverture fonctionnelle ajoutée ([`missionsDefendAndPurge.test.ts`](../../src/game/__tests__/missionsDefendAndPurge.test.ts))
- **`DEFEND`** : aucun incrément hors zone ; **remise à zéro stricte** à `0` dès qu'aucun Ferrailleur vivant n'est en `HOLD_ZONE` en fin de tour ; passage à `objectiveComplete` après `T_hold` tours consécutifs ; repli obligatoire en zone d'extraction (`ENTRY` ou `extractionZone`) ; `SURVIVE_TURNS` inchangé sur les tutoriels (`TUTORIAL_MISSIONS`).
- **`PURGE` multi-secteurs** : 2 secteurs → purger le premier incrémente `purgedSectors` sans gagner, purger les deux gagne (ou déclenche le repli si `isExtractionAtEntry === false`) ; rétrocompatibilité complète sur `mission1` et `tuto4` (1 secteur sans `infestedSectors`).
- **Topologie** : `HOLD_ZONE` vérifiée entre `3×3` (`9` cases) et `4×4` (`16` cases), `2..4` accès avec sas effectifs, brèches proches et atteignables ; `1..3` secteurs `PURGE_ROOM` disjoints, accessibles et placés sur des branches distinctes.
- **IA escouade** : en `DEFEND`, entre en `HOLD_ZONE`, y reste jusqu'à `objectiveComplete` puis rejoint l'extraction ; en `PURGE_ROOM`, purge les secteurs restants dans l'ordre du plus proche et extrait si requis.
- **Sauvegardes** : round-trip complet `serializeGame` → `parseSavedSession` pour `DEFEND` et `PURGE_ROOM` multi-secteurs, plus chargement rétrocompatible d'une sauvegarde antérieure dépourvue des nouveaux champs (`holdTurns`, `purgedSectors`, `holdZoneTiles`, `infestedSectors`).

### Vérifications globales
- `npm run lint` : **0 erreur**.
- `npm test` : **122 fichiers de test / 874 tests passés** (base précédente : `858`, **`+16` tests**, `0` échec, `0` ignoré).
- `npm run build` (`build:hooks && tsc -b && vite build`) : **vert** (bundle `server/pb_hooks/lib/economy.cjs` inclus).

---

## 3. Décisions et écarts éventuels

1. **Extraction `DEFEND` vs `PURGE_ROOM`** :
   - **`DEFEND`** impose systématiquement le repli post-objectif (`objectiveComplete = true` → extraction vers `isExtractionAtEntry !== false ? sas d'entrée : extractionZone`) afin de distinguer tactiquement la salle tenue au centre de la carte de la sortie.
   - **`PURGE_ROOM`** conserve la victoire immédiate au dernier secteur purgé lorsque `isExtractionAtEntry !== false` (préservant la rétrocompatibilité des cartes 1 secteur), et exige le repli vers `extractionZone` lorsque `isExtractionAtEntry === false`.
2. **Escorte IA sur `PURGE_ROOM` (`salvagerAi.ts`)** : l'escorte conserve la section cible comme objectif de progression générale (au lieu de stationner en Alerte dans les couloirs d'approche), afin de ne pas bloquer le passage ni la ligne de vue du `TORCH_PURGER` dans les baies étroites à 1 sas (`mission1`).
3. **Libellés d'index** : `WIN_TYPE_LABELS.PURGE_ROOM` reste `'Purge de la Baie'` et `WIN_TYPE_LABELS.DEFEND` vaut `'Défense de zone'`, avec l'icône distincte `🏰` pour `DEFEND` dans `getObjectiveIcon`.

---

## 4. URLs de test par type (vérification visuelle)

Lancer un serveur local temporaire (`npm run dev`, sans le laisser tourner) et ouvrir :

1. **`DEFEND` — Contrat avec extraction distante (défaut URL)** :
   - URL : `/jeu?seed=4&type=DEFEND` (ou `/jeu?seed=33&type=DEFEND`)
   - À vérifier : salle `HOLD_ZONE` (`3×3` à `4×4`) au carrefour central munie de 2 à 4 sas, brèches proches, liseré permanent + badge (`🏰 TENIR ZONE` / `🛡 TENUE X/T` / `⚠ ZONE VIDE · RAZ` / `✓ ZONE TENUE — EXTRACTION`), puis apparition de la bannière d'extraction après `T_hold` tours consécutifs.
2. **`DEFEND` — Variante repli au sas d'entrée** :
   - URL : `/jeu?seed=33&type=DEFEND&extraction=entry`
   - À vérifier : après `T_hold` tours consécutifs en `HOLD_ZONE`, la zone de repli pointe vers les cases d'entrée (`tile = 4`).
3. **`PURGE` multi-secteurs — Extraction distante (`2..3` secteurs)** :
   - URL : `/jeu?seed=15&type=PURGE`
   - À vérifier : 2 ou 3 secteurs sur des branches distinctes badgés `S1`, `S2`, `S3` en orange/ambre (`✓ S1` vert dès qu'un secteur est purgé, y compris hors ligne de vue et en mode épuré), compteur HUD `Secteurs purgés : k/N`, puis repli vers `extractionZone` après le dernier secteur.
4. **`PURGE_ROOM` multi-secteurs — Victoire au dernier secteur** :
   - URL : `/jeu?seed=47&type=PURGE_ROOM`
   - À vérifier : la purge du premier secteur ne termine pas la partie ; la victoire se déclenche uniquement une fois tous les secteurs purgés.
5. **`PURGE_ROOM` 1 secteur (Initiation, rétrocompatibilité)** :
   - URL : `/jeu?seed=1&type=PURGE_ROOM&level=1`
   - À vérifier : un seul secteur à purger (`PURGE`), comportement identique aux cartes historiques.
