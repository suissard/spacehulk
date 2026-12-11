# Compte-rendu — Script de baking et publication du catalogue de seeds

- **Date** : 2026-12-12
- **Branche** : `feat/script-baking` (depuis `main` = `6f74618`)
- **Objectif** : livrer [`scripts/bake-and-publish.sh`](../../scripts/bake-and-publish.sh), sa suite de vérifications [`scripts/__tests__/bake-and-publish.test.sh`](../../scripts/__tests__/bake-and-publish.test.sh) et la documentation d'exploitation [`docs/bake-and-publish.md`](../bake-and-publish.md).

---

## 1. Étapes et historique des commits

| Étape | Commit | Périmètre |
| :--- | :--- | :--- |
| 1. Script & `.gitignore` | `4a7a713` | [`scripts/bake-and-publish.sh`](../../scripts/bake-and-publish.sh), [`.gitignore`](../../.gitignore) (`logs/`, `*.partial.json`) |
| 2. Suite de tests Bash | `717027a` | [`scripts/__tests__/bake-and-publish.test.sh`](../../scripts/__tests__/bake-and-publish.test.sh) |
| 3. Documentation & CR | *(ce commit)* | [`docs/bake-and-publish.md`](../bake-and-publish.md) et le présent compte rendu |

*(Voir `git log --oneline main..HEAD` pour le hash final du commit de documentation.)*

---

## 2. Mesures sur le dépôt réel (`--dry-run --count=2 --sims=2`)

Commande exécutée :

```bash
./scripts/bake-and-publish.sh --dry-run --count=2 --sims=2
```

- **Graines évaluées** : `64` (`128` simulations sur `4` workers) — `31` acceptées, `33` rejetées (`TOO_PUNITIVE=24`, `TOO_TRIVIAL=3`, `OUT_OF_RANGE_LOW=6`).
- **Durée totale mesurée** : **`178,33 s`** (`2m59s`).
- **Débit moyen mesuré** : **`0,72 sims/s`** sur `4` workers.
- **Taille du catalogue produit** : **`5 887` octets** (`5,75 Ko` / budget `500 Ko`), `balanceHash=f41e1e776205f530`, `generatorVersion=1.0.0`.
- **Projection catalogue complet (`--count=500 --sims=20`)** : ~5 h 30 sur 4 workers (défaut), ou ~1 h à 2 h 30 sur un poste personnel à 8–16 cœurs (`--threads=$(nproc)`).

---

## 3. Sortie réelle de la suite de tests (`scripts/__tests__/bake-and-publish.test.sh`)

*(Mise à jour après exécution sur l'arbre propre.)*

---

## 4. Écarts et observations

1. **Comportement `--dry-run` sur une branche de travail** : en exécution réelle, le script exige strictement la branche `main` et exécute `git pull --ff-only origin main`. En `--dry-run`, une branche différente de `main` émet un avertissement sans bloquer et l'écriture par défaut est isolée dans un répertoire temporaire afin de laisser le dépôt strictement intact.
2. **Gestion `Ctrl-C` / `SIGINT` avec FIFO** : en shell non interactif, les processus lancés en arrière-plan (`&`) ignorent `SIGINT` ; `bake-and-publish.sh` intercepte donc `INT`/`TERM` dans le script principal et relaie `SIGTERM` à `bake-seeds.mjs` pour garantir la sauvegarde de `*.partial.json` avant sortie avec code `130`.
3. **Validation bloquante sans dépendance npm** : la validation de schéma, de `balanceHash` et de taille (`< 500 Ko`) réutilise `esbuild` déjà présent dans `node_modules` pour exécuter directement [`validateSeedCatalog`](../../src/game/seedCatalog.ts), [`computeBalanceHash`](../../src/game/balanceHash.ts) et [`GENERATOR_VERSION`](../../src/game/generator/index.ts).
