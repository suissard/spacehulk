# Compte rendu — Exécution Vague 2 de l'audit technique

Date : 2026-12-06  
Branche : `fix/audit-vague-2` (base `main` = `602d589`)  
Audit de référence : `docs/audit-code-2026-12-05.md`

Les 5 entrées demandées de la Vague 2 (**E1 → E5** : `A24`/`A25`, `A26`, `A20`/`A19`, `A15`, `A29`/`A30`/`A5`) ont été traitées dans l'ordre du plan, avec **un commit par entrée** préfixé du constat, un test rouge préalable exécuté avant chaque correctif de fond, zéro paquet npm ajouté, aucun serveur persistant lancé, et aucun `git push`. Les deux refontes structurelles **`A1`** et **`A2`** sont explicitement reportées.

---

## E1 — `A24` + `A25` (persistance du matériel prêté, `visibilitychange` et `QuotaExceededError`)

- **Causes exactes** :
  - `A24` (`src/hooks/useGameSession.ts:152-153`, `src/utils/savegame.ts:10-25`) : `lentCodesRef` et `lentArmorCodesRef` n'étaient conservés qu'en mémoire dans des `useRef`. Au rechargement d'une partie sauvegardée, ces deux listes retombaient à `[]`, si bien que `survivingKitsOf` et `survivingArmorsOf` (`useGameSession.ts:432-433`) restituaient le matériel prêté par le contrat comme du matériel personnel.
  - `A25` (`src/hooks/useGameSession.ts:445-451`, `src/utils/savegame.ts:86-96`) : la sauvegarde immédiate n'écoutait que `pagehide` (pas `visibilitychange` → `hidden` sur PWA mobile), et `saveGame` avalait silencieusement `QuotaExceededError` sans avertir le joueur.
- **Preuve rouge préalable (avant correctif)** : `npx vitest run src/hooks/__tests__/useGameSessionSave.test.ts` → 3/3 échecs :
  1. Après sauvegarde `pagehide` puis rechargement et fin de mission, `survivingKits` valait `['TORCH_PURGER', 'BREACH_SAW']` au lieu de `['BREACH_SAW']` (`TORCH_PURGER` prêté compté comme personnel).
  2. `visibilitychange` → `hidden` ne déclenchait aucune écriture de `SAVE_KEY`.
  3. Un `localStorage.setItem` levant `QuotaExceededError` produisait `0` notification d'avertissement.
- **Commit de l'entrée** : `70920b2` (`fix(A24): persister les prêts en sauvegarde, flusher sur visibilitychange et signaler QuotaExceededError`).
- **Correctif implémenté** :
  - `src/utils/savegame.ts` : passage de `SAVE_VERSION` à `3` (`LEGACY_SAVE_VERSION = 2` conservé), ajout de `lentCodes` et `lentArmorCodes` normalisés dans l'enveloppe `SaveEnvelope`, ajout de `parseSavedSession` / `loadSavedSession` migrant les sauvegardes v2 sans perte (repli `[]` si absents), et retour structuré `SaveGameResult` (`{ ok: true } | { ok: false; reason: 'quota' | 'unavailable' }`) via `isQuotaExceededError`.
  - `src/hooks/useGame.ts` et `src/hooks/useGameSession.ts` : chargement via `loadSavedSession()`, restauration dans `lentCodesRef` / `lentArmorCodesRef`, flush sur `pagehide` et `visibilitychange` (`document.visibilityState === 'hidden'`), et notification `warning` dédupliquée (`quotaWarnedRef`) sur `reason === 'quota'`.
- **Ce qui est vérifié et comment** :
  - `npx vitest run src/utils/__tests__/savegame.test.ts src/hooks/__tests__/useGameSessionSave.test.ts src/hooks/__tests__/useGameSessionDeployment.test.ts` (11/11 verts) + suite complète (86 fichiers, 668 tests verts), `npm run lint`, `npm run build`.

---

## E2 — `A26` (suppression des 4 `window.confirm` natifs)

- **Causes exactes** : 4 appels bloquants à `window.confirm(...)` subsistaient :
  - `src/pages/admin/MapEditorPage.tsx:223` (suppression d'une carte `dev_maps`),
  - `src/pages/admin/MapEditorPage.tsx:914` (suppression d'un tronçon `dev_segments`),
  - `src/hooks/useGameSession.ts:559` (abandon de mission en cours),
  - `src/main.tsx:18` (récent rechargement sur `vite:preloadError` hors arbre React).
- **Preuve rouge préalable (avant correctif)** : `npx vitest run src/hooks/__tests__/abandonAndConfirm.test.ts` → 2/2 échecs :
  1. L'inventaire statique des fichiers `src/` (hors `__tests__`) remontait `src/hooks/useGameSession.ts`, `src/main.tsx`, `src/pages/admin/MapEditorPage.tsx`.
  2. `abandonMission()` appelait `window.confirm` au lieu d'exposer l'état de confirmation (`abandonConfirmOpen === undefined`).
- **Commit de l'entrée** : `2096b43` (`fix(A26): remplacer les 4 window.confirm natifs par ConfirmDialog`).
- **Correctif implémenté** :
  - `src/components/ConfirmDialog.tsx` : primitive réutilisable construite sur `ModalDialog` (`presentation="dialog"`, piège à focus, Échap, portail `document.body`, focus initial sur le bouton d'annulation).
  - `src/pwa/preloadErrorBus.ts` et `src/components/PreloadErrorDialog.tsx` : bus minimal sans dépendance vers l'arbre applicatif ; `src/main.tsx` attache l'écouteur `vite:preloadError` avant le montage et rend `<PreloadErrorDialog />` à la racine aux côtés de `<AppErrorBoundary>`.
  - `src/hooks/useGameSession.ts`, `src/hooks/useGame.ts`, `src/router/AppLayouts.tsx` : `abandonMission()` ouvre `ConfirmDialog` (qui suspend le sablier via `halted` et bloque les raccourcis clavier), « Continuer la mission » annule, « Abandonner » exécute `ABANDON_MISSION` et `clearSavedGame()`.
  - `src/pages/admin/MapEditorPage.tsx` : `MapEditor` et `SegmentEditor` pilotent chacun un `<ConfirmDialog>` dédié.
- **Ce qui est vérifié et comment** :
  - `npx vitest run src/hooks/__tests__/abandonAndConfirm.test.ts src/components/__tests__/ConfirmDialog.test.ts src/hooks/__tests__/useGameSessionSave.test.ts src/router/__tests__/routingAndLayouts.test.ts` (14/14 verts) : vérification de l'absence de `window.confirm`/`confirm(` dans `src/`, ouverture, annulation sans effet, et exécution à la confirmation sur `ConfirmDialog`, `PreloadErrorDialog`, `useGameSession` et `MapEditorPage` (carte + tronçon).
  - Suite complète : 88 fichiers, 673 tests verts, `npm run lint`, `npm run build`.

---

## E3 — `A20` + `A19` (Content-Security-Policy côté serveur et isolation auteur `dev_*`)

- **Causes exactes** :
  - `A20` (`/home/admini/bin/caddy-sync:110-131`, `docs/backend-pocketbase.md`) : aucune `Content-Security-Policy` n'était émise par Caddy en dev (`/spacehulk/`) ni documentée pour la production (`/`).
  - `A19` (`server/pb_migrations/1765065600_admin_role.js:52-53`) : pour `dev_maps`, `dev_segments`, `dev_sim_reports`, `updateRule` ne vérifiait pas `author = @request.auth.id` (seulement `@request.body.author`) et `deleteRule` valait `ADMIN_RULE`, permettant à tout admin de modifier, s'approprier ou supprimer les enregistrements d'un autre admin.
- **Preuve rouge préalable (avant correctif)** :
  - `npx vitest run src/pwa/__tests__/cspPolicy.test.ts` → 2/3 échecs (`Content-Security-Policy` absente de `~/bin/caddy-sync --dry-run` et de `docs/backend-pocketbase.md`).
  - `python3 -I server/tests/admin_api_test.py` contre `server/bin/pocketbase-0.40.6` éphémère → **15 échecs** : un 2e admin modifiait, volait le champ `author` et supprimait les enregistrements de l'admin 1 dans chacune des 3 collections (`dev_maps`, `dev_segments`, `dev_sim_reports`).
- **Commit de l'entrée** : `6d01656` (`test(A20): durcir les règles dev_* par auteur (A19) et ajouter la CSP Caddy (A20)`), complété hors dépôt par `/home/admini/bin/caddy-sync`.
- **Politique CSP retenue et justification** :
  ```text
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; worker-src 'self' blob:; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'
  ```
  - `default-src 'self'`, `font-src 'self'`, `manifest-src 'self'` : ressources servies depuis l'origine courante (`/spacehulk/` ou `/`).
  - `script-src 'self'` : modules Vite + `importScripts` du Service Worker Workbox sans script inline ni `eval`.
  - `style-src 'self' 'unsafe-inline'` : feuilles CSS Vite / `fonts.css` et attributs `style={{ ... }}` React (jauges admin, animations, verrouillage scroll `ModalDialog`).
  - `img-src 'self' data: blob:` : sprites statiques, aperçus SVG `data:image/svg+xml` (`EncyclopediaSprite`, `CosmeticDetailModal`) et rastérisation Canvas via `URL.createObjectURL(Blob)` (`sprites.ts`).
  - `worker-src 'self' blob:` : Service Worker (`sw.js`), Web Workers de simulation (`simWorker-*.js`) et détection AudioWorklet (`standardized-audio-context` / `Tone.js`).
  - `connect-src 'self'` : PocketBase sur la même origine (`/spacehulk-pb` en dev tailnet, `/api/*` en prod Caddy) et `fetch('sprites/salvager.svg')`.
  - `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'` : blocage des plugins, détournements `<base>` et clics déguisés en `<iframe>`.
  - En production (`docs/backend-pocketbase.md`), l'en-tête exclut `@frontend not path /api/* /_/*` afin de ne pas casser le tableau de bord PocketBase `/_/`.
- **Isolation `dev_*` (`A19`)** : migration `server/pb_migrations/1765324800_dev_collections_author_rules.js` imposant `author = @request.auth.id` dans `updateRule` et `deleteRule` pour `dev_maps`, `dev_segments`, `dev_sim_reports` (avec rollback `down` propre).
- **Ce qui est vérifié et comment** :
  - `~/bin/caddy-sync --check` : `~/caddy/Caddyfile` généré et validé par `~/.local/bin/caddy validate` (sans redémarrer le service).
  - `npx vitest run src/pwa/__tests__/cspPolicy.test.ts` (3/3 verts) + `dist/index.html` sans `<script>` inline.
  - `python3 -I server/tests/admin_api_test.py` (`Contrôle d'accès admin : tout est conforme.`) et `python3 -I server/tests/economy_api_test.py` (`ÉCHECS: 0`) sur deux instances PocketBase éphémères isolées.
  - **Limite de vérification CSP** : aucun navigateur ni Playwright n'a été lancé pour vérifier le chargement réel derrière Caddy ; le comportement runtime navigateur reste à contrôler selon la procédure ci-dessous.
- **Procédure de vérification manuelle de la CSP derrière Caddy** :
  1. Déployer / recharger Caddy (`~/bin/caddy-sync` en dev tailnet ou Caddyfile prod sur la VM).
  2. Vérifier l'en-tête HTTP : `curl -I https://<hote>/spacehulk/` (ou `https://<domaine>/`) doit renvoyer `Content-Security-Policy` et `/_/` ne doit pas le recevoir en prod.
  3. Ouvrir le jeu dans Chrome/Firefox avec DevTools (onglet Console + Réseau) et vérifier 0 erreur `Refused to ... because it violates the following Content Security Policy directive` lors des 4 parcours :
     - enregistrement du Service Worker (`Paramètres` → statut Service Worker),
     - affichage d'une partie sur `/jeu` (sprites ferrailleurs/sporulés rastérisés depuis `blob:` dans `sprites.ts`) et activation audio (`Tone.js`),
     - ouverture de `/encyclopedie` (images `data:image/svg+xml`),
     - lancement d'un lot dans `/admin/simulation` (Web Worker `simWorker-*.js`).

---

## E4 — `A15` (découpage des pages joueurs en `React.lazy`)

- **Cause exacte** : `src/router/routeObjects.ts:3-13` importait statiquement toutes les pages joueurs (`HomePage`, `CampPage`, `MissionsPage`, `ShopPage`, `SquadPage`, `CodexPage`, `EncyclopediaPage`, `TimelinePage`, `SettingsPage`, `LogPage`), gonflant le chunk d'entrée à **813,77 kB** (`230,49 kB` gzip).
- **Preuve rouge préalable (avant correctif)** : `npx vitest run src/router/__tests__/routingAndLayouts.test.ts` → échec sur le test de découpage (imports statiques détectés dans `routeObjects.ts`).
- **Commit de l'entrée** : `12a9c83` (`feat(A15): découper les pages joueurs en React.lazy avec repli Suspense`).
- **Correctif implémenté** :
  - `src/router/RouteLoadingFallback.tsx` : repli discret accessible (`role="status"`, `aria-live="polite"`, `data-route-fallback="true"`, `"Chargement du secteur…"`).
  - `src/router/routeObjects.ts` : conversion des 9 pages joueurs nommées + `LogPage` en `React.lazy(...)`, toutes encapsulées avec les pages admin dans `<Suspense fallback={<RouteLoadingFallback />}>` (seule `NotFoundPage`, 1,1 Ko, reste statique).
  - Adaptation des tests de routes (`routingAndLayouts.test.ts`, `interactivePages.test.ts`, `encyclopediaPage.test.ts`, `timelinePage.test.ts`) avec `renderToReadableStream` + `stream.allReady` puis `renderToStaticMarkup`, plus un test dédié vérifiant le rendu du repli `Suspense` avant résolution du chunk.
- **Mesure de bundle avant / après (`vite build`)** :
  - **Chunk initial (`dist/assets/index-*.js`)** : **813,77 kB** (`230,49 kB` gzip) → **650,60 kB** (`189,52 kB` gzip), soit **−163,17 kB brut (−20,05 %)** et **−40,97 kB gzip**.
  - **Nombre de chunks JS (`dist/assets/*.js`)** : **14 → 27 chunks** (+13 chunks : `HomePage`, `CampPage`, `MissionsPage`, `ShopPage`, `SquadPage`, `EncyclopediaPage`, `TimelinePage`, `CodexPage`, `SettingsPage`, `LogPage`, `EncyclopediaSprite`, `UnlockTimelineRail`, `WeaponDetailModal`).
  - **Précache PWA (`dist/sw.js`)** : 20 entrées (`1 325,67 KiB`) → 33 entrées (`1 332,73 KiB`) ; les chunks joueurs sont précachés hors ligne tandis que `admin-*.js` et `simWorker-*.js` restent exclus.
- **Ce qui est vérifié et comment** : 33/33 tests sur les 5 fichiers de routage/pages verts (`routingAndLayouts.test.ts`, `adminAccess.test.ts`, `interactivePages.test.ts`, `encyclopediaPage.test.ts`, `timelinePage.test.ts`), `npm run lint`, `npm run build`.

---

## E5 — `A29` + `A30` + `A5` (scripts, ESLint migrations et code mort)

- **Causes exactes** :
  - `A29` (`scripts/lib.sh:65,80-81`, `scripts/dev.sh:7,62`, `scripts/prod.sh:10,37`) : `--superuser-password` permettait de passer le mot de passe en CLI (visible dans `ps`) ; `prod.sh --help` (`sed -n '2,27p'`) affichait `set -euo pipefail` et `ROOT=...` ; `dev.sh` affichait `/terra-nullius/` en dur.
  - `A30` (`eslint.config.js:16`) : `server/pb_migrations` était ignoré par ESLint.
  - `A5` (`src/game/types.ts:2` ↔ `src/game/shotFx.ts:1-3`, `src/game/pathfinding.ts:382`, `src/styles/controls.css:2-98`) : cycle strictement `import type` sur `ShotFxSpec`, fonction morte `bfsPath` (utilisée uniquement dans 2 tests), règles CSS héritées `.tac-btn*` inutilisées.
- **Preuve rouge préalable (avant correctif)** : `npx vitest run src/game/__tests__/toolingHygiene.test.ts` → 3/3 échecs (`--superuser-password` accepté dans `lib.sh`, `'server/pb_migrations'` ignoré dans `eslint.config.js`, `from './shotFx'` présent dans `types.ts`).
- **Commit de l'entrée** : `2e24be6` (`chore(A29): retirer --superuser-password (A29), linter pb_migrations (A30) et purger code mort (A5)`).
- **Correctif implémenté** :
  - `scripts/lib.sh`, `scripts/dev.sh`, `scripts/prod.sh`, `docs/backend-pocketbase.md` : suppression de `--superuser-password` avec rejet explicite sans réafficher l'argument ; variables `SUPERUSER_EMAIL`/`SUPERUSER_PASSWORD` ou saisie masquée ; correction de `prod.sh --help` (`2,23p`) et affichage de `${VITE_APP_BASE:-/terra-nullius/}` dans `dev.sh`.
  - `eslint.config.js` : retrait de `'server/pb_migrations'` des exclusions et ajout d'un bloc ESLint dédié à `server/pb_migrations/*.js` (globaux PocketBase déclarés).
  - `src/game/types.ts` & `src/game/shotFx.ts` : déplacement de `ShotKind`, `ShotImpact`, `ShotFxProfile`, `ShotFxSpec` vers `types.ts` avec ré-export depuis `shotFx.ts` (suppression du cycle).
  - `src/game/pathfinding.ts` & `src/styles/controls.css` : suppression de `bfsPath` (tests `pathfinding.test.ts` et `wideDoors.test.ts` basculés sur `computeEnemyReach`/`getStepNeighbors`) et des règles `.tac-btn*` (en conservant `@keyframes pulseWarn` utilisé par `.sh-btn--warn`), réduisant `index-*.css` de `114,84 kB` à `112,99 kB`.
- **Ce qui est vérifié et comment** : `bash -n scripts/*.sh`, `npx eslint server/pb_migrations/*.js`, `npm run lint`, `npm test` (90 fichiers, 680 tests verts), `npm run build`.

---

## Écarts, constats repérés hors périmètre et reste à faire

1. **`A1` et `A2` explicitement reportés** :
   - `A1` : migration des 14 consommateurs de `useGame()` vers les contextes granulaires, isolation du sablier 1 Hz via `useSyncExternalStore`, et filtrage des ticks dans l'autosave.
   - `A2` : déplacement du stock local d'armures vers `src/storage/`, scission de `usePreferencesContext` et découpage de `SquadPage` / `useServerEconomy`.
2. **Repéré hors périmètre (non modifié)** :
   - `DuelPage` au build (`vite.config.ts:58-73`) : `dist/assets/DuelPage-*.js` (24,68 kB) n'est pas préfixé `admin-` comme les 3 autres pages admin et reste donc inclus dans le précache SW (`dist/sw.js`) parce qu'il entraîne des modules hors `src/pages/admin/` (`useDuelRunner.ts` / `duel.ts`).
3. **Reliquats des constats partiellement traités en Vague 2** :
   - `A19` : ajout d'une règle de rate-limit dédiée sur `/api/admin/` et les collections `dev_*`.
   - `A20` : vérification navigateur réelle de la CSP derrière Caddy + épinglage des empreintes SHA-256 PocketBase `0.40.6` dans `server/pocketbase.sh`.
   - `A25` : alerte `replayMission` sur mission classique retirée, remontée `QuotaExceededError` sur les autres modules `src/storage/*`, rollback `down` de `1765238400_admin_credits.js`, horodatage LWW client `m3`.
   - `A29` : alignement de `scripts/grant-admin.sh` (`dev-superuser.env`) et redirection `> >(sed ...)` dans `scripts/dev.sh`.
   - `A30` : élargissement du filtre de branches `.github/workflows/ci.yml:5` et montée de versions majeures outillage.
4. **Autres constats ouverts de l'audit (Vague 2 restante / Vague 3)** : `A4`, `A8`, `A9`, `A10`, `A13`, `A16`, `A21`, `A27`.
