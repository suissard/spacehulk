# Compte rendu — Correctif de progression de campagne

- **Branche** : `fix/progression-campagne` (depuis `main` = `9d4ce8c`)
- **Date** : 2026-12-15
- **Commits** :
  - `fix(campagne): débloquer la progression sans dépendre du catalogue ni des préférences`
  - `test(campagne): couvrir la progression sans/avec catalogue, les défaites, l'égalité de séquence et l'UI`
  - `docs(campagne): documenter la cause racine, la règle d'avancement et le compte rendu`

---

## 1. Reproduction du bug

1. Le catalogue embarqué (`public/seed_catalog.json`) porte `generatorVersion = "1.0.0"`, alors que le code actif porte `GENERATOR_VERSION = "2.0.0"`.
2. `generateCampaignSequence` détecte la péremption et renvoie `source: 'fallback'` (`cards: []`).
3. Sur `MissionsPage`, le joueur lance la `Carte 5` (`campaignIndex` fixé à `4`, `campaignCardNumber = 5`) et remporte la mission.
4. Dans `src/hooks/useGameSession.ts`, la garde `useSeedCatalog && campaignCatalog && seq.source === 'catalog'` échoue : `setCampaignIndex(5)` n'est jamais appelé.
5. Au retour sur `MissionsPage`, `campaignIndex` reste `4` : la `Carte 5` reste « En cours » (avec `✓`) et la `Carte 6` reste verrouillée dans l'horizon `upcoming` (non cliquable), alors que `HomePage` (qui contournait `campaignIndex` via `getNextUncompletedMission`) proposait seule la `Carte 6`.

---

## 2. Correctif appliqué

- **`src/game/campaign.ts`** :
  - Ajout de `normalizeCampaignIndex`, `computeCampaignSequenceLength`, `buildCampaignSequenceForContext`, `resolveCurrentCampaignIndex`, `resolvePlayedCampaignCardIndex` et `resolveCampaignAdvanceOnVictory`.
  - Priorité d'identification : `campaignCardNumber` (1-based) > appariement par `seed` sur la séquence générée avec paramètres identiques.
  - Blocage sûr (sans avancer + `console.warn`) si la carte jouée n'est pas identifiable avec certitude, et préservation de la frontière en cas de rejeu d'une carte passée.
- **`src/hooks/useGameSession.ts`** :
  - Suppression des verrous `useSeedCatalog`, `campaignCatalog` et `seq.source === 'catalog'` pour l'avancement de campagne après victoire procédurale.
  - Ajout de `campaignCatalogLoaded` et séparation de `campaignAdvancedRef` / `preVictoryProgressionRef` : si une mission sans `campaignCardNumber` termine avant la fin du chargement asynchrone du catalogue (avec `useSeedCatalog = true`), l'avancement attend la résolution du catalogue sans bloquer les missions portant `campaignCardNumber` ni dupliquer `recordVictory`.
  - Alignement de `startNextTutorialMission` et `startNextProceduralMission` sur `buildCampaignSequenceForContext` et `resolvePlayedCampaignCardIndex`.
- **`src/pages/missionsTimeline.ts`, `src/pages/MissionsPage.tsx`, `src/pages/HomePage.tsx`** :
  - Mutualisation de `buildCampaignSequenceForContext` et `resolveCurrentCampaignIndex` entre Accueil, Contrats et Session.
  - `HomePage` et `MissionsPage` proposent désormais la même carte prochaine dans tous les modes (catalogue valide, périmé, absent, ou préférence standard).

---

## 3. Tests ajoutés

- **`src/hooks/__tests__/campaignProgression.test.ts`** (8 tests) :
  1. Victoire sans catalogue (`campaignCatalog = null`, avec `useSeedCatalog` actif ou inactif) → avance l'index de 1.
  2. Victoire avec catalogue périmé (`public/seed_catalog.json` v1.0.0) → avance l'index de 1.
  3. Victoire avec catalogue valide (`source === 'catalog'`), via `campaignCardNumber` et via `seed` seule → avance l'index de 1.
  4. Défaites (`SQUAD_WIPED`, `TURN_LIMIT`, `FAILED_EXTRACTED`) → index inchangé.
  5. Missions non procédurales (tutoriel, statique) → index inchangé.
  6. Égalité stricte de la séquence sur 20 positions entre `useGameSession` et la page Contrats avec courbe et échelle personnalisées.
  7. Garde-fous d'identité : priorité `campaignCardNumber > seed`, rejeu de carte passée sans recul ni saut, mission non identifiable figée avec `console.warn`.
  8. Valeur initiale `campaignIndex === null` de `UiPreferencesProvider`.
- **`src/pages/__tests__/campaignProgressionUi.test.ts`** (2 tests) :
  - `7a` : Page Contrats montée au préalable (et décalée dans l'historique), victoire réelle via `MOVE_SALVAGER` vers l'extraction en mode catalogue périmé → sans rechargement manuel, `MissionsPage` se recentre sur `Carte 6` (« ★ Carte 6 · En cours ») et le bouton `▶ Jouer Carte 6` déploie `Carte 6` au premier clic.
  - `7b` : Parité stricte entre `HomePage` et `MissionsPage` sans catalogue, avec catalogue périmé et avec catalogue valide.

---

## 4. Limites connues

- **Sauvegarde antérieure déjà décalée** : si un joueur avait déjà validé des missions avant le correctif via `HomePage` tandis que `campaignIndex` était resté figé à un index inférieur dans `localStorage`, la prochaine victoire depuis cet index le fera avancer de 1 (ou jusqu'à `campaignCardNumber` joué), sans réécrire rétroactivement l'historique sans action du joueur.
- **Missions sans `campaignCardNumber` jouées sous catalogue puis rechargées en mode repli** : si une mission lancée via catalogue (ex. `seed = 2031`) sans `campaignCardNumber` est terminée alors que le catalogue est devenu absent ou périmé, l'appariement par seed en mode repli (`1..sequenceLength`) refuse prudemment d'avancer et émet un avertissement plutôt que de sauter à l'index `2031`. Toutes les missions lancées depuis `HomePage`, `MissionsPage` ou `EndDialog` portent désormais explicitement `campaignCardNumber`, ce qui écarte ce cas en usage normal.
