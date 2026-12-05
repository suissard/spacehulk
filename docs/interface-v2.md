# Terra Nullius — Interface v2 : suppression du D6, suivi vital, blessures procédurales et fiche tactique

> Note de conception rédigée à l'étape 0 sur `feat/interface-v2` (base `main` = `b51595d`).

## 1. Objectifs des chantiers

1. **Supprimer intégralement l'ancien système de combat D6** (code moteur, préférences, réglages, textes d'interface, encyclopédie, tests dédiés) afin que le modèle **d100** devienne l'unique système de résolution et d'affichage du jeu.
2. **Afficher une barre de vie qui suit l'unité sélectionnée** directement sur le plateau Canvas 2D, réactive au changement de sélection, au défilement caméra et aux crans de zoom.
3. **Rendre des marques de blessure génériques et procédurales** sur les Ferrailleurs et les Sporulés selon leur état de santé/blindage, de façon déterministe et sans allocation par frame.
4. **Ouvrir une fiche de détail consultative au tap sur l'unité sélectionnée**, en feuille mobile accessible (`ModalDialog`), sans interrompre la sélection ni les actions en cours.

---

## 2. Inventaire exact des traces D6

Résultat initial de `grep -rniE "\bd6\b|2d6|1d6|six faces|modèle de combat|combatModel" src scripts docs/calibrage` (26 fichiers en `src/`, plus `scripts/calibrate-d100.mjs` et `docs/calibrage/corpus-v1-d6.json`) :

### 2.1 Code du moteur (`src/game/`)

- [`src/game/types.ts`](../src/game/types.ts) : type `CombatModel = 'd6' | 'd100'`, champs `GameState.combatModel`, `START_MISSION.combatModel`, commentaires sur `UnitD100State`.
- [`src/game/rules.ts`](../src/game/rules.ts) : bloc `RULES.dice` (seuils et nombres de dés D6 : `riveterDice`, `riveterHit`, `sustainedHit`, `cannonDice`, `cannonHit`, `cannonSustainedHit`, `cannonExplosion`, `torchKill`, `surgeSingle`, `surgeSection`, `doorAttack`, `sporedMeleeDice`).
- [`src/game/combat.ts`](../src/game/combat.ts) :
  - Fonctions purement D6 : `rollD6`, `rollDice`, `getRangedProfile`, `getRiveterHitThreshold`, `getRangedHitChance`, `getRiveterHitChance`, `isJamRoll`, `isTripleRoll`, `getOverwatchHitChance`, `getTorchKillChance`, `getSalvagerMeleeProfile`, `computeMelee`, `getSporedMeleeDice`, `getMeleeOdds`, `getMeleeWinChance`, `getMeleeSurvivalChance`, `explodeAutocannon`.
  - Branches `if (state.combatModel === 'd100')` dans `fireRiveterAt`, `fireTorchAt`, `resolveCloseAssault`, `resolveCemSurge`, et `attackDoor` (utilisant `rollD6`).
- [`src/game/engine.ts`](../src/game/engine.ts) : paramètre `combatModel` dans `startMission` / `dispatchGameAction`, condition `if (effectiveCombatModel === 'd100')` pour initialiser `d100`, et jets `rollD6` lors de la traversée d'une case en feu dans `salvagerMove` / `salvagerShootAndMove`.
- [`src/game/ai.ts`](../src/game/ai.ts) : branches `state.combatModel === 'd100'` lors de l'apparition d'un Sporulé, du début de tour (`beginSalvagerTurnCore`, `initAiTurn`), de l'entrée d'un Écho dans les flammes, de la pénalité d'étourdissement, et `rollD6` pour `resolveSporedFireStep` et le tirage des PC (`beginSalvagerTurnCore`, `rerollCommandPoints`).
- [`src/game/actions.ts`](../src/game/actions.ts) : garde `if (state.combatModel !== 'd100')` sur `RECHARGE_ENERGY`.
- [`src/game/individuals.ts`](../src/game/individuals.ts) : commentaire JSDoc sur `1D6` dans `applyRangedAffinityHit` (le modificateur d'affinité reste utilisé dans l'adaptateur d100 à raison de `×5 %`).
- [`src/game/salvagerAi.ts`](../src/game/salvagerAi.ts) : appels restants à `getRangedHitChance` et `getMeleeOdds` pour évaluer les tirs, la mêlée et les réactions.
- [`src/game/d100/adapter.ts`](../src/game/d100/adapter.ts) : alias de type `D6MeleeWeapon` importé depuis `../types`.

### 2.2 Réglages, hooks et persistance

- [`src/utils/preferences.ts`](../src/utils/preferences.ts) : `COMBAT_MODELS`, `COMBAT_MODEL_KEY`, `loadCombatModel`, `saveCombatModel`.
- [`src/hooks/usePreferencesContext.ts`](../src/hooks/usePreferencesContext.ts) : état `combatModel`, setter `setCombatModel`, exposition dans le contexte.
- [`src/hooks/useGame.ts`](../src/hooks/useGame.ts) : exposition de `combatModel` et `setCombatModel`.
- [`src/hooks/useGameSession.ts`](../src/hooks/useGameSession.ts) : passage de `combatModel` à `START_MISSION`.
- [`src/pages/SettingsPage.tsx`](../src/pages/SettingsPage.tsx) : bloc radio « Modèle de combat » (`d100 tactique (défaut)` / `D6 standard`) et note « Périmètre d100 ».

### 2.3 Textes d'interface et catalogues affichés

- [`src/game/weapons.ts`](../src/game/weapons.ts) : `describeWeaponSummary`, `describeWeaponRules`, `SPECIAL_TEXT` mentionnant `1D6`, `2D6`, `3D6`, `sur 6+`, etc.
- [`src/game/squad.ts`](../src/game/squad.ts) : `mechanicSummary` et `mechanics` de chaque dotation décrivant des dés D6 (`1D6`, `2D6`, `3D6`, seuils `6+`/`5+`/`2+`).
- [`src/game/shop.ts`](../src/game/shop.ts) : descriptions des rôles dans la boutique (`2D6`, `3D6`, `4D6`, `1D6 sur 3+`, `2D6 sur 4+`, `-1 dé ennemi`).
- [`src/game/armors.ts`](../src/game/armors.ts) : mécanique du Colosse (`min. 1D6`, `-1 dé d'attaque ennemi`).
- [`src/game/catalog/bodies.ts`](../src/game/catalog/bodies.ts) : description du Rampant (`2D6 au corps-à-corps`).
- [`src/game/enemyProfile.ts`](../src/game/enemyProfile.ts) : `describeEnemyStats` (`mêlée ${p.meleeDice}D6`).
- [`src/utils/uxHelpers.ts`](../src/utils/uxHelpers.ts) : condition `state.combatModel === 'd100'` pour `recharge-energy`.
- [`src/components/Hud.tsx`](../src/components/Hud.tsx) : condition `combatModel === 'd100'` pour l'aperçu cible d100.
- [`src/components/SquadBar.tsx`](../src/components/SquadBar.tsx) : `isD100 = combatModel === 'd100' || state.combatModel === 'd100'`.
- [`src/components/MobileControls.tsx`](../src/components/MobileControls.tsx) : conditions `combatModel === 'd100'`, repli sur `getRangedHitChance` / `getMeleeWinChance` / `getOverwatchHitChance`, infobulle de Garde mentionnant `2D6 au corps-à-corps`.
- [`src/components/ux/equipmentStats.ts`](../src/components/ux/equipmentStats.ts) : libellés `MELEE_LABELS`, `getLoadoutStatRows`, `getLoadoutCardBadges`, `getArmorStatRows` affichant `1D6`, `2D6`, `sur 6+`.
- [`src/render/drawUnits.ts`](../src/render/drawUnits.ts) : `isD100 = state.combatModel === 'd100'` pour `drawD100StatusPips`, et `drawTargetBadges` utilisant `getRangedHitChance` / `getMeleeOdds` / `getTorchKillChance`.

### 2.4 Documentation affichée dans le jeu

- [`src/pages/CodexPage.tsx`](../src/pages/CodexPage.tsx) : paragraphes règles (`1D6 PC`, `2D6`, `3D6`, `1D6`) et fiches châssis (`Mêlée ${body.baseStats.meleeDice}D6`).
- [`src/components/encyclopedia/encyclopediaModel.ts`](../src/components/encyclopedia/encyclopediaModel.ts) : sections `Règles D6`, `Profil de combat D6`, et résumés `2D6 sur 6+`, `Mêlée 1D6`, etc.

### 2.5 Calibration, simulation et scripts

- [`src/game/sim/runMatch.ts`](../src/game/sim/runMatch.ts) : option `combatModel?: CombatModel`.
- [`src/game/sim/calibration.ts`](../src/game/sim/calibration.ts) : type `RunCalibrationOptions.model: CombatModel`, comparatif D6 vs d100.
- [`scripts/calibrate-d100.mjs`](../scripts/calibrate-d100.mjs) : option `--model=d6|d100|both`.
- [`docs/calibrage/corpus-v1-d6.json`](../docs/calibrage/corpus-v1-d6.json) : rapport de référence D6 (320 parties, 64,1 % global).

### 2.6 Tests

- [`src/game/__tests__/calibration.test.ts`](../src/game/__tests__/calibration.test.ts)
- [`src/game/__tests__/d100EngineIntegration.test.ts`](../src/game/__tests__/d100EngineIntegration.test.ts)
- [`src/game/__tests__/combat.test.ts`](../src/game/__tests__/combat.test.ts)
- [`src/game/__tests__/rulesCentralization.test.ts`](../src/game/__tests__/rulesCentralization.test.ts)
- [`src/game/__tests__/cahierDesCharges.test.ts`](../src/game/__tests__/cahierDesCharges.test.ts)
- [`src/game/__tests__/individuals.test.ts`](../src/game/__tests__/individuals.test.ts)
- [`src/game/__tests__/engine.test.ts`](../src/game/__tests__/engine.test.ts)
- [`src/game/__tests__/enemyComposition.test.ts`](../src/game/__tests__/enemyComposition.test.ts)
- [`src/game/d100/__tests__/energy.test.ts`](../src/game/d100/__tests__/energy.test.ts)
- [`src/game/d100/__tests__/cover.test.ts`](../src/game/d100/__tests__/cover.test.ts)
- [`src/components/__tests__/combatModelSwitch.test.ts`](../src/components/__tests__/combatModelSwitch.test.ts)
- [`src/pages/__tests__/encyclopediaPage.test.ts`](../src/pages/__tests__/encyclopediaPage.test.ts)
- [`src/utils/__tests__/preferences.test.ts`](../src/utils/__tests__/preferences.test.ts)

---

## 3. Ce que signifie « faire disparaître le D6 »

- **Aucun réglage ni persistance de choix de modèle** : suppression complète de `CombatModel`, `combatModel`, `setCombatModel`, `loadCombatModel`, `saveCombatModel`, du sélecteur dans `SettingsPage`, et de l'encart « Périmètre d100 ».
- **Aucune branche morte** : `fireRiveterAt`, `fireTorchAt`, `resolveCloseAssault`, `resolveCemSurge`, `explodeAutocannon`, l'initialisation `d100` des unités et le tick des statuts s'exécutent directement en d100 sans garde booléenne ni paramètre `combatModel`.
- **Suppression du code mort D6** : suppression de `RULES.dice`, de `rollD6`/`rollDice`, et des fonctions de probabilités/résolution D6 (`computeMelee`, `getMeleeOdds`, `getRangedHitChance`, `getOverwatchHitChance`, `getTorchKillChance`, etc.).
- **Unification des résolutions annexes** :
  - *Tirage des PC* (`beginSalvagerTurnCore`, `rerollCommandPoints`) : tirage uniforme d'un entier `1..6` (+ `cpBonus`), décrit dans le Codex comme « **1 à 6 PC** aléatoires » (sans référence aux dés à six faces).
  - *Traversée d'une case en feu* (`salvagerMove`, `salvagerShootAndMove`, `resolveSporedFireStep`, déplacement d'Écho) : résolue uniformément par le modèle d100 (`resolveAttack` avec `torch_purger` + `ammo_thermal_gel`).
  - *Brèche d'un sas au corps-à-corps* (`attackDoor`) : Scie de Brèche automatique, sinon jet d100 (seuil 17 %, équivalent à l'ancien 6 naturel).
  - *Aperçus plateau, contrôles mobiles et IA Ferrailleurs* (`drawTargetBadges`, `MobileControls`, `salvagerAi`) : basés sur les aperçus d100 (`buildD100TargetPreview`, `getHitPreview`) afin d'afficher les chances réelles du moteur.
- **Purge textuelle complète** : tous les textes en jeu (`CodexPage`, `encyclopediaModel`, `equipmentStats`, `weapons`, `squad`, `shop`, `armors`, `bodies`, `enemyProfile`, `MobileControls`, toasts) expriment les statistiques d100 et PA réels.

### 3.1 Stratégie de calibration avec référence figée

La suppression du moteur D6 rend impossible le calcul dynamique `node scripts/calibrate-d100.mjs --model=both`.
La référence historique est donc **figée dans [`docs/calibrage/corpus-v1-d6.json`](../docs/calibrage/corpus-v1-d6.json)** :
- Taux de victoire global de référence : **64,06 % (64,1 %)** sur 320 parties (8 contrats × 40 graines, politique `prudent`, limite 40 tours, réactions activées).
- Taux par contrat et intervalles de confiance de Wilson conservés intacts dans le JSON figé.

**Adaptation du harnais** :
- `runCalibrationBenchmark` n'exécute plus que le modèle unique (d100) et n'accepte plus de paramètre `model: 'd6' | 'd100'`.
- `compareCalibrationReports(reference, candidate)` reste pur et générique (la référence figée `corpus-v1-d6.json` est passée en premier argument).
- `scripts/calibrate-d100.mjs` charge `docs/calibrage/corpus-v1-d6.json` comme référence figée, exécute le benchmark d100, met à jour `docs/calibrage/corpus-v1-d100.json` et vérifie les bornes (écart global ≤ 3 pts, aucun contrat > 10 pts, chevauchement Wilson).
- Les tests d'équilibre dans `calibration.test.ts` importent directement `docs/calibrage/corpus-v1-d6.json` pour protéger l'équilibrage.

---

## 4. Spécification de la barre de vie sur le plateau (Étape 2)

- **Emplacement** : dessinée dans le Canvas 2D (`src/render/drawUnits.ts`), uniquement pour le **Ferrailleur sélectionné** (`getSelectedSalvager(state)`), après le rendu des unités et de `drawD100StatusPips`.
- **Suivi caméra, sélection et zoom** :
  - Calculée à partir de la position rendue `(rx, ry) = anim.positions[sel.id] ?? { x: sel.x, y: sel.y }` et de `tileSize`.
  - Suit automatiquement la sélection lors d'un clic plateau ou dans `SquadBar`, lors du défilement du conteneur scrollable et à chaque cran de zoom.
- **Géométrie relative à la case (fonction pure `computeUnitHealthBarLayout`)** :
  - Largeur : `Math.max(18, Math.round(tileSize * 0.78))` px, centrée sur `(rx + 0.5) * tileSize`.
  - Hauteur barre PV : `Math.max(4, Math.round(tileSize * 0.13))` px.
  - Seconde jauge d'intégrité d'armure : barre fine (`Math.max(2, Math.round(tileSize * 0.06))` px) placée 1 px sous la barre PV lorsque `maxIntegrity > 0` et `tileSize >= 20` (au zoom mobile par défaut à 390 px, `tileSize` vaut ~35 px, ce qui reste parfaitement lisible ; en très fort dézoom `< 20 px`, seule la jauge PV est dessinée pour préserver la netteté).
  - Position verticale anti-chevauchement : placée **au-dessus** de la case (`ry * tileSize - totalHeight - 3`) afin de ne masquer ni le sprite, ni la pastille initiale (haut-gauche), ni la pastille d'état (haut-droite), ni `drawD100StatusPips` (bas-droite), ni les étiquettes/charnières de sas (sur les arêtes). Si l'unité est sur la ligne 0 (`aboveY < 2`), bascule sous la case (`(ry + 1) * tileSize + 3`), sinon clampée dans `[2, canvasHeight - totalHeight - 2]` et `[2, canvasWidth - width - 2]`.
- **Code couleur et lisibilité** :
  - Fond opaque `rgba(8, 12, 18, 0.92)` + contour externe sombre `#020617` (1 px) + liseré clair subtil, garantissant un contraste net sur les coursives claires comme sur les cloisons sombres.
  - PV sain (`ratio > 0,50`) : vert `#22c55e`.
  - PV entamé (`0,25 < ratio ≤ 0,50`) : ambre `#f59e0b`.
  - PV critique (`ratio ≤ 0,25`) : rouge `#ef4444`.
  - Intégrité d'armure : cyan acier `#38bdf8`.
  - Reste visible même en mode épuré (`cleanMode`), au même titre que le halo de sélection.

---

## 5. Spécification des marques de blessure procédurales (Étape 3)

- **Portée** : appliquées uniformément aux **Ferrailleurs** et aux **Sporulés** vivants.
- **Paliers dérivés par fonction pure (`computeWoundTier`)** :
  - Ratio PV : `hpRatio = maxHp > 0 ? clamp(hp / maxHp, 0, 1) : 1`.
  - Ratio armure : `armorRatio = maxIntegrity > 0 ? clamp(integrity / maxIntegrity, 0, 1) : hpRatio`.
  - Indice combiné : `effectiveRatio = maxIntegrity > 0 ? hpRatio * 0.75 + armorRatio * 0.25 : hpRatio`.
  - Paliers (`hpRatio <= 0,25 || effectiveRatio <= 0,25` → palier 3 ; `≤ 0,60` → palier 2 ; sinon → palier 1) :
    - `0` (*sain*) : `hp >= maxHp && integrity >= maxIntegrity` → **0 marque**.
    - `1` (*égratigné*) : dégâts légers → **2 marques** préservées dans les paliers suivants (`scratch`, `drip`).
    - `2` (*amoché*) : dégâts intermédiaires → **4 marques** (`scratch`, `drip`, `burn`, `crack`).
    - `3` (*mourant / critique*) : critique → **6 marques** (`scratch`, `drip`, `burn`, `crack`, `drip`, `burn`).
- **Rendu procédural, déterministe et sans allocation par frame** :
  - Graine 32 bits calculée par hachage FNV-1a de `${faction}:${unit.id}` (ex. `salvager:m1`, `spored:s4`).
  - Les géométries normalisées (coordonnées dans `[-0,26, +0,26]` en fraction de `tileSize` afin de laisser libres les coins des pastilles HUD) sont précalculées une seule fois et mises en cache par clé `(faction, unit.id, tier)` (cache borné à 128 entrées).
  - Primitives dessinées par-dessus le sprite (avant les pastilles HUD/statuts) :
    - **Éraflures** : traits obliques doubles (trait sombre + reflet clair métallique `#e2e8f0` pour Ferrailleurs ou chitine `#d9f99d` pour Sporulés).
    - **Coulures / sang / ichor** : gouttes et traînées sombres contrastées (`#991b1b` / `#ef4444` sur Ferrailleurs, `#1a2e05` / `#84cc16` sur Sporulés).
    - **Brûlures** : halos de suie `rgba(15, 10, 8, 0.75)` cerclés d'une lueur braise discrète `rgba(234, 88, 12, 0.45)`.
    - **Bris de plaque / fêlures** : lignes brisées à 3 segments (`#020617` + liseré `#94a3b8` ou `#bef264`).
  - **Lisibilité à 390 px** : épaisseurs minimales bornées (`Math.max(1.2, tileSize * 0.045)`), aucune animation/oscillation sur les blessures → aucune vibration ni clignotement entre deux frames.

---

## 6. Spécification de la fiche de détail au tap (Étape 4)

- **Déclenchement** : dans `Board.tsx` (`handleClick`), lorsqu'on tape sur la case de **l'unité déjà sélectionnée** (`sel && pt.x === sel.x && pt.y === sel.y`) hors mode de ciblage (`!current.targetMode`), hors placement (`!current.placement`) et hors choix de sas.
- **Comportement non intrusif** :
  - Fiche purement consultative : ne modifie ni `selectedSalvagerId`, ni `targetMode`, ni les PA, ni l'historique d'annulation.
  - Rendue via le portail existant `ModalDialog` (`presentation="sheet"`, fermeture par bouton `✕` ≥ 44 px, touche `Échap`, ou tap sur l'arrière-plan).
- **Contenu compact (mobile-first 390 px, sans débordement horizontal) réutilisant les composants et helpers existants** :
  - En-tête : `RoleWeaponIcon` + nom + matricule + statut tactique (`getSalvagerStatusInfo`).
  - Jauges vitales : PV (`hp / maxHp`), intégrité d'armure (`integrity / maxIntegrity`, réduction fixe, absorption %), énergie (`energy / maxEnergy` si batterie présente).
  - Statuts actifs : pastilles de `getVisibleStatusBadges(sel.d100)`.
  - Armement équipé : lanceur & munition d100 (`resolveRangedPairForSalvager`), munitions restantes, arme de mêlée (`resolveMeleeWeaponForSalvager`).
  - Aperçu d100 en contexte : réutilisation directe de `<D100TargetPreview />` (via `getSalvagerContextualPreview` dans `src/utils/uxHelpers.ts`) lorsqu'une cible ennemie est actuellement engagée ou en ligne de vue ; `<EnemyInfoCard />` reste dédié au survol des Sporulés sur le plateau.

---

## 7. Synthèse de livraison

- **Calibrage après suppression du D6** (`node scripts/calibrate-d100.mjs`, 320 parties sur `corpus-v1`) : **64,4 %** global (`206/320`, IC Wilson `[59,0 % ; 69,4 %]`), soit **+0,3 pt** par rapport à la référence figée (`64,1 %`), écart maximal par contrat de **10,0 pts** (`proc-1` à 25,0 % vs 35,0 %, `mission4` à 37,5 % vs 27,5 %) — verdict **ÉQUIVALENCE DÉMONTRÉE**.
- **Poids du bundle après suppression du code mort D6** : `dist/assets/index-*.js` passe de **794,84 kB** (`225,23 kB` gzip) à **780,33 kB** (`221,74 kB` gzip) à l'issue de l'étape 1 (puis **792,90 kB** / `225,18 kB` gzip après ajout des étapes 2–4), et `simWorker` passe de **312,56 kB** à **298,55 kB** (-14,01 kB).
