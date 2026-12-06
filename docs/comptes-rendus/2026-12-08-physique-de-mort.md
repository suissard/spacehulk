# Compte rendu — Physique de mort des monstres et dégâts d'impact d'obstacle (`feat/kill-physics`)

Date : 2026-12-08  
Branche : `feat/kill-physics` (base `main` = `3758a61`)  
Conception de référence : [`docs/kill-physics.md`](../kill-physics.md)

---

## Résumé et suivi des commits

| Étape | Commit | Objet | Tests totaux |
| :--- | :--- | :--- | ---: |
| Base (`main`) | `3758a61` | État initial de la branche | 694 (95 fichiers) |
| Étape 0 | `cd8c98a` | `docs(kill): concevoir la physique de mort et l'impact d'obstacle` | 694 (95 fichiers) |
| Étape 1 | `c676711` | `feat(kill): projeter les monstres abattus selon force et masse` | 699 (96 fichiers) |
| Étape 2 | `675dfe4` | `feat(kill): gérer rebond et explosion murale des corps projetés` | 702 (96 fichiers) |
| Étape 3 | `4c50790` | `feat(kill): ajouter les décals persistants semi-transparents` | 708 (97 fichiers) |
| Étape 4 | `46f00ec` | `feat(kill): calculer les dégâts d'impact d'obstacle sur projection` | 712 (98 fichiers) |

---

## Étape 0 — Conception (`cd8c98a`)

- Rédaction de [`docs/kill-physics.md`](../kill-physics.md) avant toute modification de code.
- Décisions tranchées :
  - **Séparation stricte Visuel / Règle** : la projection post-mortem, le rebond, l'explosion murale et les décals vivent dans `src/render/` (pilotés par `FxEvent` transitoires), sans jamais consommer `state.rngState` ni modifier les PV/positions de jeu. Les dégâts d'impact d'obstacle vivent dans `src/game/d100/` et `src/game/combat.ts` au sein de la réduction d'état déterministe.
  - **Champ explicite `knockback`** : `{ force, kind: 'kinetic' | 'sonic' }` sur `RangedLauncher`, `Ammunition`, `MeleeWeapon` dans [`src/game/d100/types.ts`](../../src/game/d100/types.ts) et [`src/game/d100/catalogs.ts`](../../src/game/d100/catalogs.ts), et `mass` explicite sur `D100_BODIES` (`spored_creeper: 0.7`, `spored_host: 1.0`, `spored_brute: 2.6`, `mycelium_mother: 3.5`).
  - **Déterminisme visuel** : graine locale dérivée par `mixSeed(mixSeed(state.enemySeed ?? 0x9e3779b9, hashString(id)), state.nextLogId)`.
  - **Couche de décals & performance mobile** : plafond FIFO `MAX_KILL_DECALS = 72`, opacité `[0.30, 0.45]`, calque `OffscreenCanvas` persistant (1 seul `drawImage` par frame hors apparition de décal), sauvegarde compacte versionnée (`v: 1`) compatible `SAVE_VERSION = 3`.

---

## Étape 1 — Projection à la mort (`c676711`)

### Implémentation
- Ajout de `KnockbackSpec` et `mass` dans [`src/game/d100/types.ts`](../../src/game/d100/types.ts) et [`src/game/d100/catalogs.ts`](../../src/game/d100/catalogs.ts) (+ validation dans `validateBody`, `validateLauncher`, `validateAmmunition`, `validateMeleeWeapon`, et helpers `getBodyMass`, `resolveWeaponKnockback`).
- Création de [`src/game/d100/knockback.ts`](../../src/game/d100/knockback.ts) : constantes cinématiques (`BASE_VELOCITY = 6.0`, `DAMPING = 4.0`, `STOP_SPEED = 0.08`, `BODY_RADIUS = 0.22`) et fonctions pures `computeLaunchSpeed` / `computeResidualSpeed`.
- Ajout de `KILL_PHYSICS` dans `VisualEffectSpec` ([`src/game/types.ts`](../../src/game/types.ts)) et émission déterministe via `emitSporedKillFx` dans [`src/game/combat.ts`](../../src/game/combat.ts).
- Création de [`src/render/killPhysics.ts`](../../src/render/killPhysics.ts) (`simulateKillPhysics`, `sampleKillPhysicsAt`) et intégration dans [`src/render/effects.ts`](../../src/render/effects.ts), [`src/hooks/gameStore.ts`](../../src/hooks/gameStore.ts) et [`src/render/drawUnits.ts`](../../src/render/drawUnits.ts).

### Preuves
- [`src/render/__tests__/killPhysics.test.ts`](../../src/render/__tests__/killPhysics.test.ts) (5/5 tests passés au commit) :
  - projection orthogonale et diagonale à l'opposé de l'impact ;
  - à force égale (`3.2`), distance `Rampant (0.7) > Sporulé (1.0) > Souche (2.6) > Mycète-Mère (3.5)` (`Mycète-Mère < 0.4 × Sporulé`) ;
  - linéarité stricte de la distance par rapport à la force sur `[1.0, 2.0, 3.0, 4.0]` (écart d'incrément `< 0.08` case) ;
  - arrêt net sur cloison (`grid === 0`), sas fermé et barrière CEM, et traversée libre sur sas ouvert ;
  - émission déterministe de `KILL_PHYSICS` lors d'un tir mortel sans altérer les règles.

---

## Étape 2 — Impact sur obstacle : rebond ou explosion (`675dfe4`)

### Implémentation
- Extension de [`src/render/killPhysics.ts`](../../src/render/killPhysics.ts) avec sous-pas adaptatif anti-tunneling (`<= 0.06` case/pas) et décision sur vitesse normale résiduelle $v_n$ au contact d'un mur :
  - $v_n \ge 8.5\text{ cases/s}$ (`EXPLODE_SPEED_THRESHOLD`) : éclatement mural (`exploded = true`, événement `EXPLOSION`) ;
  - $v_n < 8.5\text{ cases/s}$ : rebond amorti (`RESTITUTION = 0.42`, `TANGENTIAL_FRICTION = 0.85`), borné à `MAX_BOUNCES = 3`.
- Rendu animé des éclaboussures de rebond (`drawBounceSplashBurst`) et de la gerbe murale (`drawWallExplosionBurst`) dans [`src/render/effects.ts`](../../src/render/effects.ts).

### Preuves
- [`src/render/__tests__/killPhysics.test.ts`](../../src/render/__tests__/killPhysics.test.ts) (8/8 tests passés) :
  - vitesse au-dessus du seuil → `exploded === true`, `bounces === 0`, impact `EXPLOSION` ;
  - vitesse sous le seuil dans un couloir étroit → `exploded === false`, `1 <= bounces <= 3`, énergie strictement décroissante à chaque rebond ;
  - caisson étroit à rebonds multiples et à très haute vitesse (`force = 5.0` sur `spored_creeper`) → aucune image ne sort de la zone marchable ni ne traverse un mur.

---

## Étape 3 — Décals persistants (`4c50790`)

### Implémentation
- Ajout de `DECAL_SPLASH` dans [`src/game/types.ts`](../../src/game/types.ts) et émission sur touches non mortelles dans [`src/game/combat.ts`](../../src/game/combat.ts).
- Création de [`src/utils/killDecalsCodec.ts`](../../src/utils/killDecalsCodec.ts) (modèle pur, plafond FIFO `MAX_KILL_DECALS = 72`, opacité bornée `[0.30, 0.45]`, sérialisation compacte `v: 1` sans aucune image) et de [`src/render/killDecals.ts`](../../src/render/killDecals.ts) (dessin abstrait `SHOT_SPLASH`, `BOUNCE_TRAIL`, `WALL_EXPLOSION`, `CORPSE`, clippé aux tuiles marchables, avec cache hors-écran `OffscreenCanvas` persistant + mise à jour incrémentale).
- Intégration dans [`src/render/drawBoard.ts`](../../src/render/drawBoard.ts) avant le brouillard tactique, le périmètre, les marqueurs et les unités (ne masque jamais une case, un monstre ou l'UI).
- Vidage automatique dans [`src/hooks/gameStore.ts`](../../src/hooks/gameStore.ts) sur `START_MISSION`, `PREVIEW_MISSION`, `ABANDON_MISSION`, et persistance dans [`src/utils/savegame.ts`](../../src/utils/savegame.ts) (`SAVE_VERSION = 3` préservé, rétrocompatible v2 et v3) via [`src/hooks/useGameSession.ts`](../../src/hooks/useGameSession.ts) et [`src/hooks/useGame.ts`](../../src/hooks/useGame.ts).

### Preuves
- [`src/render/__tests__/killDecals.test.ts`](../../src/render/__tests__/killDecals.test.ts) (5/5 tests passés) :
  - présence des 4 types de décals avec opacité dans `[0.30, 0.45]` ;
  - plafond `MAX_KILL_DECALS = 72` strictement respecté (éviction FIFO des plus anciens) ;
  - stabilité sur 60 re-rendus consécutifs : **1 rebuild**, **60 cacheHits**, **0** redessin individuel par frame, puis **1 incrementalDraw** à l'ajout d'un décal ;
  - vidage complet sur `ABANDON_MISSION` et `START_MISSION` ;
  - sérialisation/désérialisation compacte bornée sans aucune donnée d'image.
- [`src/utils/__tests__/savegame.test.ts`](../../src/utils/__tests__/savegame.test.ts) (6/6 tests passés) : aller-retour v3 avec décals et compatibilité ascendante v2/v3 sans `killDecals`.

---

## Étape 4 — Règle : dégâts d'impact d'obstacle (`46f00ec`)

### Implémentation
- Ajout de `computeObstacleImpactSpeed` dans [`src/game/d100/knockback.ts`](../../src/game/d100/knockback.ts) et mise à jour de `computeKnockbackImpactDamage(armor, options)` dans [`src/game/d100/statuses.ts`](../../src/game/d100/statuses.ts) :
  - Dégâts bruts proportionnels à la vitesse d'impact (`0.55 × v_impact`), plafonnés à `MAX_OBSTACLE_IMPACT_DAMAGE = 12` PV et filtrés par la résistance `KINETIC` ;
  - Sans option, conserve le comportement historique de `2` PV (rétrocompatibilité `statuses.test.ts`).
- Unification dans [`src/game/combat.ts`](../../src/game/combat.ts) (`resolveKnockbackOnSporedD100` + `fireRiveterAt`) :
  - Uniquement pour les armes qui repoussent (`def.special === 'REPEL'` ou statut `KNOCKBACK`), résolu exactement une fois par tir survivant (`!killed && hits > 0`) ;
  - Si la case derrière la cible est libre → recul d'1 case (0 dégât d'impact) ;
  - Si elle est bloquée par un mur, sas fermé, barrière ou obstacle → dégâts d'impact d'obstacle déterministes (et élimination si `hp <= 0`).
  - Les armes non-repoussantes ne déclenchent **aucun** dégât d'impact.

### Preuves & mesures d'équilibrage
1. **Tests dédiés** ([`src/game/d100/__tests__/knockbackImpact.test.ts`](../../src/game/d100/__tests__/knockbackImpact.test.ts), 4/4 passés) :
   - dépendance à la vitesse d'impact + borne stricte `<= 12` PV (`9.6` PV sur Mycète-Mère à résistance cinétique 20 %) ;
   - **tir sonique unique (`SONIC_CANNON`, 300 graines, distance 2, `spored` 28 PV)** :
     - près d'un mur : **52,0 %** d'abattages en un tir (`156/300`) ;
     - en champ libre : **34,3 %** (`103/300`) ;
     - gain net : **+17,7 points** ;
   - armes non-repoussantes (`HEAVY_RIVETER`, `ROTARY_AUTOCANNON`, `MAG_RAIL`, 40 graines chacune) : **0,0 PV** d'écart entre mur et champ libre ;
   - déterminisme strict du banc de duel IA-vs-IA (`runDuel` avec `SONIC_CANNON`).
2. **Harnais de calibrage (`node scripts/calibrate-d100.mjs --no-write`, 320 parties sur `corpus-v1`)** :
   - **Global d100** : **64,4 %** (`206/320`, IC Wilson `[59,0 % ; 69,4 %]`, `7,38` tours moy., `2,28` pertes moy.).
   - Comparaison à `corpus-v1-d100.json` (avant lot) : **0,0 pt d'écart** (car aucune escouade par défaut du corpus fixe n'équipe le Canon Sonique « Glas »).
   - Comparaison à la référence figée `corpus-v1-d6.json` (`64,1 %`) : **+0,3 pt**, IC Wilson chevauchants, max contrat `10,0 pts` (`proc-1`, critère `≤ 10 pts` VALIDÉ) → **ÉQUIVALENCE DÉMONTRÉE**.
3. **Mesure ciblée avec Canon Sonique équipé (`L = SONIC_CANNON`)** :
   - Sur `proc-1..4` (20 graines × 4 contrats = 80 parties) : **72,5 %** (`58/80`) contre **68,75 %** (`110/160`) sur la dotation standard des mêmes 4 contrats — soit **+3,75 points** (dépassement > 3 pts signalé explicitement : la règle de projection murale augmente sensiblement l'efficacité du Canon Sonique dans les coursives étroites).
   - En duel couloir rectiligne à distance 4 (`L = SONIC_CANNON`, armure lourde de la dotation, 20 graines par monstruosité) : **20/20 (100 %)** contre chacune des 6 monstruosités (combinaison du recul de 1 case par tir, de l'Alerte et du choc mural contre le fond de couloir).

---

## Écarts et points d'attention relevés

1. **Cycle d'import entre `render` et `utils`** : le garde architectural `useGameContexts.test.ts` interdit tout cycle inter-dossiers (`render -> utils -> render`). Le modèle pur et le codec des décals ont donc été extraits vers [`src/utils/killDecalsCodec.ts`](../../src/utils/killDecalsCodec.ts), ré-exporté par [`src/render/killDecals.ts`](../../src/render/killDecals.ts).
2. **Corpus par défaut vs Canon Sonique** : `corpus-v1` ne contient pas de spécialiste équipé en `SONIC_CANNON`, d'où l'ajout de la mesure dédiée avec `L = SONIC_CANNON` (+3,75 pts sur `proc-1..4`) en complément du harnais standard (`+0,3 pt` vs d6 / `0,0 pt` vs d100).
3. **Coût de rendu mobile** : le calque hors-écran (`OffscreenCanvas`) ramène les frames stables à **1 seul `drawImage`** ; en environnement headless sans `OffscreenCanvas` ni DOM, le repli direct reste borné à 72 décals.

---

## Procédure de vérification visuelle (à exécuter dans un navigateur)

*(Aucun navigateur n'a été ouvert lors de cette session ; les comportements ci-dessous sont à vérifier visuellement.)*

1. **Lancer l'application en local** (`npm run dev`), puis ouvrir l'éditeur d'escouade ou le mode Escarmouche / Duel.
2. **Contrat conseillé pour déclencher projections et explosions murales** :
   - Équiper le chef d'équipe (ou un spécialiste) avec le **Canon Sonique « Glas »** (`SONIC_CANNON`) ou le **Fusil Magnétique « Aiguillon »** (`MAG_RAIL`), et un second Ferrailleur avec le **Rivetier Lourd** (`HEAVY_RIVETER`).
   - Lancer **Contrat I ou II** (ou un **Contrat procédural #1 / #2** comportant des coursives étroites avec cloisons).
3. **Quoi déclencher et observer** :
   - **Impact non mortel** : tirer avec le Rivetier sur un Sporulé qui survit → vérifier qu'une petite tache visqueuse verte semi-transparente (`SHOT_SPLASH`) apparaît au sol sans masquer la figurine ni les pastilles de statut/PA.
   - **Projection en espace ouvert** : achever un **Rampant** ou un **Sporulé** au Canon Sonique dans une grande baie dégagée → observer la glissade du corps à l'opposé du tireur et le dépôt de la silhouette atténuée au sol (`CORPSE`) ; comparer avec une **Souche** ou la **Mycète-Mère** qui recule nettement moins loin.
   - **Rebond amorti (< seuil)** : achever un Sporulé au **Rivetier Lourd** à 1 case d'une cloison ou d'un sas fermé → le corps heurte la cloison, rebondit en perdant de la vitesse (sans jamais traverser le mur) et laisse une traînée légère + silhouette finale.
   - **Explosion murale (> seuil)** : achever un **Sporulé** ou **Rampant** à 1–2 cases d'une cloison avec le **Canon Sonique** ou l'**Aiguillon** → le corps percute le mur à haute vitesse et éclate en une gerbe visqueuse murale plus large (`WALL_EXPLOSION`) sans silhouette de corps résiduelle.
   - **Règle d'impact d'obstacle** : tirer au **Canon Sonique** sur un Sporulé adossé à une cloison (qui survit au tir initial) → vérifier le texte flottant `-X MUR`, le message dans le journal de combat, et le recul bloqué avec dégâts supplémentaires (ou abattage contre l'obstacle).
   - **Persistance & lisibilité** :
     - Déplacer des unités par-dessus les décals : les décals restent toujours **sous** le brouillard tactique, les surbrillances de déplacement, les portes et les unités.
     - Recharger la page en cours de contrat : les taches/explosions/corps restent présents au sol après reprise de la sauvegarde.
     - Lancer un nouveau contrat (ou abandonner) : le plateau neuf est propre (décals vidés).
     - Activer `Mouvement réduit` dans les Paramètres : les décals apparaissent sans animation de glissade.
