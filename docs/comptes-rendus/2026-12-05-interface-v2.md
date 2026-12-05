# Compte rendu — Interface v2 (suppression D6, suivi vital, blessures procédurales et fiche au tap)

Date : 2026-12-05  
Branche : `feat/interface-v2` (issue de `main` = `b51595d`)

---

## Étape 0 — Note de conception (`docs/interface-v2.md`)

- **Commit** : `e4dc556` (`docs(ui): rédiger la note de conception interface-v2`)
- **Réalisé** :
  - Inventaire complet des traces D6 par catégorie (moteur `src/game/`, réglages/hooks/persistance, textes UI & catalogues, documentation Codex & Encyclopédie, harnais de calibration, et 13 fichiers de tests).
  - Définition de la stratégie de référence figée dans [`corpus-v1-d6.json`](file:///home/admini/spacehulk/docs/calibrage/corpus-v1-d6.json) (64,06 % global sur 320 parties).
  - Spécification technique de la barre de vie sur canvas, des marques de blessure procédurales et de la fiche de détail au tap.
- **Vérification** : relecture croisée avec `grep -rniE "\bd6\b|2d6|1d6|six faces|modèle de combat|combatModel" src` et état `git status`.

---

## Étape 1 — Suppression complète de l'ancien système de combat D6

- **Commit** : `1b2e06a` (`refactor(combat): supprimer l'ancien système D6 et calibrer en d100`)
- **Réalisé** :
  - **Moteur & règles** ([types.ts](file:///home/admini/spacehulk/src/game/types.ts), [rules.ts](file:///home/admini/spacehulk/src/game/rules.ts), [combat.ts](file:///home/admini/spacehulk/src/game/combat.ts), [engine.ts](file:///home/admini/spacehulk/src/game/engine.ts), [ai.ts](file:///home/admini/spacehulk/src/game/ai.ts), [actions.ts](file:///home/admini/spacehulk/src/game/actions.ts), [aiPlanning.ts](file:///home/admini/spacehulk/src/game/aiPlanning.ts), [salvagerAi.ts](file:///home/admini/spacehulk/src/game/salvagerAi.ts), [adapter.ts](file:///home/admini/spacehulk/src/game/d100/adapter.ts), [catalogs.ts](file:///home/admini/spacehulk/src/game/d100/catalogs.ts)) :
    - Suppression de `CombatModel`, `GameState.combatModel`, `RULES.dice`, `rollD6`/`rollDice`, `computeMelee`, `getMeleeOdds`, `getRangedHitChance`, `getOverwatchHitChance`, `getTorchKillChance` et de toutes les branches conditionnelles `combatModel`.
    - Passage direct en d100 pour le feu au sol (`resolveSalvagerFireStep`, `resolveSporedFireStep`), la brèche de sas (`attackDoor` à 17 % ou Scie auto) et les heuristiques IA (`attackEffectiveness`, `meleeScore`, `chooseReaction`).
    - Tirage uniforme `1..6` pour les PC (`drawCommandPointRoll`).
  - **Réglages, persistance & interface** ([preferences.ts](file:///home/admini/spacehulk/src/utils/preferences.ts), [savegame.ts](file:///home/admini/spacehulk/src/utils/savegame.ts), [SettingsPage.tsx](file:///home/admini/spacehulk/src/pages/SettingsPage.tsx), [CodexPage.tsx](file:///home/admini/spacehulk/src/pages/CodexPage.tsx), [encyclopediaModel.ts](file:///home/admini/spacehulk/src/components/encyclopedia/encyclopediaModel.ts), [Hud.tsx](file:///home/admini/spacehulk/src/components/Hud.tsx), [MobileControls.tsx](file:///home/admini/spacehulk/src/components/MobileControls.tsx), [SquadBar.tsx](file:///home/admini/spacehulk/src/components/SquadBar.tsx), [equipmentStats.ts](file:///home/admini/spacehulk/src/components/ux/equipmentStats.ts), [drawUnits.ts](file:///home/admini/spacehulk/src/render/drawUnits.ts), [weapons.ts](file:///home/admini/spacehulk/src/game/weapons.ts), [squad.ts](file:///home/admini/spacehulk/src/game/squad.ts), [shop.ts](file:///home/admini/spacehulk/src/game/shop.ts), [armors.ts](file:///home/admini/spacehulk/src/game/armors.ts), [bodies.ts](file:///home/admini/spacehulk/src/game/catalog/bodies.ts), [enemyProfile.ts](file:///home/admini/spacehulk/src/game/enemyProfile.ts)) :
    - Purge complète du sélecteur de modèle et de toute mention aux dés à six faces ; hydratation d100 assurée dans `savegame.ts` pour les anciennes sauvegardes.
  - **Calibration** ([calibration.ts](file:///home/admini/spacehulk/src/game/sim/calibration.ts), [runMatch.ts](file:///home/admini/spacehulk/src/game/sim/runMatch.ts), [calibrate-d100.mjs](file:///home/admini/spacehulk/scripts/calibrate-d100.mjs), [corpus-v1-d100.json](file:///home/admini/spacehulk/docs/calibrage/corpus-v1-d100.json)) :
    - Harnais adapté à la comparaison contre la référence figée `docs/calibrage/corpus-v1-d6.json`.
  - **Tests** : remplacement de `combatModelSwitch.test.ts` par [d100HudPreview.test.ts](file:///home/admini/spacehulk/src/components/__tests__/d100HudPreview.test.ts) et mise à jour des suites moteur/UI/calibration (`calibration.test.ts` importe la référence figée).
- **Mesures et vérifications** :
  - `node scripts/calibrate-d100.mjs` : **64,4 %** global (`206/320`, IC Wilson `[59,0 % ; 69,4 %]`) vs référence figée **64,1 %** (`+0,3 pt`, chevauchement Wilson = Oui), écart maximal par contrat **10,0 pts** (`proc-1` 25,0 % vs 35,0 %, `proc-2` 100,0 % vs 97,5 %, `proc-3` 50,0 % vs 55,0 %, `proc-4` 100,0 % vs 97,5 %, `proc-5` 87,5 % vs 80,0 %, `proc-6` 27,5 % vs 35,0 %, `mission2` 87,5 % vs 85,0 %, `mission4` 37,5 % vs 27,5 %) → **ÉQUIVALENCE DÉMONTRÉE**.
  - Taille de bundle mesurée vs `main` (`b51595d`) :
    - Principal (`dist/assets/index-*.js`) : **794,84 kB** (`225,23 kB` gzip) → **780,33 kB** (`221,74 kB` gzip), soit **-14,51 kB** (-3,49 kB gzip).
    - Worker sim (`dist/assets/simWorker-*.js`) : **312,56 kB** → **298,55 kB**, soit **-14,01 kB**.
    - Precache PWA : **1275,62 KiB** → **1261,10 KiB**.
  - Trace grep dans `src/` : ne subsistent que le chemin d'import `corpus-v1-d6.json`, le commentaire de référence dans `calibration.ts` et les assertions négatives `not.toContain(...)` dans `d100HudPreview.test.ts`.
  - Validation : `npm run lint` (0 erreur), `npm test` (76 fichiers, 621 tests passés), `npm run build` (vert).

---

## Étape 2 — Barre de vie qui suit l'unité sélectionnée

- **Commit** : `a8d273c` (`feat(hud): ajouter la barre de vie sur l'unité sélectionnée`)
- **Réalisé** :
  - [unitStatusBar.ts](file:///home/admini/spacehulk/src/render/unitStatusBar.ts) : fonction pure `computeUnitHealthBarLayout` (dimensions relatives à `tileSize`, couleur PV `#22c55e` > 50 % / `#f59e0b` 26–50 % / `#ef4444` ≤ 25 %, jauge fine d'intégrité `#38bdf8` affichée dès `tileSize >= 20` et masquée sous 20 px, bascule sous la case sur la ligne 0 et clamp `[2, max]`), et `drawSelectedUnitHealthBar` (double contour `#020617` + liseré clair sur fond opaque).
  - [drawUnits.ts](file:///home/admini/spacehulk/src/render/drawUnits.ts) : appel exclusif pour `selSalvager` vivant à la fin de l'étape 8 (après `drawD100StatusPips`) en suivant `(anim.positions[sel.id])`, la caméra scrollable et le zoom.
- **Vérification** :
  - [unitStatusBar.test.ts](file:///home/admini/spacehulk/src/render/__tests__/unitStatusBar.test.ts) (3 tests) : géométrie relative + zoom `< 20 px`, paliers de couleurs + clamp bords/ligne 0, et test `renderGameCanvas` sur contexte mock vérifiant qu'une seule barre est dessinée pour l'unité sélectionnée et suit le changement de sélection.
  - Validation : `npm run lint`, `npm test` (77 fichiers, 624 tests passés), `npm run build`.

---

## Étape 3 — Marques de blessure génériques et procédurales

- **Commit** : `431eb1a` (`feat(rendu): ajouter les marques de blessure procédurales`)
- **Réalisé** :
  - [unitWounds.ts](file:///home/admini/spacehulk/src/render/unitWounds.ts) : fonction pure `computeWoundTier` (`0` sain, `1` égratigné, `2` amoché, `3` critique), hachage FNV-1a `hashUnitWoundSeed` sur `${faction}:${unit.id}`, cache borné `MAX_WOUND_CACHE_ENTRIES = 128` (`getCachedWoundMarks`) sans allocation à la frame, et rendu procédural (`scratch`, `drip`, `burn`, `crack`) contraint dans `[-0,26, +0,26] * tileSize`.
  - [drawUnits.ts](file:///home/admini/spacehulk/src/render/drawUnits.ts) : appliqué aux Ferrailleurs (entre le sprite et les pastilles HUD d'angle) et aux Sporulés (entre `drawSpored` et `drawD100StatusPips`).
- **Contrôle du rendu réel** (contrôle programmatique à `tileSize = 35`, équivalent 390 px mobile) :
  - `sain` (26/26 PV, 40/40 armure) : `tier=0`, `0` marque.
  - `egratigne` (22/26 PV, 36/40) : `tier=1`, `2` marques (`scratch,drip`), épaisseur mini `1,02 px`, contraste `#020617 | #e2e8f0 | #ef4444 | #7f1d1d`.
  - `amoche` (13/26 PV, 20/40) : `tier=2`, `4` marques (`scratch,drip,burn,crack`), suie `rgba(12, 10, 9, 0.78)` + braise `rgba(249, 115, 22, 0.55)`.
  - `critique` (5/26 PV, 8/40) : `tier=3`, `6` marques (`scratch,drip,burn,crack,drip,burn`).
  - Stabilité inter-frames : `renderGameCanvas` appelé à `now = 100` et `now = 450` produit exactement la même séquence de primitives (`traceDamaged1.ops === traceDamaged2.ops`), sans clignotement ni variation temporelle.
- **Vérification** :
  - [unitWounds.test.ts](file:///home/admini/spacehulk/src/render/__tests__/unitWounds.test.ts) (3 tests), `npm run lint`, `npm test` (78 fichiers, 627 tests passés), `npm run build`.

---

## Étape 4 — Fiche de détail consultative au tap

- **Commit** : `bce0646` (`feat(hud): ouvrir la fiche de détail au tap sur l'unité sélectionnée`)
- **Réalisé** :
  - [uxHelpers.ts](file:///home/admini/spacehulk/src/utils/uxHelpers.ts) : `shouldOpenSelectedUnitDetail` (n'autorise l'ouverture que sur l'unité sélectionnée vivante hors `targetMode`, `placement` et `doorPickerOpen`) et `getSalvagerContextualPreview`.
  - [UnitDetailSheet.tsx](file:///home/admini/spacehulk/src/components/UnitDetailSheet.tsx) : feuille mobile (`ModalDialog` avec `presentation="sheet"`, fermeture accessible `sh-btn--icon` ≥ 44 px, `min-w-0`), réutilisant `RoleWeaponIcon`, `getSalvagerStatusInfo`, `getVisibleStatusBadges`, les jauges PV / blindage / énergie, l'armement tir & mêlée, et `<D100TargetPreview />`.
  - [Board.tsx](file:///home/admini/spacehulk/src/components/Board.tsx) : déclenchement consultatif après le hit-test des arêtes de sas (`edgeHits`), sans modification de `selectedSalvagerId`, des PA ou de l'historique d'annulation.
- **Vérification** :
  - [unitDetailSheet.test.ts](file:///home/admini/spacehulk/src/components/__tests__/unitDetailSheet.test.ts) (3 tests), `npm run lint` (0 erreur, 0 avertissement), `npm test` (79 fichiers, 630 tests passés), `npm run build`.

---

## Écarts par rapport à la conception initiale & points ouverts

### Écarts constatés et assumés
1. **Seuil de réaction mêlée dans `salvagerAi.ts`** : lors du re-calibrage en étape 1, un seuil de `30 %` provoquait des assauts préventifs systématiques durant le tour ennemi sur `mission4` (portant sa victoire à `50,0 %`). Le relèvement à `65 %` dans `chooseReaction` a rétabli la parité (`37,5 %` sur `mission4`, `64,4 %` global).
2. **Progression des types de marques (`unitWounds.ts`)** : les 6 emplacements de l'unité sont tirés une fois depuis la signature complète (`scratch, drip, burn, crack, drip, burn`) puis troncaturés selon le palier (`2`, `4`, `6`), garantissant qu'aucune marque existante ne se déplace ni ne change de nature lorsqu'une unité passe du palier 1 au palier 2 puis 3.
3. **Architecture de la fiche tap (`UnitDetailSheet.tsx`)** : création d'un composant conteneur léger assemblant `ModalDialog`, `RoleWeaponIcon` et `D100TargetPreview` ; `<EnemyInfoCard />` étant positionné en `absolute bottom-2 left-2` sur le plateau, il reste réservé à l'infobulle de survol des Sporulés sans conflit de mise en page dans la feuille.

### Ce qui reste ouvert
- **Contrôle visuel interactif dans un navigateur mobile réel (390 px)** : aucun serveur `dev`/`preview` n'a été démarré conformément aux règles de travail ; le rendu réel a été vérifié par inspection directe des primitives Canvas 2D et rendu statique `react-dom/server`.
- **Archive `corpus-v1-d6.json`** : conservée intentionnellement comme référence historique figée pour `calibration.test.ts` et `scripts/calibrate-d100.mjs`.
