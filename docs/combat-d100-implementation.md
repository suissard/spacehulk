# Conception et stratégie d'implémentation — Système de combat tactique d100

Ce document décrit l'architecture, le mapping des données et les arbitrages techniques retenus pour l'implémentation du système de combat **d100** spécifié dans [docs/spec-combat-d100.md](./spec-combat-d100.md) au sein de **Terra Nullius — Salvage Tactique · 2300**.

---

## 1. Principes d'architecture et découplage

Le nouveau système vit dans un module autonome et pur : **`src/game/d100/`**.

- **Zéro dépendance UI / navigateur** : aucun import React, aucun accès au DOM ni à `window.localStorage` dans `src/game/d100/` (conforme aux tests d'architecture de `src/hooks/__tests__/useGameContexts.test.ts`).
- **PRNG injecté et déterministe** : toute génération aléatoire passe exclusivement par un paramètre `rng: () => number` (compatible avec `createRng` et `createRngStream` de `src/game/rng.ts`). Aucun appel à `Math.random` n'est autorisé dans `src/game/d100/`.
- **Moteur D6 intact** : `src/game/combat.ts` n'est pas modifié de l'intérieur. La résolution effective des parties reste en D6 dans ce lot.
- **Organisation du module `src/game/d100/`** :
  - `types.ts` : types stricts (`DamageType`, `CharacterBody`, `PoweredArmor`, `RangedLauncher`, `Ammunition`, `MeleeWeapon`, `HitPreview`, `CombatResult`, etc.) sans aucun `any`.
  - `catalogs.ts` : données converties réelles (corps, armures, lanceurs, munitions, armes de mêlée) et fonctions de validation de cohérence.
  - `resolver.ts` : pipeline de résolution en 5 étapes (`resolveAttack`, `getHitPreview`, `computeEffectiveStats`, `filterDamageThroughArmor`).
  - `adapter.ts` : pont lecture seule entre l'état courant du jeu (`Salvager`, `Spored`, `ArmorId`, `RangedWeapon`, `MeleeWeapon`) et `getHitPreview` pour l'aperçu UI.
  - `index.ts` : point d'entrée public du module.

---

## 2. Correspondance entre les entités existantes et les modèles d100

### 2.1. Armes à distance (`src/game/weapons.ts` → `RangedLauncher` + `Ammunition`)

Dans le modèle d100, une arme à distance résulte de la composition d'un **Lanceur** (`RangedLauncher`) et d'une **Munition** (`Ammunition`) de catégorie compatible. Les valeurs ci-dessous traduisent fidèlement le rôle tactique de chaque arme D6 existante :

| Arme existante (`RangedWeaponId`) | Stats D6 actuelles | Lanceur d100 (`id`) | Catégorie de munition | Paramètres clés du lanceur |
| :--- | :--- | :--- | :--- | :--- |
| `HEAVY_RIVETER` (Rivetier Lourd) | 2D6 sur 6+, portée illimitée, Alerte, munitions illimitées | `heavy_riveter` | `BALLISTIC_RIFLE` | `burstCount: 2`, `apCost: 1`, `optimalRange: 8`, `maxRange: 16`, `rangeFalloffPerTile: 3.5`, `accuracyMod: 0`, `magazineSize: 20`, `reloadApCost: 2`, `damageMultiplier: 1.0`, `critBonus: 2` |
| `TORCH_PURGER` (Chalumeau Purgeur) | Zone de section sur 2+, portée 12, 6 charges, 2 PA | `torch_purger` | `THERMAL_FUEL` | `burstCount: 1`, `apCost: 2`, `optimalRange: 6`, `maxRange: 12`, `rangeFalloffPerTile: 5.0`, `accuracyMod: 10`, `magazineSize: 6`, `reloadApCost: 3`, `damageMultiplier: 1.1`, `critBonus: 0` |
| `HELIO_PLASMA` (Torche Plasma Héliaque) | 2D6 sur 4+, portée 12, 8 charges, surchauffe | `helio_plasma` | `ENERGY_CELL` | `burstCount: 2`, `apCost: 1`, `optimalRange: 8`, `maxRange: 12`, `rangeFalloffPerTile: 4.0`, `accuracyMod: 5`, `magazineSize: 8`, `reloadApCost: 2`, `damageMultiplier: 1.2`, `critBonus: 5` |
| `ARC_PROJECTOR` (Projecteur à Arc « Voltigeur ») | 2D6 sur 5+, portée 8, arc en chaîne | `arc_projector` | `ENERGY_CELL` | `burstCount: 2`, `apCost: 1`, `optimalRange: 6`, `maxRange: 8`, `rangeFalloffPerTile: 5.0`, `accuracyMod: 0`, `magazineSize: 12`, `reloadApCost: 2`, `damageMultiplier: 1.0`, `critBonus: 3` |

**Note de conversion** :
- Le `HEAVY_RIVETER` tire 2 projectiles (`burstCount: 2` ↔ 2D6) pour 1 PA, avec une portée optimale de 8 cases (au-delà, chute de précision de 3,5 % par case).
- Le `TORCH_PURGER` conserve son coût de 2 PA, son réservoir de 6 charges et sa portée maximale de 12 cases ; en mono-cible d100 il reçoit `+10 %` de précision à courte portée (`optimalRange: 6`).
- La `HELIO_PLASMA` conserve ses 2 projectiles, sa portée de 12 cases et ses 8 charges, avec un multiplicateur de châssis (`1.2`) et `+5 %` de critique reflétant sa puissance perforante.
- L'`ARC_PROJECTOR` garde sa portée maximale de 8 cases et ses 2 impulsions par action.

### 2.2. Munitions (`Ammunition`)

Chaque catégorie dispose de munitions dédiées ; `BALLISTIC_RIFLE` et `ENERGY_CELL` acceptent plusieurs munitions interchangeables :

| ID d100 | Nom | Catégorie | `damageType` | Dégâts (`min`–`max`) | `P` (%) | Usure (`wear`) | Drain (`energy`) | Précision / Portée | Crit (%) | Statut |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ammo_rivet_tungsten_ap` | Rivet Tungstène Perforant | `BALLISTIC_RIFLE` | `KINETIC` | 14–20 | 40 | 0.4 | 0.0 | `+0%` / `+2` | 8 | `null` |
| `ammo_rivet_iem_capacitor` | Cartouche à Condensateur IEM | `BALLISTIC_RIFLE` | `ELECTRIC` | 6–10 | 10 | 0.1 | 2.5 | `-5%` / `-2` | 5 | `SERVO_LOCK` (40 %) |
| `ammo_thermal_gel` | Gel Thermique Pressurisé | `THERMAL_FUEL` | `FIRE` | 18–26 | 15 | 0.5 | 0.8 | `+5%` / `0` | 4 | `BURN` (55 %) |
| `ammo_plasma_cell` | Cellule Plasma Héliaque | `ENERGY_CELL` | `PLASMA` | 16–24 | 55 | 1.8 | 0.4 | `+0%` / `0` | 8 | `SEVERE_BURN` (35 %) |
| `ammo_arc_cell` | Condensateur d'Arc Voltaïque | `ENERGY_CELL` | `ELECTRIC` | 10–15 | 15 | 0.2 | 2.2 | `+5%` / `-1` | 6 | `SERVO_LOCK` (45 %) |

### 2.3. Armes de corps à corps (`MeleeWeapon`)

| Arme existante (`MeleeWeapon`) | Stats D6 actuelles | ID d100 | `damageType` | Dégâts (`min`–`max`) | `strengthScaling` | `P` (%) | `wear` | `parryBonus` (%) | `energyCostPerSwing` | Crit (%) | Statut |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `PLASMA_CUTTER` (Découpeur Plasma) | +1 mêlée, force 1 relance de dé ennemi (parade) | `plasma_cutter` | `PLASMA` | 14–22 | 0.35 | 45 | 1.6 | 15 | 4 | 10 | `SEVERE_BURN` (25 %) |
| `HYDRAULIC_CLAW` (Pince Hydraulique) | Outil standard, 0 bonus | `hydraulic_claw` | `KINETIC` | 10–16 | 0.50 | 20 | 0.6 | 5 | 0 | 5 | `BLEED` (20 %) |

### 2.4. Armures (`src/game/armors.ts` & `src/economy/armors.ts` → `PoweredArmor`)

| `ArmorId` | Nom | `servoTier` D6 | `maxIntegrity` | `RD` | `A` (%) | `maxEnergy` / drain | `servoStrength` | `servoDodge` | `unpoweredPenalty` | Résistances (`typeResistances`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `LIGHT` | Combinaison de Coque « Pétrel » | 0 (sans servo) | 60 | 2 | 10 | 0 / 0 | 0 | 0 | 0 | `{ KINETIC: 0, FIRE: 5, ELECTRIC: 10, PLASMA: -10, ANTIMATTER: -20 }` |
| `MEDIUM` | Scaphandre de Chantier « Bastion » | 1 (assistance légère) | 100 | 6 | 25 | 100 / 2 | 10 | 5 | 20 | `{ KINETIC: 10, FIRE: 15, ELECTRIC: -10, PLASMA: 0, ANTIMATTER: -15 }` |
| `HEAVY` | Exosquelette Servo « Cargo MK-IV » | 2 (servos lourds) | 150 | 10 | 35 | 140 / 4 | 20 | 0 | 30 | `{ KINETIC: 20, FIRE: 25, ELECTRIC: -20, PLASMA: 5, ANTIMATTER: -10 }` |
| `SUPER_HEAVY` | Châssis « Colosse » | 3 (servos industriels) | 220 | 14 | 45 | 180 / 6 | 30 | -5 | 40 | `{ KINETIC: 30, FIRE: 35, ELECTRIC: -25, PLASMA: 10, ANTIMATTER: 0 }` |

La combinaison **Pétrel** (`LIGHT`) modélise une armure sans servomoteurs (`maxEnergy: 0`, `servoStrengthBonus: 0`, `unpoweredPenalty: 0`) pour isoler le cas d'une armure légère purement passive. Le scaphandre **Bastion** (`MEDIUM`) modélise l'armure assistée standard à batterie (`maxEnergy: 100`, `unpoweredPenalty: 20`).

### 2.5. Corps et Profils ennemis (`CharacterBody` + carapaces organiques)

- **Ferrailleurs** :
  - `salvager_standard` : `maxHP: 40`, `rangedSkill: 65`, `meleeSkill: 60`, `baseDodge: 10`, `baseStrength: 20`, `baseAP: 4`, `initiative: 50`.
  - `salvager_foreman` (Chef d'équipe) : `maxHP: 45`, `rangedSkill: 70`, `meleeSkill: 70`, `baseDodge: 12`, `baseStrength: 24`, `baseAP: 4`, `initiative: 55`.
- **Ennemis (`src/game/enemyProfile.ts` / `src/game/catalog/bodies.ts`)** :
  - `spored_host` (Sporulé, 1 touche) → `maxHP: 28`, `meleeSkill: 65`, `baseDodge: 12`, `baseStrength: 22`, `baseAP: 6`, `SERVO_LOCK: 100`, carapace `RD: 2, A: 10, FIRE: -15` (tissu fongique inflammable).
  - `spored_creeper` (Rampant, 8 PA, 2D6) → `maxHP: 20`, `meleeSkill: 55`, `baseDodge: 24`, `baseStrength: 16`, `baseAP: 8`, `SERVO_LOCK: 100`, carapace `RD: 1, A: 5, FIRE: -20`.
  - `spored_brute` (Souche Noueuse, 2 touches) → `maxHP: 65`, `meleeSkill: 70`, `baseDodge: 4`, `baseStrength: 34`, `baseAP: 4`, `SERVO_LOCK: 100`, carapace épaisse `RD: 7, A: 30, KINETIC: 15, FIRE: -10`.
  - `mycelium_mother` (Mycète-Mère, 2 touches, `immuneFire`, `immuneCem`) → `maxHP: 90`, `meleeSkill: 80`, `baseDodge: 5`, `baseStrength: 40`, `baseAP: 6`, `SERVO_LOCK: 100`, `STUN: 80`, carapace `RD: 9, A: 35, FIRE: 100, ELECTRIC: 80, PLASMA: 10`.

---

## 3. Stratégie de bascule (`combatModel: 'd6' | 'd100'`)

1. **Type et valeur par défaut** :
   - `export type CombatModel = 'd6' | 'd100';` dans `src/game/types.ts`.
   - Champ optionnel `combatModel?: CombatModel` sur `GameState` (absent ou `'d6'` = comportement historique, garantissant la rétrocompatibilité totale des sauvegardes v2 et des tests existants).
2. **Stockage côté préférences (`src/utils/preferences.ts`)** :
   - Clé locale `terranullius_combat_model_v1` (préférence appareil hors session compte, classée dans `ALLOWED_NON_SESSION_KEYS` de `syncMerge.test.ts`).
   - `loadCombatModel()` retourne `'d6'` par défaut ou si la valeur stockée est invalide.
   - Exposé dans `PreferencesContextValue` et dans la façade `useGame()` (`combatModel`, `setCombatModel`).
   - Contrôle accessible dans `src/pages/SettingsPage.tsx` avec avertissement explicite sur le statut expérimental du modèle d100.
3. **Unique point de bascule côté interface** :
   - Lorsque `combatModel === 'd6'` : **aucun appel** au module `src/game/d100/`, aucun élément supplémentaire dans le HUD ni dans `MobileControls`. Le jeu reste 100 % identique.
   - Lorsque `combatModel === 'd100'` : le HUD et les contrôles d'attaque interrogent `buildD100TargetPreview(...)` (qui délègue à `getHitPreview` de `src/game/d100/resolver.ts`) pour afficher le pourcentage de chance de toucher et la fourchette de dégâts PV estimée sur la cible active.

---

## 4. Hors périmètre explicite de ce lot

Ce lot livre le moteur mathématique d100 complet, vérifié et prévisualisable, mais **ne réalise pas** les chantiers suivants :
- **Aucun rééquilibrage** des missions, coûts en PA, portées ou statistiques D6.
- **Aucune conversion de tout l'arsenal** : seules 4 armes de tir représentatives (`HEAVY_RIVETER`, `TORCH_PURGER`, `HELIO_PLASMA`, `ARC_PROJECTOR`), 2 armes de mêlée (`PLASMA_CUTTER`, `HYDRAULIC_CLAW`), 5 munitions et 4 armures sont converties dans `catalogs.ts`. Les autres armes utilisent un profil générique signalé comme tel en prévisualisation.
- **Aucun remplacement du moteur de résolution en partie** : `engine.ts` et `combat.ts` continuent de résoudre les combats en D6.
- **Aucune refonte de l'IA ennemie** (`aiPlanning.ts`).
- **Aucun moteur d'effets sur la durée (DoT)** ni de persistance de `currentIntegrity` / `currentEnergy` / `currentHP` sur les entités `Salvager` et `Spored` au fil des tours.

---

## 5. Ambiguïtés de la spécification — Décisions retenues

1. **`burstCount` (rafales de projectiles)** :
   - *Décision* : $N = \text{burstCount}$ jets indépendants exécutant chacun les étapes 2 à 5, produisant un tableau de $N$ `ProjectileResult` ordonnés. Chaque projectile consomme ses propres tirages PRNG (1 jet d100 de touche ; si touché : 1 tirage de plage de dégâts et 1 éventuel jet de statut) et applique son usure d'intégrité immédiatement avant le projectile suivant (la dégradation de l'armure se cumule donc projectile après projectile dans une même rafale).
2. **« Minimum de 1 dégât résiduel » (Étape 4, note ligne 151)** :
   - *Décision* : **désactivé par défaut** (`rules.minResidualDamage = false`). Activé uniquement si `input.rules?.minResidualDamage === true` : lorsqu'un projectile touche et que $D_{\text{brut}} > 0$, $D_{\text{PV}} = \max(1, D_{\text{PV}})$ si la cible n'est pas immunisée par une résistance totale ($R_{\text{type}} \ge 100$).
   - *Impact* : par défaut, un blindage suffisant ($RD_{\text{eff}} \ge D_{\text{brut}}$ ou $A_{\text{eff}} = 100$) annule complètement les dégâts PV tout en continuant de subir l'usure d'intégrité et le drain d'énergie à l'Étape 5.
3. **`Parade` au corps à corps (Étape 2, ligne 127)** :
   - *Décision* : la cible applique `defenderWeapon?.parryBonus ?? 0` si elle tient une `MeleeWeapon` en main, et `0` sinon (sans inventer de mécanique d'esquive active ou de jet opposé).
4. **`M_couvert` (Étape 2, ligne 124)** :
   - *Décision* : paramètre numérique explicite `coverPenalty?: number` en entrée de l'attaque à distance, avec **`0` par défaut**. Aucune table de couvert par type de case n'est inventée dans ce lot.
5. **Effets de statut (`SERVO_LOCK`, `BURN`, `BLEED`, etc.)** :
   - *Décision* : le résolveur exécute le **jet d'application** à l'Étape 5 (contre $\text{clamp}(\text{applyChance} - \text{resistance}, 0, 100)$, avec échec automatique sans lancer de dé si $\text{applyChance} \le \text{resistance}$) et expose le résultat détaillé (`statusAttempt` et `appliedStatuses`) dans `CombatResult`. Aucun moteur d'effets sur la durée entre tours n'est créé.
6. **Précisions mathématiques complémentaires** :
   - **Écart §3.2 vs §4 sur `unpoweredPenalty`** : la section 3.2 mentionne un malus au CàC quand les servomoteurs sont coupés, mais les formules explicites de l'Étape 1 (§4) ne réduisent que l'esquive ($\text{Esquive}_{\text{eff}} = \max(0, \text{baseDodge} - \text{unpoweredPenalty})$) et ramènent la force à `baseStrength`. L'implémentation suit **strictement les équations du §4** (et calcule `effectiveInitiative = initiative - unpoweredPenalty` lorsqu'elle n'est pas alimentée).
   - **Critique vs `S_touche`** : conformément au principe « jet unique », un jet $R$ n'est un coup critique que s'il touche d'abord ($R \le S_{\text{touche}}$ **et** $R \le \text{Seuil}_{\text{crit}}$). Un jet $R \ge 96$ est toujours un échec critique même si $S_{\text{touche}} = 95$.
   - **Cas limites de l'Étape 4** : si `maxIntegrity <= 0`, $F_{\text{int}} = 0$ (pas de division par zéro). Si $R_{\text{type}} \ge 100$, le multiplicateur $(1 - R_{\text{type}}/100)$ est borné à `0` pour ne jamais produire de dégâts négatifs (soins involontaires). Si $R_{\text{type}} < 0$, il s'agit d'une vulnérabilité augmentant les dégâts.
   - **Bornes de `maxRange`** : `getHitPreview` conserve le bornage `[5, 95]` de $S_{\text{touche}}$ mais expose un booléen `outOfRange: distance > launcher.maxRange` afin que le moteur appelant ou l'UI puisse interdire ou signaler un tir hors portée maximale.
   - **`MeleeWeapon.critChance`** : la spec ne listant pas de champ `critChance` explicite sur `MeleeWeapon` (§3.5), un champ optionnel `critChance?: number` (défaut `5 %`) est prévu afin de permettre les coups critiques en mêlée de façon homogène.
   - **Extensibilité des résistances** : typage via `Readonly<Partial<Record<DamageType, number>>>` (et `StatusEffectType`) plutôt que `Map` mutable, pour rester sérialisable en JSON, immuable côté moteur et extensible à tout nouveau `DamageType`.
