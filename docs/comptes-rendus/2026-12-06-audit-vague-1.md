# Compte rendu — Exécution Vague 1 de l'audit technique

Date : 2026-12-06  
Branche : `fix/audit-vague-1` (base `main` = `3e57907`)  
Audit de référence : `docs/audit-code-2026-12-05.md`

Toutes les 7 entrées **E1 → E7** de la Vague 1 (`A28`, `A14`, `A11`, `A12`, `A22`, `A23`, `A7`, `A3`, `A17`, `A6`, `A18`) ont été traitées dans l'ordre du plan, avec test rouge préalable pour chaque bug de fond, zéro paquet npm ajouté, aucun serveur persistant lancé, et aucun `git push`. Les deux suites Python d'intégration PocketBase (`economy_api_test.py` et `admin_api_test.py`) ont également pu être exécutées localement contre le binaire `server/bin/pocketbase-0.40.6` dans des répertoires éphémères isolés.

---

## E1 — `A28`, `A14` (configuration Vite et précache Service Worker)

- **Causes exactes** :
  - `A28` (`vite.config.ts:26` vs `vite.config.ts:32`) : `BASE` était évalué au niveau module via `process.env.VITE_APP_BASE` avant l'appel à `loadEnv(mode, process.cwd(), 'VITE_')` dans `defineConfig`. Un `VITE_APP_BASE` posé dans `.env` ou `.env.local` était silencieusement ignoré au profit de `/terra-nullius/`.
  - `A14` (`vite.config.ts:128-130`) : `workbox.globPatterns` (`**/*.{js,css,html,woff2,svg}`) et `globIgnores` (`vendor-tone`, `manifest.webmanifest`) laissaient entrer `simWorker-*.js` (~260 Ko) et les 6 chunks exclusivement admin (~144 Ko) dans le précache SW servi à tous les joueurs (26 entrées, **1 542,08 KiB** avant correctif).
- **Commit du test rouge** : `38824a8` — `src/pwa/__tests__/viteConfig.test.ts` (4 échecs initiaux : `.env.local` et `.env` ignorés par `vite.config.ts`, chunks admin non préfixés et non exclus de `globIgnores`).
- **Commits du correctif** : `4cc1526` (`vite.config.ts`, `.env.example`, `src/pwa/__tests__/viteConfig.test.ts`), suivi de `1740d22` (remplacement du préfixe d'exemple dans le test et `.env.example` par un préfixe neutre `/epave-dev/` pour respecter `src/game/__tests__/purity.test.ts`).
- **Ce qui est vérifié et comment** :
  - `npx vitest run src/pwa/__tests__/viteConfig.test.ts` : 6/6 tests verts (`.env.local`, `.env` avec `/`, priorité de la variable shell pour un sous-préfixe et `/`, repli `/terra-nullius/`, règle `chunkFileNames`, présence de `**/admin-*.js` et `**/simWorker-*.js` dans `globIgnores`).
  - Builds de déploiement vérifiés :
    - `VITE_APP_BASE=/spacehulk/ npm run build` → `manifest.webmanifest` porte `"start_url":"/spacehulk/"`, `dist/sw.js` porte `createHandlerBoundToURL("/spacehulk/index.html")`.
    - `VITE_APP_BASE=/ npm run build` → `manifest.webmanifest` porte `"start_url":"/"`, `dist/sw.js` porte `createHandlerBoundToURL("/index.html")`.
  - Mesure précache SW avant / après : **26 entrées (1 542,08 KiB) → 19 entrées (1 148,03 KiB)**, soit **−7 entrées et −394,05 KiB (−403,5 Ko)**. Les 6 chunks `admin-*.js` (`admin-MatchViewer`, `admin-SimulationPage`, `admin-SimMapPicker`, `admin-MapEditorPage`, `admin-adminFormat`, `admin-ExperimentPage`) et `simWorker-*.js` restent émis dans `dist/assets/` (chargeables à la demande en navigation admin sans 404), sont totalement absents de `dist/sw.js`, et `dist/assets/index-*.js` n'importe statiquement aucun chunk `admin-*` (uniquement `vendor-react` et `vendor-pocketbase`).
- **Arbitrages pris seul** :
  - Utilisation de `rollupOptions.output.chunkFileNames` (préfixant `assets/admin-[name]-[hash].js` uniquement si `!chunkInfo.isEntry` et que 100 % des `moduleIds` appartiennent aux dossiers/modules exclusivement admin : `src/pages/admin/`, `src/editor/`, `src/game/sim/`, `src/game/salvagerAi.ts`, `src/hooks/useSimulationRunner.ts`, `src/net/devTools.ts`) plutôt que `manualChunks`. Un premier essai avec `manualChunks('admin-shared')` avait incité Rollup à déplacer du code moteur partagé dans `admin-shared` et à le faire importer par `index-*.js`, ce qui aurait cassé le mode hors ligne joueur ; `chunkFileNames` conserve intact le graphe de découpage Rollup.
  - L'avertissement cosmétique `fonts/fonts.css` au build (`index.html:16`) n'a pas été modifié afin de rester strictement dans le périmètre d'E1.

---

## E2 — `A11`, `A12` (fiabilité de la CI et couverture API)

- **Causes exactes** :
  - `A11` (`src/game/__tests__/enemyComposition.test.ts:337-338`) : le test lançait une partie complète sans borne `turnLimit` sur `getProceduralMission(40)` (~4 163 ms mesurés pour une limite Vitest de 5 000 ms).
  - `A12` (`.github/workflows/ci.yml:72`, `server/tests/economy_api_test.py`) : le job `pocketbase-api` n'exécutait jamais `server/tests/admin_api_test.py`, et `economy_api_test.py` ne couvrait ni `POST /api/economy/armors/buy` ni le cycle d'armures engagées/restituées.
- **Commit** : `635a375` (`src/game/__tests__/enemyComposition.test.ts`, `.github/workflows/ci.yml`, `server/tests/economy_api_test.py`).
- **Ce qui est vérifié et comment** :
  - `enemyComposition.test.ts:337` utilise désormais la carte de référence compacte `REFERENCE_MISSIONS[0]` dotée du palier 5 (`balance: getProceduralMission(40).balance`) avec `turnLimit: 3`, et renforce l'assertion en vérifiant au moins 2 types d'ennemis distincts (`result.enemies.length >= 2`). Durée ramenée de **4 163 ms à ~700 ms** (~6× plus rapide, > 4,2 s de marge).
  - `ci.yml` ajoute une seconde étape dans `pocketbase-api` lançant `python3 -I server/tests/admin_api_test.py` sur un PocketBase éphémère dédié (`127.0.0.1:18092`).
  - `economy_api_test.py` ajoute la section `6 ter` couvrant `/api/economy/armors/buy` (solde insuffisant, prérequis `LEVEL_LOCKED`, `UNKNOWN_ARMOR`, `INVALID_QUANTITY`, achat + rejeu idempotent, plafond `STOCK_FULL`, achat `SUPER_HEAVY`, déploiement + restitution victoire/défaite). Les cas spécifiquement rouges liés aux bugs `A3` (tutoriels seuls) et `A17` (`survivingArmors` en `pending`) ont été placés dans le commit de test rouge d'E5 (`a9dc00c`) afin que chaque commit de test rouge corresponde exactement au correctif qu'il précède.
  - Exécution locale vérifiée : `python3 -m py_compile` + exécution complète de `economy_api_test.py` (`ÉCHECS: 0`) et `admin_api_test.py` (`tout est conforme`) contre `server/bin/pocketbase-0.40.6`.
- **Arbitrages pris seul** :
  - En exécutant `admin_api_test.py` immédiatement après `economy_api_test.py` sur la même instance PocketBase, le limiteur de débit d'authentification PocketBase a rejeté les requêtes d'auth d'`admin_api_test.py`. L'exécution dans deux instances éphémères séparées (ports `18091` et `18092`, deux `TMPDIR`) garantit une CI déterministe sans affaiblir les règles de rate-limit.

---

## E3 — `A22` (`DEFAULT_SLOT_CODES` vs `SQUAD_SLOTS` et migration v1 → v2)

- **Cause exacte** : `src/game/individuals.ts:355` déclarait `DEFAULT_SLOT_CODES = ['L', 'Z', 'G', 'A', 'C']` alors que `src/game/missions.ts:35-41` définit `SQUAD_SLOTS` avec `['L', 'Z', 'G', 'D', 'N']`. Les emplacements `D` (Dax) et `N` (Nori) ne recevaient ni individu, ni affinité en partie (`buildAffinitiesByCode`), ni migration de nom personnalisé.
- **Commit du test rouge** : `af22e11` — `src/game/__tests__/individualsMigration.test.ts` (2 échecs initiaux montrant que `DEFAULT_SLOT_CODES` contenait `A`/`C` au lieu de `D`/`N`, que `D`/`N` n'avaient aucun individu ni affinité, et qu'une sauvegarde v1 n'était pas migrée en v2).
- **Commit du correctif** : `449b982` — `src/game/individuals.ts` :
  - `DEFAULT_SLOT_CODES` est désormais dérivé directement de `SQUAD_SLOTS.map((slot) => slot.code)` (source unique, zéro cycle TS vérifié par `useGameContexts.test.ts`).
  - `INDIVIDUAL_ROSTER_VERSION` passe à `2` (en conservant la clé `terranullius_individuals_v1` pour migrer les données déjà persistées).
  - `parseAndMigrateIndividualsState` remappe en v1 → v2 `A → D` et `C → N` via `LEGACY_V1_SLOT_FALLBACK` dès que `D`/`N` sont absents (aucun individu perdu), ignore tout code inconnu (`X_UNKNOWN`, anciens `A`/`C`), et reste strictement idempotente à la relecture d'une sauvegarde v2.
- **Ce qui est vérifié et comment** : `npx vitest run src/game/__tests__/individualsMigration.test.ts src/game/__tests__/individuals.test.ts src/pages/__tests__/individualsPages.test.ts src/hooks/__tests__/useGameContexts.test.ts` (16/16 verts, 0 cycle de modules).
- **Arbitrages pris seul** :
  - Conservation du nom de clé `terranullius_individuals_v1` avec `version: 2` dans le JSON (au lieu de créer une nouvelle clé `v2`) pour éviter des clés orphelines dans `localStorage` et garder la purge `A23` cohérente.

---

## E4 — `A23`, `A7` (fuite inter-comptes et course `logout()` pendant `syncAll()`)

- **Causes exactes** :
  - `A23` (`src/net/syncMerge.ts:73-83`) : `SESSION_STORAGE_KEYS` omettait `terranullius_individuals_v1`, `terranullius_squad_armor_v1` et `terranullius_armor_stock_v1`.
  - `A7` (`src/hooks/useCloudSync.ts:106-170,290-307`) : `syncAll()` lisait `userRef.current` en entrée mais ne revérifiait jamais l'identité ni l'époque après `await fetchRemoteDoc` / `await pushRemoteDoc`, permettant à une synchro en vol de réappliquer les données du compte quitté, réécrire `terranullius_sync_meta_v1` et repasser le statut à `'synced'`.
- **Commit du test rouge** : `721a1aa` — `src/net/__tests__/syncMerge.test.ts` (2 échecs : les 3 clés n'étaient pas purgées et remontaient dans l'inventaire automatisé de toutes les clés `terranullius_*` de `src/`) et `src/hooks/__tests__/useCloudSyncRace.test.ts` (1 échec : `applyProgression` était rappelé avec les données du compte A après `logout()`).
- **Commit du correctif** : `223bbdc` — `src/net/syncMerge.ts`, `src/hooks/useEconomyContext.ts`, `src/hooks/useCloudSync.ts`, `src/hooks/usePreferencesContext.ts`, `src/hooks/__tests__/useCloudSyncRace.test.ts` :
  - Ajout des 3 clés dans `SESSION_STORAGE_KEYS`, centralisation de `LOCAL_ARMOR_STOCK_KEY` dans `src/net/syncMerge.ts` (importé dans `useEconomyContext.ts`), et réinitialisation en mémoire de `squadArmors` et `individualsState` à la déconnexion via `onLogout` dans `usePreferencesContext.ts`.
  - Ajout de `authEpochRef` dans `useCloudSync.ts`, incrémenté à chaque `logout()` et changement de compte (`authStore.onChange`), avec garde `isStale()` vérifiée avant/après chaque `await`, avant toute écriture/transition de statut, dans `catch` et dans `finally`.
- **Inventaire complet des clés `localStorage` dans `src/`** :
  - **Purgées au `logout()` (12 clés)** : `terranullius_progression_v1`, `terranullius_squad_loadout_v1`, `terranullius_squad_armor_v1`, `terranullius_individuals_v1`, `terranullius_armor_stock_v1`, `terranullius.paint.v1`, `terranullius_economy_server_v1`, `terranullius_mission_run_v1`, `terranullius_pending_completions_v1`, `terranullius_economy_idem_v1`, `terranullius_save_v2`, `terranullius_sync_meta_v1`.
  - **Conservées volontairement (7 clés appareil / hors ligne)** : `terranullius_ai_speed_v1`, `terranullius_timer_seconds_v1`, `terranullius_timer_enabled_v1`, `terranullius_clean_mode_v1`, `terranullius_onboarding_seen_v1`, `terranullius_audio_enabled_v1`, `terranullius_economy_v1`.
- **Ce qui est vérifié et comment** : `npx vitest run src/net/__tests__/syncMerge.test.ts src/hooks/__tests__/useCloudSyncRace.test.ts src/hooks/__tests__/useCloudSync.test.ts src/hooks/__tests__/useGameContexts.test.ts` (22/22 verts ; vérification explicite que `statuses` vaut `['syncing', 'guest']` et ne repasse jamais à `'synced'`).
- **Arbitrages pris seul** :
  - `terranullius_economy_v1` (économie hors ligne lorsque PocketBase est absent) est conservée hors `SESSION_STORAGE_KEYS` car elle ne sert jamais en mode compte connecté (`SERVER_ECONOMY_CACHE_KEY` sert de cache serveur) ; cela est documenté et verrouillé par le test d'inventaire dans `syncMerge.test.ts`.

---

## E5 — `A3`, `A17` (frontière client/serveur de l'économie d'armures)

- **Causes exactes** :
  - `A3` (`server/pb_hooks/economy.pb.js:380` vs `src/domain/progression.ts:67-73`) : `/api/economy/armors/buy` comptait `s.validatedMissionKeys(txApp, userId).length` sans exclure `tuto:*`, permettant à un compte ayant 2 tutoriels et 0 contrat d'acheter `SUPER_HEAVY`.
  - `A17` (`server/pb_hooks/economy.pb.js:154-166,218-222,279`) : `storedOutcome` ne figeait pas `survivingArmors` lors d'un passage en `pending`, et la validation relisait `b.outcome.survivingArmors` (permettant à une seconde requête de falsifier les armures survivantes, ou perdant toutes les armures sur relance automatique à `outcome` vide). `/missions/fail` omettait aussi `survivingArmors` dans `run.outcome`.
- **Commit du test rouge** : `a9dc00c` — `server/tests/economy_api_test.py` (5 échecs live contre PocketBase reproduisant l'achat indu de `SUPER_HEAVY` avec 2 tutoriels seuls, l'absence de `survivingArmors` dans `run.outcome` en `pending` et `/missions/fail`, la falsification acceptée sur la 2e requête, et la perte d'armure sur relance à corps vide) + `src/economy/__tests__/armorPurchase.test.ts` (1 échec).
- **Commit du correctif** : `771e24e` — `src/domain/progression.ts`, `src/utils/progression.ts`, `src/economy/rules.ts`, `server/pb_hooks/economy.pb.js`, `server/pb_hooks/lib/economy.cjs` (regénéré par `npm run build:hooks`), `src/economy/__tests__/armorPurchase.test.ts` :
  - Export du helper partagé `countCompletedContracts(keys)` utilisé des deux côtés (`getCompletedLevelsCount` côté client, `s.rules.countCompletedContracts(...)` côté serveur).
  - Assainissement de `survivingArmors` depuis `rawOutcome` dès la construction de `storedOutcome` (ligne ~160), réutilisation directe dans `s.settleRunArmors`, et enregistrement dans `run.outcome` sur `/missions/fail`.
- **Ce qui est vérifié et comment** : `npm run build:hooks` + `git diff --exit-code server/pb_hooks/lib/economy.cjs` + Vitest (`rules.test.ts` + `armorPurchase.test.ts`, 23/23 verts) + `economy_api_test.py` contre PocketBase (`ÉCHECS: 0`).
- **Arbitrages pris seul** : aucun écart ; mise en œuvre fidèle au mécanisme existant `src/economy/rules.ts → server/pb_hooks/lib/economy.cjs`.

---

## E6 — `A6` (perte définitive d'une dotation lourde lors d'une armure manquante)

- **Cause exacte** : `src/hooks/useGameSession.ts:216-258` calculait `plan.deployedKits` via `planSquadDeployment` avant `planSquadArmorDeployment`, puis envoyait ce `plan.deployedKits` non recalculé à `serverEconomyRef.current.startMission(...)` même lorsqu'une armure manquante avait rétrogradé l'arme en `HEAVY_RIVETER`.
- **Commit du test rouge** : `0df4837` — `src/hooks/__tests__/useGameSessionDeployment.test.ts` (2 échecs initiaux montrant que `ROTARY_AUTOCANNON` était envoyé à `startMission` malgré la rétrogradation en `HEAVY_RIVETER`, aussi bien en contrat standard qu'en contrat Purge avec prêt gratuit).
- **Commit du correctif** : `18a1252` — `src/economy/deployment.ts`, `src/hooks/useGameSession.ts`, `src/hooks/__tests__/useGameSessionDeployment.test.ts` :
  - Extraction de `planSquadFullDeployment(...)` dans `src/economy/deployment.ts`, qui planifie dotations + armures, applique la rétrogradation d'armes incompatibles en `HEAVY_RIVETER`, puis recalcule `deployedKits` et `lentCodes` via `applyKitBudget` sur les dotations finales lorsqu'une arme a été rétrogradée.
- **Ce qui est vérifié et comment** : `npx vitest run src/hooks/__tests__/useGameSessionDeployment.test.ts src/economy/__tests__/kits.test.ts` (19/19 verts, couvrant : armure lourde manquante + survivant, contrat Purge avec prêt + arme lourde rétrogradée + arme légère conservée, stock partiel 2 armes lourdes / 1 armure lourde).
- **Arbitrages pris seul** :
  - Recalcul via `applyKitBudget(finalLoadouts, activeCodes, kitStock, getMissionLentKits(mission))` plutôt qu'un simple filtrage : cela garantit aussi qu'en cas de prêt de contrat, un emplacement conservant l'arme prêtée récupère bien le prêt gratuit même si un autre emplacement a été rétrogradé.

---

## E7 — `A18` (idempotence serveur isolée par motif et `snapshot` en transaction)

- **Causes exactes** :
  - `server/pb_hooks/lib/server.cjs:109-121` : `previousResult` interrogeait `ledger` sur `(user, idempotencyKey)` sans filtrer par `reason`, alors que 6 routes partagent cette colonne (`kit_purchase`, `armor_purchase`, `purchase`, `booster`, `admin_grant`, `admin_reset`) avec un index unique `(user, idempotencyKey)` et une limite `max: 64`.
  - `server/pb_hooks/economy.pb.js:236,294,355,409,469,522,574` et `server/pb_hooks/admin.pb.js:116,141` : tous les handlers transactionnels appelaient `s.snapshot(e.app, userId)` hors de `runInTransaction`.
- **Commit du test rouge** : `c99ae85` — `server/tests/economy_api_test.py` (3 échecs live : `/armors/buy` et `/boosters/open` renvoyaient le résultat JSON de `/kits/buy` sur clé partagée, idem pour clé de 64 caractères), `server/tests/admin_api_test.py` (2 échecs live : `/admin/economy/reset` court-circuité par la clé de `/grant`), et `src/economy/__tests__/armorPurchase.test.ts` (1 échec : 8 appels `s.snapshot(e.app,` détectés dans `economy.pb.js`).
- **Commit du correctif** : `7a8e105` — `server/pb_hooks/lib/server.cjs`, `server/pb_hooks/economy.pb.js`, `server/pb_hooks/admin.pb.js` :
  - Ajout de `scopedIdempotencyKey(reason, key)` dans `server.cjs` : stocke `${reason}:${key}` (≤ 64 car.), ou `h:${$security.sha256(raw).slice(0, 62)}` si le couple dépasse 64 caractères (compatibilité garantie avec `max: 64` et `idx_ledger_idem` sans migration destructive).
  - `previousResult(app, userId, idempotencyKey, reason)` filtre sur `reason = {:r}` et accepte aussi bien la clé scopée que la clé brute héritée d'avant mise à jour (rétrocompatibilité totale).
  - Déplacement de `s.snapshot(txApp, userId)` à l'intérieur de `runInTransaction` dans les 7 routes mutantes de `economy.pb.js` et les 2 routes de `admin.pb.js` (y compris sur rejeu idempotent).
- **Ce qui est vérifié et comment** :
  - Vitest (`armorPurchase.test.ts` : 7/7 verts) + `npm run lint` (ESLint sur les hooks PocketBase).
  - `economy_api_test.py` (`ÉCHECS: 0`) : clé partagée entre `/kits/buy`, `/armors/buy` et `/boosters/open` isolée ; clé de 64 caractères acceptée et isolée ; 6 appels concurrents avec la même clé sur `/armors/buy` strictement idempotents (un seul débit).
  - `admin_api_test.py` (`tout est conforme`) : clé partagée entre `/admin/economy/grant` et `/admin/economy/reset` isolée.
- **Arbitrages pris seul** :
  - Repli SHA-256 tronqué (`h:<62 hex>`) au-delà de 64 caractères plutôt qu'une migration SQLite élargissant `ledger.idempotencyKey` : aucun risque de migration en production et compatibilité immédiate avec l'index unique existant `idx_ledger_idem`.
  - L'activation optionnelle de `logAuthId` mentionnée dans l'audit reste hors périmètre d'E7 et a été notée dans le tableau de suivi.

---

## Constats repérés hors périmètre Vague 1 (non modifiés)

1. **Limiteur de débit d'auth entre scripts Python consécutifs** : lancer `economy_api_test.py` et `admin_api_test.py` l'un après l'autre sur la même instance PocketBase déclenche le rate-limiter d'auth PocketBase ; contourné proprement en CI via deux instances éphémères dédiées (E2).
2. **Avertissement cosmétique `fonts/fonts.css` au build** (`index.html:16`) : signalé dans `A28`, laissé hors périmètre E1.
3. **Autres tests de simulation longs** (`simulation.test.ts`, `salvagerAi.test.ts`, `experiment.test.ts`) : déjà protégés par timeouts dédiés mais représentent l'essentiel des ~29 s de la suite Vitest ; à découper éventuellement en `test:sim` si souhaité en Vague 3.
4. **Activation `logAuthId` PocketBase** : mentionnée en marge d'`A18`, laissée hors périmètre E7.
