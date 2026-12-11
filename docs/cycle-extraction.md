# Cycle générique « objectif → extraction »

Ce document décrit le contrat de fin de partie unifié introduit sur la branche `feat/cycle-extraction` pour toutes les missions hors tutoriels.

---

## 1. Nouveau cycle de victoire et d'échec

Auparavant, seuls `BOX_RETRIEVAL`, `DEFEND` et les cartes où `isExtractionAtEntry === false` imposaient un repli vers une zone d'extraction après l'accomplissement de la mission ; `PURGE_ROOM`, `KILL_COUNT`, `SURVIVE_TURNS` et `ASSASSINATION`/`SECURE` (lorsque `isExtractionAtEntry !== false`) concluaient immédiatement à la réussite de l'objectif principal.

Désormais, toutes les missions procédurales et campagnes hors tutoriels obéissent au cycle unique :

```text
IN_PROGRESS ──(objectif principal rempli)──▶ OBJECTIVE_COMPLETE ──(1 Ferrailleur en zone)──▶ EXTRACTED (victoire)
     │                                               │
     ├──(escouade décimée)───────────────────────────┴──▶ SQUAD_WIPED (défaite)
     ├──(chalumeau perdu avant purge en PURGE_ROOM)──────▶ TORCH_LOST (défaite)
     └──(limite de tours dépassée)───────────────────────▶ TURN_LIMIT (défaite)
```

### Règle moteur (`requiresPostObjectiveExtraction`)

- [`requiresPostObjectiveExtraction(mission)`](file:///home/admini/spacehulk/src/game/victory/extractAfterObjective.ts) retourne `true` dès que `!mission.isTutorial && mission.winType !== 'BOX_RETRIEVAL' && mission.winType !== 'REACH_EXIT'`.
- Les règles d'objectif (`purgeRoom`, `killCount`, `surviveTurns`, `defendZone`, `assassination`, `secureSpawns`) conservent inchangée la **sémantique de condition** de chaque `WinType` (`winTarget`, brèches scellées, secteurs purgés, etc.).
- Lorsque la condition est atteinte sur une mission soumise au cycle :
  - [`evaluateEndConditions`](file:///home/admini/spacehulk/src/game/victory/index.ts) positionne `state.objectiveComplete = true` et journalise `🎯 Objectif accompli ! Repliez l'escouade vers la zone d'extraction.` sans terminer la partie ;
  - [`extractAfterObjective`](file:///home/admini/spacehulk/src/game/victory/extractAfterObjective.ts) déclenche la victoire dès qu'au moins un Ferrailleur vivant se trouve dans `getEffectiveExtractionZone(state)` (y compris dans la même évaluation si un survivant se tenait déjà dans la zone à l'achèvement de l'objectif).
- `BOX_RETRIEVAL` conserve sa règle dédiée [`boxRetrieval`](file:///home/admini/spacehulk/src/game/victory/boxRetrieval.ts) : le repli en zone d'extraction n'est validé que si le porteur de la Boîte Noire y entre vivant.

---

## 2. Zone d'extraction systématique (`isExtractionAtEntry`)

Dans [`src/game/generator/segments/assemble.ts`](file:///home/admini/spacehulk/src/game/generator/segments/assemble.ts) :

- Toute mission générée porte désormais une `extractionZone` non vide et un booléen explicite `isExtractionAtEntry`.
- Lorsque l'option `isExtractionAtEntry` n'est pas imposée par l'appelant, le générateur la tire déterministement via `createRng(mixSeed(seed, 0x3e71)).chance(0.5)` pour **tous** les types procéduraux :
  - `isExtractionAtEntry: true` : zone d'extraction confondue avec les cases de déploiement (`4`) ;
  - `isExtractionAtEntry: false` : zone d'extraction distante en bout de graphe (les cases `4` ne valident jamais l'extraction).
- Sur la référence procédurale `1..50` ([`procgenBaseline50.ts`](file:///home/admini/spacehulk/src/game/__fixtures__/procgenBaseline50.ts)), le générateur produit `24` missions à l'entrée et `26` missions à extraction distante.
- Les fallbacks ([`fallback.ts`](file:///home/admini/spacehulk/src/game/generator/fallback.ts)), l'adaptateur ([`adapter.ts`](file:///home/admini/spacehulk/src/game/generator/adapter.ts)) et l'éditeur ([`mapEditor.ts`](file:///home/admini/spacehulk/src/editor/mapEditor.ts)) garantissent également la présence d'une `extractionZone` valide.

---

## 3. Exception documentée : les tutoriels (`TUTORIAL_MISSIONS`)

Les cinq chapitres de [`src/game/tutorial.ts`](file:///home/admini/spacehulk/src/game/tutorial.ts) (`tuto1` à `tuto5`) portent tous `isTutorial: true`, ce qui désactive le repli post-objectif (`requiresPostObjectiveExtraction === false`).

**Justification** : chaque tutoriel vise l'apprentissage isolé d'une mécanique (`REACH_EXIT`, `KILL_COUNT`, `PURGE_ROOM`). Obliger le joueur à retraverser la carte jusqu'à la baie de départ après avoir abattu le dernier Sporulé (`tuto2`, `tuto3`) ou purgé la baie (`tuto4`) ajouterait des tours sans intérêt pédagogique.

---

## 4. Interface : HUD et plateau

- **HUD** : [`getObjectiveSummary`](file:///home/admini/spacehulk/src/utils/uxHelpers.ts) retourne `"Objectif accompli — rejoindre la zone d'extraction"` dès `state.objectiveComplete && requiresPostObjectiveExtraction(state.mission)`. [`Hud.tsx`](file:///home/admini/spacehulk/src/components/Hud.tsx) affiche simultanément l'icône/intitulé de l'objectif accompli et cette consigne de repli.
- **Plateau** : [`drawBoard.ts`](file:///home/admini/spacehulk/src/render/drawBoard.ts) (`drawExtractionZone`) et [`Board.tsx`](file:///home/admini/spacehulk/src/components/Board.tsx) affichent en permanence la zone d'extraction sur toute mission hors tutoriel soumise au cycle (`ZONE D'EXTRACTION`, puis `REPLI EXTRACTION` animé dès `objectiveComplete`), avec une garde défensive sur `ctx.measureText` pour les contextes canvas allégés.

---

## 5. Impact sur le budget `PA_opt` et la limite de tours

L'ajout systématique de l'étape d'extraction modifie le calcul théorique de faisabilité dans [`src/game/generator/validation.ts`](file:///home/admini/spacehulk/src/game/generator/validation.ts) :

- [`computeMissionOptimalAp`](file:///home/admini/spacehulk/src/game/generator/validation.ts) inclut désormais le coût de retour depuis les points d'objectif jusqu'aux cases d'`extractionZone` pour `PURGE_ROOM`, `ASSASSINATION` et `SECURE` dès lors que `!mission.isTutorial && mission.winType !== 'REACH_EXIT'`.
- [`validateGeneratedMission`](file:///home/admini/spacehulk/src/game/generator/validation.ts) rejette désormais toute mission hors tutoriel dépourvue d'`extractionZone` valide.
- **Ajustement de `maxTurns` pour `SECURE`** : sur une première vérification de 500 graines, l'ajout du trajet retour après le scellement de 3 à 4 brèches faisait dépasser le plafond `PA_opt <= 0.65 * PA_max` à `10 / 25` contrats `SECURE`. La formule de `maxTurns` de `SECURE` dans [`assemble.ts`](file:///home/admini/spacehulk/src/game/generator/segments/assemble.ts) a été relevée de `Math.round(16 + total * 1.8)` à `Math.round(18 + total * 1.8 + Math.max(0, winTarget - 1) * 3)`. Après cet ajustement, `500 / 500` graines et l'ensemble des 5 paliers `ASSASSINATION` / `SECURE` valident sans aucun fallback.

---

## 6. Comportement de l'IA (`salvagerAi.ts`)

Dans [`src/game/salvagerAi.ts`](file:///home/admini/spacehulk/src/game/salvagerAi.ts), l'indicateur `isExtractingAfterObjective(state)` est propagé dans le contexte décisionnel (`ctx.extractingAfterObjective`) :

- Priorité d'activation donnée au coureur le plus avancé vers l'extraction (`primaryId`).
- Désactivation immédiate des détours optionnels de butin (`isEligibleForLootDetour`, `PICKUP_LOOT`) dès `objectiveComplete`.
- Priorisation du mouvement de repli (`MOVE_TO_TILE`) sur les tirs longue distance (`chebyshev > 3`) et restriction du chalumeau aux menaces proches (`<= 2`), tout en maintenant les postures défensives (`OVERWATCH` / `GUARD` orientées vers la menace) pour couvrir les arrières.

---

## 7. Décisions de rétrocompatibilité

### Chargement d'anciennes sauvegardes (`src/utils/savegame.ts`)

Les sauvegardes antérieures au cycle d'extraction ne contiennent ni `extractionZone`, ni `isExtractionAtEntry`, ni `objectiveComplete` :

1. **Préservation d'aller-retour JSON** : si la grille possède des tuiles `4` (`deployTiles.length > 0`) et que l'objectif n'est pas encore atteint, `getEffectiveExtractionZone` déduit déjà dynamiquement la zone des tuiles `4` sans muter `mission` (garantissant l'égalité stricte `parseSavedGame(serializeGame(g)) === g`).
2. **Hydratation d'un objectif déjà accompli ou orphelin** : si au chargement d'une sauvegarde hors tutoriel `objectiveComplete` est déjà `true` ou la condition historique du `winType` est déjà remplie (ex. `kills >= winTarget`, secteurs déjà purgés, boss éliminé, brèches déjà scellées, `turn > winTarget`), [`parseSavedSession`](file:///home/admini/spacehulk/src/utils/savegame.ts) hydrate `objectiveComplete: true`, journalise la consigne de repli et renseigne `mission.extractionZone` depuis les tuiles `4` (ou à défaut les positions initiales de l'escouade / des survivants). La partie reste reprenable en phase `SALVAGERS` et se conclut normalement dès l'entrée en zone.
3. **Filet anti-blocage** : si une sauvegarde dépourvue de toute case d'extraction et de toute tuile `4` atteint [`extractAfterObjective`](file:///home/admini/spacehulk/src/game/victory/extractAfterObjective.ts) avec `objectiveComplete === true`, une extraction d'urgence valide la victoire plutôt que de bloquer la partie.

### Références de calibrage (`corpus-v1`)

Conformément aux garde-fous du projet, les références figées [`docs/calibrage/corpus-v1-d6.json`](file:///home/admini/spacehulk/docs/calibrage/corpus-v1-d6.json) et [`docs/calibrage/corpus-v1-d100.json`](file:///home/admini/spacehulk/docs/calibrage/corpus-v1-d100.json) **n'ont pas été modifiées**. L'écart mesuré par `node scripts/calibrate-d100.mjs --no-write` est publié tel quel dans le compte-rendu comparatif (taux global `91,3 %` contre `64,1 %` figé, verdict `NON ATTEINT`, et baisse ciblée de `-12,5 pts` sur `proc-2` `KILL_COUNT` sous l'effet de l'extraction obligatoire).
