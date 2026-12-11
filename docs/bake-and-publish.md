# Publication automatisée du catalogue de seeds (`scripts/bake-and-publish.sh`)

Ce guide explique comment générer, valider et publier le catalogue de seeds [`public/seed_catalog.json`](../public/seed_catalog.json) depuis un poste personnel rapide à l'aide de [`scripts/bake-and-publish.sh`](../scripts/bake-and-publish.sh).

---

## 1. Prérequis machine

- **Système** : Linux, macOS ou WSL2 avec `bash` (>= 4), `git`, `df`, `mktemp`.
- **Node.js** : version **>= 18** (testé sur Node `v24.21.0`) et dépendances installées (`npm ci` déjà exécuté, `node_modules/esbuild` présent).
- **Dépôt Git** :
  - clone propre (`git status --porcelain` vide) ;
  - placé sur la branche **`main`** ;
  - accès distant configuré vers `origin` (`git@github.com:suissard/spacehulk.git`) pour `git pull --ff-only` et `git push`.
- **Espace disque** : au moins **20 Mo** libres sur le disque du dépôt et dans `/tmp` (le catalogue final pèse `< 500 Ko`, complété par le fichier de reprise `*.partial.json` et le bundle temporaire `esbuild`).
- **Matériel recommandé** : poste personnel multi-cœurs (8 à 16 cœurs recommandés pour réduire la durée du baking complet).

---

## 2. Commande exacte pour un catalogue complet

Depuis la racine du dépôt sur `main` :

```bash
git checkout main
./scripts/bake-and-publish.sh --count=500 --sims=20 --threads="$(nproc)"
```

Si `--threads` est omis, le script utilise le défaut de [`scripts/bake-seeds.mjs`](../scripts/bake-seeds.mjs) (`min(4, CPUs)`), soit `4` workers avec `--count=500 --sims=20`.

### Options disponibles

| Option | Rôle | Défaut |
| :--- | :--- | :--- |
| `--count <N>` | Nombre cible de seeds acceptées **par type de mission** | `500` |
| `--sims <K>` | Simulations *headless* par graine | `20` |
| `--threads <T>` | Nombre de workers `node:worker_threads` | `min(4, CPUs)` |
| `--output <file>` | Fichier cible intermédiaire | `public/seed_catalog.json` |
| `--fresh` | Ignore tout fichier `*.partial.json` ou catalogue existant | `false` |
| `--no-push` | Crée la branche dédiée et le commit localement sans `git push` | `false` |
| `--dry-run` | Exécute un échantillon `--count=2`, valide, puis affiche les commandes Git sans modifier le dépôt | `false` |
| `--validate-only <file>` | Exécute uniquement la validation bloquante sur un JSON existant | *(aucun)* |
| `-h`, `--help` | Affiche l'aide et des exemples | — |

Un journal complet est enregistré dans `logs/bake-<AAAAMMJJ-HHMMSS>.log` (dossier ignoré par Git).

### Vérification rapide avant un calcul long

```bash
# Essai de bout en bout sur échantillon réduit (sans branche, commit ni push) :
./scripts/bake-and-publish.sh --dry-run --count=2 --sims=2
```

---

## 3. Durée attendue et débit mesuré

### Mesures sur la machine d'essai (4 workers)

Lors des essais sur cette machine (`--count=2 --sims=2`, `4` workers) :
- **Graines évaluées** : `64` (`128` simulations, `31` acceptées, `33` rejetées).
- **Durée totale** : **`158,65 s`** (`2m39s`, soit `2m59s` en charge concurrente).
- **Débit moyen mesuré** : **`0,81 sims/s`** sur `4` workers (`1,34 sims/s` sur les petites cartes d'initiation `seeds 1..8`, puis `0,63–0,84 sims/s` sur les cartes multi-secteurs).

### Projection pour un catalogue complet (`--count=500 --sims=20`)

Le calcul complet évalue plusieurs milliers de graines à `20` simulations chacune (y compris les cartes de paliers `4–5` plus longues que les graines d'initiation) :
- **Sur 4 workers (machine de développement / défaut projet)** : environ **~5 h 30** (jusqu'à plusieurs heures selon les graines rejetées).
- **Sur un PC personnel rapide (8–16 threads, fréquence CPU supérieure)** : compter typiquement **~1 h à 2 h 30** selon l'IPC et le nombre de workers (`--threads=$(nproc)`).

Pendant toute l'exécution, le script affiche sur chaque lot la **durée écoulée**, le **débit instantané/moyen (`sims/s`)** et une **estimation du temps restant (`restant est.`)** calculée à partir du type de mission le moins avancé dans `*.partial.json`.

---

## 4. Garde-fous bloquants (pré-vol et validation)

Le script s'interrompt **sans commiter ni pousser** si l'une des conditions suivantes échoue :
1. **Pré-vol Git** : arbre non propre (`git status --porcelain` non vide), branche différente de `main`, ou `git pull --ff-only origin main` en échec / divergence.
2. **Schéma JSON** : JSON illisible, champs d'en-tête manquants, géométrie interdite, tri `dangerScore` rompu, ou `entries` vide.
3. **`balanceHash` et `generatorVersion`** : l'empreinte du catalogue généré doit être **strictement égale** à celle calculée par le code courant ([`src/game/balanceHash.ts`](../src/game/balanceHash.ts) et [`GENERATOR_VERSION`](../src/game/generator/index.ts)).
4. **Budget taille** : le fichier sérialisé doit peser **strictement moins de `500 Ko` (`512 000` octets)**.
5. **Sécurité de branche** : le script refuse formellement tout commit/push sur `main`, crée uniquement `data/seed-catalog-<AAAAMMJJ-HHMM>`, et vérifie que seul `public/seed_catalog.json` est indexé (`*.partial.json` est ignoré par [`.gitignore`](../.gitignore) et ne doit jamais être versionné).

---

## 5. Procédure de reprise après coupure (`Ctrl-C` / arrêt machine)

1. Appuyer sur **`Ctrl-C`** (ou envoyer `SIGTERM`) : le script relaie l'arrêt propre à `bake-seeds.mjs`, qui termine le lot en cours et sauvegarde `public/seed_catalog.json.partial.json`.
2. Vérifier que le fichier partiel est présent (`ls -lh public/seed_catalog.json.partial.json`). Il est ignoré par Git et **n'empêche pas** le contrôle d'arbre propre au redémarrage.
3. Pour reprendre **exactement au seed suivant**, relancer la **même commande sans `--fresh`** (avec les mêmes `--sims` et politique IA) :

```bash
./scripts/bake-and-publish.sh --count=500 --sims=20 --threads="$(nproc)"
```

4. Pour ignorer un partiel existant et repartir de zéro, ajouter `--fresh`.

---

## 6. Procédure de fusion de la branche

En fin de publication, le script :
- pousse la branche `data/seed-catalog-<AAAAMMJJ-HHMM>` sur `origin` ;
- affiche l'URL GitHub de comparaison :
  `https://github.com/suissard/spacehulk/compare/main...data/seed-catalog-<AAAAMMJJ-HHMM>`.

La fusion dans `main` est **toujours manuelle** :
1. Ouvrir l'URL affichée pour créer la Pull Request vers `main`.
2. Vérifier dans l'onglet *Files changed* que **seul `public/seed_catalog.json`** est modifié (et que sa taille est `< 500 Ko`).
3. Vérifier les contrôles CI (`npm run lint`, `npm test`, `npm run build`).
4. Valider et fusionner la Pull Request manuellement sur GitHub, puis supprimer la branche distante `data/seed-catalog-<AAAAMMJJ-HHMM>`.

*(Côté jeu, [`src/utils/seedCatalogClient.ts`](../src/utils/seedCatalogClient.ts) charge `${BASE_URL}seed_catalog.json`, directement servi depuis [`public/seed_catalog.json`](../public/seed_catalog.json) par Vite et copié dans `dist/seed_catalog.json` lors du build.)*

---

## 7. Que faire si `balanceHash` a changé entre-temps ?

Si une modification d'équilibrage a été mergée sur `main` pendant ou après votre calcul :

1. **Pendant une reprise (`*.partial.json` périmé)** :
   `bake-seeds.mjs` détecte que `balanceHash` du fichier partiel diffère du code courant et refuse de reprendre.
   **Action** : relancer avec `--fresh` après avoir mis à jour `main` :
   ```bash
   ./scripts/bake-and-publish.sh --fresh --count=500 --sims=20 --threads="$(nproc)"
   ```
2. **Après le calcul, avant ou après le push sur `data/seed-catalog-*`** :
   - La validation bloquante (`--validate-only public/seed_catalog.json`) échoue avec `REFUS BLOQUANT — balanceHash divergent`.
   - Ne forcez **jamais** la fusion d'un catalogue dont le `balanceHash` ne correspond plus à `main` : même si le jeu ([`MissionSelector`](../src/game/missionSelector.ts)) détecte la péremption et se rabat sur la génération à la volée, le catalogue livré serait inutilisable.
   - Revenez sur `main`, mettez-le à jour (`git pull --ff-only`), supprimez l'ancienne branche `data/seed-catalog-*` obsolète et relancez avec `--fresh`.
