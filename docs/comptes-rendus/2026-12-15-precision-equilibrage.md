# Compte rendu — Précision, stabilisateurs et équilibrage (3 Ferrailleurs)

- **Branche** : `feat/precision-equilibrage` (depuis `main` = `98b0a87`)
- **Date** : 2026-12-15
- **Paramètres mesurés** :
  - Avant : `98b0a87` (3 Ferrailleurs, sans bonus de précision ni stabilisateurs ni quart de tour gratuit)
  - Après : `+20` pts précision Ferrailleur (distance + mêlée), `+10/+20` pts stabilisateur armure (distance), 1er quart de tour gratuit (hors `SUPER_HEAVY`)
  - Protocole : **20 simulations par profil × 3 profils IA** (`60` parties/mission) sur les 18 missions du catalogue de référence, et **40 graines** sur `corpus-v2` (8 contrats).
  - Empreinte : `balanceHash = 3c7b4d7f0bf7f115` (`GENERATOR_VERSION = 2.0.0`).

## 1. Tableau comparatif — 18 missions de référence

| Type | Seed | Ext. | `W` avant | `W` après | `L` avant | `L` après | `T` avant | `T` après | `D` avant | `D` après |
| :--- | ---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| PURGE_ROOM | 2016 | Oui | 30,0 % | **45,0 %** | 61,7 % | 55,0 % | 9,0 | 11,5 | 57,67 | 49,13 |
| PURGE_ROOM | 2671 | Non | 5,0 % | **35,0 %** | 88,3 % | 38,3 % | 8,9 | 12,6 | 77,63 | 49,29 |
| PURGE_ROOM | 1937 | Oui | 0,0 % | **20,0 %** | 98,3 % | 70,0 % | 6,3 | 8,2 | 82,27 | 64,57 |
| KILL_COUNT | 1626 | Oui | 35,0 % | **75,0 %** | 81,7 % | 56,7 % | 8,6 | 9,9 | 62,33 | 37,20 |
| KILL_COUNT | 2784 | Oui | 5,0 % | **35,0 %** | 98,3 % | 75,0 % | 6,8 | 8,3 | 81,18 | 60,42 |
| KILL_COUNT | 966 | Non | 0,0 % | **20,0 %** | 100,0 % | 90,0 % | 6,2 | 7,8 | 83,93 | 72,06 |
| BOX_RETRIEVAL | 1038 | Oui | 5,0 % | **35,0 %** | 98,3 % | 73,3 % | 5,6 | 6,5 | 79,37 | 59,05 |
| BOX_RETRIEVAL | 2511 | Non | 0,0 % | **35,0 %** | 100,0 % | 73,3 % | 4,0 | 5,5 | 82,20 | 58,29 |
| BOX_RETRIEVAL | 923 | Non | 0,0 % | **10,0 %** | 100,0 % | 93,3 % | 3,7 | 5,0 | 81,82 | 77,16 |
| DEFEND | 2101 | Oui | 5,0 % | **55,0 %** | 98,3 % | 53,3 % | 6,0 | 8,1 | 79,34 | 43,90 |
| DEFEND | 1271 | Oui | 15,0 % | **45,0 %** | 91,7 % | 68,3 % | 6,5 | 8,3 | 73,36 | 52,43 |
| DEFEND | 2919 | Non | 0,0 % | **25,0 %** | 100,0 % | 86,7 % | 6,0 | 7,8 | 81,60 | 66,42 |
| ASSASSINATION | 2142 | Oui | 5,0 % | **40,0 %** | 95,0 % | 68,3 % | 3,8 | 3,9 | 79,02 | 54,74 |
| ASSASSINATION | 1669 | Non | 0,0 % | **10,0 %** | 100,0 % | 95,0 % | 4,0 | 4,4 | 83,00 | 75,95 |
| ASSASSINATION | 1129 | Non | 0,0 % | **0,0 %** | 100,0 % | 100,0 % | 3,3 | 3,0 | 81,16 | 80,18 |
| SECURE | 18 | Oui | 0,0 % | **30,0 %** | 100,0 % | 81,7 % | 4,5 | 7,3 | 81,84 | 63,53 |
| SECURE | 491 | Non | 0,0 % | **40,0 %** | 100,0 % | 73,3 % | 7,7 | 10,7 | 80,96 | 55,68 |
| SECURE | 1031 | Non | 0,0 % | **10,0 %** | 100,0 % | 93,3 % | 6,2 | 7,5 | 81,77 | 75,49 |
| **Moyenne (18)** | — | — | **5,8 %** | **31,4 %** | **95,1 %** | **74,7 %** | **5,9** | **7,6** | **78,36** | **60,86** |

- **Missions sous le seuil de 15 % (`W < 15 %`)** : passe de **15 / 18** à **4 / 18**.

## 2. Benchmark `corpus-v2` (8 contrats, 3 Ferrailleurs)

| Contrat | Type | `W` avant | `W` après | `L` avant | `L` après | `T` avant | `T` après |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `proc-1` | PURGE_ROOM | 100,0 % | **100,0 %** | 1,7 % | 0,0 % | 5,58 | 4,68 |
| `proc-2` | KILL_COUNT | 95,0 % | **97,5 %** | 16,7 % | 6,0 % | 8,20 | 7,75 |
| `proc-3` | BOX_RETRIEVAL | 82,5 % | **100,0 %** | 26,0 % | 5,0 % | 5,83 | 5,18 |
| `proc-4` | DEFEND | 47,5 % | **65,0 %** | 65,0 % | 46,7 % | 7,75 | 8,48 |
| `proc-5` | ASSASSINATION | 55,0 % | **75,0 %** | 47,7 % | 46,7 % | 4,43 | 4,63 |
| `proc-6` | PURGE_ROOM | 47,5 % | **77,5 %** | 31,0 % | 23,3 % | 7,55 | 9,38 |
| `mission2` | KILL_COUNT | 67,5 % | **97,5 %** | 46,0 % | 11,7 % | 6,85 | 6,93 |
| `mission4` | SURVIVE_TURNS | 15,0 % | **67,5 %** | 86,7 % | 49,3 % | 4,60 | 6,40 |
| **Global corpus-v2** | — | **63,8 %** | **85,0 %** | **40,1 %** | **23,6 %** | **6,35** | **6,68** |

## 3. Verdict par rapport à la cible et limites

- **Cible rappelée** : `W` global entre **45 % et 65 %**, **aucune** mission sous **15 %**.
- **Verdict honnête** :
  - L'amélioration est très nette sur les deux corpus : sur les 18 missions du catalogue v1.0, `W` gagne **+25,6 points** (`5,8 % → 31,4 %`), les pertes moyennes chutent de **20,4 points** (`95,1 % → 74,7 %`), la dangerosité `D` recule de **17,5 points** (`78,36 → 60,86`), et les missions injouables (`W < 15 %`) passent de **15/18 à 4/18**.
  - Sur `corpus-v2`, `mission4` (`SURVIVE_TURNS`) quitte le seuil critique (**15,0 % → 67,5 %**) et le global monte à **85,0 %**.
  - **Cependant, la cible sur les 18 missions n'est pas atteinte** : la moyenne reste à **31,4 %** (en dessous de la fourchette 45–65 %), et **4 missions sur 18** restent sous 15 % (`BOX_RETRIEVAL seed=923` à `10,0 %`, `ASSASSINATION seed=1669` à `10,0 %`, `SECURE seed=1031` à `10,0 %`, et `ASSASSINATION seed=1129` à `0,0 %`).
- **Limites observées** :
  1. Les 18 graines ont été sélectionnées sous l'ancien équilibre à **5 Ferrailleurs** (`public/seed_catalog.json` v1.0.0) : plusieurs graines sans extraction à l'entrée (`ext=Non`, vivier important) restent intrinsèquement trop punitives pour une escouade de 3 sans réduction du vivier.
  2. À l'inverse, augmenter encore le bonus de précision fixe au-delà de `+20/+30` points ferait plafonner les tirs standards à `95 %` dès la courte portée (déjà visible sur `corpus-v2` à `85,0 %` et en banc de duel 1v1 sans couvert).
- **Ajustement suivant proposé** :
  - **Réduire le vivier / rythme de renforts de 10 % à 15 %** sur les contrats de paliers 3–5 (en ciblant notamment `ASSASSINATION` / `BOX_RETRIEVAL` / `SECURE` sans extraction à l'entrée), puis **re-cuire `public/seed_catalog.json`** via `scripts/bake-seeds.mjs --fresh` avec le nouvel équilibre (`balanceHash = 3c7b4d7f0bf7f115`).
