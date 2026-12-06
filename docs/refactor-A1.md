# Plan de conception — Refactor A1 (`useGame`, sablier et autosave)

Date : 2026-12-06  
Branche : `refactor/A1-useGame` (base `main` = `2bbaea1`)  
Référence audit : [`docs/audit-code-2026-12-05.md`](audit-code-2026-12-05.md) — constat **A1** *(reliquat `N3`)*

---

## 1. Vérification des contextes granulaires existants

Les contextes granulaires existent déjà dans `src/hooks/` et sont ré-exportés par [`src/hooks/useGame.ts`](../src/hooks/useGame.ts#L48). **Correction de la liste citée dans la consigne** (les noms réels des hooks n'ont pas le suffixe `Context`) :

| Hook réel | Fichier source | Rôle |
|---|---|---|
| `useGameState()` | [`src/hooks/useGameSession.ts`](../src/hooks/useGameSession.ts#L745) | État tactique courant (`state`, `visuals`, `squadEditorMission`, `salvagerVariantKeys`, `showEndModal`, `canReopenEndModal`, `abandonConfirmOpen`, `halted`, `canUndo`, `skippingAi`, `doorPickerChoices`) |
| `useGameDispatch()` | [`src/hooks/useGameSession.ts`](../src/hooks/useGameSession.ts#L753) | Actions et transitions de partie (`dispatch`, `undo`, `skipAiTurn`, `requestEndTurn`, `requestToggleDoor`, `openDoorPicker`, `closeDoorPicker`, `selectDoorFromPicker`, `abandonMission`, `confirmAbandonMission`, `cancelAbandonMission`, `startSelectedMission`, `replayMission`, `startTutorialMission`, `startNextTutorialMission`, `startNextProceduralMission`) |
| `useEconomy()` *(et non `useEconomyContext`)* | [`src/hooks/useEconomyContext.ts`](../src/hooks/useEconomyContext.ts#L559) | Économie, boutique, dotations, armures, récompenses (`economy`, `economyMode`, `shopProgression`, `economyBusy`, `victoryRewardNote`, `purchasedLoadouts`, `lastVictoryReward`, `unlockedLoadouts`, `newlyUnlockedLoadouts`, `kitStock`, `kitsEnforced`, `armorStock`, `armorsEnforced`, `buyShopItem`, `openBooster`, `buyKit`, `buyArmor`, …) |
| `usePreferences()` *(et non `usePreferencesContext`)* | [`src/hooks/usePreferencesContext.ts`](../src/hooks/usePreferencesContext.ts#L368) | Préférences UI/audio, progression, escouade, peinture, individus, synchro cloud (`audioEnabled`, `toggleAudio`, `aiSpeed`, `cycleAiSpeed`, `timerEnabled`, `setTimerEnabled`, `timerSeconds`, `setTimerSeconds`, `cleanModePref`, `setCleanModePref`, `progression`, `paintConfig`, `squadLoadouts`, `squadArmors`, `individualsState`, `setIndividualsState`, `rotateIndividualsPool`, `assignIndividualToSlot`, `applyPaintConfig`, `applySquadEditorConfig`, `equipConsortiumToSquad`, `equipWeaponFinishToSquad`, `playSounds`, `cloud`, …) |
| `useUiOverlay()` *(et non `useUiOverlayContext`)* | [`src/hooks/useUiOverlayContext.ts`](../src/hooks/useUiOverlayContext.ts#L425) | Routage d'écran, modales, onglets, pause, toasts, bannières, localisateur (`activeScreen`, `shopCategory`, `setShopCategory`, `missionsTab`, `setMissionsTab`, `missionsProcNumber`, `setMissionsProcNumber`, `missionsTutorialIdx`, `setMissionsTutorialIdx`, `toast`, `turnBanner`, `locatorPing`, `paused`, `togglePause`, `show*`, `notify`, `goHome`, `resumeGame`, `open*`, `close*`, `dismissEndModal`, `reopenEndModal`, `openMissionsFromEnd`, …) |

À ce socle s'ajoutera un hook dédié au sablier : **`useTurnTimer()`** (`src/hooks/useTurnTimer.ts`), abonné via `useSyncExternalStore` au store du chrono de la session.

---

## 2. Inventaire exact des 17 consommateurs de `useGame()`

Une recherche exhaustive (`grep -rn "useGame()" src/`) relève **17 appels applicatifs** (8 composants + 9 pages), plus la déclaration dans `src/hooks/useGame.ts:227` et le test `src/hooks/__tests__/useGameContexts.test.ts:50`.

### Tableau `fichier:ligne → contexte(s) nécessaire(s)`

| # | Fichier : ligne | Propriétés lues via `useGame()` | Contexte(s) granulaire(s) cible(s) |
|---|---|---|---|
| 1 | [`src/components/Board.tsx:59`](../src/components/Board.tsx#L40-L59) | `state`, `visuals`, `halted`, `salvagerVariantKeys`, `canReopenEndModal`, `doorPickerChoices` · `openDoorPicker`, `closeDoorPicker`, `selectDoorFromPicker`, `dispatch` · `paused`, `turnBanner`, `locatorPing`, `reopenEndModal`, `notify` · `paintConfig`, `cleanModePref` | `useGameState`, `useGameDispatch`, `useUiOverlay`, `usePreferences` |
| 2 | [`src/components/Hud.tsx:34`](../src/components/Hud.tsx#L16-L34) | `state` *(hors `timeLeft`, déplacé dans `TurnTimerBadge`)* · `dispatch`, `abandonMission` · `audioEnabled`, `toggleAudio`, `aiSpeed`, `cycleAiSpeed` · `goHome`, `openShop`, `openMissions`, `openPaint`, `openRules`, `openSettings`, `openLog`, `paused`, `togglePause` (+ `<TurnTimerBadge />` → `useTurnTimer`) | `useGameState`, `useGameDispatch`, `usePreferences`, `useUiOverlay` (+ `useTurnTimer` dans `TurnTimerBadge`) |
| 3 | [`src/components/MobileControls.tsx:65`](../src/components/MobileControls.tsx#L50-L65) | `state`, `canUndo`, `skippingAi`, `canReopenEndModal` · `dispatch`, `undo`, `skipAiTurn`, `requestEndTurn`, `requestToggleDoor` · `aiSpeed`, `cycleAiSpeed` · `reopenEndModal`, `openMissions` | `useGameState`, `useGameDispatch`, `usePreferences`, `useUiOverlay` |
| 4 | [`src/components/SquadBar.tsx:25`](../src/components/SquadBar.tsx#L24-L25) | `state` · `paintConfig` · `dispatch` · `pingSalvagerLocator` | `useGameState`, `usePreferences`, `useGameDispatch`, `useUiOverlay` |
| 5 | [`src/components/TacticalPrompts.tsx:23`](../src/components/TacticalPrompts.tsx#L15-L23) | `state`, `doorPickerChoices` · `turnBanner` · `dispatch`, `selectDoorFromPicker`, `closeDoorPicker` | `useGameState`, `useUiOverlay`, `useGameDispatch` |
| 6 | [`src/components/SalvagerLocatorOverlay.tsx:24`](../src/components/SalvagerLocatorOverlay.ts#L13-L24) | `state`, `showEndModal` · `locatorPing`, `showOnboarding`, `showMissions`, `showPaint`, `showRules`, `showSettings`, `showLog` | `useGameState`, `useUiOverlay` |
| 7 | [`src/components/EndDialog.tsx:27`](../src/components/EndDialog.tsx#L12-L28) | `state`, `showEndModal` · `replayMission`, `startNextTutorialMission`, `startNextProceduralMission` · `progression` *(déjà abonné à `usePreferences`)* · `purchasedLoadouts`, `lastVictoryReward`, `victoryRewardNote`, `newlyUnlockedLoadouts` · `dismissEndModal`, `openMissionsFromEnd`, `goHome` | `useGameState`, `useGameDispatch`, `usePreferences`, `useEconomy`, `useUiOverlay` |
| 8 | [`src/components/KitArmory.tsx:28`](../src/components/KitArmory.tsx#L26-L29) | `progression`, `purchasedLoadouts` *(déjà abonné à `useEconomy` et `usePreferences`)* | `usePreferences`, `useEconomy` |
| 9 | [`src/pages/HomePage.tsx:37`](../src/pages/HomePage.tsx#L25-L37) | `state` · `progression`, `timerEnabled`, `timerSeconds` · `shopProgression`, `economy`, `economyMode`, `unlockedLoadouts` · `startSelectedMission` · `resumeGame` | `useGameState`, `usePreferences`, `useEconomy`, `useGameDispatch`, `useUiOverlay` |
| 10 | [`src/pages/CampPage.tsx:23`](../src/pages/CampPage.tsx#L14-L23) | `state` *(l. 162 : `state.started && inModal`)* · `progression`, `individualsState` · `purchasedLoadouts` · `completeOnboarding`, `openPaint` · `startTutorialMission` | `useGameState`, `usePreferences`, `useEconomy`, `useUiOverlay`, `useGameDispatch` |
| 11 | [`src/pages/TimelinePage.tsx:14`](../src/pages/TimelinePage.tsx#L13-L14) | `progression` · `unlockedLoadouts`, `economy` | `usePreferences`, `useEconomy` |
| 12 | [`src/pages/ShopPage.tsx:50`](../src/pages/ShopPage.tsx#L39-L51) | `purchasedLoadouts` *(déjà abonné à `useEconomy`, `usePreferences`, `useUiOverlay`)* | `useEconomy` |
| 13 | [`src/pages/MissionsPage.tsx:80`](../src/pages/MissionsPage.tsx#L57-L80) | `state` · `progression`, `individualsState`, `paintConfig`, `squadLoadouts`, `timerEnabled`, `setTimerEnabled`, `timerSeconds`, `setTimerSeconds` · `purchasedLoadouts`, `unlockedLoadouts` · `openOnboarding`, `openPaint`, `missionsTab`, `setMissionsTab`, `missionsProcNumber`, `setMissionsProcNumber`, `missionsTutorialIdx`, `setMissionsTutorialIdx` · `dispatch`, `startSelectedMission` | `useGameState`, `usePreferences`, `useEconomy`, `useUiOverlay`, `useGameDispatch` |
| 14 | [`src/pages/CodexPage.tsx:28`](../src/pages/CodexPage.tsx#L27-L28) | `paintConfig` · `openOnboarding` | `usePreferences`, `useUiOverlay` |
| 15 | [`src/pages/SettingsPage.tsx:58`](../src/pages/SettingsPage.tsx#L51-L58) | `notify` · `cleanModePref`, `setCleanModePref`, `audioEnabled`, `toggleAudio` | `useUiOverlay`, `usePreferences` |
| 16 | [`src/pages/SquadPage.tsx:64`](../src/pages/SquadPage.tsx#L47-L67) | `state`, `squadEditorMission` · `progression`, `paintConfig`, `squadLoadouts`, `squadArmors`, `individualsState`, `assignIndividualToSlot`, `rotateIndividualsPool`, `applySquadEditorConfig` · `economy`, `purchasedLoadouts`, `unlockedLoadouts` *(déjà abonné à `useEconomy`)* · `closePaint`, `openShop` *(déjà abonné à `useUiOverlay`)* | `useGameState`, `usePreferences`, `useEconomy`, `useUiOverlay` |
| 17 | [`src/pages/LogPage.tsx:5`](../src/pages/LogPage.tsx#L4-L5) | `state` | `useGameState` |

*(Remarque : `SquadPage` et `ShopPage` importent déjà `useEconomy` / `useUiOverlay` ; `EndDialog` importe déjà `usePreferences` ; `KitArmory` importe déjà `useEconomy` et `usePreferences`. Leur migration supprime simplement l'import redondant de `useGame()`.)*

---

## 3. Stratégie de migration et ordre de passage

1. **Étape 1 — Isolation du sablier** (prérequis indispensable) : sans retirer le tic 1 Hz de `store.game`, migrer les consommateurs vers `useGameState()` ne supprimerait aucun re-rendu en partie car `useGameState()` expose `state: store.game`. On commence donc par sortir le décompte 1 Hz de `store.game` vers `turnTimerStore` et extraire `<TurnTimerBadge />` dans `Hud`.
2. **Étape 2 — Découplage de l'autosave** : bloquer toute écriture `localStorage` sur les tics du chrono, tout en injectant le `timeLeft` courant au moment des vraies écritures et des flushes `pagehide` / `visibilitychange`.
3. **Étape 3 — Migration des 17 consommateurs** en 3 vagues :
   - **Vague A (prioritaire — les 7 composants de la partie)** : `Hud`, `SquadBar`, `Board`, `MobileControls`, `TacticalPrompts`, `SalvagerLocatorOverlay`, `EndDialog`. Ce sont eux qui vivent dans l'arbre actif de `/jeu`.
   - **Vague B (composant partagé & pages légères hors jeu)** : `KitArmory`, `ShopPage`, `TimelinePage`, `CodexPage`, `SettingsPage`, `LogPage`. Aucun de ces écrans n'a besoin de `state` (sauf `LogPage`), ni d'être invalidé par l'économie ou la partie selon son domaine.
   - **Vague C (pages majeures)** : `HomePage`, `CampPage`, `MissionsPage`, `SquadPage`.
4. **Statut final de `useGame()`** :
   - `grep -rn "useGame()" src/components src/pages` devra renvoyer **0** résultat.
   - `useGame()` dans `src/hooks/useGame.ts` peut être conservé uniquement en tant qu'export `@deprecated` (ou vérifié par `useGameContexts.test.ts` pour rétrocompatibilité de la façade documentée), sans aucun appelant applicatif restant.

---

## 4. Conception du sablier isolé (`useSyncExternalStore`)

### Pourquoi `useSyncExternalStore` + composant `TurnTimerBadge` autonome ?

- **Pourquoi pas un `TimerContext` React classique ?** Un `Context.Provider` placé dans `GameSessionProvider` forcerait `GameSessionProvider` à se re-rendre chaque seconde pour changer la `value` du contexte, ce qui re-renderait `children` (ou obligerait à mémoïser toute l'arborescence).
- **Pourquoi pas une mutation DOM impérative via `ref` ?** Cela contournerait React, casserait le rendu déclaratif des classes d'urgence (`timerUrgent` ≤ 15 s) et compliquerait les tests React et l'accessibilité.
- **Choix retenu : `createTurnTimerStore` + `useSyncExternalStore` + `<TurnTimerBadge />`** :
  - `GameSessionProvider` instancie un store léger (`src/hooks/turnTimerStore.ts`) dont la **référence d'objet ne change jamais** pendant la vie du provider.
  - Il fournit ce store via un `TurnTimerContext` de valeur constante (référence immuable → zéro re-rendu des providers/enfants).
  - Le composant `<TurnTimerBadge />` (`src/components/TurnTimerBadge.tsx`) est le **seul** abonné à `useTurnTimer()` (`useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)`).
  - Dans [`src/components/Hud.tsx`](../src/components/Hud.tsx#L219-L263), `Hud` n'a plus besoin de lire `state.timeLeft` ni de calculer `timerLabel` / `timerUrgent` :
    - le conteneur des compteurs porte `aria-label={`Tour ${state.turn}, ${state.cp} points de commandement`}` ;
    - `<TurnTimerBadge />` porte son propre `role="timer"` / `aria-label={`Sablier ${timerLabel}`}` et gère l'affichage `MM:SS` et la classe d'urgence (`<= 15 s` en phase `SALVAGERS`).

### Cycle de vie et synchronisation avec le moteur (`src/game/engine.ts`)

1. **Tics normaux (`timeLeft > 1`)** :
   - Le `setInterval(..., 1000)` dans `useGameSession` appelle `turnTimerStore.tick()`.
   - `turnTimerStore` décrémente son `timeLeft` interne et notifie **uniquement** ses abonnés `useSyncExternalStore` (`<TurnTimerBadge />`).
   - `rawDispatch` n'est **pas** appelé : `store.game` garde exactement la même référence, `GameSessionProvider` ne se re-rend pas, `GameStateContext` et `useGame()` restent inchangés.
2. **Expiration (`timeLeft <= 0`)** :
   - Lorsque `turnTimerStore.tick()` atteint `0`, `useGameSession` dispatche `{ kind: 'GAME', action: { type: 'EXPIRE_TIMER' }, now: Date.now() }`.
   - Dans [`src/game/engine.ts`](../src/game/engine.ts), `EXPIRE_TIMER` partage le helper `expireTurnTimer(state)` avec `tickTimer(state)` (utilisé par les tests moteur/store), ce qui ajoute `'⏱ Temps écoulé — Phase Sporulée !'`, appelle `initAiTurn(next)` et émet le toast `'⏱ Chrono écoulé ! Fin automatique du tour de l’équipe.'`.
3. **Réinitialisations moteur sans perte lors des autres actions** :
   - Une action normale en cours de tour (`MOVE_SALVAGER`, `SHOOT_BUTTON`, `UNDO`, `TOGGLE_DOOR`, etc.) ne réinitialise **pas** le chrono : si le joueur a déjà consommé 15 s sur `turnTimerStore`, `UNDO` ou un déplacement ne doit pas ramener le sablier à `60 s`.
   - `StoreState` (`src/hooks/gameStore.ts`) expose donc un compteur monotone `timerResetSeq` incrémenté uniquement quand le moteur fixe ou réinitialise `timeLeft` :
     - `RESTORE`
     - `GAME` avec `START_MISSION`
     - `GAME` avec `CONFIRM_CP` lorsque `prev.game.commandPhase && !res.state.commandPhase`
     - `STEP_AI` lorsque la phase passe de `'SPORED'` à `'SALVAGERS'`
     - `GAME` avec `TICK_TIMER` (si appelé directement dans un test)
   - `useGameSession` synchronise `turnTimerStore.sync(store.game.timeLeft, ...)` uniquement lorsque `store.timerResetSeq` change, et synchronise uniquement `{ timerEnabled, phase }` via `syncMeta` lorsque seule la phase ou l'activation du sablier change (`SET_TIMER_ENABLED`, `END_SALVAGER_TURN`, `GAMEOVER`).
4. **Pureté et compatibilité moteur** :
   - `tickTimer` et `GameState.timeLeft` restent intacts dans `src/game/engine.ts` et `src/game/types.ts` (aucune régression sur `engine.test.ts`, `gameStore.test.ts`, `purity.test.ts`).

---

## 5. Conception de l'autosave découplé du tic chrono

### Problème actuel

Dans [`src/hooks/useGameSession.ts`](../src/hooks/useGameSession.ts#L468-L473) :
```ts
useEffect(() => {
  if (!store.game.started) return;
  const id = window.setTimeout(() => persistSession(store.game), AUTOSAVE_DEBOUNCE_MS);
  return () => window.clearTimeout(id);
}, [store.game, persistSession]);
```
Chaque tic produisait un nouvel objet `store.game` et déclenchait un `JSON.stringify` complet + `localStorage.setItem` après 400 ms.

### Solution à deux verrous

1. **Verrou 1 (structurel)** : les tics `> 0` passant par `turnTimerStore`, `store.game` ne change plus de référence chaque seconde — l'effet d'autosave n'est même plus planifié pendant les tics du sablier.
2. **Verrou 2 (comparateur d'état explicite)** : ajout d'un prédicat pur `isOnlyTimeLeftChanged(prev: GameState, next: GameState): boolean` (comparant les propriétés de premier niveau de `GameState` par égalité référentielle `===` en ignorant `timeLeft`).
   - `useGameSession` mémorise `lastAutosavedGameRef` : si `store.game` change uniquement sur `timeLeft` (cas d'un dispatch direct `TICK_TIMER` sans expiration), l'effet d'autosave n'écrit rien.
3. **Injection du `timeLeft` courant à l'écriture** :
   - Dans `persistSession(game)`, avant d'appeler `saveGame(...)`, on fusionne la valeur temps réel du store :
     `const liveTimeLeft = turnTimerStore.getSnapshot().timeLeft;`
     `const gameToSave = game.timeLeft === liveTimeLeft ? game : { ...game, timeLeft: liveTimeLeft };`
   - Ainsi, toute vraie action ou tout flush (`pagehide`, `visibilitychange → hidden`) sauvegarde la valeur exacte du sablier sans muter `store.game` ni déclencher de rendu React.

### Ce qui déclenche encore une écriture `localStorage` (`SAVE_KEY`)

| Événement | Écriture `localStorage` ? | `timeLeft` écrit |
|---|---|---|
| Tic 1 Hz du sablier (`timeLeft > 1`) | **Non** (0 écriture) | — |
| Tic d'expiration (`timeLeft === 0`, `EXPIRE_TIMER` → phase `SPORED`) | **Oui** (changement de `phase`, `ai`, `logs`) | `0` (ou `turnTimeLimit` réinitialisé au tour suivant) |
| Action tactique (`MOVE_SALVAGER`, `SHOOT_BUTTON`, `TOGGLE_DOOR`, `END_SALVAGER_TURN`, `UNDO`, `SELECT_SALVAGER`, `SET_TIMER_ENABLED`, …) | **Oui** (debounce 400 ms) | Valeur courante de `turnTimerStore` |
| Pas IA (`STEP_AI`) | **Oui** (debounce 400 ms) | Valeur courante |
| Démarrage (`START_MISSION`) | **Oui** (debounce 400 ms) | `turnTimeLimit` |
| Passage en arrière-plan / fermeture (`visibilitychange → hidden`, `pagehide`) | **Oui** (flush immédiat) | Valeur courante de `turnTimerStore` |
| Abandon (`confirmAbandonMission`) / `GAMEOVER` | **Suppression** (`removeItem` / `clearSavedGame`) | — |

---

## 6. Garanties et invariants préservés

- **Règles du jeu & UX** : même affichage `MM:SS`, même alerte visuelle `<= 15 s` (`timerUrgent`), même expiration automatique vers la phase Sporulée, même suspension pendant `paused`, `abandonConfirmOpen`, modales ou onglet masqué (`halted`), même absence de chrono dans les tutoriels (`timerEnabled === false`).
- **Sauvegarde & reprise** : `SAVE_VERSION = 3` (`terranullius_save_v2`) inchangé ; `lentCodes` et `lentArmorCodes` toujours persistés et restaurés ; reprise de partie exacte au tour, PA, plateau et seconde près (`initialSave.timeLeft` initialise `turnTimerStore`).
- **Gestion de quota** : notification `QuotaExceededError` dédupliquée (`quotaWarnedRef`) préservée à l'identique.
- **Synchronisation cloud** : `useCloudSync` et `useEconomyContext` restent totalement indépendants de `useGame()` et conservent exactement leurs gardes (`authEpochRef`, `pendingCompletions`, `SESSION_STORAGE_KEYS`).
- **Hygiène d'architecture** : 0 cycle de dépendance TypeScript entre modules `src/`, 0 nouveau paquet npm, 680+ tests verts, `eslint` et `vite build` verts à chaque étape.
