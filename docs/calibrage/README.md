# Calibrage & Références de Simulation (`docs/calibrage/`)

> **Pourquoi la référence a changé (`corpus-v1` → `corpus-v2`) :**  
> Le passage du taux de victoire global sur `corpus-v1` de **64,1 % à 91,3 %** n'est **pas** dû à une dérive des règles de combat ni à un bug. Avant le commit `1d6965b` (Jalon 3b), le bot escouade (`salvagerAi`) ne savait pas purger les secteurs `PURGE_ROOM` ni gérer `DEFEND` (`HOLD_ZONE`), puis le commit `3094068` l'a doté du repli coordonné post-objectif. `corpus-v1-d6.json` mesurait donc un bot obsolète ; **`corpus-v2-d100.json` re-baseline la référence sur le bot actuel, sans modifier les règles de combat**.

---

## 1. Inventaire des fichiers

| Fichier | Rôle | Statut |
| :--- | :--- | :--- |
| [`corpus-v1-d6.json`](./corpus-v1-d6.json) | Archive historique D6 (bot pré-Jalon 3b, 320 parties, **64,1 %** global) | **Figé — ne jamais modifier ni réécrire** |
| [`corpus-v1-d100.json`](./corpus-v1-d100.json) | Archive de calibration d100 initiale contre `corpus-v1` (**64,4 %** global) | **Archive — conservée intacte** |
| [`corpus-v2-d100.json`](./corpus-v2-d100.json) | **Référence par défaut** (bot post-Jalon 3b & extraction, d100, **91,3 %** global, `balanceHash = f41e1e776205f530`) | **Référence active par défaut** |

---

## 2. Protocole de re-baselining

### Ce qui invalide une référence

Une référence de calibration couple **trois composantes** :
1. **Les règles et catalogues du jeu** (armes, armures, tables d100, coûts PA, PV ennemis, vivier, bornes du générateur) — capturés par **`balanceHash`** (`computeBalanceHash()` dans [`src/game/sim/aggregate.ts`](../../src/game/sim/aggregate.ts)).
2. **La définition des contrats du corpus** (`proc-1..6`, `mission2`, `mission4`, cycle objectif → extraction, taille des cartes et objectifs).
3. **Le comportement du bot de simulation** (`salvagerAi.ts`, `ai.ts`, politique `prudent`).

Une référence devient caduque dès lors que **les règles changent OU que l'IA progresse/change significativement** (même à `balanceHash` inchangé). Dans les deux cas, les deux systèmes comparés ne partagent plus les mêmes hypothèses expérimentales.

### Quand re-baseliner ?

Re-baseliner (créer `corpus-v(N+1)`) est légitime **uniquement** lorsque :
- une évolution **intentionnelle et validée** des règles, des contrats ou de l'IA modifie durablement le niveau de référence ;
- la cause de chaque écart par contrat par rapport à `corpus-vN` a été **mesurée, expliquée et vérifiée** sur des parties individuelles (`runMatch`) ;
- l'ancienne référence `corpus-vN` est **conservée intacte** en archive.

> [!CAUTION]
> **Règle d'or anti-masquage :** re-baseliner ne doit **jamais** servir à faire passer un test rouge. Si un contrat régresse (`W` baisse ou `ABORTED` augmente) pour une raison inconnue ou non expliquée, on **bloque**, on enquête et on documente la régression — on ne l'absorbe jamais dans une nouvelle référence.

### Comment prouver qu'un écart impose un re-baselining (et non un correctif) ?

1. **Vérifier `balanceHash`** : comparer l'empreinte active (`computeBalanceHash()`) à celle attendue. Si `balanceHash` est inchangé malgré un fort écart sur `corpus-vN`, l'écart provient du générateur de cartes, des conditions de victoire ou de l'IA (et non des stats de combat).
2. **Comparer par contrat et par cause** : exécuter `node scripts/calibrate-d100.mjs --ref=v1 --no-write` et analyser le tableau contrat par contrat (taux de victoire `W`, tours moyens, pertes moyennes, causes de défaite et `ABORTED`).
3. **Inspecter des parties témoins** : vérifier sur quelques graines (ex. `proc-1` graine 1..5) que le bot gagne ou perd légitimement selon les nouvelles capacités (ex. Zora incinère les secteurs `PURGE_ROOM` puis l'escouade rejoint la zone d'extraction en 6–8 tours).
4. **Conserver l'historique** : créer une nouvelle version `corpus-v(N+1)-d100.json` embarquant `corpusVersion`, `date`, `balanceHash`, `policyId` et `reason`, tout en gardant `corpus-v1` lisible et testable dans [`src/game/__tests__/calibration.test.ts`](../../src/game/__tests__/calibration.test.ts).

---

## 3. Commandes CLI (`scripts/calibrate-d100.mjs`)

```bash
# Comparer le modèle actuel contre la référence par défaut (corpus-v2-d100.json)
# sans modifier les fichiers de référence figés :
node scripts/calibrate-d100.mjs

# Comparer explicitement contre corpus-v1 (archive D6) ou corpus-v2 :
node scripts/calibrate-d100.mjs --ref=v1 --no-write
node scripts/calibrate-d100.mjs --ref=docs/calibrage/corpus-v1-d6.json --no-write
node scripts/calibrate-d100.mjs --ref=v2 --no-write

# Exécuter un sondage rapide sur 10 graines par contrat :
node scripts/calibrate-d100.mjs --seeds=10 --no-write

# Écrire intentionnellement la référence figée (uniquement lors d'un re-baselining validé) :
node scripts/calibrate-d100.mjs --write-ref --date=2026-12-12
```

---

## 4. Règle `PURGE_ROOM` par palier (exception Initiation)

- **Palier 1 — Initiation (`#1..#3`, ex. `proc-1`)** : **`1` secteur infesté** conservé pour permettre aux nouveaux joueurs de découvrir la mécanique du Chalumeau Purgeur et du repli post-objectif sur une carte lisible.
- **Paliers 2 à 5 (`#4+`, ex. `proc-6`)** : **plancher strict à `2` secteurs minimum** (`2` au palier 2, `2` ou `3` aux paliers 3–5), sur des branches/sections topologiquement distinctes (`BFS >= 5`), vérifié par [`validateGeneratedMission`](../../src/game/generator/validation.ts) et garanti même dans [`buildGuaranteedFallbackMission`](../../src/game/generator/fallback.ts).
