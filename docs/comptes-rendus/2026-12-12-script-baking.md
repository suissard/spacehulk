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

- **Graines évaluées** : `64` (`128` simulations sur `4` workers) — `31` acceptées, `33` rejetées (`TOO_PUNITIVE=24`, `TOO_TRIVIAL=3`, `OUT_OF_RANGE_LOW=6`, `OUT_OF_RANGE_HIGH=0`).
- **Durée totale mesurée** : **`158,65 s`** (`2m39s`, `158,83 s` avec moniteur de lots).
- **Débit moyen mesuré** : **`0,81 sims/s`** sur `4` workers (`1,34 sims/s` sur les seeds `1..8`, `0,63–0,84 sims/s` sur les cartes multi-secteurs suivantes).
- **Taille du catalogue produit** : **`5 887` octets** (`5,75 Ko` / budget `500 Ko`), `balanceHash=f41e1e776205f530`, `generatorVersion=1.0.0`.
- **Projection catalogue complet (`--count=500 --sims=20`)** : ~5 h 30 sur 4 workers (défaut), ou ~1 h à 2 h 30 sur un poste personnel à 8–16 cœurs (`--threads=$(nproc)`).

Extrait du journal `logs/bake-20261211-215720.log` :

```text
▸ Journal de session : logs/bake-20261211-215720.log
▸ [dry-run] Sortie temporaire isolée : /home/admini/.hermes/profiles/jeremy/cache/scratch/terra-nullius-dryrun-8nR86c/seed_catalog.json (dépôt laissé intact).
▸ Étape 1/4 — Contrôles de pré-vol…
✔ Dépôt Git détecté et arbre propre.
⚠ [dry-run] Branche courante 'feat/script-baking' ≠ 'main' (toléré en --dry-run ; refusé en exécution réelle).
▸ [dry-run] Commande ignorée : git pull --ff-only origin main
✔ Node.js v24.21.0 et node_modules présents.
✔ Espace disque suffisant (100391 Mo libres sur la destination).
▸ Étape 2/4 — Calcul du catalogue : node /home/admini/spacehulk/scripts/bake-seeds.mjs --count=2 --sims=2 --output=/home/admini/.hermes/profiles/jeremy/cache/scratch/terra-nullius-dryrun-8nR86c/seed_catalog.json

=== Baking seed_catalog (gen=1.0.0, balanceHash=f41e1e776205f530) ===
Paramètres : sims=2 | policy=prudent | threads=4 | batch=8 | plage=[1..300] | cible/type=2
[lot #1 | seeds 1..8] acceptées=1 rejetées=7 | débit lot=1.34 sims/s (moy=1.34 sims/s) | paliers T1:1 T2:0 T3:0 T4:0 T5:0 | durée=12s | restant est.=~24s
...
[lot #8 | seeds 57..64] acceptées=31 rejetées=33 | débit lot=0.84 sims/s (moy=0.81 sims/s) | paliers T1:9 T2:4 T3:18 T4:0 T5:0 | durée=2m39s | restant est.=~0s

Catalogue écrit : ../.hermes/profiles/jeremy/cache/scratch/terra-nullius-dryrun-8nR86c/seed_catalog.json (5887 octets / 5.75 Ko)
Terminé en 158.65s | acceptées=31 | rejetées=33 (TOO_PUNITIVE=24, TOO_TRIVIAL=3, OUT_OF_RANGE_LOW=6, OUT_OF_RANGE_HIGH=0)
Répartition types : PURGE_ROOM=6, KILL_COUNT=8, BOX_RETRIEVAL=3, DEFEND=2, ASSASSINATION=7, SECURE=5
Répartition paliers : T1=9 T2=4 T3=18 T4=0 T5=0
▸ Bilan calcul : durée=2m39s (158.83s) | débit moyen=0.81 sims/s
✔ Calcul terminé.
▸ Étape 3/4 — Validation du catalogue : /home/admini/.hermes/profiles/jeremy/cache/scratch/terra-nullius-dryrun-8nR86c/seed_catalog.json
✔ Validation OK : 31 entrées | balanceHash=f41e1e776205f530 | gen=1.0.0 | taille=5887 octets (5.75 Ko / 500 Ko)
┌─────────────────┬──────┬──────┬──────┬──────┬──────┬───────┐
│ Type de mission │   T1 │   T2 │   T3 │   T4 │   T5 │ Total │
├─────────────────┼──────┼──────┼──────┼──────┼──────┼───────┤
│ PURGE_ROOM      │    1 │    2 │    3 │    0 │    0 │     6 │
│ KILL_COUNT      │    3 │    0 │    5 │    0 │    0 │     8 │
│ BOX_RETRIEVAL   │    0 │    1 │    2 │    0 │    0 │     3 │
│ DEFEND          │    1 │    0 │    1 │    0 │    0 │     2 │
│ ASSASSINATION   │    3 │    1 │    3 │    0 │    0 │     7 │
│ SECURE          │    1 │    0 │    4 │    0 │    0 │     5 │
├─────────────────┼──────┼──────┼──────┼──────┼───────┤
│ Total           │    9 │    4 │   18 │    0 │    0 │    31 │
└─────────────────┴──────┴──────┴──────┴──────┴──────┴───────┘
▸ Légende paliers : T1=Recrue | T2=Standard | T3=Vétéran | T4=Critique | T5=Suicidaire
▸ Étape 4/4 — Publication sur la branche dédiée 'data/seed-catalog-20261211-2159'…
▸ [dry-run] Aucune branche créée, aucun commit ni push effectué. Commandes qui auraient été lancées :
  cp "/home/admini/.hermes/profiles/jeremy/cache/scratch/terra-nullius-dryrun-8nR86c/seed_catalog.json" "public/seed_catalog.json"
  git checkout -b "data/seed-catalog-20261211-2159"
  git add -- "public/seed_catalog.json"
  git commit -m "data(catalogue): publier le catalogue de seeds (31 entrées, balanceHash=f41e1e776205f530)"
  git push -u origin "data/seed-catalog-20261211-2159"
  URL de comparaison GitHub : https://github.com/suissard/spacehulk/compare/main...data/seed-catalog-20261211-2159
  Rappel : la fusion dans 'main' reste MANUELLE.
```

---

## 3. Sortie réelle de la suite de tests (`./scripts/__tests__/bake-and-publish.test.sh`)

```text
=== Suite de tests : scripts/bake-and-publish.sh ===
  ✔ PASS: --help affiche toutes les options et un exemple concret
  ✔ PASS: Rejet explicite d'une option numérique invalide (--count=0)
  ✔ PASS: Refus si l'arbre Git est sale (fichier non suivi dans dépôt temporaire)
  ✔ PASS: Refus si la branche courante n'est pas main
  ✔ PASS: Refus si main a divergé d'origin/main (git pull --ff-only échoue)
  ✔ PASS: Refus bloquant si balanceHash diverge (--validate-only sur JSON forgé)
  ✔ PASS: Flux complet : refus bloquant sur balanceHash forgé sans créer de branche ni commit
  ✔ PASS: Refus bloquant si le tableau entries est vide
  ✔ PASS: Refus bloquant si le catalogue dépasse le budget (< 500 Ko)
  ✔ PASS: Validation positive et tableau par palier/type sur seed-catalog-exemple.json
  ✔ PASS: Flux complet --no-push : branche dédiée 'data/seed-catalog-20261211-2157', seul public/seed_catalog.json commité, main inchangée
  ✔ PASS: Interruption SIGINT (Ctrl-C) : code 130 et fichier partiel conservé pour reprise
  ✔ PASS: --dry-run --count=2 --sims=2 sur le vrai dépôt : aucune branche/commit/push, arbre intact, log écrit

=== Résumé : 13 / 13 vérifications réussies ===
```

---

## 4. Écarts et observations

1. **Comportement `--dry-run` sur une branche de travail** : en exécution réelle, le script exige strictement la branche `main` et exécute `git pull --ff-only origin main`. En `--dry-run`, une branche différente de `main` émet un avertissement sans bloquer et l'écriture par défaut est isolée dans un répertoire temporaire afin de laisser le dépôt strictement intact.
2. **Gestion `Ctrl-C` / `SIGINT` avec FIFO** : en shell non interactif, les processus lancés en arrière-plan (`&`) ignorent `SIGINT` ; `bake-and-publish.sh` intercepte donc `INT`/`TERM` dans le script principal et relaie `SIGTERM` à `bake-seeds.mjs` pour garantir la sauvegarde de `*.partial.json` avant sortie avec code `130`.
3. **Validation bloquante sans dépendance npm** : la validation de schéma, de `balanceHash` et de taille (`< 500 Ko`) réutilise `esbuild` déjà présent dans `node_modules` pour exécuter directement [`validateSeedCatalog`](../../src/game/seedCatalog.ts), [`computeBalanceHash`](../../src/game/balanceHash.ts) et [`GENERATOR_VERSION`](../../src/game/generator/index.ts).
