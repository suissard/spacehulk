# Score de dangerosité `D`, bot butin et `balanceHash` (Jalon 4)

Ce document spécifie l'évaluateur de dangerosité implémenté dans [`src/game/sim/aggregate.ts`](../src/game/sim/aggregate.ts), [`src/game/sim/runMatch.ts`](../src/game/sim/runMatch.ts) et [`src/game/salvagerAi.ts`](../src/game/salvagerAi.ts).

---

## 1. Formule du score de dangerosité `D`

À l'issue de $N = K$ simulations *headless* indépendantes (défaut `DEFAULT_EVALUATION_SIMULATIONS = 30`), l'agrégateur `summarizeDangerResults` calcule :

$$D = 100 \times \Big( w_{\text{defeat}} \cdot (1 - W) + w_{\text{losses}} \cdot L + w_{\text{turnRatio}} \cdot T_{\text{ratio}} + w_{\text{combat}} \cdot P_{\text{combat}} \Big)$$

borné dans $[0, 100]$, avec les composantes normalisées dans $[0, 1]$ :

| Composante | Symbole | Définition exacte | Poids par défaut |
| :--- | :---: | :--- | :---: |
| Échec | $1 - W$ | $W = \frac{\text{victoires}}{N}$ | `0.45` |
| Pertes escouade | $L$ | Moyenne sur les $N$ parties de $\frac{\text{salvagersLost}}{\text{salvagersTotal}}$ | `0.30` |
| Durée relative | $T_{\text{ratio}}$ | Moyenne sur les $N$ parties de $\text{clamp}_{[0,1]}\!\left(\frac{\text{turns}}{\text{authorizedTurns}}\right)$ | `0.15` |
| Intensité de combat | $P_{\text{combat}}$ | Intensité par tour normalisée (voir § 2) | `0.10` |

### Cas repères
- $W = 0,\ L = 0,\ T_{\text{ratio}} = 0,\ P_{\text{combat}} = 0 \implies D = 45$
- $W = 1,\ L = 0,\ T_{\text{ratio}} = 0,\ P_{\text{combat}} = 0 \implies D = 0$
- $W = 0,\ L = 1,\ T_{\text{ratio}} = 1,\ P_{\text{combat}} = 1 \implies D = 100$

### Limite autorisée pour `T_ratio`
- Si le contrat fixe `mission.maxTurns > 0`, `authorizedTurns = mission.maxTurns`.
- Sinon (`maxTurns === null`, cas standard du générateur à tronçons), `authorizedTurns = 40` (surchargeable via `authorizedTurnLimit`).
- Le garde-fou technique de `runMatch` (`matchGuardTurnLimit = Math.max(40, (mission.maxTurns ?? 0) + 5)`) est toujours supérieur à `mission.maxTurns` afin de laisser la règle moteur `TURN_LIMIT` conclure en `DEFEAT` plutôt qu'en `ABORTED`.

---

## 2. Normalisation de `P_combat`

Pour chaque partie, l'intensité de combat est mesurée par le **nombre moyen d'échanges de combat par tour**, normalisé par une référence fixe `DEFAULT_COMBAT_INTENSITY_REF = 8` échanges/tour :

$$\text{exchanges} = \sum_{s \in \text{salvagers}} \big( s.\text{shots} + s.\text{areaShots} + s.\text{meleeFights} + s.\text{cemSurges} \big)$$

$$P_{\text{combat, match}} = \text{clamp}_{[0, 1]}\!\left(\frac{\text{exchanges}}{\max(1, \text{turns}) \cdot 8}\right)$$

*(Si `turns <= 0` ou `salvagers.length === 0`, $P_{\text{combat, match}} = 0$. Note : dans `accumulateEvents`, `s.shots` inclut déjà `s.overwatchShots`, donc aucun tir d'Alerte n'est compté deux fois.)*

### Justification du choix
1. **Équité d'arsenal** : contrairement aux munitions consommées, ce compteur ne pénalise ni les armes à munitions illimitées (Rivetier Lourd, Cryo, Lyre) ni les spécialistes de mêlée pure (Doubles Cisailles, Bélier).
2. **Symétrie offensive/défensive** : `SHOT` couvre les tirs actifs et d'Alerte ; `MELEE` couvre les assauts des Ferrailleurs **et** les assauts déclenchés par la Verdure.
3. **Découplage** : `P_combat` se calcule directement à partir des compteurs déjà présents dans `MatchResult`, sans modifier la structure des événements de combat.
4. **Calibrage** : une escouade de 5 Ferrailleurs en escarmouche modérée produit ~2 à 4 échanges/tour ($P_{\text{combat}} \in [0{,}25 ; 0{,}50]$), et une mêlée/fusillade soutenue atteint 8+ échanges/tour ($P_{\text{combat}} = 1{,}0$). La constante de normalisation `combatIntensityRef` reste configurable dans `DangerSummaryOptions`.

---

## 3. Pondérations externalisées

Les pondérations sont regroupées dans `DangerWeights` (`DEFAULT_DANGER_WEIGHTS`) dans [`src/game/sim/aggregate.ts`](../src/game/sim/aggregate.ts) :

```ts
export const DEFAULT_DANGER_WEIGHTS: Readonly<DangerWeights> = {
  defeat: 0.45,
  losses: 0.30,
  turnRatio: 0.15,
  combatIntensity: 0.10,
};
```

Toute évaluation (`computeDangerScore`, `summarizeDangerResults`, `evaluateMissionDanger`) accepte un objet `weights?: Partial<DangerWeights>` et expose les pondérations réellement appliquées dans `evaluation.weights`.

---

## 4. Filtrage de faisabilité

La fonction `evaluateFeasibility` (configurable via `FeasibilityThresholds` / `DEFAULT_FEASIBILITY_THRESHOLDS`) rejette explicitement les cartes hors cible :

- **`TOO_PUNITIVE`** : $W < 0{,}15$ (carte trop punitive ou bloquée).
- **`TOO_TRIVIAL`** : $W > 0{,}98$ et $L < 0{,}05$ (carte triviale sans tension).
- **`NO_SIMULATIONS`** : $N \le 0$.

Le rejet est un verdict explicite (`rejected: true`, `rejectCode`, `rejectReason`), **jamais une valeur sentinelle** : `dangerScore` reste toujours la valeur numérique calculée par la formule.

---

## 5. Règle de prise de butin par le bot (`PICKUP_LOOT`)

### 5.1. Sélection déterministe par simulation (~50 % par construction)
Dans `evaluateMissionDanger`, chaque simulation $i \in \{0, \dots, K-1\}$ dérive deux sous-flux indépendants à partir de `baseSeed` via `deriveSubSeed` ([`src/game/rng.ts`](../src/game/rng.ts)) :
- `simSeed = deriveSubSeed(baseSeed, 'SIM', i)` pour le déroulement de la partie ;
- `lootSeed = deriveSubSeed(baseSeed, 'LOOT', i)` pour la décision de tentative de butin :
  `attemptLoot = createRng(lootSeed).next() < lootAttemptRatio` (défaut `DEFAULT_LOOT_ATTEMPT_RATIO = 0.5`, configurable dans `[0, 1]`).

Le ratio de ~50 % est donc garanti **par construction** sur un domaine RNG dédié, indépendamment du terrain ou du tirage de combat. Par défaut, `runMatch` sans option conserve `attemptLoot = false` pour garantir la non-régression stricte des outils existants (calibrage, duel, expériences).

### 5.2. Évaluation du risque réel en jeu (`salvagerAi.ts`)
Lorsque `attemptLoot === true` :
1. **Danger local (`computeLocalLootDanger`)** sur une case $(x, y)$ :
   - Case en feu ou Sporulé révélé à distance de Tchebychev $\le 1$ : $\infty$ (ramassage interdit).
   - Case couverte par un Sporulé au prochain tour : `+2.0` ; par un Écho ou une brèche active : `+1.0`.
   - Proximité ennemie ($\le 4$ cases) : `+1.0` par Sporulé révélé, `+0.5` par Écho actif.
   - Terrain découvert sous menace (aucun mur ni sas fermé adjacent) : `+0.75`.
2. **Seuils et santé** :
   - Seuil de base : `3.0` (`prudent`) ou `4.0` (`offensif`), configurable via `SalvagerAiPolicy.maxLootDanger`.
   - Si le Ferrailleur est sous `50 %` de PV, le seuil est divisé par `2`.
3. **PA disponibles et repli envisageable** :
   - Coût `PICKUP_LOOT = 1 PA` payé uniquement sur les PA propres (`m.ap`), sans puiser dans la réserve de PC.
   - Si le Ferrailleur est menacé (`isCovered` ou `threatenedSalvagerIds`), il doit conserver après ramassage au moins `Math.max(1, policy.stanceApReserve)` PA pour activer l'Alerte/Garde ou se replier.
4. **Détour modéré (`chooseSafeLootDetour`)** :
   - Budget maximal : `DEFAULT_MAX_LOOT_DETOUR_AP = 12` PA (aligné sur `REWARD_DETOUR_BOUNDS.MAX_TILES = 12`).
   - Seul le Ferrailleur éligible le plus proche d'un objet dévie vers lui (évite que toute l'escouade abandonne l'objectif).
   - Exclusions de sécurité : porteur de la Boîte Noire, porteur principal en `PURGE_ROOM` ou `BOX_RETRIEVAL` avant complétion d'objectif, occupant unique de `HOLD_ZONE` en `DEFEND`, Ferrailleur sous 50 % PV, pression de délai (`turnsLeft <= 4`), ou Sporulé plus proche de l'objet que le Ferrailleur.
   - Chaque déplacement de détour respecte la réserve `stanceApReserve` en case couverte.
5. **Comptabilisation** :
   - L'action `PICKUP_LOOT` émet l'événement `LOOT_PICKUP` (`{ salvagerId, count, value }`), cumulé dans `SalvagerMatchStats` (`lootTaken`, `lootValue`), `MatchResult` (`lootTaken`, `lootValue`, `lootAttempted`) et `MissionDangerEvaluation` (`lootTaken`, `lootValue`, `lootAttempts`, `lootAttemptRate`).

---

## 6. Empreinte `balanceHash`

`computeBalanceHash(overrides?)` produit une empreinte hexadécimale FNV-1a 64 bits (16 caractères) à partir d'une sérialisation JSON canonique (clés triées récursivement, fonctions et `undefined` ignorés) des tables qui déterminent l'équilibrage :

- `RULES` (`src/game/rules.ts`) ;
- `ARMOR_CATALOG` (champs de règles : `servoTier`, `ap`, `meleeBonus`, `defenseDiceMod`, `price`, `requiredLevels`) et `LOADOUT_REQUIRED_ARMOR` (`src/game/armors.ts`) ;
- `RANGED_WEAPONS`, `MELEE_WEAPONS_CATALOG` (`src/game/weapons.ts`) et `LOADOUTS` (`src/game/missions.ts`) ;
- Catalogues `d100` (`D100_BODIES`, `D100_ARMORS`, `D100_ENEMY_ARMORS`, `D100_LAUNCHERS`, `D100_AMMUNITIONS`, `D100_MELEE_WEAPONS`, `D100_ENEMY_MELEE_WEAPONS` sans champ cosmétique `name`) et `COVER_PENALTIES` ;
- Stats du catalogue d'unités (`BODY_CATALOG`, `EQUIPMENT_CATALOG`, `UNIT_PRESETS`, sans SVG ni libellés/descriptions) ;
- Poids ennemis et bornes du générateur (`ENEMY_ROSTER_WEIGHTS`, `DIFFICULTY_BOUNDS`, `MAP_BOUNDS`, `SEGMENT_MAP_BOUNDS`, `CORRIDOR_BOUNDS`, `WIN_TYPE_WEIGHTS_BY_TIER`) ;
- Modèle de bruit (`NOISE_SPAWN_PARAMS`, `NOISE_EMISSIONS`, `NOISE_DECAY_PER_TURN`) et valeurs de butin (`LOOT_CATALOG` sans couleurs/libellés).

Toute modification d'une constante de règle (ex. PV d'un ennemi dans `D100_BODIES`) modifie `balanceHash`. Les commentaires, libellés d'affichage, actifs SVG et tests n'ont aucun effet sur l'empreinte.

---

## 7. Limites statistiques (variance pour `K = 30`)

Un score calculé sur $N = 30$ simulations présente une **variance d'échantillonnage importante** :

- Pour une proportion binomiale $W$ estimée sur $N = 30$ tirages, l'écart-type vaut $\sigma_W = \sqrt{\frac{W(1 - W)}{30}}$ :
  - À $W = 0{,}50$, $\sigma_W \approx 0{,}091$ ($\pm 9{,}1$ points) et l'intervalle de confiance de Wilson à 95 % s'étend de **$33{,}2\,\%$ à $66{,}8\,\%$** (amplitude de $33{,}6$ points).
  - À $W = 0{,}80$, $\sigma_W \approx 0{,}073$ et l'intervalle de Wilson à 95 % s'étend de **$62{,}7\,\%$ à $90{,}5\,\%$**.
- Par conséquent, la seule composante $45 \cdot (1 - W)$ induit un bruit statistique de l'ordre de **$\pm 7$ à $\pm 9$ points sur `D`** (auquel s'ajoute la variance de $L$, $T_{\text{ratio}}$ et $P_{\text{combat}}$).
- Un score brut tel que `D = 52` sur $N = 30$ ne doit donc **jamais** être interprété comme une mesure précise à l'unité près : c'est pourquoi `MissionDangerEvaluation` expose systématiquement `simulations` / `N` et `winRateCi` (Wilson 95 %), et permet d'augmenter `simulations` (ex. $K = 100$ ou $200$) pour affiner la classification par paliers.
