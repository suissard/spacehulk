# Compte rendu — Audit ProcGen et durcissement Déterminisme / Headless (Jalons 0 et 1)

- **Branche** : `feat/procgen-jalon-0-1` (base `main` = `4c71d1c`, précédé de `e0ad51b`)
- **Date** : 2026-12-11
- **État initial mesuré** : `npm run lint` vert · `npm test` : **116 fichiers / 819 tests** passés · `npm run build` vert
- **Périmètre** : Jalons 0 et 1 uniquement (aucun générateur de `LevelBlueprint`, catalogue de seeds ni CLI de baking anticipés).

---

## 1. Ce qui a été mesuré (Jalon 0 — Audit)

L'inspection directe de la base de code ([docs/procgen-audit.md](file:///home/admini/spacehulk/docs/procgen-audit.md)) montre que le cahier des charges ([cahier-des-charges-procgen.md](file:///home/admini/spacehulk/docs/cahier-des-charges-procgen.md)) surestime largement le travail préalable à réaliser sur les fondations, tout en sous-estimant l'écart fonctionnel sur les nouveaux objectifs de mission :

1. **Déterminisme & PRNG déjà en place** : [src/game/rng.ts](file:///home/admini/spacehulk/src/game/rng.ts) (`createRng`, `mixSeed`, `deriveSeed`, `createRngStream`, `seedRngState`, `hashString`, `hashMission`) et [`withGameRng`](file:///home/admini/spacehulk/src/game/engine.ts#L1606-L1635) fournissent déjà un PRNG Mulberry32 à flux sérialisé (`GameState.rngState`), avec sous-graines isolées pour le butin (`loot.ts`), les compositions ennemies (`enemyRoster.ts`) et les effets cosmétiques (`combat.ts`).
2. **Moteur déjà découplé et *headless*** : `src/game/engine.ts`, `combat.ts`, `ai.ts`, `salvagerAi.ts` et `src/game/sim/` ne contiennent **aucun** import de rendu (`src/render/`), d'audio (`src/audio/`, `tone`), de React (`src/components/`, `src/hooks/`, `src/pages/`, `react`) ni d'API DOM/`window`/`localStorage`. Vitest s'exécute déjà sous `environment: 'node'`. Point de vigilance relevé pour le Jalon 5 (CLI) : [catalog/bodies.ts](file:///home/admini/spacehulk/src/game/catalog/bodies.ts) et [catalog/equipment.ts](file:///home/admini/spacehulk/src/game/catalog/equipment.ts) importent des chaînes SVG via le suffixe Vite `?raw`.
3. **Générateur existant** : `src/game/generator/` assemble déjà des cartes déterministes par tronçons (`7×7`, arbre couvrant + boucles tactiques, validation BFS, `minSpawnDistance`, découpage des lignes droites, fallback garanti).
4. **Écarts majeurs sur les objectifs et la validation** :
   - Sur les 6 types du cahier des charges, seul `KILL_COUNT` (`ELIMINATION`, sans extraction finale) est proche ; `BOX_RETRIEVAL` (`RETRIEVAL`) ne supporte que `isExtractionAtEntry = true` (tuiles `4`) ; `PURGE_ROOM` (`PURGE`) ne gère qu'une seule baie (`3`) sans extraction ; `SURVIVE_TURNS` (`DEFEND`) n'a pas de `HOLD_ZONE` ; **`ASSASSINATION`** (`BOSS_ROOM` + Boss pré-placé) et **`SECURE`** (action de scellement de brèche `5`) sont **absents**.
   - Manquent également : le cycle générique `OBJECTIVE_COMPLETE → EXTRACTED`, la validation `PA_opt <= 0.65 * PA_max`, la prise de `loot` par les bots, le score de dangerosité `D`, `balanceHash`, `seed_catalog.json` et le CLI `bake-seeds`.

---

## 2. Ce qui a été corrigé et durci (Jalon 1)

Les modifications de code sont volontairement minimales, sans toucher au rendu ni renommer de modules existants :

1. **Exposition de l'état final et des événements bruts dans `runMatch.ts`** ([src/game/sim/runMatch.ts](file:///home/admini/spacehulk/src/game/sim/runMatch.ts)) :
   - Ajout de `DetailedMatchResult` (`{ result, finalState, events }`) et de la fonction `runMatchDetailed(config)`, partageant le même cœur `playMatch` que `runMatch(config)` (comportement inchangé pour tous les appelants existants).
2. **Injection RNG dans `instantiateModifierPreset`** ([src/game/sim/duelModifiers.ts](file:///home/admini/spacehulk/src/game/sim/duelModifiers.ts#L345-L355)) :
   - Ajout du paramètre optionnel `rng: () => number = Math.random` à `instantiateModifierPreset`, qui était le seul appel `Math.random` non injectable dans `src/game/sim/`. La valeur par défaut préserve strictement le comportement existant.
   - Les 12 autres fallbacks `deps.rng ?? Math.random` recensés dans `engine.ts`, `combat.ts` et `ai.ts` conservent leur défaut pour rétrocompatibilité d'appels unitaires directs et sont systématiquement contournés par `withGameRng` en simulation comme en jeu normal.
3. **Preuve automatisée de déterminisme et d'isolation *headless*** ([src/game/__tests__/procgenDeterminismAndHeadless.test.ts](file:///home/admini/spacehulk/src/game/__tests__/procgenDeterminismAndHeadless.test.ts)) :
   - Vérifie l'égalité stricte de `finalState` (`GameState`), `events` (`GameEvent[]`) et `result` (`MatchResult`) entre deux exécutions sur les 4 types de contrats procéduraux (`PURGE_ROOM`, `KILL_COUNT`, `BOX_RETRIEVAL`, `SURVIVE_TURNS`), sur une carte à tronçons générée, avec politiques `prudent` et `offensif`, avec et sans réactions, et avec dotations/armures surchargées.
   - Vérifie la stricte concordance entre `createMatchStepper` et `runMatchDetailed`.
   - Vérifie à l'exécution (via espions levants) que ni `Math.random` ni `Date.now` ne sont invoqués pendant la génération, `runMatchDetailed` ou `runDuel`.
   - Vérifie le déterminisme de `instantiateModifierPreset` avec RNG injecté.
   - Vérifie l'exécution sans `window`, `document` ni `localStorage`, et parcourt récursivement la fermeture transitive des imports de `src/game/sim/` pour échouer immédiatement si un module de rendu, audio, UI, stockage, réseau ou une API navigateur y est introduit.

---

## 3. Ce qui reste et recommandation pour la suite

Le chantier est prêt pour les jalons 2 à 5, selon le découpage recommandé dans [docs/procgen-audit.md](file:///home/admini/spacehulk/docs/procgen-audit.md#L168-L190) :

- **Jalon 2** : introduire `LevelBlueprint` + adaptateur vers `MissionDef` en s'appuyant sur les tronçons existants, et ajouter le support d'une zone `EXTRACTION` distincte de `ENTRY` (`isExtractionAtEntry = false`).
- **Jalon 3** : implémenter les mécaniques manquantes (`ASSASSINATION`, `DEFEND` sur `HOLD_ZONE`, `PURGE` multi-secteurs, `SECURE` avec scellement des brèches `5`, phase d'extraction post-objectif), étendre `salvagerAi.ts` (y compris collecte de `loot` à 50 %), et ajouter `PA_opt` + détour `REWARD` + réparation locale dans `validation.ts`.
- **Jalon 4** : ajouter le calcul de `dangerScore` / filtrage de faisabilité dans `src/game/sim/` et `computeBalanceHash()` sur les catalogues d100/règles.
- **Jalon 5** : créer le CLI parallélisé `bake-seeds` (en tenant compte des imports `.svg?raw` via `esbuild` ou loader dédié) pour produire `seed_catalog.json`, puis brancher `MissionSelector` dans la campagne sans casser les sauvegardes existantes.
