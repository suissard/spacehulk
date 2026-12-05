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
| `HEAVY_RIVETER` | 2D6 sur 6+ (5+), illimitée, Alerte | `heavy_riveter` | `ammo_rivet_tungsten_ap` (`KINETIC`) | 2 | 8+2 / 16 (3,5 %) | +0 % | 14–20 × 1,0 | 40 % |
| `ROTARY_AUTOCANNON` | 3D6 sur 5+ (4+), illimitée, 10 mun. | `rotary_autocannon` | `ammo_autocannon_ap` (`KINETIC`) | 3 | 10+2 / 20 (3,0 %) | +10 % | 16–24 × 1,1 | 50 % |
| `TORCH_PURGER` | Zone 2+, portée 12, 6 charges, 2 PA | `torch_purger` | `ammo_thermal_gel` (`FIRE`) | 1 | 10 / 12 (4,0 %) | +30 % | 24–32 × 1,2 | 20 % |
| `ARC_PROJECTOR` | 2D6 sur 5+ (4+), portée 8, `CHAIN` | `arc_projector` | `ammo_arc_cell` (`ELECTRIC`) | 2 | 6-1 / 8 (5,0 %) | +5 % | 10–15 × 1,0 | 15 % |
| `COHERENT_BEAM` | 1D6 sur 3+ (2+), illimitée | `coherent_beam` | `ammo_coherent_beam_cell` (`PLASMA`) | 1 | 14 / 24 (2,0 %) | +20 % | 22–30 × 1,3 | 50 % |
| `PULSE_CARBINE` | 3D6 sur 6+ (5+), portée 12 | `pulse_carbine` | `ammo_pulse_bolt` (`ELECTRIC`) | 3 | 8 / 12 (4,0 %) | -5 % | 10–16 × 0,9 | 25 % |
| `HELIO_PLASMA` | 2D6 sur 4+ (3+), portée 12, 8 mun. | `helio_plasma` | `ammo_plasma_cell` (`PLASMA`) | 2 | 8 / 12 (4,0 %) | +5 % | 16–24 × 1,2 | 55 % |
| `MAG_RAIL` | 1D6 sur 3+ (2+), illimitée, `PIERCE` | `mag_rail` | `ammo_mag_slug` (`KINETIC`) | 1 | 16+2 / 24 (1,5 %) | +20 % | 24–34 × 1,4 | 70 % |
| `CRYO_FLECHETTE` | 4D6 sur 6+ (5+), portée 6 | `cryo_flechette` | `ammo_cryo_flechette` (`KINETIC`) | 4 | 5 / 6 (6,0 %) | -5 % | 10–15 × 0,85 | 30 % |
| `SONIC_CANNON` | 2D6 sur 5+ (4+), portée 8, `REPEL` | `sonic_cannon` | `ammo_sonic_wave` (`KINETIC`) | 2 | 6 / 8 (5,0 %) | +10 % | 15–22 × 1,0 | 35 % |
| `GRAVITY_LANCE` | 1D6 sur 3+ (2+), portée 10, `ANTI_ALPHA` | `gravity_lance` | `ammo_singularity_core` (`ANTIMATTER`) | 1 | 8 / 10 (3,0 %) | +20 % | 50–70 × 1,5 | 90 % |
| `SWARM_MISSILES` | 1D6 sur 3+ (2+), portée 12, `BLAST` | `swarm_missiles` | `ammo_micro_missile` (`FIRE`) | 1 | 10 / 12 (3,0 %) | +20 % | 24–34 × 1,3 | 40 % |
| `THERMAL_LANCE` | Zone 2+, portée 8, 4 charges | `thermal_lance` | `ammo_thermal_lance_arc` (`FIRE`) | 1 | 8 / 8 (4,0 %) | +30 % | 24–32 × 1,25 | 25 % |

*(En Tir Soutenu sur la même cible, l'adaptateur ajoute `+10 %` à `accuracyMod` du lanceur ; `cem_surge` / `ammo_cem_surge` couvre la Décharge CEM.)*

### 3.3 Armes de mêlée (6 Ferrailleurs + 4 Verdure) et armures

| Arme / Châssis | Stats D6 d'origine | Modèle d100 (`id`) | Paramètres clés initiaux |
| :--- | :--- | :--- | :--- |
| `HYDRAULIC_CLAW` | Outil standard, 0 bonus | `hydraulic_claw` (`KINETIC`) | `10–16`, `scale 0.50`, `P: 20 %`, `parry: 5 %` |
| `PLASMA_CUTTER` | +1 mêlée, parade (relance ennemi) | `plasma_cutter` (`PLASMA`) | `14–22`, `scale 0.35`, `P: 45 %`, `parry: 15 %`, `handling +5 %` |
| `BREACH_SAW` | Ouvre sas auto, 0 bonus mêlée | `breach_saw` (`KINETIC`) | `12–18`, `scale 0.45`, `P: 55 %`, `wear 1.8`, `handling -5 %` |
| `DUAL_SHEARS` | 2D6 en mêlée +1 | `dual_shears` (`KINETIC`) | `16–24`, `scale 0.45`, `P: 35 %`, `parry: 10 %`, `handling +15 %` |
| `PNEUMATIC_RAM` | +1 mêlée, -1 dé ennemi en défense | `pneumatic_ram` (`KINETIC`) | `14–22`, `scale 0.65`, `P: 40 %`, `parry: 25 %`, `handling +5 %` |
| `CEM_PIKE` | Dépense charges CEM pour gagner | `cem_pike` (`ELECTRIC`) | `12–20`, `scale 0.35`, `P: 50 %`, `parry: 15 %`, `drain 2.0` |
| Sporulé (`spored_host`) | 3D6 | `fungal_claws` (`KINETIC`) | `14–22`, `scale 0.50`, `P: 35 %`, `parry: 5 %` |
| Rampant (`spored_creeper`) | 2D6 | `fungal_creeper_claws` (`KINETIC`) | `9–15`, `scale 0.40`, `P: 20 %`, `parry: 5 %`, `handling -5 %` |
| Souche (`spored_brute`) | 3D6 +1/+2 | `fungal_thorn_spurs` (`KINETIC`) | `18–26`, `scale 0.55`, `P: 45 %`, `parry: 10 %`, `handling +5 %` |
| Mycète-Mère (`mycelium_mother`) | 3D6 (meilleur + pire dé de face) | `fungal_scythes` (`KINETIC`) | `22–32`, `scale 0.65`, `P: 60 %`, `parry: 15 %`, `handling +10 %` |
| Armures `LIGHT` / `MEDIUM` / `HEAVY` / `SUPER_HEAVY` | Servo 0..3, bonus mêlée/défense | `D100_ARMORS.*` | `maxHP 40/45` corps ; `integrity 60/100/150/220` ; `RD 2/6/10/14` ; `A 10/25/35/45 %` |

---

## 4. Itérations de calibrage

*À compléter à l'Étape 3 lors de la boucle mesure → réglage → mesure.*

---

## 5. Verdict final sur les 3 critères d'équivalence

*À compléter à l'Étape 3 / 4.*
