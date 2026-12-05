# Compte rendu — Suite du système de combat d100 (Statuts, Couvert automatique, Recharge d'énergie)

Date : 2026-12-05  
Branche : `feat/combat-d100-statuts-couvert-energie` (depuis `main` = `25d025a`)  
Conception : [docs/combat-d100-suite.md](../combat-d100-suite.md)  
Calibrage & mesures : [docs/combat-d100-calibrage.md](../combat-d100-calibrage.md)  
Artefacts JSON : [corpus-v1-d6.json](../calibrage/corpus-v1-d6.json), [corpus-v1-d100.json](../calibrage/corpus-v1-d100.json)

---

## Résumé exécutif

Les trois manques fonctionnels identifiés après le calibrage initial du système **d100** ont été conçus, implémentés, testés et mesurés sur le banc de simulation déterministe (`corpus-v1` : 320 parties par modèle, graines `1..40`, politique `prudent`) :

1. **Moteur de statuts multi-tours** (`BLEED`, `BURN`, `SEVERE_BURN`, `STUN`, `SERVO_LOCK`, `KNOCKBACK`, `ANNIHILATION`) : application, cumul, ticks déterministes en début de tour du porteur, mortalité par tick, retrait de PA et verrouillage de servomoteurs.
2. **Couvert automatique dérivé du plateau** (`NONE`, `PARTIAL -5%`, `FULL -12%`) : fonction géométrique unique `computeCover` partagée entre la prévisualisation UI et la résolution d'attaque, ignorée sur les tirs de zone.
3. **Recharge d'énergie** (`RECHARGE_ENERGY`, `2` PA → `+40 %` `maxEnergy`) : action tactique explicite, plafonnée à `maxEnergy`, bloquée sous verrouillage IEM (`empDisabled`) et réactivant effectivement les servomoteurs d'une armure vidée.

**Mesure d'équilibre finale (`node scripts/calibrate-d100.mjs --model=both`)** :
- **D6 inchangé** : **64,1 %** (`205/320`, `505,7 ms/partie`, `0` refus, `0` interrompue).
- **d100 post-lot** : **62,2 %** (`199/320`, IC Wilson `[56,8 % ; 67,3 %]`, `532,6 ms/partie`, `0` refus, `0` interrompue).
- **Impact mesuré honnête** : `-1,9 pt` vs D6 (`≤ 3 pts`), `-1,5 pt` vs d100 pré-lot (`63,7 %`) — le couvert et les statuts rendent le jeu légèrement plus exigeant, notamment sur `proc-3` (`57,5 % → 47,5 %`). Écart maximal par contrat : `10,0 pts` (`proc-1`, `≤ 10 pts`). Ratio temps : **`1,05×`** (`≤ 1,5×`).

---

## Détail par étape

### Étape 0 — Conception (`e8c9297`)

- **Livrable** : [`docs/combat-d100-suite.md`](../combat-d100-suite.md).
- **Ce qui est tranché** :
  - **Statuts** : ticks déterministes en début de tour du porteur (`beginSalvagerTurnCore` / `initAiTurn`), table complète des 7 statuts (durées, cumuls `STACK`/`REFRESH`/`INSTANT`, hiérarchie `SEVERE_BURN` > `BURN`, résistances d'application et modulation élémentaire `FIRE`/`KINETIC`, mortalité par tick).
  - **Couvert** : fonction pure unique `computeCover`, exclusion des couloirs symétriques d'1 case, des carrefours en T et de tous les tirs de zone (`isArea: true`).
  - **Recharge** : comparaison explicite de 3 candidats (régénération passive hors tir, action tactique `RECHARGE_ENERGY` à `2` PA, cellules au sol), choix justifié de `RECHARGE_ENERGY` (zéro risque de spam, préservation totale des attaques IEM).
- **Vérification** : `npm run lint`, `npm test` (`69` fichiers / `588` tests), `npm run build` verts.

### Étape 1 — Moteur de statuts (`c0caaec`)

- **Fichiers créés / modifiés** :
  - [`src/game/d100/statuses.ts`](../../src/game/d100/statuses.ts) (module pur : `STATUS_DEFINITIONS`, `applyStatusEffects`, `tickUnitStatuses`, `computeKnockbackImpactDamage`, `hasActiveStatus`, `isHealingBlocked`, `getVisibleStatusBadges`).
  - [`src/game/d100/types.ts`](../../src/game/d100/types.ts), [`src/game/types.ts`](../../src/game/types.ts), [`src/game/d100/index.ts`](../../src/game/d100/index.ts), [`src/game/d100/adapter.ts`](../../src/game/d100/adapter.ts).
  - [`src/game/combat.ts`](../../src/game/combat.ts) (persistance des statuts, journaux français, `KNOCKBACK` coordonné avec `REPEL` pour éviter tout double recul, `killSporedFromStatusTick`).
  - [`src/game/ai.ts`](../../src/game/ai.ts) (ticks Ferrailleurs dans `beginSalvagerTurnCore`, ticks Sporulés une fois par tour dans `initAiTurn`, application `STUN` à l'activation dans `stepAiTurn`, `BURN` dans `resolveSporedFireStep`).
  - [`src/render/drawUnits.ts`](../../src/render/drawUnits.ts) (`drawD100StatusPips` discret sur le plateau en d100), [`src/components/SquadBar.tsx`](../../src/components/SquadBar.tsx) (bandeau `data-d100-statuses="true"` lisible à 390 px), [`src/components/D100TargetPreview.tsx`](../../src/components/D100TargetPreview.tsx).
  - Tests : [`src/game/d100/__tests__/statuses.test.ts`](../../src/game/d100/__tests__/statuses.test.ts), [`src/game/__tests__/d100EngineIntegration.test.ts`](../../src/game/__tests__/d100EngineIntegration.test.ts), [`src/components/__tests__/combatModelSwitch.test.ts`](../../src/components/__tests__/combatModelSwitch.test.ts).
- **Ce qui est démontré** :
  - Non-application sous résistance 100 %, cumul plafonné, hiérarchie thermique, ticks déterministes et expiration exacte à N tours, mortalité par tick côté Sporulé et Ferrailleur (avec chute de Boîte Noire et fin de partie), retrait de `2` PA par `STUN`, verrouillage `SERVO_LOCK` d'1 tour complet puis libération, `KNOCKBACK` libre et bloqué, stricte identité D6.
  - `npm run lint`, `npm test` (`70` fichiers / `596` tests), `npm run build` verts.

### Étape 2 — Couvert automatique (`88d3dbe`)

- **Fichiers créés / modifiés** :
  - [`src/game/d100/cover.ts`](../../src/game/d100/cover.ts) (`computeCover`, `COVER_PENALTIES`, `CoverLevel`, `CoverInfo`).
  - [`src/game/d100/adapter.ts`](../../src/game/d100/adapter.ts), [`src/game/d100/index.ts`](../../src/game/d100/index.ts), [`src/game/combat.ts`](../../src/game/combat.ts).
  - [`src/components/Hud.tsx`](../../src/components/Hud.tsx), [`src/components/MobileControls.tsx`](../../src/components/MobileControls.tsx), [`src/components/D100TargetPreview.tsx`](../../src/components/D100TargetPreview.tsx) (badge `data-d100-cover` court, absent en D6 et à découvert).
  - Tests : [`src/game/d100/__tests__/cover.test.ts`](../../src/game/d100/__tests__/cover.test.ts) (6 tests), [`src/components/__tests__/combatModelSwitch.test.ts`](../../src/components/__tests__/combatModelSwitch.test.ts).
- **Ce qui est démontré** :
  - Géométrie : salle ouverte / bout portant / couloir droit = `NONE` ; pilier adjacent / porte fermée latérale / 1 coin = `PARTIAL` ; double obstacle / chicane / porte directe = `FULL` ; tirs de zone (`isArea: true`) = `NONE`.
  - Test de cohérence obligatoire aperçu ↔ résolution : même plateau et mêmes unités ⇒ `buildD100TargetPreview(..., { board }).preview.hitThreshold` identique au seuil exact utilisé par `fireRiveterAt` (vérifié au point limite `roll === threshold` vs `threshold + 1`).
  - `npm run lint`, `npm test` (`71` fichiers / `603` tests), `npm run build` verts.

### Étape 3 — Recharge d'énergie (`560f27b`)

- **Fichiers créés / modifiés** :
  - [`src/game/d100/energy.ts`](../../src/game/d100/energy.ts) (`ENERGY_RECHARGE_AP_COST = 2`, `ENERGY_RECHARGE_FRACTION = 0.4`, `computeRechargeGain`, `canRechargeEnergy`, `applyEnergyRecharge`, `applyTurnEnergyDrain`).
  - [`src/game/d100/index.ts`](../../src/game/d100/index.ts), [`src/game/types.ts`](../../src/game/types.ts), [`src/game/actions.ts`](../../src/game/actions.ts), [`src/game/engine.ts`](../../src/game/engine.ts), [`src/game/ai.ts`](../../src/game/ai.ts).
  - [`src/utils/uxHelpers.ts`](../../src/utils/uxHelpers.ts), [`src/utils/actionVariants.ts`](../../src/utils/actionVariants.ts), [`src/components/MobileControls.tsx`](../../src/components/MobileControls.tsx), [`src/pages/SettingsPage.tsx`](../../src/pages/SettingsPage.tsx).
  - Tests : [`src/game/d100/__tests__/energy.test.ts`](../../src/game/d100/__tests__/energy.test.ts) (4 tests), [`src/components/__tests__/combatModelSwitch.test.ts`](../../src/components/__tests__/combatModelSwitch.test.ts).
- **Ce qui est démontré** :
  - Gain `+40 %` de `maxEnergy` plafonné à `maxEnergy`, coût `2` PA, refus sur `LIGHT` (`maxEnergy = 0`), refus si batterie pleine, refus en D6, refus pendant `empDisabled = true`, compatibilité avec `energyDrainPerTurn`, et réactivation effective d'une armure vidée (`energy: 0 → > 0` restaurant `isPowered`, force, esquive et initiative dans `computeEffectiveStats`).
  - `npm run lint`, `npm test` (`72` fichiers / `608` tests), `npm run build` verts.

### Étape 4 — Mesure, ajustements et stabilisation du harnais (`aaa5e34`, `5b1d246`)

- **Ajustements documentés** (`aaa5e34`) :
  - À l'Itération 0 (`COVER_PENALTIES: 0/10/20`, `BLEED: 3 PV × 2`), `proc-3` (`BOX_RETRIEVAL`) tombait à `37,5 %` (`-17,5 pts` vs D6 `55,0 %`), alors que le d100 global était à `61,9 %`.
  - Cause identifiée : faux positif de couvert axial aux carrefours en T (cloison latérale asymétrique comptée même quand la case précédente était elle-même bordée d'une cloison) et cumul `BLEED` à `6` PV/tour sur des contrats longs de 11–12 tours.
  - Réglage retenu en 2 itérations : correction du couvert en carrefour en T (`cover.ts`), paliers `COVER_PENALTIES = 0 / 5 / 12`, et `BLEED` à `2` PV/tour (`REFRESH`, `maxStacks: 1`).
  - Mesure appariée finale (`node scripts/calibrate-d100.mjs --model=both`) : D6 = `64,1 %`, d100 = `62,2 %` (`-1,9 pt`), max = `10,0 pts` (`proc-1`, `proc-3` remonté à `47,5 %` / `-7,5 pts`), ratio temps `1,05×`.
- **Correction du harnais** (`5b1d246`) :
  - [`src/game/sim/calibration.ts`](../../src/game/sim/calibration.ts) : `timing` optionnel et `stripCalibrationTiming(report)` pour écrire des JSON sans temps machine dans `docs/calibrage/`.
  - [`scripts/calibrate-d100.mjs`](../../scripts/calibrate-d100.mjs) : option `--no-write` + écriture par défaut sans `timing` (tout en affichant les timings réels en console). Vérifié par [`src/game/__tests__/calibration.test.ts`](../../src/game/__tests__/calibration.test.ts) et par exécution CLI laissant `git status --porcelain` propre.

---

## Réserves honnêtes et ce qui reste ouvert

1. **Verrou anti-soin de `ANNIHILATION`** : `ANNIHILATION` applique bien `3` points d'usure d'intégrité par tour et expose le prédicat pur `isHealingBlocked`, mais le jeu ne comporte pas encore d'action de soin ou de régénération en mission ; son effet sur le blocage de soin reste donc latent.
2. **IA Ferrailleurs (`salvagerAi.ts`)** : conformément à la séparation de périmètre, les heuristiques d'IA des Ferrailleurs n'ont pas été réécrites pour déclencher automatiquement `RECHARGE_ENERGY` en simulation ; l'action reste une décision tactique du joueur. Sur des parties de 7 à 13 tours avec `2–6` ÉN drainées par tour, la réserve initiale (`100–180` ÉN) n'est pas épuisée passivement sans attaque IEM ennemie.
3. **Effet net sur la difficulté** : le lot rend le modèle d100 légèrement plus exigeant (`-1,5 pt` vs le `63,7 %` initial, notamment sur les missions longues d'extraction comme `proc-3`), en raison de l'attrition par `BLEED` et du malus de couvert en angle/porte.
4. **Changement de munition en partie** : comme signalé dans `SettingsPage`, le sélecteur de munitions alternatives en cours de partie reste hors périmètre de ce lot.
