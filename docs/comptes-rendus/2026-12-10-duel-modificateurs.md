# Compte rendu — Modificateurs, multi-monstres, PV restants et histogramme (`/admin/duel`)

- **Branche** : `feat/duel-modificateurs` (depuis `main` = `629ea6d`)
- **Date** : 2026-12-10
- **Objectif** : étendre le banc de duel `/admin/duel` avec des modificateurs d’attaque/défense par camp réellement propagés jusqu’au moteur d100, un axe nombre de monstres simultanés (`1..6`), le relevé des PV restants en fin de duel et un histogramme SVG sans dépendance muni de la moyenne et de l’écart type d’échantillon.

---

## Journal des commits

| Étape | Hash | Message |
| --- | --- | --- |
| 1 | `889d748` | `docs(duel): documenter modificateurs, multi-monstres et statistiques` |
| 2 | `126100a` | `feat(duel): intégrer les modificateurs d100 dans le moteur` |
| 3 | `2e041df` | `feat(duel): supporter plusieurs monstres, modificateurs et statistiques` |
| 4 | `5a06901` | `test(duel): tester modificateurs, multi-monstres, PV restants et écart type` |
| 5 | `54d236d` | `feat(duel): interface modificateurs, multi-monstres et histogramme SVG` |
| 6 | *(commit courant)* | `docs(duel): publier le compte-rendu final avec mesures chiffrées` |

---

## 1. Modificateurs d’unité (Ferrailleur et Sporulé)

- **Implémentation** : [duelModifiers.ts](file:///home/admini/spacehulk/src/game/sim/duelModifiers.ts), [duelModifierPreview.ts](file:///home/admini/spacehulk/src/game/sim/duelModifierPreview.ts), [DuelModifierPanel.tsx](file:///home/admini/spacehulk/src/pages/admin/DuelModifierPanel.tsx), et branchement pur dans [types.ts](file:///home/admini/spacehulk/src/game/types.ts), [adapter.ts](file:///home/admini/spacehulk/src/game/d100/adapter.ts), [armors.ts](file:///home/admini/spacehulk/src/game/armors.ts), [enemyProfile.ts](file:///home/admini/spacehulk/src/game/enemyProfile.ts) et [ai.ts](file:///home/admini/spacehulk/src/game/ai.ts).
- **Propriétés couvertes (13)** :
  - *Attaque* (7) : compétence de tir (`rangedSkill`), compétence de mêlée (`meleeSkill`), dégâts (`damage`), pénétration (`armorPenetration`), cadence (`burstCount`), portée optimale (`optimalRange`), précision (`accuracyMod` / `handlingMod`).
  - *Défense* (6) : points de vie (`maxHP`), réduction fixe RD (`fixedReduction`), absorption (`absorptionPercent`), esquive (`baseDodge`), initiative (`initiative`), points d’action (`baseAP`).
- **Opérations et bornes** : valeur plate (`FLAT`) ou pourcentage (`PERCENT`), combinées via $\operatorname{clamp}(\operatorname{round}(v_0 (1 + P/100) + F), v_{\min}, v_{\max})$ selon les bornes exactes du moteur (esquive bornée `[0, 100]` %, compétences `[5, 95]` / `[0, 95]`, pénétration et absorption `[0, 100]` %, cadence `[1, 10]`, PA `[1, 12]`).
- **Presets et réinitialisation** : 3 presets Ferrailleur (*Ferrailleur vétéran*, *Tireur d’élite*, *Blindage renforcé*), 3 presets Sporulé (*Sporulé affaibli*, *Essaim blindé*, *Prédateur agile*), et bouton « Réinitialiser » en un clic par camp.

### Preuves chiffrées avant / après modificateur

Mesures exécutées avec le moteur réel (`runDuel`, dotation `HEAVY_RIVETER`, `N = 20` itérations, graines `1..20`) :

| Scénario | Monstruosité & distance | Victoires (IC 95 %) | PV Ferrailleur (μ ± σ) | PV Monstre si survit |
| --- | --- | --- | --- | --- |
| **Sans modificateur (référence)** | Souche Noueuse · 2 cases (1 monstre) | **40 %** (8/20, 22–61 %) | **10,4 / 26 PV** (40 %, σ = 13,1) | 20,0 / 65 PV (12 survies) |
| **Ferrailleur +50 % PV & +50 % dégâts** | Souche Noueuse · 2 cases (1 monstre) | **100 %** (20/20, 84–100 %) | **35,3 / 39 PV** (91 %, σ = 11,4) | 0,0 / 65 PV (0 survie) |
| **Preset « Sporulé affaibli »** | Souche Noueuse · 2 cases (1 monstre) | **75 %** (15/20, 53–89 %) | **19,5 / 26 PV** (75 %, σ = 11,6) | 5,4 / 46 PV (5 survies) |
| **Sans modificateur (référence)** | Mycète-Mère · 2 cases (1 monstre) | **5 %** (1/20, 1–24 %) | **1,3 / 26 PV** (5 %, σ = 5,8) | 36,1 / 75 PV (19 survies) |
| **Ferrailleur +50 % PV & +50 % dégâts** | Mycète-Mère · 2 cases (1 monstre) | **95 %** (19/20, 76–99 %) | **37,0 / 39 PV** (95 %, σ = 8,7) | 17,0 / 75 PV (1 survie) |
| **Sans modificateur (référence)** | Souche Noueuse · 6 cases (3 monstres) | **15 %** (3/20, 5–36 %) | **3,9 / 26 PV** (15 %, σ = 9,5) | 95,1 / 195 PV (17 survies) |
| **Preset « Sporulé affaibli »** | Souche Noueuse · 6 cases (3 monstres) | **60 %** (12/20, 39–78 %) | **15,6 / 26 PV** (60 %, σ = 13,1) | 39,4 / 138 PV (8 survies) |

---

## 2. Nombre de monstres simultanés (`1..6`) et croisement 3 axes

- **Simulation simultanée** : dans [duel.ts](file:///home/admini/spacehulk/src/game/sim/duel.ts), `monsterCount` (`1..6`) allonge le couloir à `attackerCount + distance + (monsterCount - 1)`, fixe `winTarget = monsterCount` et déploie les `M` monstres en file indienne dans la même phase `SPORED`. À `monsterCount = 1`, le comportement et la géométrie sont identiques à l’existant.
- **Mesure d’impact du nombre** (`HEAVY_RIVETER`, sans modificateur, `N = 20`) :
  - `Sporulé Infesté` @ 2 cases : 1 monstre → **100 %** (26,0 / 26 PV, σ = 0,0) ; 3 monstres → **85 %** (19,5 / 26 PV, σ = 9,7).
  - `Souche Noueuse` @ 6 cases : 1 monstre → **100 %** (26,0 / 26 PV, σ = 0,0) ; 3 monstres → **15 %** (3,9 / 26 PV, σ = 9,5).
  - `Mycète-Mère` @ 6 cases : 1 monstre → **60 %** (15,6 / 26 PV, σ = 13,1) ; 3 monstres → **20 %** (5,2 / 26 PV, σ = 10,7).
- **Lisibilité 3 axes** : [duelMatrix.ts](file:///home/admini/spacehulk/src/game/sim/duelMatrix.ts) (`buildDuelSliceMatrix`) et [DuelPage.tsx](file:///home/admini/spacehulk/src/pages/admin/DuelPage.tsx) proposent deux vues 2D par onglets : **Monstres × Nombre** (à distance fixée ou synthèse) et **Monstres × Distances** (à effectif fixé ou synthèse).

---

## 3. PV restants en fin de duel et récapitulatif

- [duel.ts](file:///home/admini/spacehulk/src/game/sim/duel.ts) relève `salvagerHpRemaining`, `salvagerHpMax`, `monstrosityHpRemaining` et `monstrosityHpMax` sur l’état final.
- [duelMatrix.ts](file:///home/admini/spacehulk/src/game/sim/duelMatrix.ts) et [DuelPage.tsx](file:///home/admini/spacehulk/src/pages/admin/DuelPage.tsx) distinguent explicitement **Victoires / Défaites / Matchs nuls**, la **durée moyenne**, les **pertes moyennes** et les **PV moyens restants** du Ferrailleur (global et sur victoires) et du/des monstre(s) (global et conditionnellement aux cas où au moins un monstre survit), en valeur absolue et en pourcentage du maximum.

---

## 4. Histogramme SVG et écart type

- [duelMatrix.ts](file:///home/admini/spacehulk/src/game/sim/duelMatrix.ts) (`computeDistributionStats`) calcule la moyenne $\bar{x}$ et l’écart type d’échantillon $s = \sqrt{\frac{1}{N-1}\sum (x_i - \bar{x})^2}$ directement sur les valeurs brutes des $N$ itérations (pour `salvagerHpRemaining` et `turns`).
- [DuelHistogram.tsx](file:///home/admini/spacehulk/src/pages/admin/DuelHistogram.tsx) affiche en SVG inline sans dépendance les barres de distribution, la ligne $\mu$, la bande et barre d’erreur $\mu \pm \sigma$, les effectifs par classe en texte, le nombre d’itérations $N$ et l’avertissement explicite sur la largeur de l’IC 95 % lorsque $N$ est modeste.

---

## Écarts et limites relevés

1. **`initiative`** : la propriété est propagée jusqu’à `CharacterBody.initiative` et `EffectiveCombatantStats.effectiveInitiative` dans `resolver.ts`, mais l’ordre d’activation des tours du moteur reste `SALVAGERS` puis `SPORED` (trié par distance croissante) : modifier l’initiative n’altère donc pas encore l’ordre d’action.
2. **Cadence et portée optimale sur armes de mêlée pures / Sporulés** : ces deux grandeurs ne s’appliquent qu’aux lanceurs à distance (`RangedLauncher`) ; le panneau d’aperçu indique explicitement « Non utilisé par cette unité » lorsqu’une unité n’a pas d’arme de tir.
3. **Web Worker conservé** : toute l’exécution en lot reste portée par [simWorker.ts](file:///home/admini/spacehulk/src/workers/simWorker.ts) et [useDuelRunner.ts](file:///home/admini/spacehulk/src/hooks/useDuelRunner.ts), avec maintien strict du déterminisme à graine fixée.

---

## Procédure de vérification visuelle

1. Démarrer l’application localement et ouvrir `/admin/duel`.
2. Vérifier la présence des sélecteurs **Nombre de monstres simultanés (1..6)** et **Distances (1..12)**, ainsi que des deux panneaux **Modificateurs Ferrailleur** et **Modificateurs Sporulé** (presets, ajout/suppression de ligne, bouton *Réinitialiser*, aperçu borné).
3. Saisir `+200` plat sur **Esquive** dans un des panneaux et constater que l’aperçu affiche `100 % (borné [0..100])` (jamais `> 100 %`).
4. Lancer avec `1 à 3` monstres, distances `2, 4, 6, 8`, `20` itérations : vérifier la barre de progression Web Worker, la vue **Monstres × Nombre** à distance fixée, puis basculer sur **Monstres × Distances**.
5. Cliquer une cellule comportant des victoires et des défaites (ex. `Souche Noueuse` à `2 cases`, `1 monstre`) : vérifier le récapitulatif **Issues (V / D / Nul)**, **PV restants Ferrailleur**, **PV restants Monstre (si survit)** et l’**histogramme SVG** avec bande `μ ± σ`, `N` affiché et bascule *PV restants Ferrailleur / Nombre de tours*.
