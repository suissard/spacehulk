# Cahier des Charges Technique : Intégration d'un Générateur Procédural et Simulateur de Difficulté (Type Space Hulk)

> **Destinataire :** Agent IA Développeur  
> **Contexte :** Intégration dans une **base de code de jeu existante** (approche non intrusive et rétrocompatible).  
> **Objectif :** Concevoir et brancher un module de génération procédurale déterministe de niveaux sur grille, couplé à un évaluateur par simulation *headless* réutilisant les règles du jeu existant, afin de produire un catalogue léger de `seeds` classées par difficulté progressive sans sauvegarder la géométrie des cartes.

---

## 0. Phase Préalable Obligatoire : Audit de la Base de Code Existante

Avant d'écrire toute logique de génération ou de simulation, l'agent IA **doit** explorer le dépôt existant et produire un court mapping technique identifiant :

1. **Représentation de la carte :** Format actuel des tuiles, murs, portes, zones de déploiement, points d'apparition ennemis (`spawn`), objets ramassables et mécaniques de chargement de niveau.
2. **Moteur de règles et de combat :** Emplacement du calcul de pathfinding (A*), des lignes de vue (LoS), des Points d'Action (PA), de l'Overwatch, des déplacements et de la résolution des attaques.
3. **Couplage Moteur / Rendu :** Déterminer si la logique de tour de jeu est déjà découplée du rendu (UI, animations, audio, timers moteur) ou si une couche d'abstraction *headless* est nécessaire.
4. **Sources d'aléatoire existantes :** Identifier tous les appels non déterministes (`Math.random`, RNG moteur global, itérations sur dictionnaires non ordonnés) présents dans les règles qui seront appelées en simulation.
5. **Système d'objectifs actuel :** Vérifier quels objectifs parmi les 6 requis existent déjà dans le code et lesquels devront être étendus ou ajoutés.

> **Règle d'or d'intégration :** Ne jamais dupliquer une mécanique ou une règle de combat qui existe déjà dans le jeu. Réutiliser les structures et les calculs métier existants via des interfaces/adaptateurs afin d'éviter toute dérive entre la simulation et le jeu réel.

---

## 1. Principes Directeurs et Contraintes d'Intégration

1. **Rétrocompatibilité stricte :** Les niveaux statiques/existants, les sauvegardes et les modes de jeu actuels doivent continuer à fonctionner sans régression. Le système procédural s'ajoute comme une nouvelle source de chargement de niveau (`LevelSource`).
2. **Déterminisme absolu :** À version de générateur et d'équilibrage égale, une même `seed` (et un même type de mission) doit reconstruire exactement la même carte et les mêmes entités, quelle que soit la plateforme.
3. **Stockage minimaliste :** Aucune grille de tuiles n'est enregistrée sur disque. Le résultat du pré-calcul est un fichier d'index léger (`seed_catalog.json`) ne contenant que des `seeds` et leurs métadonnées de difficulté.
4. **Isolation par adaptateurs :** Le cœur du générateur travaille sur un modèle intermédiaire propre (`LevelBlueprint`), puis un adaptateur dédié (`GameLevelAdapter`) traduit ce blueprint vers les objets natifs de la base de code existante.
5. **Équilibre Faisabilité / Tension :** Chaque seed retenue doit être prouvablement solvable tout en maintenant une pression tactique mesurée par simulation.

---

## 2. Architecture d'Intégration

Le nouveau module (`procgen/`) s'insère dans le projet existant selon deux modes d'exécution :

- **Mode Runtime (dans le jeu existant) :**
  `SeedCatalog` $\rightarrow$ Sélection d'une entrée `(seed, missionType)` $\rightarrow$ `ProcGenPipeline` (Phases 1 à 4) $\rightarrow$ `LevelBlueprint` $\rightarrow$ `GameLevelAdapter` $\rightarrow$ Chargement standard dans le jeu existant.
- **Mode Offline / Baking (Outil CLI ou script dédié) :**
  Boucle sur $N$ seeds $\rightarrow$ `ProcGenPipeline` $\rightarrow$ `HeadlessSimulationRunner` (utilisant les règles du jeu existant sans rendu) $\rightarrow$ Calcul du score de dangerosité $\rightarrow$ Filtrage et export vers `seed_catalog.json`.

### Couches à Implémenter
1. **`procgen/core`** : PRNG déterministe, hachage de sous-seeds, modèle `LevelBlueprint`.
2. **`procgen/generator`** : Génération du graphe topologique, rasterisation en grille, placement des 6 objectifs, validation statique et réparation locale.
3. **`procgen/adapter`** : Pont entre `LevelBlueprint` et les classes/structures natives du jeu existant.
4. **`procgen/simulator`** : Exécuteur *headless* de la boucle de jeu existante + Bots IA (Escouade et Ennemis) + Agrégateur de métriques.
5. **`procgen/cli`** : Outil de *baking* parallélisé générant et mettant à jour `seed_catalog.json`.

---

## 3. Gestion du Déterminisme (PRNG & Injection)

- **Interdiction absolue** d'utiliser un RNG global non seedé dans le générateur ou dans la boucle de simulation.
- Implémenter un PRNG déterministe portable (ex. **Mulberry32**, **Xoshiro128\*\*** ou **PCG32**) exposé via une interface `IRng`.
- **Injection dans la base existante :** Si le moteur de règles existant utilise un RNG global pour les jets de combat ou les spawns, refactoriser proprement ces appels pour accepter un `IRng` injecté (avec le RNG actuel du jeu en valeur par défaut pour garantir zéro régression).
- Isoler les flux aléatoires par sous-système via hachage déterministe (ex. FNV-1a / MurmurHash3) :
  - `rng_graph = hash(seed, "GRAPH")`
  - `rng_grid = hash(seed, "GRID")`
  - `rng_loot = hash(seed, "LOOT")`
  - `rng_sim_i = hash(seed, "SIM", i)` pour la $i$-ème simulation.
- *Avantage :* Ajuster le placement des récompenses ou le simulateur ne modifie pas la topologie des cartes générées.

---

## 4. Spécifications de Génération de Niveau (`LevelBlueprint`)

### 4.1. Éléments Obligatoires sur Toute Carte
- **Point d'Entrée (`ENTRY`) :** Zone de déploiement dimensionnée pour la taille d'escouade définie par le jeu existant (minimum $2 \times 3$ ou $3 \times 3$ cases franchissables).
- **Point d'Extraction (`EXTRACTION`) :** Zone où l'escouade doit se replier après validation de l'objectif principal.
  - Un booléen `isExtractionAtEntry` (tiré par le PRNG ou contraint par la config) détermine si `EXTRACTION` est confondu avec `ENTRY` (mission aller-retour) ou placé dans une salle distante distincte (mission traversée).
- **Points d'Apparition Ennemis (`SPAWN`) :** Reliés au système de spawn/blips du jeu existant, placés sur les flancs et en périphérie.
- **Portes (`DOOR`) :** Instanciées via le type de porte natif du jeu aux entrées de salles et intersections clés (soupapes de rythme et gestion des lignes de vue).
- **Récompenses Optionnelles (`REWARD`) :** Entre 1 et 3 objets ramassables (mappés sur les items/loot du jeu existant) placés volontairement hors du chemin critique principal (impasses, alcôves, salles secondaires) pour créer un choix risque/récompense.

### 4.2. Contraintes Géométriques de la Grille
- **Compatibilité grille :** Respecter le repère de coordonnées, les conventions de blocage (murs sur tuiles vs murs sur arêtes) et les coûts de déplacement/rotation du jeu existant.
- **Couloirs :** Largeur de $1$ case, longueur des segments droits comprise entre $3$ et $9$ cases (calibrée selon la portée d'arme et la vitesse ennemie de la base existante).
- **Salles :** Dimensions entre $3 \times 3$ et $5 \times 5$ cases.
- **Boucles tactiques :** Au minimum $1$ cycle dans le graphe pour éviter un blocage définitif dans un unique couloir.
- **Zone de sécurité initiale :** Distance de chemin minimale $D_{\text{safe}}$ (ex. $8$ cases ou $\ge 2$ tours ennemis) entre `ENTRY` et tout `SPAWN`.

### 4.3. Contraintes Spécifiques aux 6 Types de Missions

Toutes les missions suivent le cycle : `IN_PROGRESS` $\rightarrow$ `OBJECTIVE_COMPLETE` $\rightarrow$ `EXTRACTED` (Victoire) ou `SQUAD_WIPED` / `TURN_LIMIT` (Défaite). Si un objectif n'existe pas encore dans le jeu, l'agent devra l'implémenter dans le gestionnaire de missions existant avant de le brancher au générateur.

| Type de Mission | Identifiant | Exigences Topologiques & Placement | Condition de Validation de l'Objectif |
| :--- | :--- | :--- | :--- |
| **Assassinat** | `ASSASSINATION` | Une salle dédiée (`BOSS_ROOM`, min $4 \times 4$) éloignée de `ENTRY` contenant 1 unité **Boss** (archétype lourd/élite du jeu) + escorte éventuelle. | L'entité Boss est éliminée. |
| **Élimination** | `ELIMINATION` | Densité de `SPAWN` suffisante (min $4$ répartis) garantissant un flux soutenu d'ennemis. | Au moins $N_{\text{kill}}$ ennemis éliminés. |
| **Défendre** | `DEFEND` | Une salle centrale (`HOLD_ZONE`, $3 \times 3$ ou $4 \times 4$) avec $2$ à $4$ accès munis de portes, exposée à des `SPAWN` proches. | Au moins 1 unité joueur tient la `HOLD_ZONE` pendant $T_{\text{hold}}$ tours consécutifs après activation. |
| **Purger** | `PURGE` | $1$ à $3$ secteurs distincts marqués `INFESTED_SECTOR` répartis sur des branches différentes. | Tous les secteurs marqués ont subi l'action « Purger / Flammes » (liée à la mécanique feu/interaction du jeu). |
| **Récupération** | `RETRIEVAL` | Une salle distante (`TARGET_ROOM`) contenant l'objet `PACKAGE`. Favoriser `isExtractionAtEntry = true` (aller-retour) ou un trajet triangulaire. | Le `PACKAGE` est ramassé et amené dans la zone `EXTRACTION`. |
| **Sécuriser** | `SECURE` | Au moins $3$ à $5$ points `SPAWN` disposant d'au moins une case adjacente accessible à l'escouade. | Un nombre cible $M_{\text{seal}}$ de `SPAWN` sont cloisonnés/scellés (désactivant leurs apparitions). |

---

## 5. Validation Statique et Réparation Locale (Pré-Simulation)

Avant d'instancier une simulation complète, exécuter des contrôles rapides sur le `LevelBlueprint` (en réutilisant le pathfinding A* existant si compatible) :

1. **Connectivité complète :** `ENTRY`, objectifs, `EXTRACTION` et toutes les `REWARD` sont mutuellement accessibles.
2. **Budget de Points d'Action minimal ($PA_{\text{opt}}$) :**
   Calculé avec les vrais coûts de déplacement, rotation et ouverture de porte de la base existante :
   $$PA_{\text{opt}} = PA(\text{ENTRY} \rightarrow \text{Objectifs}) + PA_{\text{action\_objectif}} + PA(\text{Objectifs} \rightarrow \text{EXTRACTION})$$
   - **Critère :** $PA_{\text{opt}} \le 0.65 \times PA_{\text{max\_mission}}$ (laisse au moins $35\%$ de marge pour les combats, l'Overwatch et les imprévus).
3. **Détour des récompenses :** Chaque `REWARD` ajoute entre $4$ et $12$ cases au trajet optimal.
4. **Réparation locale :** Si un critère mineur échoue (ex. `SPAWN` trop proche de `ENTRY`, goulot sans porte), appliquer jusqu'à $3$ corrections locales déterministes avant de rejeter la seed.

---

## 6. Simulation Headless sur les Règles Existantes & Score de Dangerosité

### 6.1. Découplage Headless du Moteur Existant
- La simulation **doit exécuter les vraies règles métier** du jeu (dégâts, précision, PA, Overwatch, portée, déplacements ennemis, effets de portes et de feu) afin que le score de dangerosité reflète l'équilibrage réel.
- **Stratégie de découplage :**
  - *Cas A (Logique déjà séparée du rendu) :* Instancier directement le contrôleur de partie en mémoire avec un `NullRenderer` / `NullAudio` et un `IRng` injecté.
  - *Cas B (Logique couplée à la vue/au moteur) :* Extraire les règles pures (tour, combat, IA, validation d'objectif) dans un service sans dépendance graphique, puis brancher la vue existante dessus comme observateur/consommateur d'événements.
- **Exécution :** Lancer $K$ parties simulées par seed (défaut : $K = 30$) avec les sous-seeds `rng_sim_0` à `rng_sim_{K-1}`.

### 6.2. IA de Simulation (Bots)
- **IA Ennemie :** Réutiliser directement l'IA ennemie de la base de code existante (rendue déterministe via `IRng`).
- **IA Escouade (Bot Heuristique basé sur l'utilité) :**
  - *Priorité 1 (Survie) :* Éliminer les menaces à portée critique, activer l'Overwatch dans les couloirs exposés, refermer une porte face à une vague trop dense.
  - *Priorité 2 (Objectif) :* Progresser vers l'objectif via A* pondéré par le danger local et déclencher les actions contextuelles (`Purger`, `Sceller`, `Ramasser`, `Tenir zone`, `Cibler Boss`).
  - *Priorité 3 (Extraction) :* Une fois l'objectif rempli, se replier vers `EXTRACTION` en couvrant les arrières.
  - *Prise de risque Récompenses :* Dans $50\%$ des simulations (ou si le danger local est faible), le bot tente de récupérer les `REWARD` accessibles afin d'intégrer leur risque réel dans la mesure.

### 6.3. Formule du Score de Dangerosité

À l'issue des $K$ simulations, agréger :
- $W \in [0, 1]$ : Taux de victoire.
- $L \in [0, 1]$ : Taux moyen de pertes de l'escouade ($\frac{\text{unités perdues}}{\text{taille escouade}}$).
- $T_{\text{ratio}} \in [0, 1]$ : Ratio moyen de tours consommés sur la limite autorisée.
- $P_{\text{combat}} \in [0, 1]$ : Intensité moyenne de combat par tour (normalisée).

**Filtrage de faisabilité :**
- Rejeter si $W < 0.15$ (carte trop punitive ou cassée).
- Rejeter si $W > 0.98$ et $L < 0.05$ (carte triviale sans tension).

**Score de Dangerosité $D \in [0, 100]$ :**
$$D = 100 \times \Big( 0.45 \cdot (1 - W) + 0.30 \cdot L + 0.15 \cdot T_{\text{ratio}} + 0.10 \cdot P_{\text{combat}} \Big)$$

> Les pondérations doivent être externalisées dans la configuration de baking afin de pouvoir recalibrer la courbe sans recompiler le cœur.

---

## 7. Modèles de Données et Gestion des Versions

Structures de référence (à adapter au langage et aux conventions de nommage du projet existant) :

```ts
enum MissionType {
  ASSASSINATION = "ASSASSINATION",
  ELIMINATION   = "ELIMINATION",
  DEFEND        = "DEFEND",
  PURGE         = "PURGE",
  RETRIEVAL     = "RETRIEVAL",
  SECURE        = "SECURE"
}

interface GenerationConfig {
  seed: number;                   // Entier non signé 32-bit ou 64-bit
  missionType: MissionType;
  gridWidth: number;
  gridHeight: number;
  forceExtractionAtEntry?: boolean;
  generatorVersion: string;       // ex: "1.0.0"
}

interface SeedCatalogEntry {
  seed: number;
  missionType: MissionType;
  isExtractionAtEntry: boolean;
  dangerScore: number;            // [0.0 .. 100.0]
  difficultyTier: 1 | 2 | 3 | 4 | 5;
  estimatedTurns: number;
  winRate: number;                // [0.0 .. 1.0]
  rewardCount: number;
  parActionPoints: number;
}

interface SeedCatalog {
  generatorVersion: string;       // Invalide si la génération de géométrie change
  balanceHash: string;            // Hash des stats d'unités/armes/règles du jeu existant
  generatedAt: string;            // ISO-8601
  entries: SeedCatalogEntry[];    // Trié par dangerScore croissant
}
```

> **Gestion de l'équilibrage existant (`balanceHash`) :** Toute modification des PV d'ennemis, coûts de PA ou dégâts d'armes dans le jeu existant modifie automatiquement `balanceHash`. Cela permet au jeu ou à la CI de détecter qu'un re-baking du catalogue est nécessaire pour garder des scores de dangerosité exacts.

---

## 8. Pipeline de Baking et Courbe de Difficulté Progressive

Fournir un outil exécutable en ligne de commande (`bake-seeds`) intégré au système de build existant :
- `--count <N>` : Nombre de seeds valides cibles par type de mission.
- `--sims <K>` : Nombre de simulations par seed (défaut : `30`).
- `--threads <T>` : Parallélisation multi-cœur (chaque évaluation de seed est totalement indépendante).
- `--output <filepath>` : Destination du fichier `seed_catalog.json`.

### Répartition en Paliers (`difficultyTier`)
- **Tier 1 (Recrue) :** $D \in [15, 30[$
- **Tier 2 (Standard) :** $D \in [30, 45[$
- **Tier 3 (Vétéran) :** $D \in [45, 62[$
- **Tier 4 (Critique) :** $D \in [62, 78[$
- **Tier 5 (Suicidaire) :** $D \in [78, 90]$

Côté jeu existant, exposer un service `MissionSelector` capable de piocher dans `seed_catalog.json` selon la progression du joueur (ex. filtrer par `difficultyTier`, exclure les seeds déjà jouées, et reconstruire la carte à la volée via `GameLevelAdapter`).

---

## 9. Plan d'Implémentation Incrémental

L'agent IA devra avancer par jalons validés successivement sans casser le build existant :

1. **Jalon 0 : Audit & Rapport de Mapping**
   - Analyser le dépôt, documenter les classes existantes réutilisées et signaler tout couplage empêchant le mode *headless*.
2. **Jalon 1 : Injection PRNG & Découplage Headless Minimal**
   - Introduire `IRng` dans les systèmes existants utilisés en partie (en gardant le comportement actuel par défaut) et vérifier qu'une partie existante peut tourner sans interface graphique.
3. **Jalon 2 : Générateur de `LevelBlueprint` & `GameLevelAdapter`**
   - Implémenter la génération de graphe, grille, portes, `ENTRY`, `EXTRACTION` (identique ou distincte), `SPAWN`, `REWARD`, et brancher l'adaptateur pour charger et afficher une seed directement dans le jeu existant.
4. **Jalon 3 : Support des 6 Missions & Validation Statique**
   - Compléter les conditions d'objectifs manquantes dans le jeu existant, implémenter leurs règles topologiques, le calcul $PA_{\text{opt}}$ et la réparation locale.
5. **Jalon 4 : Bot Escouade & Évaluateur de Dangerosité**
   - Implémenter l'IA escouade de test, lancer $K$ parties *headless* sur les règles du jeu existant et calculer `dangerScore`.
6. **Jalon 5 : CLI de Baking & Sélecteur Progressif**
   - Implémenter la parallélisation CLI, le calcul de `balanceHash`, l'export `seed_catalog.json` et le branchement dans le menu/flux de campagne du jeu.

---

## 10. Critères d'Acceptation et Tests de Non-Régression

- [ ] **Non-régression totale :** Tous les tests existants du projet passent sans modification de comportement sur les niveaux préexistants.
- [ ] **Déterminisme strict :** Deux générations d'une même seed produisent exactement le même `LevelBlueprint` (hash SHA-256 identique) et le même `dangerScore`.
- [ ] **Chargement natif fonctionnel :** Une carte générée à partir d'une seed peut être chargée et jouée manuellement jusqu'à la victoire/défaite dans le moteur existant.
- [ ] **Solvabilité topologique :** 100 % des seeds validées sur un échantillon de 500 seeds garantissent la connectivité entre `ENTRY`, objectifs, `REWARD` et `EXTRACTION`.
- [ ] **Extraction duale :** Le pipeline génère et valide à la fois des missions avec `EXTRACTION == ENTRY` et avec `EXTRACTION != ENTRY`.
- [ ] **Couverture des 6 missions :** Chacun des 6 types de missions dispose d'un test automatisé prouvant que le bot peut compléter l'objectif et extraire.
- [ ] **Légèreté du catalogue :** `seed_catalog.json` ne contient aucune donnée de grille/tuile ($< 500\text{ Ko}$ pour $2\,000$ seeds) et embarque `generatorVersion` + `balanceHash`.
- [ ] **Performance :** Génération runtime d'une carte $< 10\text{ ms}$ ; évaluation *headless* ($30$ simulations) suffisamment rapide pour baker un catalogue complet en quelques minutes via parallélisation.