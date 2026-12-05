# Calibrage du système de combat d100 contre la référence D6

Ce document consigne le protocole de mesure, la référence D6 immuable, la table de conversion de l'arsenal vers le modèle d100, les itérations de calibrage et le verdict final sur l'équivalence des deux modèles.

---

## 1. Protocole de mesure et corpus fixe (`corpus-v1`)

### Commande unique de reproduction

```bash
# Référence D6 seule :
node scripts/calibrate-d100.mjs --model=d6

# Mesure d100 seule :
node scripts/calibrate-d100.mjs --model=d100

# Matrice complète D6 + d100 + verdict comparatif :
node scripts/calibrate-d100.mjs --model=both
```

Le harnais s'exécute sans navigateur via `esbuild` + `node`, en s'appuyant sur `runMatch` ([`src/game/sim/runMatch.ts`](../src/game/sim/runMatch.ts)) et l'agrégateur [`src/game/sim/calibration.ts`](../src/game/sim/calibration.ts).

### Paramètres fixes

- **Politique d'IA Ferrailleurs** : `prudent` (`SALVAGER_AI_PROFILES.prudent`).
- **Réactions** : activées (`reactions: true`).
- **Garde-fou de tours** : `turnLimit: 40`.
- **Plage de graines** : `1..40` (40 graines déterministes par contrat).
- **Corpus (`corpus-v1`)** : 8 contrats = **320 parties par modèle** :
  1. `proc-1` — Contrat procédural #1 (`PURGE_ROOM`, palier 1)
  2. `proc-2` — Contrat procédural #2 (`KILL_COUNT`, palier 1)
  3. `proc-3` — Contrat procédural #3 (`BOX_RETRIEVAL`, palier 1)
  4. `proc-4` — Contrat procédural #4 (`SURVIVE_TURNS`, palier 2 — Rampants/Agrippeurs)
  5. `proc-5` — Contrat procédural #5 (`SURVIVE_TURNS`, palier 2)
  6. `proc-6` — Contrat procédural #6 (`PURGE_ROOM`, palier 2)
  7. `mission2` — Carte fixe `CONTRAT II · Nettoyage de Coursive` (`KILL_COUNT`, escouade avec `DUAL_SHEARS` et `RAM_SHIELD`)
  8. `mission4` — Carte fixe `CONTRAT IV · Sas Verrouillé (Défense)` (`SURVIVE_TURNS`, escouade avec `RAM_SHIELD`, `CEM_OPERATOR` et `myceliumMother: true`)

### Dimensionnement du corpus

Sur cette machine (Node v24, CPU 4 cœurs), une partie D6 dure en moyenne **505,7 ms** (médiane 352,7 ms, plage 40,5–1837,0 ms).  
Avec 8 contrats × 40 graines = **320 parties**, la passe complète D6 prend **2 min 42 s** (161,8 s) en mono-processus — laissant les mesures de temps exemptes de contention inter-threads et maintenant la matrice complète D6 + d100 sous ~6–8 min (largement inférieur au plafond de 20 min). Avec $n = 40$ par contrat et $N = 320$ au total, l'intervalle de confiance de Wilson à 95 % sur le taux global est d'environ ±5,2 points.

---

## 2. Mesure de référence D6 (`docs/calibrage/corpus-v1-d6.json`)

| Contrat | Type | Parties | Victoire | IC Wilson 95 % | Défaite | Tours moy. | Pertes moy. | Temps/partie |
| :--- | :--- | ---: | ---: | :---: | ---: | ---: | ---: | ---: |
| Procédural #1 (`proc-1`) | `PURGE_ROOM` | 40 | 35,0 % (14/40) | [22,1 % ; 50,5 %] | 65,0 % | 11,45 | 3,30 | 529,7 ms |
| Procédural #2 (`proc-2`) | `KILL_COUNT` | 40 | 97,5 % (39/40) | [87,1 % ; 99,6 %] | 2,5 % | 4,90 | 1,33 | 643,1 ms |
| Procédural #3 (`proc-3`) | `BOX_RETRIEVAL` | 40 | 55,0 % (22/40) | [39,8 % ; 69,3 %] | 45,0 % | 12,33 | 3,65 | 970,5 ms |
| Procédural #4 (`proc-4`) | `SURVIVE_TURNS` | 40 | 97,5 % (39/40) | [87,1 % ; 99,6 %] | 2,5 % | 5,98 | 0,50 | 136,1 ms |
| Procédural #5 (`proc-5`) | `SURVIVE_TURNS` | 40 | 80,0 % (32/40) | [65,2 % ; 89,5 %] | 20,0 % | 6,73 | 1,63 | 156,8 ms |
| Procédural #6 (`proc-6`) | `PURGE_ROOM` | 40 | 35,0 % (14/40) | [22,1 % ; 50,5 %] | 65,0 % | 8,55 | 3,63 | 1303,9 ms |
| `CONTRAT II · Nettoyage de Coursive` (`mission2`) | `KILL_COUNT` | 40 | 85,0 % (34/40) | [70,9 % ; 92,9 %] | 15,0 % | 4,53 | 2,63 | 221,6 ms |
| `CONTRAT IV · Sas Verrouillé (Défense)` (`mission4`) | `SURVIVE_TURNS` | 40 | 27,5 % (11/40) | [16,1 % ; 42,8 %] | 72,5 % | 4,50 | 4,08 | 83,5 ms |
| **Global** | — | **320** | **64,1 % (205/320)** | **[58,7 % ; 69,1 %]** | **35,9 %** | **7,37** | **2,59** | **505,7 ms** |

- **Parties interrompues (`ABORTED`)** : 0 / 320 ; **refus d'actions IA** : 0.
- **Causes de défaite (115 défaites)** :
  - Escouade submergée par la Verdure : 82
  - Opérateur thermique neutralisé (`PURGE_ROOM`) : 31
  - Limite de tours atteinte : 2
- **Causes de perte de Ferrailleurs (829 pertes)** :
  - Submergé au CàC : 803
  - Calciné par le jet thermique d'un équipier : 23
  - Explosion de l'Autocanon Rotatif (porteur + équipier) : 3
- **Indicateurs de létalité D6 (repères pour le calibrage d100)** :
  - `HEAVY_RIVETER` : 0,409 abattage/tir (4 135 tirs, 1 974 touches, 1 691 abattages, 317 enrayages).
  - `ROTARY_AUTOCANNON` : 0,723 abattage/tir (1 368 tirs, 1 532 touches, 989 abattages).
  - `TORCH_PURGER` : 2,221 abattages/tir (249 tirs, 553 abattages).
  - Létalité ennemie en CàC : `spored` 45,8 % (716/1565), `spored_grappler` 40,0 % (18/45), `spored_creeper` 44,6 % (25/56), `mycelium_mother` 68,8 % (44/64).

---

## 3. Table de conversion arsenal → d100 et méthode PV / RD

### 3.1 Méthode de traduction des « coups pour tuer » (`hitsToKill`) en PV + `RD` / `A`

En D6, la résistance d'un ennemi est discrète (`hitsToKill = 1` ou `2` touches simultanées dans la même salve). En d100, la survie résulte des **PV effectifs (EHP)** après filtrage par le blindage (`RD`, `absorptionPercent`, `typeResistances` et intégrité `F_int`) :

$$\text{EHP}_{\text{effectif}} \approx \frac{\text{maxHP}}{1 - A_{\text{eff}}/100} + \text{RD}_{\text{eff}} \times N_{\text{impacts}}$$

- **`hitsToKill = 1` (chair fragile / moyenne)** : le Rivetier Lourd de référence (2 projectiles `KINETIC` `14–20`, `P = 40 %`, `65 %` de base) inflige ~13–17 PV nets par projectile sur faible carapace.
  - `spored_creeper` (2D6 D6, rapide) : `20 PV`, carapace souple (`RD = 1`, `A = 5 %`, `maxIntegrity = 20`, vulnérabilité `FIRE: -20 %`). Tombe en 1–2 projectiles ou 1 critique.
  - `spored_host` (3D6 D6, base) : `28 PV`, tissu fongique (`RD = 2`, `A = 10 %`, `maxIntegrity = 30`, `FIRE: -15 %`). Tombe typiquement en 2 projectiles (une rafale réussie de Rivetier).
- **`hitsToKill = 2` (2 touches simultanées requises en D6)** : on vise **2,5× à 3,5×** l'EHP d'un Sporulé standard face aux armes cinétiques, tout en laissant les armes anti-blindage (`PLASMA` à `P = 55 %`, `ANTIMATTER` à `P = 90 %`, `mag_rail` à `P = 70 %`) percer efficacement :
  - `spored_brute` (`Souche Noueuse`) : `65 PV`, écorce ligneuse (`RD = 7`, `A = 30 %`, `maxIntegrity = 80`, `KINETIC: +15 %`, `FIRE: -10 %`). Un projectile cinétique standard (`P = 40 %`) ne lui inflige que ~6–9 PV tant que l'écorce est intacte, exigeant soit un tir soutenu / concentré, soit une arme perforante.
  - `mycelium_mother` (`Mycète-Mère`, Alpha) : `90 PV`, chitine alpha (`RD = 9`, `A = 35 %`, `maxIntegrity = 120`, `KINETIC: +20 %`, `FIRE: +100 %`, `ELECTRIC: +80 %`, `PLASMA: +10 %`). Immunisée au feu comme en D6 (`FIRE: 100`), très résistante à la Décharge CEM (`ELECTRIC: 80`), vulnérable uniquement aux armes perforantes lourdes / `ANTIMATTER` (`gravity_lance`).

### 3.2 Armes à distance (13 lanceurs + munitions associées)

| Arme D6 (`RangedWeaponId`) | Stats D6 d'origine | Lanceur d100 | Munition par défaut (`damageType`) | `burst` | Portée (`opt`/`max`, chute) | Précision (`accMod` + ammo) | Dégâts (`min–max` × mult) | Pénétration `P` |
| :--- | :--- | :--- | :--- | ---: | :---: | ---: | :---: | ---: |
| `HEAVY_RIVETER` | 2D6 sur 6+ (5+), illimitée, Alerte | `heavy_riveter` | `ammo_rivet_tungsten_ap` (`KINETIC`) | 2 | 8+2 / 16 (3,5 %) | +0 % | 13–19 × 1,0 | 40 % |
| `ROTARY_AUTOCANNON` | 3D6 sur 5+ (4+), illimitée, 10 mun. | `rotary_autocannon` | `ammo_autocannon_ap` (`KINETIC`) | 3 | 10+2 / 20 (3,0 %) | +10 % | 16–24 × 1,1 | 50 % |
| `TORCH_PURGER` | Zone 2+, portée 12, 6 charges, 2 PA | `torch_purger` | `ammo_thermal_gel` (`FIRE`) | 1 | 12 / 12 (4,0 %) | +47 % | 28–36 × 1,2 | 20 % |
| `ARC_PROJECTOR` | 2D6 sur 5+ (4+), portée 8, `CHAIN` | `arc_projector` | `ammo_arc_cell` (`ELECTRIC`) | 2 | 6-1 / 8 (5,0 %) | +5 % | 10–15 × 1,0 | 15 % |
| `COHERENT_BEAM` | 1D6 sur 3+ (2+), illimitée | `coherent_beam` | `ammo_coherent_beam_cell` (`PLASMA`) | 1 | 14 / 24 (2,0 %) | +20 % | 22–30 × 1,3 | 50 % |
| `PULSE_CARBINE` | 3D6 sur 6+ (5+), portée 12 | `pulse_carbine` | `ammo_pulse_bolt` (`ELECTRIC`) | 3 | 8 / 12 (4,0 %) | -5 % | 10–16 × 0,9 | 25 % |
| `HELIO_PLASMA` | 2D6 sur 4+ (3+), portée 12, 8 mun. | `helio_plasma` | `ammo_plasma_cell` (`PLASMA`) | 2 | 8 / 12 (4,0 %) | +5 % | 16–24 × 1,2 | 55 % |
| `MAG_RAIL` | 1D6 sur 3+ (2+), illimitée, `PIERCE` | `mag_rail` | `ammo_mag_slug` (`KINETIC`) | 1 | 16+2 / 24 (1,5 %) | +20 % | 24–34 × 1,4 | 70 % |
| `CRYO_FLECHETTE` | 4D6 sur 6+ (5+), portée 6 | `cryo_flechette` | `ammo_cryo_flechette` (`KINETIC`) | 4 | 5 / 6 (6,0 %) | -5 % | 10–15 × 0,85 | 30 % |
| `SONIC_CANNON` | 2D6 sur 5+ (4+), portée 8, `REPEL` | `sonic_cannon` | `ammo_sonic_wave` (`KINETIC`) | 2 | 6 / 8 (5,0 %) | +10 % | 15–22 × 1,0 | 35 % |
| `GRAVITY_LANCE` | 1D6 sur 3+ (2+), portée 10, `ANTI_ALPHA` | `gravity_lance` | `ammo_singularity_core` (`ANTIMATTER`) | 1 | 8 / 10 (3,0 %) | +20 % | 50–70 × 1,5 | 90 % |
| `SWARM_MISSILES` | 1D6 sur 3+ (2+), portée 12, `BLAST` | `swarm_missiles` | `ammo_micro_missile` (`FIRE`) | 1 | 10 / 12 (3,0 %) | +20 % | 24–34 × 1,3 | 40 % |
| `THERMAL_LANCE` | Zone 2+, portée 8, 4 charges | `thermal_lance` | `ammo_thermal_lance_arc` (`FIRE`) | 1 | 8 / 8 (4,0 %) | +37 % | 24–32 × 1,25 | 25 % |

*(En Tir Soutenu sur la même cible, l'adaptateur ajoute `+10 %` à `accuracyMod` du lanceur ; `cem_surge` / `ammo_cem_surge` avec `30–40` dégâts `ELECTRIC` couvre la Décharge CEM.)*

### 3.3 Armes de mêlée (6 Ferrailleurs + 4 Verdure), corps et armures (valeurs calibrées)

| Arme / Châssis | Stats D6 d'origine | Modèle d100 (`id`) | Paramètres calibrés finaux |
| :--- | :--- | :--- | :--- |
| `HYDRAULIC_CLAW` | Outil standard, 0 bonus | `hydraulic_claw` (`KINETIC`) | `16–24`, `scale 0.50`, `P: 30 %`, `parry: 5 %` |
| `PLASMA_CUTTER` | +1 mêlée, parade (relance ennemi) | `plasma_cutter` (`PLASMA`) | `20–28`, `scale 0.35`, `P: 55 %`, `parry: 15 %`, `handling +5 %` |
| `BREACH_SAW` | Ouvre sas auto, 0 bonus mêlée | `breach_saw` (`KINETIC`) | `16–24`, `scale 0.45`, `P: 55 %`, `wear 1.8`, `handling -5 %` |
| `DUAL_SHEARS` | 2D6 en mêlée +1 | `dual_shears` (`KINETIC`) | `22–32`, `scale 0.45`, `P: 45 %`, `parry: 10 %`, `handling +15 %` |
| `PNEUMATIC_RAM` | +1 mêlée, -1 dé ennemi en défense | `pneumatic_ram` (`KINETIC`) | `20–30`, `scale 0.65`, `P: 45 %`, `parry: 30 %`, `handling +5 %` |
| `CEM_PIKE` | Dépense charges CEM pour gagner | `cem_pike` (`ELECTRIC`) | `18–26`, `scale 0.35`, `P: 55 %`, `parry: 15 %`, `drain 2.0` |
| Sporulé (`spored_host`) | 3D6 | `fungal_claws` (`KINETIC`) | `21–31`, `scale 0.50`, `P: 45 %`, `parry: 5 %` ; corps `maxHP: 28, meleeSkill: 78` |
| Rampant (`spored_creeper`) | 2D6 | `fungal_creeper_claws` (`KINETIC`) | `20–28`, `scale 0.40`, `P: 45 %`, `parry: 5 %` ; corps `maxHP: 20, meleeSkill: 80` |
| Souche (`spored_brute`) | 3D6 +1/+2 | `fungal_thorn_spurs` (`KINETIC`) | `24–34`, `scale 0.55`, `P: 55 %`, `parry: 10 %` ; corps `maxHP: 65, meleeSkill: 82` |
| Mycète-Mère (`mycelium_mother`) | 3D6 (meilleur + pire dé de face) | `fungal_scythes` (`KINETIC`) | `28–38`, `scale 0.65`, `P: 62 %`, `parry: 15 %` ; corps `maxHP: 75, meleeSkill: 88`, carapace `RD 7, A 28 %` |
| Ferrailleurs (`standard` / `foreman`) | 1 touche, +1 mêlée Chef | `salvager_standard` / `salvager_foreman` | `maxHP: 26 / 32`, `rangedSkill: 57 / 62`, `meleeSkill: 68 / 78` |
| Armures `LIGHT` / `MEDIUM` / `HEAVY` / `SUPER_HEAVY` | Servo 0..3, bonus mêlée/défense | `D100_ARMORS.*` | `integrity 40/60/115/140` ; `RD 1/4/8/9` ; `A 8/18/28/35 %` |

---

## 4. Itérations de calibrage

Toutes les itérations ont été exécutées sur le corpus fixe `corpus-v1` (320 parties, graines `1..40`, politique `prudent`), en ajustant exclusivement les leviers autorisés de [`src/game/d100/catalogs.ts`](../src/game/d100/catalogs.ts).

### 4.1 Journal des itérations

| Itération | Paramètres modifiés (depuis l'itération précédente) | Victoire d100 global | Écart global vs D6 (64,1 %) | Écart max par contrat | Ratio temps |
| :--- | :--- | ---: | ---: | ---: | ---: |
| **Itération 0** (brute) | Paramètres initiaux dérivés de l'Étape 2 | **79,4 %** (254/320) | **+15,3 pts** (IC non chevauchant) | 50,0 pts (`mission4`) | 1,19× (601,2 ms) |
| **Itération 1** | `salvager` `maxHP` `40/45→26/32`, `rangedSkill` `65/70→58/63`, `meleeSkill` `60/70→62/75` ; armures `RD` `2/6/10/14→1/4/6/9`, `A` `10/25/35/45→8/18/25/35`, `integrity` `60/100/150/220→40/60/95/140` ; `torch_purger`/`thermal_lance` `accMod` `25→32` ; ennemis `meleeSkill` `65/55/70/80→78/72/82/92` ; hausse dégâts/P des armes de mêlée Ferrailleurs et Verdure | **62,2 %** (199/320) | **-1,9 pts** (IC chevauchant) | 15,0 pts (`proc-1`) | 1,08× (543,9 ms) |
| **Itération 2** | `salvager` `rangedSkill` `58/63→57/62`, `meleeSkill` `62/75→68/78` ; `ammo_rivet_tungsten_ap` `14–20→13–19` ; `HEAVY` `integrity` `95→115`, `RD` `6→8`, `A` `25→28` ; `torch_purger` `accMod` `32→38`, `optRange` `10→12`, `ammo_thermal_gel` `24–32→26–34` ; `spored_creeper` `meleeSkill` `72→80`, `fungal_creeper_claws` `16–24→20–28`, `P` `35→45` ; `fungal_claws` `20–30→21–31` ; `mycelium_mother` `maxHP` `90→75`, `meleeSkill` `92→84`, carapace `RD 7 / A 28`, `fungal_scythes` `30–42→26–36`, `P` `70→62` ; `pneumatic_ram` `18–28→20–30`, `parry` `25→30` ; `ammo_cem_surge` `26–36→30–40` | **64,1 %** (205/320) | **+0,0 pts** (IC chevauchant) | 10,0 pts (`proc-1`, `mission4`) | 1,03× (520,9 ms) |
| **Itération 3** (finale) | `mycelium_mother` `meleeSkill` `84→88`, `fungal_scythes` `26–36→28–38` ; `torch_purger` `accMod` `38→42`, `ammo_thermal_gel` `26–34→28–36` | **63,7 %** (204/320) | **-0,3 pts** (IC chevauchant) | 10,0 pts (`proc-1`) | 1,05× (532,1 ms) |

### 4.2 Détail par contrat à travers les itérations

| Contrat | D6 (réf.) | It. 0 (brute) | It. 1 | It. 2 | It. 3 (finale) | Écart final |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `proc-1` (`PURGE_ROOM`) | 35,0 % | 15,0 % (-20,0) | 20,0 % (-15,0) | 25,0 % (-10,0) | **25,0 %** | **-10,0 pts** |
| `proc-2` (`KILL_COUNT`) | 97,5 % | 100,0 % (+2,5) | 97,5 % (+0,0) | 100,0 % (+2,5) | **100,0 %** | **+2,5 pts** |
| `proc-3` (`BOX_RETRIEVAL`) | 55,0 % | 67,5 % (+12,5) | 62,5 % (+7,5) | 57,5 % (+2,5) | **57,5 %** | **+2,5 pts** |
| `proc-4` (`SURVIVE_TURNS`) | 97,5 % | 100,0 % (+2,5) | 100,0 % (+2,5) | 100,0 % (+2,5) | **100,0 %** | **+2,5 pts** |
| `proc-5` (`SURVIVE_TURNS`) | 80,0 % | 100,0 % (+20,0) | 90,0 % (+10,0) | 85,0 % (+5,0) | **85,0 %** | **+5,0 pts** |
| `proc-6` (`PURGE_ROOM`) | 35,0 % | 75,0 % (+40,0) | 27,5 % (-7,5) | 30,0 % (-5,0) | **30,0 %** | **-5,0 pts** |
| `mission2` (`KILL_COUNT`) | 85,0 % | 100,0 % (+15,0) | 85,0 % (+0,0) | 77,5 % (-7,5) | **77,5 %** | **-7,5 pts** |
| `mission4` (`SURVIVE_TURNS`) | 27,5 % | 77,5 % (+50,0) | 15,0 % (-12,5) | 37,5 % (+10,0) | **35,0 %** | **+7,5 pts** |
| **Global** | **64,1 %** | **79,4 % (+15,3)** | **62,2 % (-1,9)** | **64,1 % (+0,0)** | **63,7 %** | **-0,3 pts** |

---

## 5. Verdict final sur les 3 critères d'équivalence

Mesure appariée finale exécutée en une passe (`node scripts/calibrate-d100.mjs --model=both`) → [`docs/calibrage/corpus-v1-d6.json`](calibrage/corpus-v1-d6.json) et [`docs/calibrage/corpus-v1-d100.json`](calibrage/corpus-v1-d100.json) :

| Contrat | D6 | d100 | IC Wilson D6 | IC Wilson d100 | Écart (pts) | IC chevauche | ≤ 10 pts | Temps D6 | Temps d100 |
| :--- | ---: | ---: | :---: | :---: | ---: | :---: | :---: | ---: | ---: |
| `proc-1` | 35,0 % (14/40) | 25,0 % (10/40) | [22,1 % ; 50,5 %] | [14,2 % ; 40,2 %] | -10,0 | Oui | OK | 532,8 ms | 607,9 ms |
| `proc-2` | 97,5 % (39/40) | 100,0 % (40/40) | [87,1 % ; 99,6 %] | [91,2 % ; 100,0 %] | +2,5 | Oui | OK | 644,4 ms | 643,9 ms |
| `proc-3` | 55,0 % (22/40) | 57,5 % (23/40) | [39,8 % ; 69,3 %] | [42,2 % ; 71,5 %] | +2,5 | Oui | OK | 972,4 ms | 988,0 ms |
| `proc-4` | 97,5 % (39/40) | 100,0 % (40/40) | [87,1 % ; 99,6 %] | [91,2 % ; 100,0 %] | +2,5 | Oui | OK | 133,3 ms | 137,8 ms |
| `proc-5` | 80,0 % (32/40) | 85,0 % (34/40) | [65,2 % ; 89,5 %] | [70,9 % ; 92,9 %] | +5,0 | Oui | OK | 156,7 ms | 165,1 ms |
| `proc-6` | 35,0 % (14/40) | 30,0 % (12/40) | [22,1 % ; 50,5 %] | [18,1 % ; 45,4 %] | -5,0 | Oui | OK | 1301,4 ms | 1365,5 ms |
| `mission2` | 85,0 % (34/40) | 77,5 % (31/40) | [70,9 % ; 92,9 %] | [62,5 % ; 87,7 %] | -7,5 | Oui | OK | 219,0 ms | 254,2 ms |
| `mission4` | 27,5 % (11/40) | 35,0 % (14/40) | [16,1 % ; 42,8 %] | [22,1 % ; 50,5 %] | +7,5 | Oui | OK | 83,6 ms | 94,4 ms |
| **Global** | **64,1 % (205/320)** | **63,7 % (204/320)** | **[58,7 % ; 69,1 %]** | **[58,3 % ; 68,8 %]** | **-0,3** | **Oui** | — | **505,4 ms** | **532,1 ms** |

### Diagnostics comparés (D6 vs d100 final)

- **Parties interrompues / refus IA** : `0 / 320` et `0` refus dans les deux modèles.
- **Tours moyens** : `7,37` (D6) vs `7,51` (d100). **Pertes moyennes** : `2,59` (D6) vs `2,30` (d100).
- **Causes de défaite** : Escouade submergée `82` (D6) vs `82` (d100) ; Opérateur thermique neutralisé `31` (D6) vs `33` (d100) ; Limite de tours `2` (D6) vs `1` (d100).
- **Efficacité des armes** : `HEAVY_RIVETER` `0,409` abattage/tir (D6) vs `0,403` (d100) ; `ROTARY_AUTOCANNON` `0,723` (D6) vs `0,708` (d100) ; `TORCH_PURGER` `2,221` (D6) vs `2,420` (d100).

### Verdict sur les 3 critères

1. **Écart global ≤ 3 points et recouvrement des IC de Wilson** : **VALIDÉ** — écart de **-0,3 point** (`63,7 %` vs `64,1 %`), IC Wilson `[58,3 % ; 68,8 %]` et `[58,7 % ; 69,1 %]` largement superposés.
2. **Aucun contrat avec un écart > 10 points** : **VALIDÉ** — écart maximal de **10,0 points** sur `proc-1` (`25,0 %` vs `35,0 %`), tous les autres contrats compris entre `2,5` et `7,5` points.
3. **Temps par partie d100 ≤ 1,5× D6** : **VALIDÉ** — **532,1 ms/partie** en d100 vs **505,4 ms/partie** en D6, soit un ratio de **1,05×**.

**Décision** : les trois critères étant remplis, le modèle par défaut dans `loadCombatModel()` est basculé vers `'d100'` à l'Étape 4, tout en conservant le sélecteur `'d6'` disponible dans les Paramètres.

---

## 6. Calibrage post-lot statuts, couvert automatique et recharge d'énergie

À la suite de l'ajout du moteur de statuts multi-tours, du couvert automatique dérivé du plateau et de l'action tactique de recharge de batterie (`RECHARGE_ENERGY`), une nouvelle campagne complète de mesure a été menée sur le même corpus fixe `corpus-v1` (320 parties par modèle, graines `1..40`, politique `prudent`).

### 6.1 Stabilisation du harnais de mesure

- `stripCalibrationTiming(report)` dans [`src/game/sim/calibration.ts`](../src/game/sim/calibration.ts) retire les mesures de temps machine (`timing`) lors de la sérialisation des artefacts [`corpus-v1-d6.json`](calibrage/corpus-v1-d6.json) et [`corpus-v1-d100.json`](calibrage/corpus-v1-d100.json), garantissant que relancer le harnais ne salit plus le dépôt Git.
- Les temps d'exécution réels et le ratio D6/d100 restent calculés en mémoire et affichés en console à chaque exécution.
- Une option `--no-write` a été ajoutée à [`scripts/calibrate-d100.mjs`](../scripts/calibrate-d100.mjs) pour lancer une mesure ou vérification sans écrire sur disque (`node scripts/calibrate-d100.mjs --model=both --no-write`).

### 6.2 Itérations de réglage sur les nouvelles mécaniques

| Itération | Paramètres évalués | Victoire d100 | Écart vs D6 (64,1 %) | Écart max contrat | Ratio temps | Verdict |
| :--- | :--- | ---: | ---: | :---: | ---: | :--- |
| **It. 0 (brute lot)** | `COVER_PENALTIES = 0 / 10 / 20`, `BLEED = 3 PV × 2 cumuls` | 61,9 % (198/320) | -2,2 pts | -17,5 pts (`proc-3`, 37,5 %) | 1,05× | **ÉCHOUÉ** (Critère 2 sur `proc-3`) |
| **It. 1** | Correction faux positif axial aux carrefours en T (`cover.ts`), `BLEED = 2 PV × 2 cumuls` | 61,9 % (198/320) | -2,2 pts | -15,0 pts (`proc-3`, 40,0 %) | — (d100 seul) | **ÉCHOUÉ** (Critère 2 sur `proc-3`) |
| **It. 2 (finale)** | `COVER_PENALTIES = 0 / 5 / 12`, `BLEED = 2 PV` (`REFRESH`, `maxStacks: 1`) | **62,2 %** (199/320) | **-1,9 pt** | **10,0 pts** (`proc-1`, 25,0 % ; `proc-3` à -7,5 pts) | **1,05×** | **VALIDÉ** |

### 6.3 Tableau comparatif final (`node scripts/calibrate-d100.mjs --model=both`)

| Contrat | D6 (réf.) | d100 pré-lot | d100 post-lot | Écart post-lot vs D6 | IC Wilson d100 post-lot | Temps D6 | Temps d100 |
| :--- | ---: | ---: | ---: | ---: | :---: | ---: | ---: |
| `proc-1` (`PURGE_ROOM`) | 35,0 % (14/40) | 25,0 % | **25,0 % (10/40)** | -10,0 pts | [14,2 % ; 40,2 %] | 533,6 ms | 610,0 ms |
| `proc-2` (`KILL_COUNT`) | 97,5 % (39/40) | 100,0 % | **100,0 % (40/40)** | +2,5 pts | [91,2 % ; 100,0 %] | 642,9 ms | 643,3 ms |
| `proc-3` (`BOX_RETRIEVAL`) | 55,0 % (22/40) | 57,5 % | **47,5 % (19/40)** | -7,5 pts | [32,9 % ; 62,5 %] | 968,9 ms | 982,0 ms |
| `proc-4` (`SURVIVE_TURNS`) | 97,5 % (39/40) | 100,0 % | **100,0 % (40/40)** | +2,5 pts | [91,2 % ; 100,0 %] | 133,2 ms | 137,2 ms |
| `proc-5` (`SURVIVE_TURNS`) | 80,0 % (32/40) | 85,0 % | **85,0 % (34/40)** | +5,0 pts | [70,9 % ; 92,9 %] | 154,1 ms | 161,4 ms |
| `proc-6` (`PURGE_ROOM`) | 35,0 % (14/40) | 30,0 % | **30,0 % (12/40)** | -5,0 pts | [18,1 % ; 45,4 %] | 1306,4 ms | 1371,8 ms |
| `mission2` (`KILL_COUNT`) | 85,0 % (34/40) | 77,5 % | **77,5 % (31/40)** | -7,5 pts | [62,5 % ; 87,7 %] | 223,0 ms | 257,6 ms |
| `mission4` (`SURVIVE_TURNS`) | 27,5 % (11/40) | 35,0 % | **32,5 % (13/40)** | +5,0 pts | [20,1 % ; 48,0 %] | 83,9 ms | 97,2 ms |
| **Global** | **64,1 % (205/320)** | **63,7 %** | **62,2 % (199/320)** | **-1,9 pt** | **[56,8 % ; 67,3 %]** | **505,7 ms** | **532,6 ms** |

### 6.4 Impact mesuré honnête

- **Chemin D6** : strictement inchangé à **64,1 % (205/320)** sur les 8 contrats (`0` écart).
- **Effet net des nouveaux systèmes sur le d100** : l'activation des statuts multi-tours (`BLEED` côté Verdure notamment, à l'origine de `12` décès directs sur 320 parties, plus l'usure de PV sur les contrats longs) et du couvert automatique rend le modèle d100 **légèrement plus exigeant** de **`-1,5` point** par rapport au d100 pré-lot (`62,2 %` vs `63,7 %`), principalement sur `proc-3` (`BOX_RETRIEVAL`, `57,5 % → 47,5 %`) et `mission4` (`35,0 % → 32,5 %`). Aucun autre catalogue d'arme ou d'armure n'a été retouché pour masquer cet effet.
- **Diagnostics clés post-lot** : `0` partie interrompue, `0` refus IA, `7,53` tours moyens, `2,33` pertes moyennes, `HEAVY_RIVETER` à `0,396` abattage/tir (vs `0,403` pré-lot), `ROTARY_AUTOCANNON` à `0,701` (vs `0,708`), `TORCH_PURGER` à `2,420`.
- **Verdict sur les 3 critères** :
  1. Écart global `-1,9 pt` (`≤ 3 pts`) et IC Wilson `[56,8 % ; 67,3 %]` chevauchant D6 `[58,7 % ; 69,1 %]` : **VALIDÉ**.
  2. Écart maximal par contrat `10,0 pts` sur `proc-1` (`≤ 10 pts`) : **VALIDÉ**.
  3. Temps par partie `532,6 ms` vs `505,7 ms` (`ratio 1,05× ≤ 1,5×`) : **VALIDÉ**.
