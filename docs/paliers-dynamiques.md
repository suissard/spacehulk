# Échelle de difficulté dynamique (`DifficultyLadder`)

Ce document spécifie la modélisation des paliers de difficulté comme une donnée réglable (`DifficultyLadder`), le recalcul à l'exécution depuis `dangerScore`, la migration des préférences et l'allongement mécanique de la campagne.

Implémentation principale :
- Modèle, validation et recalcul : [`src/game/difficultyLadder.ts`](../src/game/difficultyLadder.ts)
- Courbe et séquence de campagne : [`src/game/campaign.ts`](../src/game/campaign.ts)
- Validation et repli catalogue : [`src/game/seedCatalog.ts`](../src/game/seedCatalog.ts) et [`src/game/missionSelector.ts`](../src/game/missionSelector.ts)
- Persistance et migration : [`src/utils/preferences.ts`](../src/utils/preferences.ts)
- Éditeur Paramètres : [`src/components/DifficultyLadderEditor.tsx`](../src/components/DifficultyLadderEditor.tsx)

---

## 1. Renversement d'architecture : le score fait foi, pas le tag de baking

Historiquement, `seed_catalog.json` embarquait `difficultyTier` (`1..5`) calculé lors du baking et le jeu filtrait directement sur ce champ figé. Ce couplage empêchait toute évolution de l'échelle sans modifier le code et re-baker l'ensemble du catalogue.

**Nouvelle règle (vérité à l'exécution)** :
1. Le champ `difficultyTier` stocké dans `seed_catalog.json` devient une **information de baking** (conservée pour compatibilité, audit et affichage des rapports de baking).
2. À l'exécution, le palier d'une carte est **toujours recalculé à partir de son `dangerScore`** avec l'échelle courante (`resolveEntryTier(entry, ladder)`).
3. `entry.difficultyTier` ne sert **que de repli** si `entry.dangerScore` est absent ou non fini (borné dans `[1, ladder.length]`).
4. `validateSeedCatalog` ne rejette plus une entrée dont `difficultyTier` diffère des 5 bornes historiques : la cohérence métier relève de `dangerScore` et de l'échelle active.

> **Piège évité** : aucun palier recalculé n'est écrit dans `seed_catalog.json` ni figé dans une sauvegarde. Changer l'échelle dans **Paramètres** reclasse immédiatement l'intégralité du catalogue.

---

## 2. Modèle de données et sémantique des bornes

```ts
export interface DifficultyTierStep {
  readonly key: string;       // Clé stable unique (non vide après trim)
  readonly label: string;     // Libellé affiché au joueur (non vide après trim)
  readonly minDanger: number; // Borne basse inclusive de dangerScore (>= 0)
}

export type DifficultyLadder = readonly DifficultyTierStep[];
```

### Sémantique des intervalles
Soit une échelle de longueur $N$ ($3 \le N \le 9$) avec les bornes basses $b_0 < b_1 < \dots < b_{N-1}$ :
- Pour tout indice $i \in [0, N - 2]$ (palier 1-based $i + 1$), le palier couvre l'intervalle semi-ouvert **$[b_i,\ b_{i+1}[$**.
- Le dernier palier ($i = N - 1$, palier $N$) est **ouvert vers le haut** : **$[b_{N-1},\ +\infty[$**.
- Tout score $D < b_0$ est strictement sous le seuil du premier palier (`classifyDangerScoreWithLadder` renvoie `null`). Si aucune entrée du catalogue n'atteint $b_0$, la campagne conserve une garantie défensive non vide sur l'ensemble du catalogue.

### Règles de validation stricte (`validateDifficultyLadder`)
Toute échelle éditée ou enregistrée doit satisfaire simultanément :
1. **Longueur** : $3 \le N \le 9$ (`MIN_DIFFICULTY_LADDER_LENGTH = 3`, `MAX_DIFFICULTY_LADDER_LENGTH = 9`).
2. **Clés uniques et non vides** : `step.key.trim().length > 0`, sans doublon dans l'échelle.
3. **Libellés non vides** : `step.label.trim().length > 0`.
4. **Bornes finies et strictement croissantes** : `Number.isFinite(step.minDanger) && step.minDanger >= 0` et `step.minDanger > prev.minDanger`.

Dans l'UI ([`DifficultyLadderEditor.tsx`](../src/components/DifficultyLadderEditor.tsx)), les contrôles sont **bloquants** : le bouton d'enregistrement est désactivé et `saveDifficultyLadder` refuse toute écriture tant qu'une erreur existe, avec un résumé `role="alert"` indiquant le palier et le champ en cause.

### Valeur par défaut (`DEFAULT_DIFFICULTY_LADDER`)
Strictement équivalente aux 5 paliers historiques sur $[15, 90]$ (et ouverte au-dessus de $90$) :

| Palier | Clé | Libellé | Plage de `dangerScore` |
| :---: | :--- | :--- | :---: |
| `1` | `recrue` | Recrue | `[15, 30[` |
| `2` | `standard` | Standard | `[30, 45[` |
| `3` | `veteran` | Vétéran | `[45, 62[` |
| `4` | `critique` | Critique | `[62, 78[` |
| `5` | `suicidaire` | Suicidaire | `[78, +∞[` |

---

## 3. Branchement sur la campagne et sélection équilibrée

### Progression par indice
Pour une échelle de longueur $N$ (indices $0 \dots N - 1$) et une position `pos` (`0, 1, 2, ...`) :
- Indice de base : $\text{baseIndex} = \min\left(N - 1,\ \left\lfloor \frac{\text{pos}}{\text{tierStepMaps}} \right\rfloor\right)$
- Décalage des pics : $\text{targetIndex} = \min(N - 1,\ \max(0,\ \text{baseIndex} + \text{spikeDelta}))$
- Les champs `baseTier`, `targetTier`, `resolvedTier` sont 1-based (`index + 1`).
- La durée nominale avant saturation vaut **$N \times \text{tierStepMaps}$** cartes (et $(N - 1) \times \text{tierStepMaps}$ cartes avant d'entamer le dernier palier).
- **Repli sur palier vide** : si `targetTier` ne contient aucune carte dans le catalogue (par ex. un dernier palier dont la borne dépasse le maximum du catalogue), `resolveAvailableTier` sélectionne le palier peuplé le plus proche.

### Sélection par type d'abord (`selectTypeFirstCandidate`)
À chaque position $i$ de `generateCampaignSequence` :
1. Trier les types de mission (`ALL_PROCEDURAL_WIN_TYPES`) par **effectif croissant déjà placé dans la séquence**, en évitant `prevType` (sauf pénurie réelle d'autres types) et en départageant les égalités de manière déterministe via `mixSeed`.
2. Pour le type le moins représenté, chercher d'abord une carte inutilisée au palier visé, puis tolérer un palier voisin autorisé (`±1` dans la plage admissible) avant de passer au type suivant.
3. Ainsi, sur les 200 premières cartes du catalogue actuel, aucun type ne dépasse $25\ \%$ (contre $28\ \%$ et une carte sur deux au palier 1 auparavant) et au moins 5 types distincts apparaissent dans les 20 premières cartes.

---

## 4. Persistance et migration

- Clé `localStorage` dédiée (préférence d'appareil hors session) : `terranullius_difficulty_ladder_v1` (`DIFFICULTY_LADDER_KEY`).
- **Migration ascendante** (`migrateDifficultyLadderPreference` / `loadDifficultyLadder`) :
  - Préférence absente ou ancien format sans champ `ladder` (ex. ancienne config de courbe `terranullius_campaign_curve_v1` seule) → retourne `DEFAULT_DIFFICULTY_LADDER`.
  - Donnée JSON corrompue ou échelle invalide (longueur hors $[3, 9]$, bornes décroissantes/égales, libellé vide, clé en doublon) → corrigée au chargement vers `DEFAULT_DIFFICULTY_LADDER`, jamais propagée.
- `saveDifficultyLadder(ladder)` exécute `validateDifficultyLadder(ladder)` avant toute écriture et refuse de persister une échelle invalide.

---

## 5. Exemples d'échelles et durées de campagne

Mesurés sur `public/seed_catalog.json` (`2 015` entrées, `D ∈ [15.40, 79.03]`) avec `tierStepMaps = 40` :

### Exemple A — Échelle par défaut (5 paliers)
- **Bornes** : `15, 30, 45, 62, 78`
- **Durée nominale** : `5 × 40 = 200` cartes (`160` cartes avant le dernier palier)
- **Répartition catalogue** : `119` / `283` / `620` / `987` / `6`

### Exemple B — Échelle étendue (7 paliers)
- **Paliers** : `1 Novice [15,25[`, `2 Recrue [25,35[`, `3 Standard [35,45[`, `4 Vétéran [45,55[`, `5 Critique [55,65[`, `6 Suicidaire [65,75[`, `7 Abysse [75,+∞[`
- **Durée nominale** : `7 × 40 = 280` cartes (`240` cartes avant le dernier palier)
- **Répartition catalogue** : `69` / `131` / `202` / `330` / `453` / `658` / `172`

### Exemple C — Échelle compacte (3 paliers)
- **Paliers** : `1 Initiation [15,40[`, `2 Opération [40,65[`, `3 Enfer [65,+∞[`
- **Durée nominale** : `3 × 40 = 120` cartes (`80` cartes avant le dernier palier)
- **Répartition catalogue** : `290` / `895` / `830`
