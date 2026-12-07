# Compte rendu — Jauge de bruit, vivier de créatures et IA Alpha (`feat/bruit-vivier-ia`)

Date : 2026-12-09  
Branche : `feat/bruit-vivier-ia` (base `main` = `bafc7d3`)  
Conception de référence : [`docs/bruit-et-vivier.md`](../bruit-et-vivier.md)

---

## Résumé et suivi des commits

| Étape | Commit | Objet | Tests totaux |
| :--- | :--- | :--- | ---: |
| Base (`main`) | `bafc7d3` | État initial de la branche | 731 (102 fichiers) |
| Étape 1 | `2e812a4` | `docs(bruit): concevoir la jauge de bruit, le vivier et l'IA Alpha` | 731 (102 fichiers) |
| Étape 2 | `573f92c` | `feat(bruit): modéliser le bruit, le vivier par carte et la courbe en cloche` | 739 (103 fichiers) |
| Étape 3 | `3dc79bf` | `feat(bruit): afficher la jauge de bruit qualitative dans le HUD` | 741 (104 fichiers) |
| Étape 4 | `08bd232` | `feat(ia): rendre les monstres standards offensifs et ajouter le ralliement de l'Alpha` | 747 (105 fichiers) |
| Étape 5 | `2e6b8de` | `test: couvrir bris de porte par la Souche et déterminisme complet` | 747 (105 fichiers) |

---

## Axe 3 — Jauge de bruit, vivier limité et courbe d'apparition en cloche

### Implémentation
1. **Ressource globale de bruit (`src/game/noise.ts`, `src/game/engine.ts`, `src/game/combat.ts`, `src/game/ai.ts`)** :
   - Champ `GameState.noise` borné dans `[0, 100]` (`clampNoise` protège contre valeurs négatives, `NaN`, `±Infinity`), initialisé à `0` (`Calme`).
   - Émissions câblées sur :
     - déplacement (`salvagerMove`, `salvagerMoveToTile`, `salvagerShootAndMove`) : `+1` / pas (`+2` en armure `HEAVY`/`SUPER_HEAVY`), `+2` bonus de course sur trajet $\ge 3$ pas ;
     - manipulation de sas (`salvagerToggleDoor` : `+2`, `salvagerWeldDoor` : `+10`) ;
     - bris/attaque de sas (`attackDoor` : `+6` coup / `+10` Scie de Brèche / `+14` rupture, `fireDoorAt` : bruit d'arme + `+10` si détruit, `BREAK_DOOR` par la Souche Noueuse : `+16`) ;
     - tirs et explosions (`fireRiveterAt` / `fireTorchAt` : `+8` à `+18` selon l'arme, `resolveCemSurge` : `+12` cible / `+18` section, `explodeAutocannon` : `+28`).
   - Décroissance linéaire en fin de tour (`FINISH_TURN` dans `ai.ts`) : `-15` points par tour (`NOISE_DECAY_PER_TURN = 15`), plancher à `0`.
2. **Jauge visible dans le HUD (`src/components/NoiseGauge.tsx`, `src/components/Hud.tsx`)** :
   - Pastille intégrée à la barre supérieure du HUD en mission, affichant la valeur numérique tabulaire (`sh-tabular`), une barre de progression, l'état qualitatif et son code couleur :
     - **`Calme`** (`0–29`, émeraude) ;
     - **`Bruyant`** (`30–69`, ambre) ;
     - **`Assourdissant`** (`70–100`, rose/rouge) ;
   - Info-bulle et attributs d'accessibilité précisant le vivier restant (`remaining / total`).
3. **Vivier par carte (`creaturePool`)** :
   - Déclaré sur `MissionDef.creaturePool` pour toutes les cartes fixes ([`referenceMissions.ts`](../../src/game/__fixtures__/referenceMissions.ts), [`tutorial.ts`](../../src/game/tutorial.ts)), les cartes générées ([`assemble.ts`](../../src/game/generator/segments/assemble.ts), [`fallback.ts`](../../src/game/generator/fallback.ts)), l'éditeur ([`mapEditor.ts`](../../src/editor/mapEditor.ts)) et neutralisé (`total: 0`) sur les arènes de duel ([`duel.ts`](../../src/game/sim/duel.ts)) et tutoriels sans renfort (`TUTO I/II/IV`).
   - Dimensionné proportionnellement à la surface praticable (`walkableTiles`), au palier et au type de contrat (`computeMissionCreaturePoolSpec`).
   - Consommé à chaque apparition dans `REINFORCE` via `drawCreaturesFromPool` (`rngState`), avec blocage strict et message journal dès que `remaining === 0`.
4. **Courbe d'apparition en cloche (`computeSpawnProbability`)** :
   - Formule explicite documentée dans [`docs/bruit-et-vivier.md`](../bruit-et-vivier.md) (`peakNoise = 55`, `sigma = 26`, `baseRate = 0.15`, `peakRate = 0.95`, `depletionExponent = 0.5`).
   - Croît de `0` (`0.235`) jusqu'au pic `55` (`0.950`), décroît par saturation acoustique jusqu'à `100` (`0.329`), et s'atténue proportionnellement à $\sqrt{\text{remaining}/\text{total}}$ jusqu'à `0` exact quand le vivier est vide.
5. **Migration de sauvegarde (`src/utils/savegame.ts`)** :
   - `SAVE_VERSION = 4` préservé (acceptant `2..4`), hydratation sans perte de `noise` et `creaturePool` sur les sauvegardes antérieures.

### Preuves
- [`src/game/__tests__/noiseAndPool.test.ts`](../../src/game/__tests__/noiseAndPool.test.ts) (8/8 tests passés) :
  - bornes `[0, 100]` et protection `NaN` / `±Infinity` / négatifs ;
  - seuils qualitatifs `Calme` (`0..29`), `Bruyant` (`30..69`), `Assourdissant` (`70..100`) ;
  - émissions de toutes les sources (tir, course, soudure, porte enfoncée/détruite, bris par Souche, explosion) et décroissance en fin de tour ;
  - monotonie croissante puis décroissante de la courbe en cloche, valeurs dans `[0, 1]`, probabilité nulle à vivier vide ;
  - déclaration et cohérence taille/contrat sur toutes les cartes fixes et générées ;
  - épuisement réel du vivier en partie normale bruyante (`<= 18` tours) et blocage à zéro ;
  - aller-retour sauvegarde v4 et migration v3 sans perte.
- [`src/components/__tests__/noiseGaugeHud.test.ts`](../../src/components/__tests__/noiseGaugeHud.test.ts) (2/2 tests passés) : rendu des 3 paliers, codes couleur et réactivité dans le HUD.

---

## Axe 4 — IA offensive des monstres standards et stratégie de l'Alpha

### Implémentation
1. **Monstres standards (`src/game/aiPlanning.ts`, `src/game/ai.ts`)** :
   - Suppression du mode prudent / embuscade passive pour les unités standards (`!enemy.alpha`).
   - Pondération offensive (`distanceOffensive = 24`, `exposureOffensive = 2`, `endWatchedOffensive = 1`, `ambush = 0`) : le coût d'approche domine toujours les pénalités d'Alerte (y compris face à plusieurs Ferrailleurs en Alerte), tout en préférant un flanc abrité à distance égale.
   - Navigation via le champ de distance Dijkstra multi-sources `computeSalvagerDistanceField` : contourne murs et obstacles sans se coincer dans les angles.
2. **Unité Alpha (`mycelium_mother` / carapace `Chitine Alpha`, `profile.alpha === true`)** :
   - Paramètres explicites `ALPHA_RALLY_PARAMS` (`rallyRadius = 4`, `attractionRadius = 8`, `minRalliedAllies = 2`, `maxWaitTurns = 2`).
   - Tant que `alphaCommitted` est faux et que des alliés ou renforts potentiels existent sur la carte (`canAlphaExpectAllies`), l'Alpha **temporise** (ne charge pas seule, sauf autodéfense au contact `<= 1` case) et incrémente `alphaWaitTurns` à chaque tour.
   - Les monstres standards situés dans `attractionRadius = 8` sont attirés vers l'Alpha via `computeDistanceFieldFromTargets` pour se regrouper dans `rallyRadius`.
   - Dès que `ralliedCount >= 2` **ou** `alphaWaitTurns >= 2`, l'Alpha bascule définitivement en `alphaCommitted = true` au début de la phase `SPORED` afin que toute la meute avance et attaque **ensemble** — garantissant **zéro attente infinie**.

### Preuves
- [`src/game/__tests__/aiAxis4.test.ts`](../../src/game/__tests__/aiAxis4.test.ts) (6/6 tests passés) :
  - un monstre standard face à 2 Ferrailleurs en Alerte ne reste pas en embuscade : il descend dans la coursive et progresse directement (ce test était **rouge** avant le correctif, s'arrêtant à `y = 7`) ;
  - engagement immédiat lorsqu'un Ferrailleur est à portée de charge ;
  - contournement d'un mur en L sans blocage dans un coin ;
  - temporisation de l'Alpha seul, ralliement de 2 alliés au tour 1, puis assaut coordonné au tour 2 ;
  - déclenchement forcé après `maxWaitTurns = 2` même sans aucun allié rallié (jamais d'attente infinie) ;
  - déterminisme strict sur partie complète et trace pas-à-pas (`createMatchStepper`) à graine identique.
- [`src/game/__tests__/duel.test.ts`](../../src/game/__tests__/duel.test.ts) (11/11 tests passés) et [`src/game/__tests__/combat.test.ts`](../../src/game/__tests__/combat.test.ts) (13/13 tests passés) : non-régression complète du banc de duel et des règles de feu sur `mycelium_mother`.

---

## Mesures d'équilibrage avant / après (`scripts/calibrate-d100.mjs --no-write`)

Corpus : `corpus-v1` (8 contrats × 40 graines = **320 parties**, politique `prudent`, réactions actives, plafond 40 tours).

### Comparaison Avant lot (d100 sur `main` = `bafc7d3`) vs Après lot (`08bd232`)

| Contrat | Type | Avant (d100) | Après (d100) | Écart (pts) | Tours moy. (Avant → Après) | Pertes moy. (Avant → Après) |
| :--- | :--- | ---: | ---: | ---: | :---: | :---: |
| `proc-1` | PURGE_ROOM | 25,0 % (10/40) | **35,0 %** (14/40) | **+10,0** | 12,58 → 12,43 | 2,90 → 1,65 |
| `proc-2` | KILL_COUNT | 100,0 % (40/40) | **87,5 %** (35/40) | **-12,5** | 4,72 → 7,05 | 1,08 → 0,98 |
| `proc-3` | BOX_RETRIEVAL | 50,0 % (20/40) | **52,5 %** (21/40) | **+2,5** | 10,00 → 16,27 | 3,60 → 1,95 |
| `proc-4` | SURVIVE_TURNS | 100,0 % (40/40) | **100,0 %** (40/40) | **0,0** | 6,00 → 6,00 | 0,05 → 0,13 |
| `proc-5` | SURVIVE_TURNS | 87,5 % (35/40) | **85,0 %** (34/40) | **-2,5** | 6,88 → 6,78 | 1,05 → 1,35 |
| `proc-6` | PURGE_ROOM | 27,5 % (11/40) | **67,5 %** (27/40) | **+40,0** | 8,85 → 8,25 | 3,68 → 2,85 |
| `mission2` (`CONTRAT II`) | KILL_COUNT | 87,5 % (35/40) | **77,5 %** (31/40) | **-10,0** | 4,83 → 5,70 | 2,17 → 2,60 |
| `mission4` (`CONTRAT IV`) | SURVIVE_TURNS | 37,5 % (15/40) | **60,0 %** (24/40) | **+22,5** | 5,20 → 5,95 | 3,73 → 2,93 |
| **Global** | — | **64,4 %** (206/320) | **70,6 %** (226/320) | **+6,2 pts** | **7,38 → 8,55** | **2,28 → 1,80** |

### Comparaison vs référence figée `corpus-v1-d6.json` (`64,1 %`)
- Global d100 après lot : **70,6 %** (IC Wilson 95 % `[65,4 % ; 75,3 %]`, temps moyen `548,6 ms/partie`) contre **64,1 %** (`+6,6 pts`, critère `<= 3 pts` **NON ATTEINT** ; écart max par contrat `32,5 pts` sur `proc-6` et `mission4`, critère `<= 10 pts` **NON ATTEINT**).

### Signalement explicite de la dérive (> 3 points) et causes identifiées
Conformément aux consignes, la dérive observée (**+6,2 pts** vs d100 avant lot, **+6,6 pts** vs d6) n'a pas été masquée par un rééquilibrage silencieux ; elle s'explique directement par les deux nouvelles mécaniques :
1. **IA offensive des monstres standards** (`proc-1`, `proc-6`, `mission4`) : les Sporulés n'attendent plus hors ligne de vue avant de charger. Face à une escouade `prudent` en État d'Alerte croisé, ils entrent directement dans les lignes de tir et subissent davantage d'abattages préventifs (pertes moyennes Ferrailleurs abaissées de `2,28` à `1,80`), ce qui fait particulièrement grimper `proc-6` (`27,5 % → 67,5 %`).
2. **Vivier fini + courbe en cloche** (`proc-2`, `proc-3`, `proc-6`, `mission2`) :
   - Sur les contrats longs (`proc-3`, `proc-6`), le rythme des renforts diminue puis s'arrête une fois le vivier épuisé (`proc-3` passe de `10,00` à `16,27` tours moyens avec `1,95` perte au lieu de `3,60`).
   - Sur les contrats d'abattage rapide (`proc-2` `100 % → 87,5 %`, `mission2` `87,5 % → 77,5 %`), une escouade peu bruyante reçoit moins de renforts précoces et affronte des charges plus franches dès le tour 1.
3. **Temporisation de l'Alpha** (`mission4` `CONTRAT IV` à 6 tours) : le Mycète-Mère temporise jusqu'à 2 tours pour rallier ses alliés, réduisant sa présence offensive directe au centre sur un contrat court de survie (`37,5 % → 60,0 %`).

---

## Écarts et points d'attention relevés

1. **`SAVE_VERSION` déjà à 4 sur `main`** : le lot 1 (`mouvement-et-portes`) avait déjà incrémenté `SAVE_VERSION` à `4`. Nous avons conservé `SAVE_VERSION = 4` tout en garantissant la migration sans perte depuis `v2`, `v3` et `v4`.
2. **Tests existants adaptés aux nouvelles règles** :
   - Dans [`src/game/__tests__/ai.test.ts`](../../src/game/__tests__/ai.test.ts), le test `places reinforcements in reserve...` a été renseigné à `noise: 55` (pic de la cloche) afin de tester le verrou de proximité des brèches indépendamment du silence initial (`noise = 0`).
   - L'ancien test `waits out of sight of an Overwatch lane, then charges once its patience runs out` a été remplacé par `advances directly into an Overwatch lane instead of lurking passively out of sight` pour refléter la nouvelle spécification de l'Axe 4.
3. **Dérive d'équilibrage > 3 pts** : voir la section dédiée ci-dessus (`+6,2 pts` vs d100 / `+6,6 pts` vs d6).

---

## Procédure de vérification visuelle (à exécuter dans un navigateur)

*(Aucun serveur ni navigateur n'a été lancé lors de cette session.)*

1. **Lancer l'application en local** (`npm run dev`) et démarrer un contrat (ex. Contrat procédural #1 ou #9 pour observer aussi l'Alpha).
2. **Observer la jauge de bruit dans le HUD** :
   - Au tour 1 avant toute action, la pastille **BRUIT** affiche **`Calme`** (bordure/barre émeraude, valeur **`0`**). Au survol, l'info-bulle indique le vivier initial (ex. `Vivier : 16/16 créatures`).
   - Déplacer un Ferrailleur sur 3+ cases, ouvrir/souder un sas (`WELD_DOOR`) et tirer avec plusieurs armes : observer la jauge passer en ambre **`Bruyant`** (`30–69`), puis en rouge **`Assourdissant`** (`70–100`) après des tirs lourds (Autocanon, Chalumeau, Canon Sonique, explosion ou bris de sas).
   - Passer 2–3 tours sans tirer ni courir : vérifier la décroissance de `15` points par fin de tour (`Assourdissant` → `Bruyant` → `Calme`).
3. **Observer le vivier et les apparitions** :
   - Maintenir un niveau `Bruyant` (autour de 40–65) pour déclencher les renforts aux brèches (`📡 Lidar : ...`), et observer l'effectif restant du vivier diminuer dans l'info-bulle de la jauge jusqu'à `0`.
   - Une fois le message `🔇 Le vivier fongique de ce secteur est épuisé : plus aucun renfort.` paru au journal, vérifier qu'aucun nouvel Écho n'apparaît lors des tours suivants, quel que soit le bruit.
4. **Observer le comportement IA standard et Alpha** :
   - Mettre un Ferrailleur en État d'Alerte dans une coursive avec un Sporulé standard visible : vérifier que le Sporulé avance directement vers le Ferrailleur sans rester caché hors de vue.
   - Sur un contrat palier 3+ (`CONTRAT #9+`) dès l'apparition du **Mycète-Mère** (aura fongique), observer qu'il ne charge pas seul à distance mais attend les créatures proches (qui convergent vers lui) avant de déclencher l'assaut groupé (`🍄 Le Mycète-Mère rallie ... alliés et lance l’assaut !`) — ou au plus tard après 2 tours d'attente.
