# Spécification Technique : Système de Combat Tactique d100 (Univers Sci-Fi)

Ce document sert de référence architecturale et mathématique pour l'implémentation d'un système de combat tactique basé sur un jet de **d100** (système *roll-under* : réussir en faisant inférieur ou égal au seuil). Il est conçu pour une approche orientée données (*Data-Driven Design*).

---

## 1. Principes d'Architecture

1. **Séparation des responsabilités (Composition)** :
   * Une unité est composée d'un **Corps** (biologie et compétences) équipé d'une **Armure Assistée** (blindage et servomoteurs).
   * Une arme à distance est l'assemblage dynamique d'un **Lanceur** (châssis, ergonomie, portée, cadence) et d'une **Munition / Projectile** (type de dégâts, puissance, pénétration, effets).
2. **Résolution à jet unique** : Un seul lancer de d100 (de $1$ à $100$) détermine simultanément la réussite, l'échec critique et le coup critique.
3. **Gestion des Servomoteurs** : Les armures futuristes compensent leur propre poids grâce à une alimentation énergétique. Une panne d'énergie ou une attaque Électrique/IEM dégrade les performances physiques du porteur.

---

## 2. Types de Dégâts et Identités Mécaniques

Le système repose sur une énumération `DamageType` à 5 valeurs. Chaque type possède un comportement distinct face au blindage, à l'énergie et à la biologie.

| Type (`DamageType`) | Cible privilégiée | Effet principal sur l'Armure | Effet de statut potentiel |
| :--- | :--- | :--- | :--- |
| **`KINETIC`** (Cinétique) | Chair / Blindage léger | Fortement atténué par la Réduction Fixe ($RD$). Usure standard. | Saignement / Recul |
| **`FIRE`** (Feu / Thermique) | Chair / Systèmes fermés | Faible pénétration, mais transfère une part de chaleur (surchauffe). | Brûlure (dégâts sur la durée) |
| **`ELECTRIC`** (Électrique / IEM) | Servomoteurs / Batteries | Draine la jauge d'**Énergie** de l'armure et désactive les servomoteurs. | Étourdissement / Court-circuit |
| **`PLASMA`** (Plasma) | Blindage lourd | Multiplicateur élevé d'**usure d'intégrité** (fait fondre le blindage). | Brûlure grave / Fusion |
| **`ANTIMATTER`** (Antimatière) | Toutes cibles (Anti-matériel) | Ignore une très large part de la $RD$ et détruit l'intégrité en masse. | Annihilation (pas de soins) |

---

## 3. Modèles de Données (Entités)

### 3.1. Corps (`CharacterBody`)
Représente les attributs intrinsèques du personnage sans équipement.

* `maxHP` (int) : Points de vie maximum.
* `currentHP` (int) : Points de vie actuels.
* `rangedSkill` (int, $0$–$100$) : Compétence de base au tir (%).
* `meleeSkill` (int, $0$–$100$) : Compétence de base au corps à corps (%).
* `baseDodge` (int, %) : Capacité d'esquive naturelle.
* `baseStrength` (int) : Force physique pure (influe sur le CàC et la tolérance au poids sans servomoteurs).
* `baseAP` (int) : Points d'Action par tour.
* `initiative` (int) : Ordre de jeu.
* `statusResistances` (Map<`StatusEffect`, int>) : Résistance (%) aux effets biologiques (saignement, étourdissement, brûlure).

### 3.2. Armure Assistée (`PoweredArmor`)
Interagit directement avec le `CharacterBody` via ses servomoteurs.

* **Blindage :**
  * `maxIntegrity` / `currentIntegrity` (float) : Durabilité physique de l'armure.
  * `fixedReduction` ($RD$, float) : Dégâts bruts soustraits à chaque impact.
  * `absorptionPercent` ($A$, float, $0$–$100$) : Pourcentage de réduction appliqué après la $RD$.
  * `typeResistances` (Map<`DamageType`, float>) : Modificateurs en % par type de dégât (positif = résistance, négatif = vulnérabilité).
* **Système de Servomoteurs & Énergie :**
  * `maxEnergy` / `currentEnergy` (float) : Batterie alimentant les servomoteurs et systèmes embarqués.
  * `energyDrainPerTurn` (float) : Consommation passive par tour.
  * `servoStrengthBonus` (int) : Bonus ajouté à `baseStrength` tant que les servomoteurs sont actifs.
  * `servoDodgeBonus` (int, %) : Bonus ajouté à `baseDodge` (assistance à la mobilité).
  * `unpoweredPenalty` (int, %) : Malus sévère appliqué à l'esquive, à l'initiative et au CàC si `currentEnergy <= 0` ou si les servomoteurs sont désactivés par une attaque `ELECTRIC`.

### 3.3. Arme de Tir : Lanceur (`RangedLauncher`)
Définit la mécanique de tir et la compatibilité avec les munitions.

* `compatibleAmmoCategory` (enum) : Ex. `BALLISTIC_RIFLE`, `ENERGY_CELL`, `HEAVY_CANNON`.
* `accuracyMod` (int, %) : Bonus/malus ajouté à `rangedSkill`.
* `optimalRange` (int) : Portée en cases sans malus.
* `maxRange` (int) : Portée maximale absolue.
* `rangeFalloffPerTile` (float, %) : Malus de précision par case au-delà de `optimalRange`.
* `burstCount` (int) : Nombre de projectiles tirés par action (génère $N$ jets de d100).
* `apCost` (int) : Coût en Points d'Action pour tirer.
* `magazineSize` / `currentAmmoCount` (int) : Capacité du chargeur.
* `reloadApCost` (int) : Coût en PA pour recharger ou changer de type de munition.
* `damageMultiplier` (float, défaut $1.0$) : Modificateur lié à la longueur du canon ou à la puissance du rail magnétique.
* `critBonus` (int, %) : Bonus de chance de coup critique propre au châssis.

### 3.4. Munition / Projectile (`Ammunition`)
Définit la nature de l'impact. Un même `RangedLauncher` peut charger différents objets `Ammunition` de sa catégorie.

* `ammoCategory` (enum) : Doit correspondre au `compatibleAmmoCategory` du lanceur.
* `damageType` (`DamageType`) : Type de dégât infligé.
* `minDamage` / `maxDamage` (float) : Plage de dégâts de base par projectile.
* `armorPenetration` ($P$, float, $0$–$100$) : Pourcentage du blindage ($RD$ et $A$) ignoré.
* `armorWearMultiplier` (float) : Multiplicateur de dégâts infligés à `currentIntegrity` de l'armure.
* `energyDrainMultiplier` (float) : Multiplicateur de dégâts infligés à `currentEnergy` (élevé pour `ELECTRIC`).
* `accuracyMod` (int, %) : Modificateur de précision propre à la munition (ex. balle guidée $+10\%$, chevrotine $-5\%$).
* `rangeMod` (int) : Modificateur appliqué à `optimalRange`.
* `critChance` (int, %) : Seuil de base de coup critique.
* `statusEffect` (`StatusEffect` + `applyChance` %) : Effet secondaire éventuel.

### 3.5. Arme de Corps à Corps (`MeleeWeapon`)
Exploite directement la synergie entre le Corps et les Servomoteurs de l'armure.

* `handlingMod` (int, %) : Bonus/malus appliqué à `meleeSkill`.
* `damageType` (`DamageType`) : Ex. `KINETIC` (marteau), `PLASMA` (lame plasma), `ELECTRIC` (matraque arc).
* `minDamage` / `maxDamage` (float) : Dégâts de base.
* `strengthScaling` (float) : Multiplicateur de la Force totale (Corps + Servomoteurs) ajouté aux dégâts.
* `armorPenetration` ($P$, float, $0$–$100$) : Pourcentage d'armure ignoré.
* `armorWearMultiplier` (float) : Efficacité à briser le blindage.
* `parryBonus` (int, %) : Bonus défensif appliqué uniquement contre les attaques de mêlée.
* `apCost` (int) : Coût en PA par frappe.
* `energyCostPerSwing` (float) : Optionnel, puise dans la batterie de l'armure pour alimenter une lame énergétique.

---

## 4. Pipeline de Résolution de Combat (Algorithme)

L'IA doit implémenter la résolution d'une attaque selon les 5 étapes séquentielles suivantes.

### Étape 1 : État des Servomoteurs et Statistiques Effectives
Avant le calcul, évaluer si l'armure est alimentée (`isPowered = currentEnergy > 0 && !isEmpDisabled`).

* **Si alimentée :**
  $$\text{Force}_{\text{eff}} = \text{baseStrength} + \text{servoStrengthBonus}$$
  $$\text{Esquive}_{\text{eff}} = \text{baseDodge} + \text{servoDodgeBonus}$$
* **Si non alimentée (panne ou IEM) :**
  $$\text{Force}_{\text{eff}} = \text{baseStrength}$$
  $$\text{Esquive}_{\text{eff}} = \max(0, \text{baseDodge} - \text{unpoweredPenalty})$$

### Étape 2 : Jet de Touche (d100 unique)
Calculer le seuil de réussite $S_{\text{touche}}$ (borné entre $5\%$ et $95\%$ pour conserver de l'incertitude).

* **Pour un tir (à distance $d$) :**
  $$M_{\text{portée}} = \max(0, d - (\text{optimalRange} + \text{ammo.rangeMod})) \times \text{rangeFalloffPerTile}$$
  $$S_{\text{touche}} = \text{clamp}\left(\text{rangedSkill} + \text{launcher.accuracyMod} + \text{ammo.accuracyMod} - \text{Esquive}_{\text{cible}} - M_{\text{portée}} - M_{\text{couvert}}, 5, 95\right)$$

* **Pour le corps à corps :**
  $$S_{\text{touche}} = \text{clamp}\left(\text{meleeSkill} + \text{weapon.handlingMod} - \text{Esquive}_{\text{cible}} - \text{Parade}_{\text{cible}}, 5, 95\right)$$

**Lancer $R \in [1, 100]$ :**
* Si $R > S_{\text{touche}}$ : **Raté** (Fin de l'attaque pour ce projectile). Si $R \ge 96$ : **Échec critique** (ex. enrayement, surchauffe).
* Si $R \le S_{\text{touche}}$ : **Touché**.
* Si $R \le \text{Seuil}_{\text{crit}}$ (avec $\text{Seuil}_{\text{crit}} = \text{ammo.critChance} + \text{launcher.critBonus}$) : **Coup Critique** (multiplicateur de dégâts $M_{\text{crit}} = 1.5$ et bonus de pénétration $+25\%$).

### Étape 3 : Calcul des Dégâts Bruts ($D_{\text{brut}}$)
* **Tir :**
  $$D_{\text{brut}} = \text{Random}(\text{ammo.minDamage}, \text{ammo.maxDamage}) \times \text{launcher.damageMultiplier} \times M_{\text{crit}}$$
* **Corps à corps :**
  $$D_{\text{brut}} = \left(\text{Random}(\text{weapon.minDamage}, \text{weapon.maxDamage}) + \text{Force}_{\text{eff}} \times \text{weapon.strengthScaling}\right) \times M_{\text{crit}}$$

### Étape 4 : Filtrage par l'Armure Assistée
L'efficacité du blindage dépend de son ratio d'intégrité actuel $F_{\text{int}} = \frac{\text{currentIntegrity}}{\text{maxIntegrity}}$ et de la pénétration d'armure effective $P_{\text{eff}} = \min(100, P + P_{\text{crit}})$.

1. **Calcul de la Réduction Fixe et de l'Absorption effectives :**
   $$RD_{\text{eff}} = RD \times F_{\text{int}} \times \left(1 - \frac{P_{\text{eff}}}{100}\right)$$
   $$A_{\text{eff}} = A \times F_{\text{int}} \times \left(1 - \frac{P_{\text{eff}}}{100}\right)$$
2. **Dégâts après Réduction Fixe :**
   $$D_1 = \max(0, D_{\text{brut}} - RD_{\text{eff}})$$
3. **Dégâts finaux aux PV (après Absorption et Résistance de Type $R_{\text{type}}$) :**
   $$D_{\text{PV}} = D_1 \times \left(1 - \frac{A_{\text{eff}}}{100}\right) \times \left(1 - \frac{R_{\text{type}}}{100}\right)$$

*(Note : Si $D_{\text{brut}} > 0$ et que le coup touche, on peut optionnellement garantir un minimum de $1$ dégât résiduel pour les armes énergétiques ou d'antimatière).*

### Étape 5 : Dégradation de l'Armure, Énergie et Statuts
Même si $D_{\text{PV}}$ est faible, l'armure encaisse le choc :

1. **Usure d'intégrité :**
   $$D_{\text{intégrité}} = D_{\text{brut}} \times \text{armorWearMultiplier}$$
   $$\text{currentIntegrity} = \max(0, \text{currentIntegrity} - D_{\text{intégrité}})$$
2. **Drain d'énergie (spécialement pour `ELECTRIC` / `FIRE`) :**
   $$D_{\text{énergie}} = D_{\text{brut}} \times \text{energyDrainMultiplier}$$
   $$\text{currentEnergy} = \max(0, \text{currentEnergy} - D_{\text{énergie}})$$
3. **Application de statut :**
   Si l'attaque possède un `statusEffect`, effectuer un jet de d100 contre $\text{applyChance} - \text{target.statusResistances}[effect]$.

---

## 5. Exemple de Structure de Données (JSON)

Cet exemple illustre comment un même fusil peut utiliser deux munitions radicalement différentes.

```json
{
  "launcher": {
    "id": "rifle_mk4_gauss",
    "name": "Fusil Gauss MK-IV",
    "compatibleAmmoCategory": "BALLISTIC_RIFLE",
    "accuracyMod": 5,
    "optimalRange": 12,
    "maxRange": 24,
    "rangeFalloffPerTile": 4.0,
    "burstCount": 3,
    "apCost": 2,
    "magazineSize": 18,
    "reloadApCost": 1,
    "damageMultiplier": 1.15,
    "critBonus": 3
  },
  "ammunitions": [
    {
      "id": "ammo_tungsten_ap",
      "name": "Fléchette Tungstène Perforante",
      "ammoCategory": "BALLISTIC_RIFLE",
      "damageType": "KINETIC",
      "minDamage": 14,
      "maxDamage": 20,
      "armorPenetration": 45,
      "armorWearMultiplier": 0.4,
      "energyDrainMultiplier": 0.0,
      "accuracyMod": 0,
      "rangeMod": 2,
      "critChance": 8,
      "statusEffect": null
    },
    {
      "id": "ammo_arc_slug",
      "name": "Cartouche à Condensateur IEM",
      "ammoCategory": "BALLISTIC_RIFLE",
      "damageType": "ELECTRIC",
      "minDamage": 6,
      "maxDamage": 10,
      "armorPenetration": 10,
      "armorWearMultiplier": 0.1,
      "energyDrainMultiplier": 2.5,
      "accuracyMod": -5,
      "rangeMod": -3,
      "critChance": 5,
      "statusEffect": { "type": "SERVO_LOCK", "applyChance": 40 }
    }
  ]
}
```

---

## 6. Directives d'Implémentation pour l'IA

* **Découplage total** : Ne jamais coder en dur les interactions dans les classes d'entités. Créer un service sans état (`CombatResolver.ResolveAttack(attacker, defender, weapon, ammo, distance, cover)`) qui retourne un objet structuré `CombatResult` (contenant le jet de d100, les seuils calculés, les dégâts PV, l'usure d'armure, le drain d'énergie et les statuts déclenchés) pour faciliter le débogage et l'affichage dans l'UI.
* **Prévisualisation UI** : Exposer une méthode `CombatResolver.GetHitPreview(...)` qui réutilise exactement la logique des Étapes 1 et 2 pour afficher au joueur son % de chance de toucher et sa plage de dégâts estimée avant de valider son tir.
* **Évolutivité** : Utiliser des `Dictionary` / `Map` pour les résistances par `DamageType` afin de pouvoir ajouter de nouveaux types de dégâts ultérieurement sans modifier les formules de l'Étape 4.