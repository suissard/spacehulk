# Conception — Suite du système de combat tactique d100

Ce document tranche l'architecture et les règles des trois mécaniques complémentaires du modèle **d100** de **Terra Nullius — Salvage Tactique · 2300** avant toute implémentation :

1. **Moteur de statuts multi-tours** (`BLEED`, `BURN`, `SEVERE_BURN`, `STUN`, `SERVO_LOCK`, `KNOCKBACK`, `ANNIHILATION`)
2. **Couvert automatique dérivé du plateau** (`NONE`, `PARTIAL`, `FULL`)
3. **Recharge d'énergie des armures assistées** (analyse comparative de 3 candidats et décision retenue)

Contraintes transverses :
- **Chemin D6 strictement inchangé** (`combatModel === 'd6'` ou absent : aucune lecture ni mutation de `d100`, aucun tick, aucun couvert, aucune recharge).
- **Déterminisme absolu** : aucun appel à `Math.random`, aucun tirage aléatoire caché lors des ticks périodiques.
- **Performance** : coût négligeable afin de conserver le ratio temps d100 / D6 ≤ 1,5×.

---

## A. Moteur de statuts

### A.1 Décisions d'architecture et de rythme

1. **Moment du tick : début de tour du porteur**
   - **Ferrailleurs** : exécuté dans `beginSalvagerTurnCore` (`src/game/ai.ts`) juste après le calcul du drain d'énergie (`turn > 1`) et avant l'attribution des PA ou la révélation d'Échos.
   - **Sporulés** : exécuté dans `initAiTurn` (`src/game/ai.ts`) une seule fois par tour avant la constitution de `sporedQueue`. Ce choix évite tout double tick lorsqu'un Sporulé encombré est reporté en fin de file (`deferredIds`).
   - *Justification* : un statut appliqué pendant le tour du joueur (ex. `BURN`, `SEVERE_BURN`, `STUN` ou `SERVO_LOCK`) produit son effet dès la phase suivante de la cible, sans attendre un tour complet supplémentaire ; réciproquement, un `BLEED` infligé en phase Sporulée sanctionne le Ferrailleur au début de son tour suivant.
2. **Déterminisme des ticks**
   - Aucun dé n'est lancé lors d'un tick : l'aléatoire est entièrement consommé au moment du jet d'application (Étape 5 de `resolveAttack`, déjà implémentée dans `src/game/d100/resolver.ts`).
   - Les dégâts périodiques sont déterministes et modulés par les résistances élémentaires de l'armure/carapace (`armor.typeResistances`). Ils contournent la Réduction Fixe (`RD`) et l'Absorption (`A`), car une brûlure interne ou une hémorragie agit déjà sous le blindage.
3. **Mortalité par tick**
   - **Oui**, un tick de dégâts périodiques (`hp <= 0`) achève immédiatement l'unité :
     - Côté Sporulé : incrémente `kills`, émet `ENEMY_DOWN`, libère la case, journalise et déclenche `evaluateEndConditions(next, { type: 'KILL' })`. Si la partie bascule en `GAMEOVER` avant le début de la file IA, la phase Sporulée s'interrompt proprement.
     - Côté Ferrailleur : appelle `killSalvager` (lâche la Boîte Noire B-09 le cas échéant, émet `SALVAGER_DOWN`, vérifie `GAMEOVER`).
4. **Règle de cumul**
   - **Empilement borné (`STACK`, max `2`)** pour `BURN` : cumuler deux tirs augmente la pression (`×2` dégâts/tour) tout en plafonnant à `2` cumuls pour éviter toute dérive exponentielle en rafale (`burstCount = 3..4`). Chaque nouvelle application rafraîchit la durée au maximum.
   - **Rafraîchissement (`REFRESH`, max `1`)** pour `BLEED`, `SEVERE_BURN`, `STUN`, `SERVO_LOCK` et `ANNIHILATION` : prolonge la durée sans empiler l'effet (évite la surmortalité par saignement cumulé sur les contrats longs, tout blocage permanent de PA par `STUN` ou cumul explosif de `SEVERE_BURN`).
   - **Hiérarchie thermique** : `SEVERE_BURN` remplace un `BURN` actif (pas de double brûlure simultanée) ; recevoir `BURN` alors que `SEVERE_BURN` est déjà actif rafraîchit `SEVERE_BURN` sans le rétrograder.
   - **Effet instantané (`INSTANT`)** pour `KNOCKBACK` : résolu immédiatement à l'impact, non stocké dans `statuses`.

### A.2 Table de référence des statuts

| Statut | Effet par tick / immédiat | Durée (tours) | Cumul | Résistance à l'application | Modulation du tick | Contre-mesures & remarques |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| **`BLEED`** (Saignement) | **`2` PV / tour** | `2` | Rafraîchissement (`max 1`) | `body.statusResistances.BLEED` (Ferrailleurs `10–15%`, Souche `40%`, Mère `50%`) | Atténué si `typeResistances.KINETIC > 0` : `× max(0, 1 - max(0, R_KINETIC)/100)` (les vulnérabilités ne doublent pas le saignement) | Blindage `HEAVY` (`-20%`), `SUPER_HEAVY` (`-30%`), résistance biologique. |
| **`BURN`** (Brûlure) | **`4` PV / tour / cumul** | `2` | Empilement jusqu'à **`2`** (max `8` PV/tour) | `body.statusResistances.BURN` (Ferrailleurs `10–15%`, Mère `100%`) | Modulé par `typeResistances.FIRE` : `× max(0, 1 - R_FIRE/100)` (ex. Sporulé `-15%` → `4,6` PV) | Armures résistantes au feu (`HEAVY` `-25%`, `SUPER_HEAVY` `-35%`), immunité `FIRE: 100` (Mycète-Mère). |
| **`SEVERE_BURN`** (Brûlure grave) | **`6` PV / tour** + **`4` usure d'intégrité / tour** | `2` | Rafraîchissement (`max 1`), remplace `BURN` | `body.statusResistances.SEVERE_BURN` (Mère `100%`) | PV modulés par `typeResistances.FIRE` ; usure d'intégrité fixe (`4`) | Surclasse `BURN`. Armures ignifugées ou immunité feu. |
| **`STUN`** (Étourdissement) | **`-2` PA** au début du tour du porteur (plancher **`1` PA** garanti) | `1` | Rafraîchissement (`max 1`) | `body.statusResistances.STUN` (Ferrailleurs `15–25%`, Souche `50%`, Mère `80%`) | Aucune (0 dégât PV) | Plancher à `1` PA : empêche le « tour blanc » complet tout en privant la cible d'actions. |
| **`SERVO_LOCK`** (Verrouillage servo) | Maintient **`empDisabled = true`** pour tout le tour du porteur | `1` | Rafraîchissement (`max 1`) | `body.statusResistances.SERVO_LOCK` (Verdure `100%` — immunisée) | Aucune (0 dégât PV) | Sans effet sur les armures sans servomoteurs (`LIGHT`, `maxEnergy === 0`). Bloque la recharge batterie durant le tour. |
| **`KNOCKBACK`** (Recul) | **Instantané** : repousse d'1 case à l'opposé de l'attaquant ; si bloqué, **`2` PV** de choc | `0` (instantané) | Instantané | `body.statusResistances.KNOCKBACK` | Choc filtré par `max(0, R_KINETIC)` si bloqué | Coordonné avec la propriété `REPEL` du Canon Sonique pour éviter un double recul sur le même tir. |
| **`ANNIHILATION`** (Annihilation) | **`3` usure d'intégrité / tour** + **bloque tout soin/régénération** (`isHealingBlocked`) | `3` | Rafraîchissement (`max 1`) | `body.statusResistances.ANNIHILATION` | Usure fixe sur le blindage | Contrôle l'intégrité restante sur les cibles blindées (armures / Souches / Mycète-Mère). Note : aucun soin actif n'existant encore en mission, le verrou anti-soin est exposé comme prédicat pur pour les évolutions futures. |

### A.3 Impact attendu sur l'équilibre
- **Côté Verdure** : les armes fongiques (`fungal_claws` 20 %, `fungal_creeper_claws` 15 %, `fungal_thorn_spurs` 30 %, `fungal_scythes` 40 %) appliquent désormais réellement `BLEED` aux Ferrailleurs survivants d'une mêlée (`2` PV/tour sur 2 tours). Cela rend l'enchaînement des assauts ennemis plus punitif pour les armures légères/moyennes.
- **Côté Ferrailleurs** : `BURN` (`TORCH_PURGER` 55 %, `COHERENT_BEAM` 30 %, `SWARM_MISSILES` 40 %), `SEVERE_BURN` (`HELIO_PLASMA` 35 %, `PLASMA_CUTTER` 25 %, `THERMAL_LANCE` 60 %), `STUN` (`PNEUMATIC_RAM` 35 %, `CEM_PIKE` 40 %, `CEM_SURGE` 70 %) et `BLEED` (`DUAL_SHEARS` 35 %, `BREACH_SAW` 30 %) deviennent effectifs, aidant notamment face aux Souches Noueuses (`65` PV) et dans les contrats `PURGE_ROOM`.
- **Équilibre net estimé** : variation modérée (`-2` à `+2` points), à mesurer exactement à l'Étape 4.

---

## B. Couvert automatique

### B.1 Source unique et contrat géométrique

Une unique fonction pure `computeCover(board, from, to, options?)` dans `src/game/d100/cover.ts` calcule le couvert pour **l'aperçu UI** (`buildD100TargetPreview` → `getHitPreview`) **et** pour **la résolution** (`fireRiveterAtD100` et `resolveWeaponSpecialD100` pour `PIERCE`). Aucune seconde implémentation n'est autorisée.

Paliers retenus (`COVER_PENALTIES`, ajustés après mesure sur `corpus-v1`) :
- **`NONE` (`0` point)** : tir à découvert, cible à bout portant (`distance <= 1`), couloir rectiligne d'1 case de large (y compris devant un carrefour en T, sans paroi saillante), ou **tir de zone**.
- **`PARTIAL` (`5` points de malus sur $S_{\text{touche}}$)** : couvert léger / angle / embrasure / porte latérale fermée.
- **`FULL` (`12` points de malus sur $S_{\text{touche}}$)** : couvert lourd / double angle / chicane / obstacle direct sur la ligne de tir.

### B.2 Règle dérivée du plateau

1. **Tirs de zone (`options.isArea === true`)** :
   - Renvoie toujours `{ level: 'NONE', penalty: 0, reason: null }`.
   - S'applique à : `TORCH_PURGER`, `THERMAL_LANCE`, `CEM_SURGE` / `CEM_SURGE_SECTION`, `BLAST` (Micro-Missiles), `CHAIN` (Projecteur à Arc), et à l'explosion de l'Autocanon.
   - *Justification* : le souffle thermique, l'onde explosive et l'arc électrique contournent les embrasures et les angles.
2. **Contact immédiat (`max(|dx|, |dy|) <= 1`)** :
   - Toujours `NONE` (`0` pt) : à 1 case ou en mêlée, aucun couvert de terrain ne s'interpose.
3. **Rayon géométrique (DDA rationnelle identique à `hasLineOfSight`)** :
   - Un obstacle de plateau est une cloison (`grid[y][x] === 0`), une case hors bornes, une Barrière CEM (`barrierTiles`) ou un sas fermé (`isDoorClosedBetween`).
   - **Obstruction directe** : si le rayon traverse directement une case ou un sas fermé (hors cas normal de LdV déjà vérifiée), renvoie `FULL` (`12`).
   - **Tir oblique (`|dx| > 0 && |dy| > 0`)** :
     - À chaque pas diagonal exact par un coin de grille, tout côté obstrué parmi les deux cases latérales (cloison ou sas fermé) est enregistré dans l'ensemble dédoublonné des obstacles rasés.
     - On ajoute au même ensemble les deux faces de la cible orientées vers le tireur : `(to.x - sx, to.y)` et `(to.x, to.y - sy)` si elles sont obstruées (par une case opaque ou un sas fermé entre la cible et cette case).
     - Résultat : `0` obstacle → `NONE` (`0`), `1` obstacle → `PARTIAL` (`5`, libellé `'Porte fermée'` ou `'Angle'`), `≥ 2` obstacles distincts → `FULL` (`12`, libellé `'Couvert lourd'`).
   - **Tir axial (`dx === 0 || dy === 0`)** :
     - Pour chaque case parcourue après la case du tireur (`intermediate` + `to`), on inspecte les deux cases latérales perpendiculaires `A` et `B` (incluant un éventuel sas fermé sur l'arête latérale).
     - Si `A` et `B` sont toutes deux obstruées au même pas, il s'agit des deux parois symétriques d'un couloir d'1 case de large : pas de couvert ajouté.
     - Si un seul côté est obstrué, une cloison ne compte que si le côté correspondant était dégagé à la case précédente (pilier ou angle saillant, évitant les faux positifs aux carrefours en T), tandis qu'un sas fermé latéral compte toujours.
     - Résultat : `0` côté asymétrique → `NONE` (`0`), un seul côté → `PARTIAL` (`5`, libellé `'Porte fermée'` ou `'Paroi adjacente'`), les deux côtés opposés sur des cases distinctes (chicane) → `FULL` (`12`, libellé `'Couvert lourd'`).

### B.3 Impact attendu sur l'équilibre
- Seuls les Ferrailleurs effectuent des tirs à distance (la Verdure combat uniquement au corps à corps).
- L'exclusion explicite des couloirs symétriques d'1 case et des carrefours en T évite de pénaliser artificiellement les tirs droits de coursive. Le malus ne s'applique qu'aux véritables angles de baie, sorties de sas et piliers saillants (`-5` pts le plus souvent, `-12` pts en double angle).
- Impact estimé : baisse modérée de `1` à `3` points du taux de victoire si aucune compensation n'est nécessaire ; à mesurer sur `corpus-v1`.

---

## C. Recharge d'énergie

### C.1 Analyse des 3 mécanismes candidats

| Critère | Candidat 1 : Régénération passive hors tir | Candidat 2 : Action tactique « Recharge batterie » (2 PA) — **RETENU** | Candidat 3 : Cellules ramassables sur le plateau |
| :--- | :--- | :--- | :--- |
| **Principe** | `+15` ÉN en début de tour si le Ferrailleur n'a effectué aucune attaque le tour précédent. | Nouvelle action dédiée `RECHARGE_ENERGY` coûtant **`2` PA** : restaure **`+40 %` de `maxEnergy`** (`+40` sur `MEDIUM`, `+56` sur `HEAVY`, `+72` sur `SUPER_HEAVY`), plafonné à `maxEnergy`. | Placement de `2` à `3` cellules d'énergie au sol par contrat ; marcher dessus restaure `+50 %` d'énergie. |
| **Coût & Rythme** | Coût nul en PA. Permet de camper en État d'Alerte ou de se déplacer gratuitement tout en rechargeant. | Coût fort : **50 % des PA d'un tour** (`2/4` PA), brise `overwatch`, `guard` et `sustainedTarget`. Peut être payé en PC en réaction. | Dépend de la géométrie de la carte (`1–3` PA de détour). |
| **Effet sur le jeu** | Mécanique invisible et automatique, sans choix tactique explicite du joueur. | Crée un **vrai dilemme** : sacrifier une salve / une posture défensive ce tour pour rétablir les servomoteurs avant l'assaut suivant. | Ajoute un objectif secondaire concurrent de la Boîte Noire B-09 et de la lisibilité plateau. |
| **Risque d'exploitation (spam)** | **Élevé** : dans les contrats `SURVIVE_TURNS` ou face à un sas fermé, l'escouade recharge passivement à 100 % sans pénalité. | **Nul** : dépenser `2` PA pour gagner de l'énergie alors qu'elle suffit déjà est strictement sous-optimal (refusé de plus quand `energy >= maxEnergy`). | **Moyen** : collecte triviale en début de mission sur cartes ouvertes, inutile sur cartes à couloirs étroits. |
| **Interaction attaques IEM (`empDisabled`)** | Neutralise en partie la pression de batterie sur les tours calmes. | **Préserve 100 % l'intérêt des attaques IEM** : `RECHARGE_ENERGY` est **interdite pendant un verrouillage `SERVO_LOCK` (`empDisabled === true`)**. Il faut attendre l'expiration du court-circuit avant de recharger. | Contournerait l'usure de batterie si ramassée après coup, mais dépend trop de la carte. |
| **Impact estimé sur l'équilibre** | `+1` à `+2` pts sur les contrats longs (`BOX_RETRIEVAL`, `PURGE_ROOM`), effet passif difficile à borner. | **`~0` à `+0,5` pt** : le drain passif (`2–6` ÉN/tour) laisse déjà `25–50` tours d'autonomie ; la recharge devient utile surtout après un drain `ELECTRIC` / coups répétés au `PLASMA_CUTTER` ou `CEM_PIKE`, là où l'IEM a justement frappé. | Variance élevée d'une graine à l'autre selon la génération procédurale. |

### C.2 Décision retenue et spécification

**Choix : Candidat 2 — Action tactique `RECHARGE_ENERGY` (`2` PA → `+40 %` `maxEnergy`).**

Règles détaillées :
1. **Disponibilité** : uniquement lorsque `state.combatModel === 'd100'`, sur un Ferrailleur disposant d'une armure à batterie (`maxEnergy > 0`, donc `MEDIUM`, `HEAVY`, `SUPER_HEAVY`, jamais `LIGHT`), avec `energy < maxEnergy` et `!empDisabled`.
2. **Coût et posture** : coûte `2` PA (`2` PC pendant une fenêtre de réaction `CP`) ; clôt l'activation du Ferrailleur précédent comme toute action d'activation, et rompt `overwatch`, `guard` et `sustainedTarget`.
3. **Effet et plafonnement** :
   - Gain = `min(maxEnergy - energy, ceil(maxEnergy * 0.4))`.
   - Met à jour `d100.energy` (plafonné à `maxEnergy`).
   - Une armure tombée à `energy === 0` (`isPowered === false`) qui est rechargée à `energy > 0` (et `!empDisabled`) redevient immédiatement `isPowered === true` dans `computeEffectiveStats`, restaurant `servoStrengthBonus`, `servoDodgeBonus` et supprimant `unpoweredPenalty`.
4. **Interaction avec `empDisabled` et `energyDrainPerTurn`** :
   - Si `empDisabled === true` (`SERVO_LOCK` actif), `RECHARGE_ENERGY` est refusée avec un message clair (*« Servomoteurs verrouillés par IEM — recharge impossible ce tour. »*).
   - Le drain passif `energyDrainPerTurn` continue de s'appliquer normalement en début de tour suivant (`turn > 1`).
5. **Visibilité UI** :
   - Le bouton `🔋 Batterie` n'apparaît dans `MobileControls` (via `getVisibleControlIds`) **que** lorsque `combatModel === 'd100'` et que l'action est effectivement légale (`energy < maxEnergy`, `maxEnergy > 0`, `!empDisabled`, `PA >= 2`), évitant toute surcharge en D6 et à pleine charge.
