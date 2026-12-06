# Audit technique du code — Terra Nullius (2026-12-05)

> Périmètre : dépôt `/home/admini/spacehulk` sur `main` @ `567a4a9` (React 19, TypeScript, Vite 6, Canvas 2D, PocketBase 0.40.6, Vitest 3, PWA).
> Continuité : cet audit prolonge [`audit.md`](../audit.md) et [`audit-v2.md`](../audit-v2.md) (2026-12-01). Les constats déjà traités (`B1`–`B6`, `M1`–`M11`, `N1`, `N2`, `N6`, `N7`) ne sont pas répétés ; les reliquats encore ouverts (`N3`–`N5`, `N8`–`N11`, `m1`–`m5`) sont réévalués à l'état actuel, et l'analyse porte prioritairement sur les évolutions récentes (individus aléatoires, armures consommables, outils d'administration, contrats 100 % tronçons).

---

## 1. Synthèse

1. **État général** : le socle métier (`src/game/`, reducer pur, 0 cycle runtime, `lint` et `tsc` à 0 erreur, 518 tests Vitest) est solide, mais l'accélération fonctionnelle récente (armures, individus, outils admin) a introduit plusieurs bugs de persistance et de frontière client/serveur.
2. **Problème le plus coûteux #1 (`A22`, `A23`)** : `DEFAULT_SLOT_CODES` (`['L','Z','G','A','C']`) ne correspond pas à `SQUAD_SLOTS` (`['L','Z','G','D','N']`), privant les emplacements `D` et `N` de leurs individus et affinités ; en parallèle, 3 nouvelles clés `localStorage` ne sont pas purgées au `logout()`, créant une fuite inter-comptes.
3. **Problème le plus coûteux #2 (`A6`, `A17`)** : une armure manquante rétrograde l'arme en jeu sans retirer la dotation de `plan.deployedKits` (perte définitive du kit), et côté serveur `survivingArmors` est omis des victoires différées (`pending`) puis relu hors du résultat figé.
4. **Problème le plus coûteux #3 (`A1`, `A14`)** : la façade `useGame()` annule toujours le découpage de contextes (re-renders et autosave complet à chaque seconde du sablier), tandis que le Service Worker précache ~399 Ko de code exclusivement admin (`simWorker` + 6 chunks) chez tous les joueurs.
5. **Problème le plus coûteux #4 (`A11`, `A12`)** : la suite Vitest a décuplé en durée (2,8 s → 29,2 s) avec un test de simulation à 4,5 s / 5 s qui échoue sous charge parallèle, et ni `admin_api_test.py` ni l'achat d'armures ne sont vérifiés en CI.
6. **Problème le plus coûteux #5 (`A28`, `A18`)** : `VITE_APP_BASE` dans `.env`/`.env.local` est silencieusement ignoré par `vite.config.ts` (lu avant `loadEnv`), et l'idempotence serveur reste partagée sans filtrage par motif sur 6 routes.
7. **Sentiment d'ensemble** : codebase sérieuse et bien disciplinée sur le cœur tactique, mais qui nécessite une courte passe de stabilisation (1 semaine) avant d'ouvrir largement les fonctionnalités d'armures et d'individus.

---

## 2. Constats détaillés

### Architecture et couplage

#### A1 — Façade `useGame()` neutralisant le découpage des contextes et autosave à 1 Hz *(reliquat `N3`)*
- **Gravité** : `majeur`
- **Localisation** : `src/hooks/useGame.ts:212-322`, `src/hooks/useGameSession.ts:457-461,471-478`
- **Description** : `useGame()` agrège les 4 contextes (`ui`, `prefs`, `eco`, `gameState`, `gameDispatch`) dans un seul `useMemo`. 14 consommateurs l'appellent encore, dont les 7 composants de la partie (`Board`, `Hud`, `MobileControls`, `SquadBar`, `TacticalPrompts`, `SalvagerLocatorOverlay`, `EndDialog`) et 7 pages (`HomePage`, `CampPage`, `MissionsPage`, `CodexPage`, `SettingsPage`, `SquadPage`, `LogPage`). En parallèle, `useGameSession.ts:457-461` sérialise l'intégralité de `store.game` dans `localStorage` (debounce 400 ms) à chaque changement de référence, donc toutes les secondes quand `TICK_TIMER` tourne.
- **Conséquence concrète** : re-rendu de tout l'arbre de jeu et écriture synchrone complète dans `localStorage` à 1 Hz pendant le tour Ferrailleurs, pénalisant l'autonomie et la fluidité sur mobile d'entrée de gamme.
- **Correctif proposé** : migrer les 14 consommateurs vers les hooks granulaires existants (`useGameState`, `useGameDispatch`, `useEconomyContext`, `usePreferencesContext`, `useUiOverlayContext`), isoler `timeLeft` dans un store `useSyncExternalStore` lu uniquement par le composant sablier, et ignorer les mises à jour purement liées au sablier dans l'effet d'autosave (ou espacer à 5 s). **Effort : moyen**.
- → [x] corrigé — `6fbf0a0`, `11cce0d`, `08e0cf1`, `8cc6eb5` (sablier isolé via `useSyncExternalStore` dans `turnTimerStore` / `TurnTimerBadge`, autosave découplé du tic via `isOnlyTimeLeftChanged` + injection du `timeLeft` courant, et 17/17 consommateurs migrés vers les hooks granulaires ; export `useGame()` conservé `@deprecated` uniquement pour la compatibilité de `useGameContexts.test.ts`)

#### A2 — Concentration excessive dans les hooks d'état et pages majeures *(corrigé — `refactor/A2-A4`)*
- **Gravité** : `mineur`
- **Localisation** : `src/hooks/useServerEconomy.ts` (1 037 lignes → **222 lignes**), `src/hooks/useGameSession.ts` (812 lignes), `src/hooks/useEconomyContext.ts` (565 lignes → **544 lignes**), `src/hooks/usePreferencesContext.ts` (374 lignes → **49 lignes**, scindé en `useUiPreferencesContext.ts` 131 l. + `usePlayerProfileContext.ts` 307 l.), `src/pages/SquadPage.tsx` (467 lignes) + `SquadArmorySection.tsx` (578 lignes), `src/pages/admin/ExperimentPage.tsx` (1 095 lignes → **507 lignes**)
- **Description** : `useServerEconomy.ts` a pris +255 lignes depuis `audit-v2` ; `useEconomyContext.ts:104-121` gère directement `localStorage` (`terranullius_armor_stock_v1`) au lieu de passer par `src/storage/` ; `usePreferencesContext.ts` mélange audio, `reducedMotion`, `docVisible`, progression, peinture, dotations, armures, individus et `useCloudSync` dans un unique contexte. De plus, `useUiOverlayContext.ts:336-342` expose encore 7 drapeaux `show*` séparés (reliquat `m4`).
- **Conséquence concrète** : couplage fort entre domaines indépendants (changer le volume audio invalide le contexte consommé par l'escouade et la peinture) et coût d'évolution croissant sur `SquadPage` et `useServerEconomy`.
- **Correctif appliqué (`[x]`)** : scission de `usePreferencesContext` en `UiPreferencesProvider` (`useUiPreferences`) et `PlayerProfileProvider` (`usePlayerProfile`) avec preuve de comptage de rendus (`preferencesIsolation.test.ts`), extraction du stockage local (`economyStorage.ts`, `serverEconomyStorage.ts`, `uiStorage.ts` — 0 appel `localStorage` restant dans `src/hooks/`), extraction de `serverEconomyController.ts` et des panneaux `SquadStatusBanners.tsx`, `SquadCosmeticsPanel.tsx`, `ExperimentFactorEditor.tsx`, `ExperimentGenerationPreview.tsx`, `ExperimentResultsPanel.tsx`, `experimentPresets.ts`. Les 7 booléens `show*` dérivés de la route dans `useUiOverlayContext.ts` restent inchangés (zéro re-rendu hors changement de route). Détails : [`docs/refactor-A2.md`](refactor-A2.md) et [`docs/comptes-rendus/2026-12-08-A2-A4.md`](comptes-rendus/2026-12-08-A2-A4.md).

#### A3 — Frontière client/serveur : divergence sur le décompte de contrats validés pour les armures
- **Gravité** : `majeur`
- **Localisation** : `server/pb_hooks/economy.pb.js:380` vs `src/domain/progression.ts:67-73`, `src/components/ArmorArmory.tsx:31`, `src/hooks/useEconomyContext.ts:426`
- **Description** : côté client, `getCompletedLevelsCount` exclut les tutoriels (`!key.startsWith('tuto:')`). Côté serveur, la route `POST /api/economy/armors/buy` calcule `const completedLevels = s.validatedMissionKeys(txApp, userId).length;`, qui inclut les clés `tuto:*`.
- **Conséquence concrète** : un joueur ayant terminé des tutoriels mais 0 contrat peut acheter `SUPER_HEAVY` via l'API serveur alors que l'interface client l'affiche verrouillée ; le comportement de déblocage diverge entre mode connecté et mode hors ligne.
- **Correctif proposé** : exposer un helper partagé `countCompletedContracts(keys)` dans `src/economy/rules.ts` (bundlé dans `economy.cjs` via `npm run build:hooks`) qui filtre `!k.startsWith('tuto:')`, et l'utiliser côté client comme côté serveur. **Effort : petit**.
- → [x] corrigé — `771e24e` (test rouge : `a9dc00c`)

#### A4 — Chantier en cours : reliquats du passage aux individus aléatoires et champ `Individual.palette` mort *(corrigé — `refactor/A2-A4`)*
- **Gravité** : `mineur`
- **Localisation** : `src/pages/ShopPage.tsx`, `src/economy/catalogMeta.ts`, `src/game/shop.ts`, `src/game/individuals.ts`, `src/net/syncMerge.ts`, `src/hooks/usePlayerProfileContext.ts`, `server/pb_migrations/1765411200_individuals_collection.js`
- **Description** : *(chantier de refonte en cours)* l'onglet « Rôles » de la boutique coexiste encore avec le nouveau vivier d'individus, et ce vivier n'est persisté qu'en `localStorage` (absent de `SYNC_KINDS` dans `usePreferencesContext`). Par ailleurs, `Individual.palette` est généré et stocké mais n'est lu ni par le rendu plateau ni par `SquadPage.tsx` (seul `paintConfig` sert au rendu), et `sanitizeIndividual` (`individuals.ts:406-409`) copie `paletteObj` sans validation par `mergePaletteWithDefaults`.
- **Conséquence concrète** : confusion possible en boutique pendant la transition, perte du vivier lors d'un changement d'appareil, et stockage JSON inutile pour `Individual.palette`.
- **Correctif appliqué (`[x]`)** : retrait complet de l'onglet et de la catégorie `roles` / entrées `role:*` dans le Comptoir et le catalogue (`ShopPage.tsx`, `catalogMeta.ts`, `shop.ts`, `rules.ts`, `kits.ts`, `economy.pb.js` — les rôles restent débloqués via les victoires/contrats), suppression de `Individual.palette` (`paintConfig` demeure la source unique de coloris), ajout de `'individuals'` à `SYNC_KINDS` + migration PocketBase `1765411200_individuals_collection.js` + dérivation déterministe par compte `deriveAccountIndividualsState` et tests de migration/reprise multi-appareils (`individualsMigration.test.ts`, `syncMerge.test.ts`, `individualsSync.test.ts`). Détails : [`docs/comptes-rendus/2026-12-08-A2-A4.md`](comptes-rendus/2026-12-08-A2-A4.md).

#### A5 — Dépendance circulaire de types et code mort hérité *(reliquat `m4`)*
- **Gravité** : `détail`
- **Localisation** : `src/game/types.ts:1` ↔ `src/game/shotFx.ts:1-3` → `src/game/catalog/units.ts:1-3` / `src/game/weapons.ts:1-2` / `src/game/catalog/types.ts:1` ; `src/game/pathfinding.ts:382` (`bfsPath`)
- **Description** : aucun cycle runtime n'existe dans `src/` (les 9 cycles de `audit.md` restent à 0), mais un cycle strictement `import type` subsiste autour de `types.ts` et `shotFx.ts`. La fonction morte `bfsPath` (`pathfinding.ts:382`) et les règles CSS héritées `.tac-btn` (`src/styles/controls.css:2`) signalées dans `audit-v2` (`m4`) sont toujours présentes.
- **Conséquence concrète** : aucun impact runtime ; légère dette de lisibilité.
- **Correctif proposé** : déplacer `ShotFxSpec` dans `src/game/types.ts` (ou un module de types neutre) et supprimer `bfsPath`. **Effort : petit**.
- → [x] corrigé — `2e24be6` (test rouge préalable dans `toolingHygiene.test.ts` ; `ShotKind`/`ShotImpact`/`ShotFxProfile`/`ShotFxSpec` déplacés dans `types.ts`, `bfsPath` et `.tac-btn*` supprimés)

---

### Correction et robustesse

#### A6 — Perte définitive d'une dotation lourde lorsqu'une armure manque au déploiement
- **Gravité** : `majeur`
- **Localisation** : `src/hooks/useGameSession.ts:218-258`
- **Description** : `planSquadDeployment` calcule `plan.deployedKits` (lignes 218-221) avant `planSquadArmorDeployment` (lignes 226-231). Si une armure lourde manque en stock (`armorPlan.downgradedArmorCodes`), les lignes 234-240 rétrogradent l'arme incompatible en `HEAVY_RIVETER` dans `finalLoadouts`, mais ligne 256 envoie tout de même `plan.deployedKits` (contenant encore la dotation lourde) à `serverEconomyRef.current.startMission(...)`.
- **Conséquence concrète** : le serveur débite la dotation lourde du stock au démarrage du contrat ; le Ferrailleur ayant été déployé à la Riveteuse standard, `survivingKitsOf` ne mentionne jamais cette dotation en fin de mission, et **le joueur perd définitivement son arme lourde même s'il survit sans aucune perte**.
- **Correctif proposé** : recalculer `deployedKits` à partir de `finalLoadouts` (en excluant les prêts `lentCodes`) après la rétrogradation d'armure, ou planifier les armures avant les dotations. Couvrir ce scénario par un test unitaire. **Effort : petit**.
- → [x] corrigé — `18a1252` (test rouge : `0df4837`)

#### A7 — Course asynchrone dans `useCloudSync.syncAll()` lors d'une déconnexion en vol
- **Gravité** : `majeur`
- **Localisation** : `src/hooks/useCloudSync.ts:106-170,290-307`
- **Description** : `syncAll()` lit `const u = userRef.current` en entrée (ligne 108) mais ne revérifie jamais `userRef.current?.id === u.id` après les `await fetchRemoteDoc` (ligne 120) et `await pushRemoteDoc` (ligne 130).
- **Conséquence concrète** : si le joueur clique sur « Déconnexion » pendant une synchronisation lente, `logout()` purge le `localStorage`, puis la promesse en vol se résout, réapplique les données du compte déconnecté en mémoire (ligne 125), réécrit `meta.userId = u.id` dans `localStorage` (ligne 148) et repasse le statut à `'synced'`.
- **Correctif proposé** : introduire un compteur de session (`authEpochRef`) incrémenté sur chaque changement de compte / `logout()`, et interrompre `syncAll()` (sans écrire ni changer le statut) dès que `authEpochRef.current !== epoch` ou `userRef.current?.id !== u.id` après chaque `await`. **Effort : petit**.
- → [x] corrigé — `223bbdc` (test rouge : `721a1aa`)

#### A8 — Bugs latents dans les individus aléatoires (`SquadPage` brouillon vs écriture immédiate, affinité initiale)
- **Gravité** : `mineur`
- **Localisation** : `src/pages/SquadPage.tsx:763-768`, `src/game/individuals.ts:246-258`
- **Description** :
  1. Dans `SquadPage.tsx:763-768`, « Affecter à {code} » appelle `assignIndividualToSlot(...)` (écriture immédiate dans `localStorage`), alors que `handleNameChange(recruitedName)` ne met à jour que le brouillon `draft` (non sauvegardé tant que l'utilisateur ne valide pas). Quitter ou annuler laisse le nouvel individu affecté avec l'ancien nom dans `paintConfig`.
  2. Dans `individuals.ts:246-257`, `if (ind.affinities.some((a) => a.loadoutId === preferred)) return ind;` retourne l'individu même si l'affinité sur `preferred` est négative (`-1`), contredisant l'intention de garantir une affinité positive lisible aux titulaires initiaux.
- **Conséquence concrète** : désynchronisation visible entre le nom affiché dans l'atelier et celui utilisé en partie ; titulaire initial pouvant démarrer avec un malus sur son arme de référence.
- **Correctif proposé** : persister le nom en même temps que l'affectation (ou intégrer l'affectation dans le brouillon validé de `SquadPage`) ; vérifier que l'affinité trouvée dans `individuals.ts:247` est strictement positive (`rangedHitMod > 0 || meleeMod > 0`). **Effort : petit**.

#### A9 — Courses asynchrones et fragilités dans les outils d'administration (`MapEditorPage`, `useAdminAccess`, `useSimulationRunner`, `useEconomyContext`)
- **Gravité** : `mineur`
- **Localisation** : `src/pages/admin/MapEditorPage.tsx:161-166,694-699`, `src/net/adminAccess.ts:47-54`, `src/hooks/useAdminAccess.ts:31-46`, `src/hooks/useSimulationRunner.ts:75-149`, `src/hooks/useEconomyContext.ts:292-308,379-393`
- **Description** :
  - `MapEditorPage.tsx:161-166,694-699` appelle `listDevRecords(...).then(setSaved)` sans garde `alive` ni numéro de séquence (contrairement à `ExperimentPage` et `SimulationPage`).
  - `useAdminAccess.ts:31-46` met en cache définitivement `false` pour `verdictKey` lorsqu'un appel `/api/admin/whoami` échoue sur coupure réseau transitoire, sans réessai au retour en ligne.
  - `useSimulationRunner.ts:75-149` ne protège pas `worker.onmessage` par un `runId`, ne flush pas `pendingRef` dans `worker.onerror` (lignes 114-121), et ne vide pas `pendingRef` dans `load()` (lignes 137-149).
  - `useEconomyContext.ts:292-308,379-393` enchaîne `.then(...)` sur les complétions/échecs de mission sans garde de séquence.
- **Conséquence concrète** : un administrateur peut rester bloqué hors des outils admin après une micro-coupure réseau jusqu'au rechargement complet ; des résultats en tampon peuvent être perdus sur erreur worker ou mélangés entre deux lots.
- **Correctif proposé** : ajouter une garde `alive`/séquence dans `MapEditorPage` et `useEconomyContext`, ne pas mettre en cache le résultat `false` en cas d'erreur réseau dans `useAdminAccess` (réessayer sur `online`), et ajouter un `runId` + flush/reset de `pendingRef` dans `useSimulationRunner`. **Effort : petit**.

#### A10 — Mutation globale des catalogues pendant la simulation (`withStatOverrides`)
- **Gravité** : `détail`
- **Localisation** : `src/game/sim/variants.ts:163-193`, `src/game/engine.ts:107`
- **Description** : `withStatOverrides` mute temporairement `ARMOR_CATALOG`, `RANGED_WEAPONS` et `RULES.salvagerCosts` dans un `try ... finally` synchrone. C'est sûr dans l'usage actuel (exécution 100 % synchrone dans `runMatch.ts:236,346,382`), mais fragile face à toute constante copiée au chargement de module (ex. `TURN_COST = RULES.salvagerCosts.turn` dans `engine.ts:107`) ou à une future exécution asynchrone/réentrante.
- **Conséquence concrète** : risque de corruption silencieuse des stats globales si un futur appelant introduit un `await` dans `withStatOverrides`, ou si un code utilise `TURN_COST` au lieu de `RULES.salvagerCosts.turn`.
- **Correctif proposé** : documenter l'invariant synchrone via une assertion de non-réentrance (`if (activeOverrideDepth > 0) throw ...` ou support explicite de pile) et supprimer l'export redondant `TURN_COST` (ou le dériver dynamiquement). **Effort : petit**.

---

### Tests

#### A11 — Suite Vitest ralentie (×10) et test de simulation proche du timeout (`enemyComposition.test.ts`)
- **Gravité** : `majeur`
- **Localisation** : `src/game/__tests__/enemyComposition.test.ts:337-338`, `src/game/__tests__/simulation.test.ts:52-130`, `src/game/__tests__/salvagerAi.test.ts:107-144`, `src/game/__tests__/experiment.test.ts:94-112,189-211`
- **Description** : la suite Vitest est passée de 2,8 s (`audit-v2`) à **29,23 s** en exécution isolée (59 fichiers, 518 tests). Lors de notre première exécution (en parallèle du build), `enemyComposition.test.ts:337` (`runMatch({ mission: getProceduralMission(40), seed: 3 })`) a **échoué sur timeout 5 000 ms** ; même seul, ce test prend **4 538 ms** pour une limite par défaut de 5 000 ms (moins de 500 ms de marge). `simulation.test.ts:52-130` lance également plusieurs `runMatch` complets sans timeout dédié.
- **Conséquence concrète** : faux positifs aléatoires en CI (`ubuntu-latest`, 2 vCPU) et boucle de retour développeur dégradée.
- **Correctif proposé** : utiliser un contrat plus compact (ex. `getProceduralMission(10)` ou une carte de référence à 2–3 tours) pour tester le comptage par type d'ennemi dans `enemyComposition.test.ts:337`, borner `maxTurns` dans les tests de simulation qui n'ont pas besoin d'une partie complète, et séparer les tests de simulation lourds dans un script dédié (`test:sim`) si besoin. **Effort : petit**.
- → [x] corrigé — `635a375`

#### A12 — Couverture API et CI incomplète : `admin_api_test.py` absent de la CI et achat d'armures non testé
- **Gravité** : `majeur`
- **Localisation** : `.github/workflows/ci.yml:72`, `server/tests/economy_api_test.py`, `server/tests/admin_api_test.py`
- **Description** : le job `pocketbase-api` de la CI exécute uniquement `server/tests/economy_api_test.py` et n'exécute jamais `server/tests/admin_api_test.py` (qui couvre `/api/admin/whoami`, `/api/admin/economy/grant`, `/api/admin/economy/reset` et les collections `dev_*`). Par ailleurs, `economy_api_test.py` ne couvre ni `POST /api/economy/armors/buy` ni la restitution `survivingArmors` sur run `pending` (ce qui explique que `A3` et `A15` soient passés inaperçus).
- **Conséquence concrète** : les régressions sur les hooks admin et sur l'économie des armures ne sont jamais détectées automatiquement avant fusion.
- **Correctif proposé** : exécuter `python3 -I server/tests/admin_api_test.py` dans le job `pocketbase-api` de `ci.yml`, et ajouter dans `economy_api_test.py` des tests pour `/api/economy/armors/buy` (prérequis hors tutoriels, solde, stock max, idempotence) et `survivingArmors` en statut `pending`. **Effort : petit**.
- → [x] corrigé — `635a375` (complété par `a9dc00c` pour `A3`/`A17`)

#### A13 — Absence persistante de tests DOM/E2E et zones nouvelles à 0 % de couverture *(reliquat `N10`)*
- **Gravité** : `mineur`
- **Localisation** : `vite.config.ts:159`, `src/pages/__tests__/interactivePages.test.ts:10-87`, `src/pages/__tests__/individualsPages.test.ts:12-41`, `src/components/__tests__/ButtonTooltips.test.ts:6-10`, `src/pages/admin/*` (17 fichiers), `src/workers/simWorker.ts`, `src/hooks/useSimulationRunner.ts`, `src/storage/*`
- **Description** : tous les tests restent en `environment: 'node'`. Les tests de pages (`interactivePages.test.ts`, `individualsPages.test.ts`, `routingAndLayouts.test.ts`) se limitent à `renderToStaticMarkup` + `toContain(...)` ; `ButtonTooltips.test.ts` ne vérifie que 3 sous-chaînes d'une constante sélecteur sans monter le composant. Les 17 fichiers de `src/pages/admin/*`, `simWorker.ts`, `useSimulationRunner.ts` et la couche `src/storage/` n'ont aucun test dédié.
- **Conséquence concrète** : les bugs d'interaction réelle (`A8` brouillon `SquadPage`, `A6` déploiement avec armure manquante, `A17` migration `loadIndividualsState`) passent inaperçus.
- **Correctif proposé** : ajouter des tests unitaires ciblés pour `individualStorage.ts`, `useSimulationRunner.ts` et le flux de déploiement `useGameSession`, et mettre en place 4–5 scénarios Playwright en CI (tutoriel, achat armure/kit, atelier d'équipage, reprise de sauvegarde, connexion/déconnexion). **Effort : moyen**.

---

### Performance

#### A14 — Fuite du précache Service Worker : ~399 Ko de code admin téléchargés par tous les joueurs
- **Gravité** : `majeur`
- **Localisation** : `vite.config.ts:128-130`, `dist/sw.js:1`, `docs/outils-admin.md:11-12`
- **Description** : bien que les 3 pages admin soient en `React.lazy` (`src/router/routeObjects.ts:17-25`), `vite.config.ts:128-130` précache `**/*.{js,css,html,woff2,svg}` en n'excluant que `vendor-tone-*.js` et `manifest.webmanifest`. Le build actuel génère 26 entrées de précache (**1 532,29 KiB**, contre 1 061 KiB dans `audit-v2`), incluant `assets/simWorker-*.js` (**256,05 Ko**) et les 6 chunks admin (`ExperimentPage`, `adminFormat`, `MapEditorPage`, `SimMapPicker`, `SimulationPage`, `MatchViewer` ≈ **143 Ko**).
- **Conséquence concrète** : chaque joueur télécharge et stocke en cache ~399 Ko de code d'administration inutilisable dès sa première visite, en contradiction directe avec `docs/outils-admin.md:11-12`.
- **Correctif proposé** : nommer explicitement les chunks admin/worker via un préfixe commun (ex. `admin-*` dans `manualChunks` / `worker.rollupOptions`) et ajouter `**/admin-*.js` et `**/simWorker-*.js` dans `workbox.globIgnores` de `vite.config.ts:130`. **Effort : petit**.
- → [x] corrigé — `4cc1526`, `1740d22` (test rouge : `38824a8`)

#### A15 — Bundle principal de 667 Ko sans découpage des routes joueurs *(reliquat `N4` aggravé)*
- **Gravité** : `mineur`
- **Localisation** : `src/router/routeObjects.ts:3-11`, `vite.config.ts:51-76`
- **Description** : le chunk d'entrée `dist/assets/index-*.js` est passé de 530 Ko (`audit-v2`) à **667,08 Ko** (191,48 Ko gzip), déclenchant l'avertissement Vite > 500 Ko. Les 9 pages joueurs (`SquadPage` 1 191 lignes, `MissionsPage` 674 lignes, `ShopPage`, `CodexPage`, `SettingsPage`, etc.) sont toutes importées statiquement dans `routeObjects.ts:3-11`.
- **Conséquence concrète** : temps d'analyse JS initial plus long sur mobile d'entrée de gamme, même pour un joueur arrivant simplement sur l'accueil ou reprenant directement `/jeu`.
- **Correctif proposé** : charger en `React.lazy` + `Suspense` les pages hors `/` et `/jeu` (`CodexPage`, `ShopPage`, `SquadPage`, `MissionsPage`, `SettingsPage`, `LogPage`, `CampPage`) avec préchargement au survol/focus des liens du menu. **Effort : petit**.
- → [x] corrigé — `12a9c83` (9 pages joueurs + `LogPage` passées en `React.lazy` avec repli `RouteLoadingFallback` ; chunk initial `813,77 kB → 650,60 kB` (−163,17 kB), 14 → 27 chunks JS ; préchargement au survol/focus non ajouté)

#### A16 — Allocations par frame sur Canvas 2D et recalcul $O(N^2)$ dans le banc de simulation
- **Gravité** : `mineur`
- **Localisation** : `src/render/drawBoard.ts:360,432,438-440,461,475,888,936`, `src/render/drawUnits.ts:233`, `src/render/effects.ts:254`, `src/render/entryInfestation.ts:373,455`, `src/components/Board.tsx:317-336`, `src/hooks/useSimulationRunner.ts:70`, `src/pages/admin/SimulationPage.tsx:483`, `src/pages/admin/ExperimentPage.tsx:484,729`
- **Description** :
  - **Canvas** : à chaque frame (60 fps), `drawBoard.ts` alloue plusieurs `Set` et tableaux (`actionableDoors` l.432, `fireTiles` l.438-440, `entryPoints` l.475, `extractionZone` l.888), `entryInfestation.ts:373,455` recrée des `CanvasGradient` radiaux par point d'entrée, et 4 endroits conservent `ctx.shadowBlur`. La boucle rAF (`Board.tsx:317-336`) reste active en continu tant que `!halted`, même avec `reducedMotion` actif et sans FX en cours.
  - **Simulation admin** : `useSimulationRunner.ts:70` recopie tout le tableau `results` toutes les 250 ms (`[...prev.results, ...batch]`, $O(N^2)$) et `SimulationPage` / `ExperimentPage` recalculent toute l'agrégation depuis zéro à chaque flush (jusqu'à 20 000 parties sur un plan d'expérience).
- **Conséquence concrète** : pression GC modérée sur mobile en partie ; ralentissement notable de l'onglet admin lors de lots de plusieurs milliers de parties.
- **Correctif proposé** : mettre en cache les ensembles dérivés (`entryPoints`, `extractionZone`) par référence de `state.mission`, pré-rendre les halos d'entrée sur `OffscreenCanvas` (ou suspendre rAF quand `reducedMotion && fx.length === 0`), et accumuler les statistiques de simulation de façon incrémentale (ou espacer le flush UI au-delà de 1 000 parties). **Effort : moyen**.

---

### Sécurité

#### A17 — `survivingArmors` non figé en statut `pending` et relu depuis le corps de la requête
- **Gravité** : `majeur`
- **Localisation** : `server/pb_hooks/economy.pb.js:154-166,218-222,279`
- **Description** : lors d'une victoire différée (`422 RUN_TOO_FAST` ou `429 HOURLY_LIMIT`), `storedOutcome` (ligne 159) ne fige que `{ ...outcome, survivingKits }` en omettant `survivingArmors`. Lors de la validation finale, ligne 220 lit `b.outcome.survivingArmors` au lieu de `rawOutcome.survivingArmors`. De même, `/api/economy/missions/fail` (ligne 279) omet `survivingArmors` dans l'enregistrement d'audit `run.outcome`.
- **Conséquence concrète** : double défaut — (1) sur une relance d'un run `pending`, le client peut substituer librement `survivingArmors` alors que le résultat est censé être figé ; (2) si une relance automatique n'envoie pas `survivingArmors` dans `b.outcome`, toutes les armures déployées sont silencieusement perdues.
- **Correctif proposé** : assainir `survivingArmors` depuis `rawOutcome` dès la ligne 159, l'inclure dans `storedOutcome` (et dans `/missions/fail` ligne 279), puis passer cette variable à `s.settleRunArmors` ligne 222. **Effort : petit**.
- → [x] corrigé — `771e24e` (test rouge : `a9dc00c`)

#### A18 — Clé d'idempotence partagée entre 6 routes sans filtrage par motif et `snapshot` hors transaction *(reliquats `m1`, `m2`)*
- **Gravité** : `majeur`
- **Localisation** : `server/pb_hooks/lib/server.cjs:109-121`, `server/pb_hooks/economy.pb.js:236,294,312,355,373,409,427,464,484,517,569`, `server/pb_hooks/admin.pb.js:106,116,131,141`
- **Description** : `previousResult` (`server.cjs:109-121`) interroge `ledger` sur `(user, idempotencyKey)` sans filtrer sur `reason`. Or 6 routes utilisent désormais ce mécanisme (`/kits/buy`, `/armors/buy`, `/shop/buy`, `/boosters/open`, `/admin/economy/grant`, `/admin/economy/reset`). Par ailleurs, `s.snapshot(e.app, userId)` est toujours appelé hors de `runInTransaction` dans tous les handlers, et `logAuthId` n'est pas activé pour l'audit des requêtes.
- **Conséquence concrète** : réutiliser une clé d'idempotence d'une route sur une autre court-circuite l'opération et renvoie un format JSON incohérent ; en cas de requêtes concurrentes, le `snapshot` renvoyé peut refléter un état intermédiaire.
- **Correctif proposé** : préfixer `idempotencyKey` par la route (ou filtrer par `reason` dans `previousResult`), et calculer `snapshot(txApp, userId)` à l'intérieur de `runInTransaction`. **Effort : petit**.
- → [x] corrigé — `7a8e105` (test rouge : `c99ae85`)

#### A19 — Règles inter-admins permissives et absence de rate-limit sur `/api/admin/*` et `dev_*`
- **Gravité** : `mineur`
- **Localisation** : `server/pb_migrations/1765065600_admin_role.js:20-27,49-53`, `server/pb_migrations/1764633600_economy_collections.js:138-141`
- **Description** :
  - Les collections `dev_maps`, `dev_segments`, `dev_sim_reports` imposent `@request.body.author = @request.auth.id` à la création, mais `updateRule` et `deleteRule` ne vérifient pas `author = @request.auth.id` : tout admin peut modifier, supprimer ou s'approprier les enregistrements d'un autre admin.
  - Les limites de taille montent à 2 Mio (`dev_sim_reports.data`) + 256 Kio (`config`), sans règle de rate-limit dédiée sur `/api/admin/` ni sur les créations/listes `dev_*`.
- **Conséquence concrète** : risque d'écrasement accidentel entre administrateurs et pression mémoire possible sur une VM contrainte (`GOMEMLIMIT=320MiB` dans `server/pocketbase.sh:22`).
- **Correctif proposé** : décider si l'édition collaborative entre admins est voulue (si non, ajouter `&& author = @request.auth.id` dans `updateRule`/`deleteRule`), et ajouter une règle de rate-limit dédiée aux routes `/api/admin/`. **Effort : petit**.
- → [~] partiel — `6d01656` (`updateRule` et `deleteRule` restreints à `author = @request.auth.id` via migration `1765324800_dev_collections_author_rules.js` et vérifiés par `admin_api_test.py` ; reste : rate-limit dédié `/api/admin/` et `dev_*`)

#### A20 — Absence de Content-Security-Policy et SHA-256 PocketBase non épinglé *(reliquats `N5`, `N9`)*
- **Gravité** : `mineur`
- **Localisation** : `index.html:1-22`, `src/net/pocketbase.ts`, `server/pocketbase.sh:44-46`
- **Description** :
  - Aucun point d'injection XSS n'a été trouvé dans `src/` (0 `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function` ; les couleurs SVG sont validées par `HEX_COLOR_RE` dans `src/domain/paintPalette.ts:106-120` et les SVG chargés via `<img>`/`Blob`). Cependant, le jeton d'authentification PocketBase vit dans `localStorage` et aucune CSP n'est déclarée dans `index.html` (ni documentée pour Caddy).
  - `server/pocketbase.sh:44-46` télécharge `checksums.txt` depuis la même release GitHub que le binaire, sans épingler les empreintes SHA-256 dans le script.
- **Conséquence concrète** : absence de défense en profondeur en cas de future vulnérabilité XSS dans une dépendance ; vulnérabilité théorique en cas de compromission de la release GitHub amont.
- **Correctif proposé** : ajouter une CSP compatible avec les deux déploiements (`/spacehulk/` + `/spacehulk-pb` sur tailnet et `/` derrière Caddy : `default-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data: blob:; worker-src 'self'; style-src 'self' 'unsafe-inline'` — en ajoutant l'origine PocketBase uniquement si cross-origin en dev), et épingler les SHA-256 `amd64`/`arm64` de PocketBase `0.40.6` dans `server/pocketbase.sh`. **Effort : petit**.
- → [~] partiel — `6d01656` (CSP HTTP générée dans `~/bin/caddy-sync` pour `/spacehulk/` et documentée pour `/` prod dans `docs/backend-pocketbase.md`, testée par `cspPolicy.test.ts` et `caddy validate` ; restent : vérification navigateur réelle derrière Caddy et épinglage SHA-256 dans `server/pocketbase.sh`)

#### A21 — Limite structurelle : kits/armures survivants auto-déclarés sur `/missions/complete` et `/missions/fail`
- **Gravité** : `mineur`
- **Localisation** : `server/pb_hooks/economy.pb.js:77,155-158,218-222,271-291`, `src/economy/kits.ts:149-171`, `src/economy/armors.ts:158-180`
- **Description** : le serveur borne bien les retours aux objets effectivement engagés dans `run.kits` et à `salvagersAlive`, mais `salvagersAlive`, `survivingKits` et `survivingArmors` sont déclarés par le client. En particulier, la règle « abandon = dotations perdues » (`economy.pb.js:77`) est contournable en appelant `POST /api/economy/missions/fail` avec `salvagersAlive: 5` et tous les kits/armures avant d'abandonner.
- **Conséquence concrète** : un joueur techniquement averti peut conserver 100 % de ses kits et armures consommables malgré des pertes ou un abandon. (Impact maîtrisé car le jeu est solo/coopératif sans économie monétaire réelle ni classement compétitif.)
- **Correctif proposé** : à court terme, borner sur `/missions/fail` le nombre de survivants restituables si la défaite implique l'élimination totale (selon le type de contrat) ; à long terme uniquement si un mode compétitif voit le jour, passer au replay déterministe serveur (Phase 5 déjà prévue). **Effort : petit** (durcissement) / **gros** (replay).

---

### Sauvegardes et compatibilité

#### A22 — Bug de correspondance `DEFAULT_SLOT_CODES` vs `SQUAD_SLOTS` dans la migration des individus
- **Gravité** : `bloquant`
- **Localisation** : `src/game/individuals.ts:354`, `src/storage/individualStorage.ts:13-18` vs `src/game/missions.ts:35-41`
- **Description** : `SQUAD_SLOTS` (`src/game/missions.ts:35-41`) définit les 5 emplacements de bordée avec les codes **`['L', 'Z', 'G', 'D', 'N']`** (Chef Lask, Zora, Gordo, Dax, Nori). Or `DEFAULT_SLOT_CODES` (`src/game/individuals.ts:354`), passé directement par `loadIndividualsState()` (`src/storage/individualStorage.ts:13-18`), vaut **`['L', 'Z', 'G', 'A', 'C']`**.
- **Conséquence concrète** : les emplacements `D` (Dax) et `N` (Nori) ne reçoivent jamais d'individu migré ni d'affinités en partie (`buildAffinitiesByCode`, `individuals.ts:563-579`), leurs noms personnalisés hérités de `paintConfig` ne sont pas migrés (`individuals.ts:463-473`), et deux emplacements fantômes `A` et `C` sont créés en `localStorage`.
- **Correctif proposé** : importer `SQUAD_SLOTS.map((s) => s.code)` comme source unique pour `DEFAULT_SLOT_CODES` (en ajoutant une migration `version: 1 → 2` qui remappe proprement `A → D` et `C → N` pour les utilisateurs ayant déjà une clé `terranullius_individuals_v1` en `localStorage`), et ajouter un test d'invariant vérifiant l'égalité exacte entre `DEFAULT_SLOT_CODES` et `SQUAD_SLOTS`. **Effort : petit**.
- → [x] corrigé — `449b982` (test rouge : `af22e11`)

#### A23 — Fuite inter-comptes à la déconnexion sur 3 nouvelles clés `localStorage`
- **Gravité** : `majeur`
- **Localisation** : `src/net/syncMerge.ts:73-83`, `src/hooks/useCloudSync.ts:304`, `src/game/individuals.ts:352`, `src/storage/squadStorage.ts:2,44`, `src/hooks/useEconomyContext.ts:104`
- **Description** : `SESSION_STORAGE_KEYS` (`syncMerge.ts:73-83`), purgé par `logout()`, n'a pas été mis à jour lors de l'ajout des individus et des armures. Il omet `terranullius_individuals_v1`, `SQUAD_ARMOR_STORAGE_KEY` et `terranullius_armor_stock_v1`.
- **Conséquence concrète** : sur un navigateur partagé, après déconnexion du compte A, le compte B hérite du vivier d'individus (y compris les noms personnalisés), de la configuration d'armures et du stock local d'armures de A.
- **Correctif proposé** : ajouter ces 3 clés dans `SESSION_STORAGE_KEYS` et ajouter un test automatisé vérifiant que toutes les clés `localStorage` de session déclarées dans `src/` y figurent. **Effort : petit**.
- → [x] corrigé — `223bbdc` (test rouge : `721a1aa`)

#### A24 — Prêts gratuits de mission perdus au rechargement d'une partie sauvegardée
- **Gravité** : `majeur`
- **Localisation** : `src/hooks/useGameSession.ts:155-156,222,232,449-450`, `src/utils/savegame.ts:5-22`
- **Description** : les codes d'emplacements bénéficiant d'un prêt gratuit de contrat (`lentCodesRef`, `lentArmorCodesRef`) ne sont stockés que dans des `useRef` mémoire, pas dans le format de sauvegarde `terranullius_save_v2`.
- **Conséquence concrète** : si le joueur recharge la page ou rouvre la PWA en cours de mission puis reprend sa partie, `lentCodesRef` et `lentArmorCodesRef` retombent à `[]` ; à la fin de la mission, le matériel prêté survivant est comptabilisé comme matériel personnel survivant.
- **Correctif proposé** : persister `lentCodes` et `lentArmorCodes` dans l'enveloppe `SavedGame` (`savegame.ts`, champs optionnels rétrocompatibles) et les restaurer dans les refs à la reprise. **Effort : petit**.
- → [x] corrigé — `70920b2` (`SAVE_VERSION` 2 → 3 avec migration v2→v3 sans perte et tests `useGameSessionSave.test.ts` / `savegame.test.ts`)

#### A25 — Reprise de sauvegarde mobile (`visibilitychange`), compatibilité des anciennes missions classiques et migrations `down` *(reliquats `N8`, `m3`)*
- **Gravité** : `mineur`
- **Localisation** : `src/hooks/useGameSession.ts:462-468,594-602`, `src/hooks/useCloudSync.ts:192`, `src/net/syncMerge.ts:196-198`, `server/pb_migrations/1765238400_admin_credits.js:22-25`, `src/utils/savegame.ts:79-81`
- **Description** :
  - `useGameSession.ts:462-468` n'écoute toujours que `pagehide` (pas `visibilitychange` → `hidden`, risque de perte des dernières actions sur iOS/Android PWA).
  - Si un joueur reprend une ancienne sauvegarde d'une mission faite main retirée (`classic:*`) puis clique sur « Rejouer », `replayMission` (`useGameSession.ts:594-602`) lance silencieusement le contrat procédural `missionIndex + 1` sans avertissement.
  - Les échecs `QuotaExceededError` de `localStorage` sont avalés silencieusement dans les 7 modules de stockage (`savegame.ts:79-81`, `progression.ts:71-74`, etc.).
  - Dans `1765238400_admin_credits.js:22-25`, la migration `down` supprime les lignes `admin_grant`/`admin_reset` du `ledger` sans recalculer `wallets.balance`, rompant l'invariant comptable en cas de rollback.
  - Reliquat `m3` toujours ouvert : `useCloudSync.ts:192` utilise `Date.now()` client pour le LWW et `syncMerge.ts:196-198` utilise `JSON.stringify` brut.
- **Conséquence concrète** : perte occasionnelle des derniers coups sur PWA mobile ; rollback de migration admin incohérent si exécuté sur une base ayant reçu des crédits admin.
- **Correctif proposé** : flusher l'autosave sur `visibilitychange` (`hidden`), avertir l'utilisateur sur `QuotaExceededError` via un toast non bloquant, afficher un message explicite si `replayMission` tombe sur une mission classique retirée, et corriger le `down` de `1765238400_admin_credits.js` (ou le documenter comme irréversible si des crédits ont été distribués). **Effort : petit**.
- → [~] partiel — `70920b2` (flush sur `visibilitychange` → `hidden` et notification `QuotaExceededError` sur la sauvegarde de partie traités ; restent : alerte `replayMission` sur mission classique retirée, `QuotaExceededError` sur les autres stockages locaux, `down` de `1765238400_admin_credits.js`, horodatage LWW client `m3`)

---

### Accessibilité et UX technique

#### A26 — Trois `window.confirm` natifs bloquants *(reliquat `m5` étendu)*
- **Gravité** : `mineur`
- **Localisation** : `src/hooks/useGameSession.ts:576`, `src/pages/admin/MapEditorPage.tsx:223,914`
- **Description** : l'abandon de mission (`useGameSession.ts:576`) et deux suppressions dans l'éditeur de cartes (`MapEditorPage.tsx:223,914`) utilisent encore `window.confirm(...)` au lieu du composant `ModalDialog` déjà accessible (piège à focus, `Escape`, `aria-modal`).
- **Conséquence concrète** : blocage du thread principal, incohérence visuelle en mode PWA standalone et comportement variable selon les navigateurs mobiles.
- **Correctif proposé** : remplacer les 3 appels par `ModalDialog`. **Effort : petit**.
- → [x] corrigé — `2096b43` (les 4 `window.confirm` natifs remplacés par `ConfirmDialog` sur `ModalDialog`, y compris `vite:preloadError` dans `src/main.tsx` via `PreloadErrorDialog`)

#### A27 — Lisibilité, sémantique ARIA et cibles tactiles sur les nouveaux écrans (`SquadPage`, `ArmorArmory`, admin)
- **Gravité** : `mineur`
- **Localisation** : `src/pages/SquadPage.tsx:546,727-736,763-768,857,873,954-973`, `src/components/ArmorArmory.tsx:103,115,165,174`, `src/pages/admin/GridCanvas.tsx:52-91`, `src/pages/admin/adminUi.tsx:48`, `src/pages/admin/SimVariantsEditor.tsx:26`, `src/pages/admin/ExperimentPage.tsx:257`, `src/styles/controls.css:38-44`
- **Description** :
  - `SquadPage.tsx` et `ArmorArmory.tsx` utilisent de nombreux libellés en `text-[9px]` et `text-[10px]`, sous le seuil minimal `--text-2xs: 11px` déclaré dans `src/styles/tokens.css:82`.
  - Dans le vivier d'individus (`SquadPage.tsx:727-736`), les boutons de sélection de recrue n'ont pas `aria-pressed={selected}` et l'affectation n'est pas annoncée via `aria-live`.
  - Dans les pages admin : `adminUi.tsx:48` et `SimVariantsEditor.tsx:26` utilisent `focus:outline-none focus:ring-2` (qui disparaît en mode `forced-colors`), plusieurs boutons descendent à `min-h-[28px]`/`min-h-[36px]`, et `GridCanvas.tsx:52-91` n'a pas de `tabIndex` ni d'alternative clavier.
  - `controls.css:38-44` applique `opacity: 0.44` sur `.tac-btn:disabled` (si encore utilisé).
- **Conséquence concrète** : lisibilité réduite sur mobile 360–390 px dans l'atelier d'équipage et l'armurerie ; retour incomplet pour les lecteurs d'écran sur le vivier d'individus.
- **Correctif proposé** : relever les `text-[9px]`/`text-[10px]` à `11px` (`text-[11px]` / `--text-2xs`) sur les écrans joueurs (`SquadPage`, `ArmorArmory`), ajouter `aria-pressed` et une zone `aria-live="polite"` sur le vivier, et remplacer `focus:outline-none` par le `:focus-visible` global dans les composants admin. **Effort : petit**.

---

### Dette de configuration

#### A28 — `VITE_APP_BASE` lu avant `loadEnv()` dans `vite.config.ts` et avertissement `fonts/fonts.css` *(reliquat `m5`)*
- **Gravité** : `majeur`
- **Localisation** : `vite.config.ts:26,32`, `index.html:16`, `.env.example`
- **Description** : `const BASE = normalizeBase(process.env.VITE_APP_BASE ?? '/terra-nullius/')` est évalué au niveau module (ligne 26) **avant** `const env = loadEnv(mode, process.cwd(), 'VITE_')` (ligne 32). Si un déploiement définit `VITE_APP_BASE=/spacehulk/` ou `VITE_APP_BASE=/` dans `.env` ou `.env.local` (sans l'exporter dans le shell), Vite l'ignore silencieusement et génère des chemins `/terra-nullius/` (assets, manifest PWA, `navigateFallback`). De plus, `.env.example` ne documente pas `VITE_APP_BASE`, et `index.html:16` (`%BASE_URL%fonts/fonts.css`) émet un avertissement à chaque build.
- **Conséquence concrète** : risque élevé de build cassé ou de Service Worker au mauvais scope lors d'un basculement entre l'environnement tailnet (`/spacehulk/`) et la prod Caddy (`/`).
- **Correctif proposé** : déplacer le calcul de `BASE` à l'intérieur de la fonction `defineConfig(({ command, mode }) => { ... })` en lisant `env.VITE_APP_BASE ?? process.env.VITE_APP_BASE ?? '/terra-nullius/'`, documenter `VITE_APP_BASE` dans `.env.example`, et importer `fonts.css` depuis `src/` (ou supprimer l'avertissement via une règle propre) tout en préservant les deux bases `/spacehulk/` et `/`. **Effort : petit**.
- → [x] corrigé — `4cc1526`, `1740d22` (test rouge : `38824a8`)

#### A29 — Scripts d'exploitation (`dev.sh`, `prod.sh`, `lib.sh`, `grant-admin.sh`) : mot de passe CLI visible, divergences d'URL et bugs mineurs
- **Gravité** : `mineur`
- **Localisation** : `scripts/lib.sh:59,78-81,108`, `scripts/dev.sh:56-57,62`, `scripts/prod.sh:37,61-62`, `scripts/grant-admin.sh:9,30`
- **Description** :
  - `scripts/lib.sh:78-81,108` passe `$SUPERUSER_PASSWORD` en argument positionnel CLI à `pocketbase.sh superuser upsert`, exposant le mot de passe dans `ps` / `/proc/*/cmdline` le temps de la commande.
  - `scripts/lib.sh:59` indique que les identifiants ne sont jamais écrits sur disque, alors que `scripts/grant-admin.sh:9,30` cherche encore `server/pb_data/dev-superuser.env`.
  - `scripts/dev.sh:62` affiche en dur `/terra-nullius/` même si `VITE_APP_BASE` vaut `/spacehulk/`, et la redirection `> >(sed ...)` (lignes 56-57) peut laisser le sous-processus `sed` orphelin.
  - `scripts/prod.sh:37` (`sed -n '2,27p' "$0"`) affiche les lignes de code 24–27 (`set -euo pipefail`, `ROOT=...`) dans `--help`.
- **Conséquence concrète** : exposition locale du mot de passe superuser dans la table des processus et frictions opérationnelles entre dev tailnet (`/spacehulk/`) et prod (`/`).
- **Correctif proposé** : documenter l'usage prioritaire des variables d'environnement / saisie interactive plutôt que `--superuser-password`, corriger la borne `sed` de `prod.sh:37`, afficher `${VITE_APP_BASE:-/terra-nullius/}` dans `dev.sh:62`, et aligner `grant-admin.sh` sur la politique d'identifiants de `lib.sh`. **Effort : petit**.
- → [~] partiel — `2e24be6` (`--superuser-password` retiré et refusé dans `lib.sh`/`dev.sh`/`prod.sh`, borne `sed` de `prod.sh` corrigée, `VITE_APP_BASE` affiché dans `dev.sh` ; restent : alignement `grant-admin.sh`/`dev-superuser.env` et redirection `> >(sed ...)` dans `dev.sh`)

#### A30 — Maintenance CI, lint des migrations et dérive des dépendances d'outillage *(reliquat `N11`)*
- **Gravité** : `détail`
- **Localisation** : `eslint.config.js:16`, `.github/workflows/ci.yml:5`, `package.json:27-43`
- **Description** : `server/pb_migrations` reste exclu d'ESLint (`eslint.config.js:16`) alors que les hooks `server/pb_hooks/` sont lintés ; `.github/workflows/ci.yml:5` ne déclenche la CI sur `push` que sur `[main, 'fix/**', 'feat/**']` (excluant `chore/**`, `refactor/**`, `docs/**`) ; l'outillage de dev (`vite` 6, `vitest` 3, `typescript` 5.8, `eslint` 9, `eslint-plugin-react-hooks` 5) a 1 à 2 versions majeures de retard (reliquat `N11`, sans vulnérabilité connue).
- **Conséquence concrète** : une faute de syntaxe dans une migration PocketBase n'est détectée qu'au démarrage du binaire ; les branches `refactor/**` ou `chore/**` n'ont pas de retour CI avant ouverture de PR.
- **Correctif proposé** : ajouter une section ESLint pour `server/pb_migrations/*.js` (avec les globaux `migrate`, `Collection`, `SelectField`, etc.), élargir `ci.yml:5` (ou retirer le filtre de branches), et planifier une montée progressive de l'outillage (1 outil par commit, en commençant par `eslint-plugin-react-hooks`). **Effort : petit** (ESLint/CI) à **moyen** (montée de versions).
- → [~] partiel — `2e24be6` (`eslint.config.js` couvre désormais `server/pb_migrations/*.js` ; restent : filtre de branches `.github/workflows/ci.yml:5` et montée de versions majeures outillage)

---

## 3. Plan d'amélioration priorisé

### Vague 1 — Cette semaine (correctifs rapides à fort effet)

| Entrée | Constats | Effet attendu | Effort | Risque de ne rien faire |
|---|---|---|---|---|
| Aligner `DEFAULT_SLOT_CODES` sur `SQUAD_SLOTS` + migration v1→v2 | `A22` | Restaure les individus, affinités et noms migrés sur les emplacements `D` et `N` | petit | 2 Ferrailleurs sur 5 restent sans individu ni affinité en partie |
| Figer `survivingArmors` en `pending` et corriger le décompte `tuto:*` serveur | `A17`, `A3` | Fiabilise la restitution d'armures et aligne les prérequis client/serveur | petit | Perte d'armures sur relance `pending` et contournement de prérequis via API |
| Recalculer `deployedKits` après rétrogradation d'armure | `A6` | Supprime la perte définitive de dotations lourdes en cas d'armure manquante | petit | Joueurs perdant des armes achetées alors que le Ferrailleur survit |
| Purger les 3 nouvelles clés au `logout()` + garde d'époque dans `syncAll()` | `A23`, `A7` | Élimine toute fuite inter-comptes sur navigateur partagé | petit | Données du compte A exposées ou réinjectées dans le compte B |
| Exclure `simWorker` et les chunks admin du précache SW + corriger `BASE` après `loadEnv` | `A14`, `A28` | −399 Ko de précache chez tous les joueurs ; builds `/spacehulk/` et `/` fiables | petit | Gaspillage réseau sur chaque joueur et risque de build au mauvais préfixe |
| Préfixer l'idempotence par route + `snapshot(txApp)` dans la transaction | `A18` | Isoler les 6 routes idempotentes et garantir des snapshots cohérents | petit | Collisions inter-routes et réponses inconsistantes sous concurrence |
| Stabiliser `enemyComposition.test.ts` + activer `admin_api_test.py` et tests armures en CI | `A11`, `A12` | CI fiable et couverture automatique des hooks admin et armures | petit | Timeouts aléatoires en CI et régressions serveur non détectées |

### Vague 2 — Ce mois (chantiers moyens)

| Entrée | Constats | Effet attendu | Effort | Risque de ne rien faire |
|---|---|---|---|---|
| Finaliser le découpage des contextes (`useGame()` → hooks granulaires, sablier isolé, autosave hors tick + `visibilitychange`) | `A1`, `A25` | Gains réels de fluidité/batterie sur mobile et sauvegarde PWA fiable | moyen | Re-renders et écritures `localStorage` à 1 Hz en continu, pertes sur mobile |
| Persister `lentCodes` / `lentArmorCodes` en sauvegarde + durcir `replayMission` et `QuotaExceededError` | `A24`, `A25` | Reprise de partie fidèle aux règles d'économie, erreurs de quota visibles | petit | Matériel prêté compté comme personnel après rechargement |
| Découper les pages joueurs en `React.lazy` | `A15` | −150 à −200 Ko sur le chunk JS initial (sous les 500 Ko) | petit | Temps de démarrage dégradé sur mobile d'entrée de gamme |
| Ajouter la CSP (`index.html` / Caddy), épingler les SHA-256 PocketBase et sécuriser `dev_*` | `A19`, `A20`, `A21` | Défense en profondeur du jeton d'auth et chaîne d'approvisionnement durcie | petit | Jeton `localStorage` exposé en cas de future faille XSS ; édition croisée entre admins |
| Corriger les petits défauts UX/A11y (`window.confirm` → `ModalDialog`, `text-[11px]`, `aria-pressed`/`aria-live`) et courses admin | `A8`, `A9`, `A26`, `A27` | Parcours clavier/lecteur d'écran propre et outils admin plus fiables | petit | Dialogues bloquants en PWA, texte illisible sur petit écran, blocage admin sur micro-coupure |
| Nettoyer les scripts (`prod.sh`, `dev.sh`, `lib.sh`, `grant-admin.sh`) et étendre ESLint aux migrations | `A29`, `A30`, `A5` | Exploitation dev/prod cohérente et garde-fous sur les migrations SQL/JS | petit | Fuites ponctuelles en `ps` et erreurs de migration découvertes tardivement |

### Vague 3 — Plus tard (refontes et outillage long terme)

| Entrée | Constats | Effet attendu | Effort | Risque de ne rien faire |
|---|---|---|---|---|
| Finaliser la migration individus (retrait onglet « Rôles », synchro cloud du vivier, nettoyage `Individual.palette`) | `A4` | Modèle d'équipage unifié et synchronisé multi-appareils | moyen | Coexistence durable de deux modèles et perte du vivier entre appareils |
| Scinder `usePreferencesContext` et décomposer `SquadPage` / `useServerEconomy` | `A2` | Meilleure maintenabilité et découplage des re-renders hors partie | moyen | Complexité croissante à chaque ajout dans l'atelier ou l'économie |
| Optimiser les allocations par frame Canvas + agrégation incrémentale des simulations admin | `A16`, `A10` | Meilleure tenue en charge sur mobile et sur les plans à 20 000 parties | moyen | Micro-saccades GC et ralentissement de l'UI admin sur gros lots |
| Ajouter 4–5 parcours E2E Playwright en CI + tests `storage` / `useSimulationRunner` | `A13` | Filet d'intégration couvrant DOM, focus, PWA et flux réseau réels | moyen | Régressions d'intégration invisibles aux tests Node purs |
| Montée de versions majeures outillage (1 outil par commit) | `A30` | Accès aux nouvelles règles `react-hooks` et maintien de l'écosystème | moyen | Dette de migration plus lourde à rattraper plus tard |

---

## 4. Ce que je ne recommande PAS de changer

1. **Ne pas introduire Redux, Zustand ou Jotai pour corriger `A1`** : les 4 contextes granulaires existent déjà dans `src/hooks/`. Migrer les 14 consommateurs de `useGame()` et isoler `timeLeft` via `useSyncExternalStore` règle le problème sans dépendance supplémentaire ni réécriture.
2. **Ne pas supprimer la coexistence progression locale + synchronisation PocketBase** : le mode hors ligne PWA est une exigence produit assumée ; la stratégie actuelle (cache local + fusion cloud + file `pendingCompletions`) est adaptée, sous réserve des correctifs ciblés `A7`, `A23` et `A24`.
3. **Ne pas implémenter de replay déterministe serveur complet dès maintenant (`A21`)** : tant que l'économie reste non pay-to-win, solo et sans classement compétitif, le coût d'un replay headless dans Goja (ou d'un worker Node dédié) est disproportionné par rapport au risque réel. Les bornes serveur + durcissements ciblés (`A3`, `A17`, `A18`) suffisent largement.
4. **Ne pas basculer le jeton PocketBase en cookie `httpOnly` via proxy dédié** : le SDK PocketBase ne le gère pas nativement et cela compliquerait le double déploiement (`/spacehulk/` + `/spacehulk-pb` sur tailnet et `/` derrière Caddy). Une CSP stricte (`A20`) apporte l'essentiel de la protection à coût minime.
5. **Ne pas renommer les colonnes SQLite historiques (`marinesAlive`) ni les noms de collections PocketBase** : ce choix de compatibilité ascendant documenté dans `docs/backend-pocketbase.md:31-36` évite toute migration destructive sur les bases existantes.
6. **Ne pas réécrire le moteur `src/game/` ni le générateur à tronçons** : le reducer pur, le PRNG explicite (`Mulberry32` dans `state.rngState`), les tests de pureté (`purity.test.ts`) et le générateur par tronçons sont la partie la plus fiable du dépôt.
7. **Ne pas remplacer le bundling esbuild `src/economy/rules.ts → server/pb_hooks/lib/economy.cjs`** : l'augmentation récente de taille (28 Ko → 44,9 Ko) vient uniquement de l'ajout légitime des règles de kits et d'armures, pas d'une fuite d'imports UI ; la source unique vérifiée par `rules.test.ts` et la CI reste une excellente architecture.
8. **Ne pas monter toutes les dépendances majeures d'un coup (`Vite 8`, `Vitest 5`, `TypeScript 7`, `ESLint 10`)** : les changements de configuration cumulés créeraient un bruit inutile ; procéder un outil par commit une fois la Vague 1 stabilisée.
9. **Ne pas ajouter de flux de réinitialisation de mot de passe** : aucun serveur SMTP n'est prévu dans l'infrastructure actuelle.

---

## 5. Suivi d'exécution

### Vague 1 — Branche `fix/audit-vague-1` (base `main` = `3e57907`)

| Entrée du plan | Constats | Commits | Statut | Reste à faire |
|---|---|---|---|---|
| E1 — Config Vite (`loadEnv`) + exclusion admin/simWorker du précache SW | `A28`, `A14` | `38824a8` (test rouge), `4cc1526` (correctif), `1740d22` (neutralité IP) | `[x]` corrigé | Avertissement cosmétique `fonts/fonts.css` au build (hors périmètre E1) |
| E2 — Stabilisation `enemyComposition.test.ts` + CI `admin_api_test.py` et tests armures | `A11`, `A12` | `635a375` | `[x]` corrigé | Optionnel (Vague 3) : isoler les tests de simulation longs dans `test:sim` |
| E3 — Alignement `DEFAULT_SLOT_CODES` sur `SQUAD_SLOTS` + migration v1→v2 | `A22` | `af22e11` (test rouge), `449b982` (correctif) | `[x]` corrigé | — |
| E4 — Purge complète au `logout()` + garde d'époque `authEpochRef` dans `syncAll()` | `A23`, `A7` | `721a1aa` (test rouge), `223bbdc` (correctif) | `[x]` corrigé | — |
| E5 — Décompte `tuto:*` partagé sur `/armors/buy` + `survivingArmors` figé en `pending` | `A3`, `A17` | `a9dc00c` (test rouge), `771e24e` (correctif) | `[x]` corrigé | — |
| E6 — Recalcul de `deployedKits` après rétrogradation d'armure | `A6` | `0df4837` (test rouge), `18a1252` (correctif) | `[x]` corrigé | — |
| E7 — Idempotence serveur scopée par motif + `snapshot(txApp)` en transaction | `A18` | `c99ae85` (test rouge), `7a8e105` (correctif) | `[x]` corrigé | Optionnel : activation `logAuthId` PocketBase (hors périmètre E7) |

Compte rendu détaillé : [`docs/comptes-rendus/2026-12-06-audit-vague-1.md`](comptes-rendus/2026-12-06-audit-vague-1.md).

### Vague 2 — Branche `fix/audit-vague-2` (base `main` = `602d589`) et suite `refactor/A1-useGame` (base `main` = `2bbaea1`)

> `A1` a été exécuté sur `refactor/A1-useGame` ; `A2` reste explicitement reporté (Vague 3).

| Entrée du plan | Constats | Commits | Statut | Reste à faire |
|---|---|---|---|---|
| E1 — Persistance des prêts + `visibilitychange` + `QuotaExceededError` | `A24`, `A25` | `70920b2` | `A24` `[x]` corrigé · `A25` `[~]` partiel | `replayMission` (`classic:*`), `QuotaExceededError` des autres modules `storage/`, rollback `down` de `1765238400_admin_credits.js`, LWW `m3` |
| E2 — Suppression des 4 `window.confirm` natifs (`ModalDialog`) | `A26` | `2096b43` | `[x]` corrigé | — |
| E3 — CSP serveur (`caddy-sync` + doc prod) et isolation auteur `dev_*` | `A20`, `A19` | `6d01656` (+ `~/bin/caddy-sync`) | `[~]` partiel | Vérification navigateur en conditions réelles derrière Caddy, épinglage SHA-256 `pocketbase.sh` (`A20`), rate-limit dédié `/api/admin/` (`A19`) |
| E4 — Découpage des pages joueurs en `React.lazy` + `Suspense` | `A15` | `12a9c83` | `[x]` corrigé | Optionnel : préchargement au survol/focus des liens |
| E5 — Retrait `--superuser-password`, ESLint `pb_migrations`, code mort | `A29`, `A30`, `A5` | `2e24be6` | `A5` `[x]` corrigé · `A29`/`A30` `[~]` partiel | `grant-admin.sh`/`dev-superuser.env` et `sed` dans `dev.sh` (`A29`) ; filtre de branches `ci.yml` et montée de versions (`A30`) |
| E6 — Refactor `useGame()` → hooks granulaires, sablier `useSyncExternalStore`, autosave hors tick | `A1` | `6fbf0a0`, `11cce0d`, `08e0cf1`, `8cc6eb5` | `[x]` corrigé | Vérification manuelle en navigateur réel ; `A2` explicitement reporté (Vague 3) |

Comptes rendus détaillés : [`docs/comptes-rendus/2026-12-06-audit-vague-2.md`](comptes-rendus/2026-12-06-audit-vague-2.md) et [`docs/comptes-rendus/2026-12-07-refactor-A1.md`](comptes-rendus/2026-12-07-refactor-A1.md).

### Vague 3 — Branche `refactor/A2-A4` (base `main` = `7504f02`)

| Entrée du plan | Constats | Commits | Statut | Reste à faire |
|---|---|---|---|---|
| E1 — Scission des hooks et pages (`UiPreferences` vs `PlayerProfile`, stockage, panneaux) | `A2` | `34acf9d`, `c2e4d51`, `a0193aa`, `5bfd5d9`, `dafd417` | `[x]` corrigé | Hors périmètre conservé en l'état : `useUiOverlayContext.ts` garde les 7 booléens `show*` dérivés sans état propre ; `useGameSession.ts` (812 l.) conserve son découpage dual `A1` |
| E2 — Finalisation du modèle des individus (retrait onglet Rôles, suppression `Individual.palette`, synchro PocketBase + graine compte) | `A4` | `1c94d1a`, `f23c4ae`, `be530fd` | `[x]` corrigé | Exécuter la migration `1765411200_individuals_collection.js` et le test Python `economy_api_test.py` contre une instance PocketBase réelle lors du déploiement |
| Reliquats volontairement hors périmètre Vague 3 | `A10`, `A13`, `A16`, `A30` | — | `[ ]` reporté | `A16`/`A10` (optimisation allocations canvas & agrégation sim), `A13` (Playwright : ajout de dépendance), `A30` (montées de versions majeures) |

Compte rendu détaillé : [`docs/comptes-rendus/2026-12-08-A2-A4.md`](comptes-rendus/2026-12-08-A2-A4.md) (conception A2 : [`docs/refactor-A2.md`](refactor-A2.md)).
