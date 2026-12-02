# Audit technique — Terra Nullius (2026-12-01)

## 1. Verdict en 10 lignes

1. **Ne pas mettre en production avec des joueurs en l’état.** Cinq problèmes sont bloquants : aucune sauvegarde de `server/pb_data/data.db` (`backups.cron = ""`), un endpoint `legacy-import` qui offre 94 % de la boutique (2 000 ¤ sur 2 125 ¤) à tout compte neuf sans prérequis, des victoires/récompenses auto-déclarées côté client, un `trustedProxy` vide qui bloquera tous les joueurs sur le rate-limiter derrière un reverse proxy, et une fuite inter-comptes lors de la synchro cloud sur navigateur partagé (`src/net/syncMerge.ts:156-171`).
2. **Le cœur du moteur de jeu (`src/game/`) est la meilleure pièce du dépôt**, avec un reducer pur, un PRNG déterministe explicite (`Mulberry32` dans `state.rngState`) et de bons tests unitaires — mais son couplage visuel (`buildRiveterBurst` consomme le RNG) empêche déjà un replay serveur strict.
3. **L’économie « autoritaire » est un trompe-l’œil sur l’acquisition** : les dépenses (`shop/buy`, `boosters/open`) sont correctement transactionnelles et verrouillées en base, mais les entrées d’argent (`missions/complete`, `legacy-import`) font confiance au client.
4. **L’architecture front dérive vers un monolithe** : `src/hooks/useGame.ts` (1 359 LOC, 97 entrées dans un seul Context) orchestre tout et provoque des re-renders globaux à chaque seconde du sablier, pendant que 9 cycles inter-modules brouillent les frontières `game` / `paint` / `render` / `utils`.
5. **Le rendu Canvas gaspille CPU, GPU et batterie** : boucle `requestAnimationFrame` à 60 FPS permanente même en pause ou modale ouverte, redessin intégral du plateau sans cache statique, et **double rastérisation complète** de chaque Ferrailleur dans deux caches concurrents dont l’un n’est jamais lu.
6. **Le bundle et la PWA sont surdimensionnés et non reproductibles** : 772 Ko de JS monolithique sans code-splitting, 1,72 Mio de précache (dont `manifest.webmanifest` en double et 437 Ko d’icônes malgré `includeManifestIcons: false`), `__APP_BUILD__` horodaté qui invalide le cache à chaque build, et aucune détection périodique de mise à jour en mode PWA installée.
7. **L’accessibilité clavier sur `/jeu` est cassée** : `useKeyboard.ts:156-165` capture globalement `Tab` et `Shift+Tab`, rendant le HUD et les contrôles inatteignables au clavier.
8. **La couverture de tests donne une fausse sécurité** : 273 tests Vitest rapides (5,04 s) en environnement `node` pur, mais **zéro test** sur `useGame`, `useServerEconomy`, `useCloudSync`, `useKeyboard`, `useAudio`, `savegame`, les 9 pages interactives, et un script Python d’intégration backend cassé par défaut (`dev-superuser.env` introuvable).
9. **Rectifications du contexte annoncé** : (a) l’hôte d’audit dispose de **15 705 Mio RAM / 4 vCPU** (`free -m`, `nproc`), pas 458 Mio (aucune trace de 458 Mio dans le dépôt ; l’analyse pour une cible 458 Mio est donc traitée comme contrainte cible de prod) ; (b) le registre déclaratif `src/game/catalog` coexiste avec l’ancien pipeline `variantCache` et n’est pas branché sur `drawSalvager` ; (c) il y a **exactement 273 tests Vitest** (32 fichiers) + 1 script Python non exécuté en CI.
10. **Priorité absolue** : sécuriser l’exploitation et les failles économiques/sync (1 semaine), puis désengorger `useGame.ts`, supprimer le double pipeline de sprites/rAF permanent, et mettre en place CI + tests de contrat API avant toute ouverture publique.

---

## 2. Forces réelles (ce qui est solide, et pourquoi)

- **Reducer de jeu pur et déterministe** (`src/game/engine.ts:1102-1145`, `src/game/rng.ts:135-146`) : `applyGameAction` et `applyAiStep` encapsulent toute la consommation aléatoire dans `withGameRng` sur `state.rngState` et sortent les effets visuels (`fx`) de l’état métier. Prouvé par `src/game/__tests__/purity.test.ts` qui gèle récursivement l’état (`deepFreeze`) et vérifie l’idempotence façon `StrictMode` sur un tour IA complet.
- **Verrouillage réel des collections économiques en base** (`server/pb_migrations/1764633600_economy_collections.js:29-39`, vérifié directement dans `server/pb_data/data.db`) : `wallets`, `inventory`, `ledger` et `mission_runs` ont `createRule = updateRule = deleteRule = null` (réservé aux superusers et hooks serveur) et `listRule = viewRule = '@request.auth.id != "" && user = @request.auth.id'`. Les index uniques `(user)`, `(user, itemId)`, `(token)` et l’index partiel `(user, idempotencyKey) WHERE idempotencyKey != ''` protègent l’intégrité relationnelle.
- **Écritures économiques sérialisées en transaction SQLite** (`server/pb_hooks/economy.pb.js:34, 92, 180, 227, 272`, `server/pb_hooks/lib/server.cjs:88-105`) : toute mutation de solde passe par `runInTransaction` + `applyDelta` avec journal comptable (`ledger`) et refus si `balance < 0`. Le générateur aléatoire serveur pour les Conteneurs scellés utilise `$security.randomStringWithAlphabet` (cryptographique, `server.cjs:134-137`).
- **Source partagée des règles économiques et garde-fou de fraîcheur** (`src/economy/rules.ts`, `src/economy/__tests__/rules.test.ts:121-135`) : un test Vitest re-bundle `src/economy/rules.ts` avec `esbuild` en mémoire et échoue si `server/pb_hooks/lib/economy.cjs` n’est plus synchronisé. Vérifié par `diff` : le bundle commité est actuellement aligné (`DIFF_EXIT=0`).
- **Générateur procédural et règles centralisées** (`src/game/rules.ts`, `src/game/generator/`, `src/game/victory/`) : découpage propre par condition de victoire (`END_RULES`), invariants structurels vérifiés sur 200 graines (`src/game/__tests__/generator.test.ts`, 352 ms), ligne de vue rationnelle sans dérive flottante (`src/game/pathfinding.ts:130-178`).
- **Respect sérieux de `prefers-reduced-motion` et des polices locales** (`src/styles/base.css:106-115`, `src/hooks/useReducedMotion.ts`, `public/fonts/*.woff2`) : zéro dépendance CDN externe (Google Fonts auto-hébergées), réduction des animations en CSS et sur le Canvas.
- **Vérification cryptographique du binaire PocketBase** (`server/pocketbase.sh:33-35`) : version figée (`0.40.6`) et contrôle `sha256sum -c` au téléchargement.

---

## 3. Risques par sévérité

### Bloquant (à traiter avant toute mise en production avec des joueurs)

#### [x] B1. Absence totale de sauvegarde et de procédure de restauration [Exploitation / Sécurité] — `42da6be`
- **Constat** : dans `server/pb_data/data.db` (`_params.settings.backups`), `cron` vaut `""` et `s3.enabled` vaut `false`. Aucun script de sauvegarde, unité systemd ou tâche cron n’existe dans le dépôt (`find . -name "*backup*"` → vide). Toutes les données joueurs vivent dans un fichier SQLite unique (`server/pb_data/data.db`, 274 Kio actuellement).
- **Impact concret** : une corruption disque, une erreur de migration ou une mauvaise manipulation entraîne la **perte définitive et irréversible** de tous les comptes, portefeuilles, inventaires et progressions.
- **Correctif proposé** : activer les sauvegardes PocketBase (`backups.cron` quotidien + `cronMaxKeep: 14`) via une migration dédiée, synchroniser chiffré hors-machine (S3/R2 ou `rclone`/rsync vers stockage distant), et documenter + tester une procédure de restauration (`restore.sh` sur copie de test).
- **Statut** : `[x] Traité` (`42da6be`) — migration `1764720000_enable_backups.js`, commande CLI `pb_hooks/backups.pb.js`, scripts `server/backup.sh` et `server/restore.sh`, doc de restauration + hors-machine (S3/R2/`rclone` à configurer par le propriétaire).
- **Effort** : S · **Risque de régression** : nul.

#### [x] B2. Faille critique d’économie : `POST /api/economy/legacy-import` offre 94 % du catalogue gratuitement [Backend & Sécurité] — `dba4748`
- **Constat** : `server/pb_hooks/economy.pb.js:262-295` et `src/economy/rules.ts:43, 307-326`. Tout compte nouvellement créé peut appeler une fois `/api/economy/legacy-import` avec un JSON arbitraire plafonné à `legacyImportCap = 2000`. Or la somme des 14 articles de `SHOP_CATALOG` (`src/game/shop.ts:298-458`) vaut **2 125 ¤** (rôles 1 135 ¤ + armes 430 ¤ + livrées 560 ¤). De plus, `computeLegacyImport` ne vérifie **aucun prérequis de mission** et autorise les rôles (`role:CEM_OPERATOR`, etc.), comme le démontre directement `server/tests/economy_api_test.py:34-35`.
- **Impact concret** : une seule requête `curl` après inscription débloque instantanément 13 articles sur 14 (dont tous les rôles ou 2 000 ¤ cash), rendant toute l’économie et la progression caduques dès le jour 1.
- **Correctif proposé** : désactiver `/api/economy/legacy-import` par défaut en production (variable d’environnement / flag serveur explicitement à `false`, fenêtre de migration datée ou whitelist d’anciens utilisateurs), exclure les rôles (`role:*`) ou abaisser le plafond, et imposer les prérequis.
- **Statut** : `[x] Traité` (`dba4748`) — désactivé par défaut (`LEGACY_IMPORT_ENABLED=1` + `LEGACY_IMPORT_UNTIL` obligatoires côté serveur), rôles `role:*` exclus, prérequis de mission appliqués, plafond ramené à `500 ¤`, codes d’erreur explicites documentés.
- **Effort** : S · **Risque de régression** : faible (ne touche que la migration d’anciens joueurs locaux).

#### [x] B3. Victoires et statistiques de mission auto-déclarées par le client [Backend & Sécurité] — `c5320cb`
- **Constat** : `server/pb_hooks/economy.pb.js:79-166` et `src/economy/rules.ts:31-41, 154-180`. Le serveur n’a aucune preuve que la partie a été jouée ou gagnée : il valide seulement `elapsed >= 30s` (tuto) / `>= 90s` (standard) et `<= 12` victoires/heure. Le client envoie librement `{ kills, salvagersAlive, squadTotal, turns }`. Inversement, un joueur rapide qui termine Tuto I en 25 s ou Mission I en 80 s voit sa victoire légitime **définitivement rejetée** (`status = 'rejected'`, `economy.pb.js:110-123`).
- **Impact concret** : un script trivial appelle `/missions/start`, attend 90 s, puis envoie `kills: 80, salvagersAlive: 5, squadTotal: 5` pour encaisser la récompense maximale (+30 kills, +15 escouade intacte) et grimper de 5 secteurs procéduraux toutes les 90 s jusqu’à `proc:100000`. Parallèlement, les joueurs habiles perdent des récompenses légitimes sur les missions courtes.
- **Correctif proposé** : à court terme avant prod, (a) ajuster `minRunMs` par type de mission (ex. 10 s pour Tuto I, 45 s standard) et renvoyer un statut non destructif au lieu de brûler le jeton si trop rapide ; (b) plafonner les kills récompensables au nombre maximal plausible d’ennemis de la mission ; (c) si l’économie a une valeur compétitive/monétaire, passer à la phase 5 : **graine générée côté serveur** à `/missions/start` et envoi du journal d’actions pour replay déterministe (le reducer pur est déjà prêt, une fois le bug B/M du RNG cosmétique corrigé).
- **Statut** : `[x] Traité (durcissement)` (`c5320cb`) — `minRunMs` par type de mission (10 s / 20 s / 45 s / 35–75 s), rejet non destructif `422 RUN_TOO_FAST` conservant le jeton actif, bornes plausibles par mission (`missionOutcomeBounds`) écrêtées dans `sanitizeOutcome` + tests unitaires. (Replay déterministe reste en phase 5 optionnelle.)
- **Effort** : M (durcissement) à L (replay serveur) · **Risque de régression** : faible (durcissement), moyen (replay).

#### [x] B4. Rate limiting cassé derrière un reverse proxy (`trustedProxy` vide) + inscriptions non vérifiées [Backend & Exploitation] — `cbda524`
- **Constat** : dans `server/pb_data/data.db` (`_params.settings`), `trustedProxy.headers` est `[]` et `useLeftmostIP` est `false`. En parallèle, `rateLimits.enabled = true` applique `*:auth` = 2 req/3 s, `/api/economy/` = 20 req/10 s (`@auth`) et 5 req/10 s (`@guest`), `*:create` = 20 req/5 s. De plus, `users.createRule` est `""` (inscription libre), `users.onlyVerified` est `null`, `smtp.enabled` est `false` et `meta` contient encore `appName: "Acme"`, `appURL: "http://localhost:8090"`.
- **Impact concret** : dès que PocketBase est exposé derrière Caddy/nginx/Tailscale, **tous les joueurs partagent l’IP `127.0.0.1`** : 2 connexions simultanées déclenchent un HTTP 429 global qui verrouille toute la base utilisateurs. Sans SMTP ni vérification email, aucun joueur ne peut réinitialiser un mot de passe oublié et le spam de comptes est illimité.
- **Correctif proposé** : configurer `trustedProxy.headers` (`["X-Forwarded-For"]` ou `["CF-Connecting-IP"]`) strictement aligné avec le reverse proxy (et bloquer l’accès direct au port 8091), configurer `meta` + SMTP (ou documenter l’absence de reset MDP), et restreindre `--origins` au domaine exact de production dans `server/pocketbase.sh`.
- **Statut** : `[x] Traité` (`cbda524`) — migration `1764720100_app_metadata.js` (`Terra Nullius`), hook `pb_hooks/config.pb.js` (`PB_TRUSTED_PROXY_HEADERS` off par défaut, `PB_APP_*`, `PB_SMTP_*`), `--origins "$PB_ORIGINS"` dans `server/pocketbase.sh`, documentation complète (direct vs proxy, absence de reset MDP sans SMTP, inscription libre `users.createRule`). Identifiants SMTP/domaine/proxy à fournir par le propriétaire.
- **Effort** : S · **Risque de régression** : faible.

#### [x] B5. Fuite de données inter-comptes à la synchronisation cloud (`!remote` avant `!sameOwner`) [État & Sécurité] — `02989fb`
- **Constat** : `src/net/syncMerge.ts:156-171`. Dans `resolveDoc`, le test `if (!remote)` retourne `{ value: local, push: true }` **avant** le test `if (!sameOwner)`. Or `logout()` (`src/hooks/useCloudSync.ts:254-258`) ne vide pas `localStorage` (`progression`, `squad_loadout`, `paint`, `savegame`, `terranullius_mission_run_v1`).
- **Impact concret** : sur un ordinateur/tablette partagé, si le joueur A se déconnecte et que le joueur B crée un compte neuf (aucun document distant), la première synchro **copie et pousse toute la progression, l’escouade et la peinture de A dans le compte serveur de B**.
- **Correctif proposé** : inverser l’ordre dans `resolveDoc` : si `!sameOwner && !remote`, réinitialiser sur les valeurs par défaut propres (sans pousser les données de A) et nettoyer les clés locales liées à la session lors du `logout()` (progression/escouade/peinture/cache économie/jeton de mission).
- **Statut** : `[x] Traité` (`02989fb`) — `!sameOwner` évalué avant `!remote` (réinitialisation par défaut + `push: false`), purge des clés de session dans `logout()` (préférences UI et onboarding conservés), tests dédiés dans `src/net/__tests__/syncMerge.test.ts`.
- **Effort** : S · **Risque de régression** : faible (couvrir immédiatement par un test dans `src/net/__tests__/syncMerge.test.ts`).

#### [x] B6. Piège/détournement clavier global sur `/jeu` (`Tab` bloqué) [Accessibilité] — `8fcd98f`
- **Constat** : `src/hooks/useKeyboard.ts:156-165` intercepte globalement `Tab` et `Shift+Tab` avec `e.preventDefault()` pour cycler entre Ferrailleurs.
- **Impact concret** : violation directe WCAG 2.1.2 (No Keyboard Trap) et 2.1.1 : un utilisateur clavier ou lecteur d’écran sur `/jeu` ne peut plus atteindre aucun bouton du HUD, de la `SquadBar` ni des contrôles tactiques via `Tab`.
- **Correctif proposé** : utiliser une touche dédiée (ex. `N` / `Shift+N` ou `]` / `[`, en plus de `1..5` déjà existants) pour cycler les Ferrailleurs et rendre `Tab`/`Shift+Tab` à la navigation focus native du navigateur.
- **Statut** : `[x] Traité` (`8fcd98f`) — `Tab`/`Maj+Tab` libérés, cycle Ferrailleurs déplacé sur `N`/`Maj+N`, Codex et `aria-label`/tooltips `SquadBar` mis à jour, tests unitaires `src/hooks/__tests__/useKeyboard.test.ts`.
- **Effort** : S · **Risque de régression** : nul (mettre à jour le Codex des raccourcis).

---

### Majeur (à traiter dans le mois)

#### [x] M1. Auto-déploiement `/jeu` sans jeton de mission serveur [État & Économie] — `377ff0f`
- **Constat** : `src/hooks/useGame.ts:427-461` dispatche `START_MISSION` automatiquement lors d’un accès direct à `/jeu` (rechargement ou favori), mais **n’appelle pas `serverEconomyRef.current.startMission(...)`** (contrairement à `startSelectedMission` en ligne 1028).
- **Impact concret** : un joueur connecté qui ouvre `/jeu` directement joue toute sa mission sans jeton et reçoit 0 ¤ à la victoire avec le message trompeur « Mission lancée hors connexion ».
- **Correctif proposé** : factoriser le démarrage ou appeler `serverEconomyRef.current.startMission(getMissionProgressKey(getMissionByIndex(store.game.missionIndex)))` dans l’effet d’auto-déploiement (et vérifier aussi le cas d’une partie reprise via `initialSave` après expiration des 3 h).
- **Statut** : `[x] Traité` (`377ff0f`) — démarrage factorisé dans `launchMission` (appelé par `startSelectedMission` et par l'auto-déploiement `/jeu`), horodatage `startedAt` + `inspectResumedRun` avertissant à la reprise d'une sauvegarde si le jeton est absent ou expiré (> 3 h).
- **Effort** : S · **Risque de régression** : faible.

#### [x] M2. Courses, double-débit et perte de récompense dans `useServerEconomy` [État & Flux de données] — `4d61d01`
- **Constat** : quatre failles dans `src/hooks/useServerEconomy.ts` :
  1. **Idempotence cassée sur retry** (lignes 211, 231) : `newIdempotencyKey()` est régénéré à chaque appel de `buy`/`openBooster` au lieu d’être conservé tant que l’intention échoue sur erreur réseau (`status === 0`). Si un achat de Conteneur scellé passe côté serveur mais que la réponse se perd en 4G, le second clic génère une nouvelle clé et **débite 90 ¤ une seconde fois**. De plus, `buy`/`openBooster` n’ont pas de garde `if (busyRef.current) return` interne.
  2. **Course sur `startMission`** (lignes 243-271) : aucun numéro de séquence ni `AbortController` ; deux démarrages rapides peuvent écrire le jeton de la mission A (déjà abandonné serveur) par-dessus celui de la mission B.
  3. **Destruction silencieuse de `pendingOutcome`** (lignes 248-254) : si une victoire hors ligne attend dans `RUN_KEY` (fenêtre 3 h), lancer une nouvelle mission hors ligne écrase `RUN_KEY` et détruit définitivement la récompense en attente.
  4. **Collision multi-onglets et mode `offline` figé** : `RUN_KEY` est partagé en `localStorage` sans écouteur `storage`, et `economy.pb.js:35-46` abandonne le run actif dès qu’un second onglet appelle `/missions/start` (y compris avant même de vérifier `eligibility.ok` aux lignes 48-55 !). Par ailleurs, `useServerEconomy` n’écoute que `window.online` (lignes 196-201), pas `visibilitychange` : si le serveur redémarre pendant que le Wi-Fi reste actif, le client reste bloqué en `offline`.
- **Impact concret** : doubles débits sur boosters en mobilité, victoires perdues sans recours (HTTP 409 ou `pendingOutcome` effacé), boutique bloquée en faux mode hors ligne.
- **Correctif proposé** : conserver la clé d’idempotence par `(itemId/boosterId)` dans une ref/storage jusqu’à réponse non-réseau ; ajouter un `seqRef` dans `startMission` ; maintenir une file distincte `pendingCompletions[]` (non écrasée par `startMission`) ; déplacer le check `eligibility.ok` *avant* l’abandon dans `economy.pb.js:35-55` ; relancer `refresh()` sur `visibilitychange` + avertir l’utilisateur en cas de session multi-onglets.
- **Statut** : `[x] Traité` (`4d61d01`) — contrôleur pur `createServerEconomyController` (persistance de clé d'idempotence sur erreur réseau `status === 0`, garde synchrone `busy`, séquence monotone `startSeq`, file dédiée `pendingCompletions[]` purgée au `logout`, rafraîchissement sur `visibilitychange` + `online`, détection multi-onglets `storage`), contrôle `checkMissionEligibility` déplacé avant l'abandon dans `economy.pb.js`, suite de tests dédiée dans `src/hooks/__tests__/useServerEconomy.test.ts`.
- **Effort** : M · **Risque de régression** : moyen (écrire une suite de tests dédiée pour `useServerEconomy`).

#### [x] M3. Divergence client/serveur sur les déblocages et badges boutique [État & Sécurité] — `90750c1`
- **Constat** :
  - `src/hooks/useGame.ts:371-374` calcule `unlockedLoadouts` à partir de `progression` (collection de confort **modifiable par le client**) au lieu de `shopProgression` (`validatedMissions` serveur).
  - `src/hooks/useGame.ts:346-359` renvoie `localEconomy` en mode `guest` (serveur activé, utilisateur non connecté), exposant un solde/inventaire local obsolète.
  - `src/pages/HomePage.tsx:47-51` et `src/router/AppLayouts.tsx:30-34` calculent le badge `buyableCount` avec `progression` locale et **sans vérifier `economyMode`**, contredisant `src/pages/ShopPage.tsx:32, 66`.
  - `src/economy/rules.ts:234-291` : `rollBooster` tire dans tout `COSMETIC_POOL` sans vérifier les prérequis (`requiredLevels` / `requiredLoadout`), permettant d’obtenir `skin:chrome-directoire` (220 ¤, 5 contrats) ou `weapon:bobine-cem` (160 ¤, Opérateur CEM) pour 90 ¤ dès le niveau 0.
- **Impact concret** : un joueur peut éditer sa collection `progression` via l’API PocketBase pour débloquer tous les rôles gratuits sans jouer ; l’UI affiche des badges « 3 achetables » à un invité ou hors ligne alors que la boutique bloque l’achat.
- **Correctif proposé** : utiliser `shopProgression` pour `unlockedLoadouts` en mode serveur, forcer une économie vide en mode `guest`, partager un sélecteur unique `selectBuyableCount(economy, shopProgression, economyMode)`, et décider explicitement (documenter ou filtrer) si les boosters doivent respecter les prérequis.
- **Statut** : `[x] Traité` (`90750c1`) — `unlockedLoadouts` dérivé de `roleProgression` (validé serveur en `online`/`offline`), économie vide en `guest`, sélecteur unique `selectBuyableCount` partagé par `HomePage` et `AppLayouts`, filtrage des prérequis dans `boosterWeights`/`rollBooster` côté client et serveur (`economy.pb.js` + `economy.cjs`) + tests.
- **Effort** : S · **Risque de régression** : faible.

#### [x] M4. Double pipeline de sprites et gaspillage de 50 % de la mémoire GPU/CPU [Rendu & Performance] — `9a46378`
- **Constat** : `src/render/sprites.ts:820-832` appelle pour chaque Ferrailleur **à la fois** `preloadSalvagerLoadoutVariant` (remplit `variantCache`, 4 `OffscreenCanvas`) **et** `preloadUnitComposition` (remplit `composedFrameCache`, 4 autres `OffscreenCanvas`). Or `drawSalvager` (`src/render/drawUnits.ts:243-245, 567`) ne lit **jamais** `getComposedFrame` (seul le Mycète-Mère l’utilise en ligne 544-552). De plus :
  - `useGame.ts:474-481` précharge à 128 px par défaut, puis `Board.tsx:174-181` re-rastérise à la vraie résolution `tileSize × dpr` ;
  - `Board.tsx:109-120` dépend de `state.salvagers` (qui change à **chaque action/PA/déplacement**) et relance `preloadSquadSalvagerVariants` constamment ;
  - `hasVisibleRasterPixels` (`sprites.ts:392`) exécute `ctx.getImageData` (readback synchrone GPU→CPU) à chaque rastérisation.
  - Les caches cumulés atteignent jusqu’à `48 + 48 + 8 = 104` surfaces × `256×256×4` octets = **~26 Mio** de mémoire bitmap/GPU, plus les `HTMLImageElement` conservés.
- **Impact concret** : sur smartphone d’entrée de gamme (faible RAM / GPU intégré), temps de chargement doublé, micro-freezes lors des redimensionnements et pression mémoire inutile.
- **Correctif proposé** : unifier sur un seul pipeline (`composedFrameCache` + `drawComposedUnit`, ou supprimer `preloadUnitComposition` pour les Ferrailleurs), dériver la dépendance de préchargement d’une clé stable `loadouts + paintHash` (jamais `state.salvagers`), et dédoublonner `ResizeObserver` (`Board.tsx:196-205`) avec un debounce de 120 ms.
- **Statut** : `[x] Traité` (`9a46378`) — suppression de la double rastérisation `preloadUnitComposition` dans `preloadSquadSalvagerVariants`, déduplication des paires `(loadout, palette)`, retrait du préchargement 128 px redondant dans `useGame`, dépendance de préchargement `Board.tsx` stabilisée sur `squadVariantSignature` (indépendante de `state.salvagers`), `ResizeObserver` dédoublonné et debouncé à 120 ms + test dans `sprites.test.ts`.
- **Effort** : M · **Risque de régression** : moyen (couvrir `sprites.test.ts` + test visuel).

#### [x] M5. Boucle `requestAnimationFrame` 60 FPS permanente et redessin intégral sans cache [Rendu & Performance] — `88d2f0c`
- **Constat** : `src/components/Board.tsx:225-276` exécute `renderGameCanvas` **60 fois par seconde sans interruption**, même lorsque `paused === true`, qu’une modale couvre l’écran (`/jeu/*`), que l’onglet est caché, ou qu’aucune animation n’est active. À chaque frame :
  - triple effacement/remplissage plein écran (`Board.tsx:247`, `drawUnits.ts:519`, `drawBoard.ts:156`) ;
  - redessin complet de centaines de tuiles, bordures de murs, décals, infestation et brouillard de guerre (`drawBoard.ts:168-301`) + `ctx.shadowBlur` (`drawBoard.ts:97, 708`, `drawUnits.ts:206`), très coûteux en rendu logiciel ;
  - `computeEnemyReach` (parcours de graphe complet) recalculé **60 fois/seconde** au survol d’un Sporulé (`drawBoard.ts:403`) ;
  - `key.split(',').map(Number)` alloué à chaque frame pour chaque case de menace/barrière (`drawBoard.ts:374, 389, 408, 790`).
  - LERP dépendant du taux de rafraîchissement (`src/render/effects.ts:91-155` sans `dt`), tournant 2× trop vite sur écran 120 Hz.
- **Impact concret** : chauffe et drain batterie continu sur mobile, chute sous 20 FPS sur téléphone d’entrée de gamme (1 vCPU / DPR 2-3) même quand le joueur réfléchit sans rien toucher.
- **Correctif proposé** : (1) suspendre la boucle rAF quand `halted` ou `document.hidden` ; (2) rendre le plateau statique (sol, murs, décals) dans un `OffscreenCanvas` mis en cache par `(missionId, tileSize, dpr)` et le blitter en 1 `drawImage` ; (3) mémoïser `computeEnemyReach` sur `(hoveredSpored.id, state.doors, state.salvagers, state.spored)` et stocker des coordonnées numériques `{x, y}` ; (4) baser le LERP sur `1 - Math.exp(-k * dt)`.
- **Statut** : `[x] Traité` (`88d2f0c`) — boucle rAF suspendue lorsque `halted` est vrai (redessin ponctuel d'une frame sur changement d'état/peinture/zoom/taille), cache statique `OffscreenCanvas` du plateau dans `drawBoard.ts`, mémoïsation de `computeEnemyReach` au survol (`getMemoizedHoverReach`), coordonnées parsées mises en cache (`WeakMap`), suppression du `clearRect` redondant dans `drawUnits.ts`, LERP indépendant du taux de rafraîchissement (`computeFrameLerpFactor`) + tests dans `renderPerf.test.ts`.
- **Effort** : M · **Risque de régression** : faible à moyen.

#### [x] M6. Monolithe `GameProvider` (`useGame.ts`) et cycles de dépendances [Architecture & Vélocité] — `2f12ff6`
- **Constat** : `src/hooks/useGame.ts` fait **1 359 lignes** et expose un seul `GameContext` contenant **97 propriétés** (`useGame.ts:1152-1344`), mêlant état de partie, économie, synchro cloud, navigation, peinture, modales, audio, toasts et préférences. À chaque tic de 1 s du sablier (`TICK_TIMER`), chaque toast ou pas IA, l’objet `value` change et force le re-render de tous les consommateurs (`Hud`, `Board`, `SquadBar`, `MobileControls`, `Toasts`, pages). L’analyse statique des imports relève **9 cycles entre modules** (`game -> paint -> game`, `game -> utils -> game`, `paint -> render -> paint`, `hooks -> router -> pages -> hooks`, etc.), et `src/game/` n’est pas pur vis-à-vis du navigateur (`src/game/shop.ts:525-572` et `src/game/squad.ts:482-503` accèdent directement à `window.localStorage`).
- **Impact concret** : chaque nouvelle fonctionnalité oblige à modifier `useGame.ts`, augmente les re-renders inutiles, et interdit de réutiliser `src/game/` comme pur moteur côté serveur sans contournement.
- **Correctif proposé** : scinder `GameProvider` en 4 contextes/stores cohérents (`GameStateContext` / `GameDispatchContext`, `EconomyContext`, `PreferencesAndPaintContext`, `UiOverlayContext`), déplacer les wrappers `localStorage` hors de `src/game/` vers `src/storage/` (ou `src/utils/`), et casser `game -> paint` en déplaçant `sanitizeSalvagerName` et les types `PaintPalette` dans un module de domaine neutre.
- **Statut** : `[x] Traité` (`2f12ff6`) — `useGame.ts` réduit de 1 359 à 320 LOC (façade compatible) et découpé en 4 contextes (`useUiOverlayContext`, `usePreferencesContext`, `useEconomyContext`, `useGameSession`), consommateurs clés (`Toasts`, `BoosterPanel`, `AppLayouts`, `ShopPage`) migrés sur les hooks granulaires, 9 cycles inter-modules ramenés à **0** via `src/domain/*` et `src/paint/unitComposer.ts`, `localStorage` sorti de `src/game/` vers `src/storage/*`, garde-fous automatisés dans `src/hooks/__tests__/useGameContexts.test.ts`.
- **Effort** : L · **Risque de régression** : moyen.

#### [x] M7. Couplage FX ↔ PRNG du moteur de jeu (`buildRiveterBurst`) [Moteur de jeu] — `afe0a74`
- **Constat** : `src/game/combat.ts:471-527, 614`. `fireRiveterAt` passe le `rng` déterministe de la partie à `buildRiveterBurst`, qui consomme 5 à 10 tirages `rng()` uniquement pour la dispersion cosmétique des 5 traceurs jaunes. Par ailleurs, `src/game/derived.ts:36-43` omet `barrierTiles`, `cp` et `reaction` des dépendances de mémoïsation (les cases de déplacement surlignées peuvent rester obsolètes lors d’une réaction PC).
- **Impact concret** : toute modification cosmétique des effets de tir (ou un replay serveur headless qui ne calcule pas de FX) **fait diverger tous les jets de dés suivants de la partie**, brisant la promesse de replay déterministe (Phase 5 de `docs/backend-pocketbase.md:107`).
- **Correctif proposé** : dériver un PRNG local éphémère à partir de `(salvager.x, salvager.y, target.x, target.y, state.nextLogId)` ou déporter le jitter de `buildRiveterBurst` dans `src/render/effects.ts` ; ajouter `s.barrierTiles`, `s.cp` et `s.reaction` dans `derived.ts:36-68`.
- **Statut** : `[x] Traité` (`afe0a74`) — `buildRiveterBurst` utilise un PRNG local éphémère dérivé de `(salvager.x, salvager.y, target.x, target.y, nextLogId, hit)` sans consommer `state.rngState`, ajout de `s.barrierTiles`, `s.cp` et `s.reaction` aux dépendances de `derived.ts` + 2 tests dédiés dans `combat.test.ts`.
- **Effort** : S · **Risque de régression** : faible (ajuster les snapshots/tests si besoin).

#### [x] M8. PWA : versions obsolètes durables, précache gonflé (1,72 Mio) et `navigateFallbackDenylist` fragile [PWA & Hors ligne] — `bbb08a8`
- **Constat** :
  - `src/pwa/usePwa.ts:81-145` : `registerSW({ immediate: true })` ne planifie **aucun** `registration.update()` périodique ni sur `visibilitychange`/`online`. Dans une PWA installée naviguée en SPA (`BrowserRouter`), le navigateur ne re-télécharge presque jamais `sw.js`.
  - `vite.config.ts:23` : `__APP_BUILD__: JSON.stringify(new Date().toISOString())` rend **chaque build non reproductible** : le hash de `index-*.js` (772 Ko) change même sans aucune modification de code, forçant tous les joueurs à re-télécharger 772 Ko.
  - `vite.config.ts:31, 75` : `globPatterns: ['**/*.{js,css,html,woff2,png,svg,webmanifest}']` contredit `includeManifestIcons: false`, précachant 6 icônes PNG (**437 Kio**), Tone.js (**340 Ko**) et dupliquant `manifest.webmanifest` **2 fois** dans `dist/sw.js` (25 entrées, **1 764,46 Kio**).
  - `vite.config.ts:78` : `navigateFallbackDenylist: [/^\/api\//, /^\/_\//]` ne protège pas PocketBase s’il est exposé sous préfixe (ex. `/terra-nullius/api/` ou `/pb/`).
  - `src/pwa/pwaHelpers.ts:132` : `forceServerReload` appelle `getRegistrations()` sans filtrer par scope `${BASE}` et désinscrit les Service Workers d’autres applications sur la même origine.
- **Impact concret** : joueurs bloqués sur un client obsolète incompatible avec de nouvelles règles serveur ; consommation data inutile à chaque déploiement ; risque d’interception de routes API par `index.html` si déploiement sous préfixe partagé.
- **Correctif proposé** : appeler `registration.update()` sur `visibilitychange` (throttlé à 15 min) et `online` ; remplacer `new Date()` par `process.env.GIT_SHA` ou date de commit ; exclure `icons/icon-*512*.png` et `manifest.webmanifest` du `globPatterns` ; découper les routes (`React.lazy`) pour réduire le chunk initial ; dériver `navigateFallbackDenylist` de `BASE` + `VITE_PB_URL` ; filtrer les SW par `reg.scope.startsWith(appScope)` dans `forceServerReload`.
- **Statut** : `[x] Traité` (`bbb08a8`) — `registration.update()` sur `visibilitychange` (throttlé 15 min) et `online` dans `usePwa.ts`, `__APP_BUILD__` déterministe (`GIT_SHA`/`GITHUB_SHA`/`BUILD_DATE`/`dev`), précache allégé (25 → 19 entrées, 1 765,58 → 1 023,00 Kio, `manifest.webmanifest` unique, PNG + Tone.js en `CacheFirst` runtime), découpage `manualChunks` (`index-*.js` 773 → 530 Ko ; `React.lazy` non retenu afin de préserver les tests SSR synchrones), `buildNavigateFallbackDenylist` dynamique (`src/pwa/pwaConfig.ts`), `forceServerReload` scopé à `appScope` + tests `pwaHelpers.test.ts`.
- **Effort** : M · **Risque de régression** : faible.

#### [x] M9. Zones critiques sans aucun test + CI inexistante + test backend cassé [Qualité & Exploitation] — `350b7dd`
- **Constat** :
  - **0 workflow CI** (`.github/workflows/` absent) : `tsc -b`, `eslint`, `vitest`, `build:hooks` ne sont vérifiés automatiquement nulle part.
  - `vite.config.ts:86` fixe `environment: 'node'` : aucun test DOM interactif, aucun test E2E.
  - **Zones critiques à 0 % de couverture** : `src/hooks/useGame.ts` (1 359 LOC), `src/hooks/useServerEconomy.ts` (322 LOC), `src/hooks/useCloudSync.ts` (287 LOC), `src/hooks/useKeyboard.ts` (191 LOC), `src/hooks/useAudio.ts` (241 LOC), `src/net/economyApi.ts` (111 LOC), `src/net/cloudSync.ts` (84 LOC), `src/utils/savegame.ts` (87 LOC), ainsi que les 9 pages (`2 898 LOC`, seulement vérifiées par `renderToStaticMarkup` dans `routingAndLayouts.test.ts`) et la quasi-totalité des 14 composants (`3 689 LOC` — `ButtonTooltips.test.ts` ne teste même pas le composant React).
  - `server/tests/economy_api_test.py:9` échoue immédiatement car il ouvre `server/pb_data/dev-superuser.env` (inexistant ; le fichier présent est `.pb-superuser.txt` à la racine) et ne couvre ni les routes de confort ni le rollback d’erreur.
  - `eslint.config.js:9` ignore entièrement `server/` : les hooks et migrations JS n’ont ni lint ni vérification de types.
- **Impact concret** : les bugs majeurs détectés par cet audit (auto-deploy sans jeton, fuite inter-comptes, sons `CANNON`/`EXPLOSION`/`CEM` muets, tooltips `<Link>` cassés, `Tab` bloqué) passent tous 100 % des 273 tests en vert.
- **Correctif proposé** : ajouter une GitHub Action (`lint` + `tsc -b` + `vitest` + `build` + tests API PocketBase éphémère) ; écrire des tests unitaires pour `useServerEconomy`, `useCloudSync`, `savegame`, `useKeyboard` ; ajouter 3-5 scénarios E2E Playwright (parcours connexion → mission → récompense → achat boutique → hors ligne → recharge).
- **Statut** : `[x] Traité` (`350b7dd`) — workflow CI `.github/workflows/ci.yml` (`lint`, `tsc -b`, `vitest`, fraîcheur `economy.cjs`, `build`, job API PocketBase éphémère), ESLint étendu aux hooks `server/pb_hooks/**/*.js` + `server.cjs`, tests ajoutés pour `useServerEconomy`, `useCloudSync`, `savegame`, `useKeyboard`, `useAudio`, pages interactives et architecture M6 (**40 fichiers / 326 tests Vitest**), `server/tests/economy_api_test.py` réparé et enrichi (**27/27 OK** sur PocketBase 0.40.6 éphémère). (E2E Playwright volontairement hors périmètre de ce lot.)
- **Effort** : M · **Risque de régression** : nul.

#### [x] M10. Scalabilité mémoire et taille du bundle serveur `pb_hooks` sur cible 458 Mio [Backend & Performance] — `3b31462`
- **Constat** :
  - `server/pb_hooks/lib/economy.cjs` pèse **2 111 lignes / 67 183 octets** car `src/economy/rules.ts:12, 23` importe `MISSIONS` (toutes les cartes ASCII) et `SHOP_CATALOG` (toutes les palettes 19 slots + helpers `localStorage`). PocketBase exécute chaque handler dans un runtime `goja` isolé qui charge `server.cjs` → `economy.cjs`.
  - `server/pb_hooks/lib/server.cjs:15, 65-77` charge jusqu’à **`MAX_ROWS = 10 000`** enregistrements complets `mission_runs` (avec leur champ JSON `outcome`) en mémoire JS sur **chaque appel** `/state`, `/missions/start`, `/shop/buy`, `/boosters/open` et `/missions/complete`, au lieu d’un `SELECT DISTINCT missionKey`. Au-delà de 10 000 parties, les nouvelles missions validées sont silencieusement ignorées.
  - `server/pb_migrations/1764547200_comfort_collections.js:45` autorise 256 Kio × 3 = 768 Kio de JSON arbitraire non validé par joueur, sans rate limit spécifique ni purge des `mission_runs` abandonnés/rejetés.
- **Impact concret** : sur un mini-serveur 458 Mio (binaire PocketBase 33 Mio + SQLite page cache + pool de VMs `goja`), des requêtes concurrentes sur des comptes actifs peuvent provoquer des pics GC/RAM jusqu’à l’OOM-kill, et une croissance non bornée de `data.db`.
- **Correctif proposé** : remplacer `validatedMissionKeys` par une requête SQL `SELECT DISTINCT missionKey FROM mission_runs WHERE user = {:u} AND status = 'completed'` (via `app.db().newQuery(...)`) ; séparer les métadonnées légères (IDs de missions, prix/prérequis) des cartes ASCII et palettes RGB afin de diviser la taille de `economy.cjs` par ~5 ; ajouter un cron PocketBase de purge des `mission_runs` `abandoned`/`rejected` > 30 jours et fixer un `GOMEMLIMIT=320MiB` dans le lanceur systemd.
- **Statut** : `[x] Traité` (`3b31462`) — requêtes SQL ciblées `SELECT DISTINCT missionKey` et `SELECT itemId` dans `server/pb_hooks/lib/server.cjs`, extraction de `src/economy/missionMeta.ts` et `catalogMeta.ts` réduisant `economy.cjs` de 2 251 LOC / 72 763 o à **832 LOC / 27 988 o (-61,5 %)**, cron de purge nocturne `server/pb_hooks/maintenance.pb.js` (> 30 j), `GOMEMLIMIT=320MiB` par défaut dans `server/pocketbase.sh` + tests de parité/taille et test en conditions réelles sur PocketBase 0.40.6.
- **Effort** : M · **Risque de régression** : faible.

#### [x] M11. UX & ergonomie : troncatures abusives, cibles tactiles < 44 px et signaux cassés [UX & Accessibilité] — `71db264`
- **Constat** :
  - **Troncatures (`truncate`) sur contenus critiques** : titre `<h1>` héro (`src/pages/HomePage.tsx:149`), `<h1>` de toutes les pages (`src/layouts/PageLayout.tsx:82`), titres et sous-titres de modales (`src/layouts/ModalLayout.tsx:130, 137`), bandeau d’erreur/statut de la boutique (`src/pages/ShopPage.tsx:163`, coupe les messages d’erreur serveur sur mobile), raisons de verrouillage (`src/pages/ShopPage.tsx:270`), pied PWA (`src/router/AppLayouts.tsx:97`).
  - **Cibles tactiles sous le standard 44 px déclaré dans `tokens.css:81`** : `.sh-btn--sm` est à `40px` (`src/styles/controls.css:196`) ; contrôles de zoom à `40×38px` (`src/components/Board.tsx:571, 585, 602`) ; bouton Détails à `36px` (`Board.tsx:544`) ; réduction tutoriel à `32px` (`src/components/TacticalPrompts.tsx:218`) ; liens du fil d’Ariane à `32px` (`PageLayout.tsx:54`).
  - **Focus clavier effacé** : `RootLayout.tsx:53` (`focus-visible:outline-none`) et `AccountSection.tsx:38` (`focus:outline-none`).
  - **Tooltips inopérants sur les liens** : `src/components/ButtonTooltips.tsx:63` ne sélectionne que `button[data-tooltip], [role="button"][data-tooltip]`, ignorant tous les `<Link data-tooltip>` (`HomePage.tsx:246`, `AppLayouts.tsx:70, 78`).
  - **Sons manquants** : `src/hooks/useAudio.ts:81-192` n’implémente pas les `SoundId` `'CANNON'`, `'EXPLOSION'` et `'CEM'` émis par `combat.ts:600, 678` et `engine.ts:774, 814` (tous muets), ne persiste pas l’état muet et ne coupe pas la musique quand l’onglet est masqué.
- **Impact concret** : sur mobile 360–390 px, erreurs de boutique illisibles, titres tronqués, clics ratés sur les boutons de zoom/tuto, armes lourdes et modules électromagnétiques sans retour sonore.
- **Correctif proposé** : retirer `truncate` sur les `<h1>`/`<h2>` et bandeaux d’erreur (autoriser le retour à la ligne `line-clamp-2` max ou wrap libre), passer `.sh-btn--sm` et les contrôles plateau à `min-h-[44px]`, restaurer `:focus-visible`, ajouter `a[data-tooltip]` dans `ButtonTooltips.tsx:63`, implémenter `CANNON`/`EXPLOSION`/`CEM` dans `useAudio.ts` + pause audio sur `!docVisible`.
- **Statut** : `[x] Traité` (`71db264`) — `truncate` retiré des `<h1>`/`<h2>` et bandeaux critiques, cibles tactiles relevées à >= 44 px (`.sh-btn--sm`, zoom, Détails, tutoriel, fil d'Ariane), `:focus-visible` restauré (`RootLayout`, `AccountSection`), `a[data-tooltip]` activé (`ButtonTooltips.tsx`), sons `CANNON`/`EXPLOSION`/`CEM` implémentés + persistance muet + coupure sur onglet masqué (`useAudio.ts`) + tests.
- **Effort** : S · **Risque de régression** : faible.

---

### Mineur (backlog)

#### m1. Incohérence de clé d’idempotence inter-routes et erreur 500 sur `result` vide [Backend]
- **Constat** : `server/pb_hooks/lib/server.cjs:108-120` recherche `(user, idempotencyKey)` dans `ledger` sans filtrer sur `reason`. Réutiliser une clé entre `/shop/buy` et `/boosters/open` renvoie le mauvais format de réponse ; si `result` est vide/invalide, `previousResult` retourne `null` puis `applyDelta` échoue en HTTP 500 sur contrainte d’unicité.
- **Impact concret** : comportement incohérent sur client tiers ou rejeu anormal.
- **Correctif proposé** : préfixer la clé par la route (`buy:${idem}`, `booster:${idem}`) ou filtrer par `reason` dans `previousResult`.
- **Effort** : S · **Risque de régression** : nul.

#### m2. Snapshot économique lu hors transaction et logs sans `logAuthId` [Backend / Exploitation]
- **Constat** : `server/pb_hooks/economy.pb.js:163, 208, 256, 292` appellent `s.snapshot(e.app, userId)` *après* `runInTransaction`. Dans `server/pb_data/data.db`, `logs.logAuthId` vaut `false`.
- **Impact concret** : lecture potentiellement décalée sous concurrence forte ; investigation difficile en cas d’abus (logs HTTP sans ID utilisateur).
- **Correctif proposé** : calculer `snapshot(txApp, userId)` à l’intérieur de `runInTransaction` et activer `logs.logAuthId = true`.
- **Effort** : S · **Risque de régression** : nul.

#### m3. Synchro confort LWW sensible à la dérive d’horloge client et `stableEqual` fragile [État]
- **Constat** : `src/net/syncMerge.ts:185` compare `localMeta.updatedAt > remote.updatedAt` avec l’horloge client `Date.now()` ; `syncMerge.ts:128-130` utilise `JSON.stringify(a) === JSON.stringify(b)` (sensible à l’ordre des clés).
- **Impact concret** : un appareil dont l’horloge avance de 2 min écrase les modifications plus récentes d’un autre appareil ; poussées réseau redondantes si l’ordre des clés `completed` diffère.
- **Correctif proposé** : horodater côté serveur (`record.updated` PocketBase) ou utiliser des clés triées dans `stableEqual`.
- **Effort** : S · **Risque de régression** : faible.

#### m4. Code mort et duplications localisées [Architecture / Maintenabilité]
- **Constat** : `bfsPath` (`src/game/pathfinding.ts:354-390`) jamais appelé hors test ; `.tac-btn*` (`src/styles/controls.css:2-98`, 97 lignes CSS mortes) ; 7 flags `showOnboarding..showLog` dans `useGame.ts:174-180, 394-400` (dont `showShop` oublié dans `SalvagerLocatorOverlay.tsx:17-34`) ; focus trap dupliqué entre `src/components/ModalDialog.tsx:38-94` et `src/layouts/ModalLayout.tsx:49-103`.
- **Impact concret** : bruit de maintenance et divergence de comportement entre modales.
- **Correctif proposé** : supprimer `bfsPath` (ou le marquer test-only) et `.tac-btn*`, extraire un hook `useModalFocusTrap`, remplacer les 7 booléens `show*` par `cleanPathname !== ROUTES.game`.
- **Effort** : S · **Risque de régression** : faible.

#### m5. Détails UX/moteur : `window.confirm`, texte obsolète, variantes sémantiques, cas limite porte en feu [UX / Moteur]
- **Constat** : `useGame.ts:817` utilise `window.confirm(...)` bloquant pour abandonner ; `AccountSection.tsx:111` affiche encore un texte de gains obsolète ; `ShopPage.tsx:284` utilise `variant="deplacement"` pour « Appliquer » et `AppLayouts.tsx:109` `variant="defense"` pour « Mettre à jour » ; `ai.ts:911-919` ouvre une porte en attaque sans re-tester `isDoorAdjacentToFire` (testé en `ai.ts:929` et `aiPlanning.ts`, mais fragile si le planificateur évolue) ; `index.html:16` génère un warning Vite sur `%BASE_URL%fonts/fonts.css` ; `.pb-superuser.txt` repose en clair à la racine du dépôt (permissions `600`, non versionné).
- **Impact concret** : finitions incohérentes, friction mobile sur `window.confirm`, hygiène de secrets perfectible.
- **Correctif proposé** : remplacer `window.confirm` par `ModalDialog`, corriger la copie `AccountSection.tsx:111`, déplacer `.pb-superuser.txt` hors du dossier de travail vers `/etc/terra-nullius/` (en prod), aligner les variantes boutons et garder `isDoorAdjacentToFire` en `ai.ts:911`.
- **Effort** : S · **Risque de régression** : nul.

---

### Dette technique & vélocité : les 5 freins majeurs à 3 mois

Si rien n’est fait, ces cinq points ralentiront directement chaque évolution :
1. **`src/hooks/useGame.ts` (1 359 LOC, God Context)** : toute feature (nouvelle page, nouvelle règle économique, nouveau paramètre) crée des conflits de merge, du couplage caché et des bugs de refs (`progressionRef`, `economyRef`, `serverEconomyRef`).
2. **Double pipeline de sprites inachevé (`sprites.ts` + `paint/` + `game/catalog/`)** : ajouter une nouvelle faction ou unité impose de maintenir deux chemins de composition/cache et de contourner les cycles `game <-> paint <-> render`.
3. **Absence de filet de tests sur la colle applicative (`hooks/`, `net/`, `pages/`, `pb_hooks`) et absence de CI** : la peur de casser la synchro, les jetons ou la boutique va paralyser les refactors.
4. **Couplage `economy.cjs` ↔ `src/game/missions.ts` + `shop.ts`** : chaque ajout de contenu jeu (cartes, skins, lore) grossit le bundle `goja` serveur et lie le cycle de release du contenu front à celui du backend.
5. **Absence d’industrialisation d’exploitation** : chaque déploiement manuel (env vars `VITE_PB_URL`/`VITE_APP_BASE`, migration SQLite, redémarrage PocketBase sans systemd ni backup) comporte un risque humain élevé.

---

## 4. Plan d'amélioration priorisé

| Priorité | Action | Valeur | Effort | Dépendances |
|---|---|---|---|---|
| **P0** | Activer sauvegardes automatiques PocketBase + export hors-machine + test de restauration (`B1`) | Critique (anti-perte de données) | S | Aucune |
| **P0** | Désactiver/verrouiller `/api/economy/legacy-import` en prod (`B2`) | Critique (intégrité économique) | S | Aucune |
| **P0** | Configurer `trustedProxy`, `--origins`, `meta`, SMTP et unité systemd (`GOMEMLIMIT`) (`B4`) | Critique (disponibilité & auth prod) | S | Choix du reverse proxy |
| **P0** | Corriger la fuite inter-comptes `!sameOwner` dans `syncMerge.ts` + purge au `logout` (`B5`) | Critique (confidentialité) | S | Aucune |
| **P0** | Corriger le détournement global de `Tab` dans `useKeyboard.ts` (`B6`) | Haute (accessibilité WCAG) | S | Aucune |
| **P1** | Corriger auto-deploy `/jeu` (`M1`), courses/idempotence/file `pendingCompletions` de `useServerEconomy` (`M2`) et `unlockedLoadouts`/`guest`/`buyableCount` (`M3`) | Très haute (fiabilité économie) | M | `B5` |
| **P1** | Mettre en place CI (lint, `tsc -b`, Vitest, build, tests API PocketBase réparés) + tests `useServerEconomy`/`useCloudSync`/`savegame` (`M9`) | Très haute (vélocité & sûreté) | M | Réparer `economy_api_test.py` |
| **P1** | Remplacer `validatedMissionKeys` (`MAX_ROWS = 10000`) par `SELECT DISTINCT` SQL et alléger `economy.cjs` (`M10`) | Haute (stabilité 458 Mio) | M | `M9` |
| **P1** | Durcir `/missions/complete` (seuils par mission, rejet non destructif si trop rapide, plafond kills par mission) + découpler `buildRiveterBurst` du PRNG (`B3`, `M7`) | Haute (anti-triche & replay) | M | Aucune |
| **P2** | Supprimer la double rastérisation dans `sprites.ts`, déporter `preload` hors `state.salvagers`, suspendre rAF quand `halted`, cacher le plateau statique et mémoïser `hoverReach` (`M4`, `M5`) | Haute (fluidité mobile & batterie) | M | `M9` |
| **P2** | Corriger PWA : update sur `visibilitychange`, build reproductible (`GIT_SHA`), nettoyage précache, `navigateFallbackDenylist` dynamique, `forceServerReload` scopé (`M8`) | Haute (fraîcheur & data mobile) | M | Aucune |
| **P2** | Corriger UX/a11y : retirer `truncate` abusifs, cibles >= 44 px, `:focus-visible`, `a[data-tooltip]`, sons `CANNON`/`EXPLOSION`/`CEM` (`M11`) | Moyenne-haute (qualité perçue) | S | Aucune |
| **P3** | Découper `useGame.ts` (4 contextes), sortir `localStorage` de `src/game/`, casser les cycles de modules et ajouter code-splitting par route (`M6`) | Haute à 3 mois (vélocité) | L | `M9` |
| **P3** | Ajouter 4–5 tests E2E Playwright sur parcours critiques (`M9`) + nettoyage backlog (`m1`–`m5`) | Moyenne (non-régression) | M | CI `P1` |

---

## 5. Quick wins (moins d'une heure chacun, à fort effet)

1. **Corriger la fuite inter-comptes (`src/net/syncMerge.ts:156-171`)** : tester `!sameOwner` avant `!remote` + test unitaire → **20 min**.
2. **Désactiver `legacy-import` en prod (`server/pb_hooks/economy.pb.js:262`)** : conditionner la route à des variables d’environnement `LEGACY_IMPORT_ENABLED=1` (off par défaut) → **15 min**.
3. **Débloquer `Tab` sur `/jeu` (`src/hooks/useKeyboard.ts:156-165`)** : déplacer le cycle de Ferrailleur sur une touche dédiée (`n`) → **15 min**.
4. **Appeler `startMission` lors de l’auto-déploiement `/jeu` (`src/hooks/useGame.ts:435-451`)** → **15 min**.
5. **Supprimer la double rastérisation Ferrailleur (`src/render/sprites.ts:830`)** : retirer l’appel `preloadUnitComposition` inutilisé pour les Ferrailleurs → **-50 % de travail CPU/GPU et de mémoire sprite** en **10 min**.
6. **Suspendre la boucle rAF en pause / modale / onglet masqué (`src/components/Board.tsx:225-276`)** : arrêter la boucle quand `halted` est vrai (et redessiner une frame sur changement d’état) → **30 min**.
7. **Corriger `ButtonTooltips` pour les liens (`src/components/ButtonTooltips.tsx:63`)** : ajouter `a[data-tooltip]` → **5 min**.
8. **Rendre le build reproductible (`vite.config.ts:23`)** : remplacer `new Date().toISOString()` par `process.env.BUILD_DATE ?? 'dev'` (ou SHA Git) et exclure `manifest.webmanifest` + icônes 512 px du `globPatterns` (`vite.config.ts:75`) → **-437 Kio de précache** en **20 min**.
9. **Corriger `derived.ts:36-68`** : ajouter `s.barrierTiles`, `s.cp` et `s.reaction` aux dépendances des sélecteurs mémoïsés → **10 min**.
10. **Réparer `server/tests/economy_api_test.py:9`** : lire les identifiants depuis des variables d’environnement (avec repli `.pb-superuser.txt`) et nettoyer la copie obsolète `AccountSection.tsx:111` → **20 min**.

---

## 6. Ce qu'il ne faut PAS faire (fausses bonnes idées, dette inutile)

- **Ne pas migrer hors de PocketBase** (vers Postgres + Express/NestJS/Fastify) : pour ce volume et un mini-serveur modeste, PocketBase + SQLite WAL + `runInTransaction` est **un atout majeur** (1 binaire, faible latence, zéro ops DB). Les problèmes relevés viennent de la configuration (`backups`, `trustedProxy`) et des règles métier, pas du choix de PocketBase.
- **Ne pas introduire Redux / MobX / XState** : `useReducer` + `gameStore.ts` fonctionne déjà très bien. Il suffit de découper `useGame.ts` en 3–4 contextes React ciblés (ou un store minimal `useSyncExternalStore` sans dépendance lourde).
- **Ne pas réécrire le moteur de jeu côté serveur en Go ou en WebSockets temps réel** : Terra Nullius est un jeu solo tour par tour. Si l’anti-triche strict devient nécessaire un jour (classement ou monétisation), un replay asynchrone du journal d’actions via le moteur TS bundlé suffit largement ; aujourd’hui, ce serait sur-ingénier avant d’avoir des joueurs.
- **Ne pas réécrire le Canvas 2D en WebGL / PixiJS / Three.js** : le goulot d’étranglement vient d’un rAF permanent, de l’absence de cache de tuiles statiques et de la double rastérisation SVG — pas de Canvas 2D. Fixer ces 3 points règle la performance sur tout mobile sans ajouter 400 Ko de moteur graphique.
- **Ne pas ajouter un système de cache/sync complexe (CRDT, IndexedDB + file Offline-first multi-collection)** : `localStorage` + fusion simple sur `progression` suffit largement pour des documents de quelques Ko, une fois les 3 bugs de `syncMerge` / `useServerEconomy` corrigés.
- **Ne pas viser 100 % de couverture unitaire sur les composants CSS/UI** : investir plutôt dans des tests ciblés sur les hooks d’état/réseau (`useServerEconomy`, `useCloudSync`, `savegame`) + 5 tests E2E Playwright sur les parcours réels.

---

## 7. Mesures

### Volume de code (LOC) par module (`src/` et `server/`)

| Module | Fichiers code | LOC code | Fichiers test | LOC test | Tests Vitest |
|---|---:|---:|---:|---:|---:|
| `src/game` (+ `catalog`, `generator`, `victory`) | 39 | 11 250 | 12 | 2 973 | 124 |
| `src/render` | 8 | 4 300 | 5 | 1 478 | 44 |
| `src/components` | 14 | 3 689 | 3 | 296 | 11 |
| `src/pages` | 9 | 2 898 | 0 | 0 | 0 |
| `src/hooks` | 8 | 2 597 | 1 | 141 | 9 |
| `src/utils` | 8 | 1 667 | 5 | 791 | 29 |
| `src/paint` | 4 | 952 | 1 | 244 | 9 |
| `src/styles` | 7 | 824 | 0 | 0 | 0 |
| `src/pwa` | 2 | 577 | 1 | 302 | 21 |
| `src/router` | 4 | 552 | 1 | 108 | 6 |
| `src/layouts` | 5 | 468 | 0 | 0 | 0 |
| `src/net` | 4 | 415 | 1 | 116 | 9 |
| `src/audio` | 2 | 348 | 1 | 46 | 2 |
| `src/economy` | 1 | 326 | 1 | 135 | 9 |
| `src/` (racine : `App`, `main`, `vite-env`) | 3 | 38 | 0 | 0 | 0 |
| **Total `src/`** | **118** | **30 901** | **32** | **6 630** | **273** |

*Note : les 4 tests `catalog.test.ts` sont inclus dans `src/game` ; le décompte Vitest officiel (`npm run test`) est de **32 fichiers, 273 tests passants en 5,04 s** (transform 1,76 s, tests 2,21 s), `npm run lint` = 0 erreur / 0 avertissement (mais `server/` ignoré).*

| Fichier `server/` (hors `pb_data/` et `bin/`) | LOC | Taille |
|---|---:|---:|
| `server/pb_hooks/lib/economy.cjs` *(généré)* | 2 111 | 67 183 o |
| `server/pb_hooks/economy.pb.js` | 295 | 9 639 o |
| `server/pb_migrations/1764633600_economy_collections.js` | 154 | 4 715 o |
| `server/pb_hooks/lib/server.cjs` | 153 | 4 636 o |
| `server/tests/economy_api_test.py` | 77 | 7 235 o |
| `server/pb_migrations/1764547200_comfort_collections.js` | 63 | 2 144 o |
| `server/pocketbase.sh` | 51 | 1 758 o |
| `server/bin/pocketbase-0.40.6` *(binaire)* | — | 33,5 Mio |
| `server/pb_data/` *(base SQLite + types)* | — | 1,1 Mio (`data.db`: 274 Kio) |

### Build de production et cache PWA (`npm run build`, Vite 6.4.6, 3,03 s)

| Artefact | Taille brute | Gzip | Remarque |
|---|---:|---:|---|
| `dist/assets/index-*.js` | **772,20 Ko** | 230,84 Ko | Avertissement Vite `> 500 kB`, zéro code-splitting |
| `dist/assets/esm-*.js` (Tone.js) | **340,53 Ko** | 81,26 Ko | Chargé paresseusement, mais précaché par le SW |
| `dist/assets/index-*.css` | 82,64 Ko | 14,64 Ko | Tailwind v4 + CSS custom (dont 97 LOC mortes) |
| `dist/assets/workbox-window.*.js` | 5,75 Ko | 2,36 Ko | — |
| `dist/icons/*` (6 PNG) | **437,80 Ko** | — | Précachées malgré `includeManifestIcons: false` |
| `dist/fonts/*` (9 WOFF2 + CSS) | 123,78 Ko | — | Auto-hébergées (bon) |
| `dist/sprites/*` (2 SVG) | 42,38 Ko | — | — |
| **Total `dist/`** | **1,9 Mio** | — | — |
| **Précache PWA (`dist/sw.js`)** | **1 764,46 Kio (1,72 Mio)** | — | **25 entrées** (`manifest.webmanifest` listé 2 fois) |

### Backend PocketBase (`v0.40.6`, inspection directe de `server/pb_data/data.db`)

- **Collections totales** : 13 (5 système `_authOrigins`, `_externalAuths`, `_mfas`, `_otps`, `_superusers` + 1 auth `users` + 3 confort `progression`, `squad_loadout`, `paint` + 4 économie `wallets`, `inventory`, `ledger`, `mission_runs`).
- **Règles d’écriture verrouillées (`null`)** : 4/4 collections économiques (`wallets`, `inventory`, `ledger`, `mission_runs`).
- **Règles ouvertes/client** : `users` (`createRule: ""`, `onlyVerified: null`), `progression`/`squad_loadout`/`paint` (CRUD propriétaire, `data.maxSize = 256 Kio`).
- **Routes `pb_hooks`** : 6 (`GET /api/economy/state`, `POST /missions/start`, `POST /missions/complete`, `POST /shop/buy`, `POST /boosters/open`, `POST /legacy-import`), toutes sous `$apis.requireAuth('users')`.
- **Rate limits** : activés (`6` règles), mais `trustedProxy.headers = []` (inopérant par client derrière proxy).
- **Sauvegardes / SMTP** : `backups.cron = ""`, `backups.s3.enabled = false`, `smtp.enabled = false`.
- **Catalogue boutique** : 14 articles, valeur totale **2 125 ¤** (vs `legacyImportCap = 2 000 ¤`).
- **Hôte d’audit** : 15 705 Mio RAM, 4 vCPU (`free -m`, `nproc`), branche `docs/audit-systeme`.
