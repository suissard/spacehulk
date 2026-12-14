# Compte rendu — IA alignée sur les mécanismes joueur, Chitine Alpha et révélation de blip

- **Branche** : `feat/ia-mecanismes-joueur` (depuis `main` = `5a144e8`)
- **Date** : 2026-12-16
- **Protocole de mesure** : `evaluateMissionDanger`, politique IA `prudent`, **30 simulations déterministes par mission** (`360` parties au total) sur les **12 missions de référence** de `public/seed_catalog.json` (6 types × 2 paliers : `T2` Standard et `T4` Critique), `lootAttemptRatio = 0.5`, réactions actives, escouade par défaut (`Lask` Rivetier / `Zora` Chalumeau / `Gordo` Autocanon Rotatif).

---

## 1. Audit avant / après — Pipeline d'actions et politique d'information

### 1.1 Chemins privilégiés et contournements du pipeline joueur supprimés

| Point d'audit | Avant (`main` `5a144e8`) | Après (`HEAD`) |
| :--- | :--- | :--- |
| `src/game/engine.ts` (`spendCommandPoint`) | Appelait `checkSalvagerAction`, mais débitait `cp` et créditait `ap` en direct sans appeler `payAction`. | Passe par `validateSalvagerAction(..., 'SPEND_CP')` puis `payAction(..., 'SPEND_CP', check.cost)`. |
| `src/game/engine.ts` (`acceptReactionUnjam`) | Contournait à la fois `checkSalvagerAction` et `payAction` (vérification manuelle `state.cp < cost` et mutation directe). | Passe par `validateSalvagerAction(..., 'UNJAM')` puis `payAction(..., 'UNJAM', check.cost)`. |
| `src/game/engine.ts` (`salvagerMoveToTile`) | Exécutait `TURN` et `MOVE` via `payAction` sans revalider chaque étape par `checkSalvagerAction`. | Valide `TURN`, `OPEN_DOOR` et chaque `MOVE` (hors case d'allié en transit) via `validateSalvagerAction` avant `payAction`. |
| `src/game/salvagerAi.ts` (`ok`, `SEAL_SPAWN`) | Clonait le Ferrailleur avec `ap: budget` et falsifiait `state.cp` pour tester des actions au-delà des PA réels. | Valide directement `checkSalvagerAction(state, m, ...)` sur le Ferrailleur réel si `cost <= m.ap`, et exige `checkSalvagerAction(state, m, 'SPEND_CP').ok` pour planifier une action financée par PC. |
| `src/game/salvagerAi.ts` (`emit`) | Émettait `SPEND_CP` sans vérifier `checkSalvagerAction(state, m, 'SPEND_CP').ok`. | Vérifie `checkSalvagerAction(state, m, 'SPEND_CP').ok` avant émission. |
| `src/game/salvagerAi.ts` (`chooseSalvagerAction`, mode `TORCH`) | Cliquait sur la section visée sans revérifier `checkSalvagerAction(..., 'TORCH')` ni `checkTorchTarget`. | Valide `checkSalvagerAction(view, m, 'TORCH')` et `checkTorchTarget(view, m, x, y) === null`. |
| `src/game/salvagerAi.ts` (`chooseReaction`, `UNJAM`) | Testait `state.cp >= RULES.salvagerCosts.unjam` en direct. | Valide via `checkSalvagerAction(view, jammedSalvager, 'UNJAM').ok`. |
| `src/game/salvagerAi.ts` (`playSalvagerTurn`) & `src/game/sim/duel.ts` | En garde-fou de fin de tour, effaçait `targetMode` par mutation directe hors `applyGameAction`. | Annule `targetMode` via `applyGameAction` (`SHOOT_BUTTON` / `CEM_TARGET`). |
| `src/game/salvagerAi.ts` (`chooseSalvagerAction`, étape 4) | Un Ferrailleur `DONE` ayant acheté des PA par PC voyait ses PA perdus dès que `spareCp` tombait à `0`. | Les PA légalement achetés sur un Ferrailleur `DONE` sont consommés avant la fin du tour. |

### 1.2 Fuites d'information cachée détectées et supprimées

| Fuite détectée | Avant (`main` `5a144e8`) | Après (`HEAD`) |
| :--- | :--- | :--- |
| Effectif caché d'un Écho (`bestTorch`, `salvagerAi.ts`) | Lisait directement `b.count` (1, 2 ou 3) pour décider de déclencher le Chalumeau sur un Écho non révélé (`?`). | `projectPlayerVisibleState` normalise `count: 1` et supprime `presets`/`dir`/`idleTurns` ; `bestTorch` compte chaque `?` comme `1` contact inconnu. |
| Échéance future de réserve (`computeThreats`, `salvagerAi.ts`) | Lisait `r.availableTurn <= state.turn + 1` sur `blipReserve`. | `projectPlayerVisibleState` ne conserve que l'état visible sur l'interface (prêt `<= turn` vs verrouillé `> turn`) sans `count` ni `presets` ; `computeThreats` ne considère que les signaux prêts (`<= turn`). |
| État interne IA adverse (`chooseReaction`, `salvagerAi.ts`) | Lisait directement `state.ai?.pendingMeleeSalvagerId` (champ privé de l'IA Sporulée, jamais exposé au joueur). | `projectPlayerVisibleState` met `ai: null` ; la menace de mêlée imminente est déduite uniquement de la géométrie visible (`isDirectlyInFront` sans sas fermé). |
| Champs internes ennemis / PRNG / pioche | `spored.alphaWaitTurns`, `alphaCommitted`, `idleTurns`, `blipDeck`, `rngState`, `enemySeed` accessibles en lecture directe. | Intégralement masqués par `projectPlayerVisibleState` en entrée de `chooseSalvagerAction`, `chooseReaction` et `getObjectiveRunnerId`. |

### 1.3 Révélation de blip et comportement Alpha

- **Révélation de blip (`fix(blip)`)** : retrait des interruptions anticipées sur `state.placement` dans `salvagerMoveToTile` (début de boucle, après `OPEN_DOOR`, après chaque pas `MOVE`), `salvagerMove`, `salvagerShootAndMove`, `tryAutoFireAfterMoveStep` et `checkSalvagerRevealBlips`, et ajout de `checkSalvagerRevealBlips` après un `TURN` interne au trajet. Un déplacement de 3 cases qui révèle un écho à la 2ᵉ case se poursuit jusqu'à la 3ᵉ sans rendre de PA, tout en conservant le blocage physique réel (`canSalvagerTransitTo`) si un Sporulé révélé occupe la case suivante.
- **Chitine Alpha (`mycelium_mother`)** : non-différé en fin de tour lorsqu'elle temporise hors vue (évite qu'elle charge seule en fin de tour 1 après l'activation de ses alliés), activation de l'avant-garde ordinaire avant l'Alpha (`sortSporedActivationOrder`), prudence modérée face à l'Alerte et bonus de cohésion de meute (`+6` par allié à ≤ 2 cases, max 2). Les Sporulés ordinaires restent inchangés (fonceurs sans recul ni temporisation).

---

## 2. Tableau d'équilibrage avant / après (12 missions, 30 simulations/mission)

Référence **avant** : `main` (`5a144e8`, issue de `docs/comptes-rendus/2026-12-15-fluidite-deblocage.md` ; `W = 19,2 %` après restriction des PC au contact et retrait du vivier, contre `21,4 %` avant retrait du vivier et `32,8 %` avant restriction des PC).

| Type | Palier | Seed | Ext. entrée | `W` avant | `W` après | Δ `W` | `L` avant | `L` après | Tours avant | Tours après | `D` avant | `D` après | Tirs Alerte / p. |
| :--- | :---: | ---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `PURGE_ROOM` | T2 | 426 | Non | 53,3 % | **73,3 %** | +20,0 | 53,3 % | **23,3 %** | 8,23 | 9,13 | 43,87 | **26,14** | 14,63 |
| `PURGE_ROOM` | T4 | 2344 | Oui | 0,0 % | **6,7 %** | +6,7 | 100,0 % | **93,3 %** | 5,77 | 6,07 | 81,26 | **76,52** | 6,20 |
| `KILL_COUNT` | T2 | 901 | Oui | 26,7 % | **50,0 %** | +23,3 | 85,6 % | **72,2 %** | 7,73 | 9,80 | 67,78 | **53,85** | 15,27 |
| `KILL_COUNT` | T4 | 2748 | Non | 16,7 % | **23,3 %** | +6,6 | 90,0 % | **81,1 %** | 8,67 | 9,17 | 73,40 | **68,21** | 12,90 |
| `BOX_RETRIEVAL` | T2 | 8 | Oui | 63,3 % | **66,7 %** | +3,4 | 45,6 % | **35,6 %** | 12,33 | 12,07 | 40,08 | **35,43** | 11,40 |
| `BOX_RETRIEVAL` | T4 | 752 | Non | 6,7 % | **20,0 %** | +13,3 | 97,8 % | **86,7 %** | 5,57 | 6,73 | 78,68 | **70,32** | 3,27 |
| `DEFEND` | T2 | 658 | Non | 13,3 % | **33,3 %** | +20,0 | 90,0 % | **80,0 %** | 6,07 | 8,97 | 73,47 | **63,32** | 18,13 |
| `DEFEND` | T4 | 1226 | Oui | 10,0 % | **33,3 %** | +23,3 | 92,2 % | **74,4 %** | 6,50 | 6,83 | 75,94 | **60,20** | 12,40 |
| `ASSASSINATION` | T2 | 3104 | Non | 6,7 % | **53,3 %** | +46,6 | 95,6 % | **52,2 %** | 4,60 | 5,97 | 76,96 | **42,93** | 4,73 |
| `ASSASSINATION` | T4 | 2668 | Non | 20,0 % | **56,7 %** | +36,7 | 86,7 % | **55,6 %** | 4,67 | 7,57 | 69,98 | **44,21** | 13,27 |
| `SECURE` | T2 | 18 | Oui | 13,3 % | **23,3 %** | +10,0 | 90,0 % | **85,6 %** | 6,30 | 12,53 | 73,29 | **69,45** | 21,10 |
| `SECURE` | T4 | 1834 | Non | 0,0 % | **0,0 %** | 0,0 | 100,0 % | **100,0 %** | 6,63 | 6,43 | 81,32 | **82,69** | 13,20 |
| **Moyenne (12)** | — | — | — | **19,2 %** | **36,7 %** | **+17,5** | **85,6 %** | **70,0 %** | **6,92** | **8,44** | **69,67** | **57,77** | **12,21** |
| *Sous-total 6× T2 Standard* | T2 | — | — | *29,4 %* | ***50,0 %*** | *+20,6* | *76,7 %* | ***58,2 %*** | *7,54* | *9,75* | *62,58* | ***48,52*** | *14,21* |
| *Sous-total 6× T4 Critique* | T4 | — | — | *8,9 %* | ***23,3 %*** | *+14,4* | *94,5 %* | ***81,9 %*** | *6,29* | *7,13* | *76,76* | ***67,03*** | *10,21* |

### Diagnostics complémentaires sur les 360 parties simulées

- **Usage du véritable État d'Alerte** : `4 395` tirs d'Alerte sur `7 509` tirs directs (`58,5 %`), soit **`12,21` tirs d'Alerte/partie** (`6,24` abattages d'Alerte/partie), contre ~`3,67` tirs d'Alerte/partie avant la refonte (**×3,3**).
- **Intégrité du pipeline** : **`0` refus moteur**, **`0` fins de tour forcées** sur l'ensemble des 360 parties.
- **Évaluation par rapport à la cible (45–65 %)** :
  - L'IA « légale » **remonte nettement au-dessus de 21,4 %** (`19,2 % → 36,7 %` en moyenne globale, dépassant même les `32,8 %` de l'ancien bot qui abusait des réactions PC à distance).
  - Sur les **6 missions Standard (`T2`)**, elle atteint exactement **`50,0 %`**, en plein cœur de la zone jouable **45–65 %** (et reste largement sous le plafond de 70 % : aucune explosion irréaliste).
  - Sur l'ensemble des 12 missions, la moyenne globale (`36,7 %`) reste sous `45 %` parce que **la moitié du corpus est au palier `T4` Critique (`W = 23,3 %`)** jouée avec l'escouade standard non spécialisée (sans armures lourdes/super-lourdes ni armes de fin de campagne).

---

## 3. Ce qui reste imparfait dans l'IA (bilan honnête)

1. **Positionnement et masquage de ligne de vue en couloir étroit** : deux armures `HEAVY` (`Zora`, `Gordo`) bloquent intégralement la ligne de vue de l'équipier derrière elles (`occlusion = 2`). L'IA gloutonne (horizon 1 action) ne décale pas encore ses équipiers sur des cases en quinconce ou aux angles de salle pour ouvrir des lignes de tir croisées. C'est la cause principale des défaites sur `SECURE T4 (1834)` (`0,0 %`) et `PURGE_ROOM T4 (2344)` (`6,7 %`).
2. **Soudure de sas (`WELD_DOOR`) et contrôle d'accès inexploités** : un joueur humain soude un sas secondaire pour verrouiller un flanc pendant une mission `DEFEND`, `SECURE` ou `PURGE_ROOM`. Le bot n'évalue pas encore `WELD_DOOR`, ce qui l'oblige à encaisser tous les flancs simultanément sur les cartes `T4`.
3. **Recul tactique (`kiting`) et tenue de goulot** : sur `KILL_COUNT T4 (2748)` (`23,3 %`) et `SECURE T2 (18)` (`23,3 %`, `12,53` tours), l'IA avance parfois jusqu'à des carrefours exposés sur 3 axes plutôt que de verrouiller un couloir unique à 10–12 cases en Alerte avant de pousser vers la brèche suivante.
4. **Modules CEM et recharge batterie** : sur les escouades incluant un Opérateur CEM ou des armures à énergie limitée, l'IA n'exploite pas encore `CEM_BARRIER`, `CEM_SURGE` ni `RECHARGE_ENERGY`.
5. **Catalogue de graines (`public/seed_catalog.json`)** : les scores `D` pré-calculés du catalogue n'ont pas été rebakés dans cette branche ; si la nouvelle IA légale devient la référence officielle de calibrage, un passage de `scripts/bake-seeds.mjs` mettra les paliers `D` en phase avec la moyenne revue (`69,67 → 57,77`).
