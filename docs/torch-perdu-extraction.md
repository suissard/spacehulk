# Perte du chalumeau → objectif impossible → extraction de secours

Ce document décrit les règles, états et issues introduits sur la branche `feat/torch-perdu-extraction` afin que la perte du dernier opérateur thermique en mission `PURGE_ROOM` ne provoque plus une défaite immédiate (`TORCH_LOST`), mais rende l'objectif impossible et ouvre un repli d'urgence vers la zone d'extraction (`FAILED_EXTRACTED`).

---

## 1. Machine à états de fin de contrat

```text
IN_PROGRESS
  ├──(objectif principal rempli)──────────────────────▶ OBJECTIVE_COMPLETE ──(1 Ferrailleur en zone)──▶ VICTORY (victoire)
  │
  ├──(dernier chalumeau perdu en PURGE_ROOM, hors tuto)──▶ OBJECTIVE_IMPOSSIBLE (reason: TORCH_LOST)
  │                                                          ├──(1 Ferrailleur en zone)──▶ FAILED_EXTRACTED (échec, survivants saufs)
  │                                                          ├──(escouade décimée)─────▶ SQUAD_WIPED (défaite)
  │                                                          └──(limite de tours)────────▶ TURN_LIMIT (défaite)
  │
  ├──(dernier chalumeau perdu en Tuto IV)─────────────▶ TORCH_LOST (défaite immédiate)
  ├──(escouade décimée)───────────────────────────────▶ SQUAD_WIPED (défaite)
  └──(limite de tours dépassée)───────────────────────▶ TURN_LIMIT (défaite)
```

### État sérialisé (`GameState`)

Dans [`src/game/types.ts`](../src/game/types.ts) :

- `ObjectiveImpossibleReason = 'TORCH_LOST' | 'BLACK_BOX_LOST' | 'INSUFFICIENT_RESOURCES'` : type extensible des raisons d'impossibilité d'objectif.
- `GameOverOutcome = 'VICTORY' | 'FAILED_EXTRACTED' | 'SQUAD_WIPED' | 'TURN_LIMIT' | 'TORCH_LOST'` : issue explicite stockée dans `GameOverInfo.outcome` (avec `reason?: ObjectiveImpossibleReason` optionnel).
- `GameState.objectiveImpossible?: boolean` : initialisé à `false` dans [`startMission`](../src/game/engine.ts), positionné à `true` par `markObjectiveImpossible` dans [`src/game/victory/index.ts`](../src/game/victory/index.ts) lorsque l'événement `SALVAGER_DEATH` élimine le dernier Ferrailleur équipé d'une arme de zone thermique (`hasLivingTorchOperator(state) === false`) avant l'achèvement des secteurs.
- `GameState.objectiveImpossibleReason?: ObjectiveImpossibleReason | null` : initialisé à `null`, positionné à `'TORCH_LOST'`.

### Ordre d'évaluation et gardes (`evaluateEndConditions`)

1. **`SQUAD_WIPED` prioritaire** : si le dernier Ferrailleur vivant tombe (même s'il porte le chalumeau), `markObjectiveImpossible` n'est pas déclenché (`!state.salvagers.some((m) => m.alive)`) et [`squadWiped`](../src/game/victory/squadWiped.ts) conclut immédiatement en `SQUAD_WIPED`.
2. **Objectif déjà accompli** : si `state.objectiveComplete === true`, perdre Zora ne rend pas la mission impossible (`markObjectiveImpossible` ignore l'événement) ; la victoire reste acquise dès l'extraction.
3. **Transition sans fin de partie** : lorsque au moins un autre Ferrailleur survit, `objectiveImpossible` et `objectiveImpossibleReason: 'TORCH_LOST'` sont posés sans déclencher `GAMEOVER`. La phase en cours (`SALVAGERS` ou `SPORED`) continue normalement.
4. **Exception documentée — Tutoriel IV (`isTutorial === true`)** : dans [`torchLost.ts`](../src/game/victory/torchLost.ts), `applies` est restreint à `mission.winType === 'PURGE_ROOM' && Boolean(mission.isTutorial)`. Le module d'apprentissage `tuto4` (dépourvu de boucle d'extraction et où les alliés démarrent sur les tuiles `4`) conserve donc la défaite immédiate `TORCH_LOST`.
5. **Extraction de secours (`FAILED_EXTRACTED`)** : [`extractOnImpossible`](../src/game/victory/extractAfterObjective.ts) (`id: 'FAILED_EXTRACTED'`, écoutant `MOVE`, `KILL`, `TORCH`, `TURN_END`, `SEAL_SPAWN`) conclut dès qu'un Ferrailleur vivant se tient dans `getEffectiveExtractionZone(state)` avec `state.objectiveImpossible === true` et `!state.objectiveComplete` :
   - `victory: false` ;
   - `outcome: 'FAILED_EXTRACTED'` ;
   - `reason: state.objectiveImpossibleReason ?? undefined`.
   - Évalué **avant** [`turnLimit`](../src/game/victory/turnLimit.ts) dans `END_RULES`, afin qu'un survivant rejoignant la zone lors du dernier tour valide son repli plutôt que de subir `TURN_LIMIT`.

---

## 2. Décision sur les survivants, le butin et les primes

### Survivants et matériel

- **Les survivants comptent comme survivants** : seuls les Ferrailleurs tombés au combat (`alive === false`) sont comptabilisés en pertes (`salvagersLost` dans [`runMatch.ts`](../src/game/sim/runMatch.ts), `salvagersAlive` dans [`useGameSession.ts`](../src/hooks/useGameSession.ts)).
- **Matériel conservé** : en échec (`victory === false`), `useGameSession` appelle `recordDefeat(params)` avec `salvagersAlive`, `survivingKits` et `survivingArmors`. Côté local comme côté serveur (`/api/economy/missions/fail` dans [`server/pb_hooks/economy.pb.js`](../server/pb_hooks/economy.pb.js)), les dotations d'armes et d'armures des survivants extraits sont restituées au stock.

### Primes, progression, données de combat et butin

Conformément aux règles existantes du jeu pour toute défaite (`gameOver.victory === false`) :

1. **Aucune prime de contrat** : `recordVictory` et `/api/economy/missions/complete` ne sont jamais appelés. Le contrat n'est pas validé dans `ProgressionData` et aucun Crédit de Salvage `¤` n'est versé.
2. **Aucune donnée de combat vétéran** : [`computeMissionCombatData`](../src/game/veterans.ts) retourne `0` donnée lorsque `!state.gameOver?.victory`.
3. **Butin ramassé perdu** : [`getExtractedLoot`](../src/game/loot.ts) exige `Boolean(state.gameOver?.victory)` et retourne `{ items: [], kinds: [], totalCredits: 0 }` pour toute défaite, y compris `FAILED_EXTRACTED`.

**Justification** : permettre de conserver le butin lors d'un `FAILED_EXTRACTED` créerait une faille économique (« entrer, ramasser une relique, laisser tomber le porteur du chalumeau et s'extraire au tour 2 sans accomplir le contrat »), en contradiction directe avec [`docs/loot-et-veterans.md`](./loot-et-veterans.md). L'extraction de secours sauve les **hommes et leur équipement**, jamais la **prime ni le gain de contrat**.

---

## 3. Interface utilisateur et sauvegarde

### HUD, plateau et bilan

- **Résumé d'objectif ([`getObjectiveSummary`](../src/utils/uxHelpers.ts))** : lorsque `state.objectiveImpossible` est vrai, retourne `"Mission perdue (Chalumeau perdu) — repli vers la zone d'extraction"`.
- **HUD ([`Hud.tsx`](../src/components/Hud.tsx))** : affiche un badge orange `⚠️ Repli survie` devant le résumé d'objectif dès `objectiveImpossible` (hors tutoriels), et le badge de phase `REPLI SURVIE` / `REPLI` lorsque `gameOver.outcome === 'FAILED_EXTRACTED'`.
- **Plateau ([`drawBoard.ts`](../src/render/drawBoard.ts))** : active le contour pulsé de la zone d'extraction avec le libellé `REPLI DE SECOURS`.
- **Bilan ([`EndDialog.tsx`](../src/components/EndDialog.tsx))** : affiche le titre `CONTRAT ÉCHOUÉ` (jamais une victoire déguisée), l'icône `🛡️` et un encart précisant le nombre de survivants sauvés (`X/5 Ferrailleur(s) sauvé(s) · aucune prime de contrat versée`).

### Sauvegarde et rétrocompatibilité ([`src/utils/savegame.ts`](../src/utils/savegame.ts))

- **Aller-retour JSON** : `serializeGame` et `parseSavedSession` valident et préservent `objectiveImpossible` et `objectiveImpossibleReason` contre la liste des raisons autorisées.
- **Anciennes sauvegardes** :
  - Si `objectiveImpossible` est absent mais qu'un opérateur thermique est vivant (ou sur un autre `winType`), l'état est chargé tel quel sans mutation parasite.
  - Si une ancienne sauvegarde `PURGE_ROOM` hors tutoriel (sans `objectiveImpossible` ni `objectiveComplete`) n'a plus aucun opérateur thermique vivant mais au moins un survivant, `parseSavedSession` hydrate `objectiveImpossible: true`, `objectiveImpossibleReason: 'TORCH_LOST'`, journalise la consigne de repli et reconstruit `mission.extractionZone` depuis les tuiles `4` si nécessaire.

---

## 4. IA d'escouade et statistiques de simulation

### IA d'escouade ([`src/game/salvagerAi.ts`](../src/game/salvagerAi.ts))

- `isEmergencyRetreating(state)` est propagé dans `Ctx.emergencyRetreating`.
- **Rupture du combat et repli** : tant qu'un pas de repli valide (`moveCand`) vers `extractionZone` existe, il prime sur les tirs directs, les assauts au corps-à-corps, les pivots offensifs et le désenrayement ; les détours de butin (`PICKUP_LOOT`) et la purge (`bestTorch`) sont désactivés.
- **Couverture arrière** : avec une réserve réduite à `min(stanceApReserve, 1)` (ou `0` sous pression de tours / pénalité de PA), les Ferrailleurs s'arrêtent sur les cases menacées avec de quoi tirer en opportunité ou prendre `OVERWATCH` / `GUARD` face à la menace.
- **Extraction inatteignable / encerclement** :
  - Correction d'un défaut de [`planPath`](../src/game/salvagerAi.ts) qui ignorait `!door.welded` sur les sas fermés et `getGrapplingSpored` sur les reculs interdits.
  - Si `plan === null` (extraction géométriquement coupée), `fallbackCombatGoal` oriente vers les menaces actives pour éviter tout campement indéfini.
  - Si `plan.first.kind === 'WAIT'` ou unité agrippée (`!moveCand`), les attaques et le corps-à-corps bloqué (`desperateMelee`) reprennent la priorité maximale pour briser l'encerclement.

### Agrégateur et calibration ([`src/game/sim/`](../src/game/sim/))

- `MatchOutcome` inclut `'FAILED_EXTRACTED'` (`runMatch.ts`), distinct de `'VICTORY'`, `'DEFEAT'` et `'ABORTED'`.
- `SimAggregate.outcomes` et `GroupStats` exposent `failedExtracted` (`aggregate.ts`), visualisé dans [`OutcomeBar`](../src/pages/admin/simCharts.tsx) en ambre (`Échecs extraits`) sans jamais être comptabilisé dans `win.rate` ni `win.successes`.
- [`normalizeDefeatReason`](../src/game/sim/calibration.ts) regroupe `FAILED_EXTRACTED` sous `'Extraction de secours (échec)'` et `CalibrationBucketStats` conserve ce total dans `defeats` tout en exposant `failedExtracted`.
