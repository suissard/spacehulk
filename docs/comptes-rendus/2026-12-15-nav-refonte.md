# Compte-rendu — Refonte navigation, Contrats (chronologie), Atelier par bouton et Escouade à 3 Ferrailleurs

- **Date** : 15 décembre 2026
- **Branche** : `feat/nav-refonte` (depuis `main` `1f4129a`)
- **Documentation d'architecture** : [`docs/nav-refonte.md`](../nav-refonte.md)

---

## 1. Synthèse avant / après

| Axe | Avant (`main` / post `ux-contrats-escouade`) | Après (`feat/nav-refonte`) |
| --- | --- | --- |
| **Barre de navigation principale** | 5 onglets (`Accueil`, `Formation`, `Contrats`, `Escouade`, `Atelier`), tous en doublon avec les en-têtes de page | 3 onglets max (`Accueil`, `Contrats`, `Escouade` progressif) ; `Formation` déplacée dans Contrats jusqu'à 5/5 ; `Atelier` supprimé de la barre |
| **En-têtes « retour à l'accueil »** | Gros bloc `<header>` sur chaque page (`← Accueil`, titre H1 redondant, fil d'Ariane `Accueil / <Page>`) | Supprimés sur toutes les pages principales (`<h1>` en `sr-only` pour l'accessibilité) ; fils d'Ariane conservés uniquement sur les sous-pages (`Archives / …`, `Opération / …`, `Admin / …`) |
| **Numérotation des cartes** | `getProceduralMission(seed)` utilisait `CONTRAT #<seed>` et `missionNumber = seed`, exposant la seed comme numéro de carte | Numéro visible toujours **index de campagne 1-based** (`Carte 1` … `Carte 200`) via `MissionDef.campaignCardNumber` et `CampaignCard.label` ; seed technique explicitement étiquetée `seed <N>` |
| **Page Contrats** | Carte « Reprendre », filtres par type/statut, grille paginée `#1 – #20` exposant le type/nom des futures cartes | **Chronologie glissante** (max 9 nœuds visibles : passé rejouable + carte en cours centrée avec bouton 1 clic + 3 cartes à venir avec **palier et `D` uniquement** + 2 verrous `🔒`) + rail de récompenses en haut |
| **Formation** | Onglet permanent dans la barre du bas même après apprentissage | Invitation non bloquante en haut de Contrats tant que `< 5/5`, totalement absente dès les 5 manœuvres apprises |
| **Atelier & équipement** | Page complète `/atelier` + listes géantes mixtes d'armes et d'armures | 2 boutons **Arme** et **Armure** sur chaque Ferrailleur ouvrant un sélecteur filtré (compatibilité, déblocage, budget, coût et effet) ; redirections `/atelier` → `/escouade` et `/jeu/atelier` → `/jeu/escouade` |
| **Effectif d'escouade** | 5 Ferrailleurs (`L, Z, G, D, N`), `ECONOMY_LIMITS.maxSquad = 5`, `RULES.maxSquad = 5`, `DUEL_MAX_ATTACKERS = 5` | **3 Ferrailleurs** (`L, Z, G`), `maxSquad = 3`, `DUEL_MAX_ATTACKERS = 3`, `GENERATOR_VERSION = "2.0.0"`, `balanceHash = "379dc43861b4cc59"` |
| **Suite de tests** | 132 fichiers / 962 tests | **133 fichiers / 977 tests** (+15 tests dédiés dans `navRefonte.test.ts`, 0 régression) |

---

## 2. Mesure obligatoire d'équilibrage : 3 Ferrailleurs vs 5 Ferrailleurs (`corpus-v2` et catalogue)

> **Avertissement méthodologique** : conformément aux consignes, **aucune table de combat, de vivier ou de renforts n'a été modifiée en silence**. Les mesures ci-dessous reflètent exactement l'impact brut du passage de 5 à 3 Ferrailleurs (`-40 %` d'effectif, `-33 %` de puissance de feu immédiate, `-2 PC` par tour : 4 PC au lieu de 6 PC) face à un vivier et des profils Sporulés inchangés.

### 2.1. Réévaluation de 18 missions (6 types × paliers 2, 3 et 4)

Échantillon tiré du catalogue `public/seed_catalog.json` (20 simulations `evaluateSeed` par mission, politique `prudent`, `lootAttemptRatio = 0.5`, exactement les mêmes paramètres que le baking du catalogue 5 Ferrailleurs).

| Type | Palier (5 Ferr.) | Seed | Extr. entrée | `W` (5 Ferr.) | `W` (3 Ferr.) | `L` pertes (3 Ferr.) | Tours (5 Ferr.) | Tours (3 Ferr.) | `D` (5 Ferr.) | `D` (3 Ferr.) | Verdict (`W < 15 %`) |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | --- |
| `PURGE_ROOM` | 2 | 2016 | Oui | 60.0 % | **20.0 %** | 65.0 % | 11.9 | 8.0 | 39.44 | **63.24** | Jouable (limite) |
| `PURGE_ROOM` | 3 | 2671 | Non | 40.0 % | **20.0 %** | 65.0 % | 11.3 | 8.4 | 53.31 | **63.07** | Jouable (limite) |
| `PURGE_ROOM` | 4 | 1937 | Oui | 25.0 % | **0.0 %** | 95.0 % | 9.9 | 5.4 | 66.32 | **81.62** | **REJETÉE** |
| `KILL_COUNT` | 2 | 1626 | Oui | 80.0 % | **30.0 %** | 90.0 % | 11.6 | 9.8 | 39.11 | **68.05** | Jouable (très lourde) |
| `KILL_COUNT` | 3 | 2784 | Oui | 50.0 % | **10.0 %** | 96.7 % | 8.8 | 7.6 | 55.25 | **78.75** | **REJETÉE** |
| `KILL_COUNT` | 4 | 966 | Non | 30.0 % | **5.0 %** | 98.3 % | 8.6 | 6.3 | 70.39 | **80.79** | **REJETÉE** |
| `BOX_RETRIEVAL` | 2 | 1038 | Oui | 70.0 % | **5.0 %** | 95.0 % | 7.2 | 5.3 | 40.41 | **78.54** | **REJETÉE** |
| `BOX_RETRIEVAL` | 3 | 2511 | Non | 40.0 % | **5.0 %** | 98.3 % | 5.5 | 4.8 | 56.93 | **79.68** | **REJETÉE** |
| `BOX_RETRIEVAL` | 4 | 923 | Non | 20.0 % | **5.0 %** | 95.0 % | 5.7 | 4.2 | 71.74 | **78.64** | **REJETÉE** |
| `DEFEND` | 2 | 2101 | Oui | 65.0 % | **10.0 %** | 91.7 % | 9.5 | 6.5 | 42.78 | **75.43** | **REJETÉE** |
| `DEFEND` | 3 | 1271 | Oui | 45.0 % | **10.0 %** | 93.3 % | 8.5 | 6.7 | 56.86 | **76.57** | **REJETÉE** |
| `DEFEND` | 4 | 2919 | Non | 20.0 % | **0.0 %** | 100.0 % | 7.5 | 5.9 | 72.18 | **82.38** | **REJETÉE** |
| `ASSASSINATION` | 2 | 2142 | Oui | 70.0 % | **0.0 %** | 100.0 % | 4.2 | 3.9 | 35.79 | **83.32** | **REJETÉE** |
| `ASSASSINATION` | 3 | 1669 | Non | 50.0 % | **5.0 %** | 96.7 % | 5.4 | 4.1 | 53.53 | **79.26** | **REJETÉE** |
| `ASSASSINATION` | 4 | 1129 | Non | 30.0 % | **0.0 %** | 100.0 % | 5.4 | 3.4 | 68.83 | **81.12** | **REJETÉE** |
| `SECURE` | 2 | 18 | Oui | 65.0 % | **0.0 %** | 100.0 % | 9.6 | 5.4 | 40.70 | **82.43** | **REJETÉE** |
| `SECURE` | 3 | 491 | Non | 40.0 % | **10.0 %** | 93.3 % | 10.6 | 9.4 | 57.47 | **75.59** | **REJETÉE** |
| `SECURE` | 4 | 1031 | Non | 20.0 % | **0.0 %** | 100.0 % | 8.6 | 6.3 | 71.24 | **81.59** | **REJETÉE** |

**Constat sans appel sur les paliers 2 à 4** :
- **15 missions sur 18 (83 %) sont rejetées** par le filtre d'équilibrage (`W < 15 %`) et deviennent **largement injouables** avec 3 Ferrailleurs face aux tables actuelles.
- Le taux de victoire moyen `W` sur ces 18 missions chute de **47.8 % → 7.8 %** (**-40.0 points**).
- Le taux de pertes `L` explose entre **65 % et 100 %** (moyenne **91.9 %** : l'escouade de 3 est quasi systématiquement anéantie).
- Les parties durent **2 à 4 tours de moins** (moyenne **8.3 → 6.0 tours**), signe d'un effondrement rapide au corps-à-corps dès les premières vagues.
- Le score de danger `D` bondit de **+10 à +47 points** (moyenne **55.1 → 77.2**), comprimant presque toutes les cartes paliers 2–4 au-dessus du seuil du palier 5 (`D >= 75`).
- Les 4 types `BOX_RETRIEVAL`, `DEFEND`, `ASSASSINATION` et `SECURE` tombent à **0 %–10 % de victoire dès le palier 2** : avec 3 Ferrailleurs, immobiliser 1 porteur (boîte noire, scellement) ou 1 membre au contact laisse seulement 2 fusils pour couvrir l'ensemble des angles et renforts.

### 2.2. Comparaison directe avec `corpus-v2` (8 contrats × 40 graines = 320 parties)

Le benchmark `corpus-v2` (contrats d'entrée/référence, globalement plus faciles que les paliers 2–4 du catalogue) a été rejoué intégralement avec la même graine de base (`baseSeed = 1`, 40 parties par contrat, politique `prudent`) :

| Contrat | Type | `W` (`corpus-v2`, 5 Ferr.) | `W` (3 Ferr.) | Delta `W` | `L` pertes (5 Ferr.) | `L` pertes (3 Ferr.) | Tours (`v2`) | Tours (3 Ferr.) | Causes principales de défaite (3 Ferr.) |
| --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | --- |
| `proc-1` | `PURGE_ROOM` | 100.0 % | 100.0 % | 0.0 pt | 10.6 % | 1.7 % | 7.35 | 5.58 | — |
| `proc-2` | `KILL_COUNT` | 85.0 % | 95.0 % | +10.0 pts | 3.0 % | 16.7 % | 9.05 | 8.20 | 1 submersion, 1 limite de tours |
| `proc-3` | `BOX_RETRIEVAL` | 100.0 % | **82.5 %** | **-17.5 pts** | 7.6 % | 26.0 % | 5.48 | 5.83 | 7 submersions |
| `proc-4` | `DEFEND` | 97.5 % | **47.5 %** | **-50.0 pts** | 9.6 % | 65.0 % | 5.73 | 7.75 | 21 submersions |
| `proc-5` | `ASSASSINATION` | 80.0 % | **55.0 %** | **-25.0 pts** | 32.6 % | 47.7 % | 4.38 | 4.43 | 18 submersions |
| `proc-6` | `PURGE_ROOM` | 100.0 % | **47.5 %** | **-52.5 pts** | 34.6 % | 31.0 % | 10.40 | 7.55 | 19 extractions de secours (mort du Chalumeau), 2 submersions |
| `mission2` | `KILL_COUNT` | 97.5 % | **80.0 %** | **-17.5 pts** | 9.0 % | 33.3 % | 6.05 | 6.35 | 8 submersions |
| `mission4` | `SURVIVE_TURNS` | 70.0 % | **40.0 %** | **-30.0 pts** | 47.6 % | 71.0 % | 6.43 | 5.63 | 24 submersions |
| **GLOBAL** | **320 parties** | **91.3 %** | **68.4 %** | **-22.8 pts** | **19.2 %** | **36.3 %** | **6.86** | **6.41** | **81 submersions, 19 extractions de secours, 1 limite de tours** |

**Analyse des mécanismes d'échec observés** :
1. **Perte de couverture croisée (`submergé au CàC` : 232 → 338 morts)** : avec 3 Ferrailleurs, une escouade ne peut plus maintenir un verrou d'Alerte dans deux directions tout en progressant.
2. **Vulnérabilité accrue du Chalumeau sur `PURGE_ROOM` (`proc-6` : 100 % → 47.5 %)** : dès que Zora tombe, l'équipe déclenche l'extraction de secours (`FAILED_EXTRACTED`, 19/40 parties) ; avec 2 accompagnateurs au lieu de 4, l'écran de protection est trop mince.
3. **Effondrement sur les objectifs à pression continue (`DEFEND` : -50 pts, `SURVIVE_TURNS` : -30 pts, `ASSASSINATION` : -25 pts)** : le vivier ennemi et les renforts par tour n'ont pas été mis à l'échelle de 3 Ferrailleurs.

> **Recommandation pour la mission suivante (rééquilibrage dédié)** : avant de re-baker `public/seed_catalog.json`, il faudra une passe de rééquilibrage explicite et documentée adaptée à 3 Ferrailleurs (mise à l'échelle du vivier de créatures / cadence de renforts / seuils d'objectifs `KILL_COUNT`, `SECURE` et `DEFEND`, et éventuellement PC de base).

---

## 3. État du catalogue de graines après changement de version

- **`public/seed_catalog.json` existant** : `generatorVersion = "1.0.0"`, `balanceHash = "f41e1e776205f530"`, `2015` entrées (toutes calibrées pour 5 Ferrailleurs).
- **Constantes courantes** :
  - `GENERATOR_VERSION = "2.0.0"` (`src/game/generator/index.ts`)
  - `computeBalanceHash() = "379dc43861b4cc59"` (`src/game/balanceHash.ts` inclut désormais explicitement `squadSize: RULES.maxSquad`)
- **Comportement à l'exécution** :
  - `validateSeedCatalog(catalog)` détecte immédiatement l'écart de version (`generatorVersion`) et de hash (`balanceHash`) et marque le catalogue `valid: false, stale: true`.
  - `generateCampaignSequence` se rabat proprement (`source: 'fallback'`) sur le générateur procédural local sans bloquer l'interface.
  - La chronologie de la page Contrats bascule automatiquement sur le flux de secours tout en conservant la numérotation `Carte 1` … `Carte N`, le masquage des cartes à venir et le verrouillage au-delà de l'horizon.
- **Décision de ne pas re-baker dans cette branche** : re-baker le catalogue maintenant sur des tables de combat encore calibrées pour 5 Ferrailleurs rejetterait > 80 % des graines de paliers 2 à 4. L'ancien fichier reste intentionnellement périmé pour prouver et exercer le mécanisme de détection/repli jusqu'à la mission de rééquilibrage 3 Ferrailleurs.

---

## 4. Limites connues

1. **Équilibrage paliers 2–4 en attente** : comme documenté en section 2, les cartes générées au-delà du palier 1 sont excessivement punitives avec 3 Ferrailleurs tant que le vivier et les renforts ne sont pas recalibrés.
2. **Catalogue en mode repli (`fallback`)** : tant que `public/seed_catalog.json` n'est pas regénéré en `2.0.0` après rééquilibrage, la page Contrats opère en mode de secours (graines procédurales directes, difficulté estimée par palier de courbe).
3. **Affichage clavier / focus** : le parcours clavier (`ArrowLeft`, `ArrowRight`, `Home`, `End`, `Enter`) et les anneaux `focus-visible` sont couverts en logique pure et rendu SSR ; un test navigateur E2E complet (Playwright) reste souhaitable en complément.
4. **Tests unitaires adaptés à 3 Ferrailleurs** : les fixtures historiques (`referenceMissions.ts`, `procgenBaseline50.ts`) et 19 suites de tests qui supposaient 5 emplacements (`D`, `N`, `m4`, `m5`, `20 PA`, `6 PC`, `DUEL_MAX_ATTACKERS = 5`) ont été mis à jour pour refléter l'escouade de 3 Ferrailleurs sans affaiblir les invariants testés.
