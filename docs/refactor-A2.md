# Plan de conception — Refactor A2 (découpage des hooks et des pages)

Date : 2026-12-06  
Branche : `refactor/A2-A4` (base `main` = `7504f02`)  
Référence audit : [`docs/audit-code-2026-12-05.md`](audit-code-2026-12-05.md) — constat **A2** *(et reliquat `m4` sur `useUiOverlayContext`)*

---

## 1. Inventaire mesuré à l'état actuel (après refonte UX et `A1`)

Les tailles réelles sur `main` (`7504f02`) diffèrent sensiblement de celles relevées dans l'audit du 2026-12-05 :
- `SquadPage.tsx` a déjà été ramenée de **1 191** à **545 lignes** lors de la refonte UX (`feat/ux-escouade-magasin`) grâce à l'extraction de `SquadRosterSection.tsx` (457 l.), `SquadArmorySection.tsx` (688 l.), `ArmorDetailModal.tsx` (208 l.), `WeaponDetailModal.tsx` (274 l.) et `CosmeticDetailModal.tsx` (89 l.).
- `useGameSession.ts` est passé de **720** à **809 lignes** suite aux correctifs `A1`, `A24` et `A25`.

| Fichier | Lignes audit (05/12) | Lignes réelles (`7504f02`) | Écart | Responsabilités mélangées | Décision proposée |
|---|---:|---:|---:|---|---|
| [`src/hooks/useServerEconomy.ts`](../src/hooks/useServerEconomy.ts) | 1 037 | **1 037** | 0 | (1) Lecture/écriture `localStorage` cache/file/idempotence/run (l. 177-258) ; (2) contrôleur pur sans React `createServerEconomyController` (l. 331-864) ; (3) hook React `useServerEconomy` + écouteurs `online`/`visibilitychange`/`storage` (l. 870-1037). | **Scinder** : déplacer la persistance locale dans `src/storage/serverEconomyStorage.ts` et le contrôleur pur dans `src/hooks/serverEconomyController.ts` ; garder `useServerEconomy.ts` comme adaptateur React fin avec ré-exports compatibles. |
| [`src/hooks/useGameSession.ts`](../src/hooks/useGameSession.ts) | 720 | **809** | +89 | Orchestre déjà deux contextes distincts (`GameStateContext`, `GameDispatchContext`) + `TurnTimerProvider` (`A1`) : déploiement (`launchMission`), autosave (`persistSession`), sablier/IA, audio/bannières, modales de portes/abandon. | **Migrer vers `useUiPreferences` + `usePlayerProfile`** (pour ne plus dépendre de `usePreferences()`) ; **conserver la structure** en deux contextes déjà découplée en `A1` (couper le fichier seul ne réduirait aucun re-rendu). |
| [`src/hooks/useEconomyContext.ts`](../src/hooks/useEconomyContext.ts) | 566 | **565** | −1 | (1) Persistance directe `localStorage` (`loadLocalArmorStock`/`saveLocalArmorStock`, l. 105-120) ; (2) libellés `describeKitSettlement` ; (3) fournisseur `EconomyProvider` mixte (local vs serveur, achats, bilans de mission). | **Scinder** : déplacer `loadLocalArmorStock`/`saveLocalArmorStock` vers `src/storage/economyStorage.ts`, extraire les mutations locales d'économie dans un helper pur dédié si utile, et migrer vers `usePlayerProfile()`. |
| [`src/hooks/usePreferencesContext.ts`](../src/hooks/usePreferencesContext.ts) | 364 | **374** | +10 | Mélange **deux domaines indépendants** dans un unique `PreferencesContext` : (a) préférences appareil UI/audio (`audioEnabled`, `playSounds`, `reducedMotion`, `docVisible`, `aiSpeed`, `timerEnabled`, `timerSeconds`, `cleanModePref`) ; (b) profil joueur + synchro cloud (`progression`, `paintConfig`, `squadLoadouts`, `squadArmors`, `individualsState`, `cloud`, `registerSessionBridge`, `apply*`, `equip*`). | **Scinder en deux contextes indépendants** (`UiPreferencesProvider` / `useUiPreferences` et `PlayerProfileProvider` / `usePlayerProfile`), migrer tous les consommateurs applicatifs, et ne conserver `usePreferences()` qu'en façade `@deprecated` compatible. |
| [`src/pages/SquadPage.tsx`](../src/pages/SquadPage.tsx) | 1 191 | **545** | −646 | Déjà allégée par la refonte UX ; conserve les brouillons (`paintDraft`, `loadoutDraft`, `armorDraft`), les bandeaux d'état/validation (l. 368-459) et le pied fixe. Côté sous-composants, [`SquadArmorySection.tsx`](../src/components/ux/SquadArmorySection.tsx) atteint **688 lignes** (3 sous-panneaux : châssis, armement, livrées/finitions). | **Extraire** les bandeaux d'en-tête de `SquadPage.tsx` (`SquadHeaderBanners`) et la section Livrées & Finitions de `SquadArmorySection.tsx` (`SquadCosmeticsPanel`), afin de garder chaque fichier sous ~450 lignes sans toucher aux cibles ≥ 44 px ni aux modales UX. |
| [`src/pages/admin/ExperimentPage.tsx`](../src/pages/admin/ExperimentPage.tsx) | 1 095 | **1 095** | 0 | Regroupe 4 gros sous-composants locaux dans un même fichier : `ArmorCoverage` + `FactorEditor` (l. 175-331), `GenerationPreview` (l. 345-466), `ExperimentResults` (l. 468-640) et la page `ExperimentPage` (l. 642-1095). | **Extraire** les 3 panneaux (`ExperimentFactorEditor.tsx`, `ExperimentGenerationPreview.tsx`, `ExperimentResultsPanel.tsx`) dans `src/pages/admin/` (préfixe chunk `admin-` automatiquement préservé par `vite.config.ts`). |
| [`src/hooks/useUiOverlayContext.ts`](../src/hooks/useUiOverlayContext.ts) | *(non chiffré)* | **431** | — | État de navigation/onglets, notifications éphémères (`toast`, `turnBanner`, `locatorPing`), `paused`/`endDismissed`, 7 drapeaux `show*` dérivés de `cleanPathname` (sans duplication d'état) et `writeOnboardingSeen()` (`localStorage` l. 44-50). | **Nettoyer** : déplacer `writeOnboardingSeen()` hors de `src/hooks/` (vers `src/storage/` ou `src/utils/preferences.ts`). Conserver les 7 booléens `show*` dérivés (API stable et déjà sans re-rendu parasite hors changement de route). |

---

## 2. Relevé initial des accès `localStorage` et consommateurs `usePreferences()`

### Accès directs à `localStorage` dans `src/hooks/` (à éliminer)

Une recherche `grep -rn "localStorage" src/` relève **4 points d'accès** dans `src/hooks/` :
1. `src/hooks/useEconomyContext.ts:107,116` (`loadLocalArmorStock` / `saveLocalArmorStock`)
2. `src/hooks/useServerEconomy.ts:179` (`defaultStorage`)
3. `src/hooks/useUiOverlayContext.ts:46` (`writeOnboardingSeen`)
4. `src/hooks/useAudio.ts:11,12,22,23` (`loadAudioEnabled` / `saveAudioEnabled`)

Objectif mesurable en Étape 2/4 : **0 occurrence** de `localStorage` dans `src/hooks/` (tous déplacés vers `src/storage/` ou `src/utils/preferences.ts`, avec ré-export des symboles publics si des tests les importent).

### Répartition réelle des consommateurs de `usePreferences()`

| Catégorie | Consommateurs (`src/`) | Propriétés effectivement lues | Hook cible |
|---|---|---|---|
| **UI / Audio uniquement** (6) | `ArmorArmory.tsx`, `BoosterPanel.tsx`, `KillStreak.tsx`, `MobileControls.tsx`, `Hud.tsx`, `SettingsPage.tsx` | `playSounds`, `audioEnabled`, `toggleAudio`, `aiSpeed`, `cycleAiSpeed`, `cleanModePref`, `setCleanModePref` | `useUiPreferences()` |
| **Profil joueur uniquement** (6) | `CampPage.tsx`, `TimelinePage.tsx`, `CodexPage.tsx`, `SquadBar.tsx`, `SquadPage.tsx`, `useEconomyContext.ts` | `progression`, `progressionRef`, `setProgression`, `paintConfig`, `squadLoadouts`, `squadArmors`, `individualsState`, `assignIndividualToSlot`, `rotateIndividualsPool`, `applySquadEditorConfig`, `cloud` | `usePlayerProfile()` |
| **Mixtes (les deux)** (7) | `HomePage.tsx`, `ShopPage.tsx`, `Board.tsx`, `KitArmory.tsx`, `EndDialog.tsx`, `MissionsPage.tsx`, `useGameSession.ts` | UI/audio (`timerEnabled`, `timerSeconds`, `cleanModePref`, `playSounds`, `initAudio`, `updateAmbientTension`, `reducedMotion`, `docVisible`, `aiSpeed`) + profil (`progression`, `paintConfig`, `squadLoadouts`, `squadArmors`, `individualsState`, `equip*`, `registerSessionBridge`) | `useUiPreferences()` + `usePlayerProfile()` |

*(Total : 19 appelants applicatifs de `usePreferences()`, hors `usePreferencesContext.ts` et `useGame.ts`.)*

---

## 3. Architecture cible et ordre d'exécution

### Étape 1 — Scission de `usePreferencesContext` (`UiPreferences` vs `PlayerProfile`)
1. Créer [`src/hooks/useUiPreferencesContext.ts`](../src/hooks/useUiPreferencesContext.ts) (`UiPreferencesProvider`, `useUiPreferences`) contenant uniquement :
   - Audio : `audioEnabled`, `initAudio`, `playSounds`, `toggleAudio`, `updateAmbientTension`
   - Environnement & ergonomie : `reducedMotion`, `docVisible`, `aiSpeed`, `cycleAiSpeed`, `timerEnabled`, `setTimerEnabled`, `timerSeconds`, `setTimerSeconds`, `cleanModePref`, `setCleanModePref`
2. Créer [`src/hooks/usePlayerProfileContext.ts`](../src/hooks/usePlayerProfileContext.ts) (`PlayerProfileProvider`, `usePlayerProfile`) contenant uniquement :
   - Progression & escouade : `progression`, `progressionRef`, `setProgression`, `paintConfig`, `squadLoadouts`, `squadArmors`, `individualsState`, `setIndividualsState`, `rotateIndividualsPool`, `assignIndividualToSlot`
   - Cloud & mutations : `cloud` (`useCloudSync` + `CloudSyncContext.Provider`), `registerSessionBridge`, `applyPaintConfig`, `applySquadEditorConfig`, `equipConsortiumToSquad`, `equipWeaponFinishToSquad`
3. Dans `usePreferencesContext.ts` et `useGame.ts` :
   - `PreferencesProvider` monte `<UiPreferencesProvider><PlayerProfileProvider>{children}</PlayerProfileProvider></UiPreferencesProvider>`.
   - `usePreferences()` reste exporté en `@deprecated` pour la rétrocompatibilité de `useGameContexts.test.ts` (avec test garde vérifiant qu'aucun composant/page/hook hors `useGame.ts` / `usePreferencesContext.ts` n'appelle `usePreferences()`).
4. **Test de comptage de rendus** : changer `toggleAudio()` (et `cycleAiSpeed()`, `setCleanModePref()`) provoque **0 re-rendu** sur un consommateur de `usePlayerProfile()` (et sur `<TimelinePage />` ou un composant ne lisant que `progression`), contre 1 re-rendu avant la scission.

### Étape 2 — Stockage et décomposition de `useServerEconomy` & `useEconomyContext`
1. Déplacer `loadLocalArmorStock` / `saveLocalArmorStock` dans `src/storage/economyStorage.ts`.
2. Déplacer la persistance locale de `useServerEconomy` dans `src/storage/serverEconomyStorage.ts` et le contrôleur pur dans `src/hooks/serverEconomyController.ts` (ré-exportés par `useServerEconomy.ts` pour les tests existants).
3. Déplacer `writeOnboardingSeen` et `loadAudioEnabled`/`saveAudioEnabled` hors de `src/hooks/` (vers `src/storage/`).
4. Vérification mesurable : `grep` de contrôle confirmant **0 accès `localStorage`** dans `src/hooks/`.

### Étape 3 — Extraction de panneaux (`SquadPage` / `SquadArmorySection` et `ExperimentPage`)
1. `SquadPage.tsx` (545 l.) → extraire `SquadStatusBanners` (bandeaux d'état/validation) dans `src/components/ux/SquadStatusBanners.tsx` pour passer sous ~450 lignes.
2. `SquadArmorySection.tsx` (688 l.) → extraire la section Livrées & Finitions dans `src/components/ux/SquadCosmeticsPanel.tsx` pour passer sous ~450 lignes.
3. `ExperimentPage.tsx` (1 095 l.) → extraire `ExperimentFactorEditor.tsx`, `ExperimentGenerationPreview.tsx` et `ExperimentResultsPanel.tsx` dans `src/pages/admin/` pour passer sous ~550 lignes.
4. Préservation stricte de la refonte UX mobile-first (tests `uxSquadShop.test.ts`, `individualsPages.test.ts`, `interactivePages.test.ts`, `viteConfig.test.ts` verts sans aucune modification d'assertion).

### Étape 4 — Preuves et contrôles automatisés
- Tests de comptage de rendus entre contextes (`UiPreferences` vs `PlayerProfile` vs `Economy` vs `GameState`).
- Tests gardes statiques : 0 `localStorage` dans `src/hooks/` et `src/game/`, 0 `useGame()` et 0 `usePreferences()` dans `src/components/`, `src/pages/`, `src/router/`.
- Relevé des tailles avant/après dans le compte rendu final.

---

## 4. Mesures finales après exécution (`A2`)

| Fichier initial | Lignes avant (`7504f02`) | Lignes après | Modules extraits |
|---|---:|---:|---|
| `src/hooks/useServerEconomy.ts` | 1 037 | **222** | `src/hooks/serverEconomyController.ts` (737 l.), `src/storage/serverEconomyStorage.ts` (130 l.) |
| `src/hooks/useGameSession.ts` | 809 | **812** | Migré vers `useUiPreferences` + `usePlayerProfile` (contextes `GameState`/`GameDispatch`/`TurnTimer` déjà isolés en `A1`) |
| `src/hooks/useEconomyContext.ts` | 565 | **544** | `loadLocalArmorStock`/`saveLocalArmorStock` déplacés dans `src/storage/economyStorage.ts` (90 l.) ; `settleLocalArmors` factorisé |
| `src/hooks/usePreferencesContext.ts` | 374 | **49** | `src/hooks/useUiPreferencesContext.ts` (131 l.) et `src/hooks/usePlayerProfileContext.ts` (285 l.) |
| `src/hooks/useUiOverlayContext.ts` | 431 | **424** | `writeOnboardingSeen` déplacé dans `src/storage/uiStorage.ts` (33 l.) |
| `src/pages/SquadPage.tsx` | 545 | **468** | `src/components/ux/SquadStatusBanners.tsx` (138 l.) |
| `src/components/ux/SquadArmorySection.tsx` | 688 | **584** | `src/components/ux/SquadCosmeticsPanel.tsx` (150 l.) |
| `src/pages/admin/ExperimentPage.tsx` | 1 095 | **507** | `ExperimentFactorEditor.tsx` (177 l.), `ExperimentGenerationPreview.tsx` (150 l.), `ExperimentResultsPanel.tsx` (198 l.), `experimentPresets.ts` (108 l.) |
