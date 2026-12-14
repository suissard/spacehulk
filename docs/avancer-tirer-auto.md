# Tir automatique en avançant (armes lourdes à munitions)

Ce document spécifie la règle de tir automatique en déplacement introduite sur `feat/avancer-tirer-auto`, le retrait du bouton manuel **« Avancer et tirer »**, et les garanties de déterminisme et de visibilité associées.

---

## 1. Règle générale

Lorsqu'un Ferrailleur équipé d'une **arme directe à munitions limitées** (`mode === 'DIRECT'` et `ammo !== null`) effectue un **déplacement vers l'avant ou en diagonale avant** (`FWD`, `DIAG_L`, `DIAG_R`), il déclenche **automatiquement un tir** dès qu'un ennemi est en ligne de vue.

### Conditions d'activation
Le tir automatique ne part que si **toutes** les conditions suivantes sont réunies au moment du pas :
1. Le pas exécuté est vers l'avant ou en diagonale avant (`FWD`, `DIAG_L` ou `DIAG_R`) via `MOVE_SALVAGER` ou `MOVE_TO_TILE`.
2. L'arme à distance du Ferrailleur est éligible (`isAutoMoveFireWeapon(weapon)` dans `src/game/weapons.ts`).
3. L'arme n'est **pas enrayée / en surchauffe** (`!salvager.jammed`) et dispose d'au moins **1 munition** (`salvager.ammo > 0`).
4. Aucun placement de Sporulés révélés n'est en attente (`!state.placement`), la partie n'est pas terminée (`state.phase !== 'GAMEOVER'`), et le Ferrailleur ne se trouve pas en transit sur la case d'un allié (`!canSalvagerCrossAlly(...)`).
5. Au moins un Sporulé vivant se trouve dans l'arc frontal 90° et dans la ligne de vue / portée effective de l'arme (`selectAutoMoveTarget` dans `src/game/combat.ts`).

### Cas qui ne déclenchent jamais le tir automatique
- **Recul** (`BACK`, `BACK_L`, `BACK_R`) et **échelle** (`LADDER`).
- **Pivot sur place** (`TURN_SALVAGER`) sans changement de case.
- **Déplacement sans ennemi visible** (couloir vide, cible hors arc frontal, cloison, sas fermé ou écran opaque).
- **Arme à sec** (`ammo <= 0`) ou **enrayée** (`jammed === true`) : aucun tir ne part, mais **le déplacement reste autorisé et n'est jamais bloqué**.

---

## 2. Sémantique de « gratis » en PA vs coût en munitions et précision

Le tir automatique est **gratuit en Points d'Action** mais **pas sans contrepartie** :

| Ressource / paramètre | Effet du tir automatique | Justification |
| :--- | :--- | :--- |
| **Points d'Action (PA / PC)** | **0 PA supplémentaire** (le déplacement coûte exactement `1 PA` par pas avant/diagonale, comme avant). | Supprime la taxe d'ergonomie et la redondance du bouton manuel `SHOOT_AND_MOVE`. |
| **Munitions** | **-1 munition** consommée via `fireRiveterAt`. | Les armes lourdes gèrent une réserve finie (et l'Autocanon après rechargement conserve son risque d'explosion sur double échec critique). |
| **Précision** | **`accuracyMultiplier = 0.5`** (`RULES.moveAndShoot.accuracyMultiplier`, soit précision divisée par deux avant écrêtage `[5, 95]`). | Un tir en marchant reste nettement moins précis qu'un tir posé à l'arrêt (`1 PA`, précision `×1.0`, éligible au Tir Soutenu `+10 %`). Conserver `0.5` évite de rendre le tir statique obsolète. |
| **Tir Soutenu** | **Rompu** par le déplacement (`payAction` réinitialise `sustainedTarget` sur tout mouvement). | Le Ferrailleur ne peut pas cumuler bonus de Tir Soutenu et gratuité en PA en avançant. |
| **Postures & règles d'arme** | Respecte le bruit, le couvert (`computeCover`), la portée, la surchauffe (`ANY_DOUBLE` sur Plasma) et la physique d'impact. | Le tir réutilise intégralement `fireRiveterAt` dans `src/game/combat.ts`. |

> **Note d'équilibrage sur la précision (`0.5`)** : le choix `RULES.moveAndShoot.accuracyMultiplier = 0.5` du `SHOOT_AND_MOVE` historique a été volontairement conservé sans modification unilatérale.

---

## 3. Limitation : au plus un tir par action de déplacement

**Un déplacement (même multi-cases via `MOVE_TO_TILE`) ne déclenche au maximum qu'un seul tir automatique**, et ce au **premier pas** (`FWD` / `DIAG_L` / `DIAG_R`) où un ennemi est visible :

- Sur un déplacement de 3 cases sous ligne de vue ennemie (`(4,8) → (7,8)`), le tir part dès le premier pas `(5,8)` et la boucle de `salvagerMoveToTile` (`src/game/engine.ts`) verrouille `hasAutoFired = true`. Les pas suivants `(6,8)` et `(7,8)` n'émettent aucun tir supplémentaire.
- Si aucun ennemi n'est visible au pas 1 mais qu'un ennemi devient visible au pas 2 (par exemple après ouverture de sas ou contournement d'angle), le tir se déclenche au pas 2, et pas au pas 3.
- Sans cette borne, un déplacement de 3 cases viderait 3 munitions et multiplierait les salves gratuites par 3 ; la limite garantit une avance tactique prudente et prévisible.

---

## 4. Choix déterministe de la cible

Parmi les Sporulés vivants visibles au moment du pas (`selectAutoMoveTarget` dans `src/game/combat.ts`), la cible est choisie de manière **100 % déterministe** (aucun `Math.random`) selon l'ordre lexicographique suivant :

1. **Plus proche** : distance de Chebyshev croissante (`chebyshev(salvager.x, salvager.y, target.x, target.y)`), cohérente avec le calcul de portée et de précision d100.
2. **À distance égale, meilleure chance de toucher** : `hitThreshold` décroissant calculé via `buildD100TargetPreview(..., { board: state, accuracyMultiplier: 0.5 })` (intègre le couvert, l'esquive de la cible et la perte de portée).
3. **À distance et chance de toucher égales, le plus blessé** : ratio de PV restants (`hp / maxHp`) croissant, puis PV absolus (`hp`) croissants.
4. **Repli déterministe** : ordre lexicographique de `target.id`.

---

## 5. Armes concernées et armes exclues

La fonction `isAutoMoveFireWeapon(weapon)` (`src/game/weapons.ts`) retient exactement les armes vérifiant **`mode === 'DIRECT' && ammo !== null`** :

### Armes concernées (tir automatique actif)
| Identifiant | Arme | Munitions | Remarque |
| :--- | :--- | :---: | :--- |
| `ROTARY_AUTOCANNON` | Autocanon Rotatif | `10` (+1 recharge de `10`) | Arme lourde de base de Gordo ; risque d'explosion après recharge conservé. |
| `HELIO_PLASMA` | Torche Plasma Héliaque | `8` (non rechargeable) | Surchauffe possible sur double (`ANY_DOUBLE`). |
| `SWARM_MISSILES` | Nuée de Micro-Missiles « Frelon » | `4` (non rechargeable) | `BLAST` autour de la cible conservé. |
| `MAG_RAIL` | Fusil Magnétique « Aiguillon » | `6` (non rechargeable) | `PIERCE` conservé. |
| `GRAVITY_LANCE` | Lance à Singularité | `3` (non rechargeable) | `ANTI_ALPHA` conservé. |

### Armes exclues
- **Armes à munitions illimitées (`ammo === null`)** : `HEAVY_RIVETER`, `PULSE_CARBINE`, `ARC_PROJECTOR`, `CRYO_FLECHETTE`, `COHERENT_BEAM`, `SONIC_CANNON` — elles ne bénéficient pas du tir automatique en avançant.
- **Armes de zone (`mode === 'AREA'`, bien qu'ayant `ammo !== null`)** : `TORCH_PURGER` (`ammo: 6`) et `THERMAL_LANCE` (`ammo: 4`). Elles ciblent une **section entière** (jamais un ennemi isolé), interdisent de viser sa propre section (`checkTorchTarget`), embrasent le terrain (feu persistant et tir ami), et sont vitales pour purger les secteurs des missions `PURGE_ROOM`. Les déclencher automatiquement en marchant détruirait la réserve de purge et exposerait l'escouade aux flammes ; l'action historique `SHOOT_AND_MOVE` les excluait déjà (`isAreaWeapon`).

---

## 6. Interface, aperçu de déplacement et compatibilité moteur

- **Interface** : le bouton `shoot-and-move` (« Avance & Tir ») est retiré de `getVisibleControlIds` (`src/utils/uxHelpers.ts`), de `MobileControls.tsx`, d'`actionVariants.ts` et du Codex (`CodexPage.tsx`).
- **Fiches d'arme** : `equipmentStats.ts`, `squad.ts`, `weapons.ts`, `UnitDetailSheet.tsx` et `encyclopediaModel.ts` signalent explicitement les armes lourdes sujettes au tir automatique (`Lourde · Tir auto`).
- **Aperçu avant déplacement** : `planSalvagerMove` et `computeSalvagerReachableTiles` (`src/game/movePreview.ts`) simulent le trajet sans toucher au PRNG et exposent `autoShot` (`from`, `targetId`, `targetPos`, `targetName`, `hitThreshold`, `weaponShortName`) ainsi que `triggersAutoShot`. `drawBoard.ts` trace la ligne de visée ambrée, le réticule sur la cible et le badge `🎯` ; `Board.tsx` l'annonce dans le bandeau de prévisualisation.
- **Retour au moment du tir** : traceur `LASER` + `RADAR_PING` sur la cible + journal de mission `… (Tir auto — <Arme>)` + toast non bloquant (sans modale).
- **Compatibilité moteur (`SHOOT_AND_MOVE`)** : le type d'action `SHOOT_AND_MOVE` et `salvagerShootAndMove` restent présents dans `src/game/actions.ts`, `src/game/types.ts` et `src/game/engine.ts` pour la compatibilité des sauvegardes et tests existants, sans être exposés au joueur.
