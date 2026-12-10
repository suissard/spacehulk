# Banc de duel (`/admin/duel`) — Modificateurs, multi-monstres et histogramme

Document de conception des extensions du banc de duel administrateur. Complète [admin-duel.md](file:///home/admini/spacehulk/docs/admin-duel.md).

---

## 1. Modèle des modificateurs d’unité

Chaque camp (**Ferrailleur** et **Sporulé**) dispose d’une liste ordonnée de modificateurs ajoutables, supprimables, réinitialisables en un clic ou pré-remplis via des presets.

### 1.1 Propriétés ciblées et bornes moteur

Les 13 propriétés reprennent directement les grandeurs lues par le moteur tactique d100 (`src/game/d100/adapter.ts`, `src/game/d100/resolver.ts`, `src/game/d100/catalogs.ts`, `src/game/armors.ts`, `src/game/ai.ts`) :

#### Catégorie **Attaque**

| Identifiant | Libellé | Cible moteur d100 | Bornes effectives |
| --- | --- | --- | --- |
| `rangedSkill` | Compétence de tir | `CharacterBody.rangedSkill` | `[5, 95]` Ferrailleur · `[0, 95]` Sporulé |
| `meleeSkill` | Compétence de mêlée | `CharacterBody.meleeSkill` | `[5, 95]` |
| `damage` | Dégâts | `Ammunition.minDamage`/`maxDamage` et `MeleeWeapon.minDamage`/`maxDamage` | `[1, 999]` (`max ≥ min`) |
| `armorPenetration` | Pénétration | `Ammunition.armorPenetration` et `MeleeWeapon.armorPenetration` | `[0, 100]` % |
| `burstCount` | Cadence | `RangedLauncher.burstCount` (entier) | `[1, 10]` |
| `optimalRange` | Portée optimale | `RangedLauncher.optimalRange` (`maxRange ≥ optimalRange`) | `[1, 24]` cases |
| `accuracyMod` | Précision | `RangedLauncher.accuracyMod` et `MeleeWeapon.handlingMod` | `[-100, 100]` |

#### Catégorie **Défense**

| Identifiant | Libellé | Cible moteur d100 | Bornes effectives |
| --- | --- | --- | --- |
| `maxHP` | Points de vie | `UnitD100State.maxHp` / `hp` et `CharacterBody.maxHP` (entier) | `[1, 999]` PV |
| `fixedReduction` | Réduction fixe (RD) | `PoweredArmor.fixedReduction` | `[0, 100]` |
| `absorptionPercent` | Absorption | `PoweredArmor.absorptionPercent` | `[0, 100]` % |
| `baseDodge` | Esquive | `CharacterBody.baseDodge` | `[0, 100]` % |
| `initiative` | Initiative | `CharacterBody.initiative` (`EffectiveCombatantStats.effectiveInitiative`) | `[0, 200]` |
| `baseAP` | Points d’action | `getSalvagerMaxAp` / `getSporedMaxAp` et `CharacterBody.baseAP` (entier) | `[1, 12]` PA |

> **Note sur `initiative`** : `CharacterBody.initiative` est bien propagée jusqu’à `computeEffectiveStats` (`EffectiveCombatantStats.effectiveInitiative`) dans `resolver.ts`, mais le moteur de combat actuel résout les phases de tour dans l’ordre fixe `SALVAGERS` puis `SPORED` (trié par distance croissante) sans utiliser l’initiative pour réordonner les activations. Sa modification est donc mesurable sur le snapshot d100 sans changer l’ordre des tours.

### 1.2 Opérations et règle de combinaison

Chaque ligne de modificateur porte :
- `property` : une des 13 propriétés ci-dessus ;
- `op` : `'FLAT'` (valeur plate, ex. `+5` ou `-3`) ou `'PERCENT'` (pourcentage, ex. `+15 %` ou `-25 %`) ;
- `value` : nombre fini.

Pour une propriété donnée de valeur de base $v_0$, avec la somme des modificateurs en pourcentage $P = \sum \text{PERCENT}$ et la somme des modificateurs plats $F = \sum \text{FLAT}$ :

$$v_{\text{brut}} = v_0 \cdot \left(1 + \frac{P}{100}\right) + F$$

La valeur effective $v_{\text{eff}}$ est arrondie à l’entier le plus proche (`Math.round`) pour les grandeurs discrètes, puis **bornée** dans $[v_{\min}, v_{\max}]$ :

$$v_{\text{eff}} = \operatorname{clamp}\big(\operatorname{round}(v_{\text{brut}}),\, v_{\min},\, v_{\max}\big)$$

Cette règle garantit :
- l’**ordre-indépendance** (commutativité des lignes d’un même camp) ;
- la **neutralité stricte** lorsqu’aucun modificateur n’est défini ($P = 0, F = 0 \Rightarrow v_{\text{eff}} = v_0$ sans altérer le comportement existant) ;
- le **respect strict des bornes moteur** (une esquive modifiée à `+200 %` est bornée à `100 %` tant à l’affichage que dans le moteur).

### 1.3 Traversée pure jusqu’au moteur

Les modificateurs sont portés par `DuelConfig.salvagerModifiers` et `DuelConfig.sporedModifiers`, attachés aux unités de l’état initial (`Salvager.duelModifiers`, `Spored.duelModifiers`), et lus de manière **pure** par `src/game/d100/adapter.ts`, `src/game/armors.ts` (`getSalvagerMaxAp`) et `src/game/ai.ts` (`getSporedMaxAp`). Aucun catalogue global n’est muté, ce qui garantit l’isolation totale vis-à-vis du jeu normal et l’exécution sûre dans les Web Workers.

### 1.4 Presets inclus

- **Ferrailleur** :
  - *Ferrailleur vétéran* : Compétence de tir `+10`, Compétence de mêlée `+10`, Points de vie `+20 %`, Esquive `+5`.
  - *Tireur d’élite* : Compétence de tir `+15`, Portée optimale `+4`, Dégâts `+20 %`, Précision `+10`.
  - *Blindage renforcé* : Points de vie `+40 %`, Réduction fixe (RD) `+3`, Absorption `+15 %`.
- **Sporulé** :
  - *Sporulé affaibli* : Points de vie `-30 %`, Dégâts `-25 %`, Compétence de mêlée `-10`.
  - *Essaim blindé* : Points de vie `+30 %`, Réduction fixe (RD) `+3`, Absorption `+15 %`.
  - *Prédateur agile* : Points d’action `+2`, Esquive `+15`, Compétence de mêlée `+10`.

---

## 2. Modèle du multi-monstres (`monsterCount`)

Le paramètre **`monsterCount`** (`1 ≤ M ≤ 6`, défaut `1`) déploie `M` monstruosités **simultanément** sur la carte :

- **Géométrie du couloir** (`buildDuelMission`) :
  - Pour `K` assaillants (`1` en duel) et une distance initiale `D` (`1..12`), le couloir mesure désormais :
    $$\text{corridorLength} = K + D + (M - 1), \quad \text{cols} = \text{corridorLength} + 2$$
  - Le Ferrailleur est placé en `x = K`, `y = 1`, face à l’Est (`dir = 1`).
  - Les `M` monstruosités sont alignées en file indienne en `x = K + D + i` pour $i \in \{0, \dots, M - 1\}$, `y = 1`, face à l’Ouest (`dir = 3`).
  - La distance au premier monstre vaut toujours exactement `D`.
  - Pour $M = 1$, la géométrie est strictement identique à l’existant.
- **Condition de victoire** : `winType: 'KILL_COUNT'`, `winTarget: M`. Le Ferrailleur doit éliminer **tous** les monstres présents pour remporter le duel.
- **Exécution simultanée** : tous les monstres survivants agissent dans la même phase `SPORED` (du plus proche au plus éloigné), bloquent la ligne de vue vers ceux placés derrière eux selon `RULES.lineOfSight`, et engagent au corps à corps à tour de rôle s’ils atteignent le contact.

---

## 3. PV restants et récapitulatif de fin de duel

À l’issue de chaque duel (`DuelResult`), le banc relève :
- **PV du Ferrailleur** : `salvagerHpRemaining` (`0` si tombé au combat, sinon `d100.hp` borné à `[0, maxHp]`), `salvagerHpMax`, et ratio `salvagerHpRemaining / salvagerHpMax`.
- **PV des monstruosités** : somme sur les `M` monstres de `s.alive ? s.d100.hp : 0`, `monstrosityHpMax` (somme des `maxHp` initiaux), et ratio.
- **Issues** : distinction explicite entre **Victoire** (`VICTORY`), **Défaite** (`DEFEAT`) et **Match nul / limite de tours** (`ABORTED`), ainsi que la **durée moyenne** (`avgTurns`, sur les duels terminés) et les **pertes moyennes** de chaque camp.
- **Agrégation par cellule (`DuelMatrixCell`)** :
  - PV moyens restants du Ferrailleur sur l’ensemble des `N` itérations (absolu et `%` du max), ainsi que sur les seules victoires ;
  - PV moyens restants du/des monstre(s) sur l’ensemble des itérations **et conditionnellement lorsqu’au moins un monstre survit** (`monstrositySurvivals > 0`, en absolu et en `%` du max).

---

## 4. Définition statistique et histogramme

### 4.1 Moyenne et écart type sur les valeurs brutes

Pour une cellule comportant $N$ itérations brutes $x_1, \dots, x_N$ (soit les **PV restants du Ferrailleur**, soit le **nombre de tours**), on calcule directement sur le vecteur brut (jamais sur des moyennes pré-agrégées) :

- **Moyenne empirique** :
  $$\bar{x} = \frac{1}{N} \sum_{i=1}^{N} x_i$$
- **Écart type d’échantillon (correction de Bessel, $N - 1$)** :
  $$s = \begin{cases} 0 & \text{si } N \le 1 \\ \sqrt{\dfrac{1}{N - 1} \sum_{i=1}^{N} (x_i - \bar{x})^2} & \text{si } N \ge 2 \end{cases}$$

**Pourquoi l’écart type d’échantillon ($N - 1$) plutôt que population ($N$) ?**
Les $N$ graines exécutées (`1..N`) constituent un **échantillon de Monte Carlo** fini tiré d’un processus stochastique (jets de d100). La division par $N - 1$ corrige le biais d’estimation de la variance sous-jacente, ce qui est particulièrement pertinent aux tailles d’échantillon courantes du banc ($N = 20$ à $N = 40$).

### 4.2 Intervalle de confiance et limite statistique

- Le taux de victoire $\hat{p} = k / N$ conserve son **intervalle de confiance de Wilson à 95 %** (`wilson(wins, N)`).
- L’interface affiche systématiquement **$N$**, **$\bar{x}$**, **$s$ ($\sigma$)**, la plage **$[\bar{x} - \sigma ; \bar{x} + \sigma]$** et rappelle explicitement la limite statistique : à $N = 20$ ou $N = 40$, l’intervalle de confiance reste large (par ex. $\pm 15$ à $\pm 22$ points autour de $50\ \%$) et $\pm \sigma$ mesure la dispersion des issues, non une précision fine de la moyenne.

---

## 5. Présentation des trois axes (Monstruosité × Distance × Nombre)

Avec trois axes indépendants (`monstrosity`, `distance`, `monsterCount`), un cube 3D ou un tableau à en-têtes imbriqués serait illisible sur écran normal comme sur mobile.

Le banc retient **deux vues 2D complémentaires** sélectionnables par onglets au-dessus du tableau :

1. **Vue « Monstres × Nombre » (à distance fixée)** :
   - **Colonnes** : monstruosités (`1` à `6`) ;
   - **Lignes** : nombres de monstres simultanés (`1` à `6`) ;
   - **Sélecteur de tranche** : distance fixée (`2`, `4`, `6`, `8`… cases) ou `Synthèse toutes distances`.
   - Répond directement à la question : *« comment l’unité résiste-t-elle à la montée en nombre à cette portée ? »*.
2. **Vue « Monstres × Distances » (à effectif fixé)** :
   - **Colonnes** : monstruosités (`1` à `6`) ;
   - **Lignes** : distances (`1` à `12` cases) ;
   - **Sélecteur de tranche** : nombre de monstres fixé (`1`, `2`, `3`…) ou `Synthèse tous effectifs`.
   - Conserve la lecture historique *« contact vs tir / Alerte »* pour n’importe quel effectif de monstres.

Cliquer une cellule dans l’une ou l’autre vue ouvre le récapitulatif détaillé (V / D / Nul, durée, pertes, PV restants Ferrailleur & Monstre) et l’**histogramme SVG sans dépendance** avec bande $\mu \pm \sigma$.
