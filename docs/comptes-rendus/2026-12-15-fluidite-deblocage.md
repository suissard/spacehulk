# Compte rendu — Fluidité PC, retrait du vivier, tir auto et déblocage

- **Branche** : `feat/fluidite-deblocage` (depuis `main` = `c085bb2`)
- **Date** : 2026-12-15
- **Protocole de mesure** : `evaluateMissionDanger`, politique IA `prudent`, **30 simulations déterministes par mission** sur **12 missions** tirées de `public/seed_catalog.json` (6 types × 2 paliers : `T2` Standard et `T4` Critique), escouade par défaut (`Lask` Rivetier / `Zora` Chalumeau / `Gordo` Autocanon Rotatif). Une passe complémentaire sur escouade extrême (**3× Autocanon Rotatif**, 15 simulations/mission) vérifie le plafond de puissance du tir automatique.

---

## 1. Tableau d'équilibrage n° 1 — Suppression du vivier (avant / après)

Comparaison à règles identiques (post-Chantier 1 `bebd58b`, `accuracyMultiplier = 0.5`, 1 tir auto/déplacement) : **avant** (`pre-vivier`, `creaturePool` actif) vs **après** (`post-vivier`, `f6b7b8e`, `creaturePool` neutralisé, renforts par tour conservés).

| Type | Palier | Seed | Ext. entrée | `W` avant | `W` après | `L` avant | `L` après | Tours avant | Tours après | `D` avant | `D` après |
| :--- | :---: | ---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `PURGE_ROOM` | T2 | 426 | Non | 50,0 % | **50,0 %** | 53,3 % | 55,6 % | 8,00 | 8,13 | 45,25 | 45,96 |
| `PURGE_ROOM` | T4 | 2344 | Oui | 0,0 % | **0,0 %** | 100,0 % | 100,0 % | 6,03 | 5,77 | 81,31 | 81,26 |
| `KILL_COUNT` | T2 | 901 | Oui | 26,7 % | **23,3 %** | 87,8 % | 88,9 % | 8,07 | 7,73 | 68,39 | 70,15 |
| `KILL_COUNT` | T4 | 2748 | Non | 23,3 % | **16,7 %** | 85,6 % | 90,0 % | 9,13 | 8,67 | 69,31 | 73,40 |
| `BOX_RETRIEVAL` | T2 | 8 | Oui | 76,7 % | **63,3 %** | 36,7 % | 45,6 % | 12,50 | 12,33 | 30,96 | 40,08 |
| `BOX_RETRIEVAL` | T4 | 752 | Non | 6,7 % | **6,7 %** | 96,7 % | 97,8 % | 5,90 | 5,57 | 78,76 | 78,68 |
| `DEFEND` | T2 | 658 | Non | 13,3 % | **13,3 %** | 88,9 % | 90,0 % | 6,07 | 6,07 | 73,10 | 73,47 |
| `DEFEND` | T4 | 1226 | Oui | 13,3 % | **13,3 %** | 91,1 % | 91,1 % | 6,73 | 6,63 | 74,20 | 74,26 |
| `ASSASSINATION` | T2 | 3104 | Non | 10,0 % | **6,7 %** | 94,4 % | 95,6 % | 4,63 | 4,60 | 75,09 | 76,96 |
| `ASSASSINATION` | T4 | 2668 | Non | 20,0 % | **20,0 %** | 86,7 % | 86,7 % | 4,67 | 4,67 | 70,02 | 69,98 |
| `SECURE` | T2 | 18 | Oui | 16,7 % | **13,3 %** | 87,8 % | 90,0 % | 6,47 | 6,30 | 71,18 | 73,29 |
| `SECURE` | T4 | 1834 | Non | 0,0 % | **0,0 %** | 100,0 % | 100,0 % | 6,87 | 6,63 | 81,26 | 81,32 |
| **Moyenne (12)** | — | — | — | **21,4 %** | **18,9 %** | **84,1 %** | **85,9 %** | **7,09** | **6,93** | **68,23** | **69,90** |

### Verdict : les missions longues deviennent-elles infernales ?

**Non, les missions ne deviennent pas interminables ni infernales**, mais la pression de fin de partie est sensiblement plus soutenue sur les cartes longues :

- La durée moyenne n'explose pas : elle **diminue légèrement** (`7,09 → 6,93` tours) parce que le plafond d'ennemis actifs simultanés (`maxActiveSpored`) et la cadence des renforts (`reinforcePerTurn`, `reinforceRampTurn`, courbe en cloche du bruit) continuent de borner la densité du plateau.
- En moyenne sur 12 missions, la suppression du plafond de réserve coûte **`-2,5` points de victoire** (`21,4 % → 18,9 %`), **`+1,8` point de pertes** (`84,1 % → 85,9 %`) et **`+1,67` point de dangerosité** (`68,23 → 69,90`).
- L'impact se concentre logiquement sur les **missions longues** où le vivier s'épuisait auparavant vers le tour 9–12 : `BOX_RETRIEVAL T2 seed=8` (~12,4 tours, `W : 76,7 % → 63,3 %`, `D : 30,96 → 40,08`) et `KILL_COUNT T4 seed=2748` (~8,9 tours, `W : 23,3 % → 16,7 %`). Même sur `BOX_RETRIEVAL T2`, le contrat reste largement gagnable (`63,3 %`), ce qui correspond à une tension soutenue jusqu'à l'extraction sans verrouillage impossible.

---

## 2. Tableau d'équilibrage n° 2 — Tir automatique par case (`×0,3`) vs 1 tir/action (`×0,5`)

Comparaison à règles identiques (sans vivier) : **avant** (`f6b7b8e`, 1 tir max par déplacement, `accuracyMultiplier = 0.5`) vs **après** (`d2b867f`, jusqu'à 1 tir par case avancée, `accuracyMultiplier = 0.3`).

| Type | Palier | Seed | Ext. entrée | `W` avant (`×0,5`) | `W` après (`×0,3`) | `L` avant | `L` après | Tours avant | Tours après | `D` avant | `D` après |
| :--- | :---: | ---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `PURGE_ROOM` | T2 | 426 | Non | 50,0 % | **53,3 %** | 55,6 % | 53,3 % | 8,13 | 8,23 | 45,96 | 43,87 |
| `PURGE_ROOM` | T4 | 2344 | Oui | 0,0 % | **0,0 %** | 100,0 % | 100,0 % | 5,77 | 5,77 | 81,26 | 81,26 |
| `KILL_COUNT` | T2 | 901 | Oui | 23,3 % | **26,7 %** | 88,9 % | 85,6 % | 7,73 | 7,73 | 70,15 | 67,78 |
| `KILL_COUNT` | T4 | 2748 | Non | 16,7 % | **16,7 %** | 90,0 % | 90,0 % | 8,67 | 8,67 | 73,40 | 73,40 |
| `BOX_RETRIEVAL` | T2 | 8 | Oui | 63,3 % | **63,3 %** | 45,6 % | 45,6 % | 12,33 | 12,33 | 40,08 | 40,08 |
| `BOX_RETRIEVAL` | T4 | 752 | Non | 6,7 % | **6,7 %** | 97,8 % | 97,8 % | 5,57 | 5,57 | 78,68 | 78,68 |
| `DEFEND` | T2 | 658 | Non | 13,3 % | **13,3 %** | 90,0 % | 90,0 % | 6,07 | 6,07 | 73,47 | 73,47 |
| `DEFEND` | T4 | 1226 | Oui | 13,3 % | **10,0 %** | 91,1 % | 92,2 % | 6,63 | 6,50 | 74,26 | 75,94 |
| `ASSASSINATION` | T2 | 3104 | Non | 6,7 % | **6,7 %** | 95,6 % | 95,6 % | 4,60 | 4,60 | 76,96 | 76,96 |
| `ASSASSINATION` | T4 | 2668 | Non | 20,0 % | **20,0 %** | 86,7 % | 86,7 % | 4,67 | 4,67 | 69,98 | 69,98 |
| `SECURE` | T2 | 18 | Oui | 13,3 % | **13,3 %** | 90,0 % | 90,0 % | 6,30 | 6,30 | 73,29 | 73,29 |
| `SECURE` | T4 | 1834 | Non | 0,0 % | **0,0 %** | 100,0 % | 100,0 % | 6,63 | 6,63 | 81,32 | 81,32 |
| **Moyenne (12)** | — | — | — | **18,9 %** | **19,2 %** | **85,9 %** | **85,6 %** | **6,93** | **6,92** | **69,90** | **69,67** |

### Test de stress : escouade 3× Autocanon Rotatif (`accuracyMultiplier = 0.3`, 15 sims/mission)

Parce que l'escouade standard ne comporte qu'une arme directe à munitions (`Gordo`, `ROTARY_AUTOCANNON`), une mesure de stress a été effectuée avec **3 Ferrailleurs équipés d'Autocanon Rotatif** (cas maximal pour le tir automatique) :

| Type | Palier | Seed | `W` (3× lourd) | `L` (3× lourd) | Tours | `D` |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: |
| `PURGE_ROOM` *(sans chalumeau)* | T2 | 426 | 0,0 % | 66,7 % | 7,73 | 71,44 |
| `PURGE_ROOM` *(sans chalumeau)* | T4 | 2344 | 0,0 % | 37,8 % | 5,87 | 62,30 |
| `KILL_COUNT` | T2 | 901 | 60,0 % | 66,7 % | 10,80 | 47,84 |
| `KILL_COUNT` | T4 | 2748 | 33,3 % | 86,7 % | 8,47 | 65,25 |
| `BOX_RETRIEVAL` | T2 | 8 | 66,7 % | 51,1 % | 9,93 | 38,54 |
| `BOX_RETRIEVAL` | T4 | 752 | 33,3 % | 80,0 % | 6,87 | 61,50 |
| `DEFEND` | T2 | 658 | 26,7 % | 86,7 % | 7,27 | 66,72 |
| `DEFEND` | T4 | 1226 | 26,7 % | 77,8 % | 6,47 | 63,92 |
| `ASSASSINATION` | T2 | 3104 | 100,0 % | 44,4 % | 5,60 | 20,01 |
| `ASSASSINATION` | T4 | 2668 | 53,3 % | 57,8 % | 4,67 | 46,22 |
| `SECURE` | T2 | 18 | 26,7 % | 75,6 % | 8,20 | 63,14 |
| `SECURE` | T4 | 1834 | 6,7 % | 95,6 % | 7,40 | 77,71 |
| **Moyenne (12)** | — | — | **36,1 %** | **68,9 %** | **7,44** | **57,05** |
| **Moyenne 10 missions faisables** | — | — | **43,3 %** | **72,2 %** | **7,57** | **55,08** |

**Conclusion tir auto** : le réglage **`0.3`** compense exactement le passage à 1 tir/case : `W` reste quasi identique sur l'escouade standard (`18,9 % → 19,2 %`, `L : 85,9 % → 85,6 %`) et demeure nettement sous le plafond de **55–60 %** même avec trois Autocannons Rotatifs (`W = 36,1 %`, `43,3 %` hors `PURGE_ROOM`, `L = 68,9 %`). Il n'est pas nécessaire de descendre en dessous de `0.3`.

---

## 3. Tableau d'équilibrage n° 3 — Bilan global (`main` `c085bb2` → `HEAD`)

Comparaison entre la référence `main` (`c085bb2`, mesurée dans `docs/comptes-rendus/2026-12-15-avancer-tirer-auto.md`) et l'état final de la branche `feat/fluidite-deblocage` (cumulant les chantiers 1, 2 et 3).

| Type | Palier | Seed | `W` `main` | `W` final | `L` `main` | `L` final | Tours `main` | Tours final | `D` `main` | `D` final |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `PURGE_ROOM` | T2 | 426 | 53,3 % | **53,3 %** | 40,0 % | 53,3 % | 8,87 | 8,23 | 39,81 | 43,87 |
| `PURGE_ROOM` | T4 | 2344 | 6,7 % | **0,0 %** | 92,2 % | 100,0 % | 6,03 | 5,77 | 75,80 | 81,26 |
| `KILL_COUNT` | T2 | 901 | 53,3 % | **26,7 %** | 75,6 % | 85,6 % | 10,20 | 7,73 | 53,20 | 67,78 |
| `KILL_COUNT` | T4 | 2748 | 43,3 % | **16,7 %** | 70,0 % | 90,0 % | 9,90 | 8,67 | 55,94 | 73,40 |
| `BOX_RETRIEVAL` | T2 | 8 | 76,7 % | **63,3 %** | 30,0 % | 45,6 % | 12,93 | 12,33 | 29,04 | 40,08 |
| `BOX_RETRIEVAL` | T4 | 752 | 13,3 % | **6,7 %** | 93,3 % | 97,8 % | 6,33 | 5,57 | 74,69 | 78,68 |
| `DEFEND` | T2 | 658 | 20,0 % | **13,3 %** | 85,6 % | 90,0 % | 6,23 | 6,07 | 69,25 | 73,47 |
| `DEFEND` | T4 | 1226 | 50,0 % | **10,0 %** | 61,1 % | 92,2 % | 7,37 | 6,50 | 48,40 | 75,94 |
| `ASSASSINATION` | T2 | 3104 | 26,7 % | **6,7 %** | 85,6 % | 95,6 % | 5,17 | 4,60 | 65,10 | 76,96 |
| `ASSASSINATION` | T4 | 2668 | 26,7 % | **20,0 %** | 83,3 % | 86,7 % | 5,00 | 4,67 | 65,78 | 69,98 |
| `SECURE` | T2 | 18 | 23,3 % | **13,3 %** | 80,0 % | 90,0 % | 7,23 | 6,30 | 65,77 | 73,29 |
| `SECURE` | T4 | 1834 | 0,0 % | **0,0 %** | 100,0 % | 100,0 % | 7,07 | 6,63 | 81,26 | 81,32 |
| **Moyenne (12)** | — | — | **32,8 %** | **19,2 %** | **74,7 %** | **85,6 %** | **7,69** | **6,92** | **60,34** | **69,67** |

### Décomposition honnête de l'écart global (`W : 32,8 % → 19,2 %`)

1. **Chantier 1 — Invite PC limitée au moment critique et 1×/tour** (`32,8 % → 21,4 %`, **`-11,4` pts**) : c'est le facteur principal sur le simulateur IA. Auparavant, le bot `prudent` dépensait ses PC à distance 2–3 sur plusieurs pas ennemis d'un même tour, ce qui lui servait de pseudo-État d'Alerte gratuit à distance. Désormais, les PC en réaction ne s'ouvrent qu'au contact (portée d'attaque réelle) et une seule fois par tour ; la défense à distance repose sur le véritable État d'Alerte (Overwatch).
2. **Chantier 2 — Suppression du vivier** (`21,4 % → 18,9 %`, **`-2,5` pts**) : retrait de l'épuisement de réserve, sensible surtout sur les missions longues.
3. **Chantier 3 — Tir auto par case × 0,3** (`18,9 % → 19,2 %`, **`+0,3` pt**) : quasiment neutre sur l'escouade standard.

---

## 4. Parcours de déblocage vérifié étape par étape (armes et armures)

Vérifié automatiquement de bout en bout dans `src/economy/__tests__/unlockProgressionFlow.test.ts` sur `buildUnlockTimeline`, `getUnlockedLoadoutList`, `getUnlockedArmorList`, `getFilteredMemberWeapons`, `getFilteredMemberArmors`, `computeAvailableShopKits`, `HomePage`, `MissionsPage`, `TimelinePage` et `SquadPage` :

| Étape (contrats réussis) | Armes / rôles débloqués (chronologie = magasin = sélecteur) | Armures débloquées (chronologie = armurerie = sélecteur) | Écart chronologie ↔ magasin |
| :--- | :--- | :--- | :---: |
| **Départ (0)** | `HEAVY_RIVETER` (Rivetier Lourd), `FOREMAN_CUTTER` (Découpeuse Chef) | `LIGHT` (Pétrel), `MEDIUM` (Bastion), `HEAVY` (Cargo MK-IV) | **0** |
| **Contrat 1** | + **`TORCH_PURGER`** (Chalumeau Industriel, châssis `HEAVY` requis) | `LIGHT`, `MEDIUM`, `HEAVY` *(prochain jalon : `SUPER_HEAVY` dans 1 contrat)* | **0** |
| **Contrat 2** | + **`BREACH_SAW`** (Scie Circulaire, châssis `LIGHT`+) | + **`SUPER_HEAVY`** (Colosse) — **4/4 armures débloquées** | **0** |
| **Contrat 3** | Inchangé (`HEAVY_RIVETER`, `FOREMAN_CUTTER`, `TORCH_PURGER`, `BREACH_SAW`) | `LIGHT`, `MEDIUM`, `HEAVY`, `SUPER_HEAVY` | **0** |
| **Contrat 4** | + **`PULSE_CARBINE`** (Carabine à Impulsions, châssis `LIGHT`+) | `LIGHT`, `MEDIUM`, `HEAVY`, `SUPER_HEAVY` | **0** |
| **Contrat 5 (mission 6, mode invité)** | 5 armes débloquées (identique contrat 4, prochaine : `ROTARY_AUTOCANNON` dans 1 contrat) — **bug mode `guest` résolu** | 4/4 armures disponibles en mode invité comme en local | **0** |
| **Contrat 6** | + **`ROTARY_AUTOCANNON`** (Autocanon Rotatif, châssis `HEAVY` requis) | 4/4 armures disponibles | **0** |

### Vérifications complémentaires exécutées

- **Changement d'armure immédiat** (contrat 6) : passer de `MEDIUM` à `HEAVY` fait apparaître instantanément `TORCH_PURGER` et `ROTARY_AUTOCANNON` dans la liste des armes compatibles ; passer de `HEAVY` à `LIGHT` masque immédiatement les armes lourdes tout en conservant `HEAVY_RIVETER`, `BREACH_SAW` et `PULSE_CARBINE`.
- **Préservation de la progression existante** : un joueur possédant déjà une clé historique `classic:mission1` qui valide `proc:2` atteint bien `2` contrats et débloque `SUPER_HEAVY` + `BREACH_SAW` sur `TimelinePage` et `SquadPage` sans perte de progression.

---

## 5. Limites connues

- **Bot IA `prudent` et réactions PC** : l'IA d'évaluation `prudent` n'a pas été réécrite pour placer davantage d'États d'Alerte en compensation de la restriction des invites PC. Un joueur humain qui anticipe avec l'État d'Alerte subit une baisse de `W` bien moindre que les `-11,4` pts mesurés sur le bot, mais une future passe d'ajustement de l'IA `prudent` (ou du calibrage des paliers T4) pourra réévaluer les scores `D` du catalogue `public/seed_catalog.json`.
- **Échos non révélés sur l'aperçu de déplacement** : `planSalvagerMove` prédit les `0..3` tirs automatiques contre les Sporulés déjà révélés sur le plateau, sans spéculer sur le contenu aléatoire d'un Écho non dévoilé. Si un Écho de taille `1` se révèle pendant le trajet, le tir automatique part à l'exécution ; si un Écho de taille `≥ 2` demande un placement manuel, le trajet s'interrompt avant le tir.
- **Compatibilité descendante `creaturePool`** : les types et champs `@deprecated` restent tolérés à la désérialisation des sauvegardes `v2`–`v4` mais sont totalement ignorés en jeu ; ils pourront être supprimés lors d'une future montée de version majeure du schéma de sauvegarde.
- **Synchronisation serveur en mode connecté** : en mode `online` authentifié PocketBase, `shopProgression` repose sur `serverState.validatedMissions` (aligné avec les hooks serveur `economy.pb.js`) afin que la chronologie n'annonce jamais un objet que le serveur refuserait à l'achat.
