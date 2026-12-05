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

*À compléter à l'Étape 2 lors du branchement complet dans le moteur.*

---

## 4. Itérations de calibrage

*À compléter à l'Étape 3 lors de la boucle mesure → réglage → mesure.*

---

## 5. Verdict final sur les 3 critères d'équivalence

*À compléter à l'Étape 3 / 4.*
