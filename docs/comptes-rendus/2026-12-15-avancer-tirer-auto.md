# Compte rendu — Tir automatique en avançant et retrait du bouton manuel

- **Branche** : `feat/avancer-tirer-auto` (depuis `main` = `0f4abab`)
- **Date** : 2026-12-15
- **Commits** :
  - `feat(combat)` : déclenchement automatique en `FWD` / `DIAG_L` / `DIAG_R` pour les armes directes à munitions (`mode === 'DIRECT'` et `ammo !== null`), 1 tir max par déplacement au 1er pas visible, choix de cible déterministe, prévision dans `planSalvagerMove` / `computeSalvagerReachableTiles`.
  - `feat(ui)` : retrait du bouton `shoot-and-move` (« Avance & Tir ») de l'interface et du Codex, annonce visuelle + bandeau du tir automatique sur l'aperçu de déplacement, signalement « Lourde · Tir auto » sur les fiches d'armes et d'unités.
  - `test(combat)` : couverture complète des 9 cas de test (moteur, bornes, choix de cible, IA et UI).

---

## 1. Évaluation d'équilibrage avant / après (12 missions : 6 types × 2 paliers)

Protocole : **30 simulations déterministes par mission** (`evaluateMissionDanger`, politique `prudent`, escouade par défaut `Lask` Rivetier / `Zora` Chalumeau / `Gordo` Autocanon Rotatif) sur 12 graines tirées du catalogue (`public/seed_catalog.json`), réparties sur les **6 types de mission** et **2 paliers** (`Palier 2 · Standard` et `Palier 4 · Critique`).

| Type | Palier | Seed | Ext. | `W` avant | `W` après | `L` avant | `L` après | Tours avant | Tours après | `D` avant | `D` après |
| :--- | :---: | ---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `PURGE_ROOM` | T2 | 426 | Oui | 53,3 % | **53,3 %** | 37,8 % | 40,0 % | 8,97 | 8,87 | 39,13 | 39,81 |
| `PURGE_ROOM` | T4 | 2344 | Oui | 6,7 % | **6,7 %** | 92,2 % | 92,2 % | 6,03 | 6,03 | 75,80 | 75,80 |
| `KILL_COUNT` | T2 | 901 | Oui | 50,0 % | **53,3 %** | 70,0 % | 75,6 % | 9,63 | 10,20 | 53,17 | 53,20 |
| `KILL_COUNT` | T4 | 2748 | Oui | 43,3 % | **43,3 %** | 70,0 % | 70,0 % | 9,90 | 9,90 | 55,94 | 55,94 |
| `BOX_RETRIEVAL` | T2 | 8 | Oui | 76,7 % | **76,7 %** | 30,0 % | 30,0 % | 12,93 | 12,93 | 29,04 | 29,04 |
| `BOX_RETRIEVAL` | T4 | 752 | Non | 13,3 % | **13,3 %** | 93,3 % | 93,3 % | 6,33 | 6,33 | 74,69 | 74,69 |
| `DEFEND` | T2 | 658 | Non | 20,0 % | **20,0 %** | 85,6 % | 85,6 % | 6,23 | 6,23 | 69,25 | 69,25 |
| `DEFEND` | T4 | 1226 | Oui | 53,3 % | **50,0 %** | 57,8 % | 61,1 % | 7,40 | 7,37 | 45,86 | 48,40 |
| `ASSASSINATION` | T2 | 3104 | Oui | 26,7 % | **26,7 %** | 85,6 % | 85,6 % | 5,17 | 5,17 | 65,10 | 65,10 |
| `ASSASSINATION` | T4 | 2668 | Oui | 26,7 % | **26,7 %** | 83,3 % | 83,3 % | 5,00 | 5,00 | 65,78 | 65,78 |
| `SECURE` | T2 | 18 | Oui | 23,3 % | **23,3 %** | 80,0 % | 80,0 % | 7,23 | 7,23 | 65,77 | 65,77 |
| `SECURE` | T4 | 1834 | Non | 0,0 % | **0,0 %** | 100,0 % | 100,0 % | 7,07 | 7,07 | 81,26 | 81,26 |
| **Moyenne (12)** | — | — | — | **32,8 %** | **32,8 %** | **73,8 %** | **74,7 %** | **7,66** | **7,69** | **60,07** | **60,34** |

### Banc de calibration `corpus-v2` (8 contrats × 40 graines = 320 parties)

| Contrat | Type | `W` avant | `W` après | Pertes moy. avant | Pertes moy. après | Tours avant | Tours après |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `proc-1` | `PURGE_ROOM` | 100,0 % | **100,0 %** | 0,00 | 0,00 | 4,68 | 4,68 |
| `proc-2` | `KILL_COUNT` | 97,5 % | **97,5 %** | 0,18 | 0,18 | 7,75 | 7,75 |
| `proc-3` | `BOX_RETRIEVAL` | 100,0 % | **100,0 %** | 0,15 | 0,15 | 5,18 | 5,18 |
| `proc-4` | `DEFEND` | 65,0 % | **65,0 %** | 1,40 | 1,40 | 8,48 | 8,48 |
| `proc-5` | `ASSASSINATION` | 75,0 % | **75,0 %** | 1,40 | 1,40 | 4,63 | 4,63 |
| `proc-6` | `PURGE_ROOM` | 77,5 % | **80,0 %** | 0,70 | 0,63 | 9,38 | 9,28 |
| `mission2` | `KILL_COUNT` | 97,5 % | **97,5 %** | 0,35 | 0,35 | 6,93 | 6,93 |
| `mission4` | `SURVIVE_TURNS` | 67,5 % | **67,5 %** | 1,48 | 1,48 | 6,40 | 6,40 |
| **Global `corpus-v2`** | — | **85,0 %** | **85,3 %** | **0,71** | **0,70** | **6,68** | **6,66** |

Diagnostics `corpus-v2` : `refusals = 0`, `forcedEnds = 0` (aucun blocage ni boucle de planification IA).

### Analyse de l'impact sur l'équilibrage
- **Le jeu ne devient pas trop facile** : sur les 12 missions procédurales, la moyenne de victoire `W` reste stable à **32,8 %** (très en dessous du seuil d'alerte de `70 %`), la dangerosité moyenne `D` passe de `60,07` à `60,34`, et les pertes moyennes de `73,8 %` à `74,7 %`. Une seule mission dépasse 70 % (`BOX_RETRIEVAL T2 seed=8` à `76,7 %`), déjà au même niveau avant modification.
- **Note sur `corpus-v2`** : le taux global sur `corpus-v2` est de **85,3 %** (`+0,3` pt par rapport aux `85,0 %` déjà mesurés avant modification sur `main`), ce niveau supérieur à `70 %` étant dû au rééquilibrage antérieur sur ces 8 cartes historiques et non au tir automatique en avançant.
- **Pourquoi l'écart avant/après est contenu** :
  1. Un seul membre de l'escouade standard (`Gordo`, `ROTARY_AUTOCANNON`) porte une arme directe à munitions (`ammo !== null`).
  2. La précision réduite (`accuracyMultiplier: 0.5`) et la consommation d'une munition limitent l'avantage brut, tout en laissant le tir posé (`1 PA`, `×1.0`) nettement plus fiable.
  3. L'IA escouade (`prudent`) n'est pas incitée à avancer pour tirer gratuitement : elle privilégie le tir à l'arrêt et l'État d'Alerte lorsqu'un ennemi est déjà en vue.
- **Réglage de repli (non appliqué unilatéralement)** : si de futures compositions d'escouade multi-armes lourdes faisaient monter `W` au-delà de `70 %`, passer `RULES.moveAndShoot.accuracyMultiplier` de `0.5` à `0.35` suffirait à tempérer l'effet sans toucher au coût en PA.

---

## 2. Tests ajoutés et vérifications

### Nouveaux tests (`src/game/__tests__/autoMoveFire.test.ts` & `src/components/__tests__/autoMoveFireUi.test.ts`)
1. **Arme à munitions + ennemi en vue + déplacement avant** (`FWD`) : `1` tir, `-1` munition, `0` PA supplémentaire, journal `Tir auto — Autocanon`, précision `×0,5` vérifiée.
2. **Déplacement diagonal** (`DIAG_L` / `DIAG_R`) : déclenchement automatique identique.
3. **Recul ou rotation sur place** (`BACK`, `BACK_L`, `BACK_R`, `TURN_SALVAGER`) : aucun tir, munitions intactes.
4. **Aucun ennemi en vue** (couloir vide ou ennemi hors arc frontal) : aucun tir.
5. **Arme sans limite de munitions** (`HEAVY_RIVETER`, `PULSE_CARBINE`) et **arme de zone** (`TORCH_PURGER`) : aucun tir automatique.
6. **Arme vide (`ammo = 0`) ou enrayée (`jammed = true`)** : aucun tir, déplacement exécuté normalement sans blocage.
7. **Déplacement de 3 cases** (`MOVE_TO_TILE`) avec ennemis visibles : **un seul** tir au total, déclenché au **premier pas** (`(5,8)` et non `(7,8)`).
8. **Choix de cible déterministe** (sans aléatoire) : plus proche → meilleure chance de toucher (`spored_creeper` esquive 24 % vs `spored_host` esquive 12 %) → plus blessé (`10 PV` vs `28 PV`).
9. **Stabilité IA** : `playSalvagerTurn` avec `ROTARY_AUTOCANNON` termine proprement (`forcedEnd = false`, `refusals = []`).
10. **Interface** : `shoot-and-move` absent de `getVisibleControlIds` et `actionVariants`, fiches d'arme (`getLoadoutCardBadges`, `getLoadoutStatRows`, `LOADOUT_CATALOG`, `describeWeaponRules`, `UnitDetailSheet`) signalant les armes lourdes, et aperçu de déplacement (`planSalvagerMove`, `computeSalvagerReachableTiles`) annonçant `autoShot` / `triggersAutoShot`.

---

## 3. Limites connues

- **Échos non révélés sur le trajet** : l'aperçu de déplacement (`planSalvagerMove`) annonce le tir automatique contre les Sporulés déjà révélés sur la carte sans spéculer sur le contenu aléatoire d'un Écho (`Blip`) qui se révélerait en chemin. Si un Écho de taille `1` se convertit en Sporulé sur un pas avant, le tir automatique part tout de même à l'exécution ; si un Écho de taille `≥ 2` déclenche un placement manuel (`state.placement`), le déplacement s'interrompt avant tout tir pour laisser le joueur placer les Sporulés.
- **Armes de zone (`TORCH_PURGER`, `THERMAL_LANCE`)** : bien qu'elles possèdent `ammo !== null`, elles restent exclues du tir automatique car elles saturent une section entière (tir ami et feu persistant) et ne visent pas une cible individuelle.
- **`SHOOT_AND_MOVE` conservée dans le moteur** : l'action reste gérée par `dispatchGameAction` pour préserver la compatibilité des sauvegardes et des tests historiques, mais n'est plus exposée dans l'interface.
