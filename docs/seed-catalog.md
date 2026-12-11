# Catalogue de seeds (`seed_catalog.json`) et CLI `bake-seeds` (Jalon 5)

Ce document décrit le format du catalogue de seeds, le protocole de *baking* parallélisé et reprenable, la gestion de la péremption (`balanceHash` et `generatorVersion`), l'estimation de durée en production et le sélecteur côté client (`MissionSelector`).

---

## 1. Format de `seed_catalog.json`

Le catalogue indexe des graines procédurales validées et classées par score de dangerosité croissant, **sans aucune donnée de grille ou de tuile** (les cartes sont reconstruites à la volée côté client par `getProceduralMission(seed)`).

```json
{
  "generatorVersion": "1.0.0",
  "balanceHash": "f41e1e776205f530",
  "generatedAt": "2026-12-12T00:00:00.000Z",
  "params": {
    "sims": 20,
    "policy": "prudent",
    "lootAttemptRatio": 0.5,
    "weights": { "defeat": 0.45, "losses": 0.3, "turnRatio": 0.15, "combatIntensity": 0.1 }
  },
  "entries": [
    {
      "seed": 12,
      "missionType": "PURGE_ROOM",
      "isExtractionAtEntry": true,
      "dangerScore": 31.25,
      "difficultyTier": 2,
      "estimatedTurns": 9.5,
      "winRate": 0.8,
      "rewardCount": 2,
      "parActionPoints": 36
    }
  ]
}
```

### Règles de schéma et budget mémoire
- **Tri strict** : `entries` est trié par `dangerScore` croissant (départage déterministe sur `seed` croissant).
- **Aucune géométrie** : les clés de plateau (`map`, `tiles`, `grid`, `doors`, `wideDoors`, `doorEdges`, `sections`, `ladders`, `salvagers`, `initialBlips`, `layout`) sont interdites et rejetées par [`validateSeedCatalog`](../src/game/seedCatalog.ts).
- **Sérialisation compacte** : une entrée par ligne dans `entries` (~181 octets par entrée mesurés sur [`seed-catalog-exemple.json`](./calibrage/seed-catalog-exemple.json)), maintenant un catalogue complet de `2 000` entrées autour de **~363 Ko**, largement sous le budget de **500 Ko** (`512 000` octets).

---

## 2. Paliers de difficulté et rapport de rejet

Les graines acceptées sont réparties selon leur score de dangerosité $D \in [15, 90]$ :

| Palier (`difficultyTier`) | Libellé | Plage de $D$ |
| :---: | :--- | :--- |
| `1` | Recrue | $[15, 30[$ |
| `2` | Standard | $[30, 45[$ |
| `3` | Vétéran | $[45, 62[$ |
| `4` | Critique | $[62, 78[$ |
| `5` | Suicidaire | $[78, 90]$ |

Toute graine en dehors de ces critères est **écartée du catalogue** et comptabilisée dans le rapport de rejet (`SeedRejectionReport`) :
- `TOO_PUNITIVE` : taux de victoire $W < 15\,\%$ ;
- `TOO_TRIVIAL` : taux de victoire $W > 98\,\%$ et pertes moyennes $L < 5\,\%$ ;
- `OUT_OF_RANGE_LOW` : $D < 15$ ;
- `OUT_OF_RANGE_HIGH` : $D > 90$ ;
- `NO_SIMULATIONS` : $N \le 0$.

---

## 3. CLI `scripts/bake-seeds.mjs`

Le CLI réutilise la technique `esbuild` + plugin `.svg?raw` de [`scripts/calibrate-d100.mjs`](../scripts/calibrate-d100.mjs) afin de bundler une unique fois les catalogues TypeScript du jeu en ESM Node.js, puis exécute les évaluations sur un pool de `node:worker_threads` sans état partagé mutable.

### Options disponibles

| Option | Description | Défaut |
| :--- | :--- | :--- |
| `--count <N>` | Cible d'entrées acceptées **par type de mission** | `500` (si `--seed-end` omis) |
| `--sims <K>` | Nombre de simulations *headless* par seed | `20` |
| `--threads <T>` | Nombre de workers `node:worker_threads` | `min(4, CPUs)` |
| `--output <file>` | Fichier catalogue de destination | `public/seed_catalog.json` |
| `--seed-start <S>` | Première graine de la plage | `1` |
| `--seed-end <E>` | Dernière graine de la plage (inclusive) | *(calculé)* |
| `--batch-size <B>` | Taille d'un lot entre deux sauvegardes partielles | `max(threads * 2, 4)` |
| `--policy <id>` | Politique IA escouade (`prudent` ou `offensif`) | `prudent` |
| `--loot-ratio <r>` | Ratio de tentatives de butin $\in [0, 1]$ | `0.5` |
| `--max-seeds <M>` | Plafond de sécurité si `--seed-end` est omis | *(calculé)* |
| `--fresh` | Ignore les fichiers partiels/existants | `false` |
| `--no-write` | Simule sans écrire de fichier | `false` |

### Protocole de reprise et atomicité

1. À chaque lot terminé, le CLI écrit de manière atomique (fichier temporaire puis `rename`) l'état courant dans `<output>.partial.json`, incluant `lastEvaluatedSeed`, `entries` et `rejections`.
2. Sur `SIGINT` / `SIGTERM`, le CLI termine proprement et sauvegarde `<output>.partial.json` sans jamais altérer `<output>`.
3. Au redémarrage sur le même `--output` (sans `--fresh`) :
   - si `<output>.partial.json` existe, la reprise repart exactement à `lastEvaluatedSeed + 1` ;
   - sinon, si `<output>` existe, les graines déjà acquises sont conservées et la plage est complétée.
4. En fin d'exécution, `<output>` est écrit atomiquement puis `<output>.partial.json` est supprimé.

---

## 4. Gestion de la péremption (`balanceHash` & `generatorVersion`)

- `balanceHash` (défini dans [`src/game/balanceHash.ts`](../src/game/balanceHash.ts)) couvre toutes les tables d'équilibrage (règles, armes, armures, catalogues d100, stats ennemis, poids de vivier, bornes du générateur, modèle de bruit, `LOOT_CATALOG`).
- `GENERATOR_VERSION` (défini dans [`src/game/generator/index.ts`](../src/game/generator/index.ts)) est à incrémenter dès que la géométrie générée pour une graine donnée change.
- **Côté CLI** : si un fichier partiel ou un catalogue existant porte un `balanceHash` ou un `generatorVersion` différent de la version active, `bake-seeds` **refuse** de reprendre ou de fusionner (arrêt avec erreur explicite) afin d'empêcher tout mélange incohérent. Utiliser `--fresh` pour repartir sur un catalogue neuf.
- **Côté jeu (`MissionSelector`)** : si le catalogue est absent, invalide ou périmé, [`MissionSelector`](../src/game/missionSelector.ts) bascule automatiquement sur `getProceduralMission` sans jamais bloquer le joueur.

---

## 5. Durée estimée et commande de production

### Coût réel mesuré (Jalon 4 & Jalon 5)
- Temps unitaire mesuré au Jalon 4 : **~0,83 s par simulation** (sur 1 cœur), soit avec 4 *workers* un débit effectif d'environ **2,5 à 4,8 simulations/seconde** selon la complexité des cartes et l'occupation CPU.
- Le cahier des charges initial évoquait « quelques minutes » : c'est sous-estimé d'un facteur ~100 pour un catalogue de production complet.
- Pour un objectif de **500 seeds** à **`K = 20` simulations/seed** (`10 000` simulations hors rejets) sur **4 workers** :
  - Sans rejets : $10\,000 \times 0{,}83\,\text{s} / 4 \approx 2\,075\,\text{s}$ à $4\text{ workers}$, mais en incluant les graines rejetées (≈ 20–30 %) et les cartes de paliers 4–5 plus longues en tours (~1,5–2,0 s/sim sur les grosses épaves multi-secteurs), la durée réaliste est de l'ordre de **~5 h 30** (pour `--count=500 --sims=20`, soit un corpus cible pouvant atteindre jusqu'à ~3 000 entrées si `count=500` est visé sur chacun des 6 types de mission, ou ~2 000 entrées selon la borne `--max-seeds` / `--seed-end`).
- Grâce au checkpointing par lot (`*.partial.json`), une coupure à tout moment ne perd que le lot en cours (quelques secondes) et permet la reprise immédiate en relançant la même commande.

### Commande recommandée pour la production du catalogue complet

```bash
# Exécution parallélisée et reprenable vers public/seed_catalog.json
node scripts/bake-seeds.mjs \
  --count=500 \
  --sims=20 \
  --threads=4 \
  --output=public/seed_catalog.json
```

En cas d'interruption (Ctrl+C, redémarrage machine), relancer **strictement la même commande** reprend automatiquement depuis `public/seed_catalog.json.partial.json`.

Pour valider rapidement la chaîne sur un échantillon réduit (quelques dizaines de secondes) :

```bash
node scripts/bake-seeds.mjs \
  --count=3 \
  --sims=2 \
  --threads=4 \
  --output=docs/calibrage/seed-catalog-exemple.json
```

---

## 6. Intégration côté jeu (`MissionSelector`)

- Service [`MissionSelector`](../src/game/missionSelector.ts) :
  - déduit le palier cible depuis la progression (`resolveTierFromProgression`) ou utilise un palier explicitement choisi ;
  - exclut les seeds déjà jouées (stockage local `terranullius_played_catalog_seeds_v1` + contrats `proc:<n>` complétés) ;
  - reconstruit la mission à la volée via `getProceduralMission(entry.seed)` ;
  - se rabat sur `getProceduralMission` si le catalogue est absent, périmé ou épuisé.
- Activé dans **Paramètres** (`Sélecteur calibré par catalogue de seeds`, préférence `terranullius_use_seed_catalog_v1`) et exposé dans **Contrats** ([`MissionsPage.tsx`](../src/pages/MissionsPage.tsx)) sans altérer l'accès direct existant.
