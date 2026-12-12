# Compte-rendu — Échelle de difficulté dynamique (`DifficultyLadder`)

- **Branche** : `feat/paliers-dynamiques` (depuis `main` `642b115`)
- **Date** : 2026-12-12
- **Catalogue analysé** : `public/seed_catalog.json` (`2 015` entrées, `balanceHash=f41e1e776205f530`, `generatorVersion=1.0.0`, `dangerScore ∈ [15.40, 79.03]`)

---

## 1. Travail réalisé

### Modèle, recalcul et campagne (`feat(paliers)`)
- Création de [`src/game/difficultyLadder.ts`](../../src/game/difficultyLadder.ts) :
  - Types `DifficultyTierStep` (`key`, `label`, `minDanger`) et `DifficultyLadder`.
  - `DEFAULT_DIFFICULTY_LADDER` identique aux 5 paliers historiques (`15, 30, 45, 62, 78`), avec le dernier palier ouvert vers le haut (`[78, +∞[`).
  - Validation stricte `validateDifficultyLadder` / `assertValidDifficultyLadder` (longueur `3..9`, clés non vides et uniques, libellés non vides, bornes finies `>= 0` strictement croissantes).
  - Recalcul à l'exécution `resolveEntryTier(entry, ladder)` : `dangerScore` est souverain ; `entry.difficultyTier` ne sert que de repli si le score est absent/non fini.
- Mise à jour de [`src/game/seedCatalog.ts`](../../src/game/seedCatalog.ts) et [`src/game/missionSelector.ts`](../../src/game/missionSelector.ts) :
  - `DifficultyTier` généralisé à `number`, `difficultyTier` traité comme information de baking dans `validateSeedCatalog`, `countEntriesByTier` et `MissionSelector` branchés sur `DifficultyLadder`.
- Mise à jour de [`src/game/campaign.ts`](../../src/game/campaign.ts) :
  - Progression par indice (`0..ladder.length - 1`), décalage d'indice sur les pics, bornage à `longueur - 1`, durée nominale `getCampaignNominalLength` = `ladder.length × tierStepMaps`, repli vers le palier peuplé le plus proche.
  - Sélection **par type d'abord** (`selectTypeFirstCandidate`) : choisit le `missionType` le moins représenté jusqu'ici (sans répétition consécutive sauf pénurie), en tolérant le palier voisin avant de passer au type suivant.
- Persistance & migration dans [`src/utils/preferences.ts`](../../src/utils/preferences.ts), [`src/hooks/useUiPreferencesContext.ts`](../../src/hooks/useUiPreferencesContext.ts) et classification `syncMerge` ([`src/net/syncMerge.ts`](../../src/net/syncMerge.ts), [`src/net/__tests__/syncMerge.test.ts`](../../src/net/__tests__/syncMerge.test.ts)).

### Interface utilisateur (`feat(ui)`)
- [`src/components/DifficultyLadderEditor.tsx`](../../src/components/DifficultyLadderEditor.tsx) intégré dans [`src/pages/SettingsPage.tsx`](../../src/pages/SettingsPage.tsx) :
  - Ajout/suppression de paliers (`3..9`), édition du libellé et de la borne basse, réinitialisation par défaut.
  - Contrôles bloquants avec erreurs explicites (`role="alert"`) précisant le palier et le champ invalide.
  - Feedback immédiat : comptage en direct des cartes du catalogue par palier et durée totale (`N paliers × tierStepMaps = total cartes`).
  - Accessible au clavier (`<label htmlFor>`, `aria-invalid`, `aria-describedby`, cibles `44 px`).
- [`src/components/CampaignDifficulty.tsx`](../../src/components/CampaignDifficulty.tsx), [`src/pages/MissionsPage.tsx`](../../src/pages/MissionsPage.tsx), [`src/pages/HomePage.tsx`](../../src/pages/HomePage.tsx) et [`src/hooks/useGameSession.ts`](../../src/hooks/useGameSession.ts) branchés sur `difficultyLadder`.

### Tests & Documentation (`test(paliers)`, `docs(paliers)`)
- [`src/game/__tests__/difficultyLadder.test.ts`](../../src/game/__tests__/difficultyLadder.test.ts) : non-régression défaut (2 015/2 015 entrées), recalcul sur déplacement de borne (`dangerScore = 80`) et repli sans score, validation stricte, évolutivité 7 paliers (`7 × tierStepMaps`), repli avec dernier palier vide (`[15, 25, 35, 45, 58, 70, 82]`), migration d'anciennes préférences / données corrompues, distribution des types (`<= 25 %` sur 200 cartes, `>= 5` types sur les 20 premières).
- [`src/pages/__tests__/campaignUi.test.ts`](../../src/pages/__tests__/campaignUi.test.ts) : rendu éditeur Paramètres, état bloquant, campagne à 7 paliers et migration en UI.
- Spécification dans [`docs/paliers-dynamiques.md`](../paliers-dynamiques.md).

---

## 2. Mesures sur le catalogue actuel (`2 015` entrées)

### A. Sous l'échelle par défaut (5 paliers : `15, 30, 45, 62, 78`)

| Palier | Libellé | Plage `D` | Catalogue | Séquence (`200` cartes) |
| :---: | :--- | :---: | :---: | :---: |
| `1` | Recrue | `[15, 30[` | `119` | `37` |
| `2` | Standard | `[30, 45[` | `283` | `38` |
| `3` | Vétéran | `[45, 62[` | `620` | `38` |
| `4` | Critique | `[62, 78[` | `987` | `81` |
| `5` | Suicidaire | `[78, +∞[` | `6` | `6` |

- **Seeds uniques** : `200 / 200` (`0` recyclage), **répétitions consécutives de type** : `0`, **replis de palier** : `42` (épuisement des `6` cartes du palier 5).
- **Distribution des types sur 200 cartes** (objectif `<= 25 %` et `>= 5` types sur les `20` premières cartes) :
  - Types distincts dans les `20` premières cartes : **`6 / 6`** (et `5 / 6` même sans pics).
  - Répartition : `ASSASSINATION` `34` (`17.0 %`, contre `56` / `28.0 %` auparavant), `SECURE` `34` (`17.0 %`), `PURGE_ROOM` `33` (`16.5 %`), `KILL_COUNT` `33` (`16.5 %`), `BOX_RETRIEVAL` `33` (`16.5 %`), `DEFEND` `33` (`16.5 %`).

### B. Sous une échelle à 7 paliers (`15, 25, 35, 45, 55, 65, 75`, durée `280` cartes)

| Palier | Libellé | Plage `D` | Catalogue | Séquence (`280` cartes) |
| :---: | :--- | :---: | :---: | :---: |
| `1` | Novice | `[15, 25[` | `69` | `37` |
| `2` | Recrue | `[25, 35[` | `131` | `38` |
| `3` | Standard | `[35, 45[` | `202` | `38` |
| `4` | Vétéran | `[45, 55[` | `330` | `39` |
| `5` | Critique | `[55, 65[` | `453` | `40` |
| `6` | Suicidaire | `[65, 75[` | `658` | `46` |
| `7` | Abysse | `[75, +∞[` | `172` | `42` |

- **Seeds uniques** : `280 / 280` (`0` recyclage), **replis de palier** : `6` (tous dus à l'absence de `PURGE_ROOM` pour `D >= 75` dans le catalogue actuel).
- **Distribution des types sur les `200` premières cartes** : `ASSASSINATION` `35` (`17.5 %`), `PURGE_ROOM` `34` (`17.0 %`), `KILL_COUNT` `33` (`16.5 %`), `BOX_RETRIEVAL` `33` (`16.5 %`), `SECURE` `33` (`16.5 %`), `DEFEND` `32` (`16.0 %`), `5` types distincts dans les `20` premières cartes.
- **Distribution des types sur `280` cartes** : `46`–`47` cartes par type (`16.4 %`–`16.8 %`).

---

## 3. Limites constatées

1. **Pénurie locale en très faible dangerosité (`[15, 25[`)** : sur l'échelle à 7 paliers ci-dessus, la tranche `[15, 25[` ne compte que `69` entrées dont une large majorité d'`ASSASSINATION` (`~12` cartes seulement pour les autres types réunis). Une fois ces ~12 cartes consommées dans les 22 premières positions, les cartes `24..40` du palier 1 doivent relâcher la contrainte de non-répétition (`15` répétitions consécutives sur `280` cartes), avant que les paliers 2 à 7 ne rétablissent l'équilibre global (`17.5 %` max sur 200 cartes).
2. **Absence de `PURGE_ROOM` au-delà de `D = 75`** : dans le catalogue actuel, les `172` entrées avec `D >= 75` ne contiennent aucune `PURGE_ROOM` (`BOX_RETRIEVAL: 51`, `DEFEND: 50`, `KILL_COUNT: 33`, `ASSASSINATION: 20`, `SECURE: 18`), ce qui provoque `6` replis vers le palier 6 sur une séquence à 7 paliers de `280` cartes.
3. **Éligibilité serveur PocketBase (`economy.cjs`)** : inchangée hors périmètre (en mode connecté, le serveur contrôle toujours `missionNumber <= max(10, highest + 5)`).
