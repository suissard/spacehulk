# Audit technique v2 — Terra Nullius (2026-12-01, après remédiation B1–B6 / M1–M11)

> Contre-audit réalisé sur `main` @ `e2f5e84`. Il ne répète pas `audit.md` : il vérifie ce qui a réellement changé, signale les **régressions et angles morts introduits ou laissés par la remédiation**, et repriorise le backlog.

## 1. Verdict

1. **L'état est sain et nettement meilleur qu'au premier audit.** Lint, `tsc -b`, 326 tests Vitest (40 fichiers, 2,8 s) et build passent ; `npm audit --omit=dev` : 0 vulnérabilité ; CI GitHub Actions en place avec test d'intégration PocketBase éphémère. Les failles bloquantes (sauvegardes, `legacy-import`, sync inter-comptes, `trustedProxy`, `Tab`) sont réellement corrigées dans le code.
2. **Aucun bloquant nouveau.** Trois problèmes **majeurs** apparaissent, tous côté client : un bug de jeu visible (sélecteur de portes refermé chaque seconde avec le sablier), une récompense de mission qui reste en file sans relance programmée, et un découpage de contexte (M6) qui ne produit pas encore son bénéfice de performance.
3. **Le backlog mineur `m1`–`m5` n'a pas été touché** (vérifié ligne par ligne, §4). Il reste petit et sans risque : 2 à 3 h de travail au total.
4. **Le plus gros levier restant est l'industrialisation** : pas de déploiement automatisé du front, pas de CSP, pas de test E2E, dépendances d'outillage avec 1 à 2 versions majeures de retard.

## 2. Mesures (état actuel)

| Indicateur | Valeur | Commentaire |
|---|---|---|
| `npm run lint` / `tsc -b` | 0 erreur / 0 erreur | ✅ |
| Vitest | 326 tests, 40 fichiers, 2,8 s | env. `node` uniquement, pas de DOM |
| Bundle JS principal | **530 Ko** (153 Ko gzip) | avertissement Vite > 500 Ko, aucun `React.lazy` |
| Vendors | react 260 Ko, tone 341 Ko (chargé à la demande ✅), pocketbase 40 Ko | |
| Précache PWA | 19 entrées, **1 061 Kio** | était 1 720 Kio (−38 %) ✅ |
| LOC `src/` hors tests | 32 481 | plus gros fichiers : `engine.ts` 1 148, `drawBoard.ts` 1 087, `sprites.ts` 1 032 |
| Hooks d'état | `useGameSession` 632, `useServerEconomy` 782, `useUiOverlayContext` 439 | |
| Dépendances obsolètes (majeures) | vite 6→8, vitest 3→5, typescript 5.8→7, eslint 9→10, `eslint-plugin-react-hooks` 5→7 | outillage uniquement |
| Avertissement build | `fonts/fonts.css doesn't exist at build time` | toujours présent (m5) |

## 3. Nouveaux constats

### Majeur

#### [x] N1. Le sélecteur de portes se referme toutes les secondes quand le sablier est actif [Jeu / UX]
- **Constat** : `src/hooks/useGameSession.ts:419-421` exécute `setDoorPickerChoices(null)` à chaque changement de `store.game`. Or `TICK_TIMER` (`src/game/engine.ts:968-979`) renvoie un nouvel objet `{ ...state, timeLeft }` toutes les secondes (`useGameSession.ts:389-396`), et le sélecteur de portes ne met pas le jeu en pause (`halted`, `useGameSession.ts:167-171`).
- **Impact concret** : en mission chronométrée, un Ferrailleur adjacent à plusieurs sas ouvre le sélecteur, qui disparaît en moins d'une seconde. Le joueur ne peut quasiment pas choisir son sas, et la touche dédiée paraît cassée.
- **Correctif proposé** : ne fermer le sélecteur que sur un changement pertinent (`store.game.salvagers`, `store.game.doors`, `store.game.selectedId`, `store.game.phase`), pas sur la référence de l'état complet. Ajouter un test sur `TICK_TIMER` avec le sélecteur ouvert.
- **Effort** : XS (15 min) · **Risque** : nul.
- **Statut** : traité — `isDoorPickerInvalidated` (`src/hooks/gameStore.ts`) ne ferme le sélecteur que si Ferrailleurs, sas, sélection, phase, placement, réaction, fin de partie ou mission changent ; 3 tests dans `gameStore.test.ts`.

#### [x] N2. Victoire « trop rapide » (`RUN_TOO_FAST`) mise en file sans aucune relance programmée [Économie / UX]
- **Constat** : sur `422 RUN_TOO_FAST`, `completeMission` met la victoire dans `pendingCompletions` (`useServerEconomy.ts:594-604`) et affiche « patientez encore N s ». Mais `flushPendingCompletions` n'est appelé que depuis `refresh()` (`useServerEconomy.ts:429`), lui-même déclenché seulement par `online`, `visibilitychange` ou un changement de compte (`useServerEconomy.ts:718-744`). Le `remainingMs` renvoyé par le serveur n'est jamais utilisé côté client.
- **Impact concret** : un joueur rapide qui reste sur l'onglet ne reçoit jamais sa récompense tant qu'il ne change pas d'onglet ou ne recharge pas la page. Il peut aussi lancer une autre mission entre-temps et croire la récompense perdue. Le message promet une validation automatique qui n'arrive pas.
- **Correctif proposé** : exposer `remainingMs` dans `EconomyError` et programmer `setTimeout(flushPendingCompletions, remainingMs + 500)` dans le contrôleur (avec annulation au changement d'utilisateur). Déclencher aussi un `flush` à la fermeture de l'écran de fin. Ajouter un test du contrôleur avec une horloge simulée.
- **Effort** : S · **Risque** : faible.
- **Statut** : traité. **Défaut aggravant découvert pendant la correction** : le run restait `active`, donc démarrer la mission suivante l'abandonnait et la victoire en file tombait en `409`. Correctif serveur : nouveau statut `pending` (migration `1764806400_mission_runs_pending.js`) avec résultat figé, ignoré par `/missions/start`. Client : `retryAfterMs` dans `EconomyError`, relance programmée dans le contrôleur (annulée au changement de compte et au démontage). Couvert par 4 tests Vitest et 5 assertions dans `economy_api_test.py` (PocketBase réel).

#### [ ] N3. Le découpage en 4 contextes (M6) est neutralisé par la façade `useGame()` [Performance / Architecture]
- **Constat** : `src/hooks/useGame.ts:209-319` agrège les 4 contextes dans un `useMemo` dépendant de `[ui, prefs, eco, gameState, gameDispatch]`. 14 composants l'utilisent encore, dont **tous les composants de la partie** (`Board`, `Hud`, `MobileControls`, `SquadBar`, `TacticalPrompts`, `SalvagerLocatorOverlay`, `EndDialog`). Chaque `TICK_TIMER` (1 Hz) et chaque événement visuel recrée `gameState`, donc la façade, donc re-rend tout l'arbre de jeu, comme avant le découpage.
- **Effet de bord** : l'autosave (`useGameSession.ts:375-379`, debounce 400 ms) sérialise **tout le `GameState`, journal compris**, dans `localStorage` à chaque seconde du sablier.
- **Impact concret** : le gain annoncé par M6 n'existe pas en jeu. Sur mobile d'entrée de gamme : travail React et écritures synchrones sur le thread principal en continu pendant le tour Ferrailleurs.
- **Correctif proposé** : (1) migrer les 14 consommateurs vers les hooks granulaires (`useGameDispatch` ne change jamais, `usePreferences`, etc.) puis marquer `useGame()` `@deprecated` et l'interdire par règle ESLint (`no-restricted-imports`) ; (2) sortir `timeLeft` dans un petit store dédié (`useSyncExternalStore`) lu uniquement par le composant sablier du HUD ; (3) ne pas déclencher l'autosave pour `TICK_TIMER` (ou espacer à 5 s).
- **Effort** : M · **Risque** : faible (refactor mécanique, tests de contexte existants).

### Moyen

#### [ ] N4. Pas de découpage du code par route (530 Ko de JS au premier chargement)
- **Constat** : aucun `React.lazy`/`Suspense` dans `src/`. Codex, Boutique, Escouade/Peinture (810 LOC), Missions (742 LOC), Journal et Paramètres sont dans le chunk d'entrée. Cette action P3 de `audit.md` §4 n'a pas été faite.
- **Correctif** : `lazy()` pour les pages hors `/` et `/jeu`, préchargement au survol des liens du menu. Gain attendu : environ −150 à −200 Ko sur le chunk d'entrée.
- **Effort** : S · **Risque** : faible (le SW précache déjà les chunks).

#### [ ] N5. Aucune Content-Security-Policy, alors que le jeton d'auth est dans `localStorage`
- **Constat** : `index.html` ne déclare aucune CSP. Le SDK PocketBase stocke le jeton dans `localStorage` (comportement par défaut, `src/net/pocketbase.ts`). Aucun point d'injection XSS n'a été trouvé (`dangerouslySetInnerHTML`, `innerHTML`, `eval` : 0 occurrence). La CSP reste la seule défense en profondeur.
- **Correctif** : `<meta http-equiv="Content-Security-Policy">` avec `default-src 'self'; script-src 'self'; connect-src 'self' <origine PocketBase>; img-src 'self' data: blob:; worker-src 'self'; style-src 'self' 'unsafe-inline'`. Ajouter les en-têtes équivalents sur l'hébergeur si possible.
- **Effort** : S · **Risque** : moyen (tester que Tone.js, le Canvas `blob:` et le SW fonctionnent toujours).

#### [x] N6. Déploiement du front manuel, avec un risque de livrer `VITE_PB_URL=127.0.0.1`
- **Constat** : la CI construit le front mais ne le publie pas. `.env.local` (ignoré par Git) contient `VITE_PB_URL=http://127.0.0.1:8091`, et Vite l'injecte dans **tout** `vite build` lancé localement, y compris le `dist/` déployé à la main. Aucun garde-fou.
- **Impact concret** : un déploiement depuis le poste de dev livre un jeu dont les comptes et l'économie visent `localhost` chez chaque joueur. L'économie passe en mode « hors ligne » sans erreur explicite.
- **Correctif** : job de déploiement (GitHub Pages ou rsync) avec variables de prod (`VITE_PB_URL`, `VITE_APP_BASE`, `GIT_SHA`), plus un garde-fou dans `vite.config.ts` qui fait échouer le build `mode === 'production'` si `VITE_PB_URL` vise `localhost`/`127.0.0.1` (sauf `ALLOW_LOCAL_PB=1`).
- **Effort** : S · **Risque** : nul.
- **Statut** : adapté à l'hébergement actuel **100 % local** (front + PocketBase sur la même machine). `npm run build` accepte l'URL locale ; le garde-fou (`src/net/pbUrlGuard.ts`) ne s'active que via `npm run build:public` (`REQUIRE_PUBLIC_PB=1`) pour une future mise en ligne. `vite.config.ts` lit désormais l'environnement via `loadEnv` (corrige le denylist du SW qui ignorait `.env.local`) et `server/pocketbase.sh` autorise `npm run preview` (port 4173) en CORS. Le job de déploiement est sans objet tant que l'hébergement reste local.

### Mineur

#### [x] N7. Le plafond horaire (429) détruit le jeton, à l'inverse de `RUN_TOO_FAST`
- `server/pb_hooks/economy.pb.js:138-148` : `reject(429, …)` passe le run en `rejected`. Le 13ᵉ joueur légitime de l'heure perd définitivement sa victoire, alors que la même situation « trop tôt » est traitée de façon non destructive. **Correctif** : réponse 429 non destructive avec `retryAfterMs` (le jeton expire de lui-même au bout de 3 h), et la même mise en file côté client que pour N2.
- **Statut** : traité avec N2 (`429 HOURLY_LIMIT`, `retryAfterMs` calculé sur la plus ancienne victoire de la fenêtre glissante).

#### [ ] N8. Autosave seulement sur `pagehide`
- `useGameSession.ts:380-386`. Sur iOS/Android, une PWA mise en arrière-plan puis tuée ne déclenche pas toujours `pagehide`. **Correctif** : vider aussi la sauvegarde sur `visibilitychange` → `hidden`.

#### [ ] N9. Somme de contrôle PocketBase non épinglée
- `server/pocketbase.sh:40-42` télécharge `checksums.txt` depuis la même release que le binaire. Le contrôle protège contre la corruption, pas contre une release compromise. **Correctif** : épingler les SHA-256 attendus (amd64/arm64) dans le script, à côté de `PB_VERSION`.

#### [ ] N10. Filet de tests sans DOM ni E2E
- `vite.config.ts:141-144` : `environment: 'node'`, `include: src/**/*.test.ts`. Aucun test d'interaction réelle (clic, clavier, focus), aucun parcours E2E. N1 et N3 sont justement des bugs d'intégration invisibles pour ce filet. **Correctif** : 4 à 5 parcours Playwright (tutoriel I gagné, achat boutique, ouverture de portes multiples, reprise de partie, connexion/déconnexion) lancés en CI contre le PocketBase éphémère existant.

#### [ ] N11. Outillage en retard de 1 à 2 versions majeures
- Vite 6, Vitest 3, TypeScript 5.8, ESLint 9, `eslint-plugin-react-hooks` 5. Aucune faille, mais l'écart grandit. `react-hooks` v7 apporte des règles (refs lues pendant le rendu, `setState` dans les effets) qui auraient signalé N1. **Correctif** : montée groupée dans une branche dédiée, une dépendance par commit.

## 4. Backlog hérité de `audit.md` : statut vérifié

| Item | Statut | Preuve |
|---|---|---|
| m1. Idempotence inter-routes | ❌ ouvert | `server.cjs:109-120` filtre toujours sans `reason` |
| m2. Snapshot hors transaction, `logAuthId` | ❌ ouvert | `economy.pb.js:177, 222, 275, 327` ; aucun `logAuthId` dans les migrations/hooks |
| m3. LWW horloge client, `stableEqual` | ❌ ouvert | `useCloudSync.ts:187` `updatedAt: Date.now()` |
| m4. Code mort (`bfsPath`, `.tac-btn`, focus trap dupliqué) | ❌ ouvert | `pathfinding.ts:354`, `controls.css:2` |
| m5. `window.confirm`, copie obsolète, `fonts.css` | ❌ ouvert | `useGameSession.ts:488`, `AccountSection.tsx:111`, avertissement de build |

Note sur m4 : les 7 drapeaux `show*` ont été déplacés dans `useUiOverlayContext.ts` sans être fusionnés. Ils sont toujours exposés un par un par la façade `useGame()`.

## 5. Plan priorisé

| Priorité | Action | Valeur | Effort |
|---|---|---|---|
| **P1** | N1 sélecteur de portes + test | Bug de jeu visible | XS |
| **P1** | N2 relance programmée `RUN_TOO_FAST` + N7 plafond horaire non destructif | Récompenses légitimes perdues | S |
| **P1** | N6 garde-fou `VITE_PB_URL` (opt-in, hébergement local actuel) | Évite une prod cassée silencieusement le jour d'une mise en ligne | S |
| **P2** | N3 migration des 14 consommateurs de `useGame()`, sablier isolé, autosave hors tick | Fluidité mobile, finalise M6 | M |
| **P2** | N4 `React.lazy` par route | −30 % de JS initial | S |
| **P2** | N5 CSP | Défense en profondeur du jeton | S |
| **P3** | m1–m5 (lot unique) | Hygiène, finitions | S |
| **P3** | N10 Playwright (5 parcours) | Filet d'intégration | M |
| **P3** | N8, N9, N11 | Robustesse, chaîne d'approvisionnement | S |

## 6. Quick wins (< 1 h chacun)

1. **N1** : remplacer la dépendance `[store.game]` de `useGameSession.ts:419-421` par les champs pertinents → **15 min**.
2. **N6** : garde-fou `localhost` dans `vite.config.ts` → **15 min**.
3. **m5** : `window.confirm` → `ModalDialog` existant, corriger la copie d'`AccountSection.tsx:111` → **30 min**.
4. **N8** : flush sur `visibilitychange` → **10 min**.
5. **m1** : préfixer la clé d'idempotence par route dans `previousResult` → **15 min**.
6. **m2** : `snapshot(txApp, …)` dans la transaction + `logAuthId` dans `config.pb.js` → **20 min**.
7. **m4** : supprimer `bfsPath` et `.tac-btn*` → **10 min**.
8. **N9** : épingler les SHA-256 PocketBase → **10 min**.

## 7. À ne pas faire

- **Ne pas introduire de bibliothèque d'état (Redux, Zustand, Jotai) pour corriger N3** : les contextes existent déjà. Il suffit de les consommer directement et d'isoler le sablier avec `useSyncExternalStore`.
- **Ne pas mettre le sélecteur de portes en pause du jeu pour masquer N1** : cela change la règle du sablier (temps gelé pendant un choix), ce qui est une décision de game design, pas un correctif.
- **Ne pas passer le jeton d'auth en cookie `httpOnly` pour l'instant** : PocketBase ne le gère pas nativement côté SDK, et la CSP (N5) apporte l'essentiel du gain pour un coût minime.
- **Ne pas monter toutes les dépendances majeures d'un coup (N11)** : Vite 8 et Vitest 5 changent la configuration. Un commit par outil, CI verte entre chaque.
