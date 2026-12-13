# Correctif de progression de campagne — Règles et architecture

## 1. Cause racine

Trois verrous indépendants dans `src/hooks/useGameSession.ts` empêchaient l'avancement de `campaignIndex` après une victoire dès que le catalogue n'était pas actif et valide :

1. **Dépendance à la préférence `useSeedCatalog`** : si l'utilisateur passait en mode standard (`useSeedCatalog = false`), l'index de campagne n'était jamais incrémenté.
2. **Dépendance au chargement du catalogue (`campaignCatalog`)** : sans fichier `seed_catalog.json` chargé (`null`), la garde bloquait toute progression.
3. **Dépendance à `seq.source === 'catalog'`** : dans le cas réel actuel (`public/seed_catalog.json` en `generatorVersion = "1.0.0"` face à `GENERATOR_VERSION = "2.0.0"`), `validateSeedCatalog` classe le catalogue comme périmé et `generateCampaignSequence` renvoie `source: 'fallback'` (`cards: []`). La garde bloquait donc systématiquement `setCampaignIndex`.

À cela s'ajoutait une **désynchronisation entre `HomePage` et `MissionsPage`** en mode repli :
- `MissionsPage` lisait `campaignIndex` via `resolveCurrentCampaignIndex` et maintenait la carte figée (ex. `Carte 5` même marquée `✓`) comme « En cours », rendant la `Carte 6` verrouillée en état `upcoming` (`aria-disabled="true"`).
- `HomePage` ignorait `campaignIndex` lorsque `campaignCard` était `null` et basculait sur `getNextUncompletedMission(progression)`, affichant seule la `Carte 6`.

---

## 2. Nouvelle règle d'avancement

Implémentée dans `src/game/campaign.ts` (`resolveCampaignAdvanceOnVictory`) et appelée dans `src/hooks/useGameSession.ts` :

- **Condition d'éligibilité unique** : la partie est **gagnée** (`gameOver.victory === true`) **et** la mission est **procédurale de campagne** (`mission.isProcedural === true && !mission.isTutorial`).
- **Indépendance totale** : l'avancement s'applique quel que soit `useSeedCatalog`, que `campaignCatalog` soit présent, absent (`null`) ou périmé, et quelle que soit la source de séquence (`'catalog'` ou `'fallback'`).
- **Formule d'avancement** (lorsque `playedIndex >= currentFrontierIndex`) :
  $$\text{nextIndex} = \max(\text{currentFrontierIndex} + 1,\ \text{playedIndex} + 1)$$
- **Monotonie stricte** : l'index ne recule jamais.

---

## 3. Ordre de priorité des sources d'identité

`resolvePlayedCampaignCardIndex` (`src/game/campaign.ts`) identifie la position 0-based `playedIndex` dans cet ordre strict :

1. **Priorité 1 — `mission.campaignCardNumber` (index 1-based explicite)**
   - S'il est un entier `>= 1`, il fait foi immédiatement (`playedIndex = campaignCardNumber - 1`), sans dépendre du chargement du catalogue ni de l'appariement par seed.
   - S'il est présent mais invalide (non entier, `<= 0`, `NaN`), l'identification échoue avec avertissement (on ne tente pas de deviner).
2. **Priorité 2 — Appariement par `seed` (`mission.seed ?? mission.missionNumber`) sur la séquence unifiée**
   - Utilisé uniquement lorsque `campaignCardNumber` est absent (anciennes sauvegardes, liens `?seed=...`, tests directs).
   - La séquence est construite par `buildCampaignSequenceForContext` avec exactement les mêmes paramètres (`curve`, `ladder`, `computeCampaignSequenceLength`) côté `useGameSession`, `MissionsPage` et `HomePage`.
   - En mode `'catalog'` : vérifie d'abord la carte à `currentCampaignIndex`, puis recherche une occurrence unique dans `sequence.cards`.
   - En mode `'fallback'` (repli générateur) : la carte `i` ayant `seed === i + 1`, une seed entière dans `1..sequenceLength` identifie `playedIndex = playedSeed - 1`.
   - Si `useSeedCatalog` est actif et que `campaignCatalogLoaded` est encore `false` lors d'un `GAMEOVER` sans `campaignCardNumber`, l'effet attend la résolution du chargement du catalogue avant de conclure (pour éviter une fausse non-identification).

---

## 4. Cas où l'on n'avance pas (et pourquoi)

| Cas | Comportement | Justification |
| :--- | :--- | :--- |
| **Défaite** (`SQUAD_WIPED`, `TURN_LIMIT`, `FAILED_EXTRACTED`) | `campaignIndex` inchangé | Le joueur doit pouvoir rejouer la même carte jusqu'à la réussir. |
| **Mission non procédurale** (tutoriel `isTutorial`, mission statique / éditeur) | `campaignIndex` inchangé (`NOT_PROCEDURAL`) | Les formations et cartes hors campagne ne font pas partie de la frise de contrats. |
| **Rejeu d'une carte passée** (`playedIndex < currentFrontierIndex`) | `campaignIndex` inchangé (`REPLAY_PAST_CARD`) | Rejouer une carte antérieure pour le butin ou un record ne doit ni faire reculer l'index, ni faire sauter la carte « En cours ». |
| **Carte non identifiable avec certitude** (seed absente, invalide, introuvable dans le catalogue, ambiguë hors index courant, ou hors `1..sequenceLength` en repli) | `campaignIndex` inchangé (`UNIDENTIFIABLE`) + `console.warn` | Mieux vaut figer la progression et journaliser un avertissement que sauter des cartes silencieusement. |

---

## 5. Cohérence immédiate de l'interface (`HomePage` ⇄ `MissionsPage`)

- **Séquence mutualisée** : `computeCampaignSequenceLength` et `buildCampaignSequenceForContext` garantissent une longueur et des cartes strictement identiques entre `useGameSession`, `MissionsPage` et `HomePage`.
- **Résolution unique du point courant** : `HomePage` utilise désormais `resolveCurrentCampaignIndex` (comme `MissionsPage`) en mode catalogue **et** en mode repli, et persiste `campaignIndex` au lancement.
- **Mise à jour immédiate et recentrage** : dès que `setCampaignIndex` met à jour `UiPreferencesContext` après une victoire, `MissionsPage` recalcule `currentIndex`, met à jour `viewCenterIndex` / `focusedIndex` via son effet dédié, recentre la frise sur la nouvelle carte courante et la rend jouable au premier clic (`★ Carte N+1 · En cours`).
