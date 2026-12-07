# Conception — Jauge de bruit, vivier de créatures et IA Alpha

Document de conception des axes 3 et 4 sur `feat/bruit-vivier-ia` (Terra Nullius — Salvage Tactique · 2300).

---

## 1. Axe 3 — Ressource de bruit et jauge HUD

### 1.1. Modèle de bruit global (`noise`)

Le bruit est une grandeur scalaire globale de mission `GameState.noise` bornée dans l'intervalle fermé **$[0, 100]$** (`NOISE_MIN = 0`, `NOISE_MAX = 100`), initialisée à **`0`** au lancement d'un contrat (`START_MISSION`).

- **Invariants** :
  - Jamais négatif, jamais `NaN`, jamais infini (`clamp(Math.round(value), 0, 100)`).
  - Tout ajout ou décroissance passe par des fonctions pures déterministes dans `src/game/noise.ts` (aucun appel à `Math.random()`).

### 1.2. Sources d'émission et ordres de grandeur

| Action | Source moteur | Bruit émis | Justification |
| :--- | :--- | ---: | :--- |
| Pas de déplacement | `salvagerMove`, `salvagerMoveToTile`, `salvagerShootAndMove` | `+1` / pas (`+2` en armure `HEAVY` / `SUPER_HEAVY`) | Cliquetis d'exosquelette et bottes magnétiques |
| Course (trajet $\ge 3$ pas) | `salvagerMoveToTile` ($\ge 3$ pas) | `+2` bonus de course | Martèlement soutenu dans les coursives métalliques |
| Ouverture / fermeture manuelle de sas | `salvagerToggleDoor` | `+2` | Vérin pneumatique léger |
| Soudure de sas | `salvagerWeldDoor` | `+10` | Arc de scellement thermique continu |
| Coup au corps-à-corps sur sas | `attackDoor` (sans rupture) | `+6` | Choc métallique sur cloison étanche |
| Sas enfoncé / découpé au CàC | `attackDoor` (rupture) | `+14` (`+10` Scie de Brèche) | Décompression et rupture de structure |
| Sas détruit par une créature (Souche) | `stepAiTurn` (`BREAK_DOOR`) | `+16` | Fracas brutal de vantail arraché |
| Tir direct standard | `fireRiveterAt`, `fireDoorAt` | `+8` | Détonation de rivetier / impulsion standard |
| Tir soutenu / rafale lourde | `ROTARY_AUTOCANNON` | `+14` | Cadence mécanique soutenue |
| Tir de zone thermique | `TORCH_PURGER`, `THERMAL_LANCE` | `+12` | Mise à feu sous pression |
| Tir sonique / salve explosive | `SONIC_CANNON`, `SWARM_MISSILES` | `+18` | Onde acoustique ou micro-ogives |
| Bonus de destruction de sas au tir | `fireDoorAt` (destruction) | `+10` | Effondrement du sas en plus du tir |
| Décharge CEM | `resolveCemSurge` | `+12` (cible) / `+18` (section) | Claquement électromagnétique |
| Explosion catastrophique | `explodeAutocannon` | `+28` | Rupture de culasse en section fermée |

Ordres de grandeur sur un tour d'escouade (5 Ferrailleurs) :
- **Tour discret** (mouvements courts, ouverture manuelle, mise en Alerte) : $+4$ à $+10$ → reste **Calme**.
- **Accrochage standard** (2 tirs, 1 soudure, manœuvres) : $+28$ à $+40$ → bascule en **Bruyant**.
- **Assaut lourd** (Autocanon + Chalumeau + bris de porte + tirs d'Alerte) : $+50$ à $+75$ → atteint **Assourdissant**.

### 1.3. Décroissance temporelle

À la fin de chaque tour complet (`FINISH_TURN` dans `ai.ts`, juste avant l'incrément `turn + 1`), la réverbération s'atténue :

$$\text{noise}_{t+1} = \max\left(0,\ \text{noise}_t - \text{NOISE\_DECAY\_PER\_TURN}\right), \quad \text{avec } \text{NOISE\_DECAY\_PER\_TURN} = 15$$

Ce choix linéaire à 1 paramètre garantit :
- la possibilité de retomber de `Assourdissant` ($\ge 70$) vers `Calme` ($< 30$) en 3 à 4 tours sans tir ni bris de porte ;
- l'accumulation sur 2 à 3 tours de combat intense ;
- une lecture immédiate par le joueur.

### 1.4. Jauge visible dans le HUD

Le composant `Hud` affiche en mission un indicateur dédié (`data-noise-tier`) présentant :
1. le niveau numérique (`0–100`) en chiffres tabulaires (`sh-tabular`) et une barre de remplissage proportionnelle ;
2. l'état qualitatif et son code couleur :
   - **`Calme`** (`0 – 29`) : émeraude (`emerald`) — faible écho acoustique ;
   - **`Bruyant`** (`30 – 69`) : ambre (`amber`) — activité fongique stimulée ;
   - **`Assourdissant`** (`70 – 100`) : rouge/rose (`rose`) — saturation acoustique de la zone ;
3. l'effectif restant du vivier de la carte (`Vivier X/Y`) en info-bulle et compact.

---

## 2. Axe 3 — Vivier de créatures et courbe d'apparition en cloche

### 2.1. Vivier limité par carte (`creaturePool`)

Chaque carte (missions fixes de référence, tutoriels, cartes générées par tronçons ou gabarit de secours) déclare un `creaturePool: CreaturePoolSpec` :
- `total` : effectif total disponible pour les renforts en cours de mission ;
- `remaining` (sur `GameState.creaturePool`) : effectif restant ;
- `counts: Record<string, number>` : répartition exacte par preset fongique (`spored`, `spored_creeper`, `spored_grappler`, `spored_creeper_veiled`, `spored_brute`, et `mycelium_mother` si `myceliumMother === true`).

Règles d'évolution :
- À chaque création d'Écho de renfort (`REINFORCE`), la taille tirée `count` est bornée par `creaturePool.remaining`.
- `creaturePool.remaining` diminue exactement de `count` et `count` unités sont décomptées de `creaturePool.counts` de manière déterministe via `rng` (`rngState`).
- Lorsque `creaturePool.remaining === 0`, **aucune nouvelle apparition ne peut se produire**, quel que soit le niveau de bruit.
- Pour la mise à l'échelle du générateur (et éviter qu'une grande carte n'ait qu'une poignée d'ennemis) :

$$\text{baseTotal} = \text{round}(0.24 \times \text{walkableTiles}) + 2 \times (\text{tier} - 1) + \text{bonusContrat}$$

avec :
- $\text{bonusContrat} = +4$ pour `PURGE_ROOM` / `BOX_RETRIEVAL`, $+\text{round}(0.8 \times \text{winTarget})$ pour `SURVIVE_TURNS` ;
- pour `KILL_COUNT`, plancher garanti à $\max(12, \text{winTarget} + 6)$ afin que l'objectif reste toujours mathématiquement réalisable ;
- tutoriels sans renfort (`reinforcePerTurn === 0`) et arènes de duel (`buildDuelMission`) : vivier à `0`.

Sur une partie standard de palier 1–2 (`50–90` cases marchables), le vivier compte typiquement **13 à 26 créatures** : un joueur bruyant qui enchaîne tirs et brèches l'épuise réellement en **8 à 12 tours**.

### 2.2. Courbe d'apparition en cloche (`computeSpawnProbability`)

La probabilité d'apparition par emplacement de renfort et par tour est une fonction explicite à paramètres réglables (`NOISE_SPAWN_PARAMS`) :

- `peakNoise` ($\mu = 55$) : niveau de bruit où l'attractivité acoustique est maximale ;
- `sigma` ($\sigma = 26$) : largeur de la cloche (dispersion) ;
- `baseRate` ($p_{\text{base}} = 0.15$) : probabilité résiduelle à bruit nul tant que le vivier est plein ;
- `peakRate` ($p_{\text{max}} = 0.95$) : probabilité maximale au pic de bruit ;
- `depletionExponent` ($\gamma = 0.5$) : exposant d'épuisement du vivier.

Formule :

$$B(\text{noise}) = p_{\text{base}} + (p_{\text{max}} - p_{\text{base}}) \cdot \exp\left(-\frac{(\text{noise} - \mu)^2}{2\sigma^2}\right)$$

$$D(\text{remaining}, \text{total}) = \begin{cases} 0 & \text{si } \text{total} \le 0 \text{ ou } \text{remaining} \le 0 \\ \left(\frac{\text{remaining}}{\text{total}}\right)^{\gamma} & \text{sinon} \end{cases}$$

$$P(\text{apparition}) = \text{clamp}\big(B(\text{noise}) \cdot D(\text{remaining}, \text{total}),\ 0,\ 1\big)$$

Comportement qualitatif (pour $\text{remaining} = \text{total} > 0$) :
- `noise = 0` (`Calme`) : $P \approx 0.235$
- `noise = 25` (`Calme`) : $P \approx 0.562$
- `noise = 55` (`Bruyant`, pic $\mu$) : **$P = 0.950$ (maximum)**
- `noise = 80` (`Assourdissant`) : $P \approx 0.654$ (saturation acoustique : la réverbération extrême désoriente l'approche)
- `noise = 100` (`Assourdissant`) : $P \approx 0.329$
- À mesure que `remaining` décroît vers `0`, $D$ décroît jusqu'à **`0`** (`P = 0` quand le vivier est vide).

---

## 3. Axe 4 — IA offensive standard et stratégie de l'Alpha

### 3.1. Monstres standards : offensive directe sans embuscade passive

Auparavant, `planSpored` appliquait pendant `AI_PATIENCE_TURNS = 2` tours un mode prudent (`exposureCautious = 30`, `endWatchedCautious = 18`, `ambush = 20`) qui incitait les Sporulés standards à rester immobiles hors ligne de vue devant une ligne d'Alerte. De plus, face à 2+ Ferrailleurs en Alerte, même le mode dit agressif (`exposureAggressive = 6`, `endWatchedAggressive = 4` contre `distance = 12`) pouvait préférer l'immobilité (`WAIT`).

Nouveau comportement pour tout monstre standard (`!enemy.alpha`, hors ralliement d'Alpha) :
- **Engagement prioritaire** : dès qu'un Ferrailleur est atteignable au corps-à-corps sans traverser de flammes mortelles, le monstre attaque immédiatement (`ATTACK`).
- **Avance directe** : sinon, le poids de progression (`distance = 24`) domine largement la pénalité d'exposition (`exposureOffensive = 2`, `endWatchedOffensive = 1`, `ambush = 0`), de sorte qu'un monstre avance toujours vers le Ferrailleur le plus proche **atteignable** selon le champ de distance `computeSalvagerDistanceField` (contournant les cloisons et obstacles), tout en préférant un flanc non surveillé à distance égale.
- Aucun chemin de code ne laisse un monstre standard immobile devant un chemin libre vers une cible atteignable.

### 3.2. Unité Alpha (`mycelium_mother`, carapace `Chitine Alpha`, `profile.alpha === true`)

L'unité identifiée par `profile.alpha === true` (`Mycète-Mère`, équipée de la `Chitine Alpha`) applique une stratégie de **temporisation et de ralliement** bornée :

- **Paramètres explicites** (`ALPHA_RALLY_PARAMS`) :
  - `rallyRadius = 4` : rayon (distance de Tchebychev) autour de l'Alpha dans lequel un allié est considéré comme rallié ;
  - `attractionRadius = 8` : rayon d'attraction des monstres standards proches vers l'Alpha en cours de regroupement ;
  - `minRalliedAllies = 2` : seuil d'alliés ralliés déclenchant l'assaut coordonné ;
  - `maxWaitTurns = 2` : plafond strict de tours d'attente avant déclenchement forcé (**garantit l'absence d'attente infinie**).
- **Machine à états déterministe** (`Spored.alphaWaitTurns`, `Spored.alphaCommitted`) :
  1. **Évaluation d'engagement** : l'Alpha passe définitivement en mode assaut (`alphaCommitted = true`) dès que l'une des conditions est vraie :
     - `ralliedAllies >= minRalliedAllies` (meute regroupée) ;
     - `alphaWaitTurns >= maxWaitTurns` (plafond de temporisation atteint) ;
     - aucune autre créature, Écho, réserve ni vivier sur carte avec brèches ouvertes n'existe (ex. duel 1v1 : rien à rallier).
  2. **Phase de temporisation (`!alphaCommitted`)** :
     - L'Alpha **ne charge pas seule** : si aucun Ferrailleur n'est déjà immédiatement adjacent (autodéfense au contact `chebyshev <= 1`), elle temporise sur place (ou se décale à l'abri si exposée sans se rapprocher des Ferrailleurs) et incrémente `alphaWaitTurns` en fin d'activation.
     - Les créatures standards dans un rayon de `attractionRadius = 8` (qui ne sont pas déjà au contact d'un Ferrailleur) sont attirées vers l'Alpha via un champ de distance centré sur l'Alpha (`computeDistanceFieldFromTargets`) jusqu'à se placer dans `rallyRadius`.
  3. **Assaut coordonné (`alphaCommitted === true`)** :
     - Une fois le seuil atteint (ou le délai maximal expiré), l'Alpha et les créatures regroupées avancent et attaquent **ensemble** avec le comportement offensif.

---

## 4. Migrations de sauvegarde et déterminisme

- `SAVE_VERSION` reste à `4` (acceptant `2..4` en lecture dans `src/utils/savegame.ts`).
- Les sauvegardes antérieures dépourvues de `noise` ou `creaturePool` sont hydratées sans perte (`noise: 0`, `creaturePool` résolu depuis `game.mission`), et les nouveaux champs optionnels sur `Spored` (`alphaWaitTurns`, `alphaCommitted`) et `Blip`/`ReserveBlip` (`presets`) sont rétrocompatibles.
- Tous les tirages (probabilité d'apparition, sélection des presets dans le vivier, décisions d'IA) utilisent exclusivement `state.rngState` et des tris déterministes.
