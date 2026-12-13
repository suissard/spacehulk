# Précision, stabilisateurs, quart de tour gratuit et unification des déblocages

Ce document fixe les règles exactes, les points d'application uniques et les choix d'équilibrage issus de la mission `feat/precision-equilibrage` (base `main` = `98b0a87`).

## 1. Précision des Ferrailleurs : `+20` points additifs

### Sémantique retenue et justification
- **Choix : `+20` points additifs** (`SALVAGER_PRECISION_BONUS = 20` dans `src/game/d100/resolver.ts`), et **non** `+20 %` relatif.
- **Effet chiffré** : une chance de touche brute de `50 %` passe à `70 %` avant écrêtage `[5, 95]` (tandis qu'un `+20 %` relatif ne l'aurait montée qu'à `60 %`).
- **Justification sur l'équilibrage** :
  1. Le système d100 exprime déjà l'intégralité de ses modificateurs en points de pourcentage additifs (`rangedSkill`, `meleeSkill`, `accuracyMod`, `Tir Soutenu +10`, couvert `PARTIAL -10` / `FULL -20`, affinités `±5`, vétérans `+2/+4/+6`). Un bonus additif garantit une lecture directe et cohérente par le joueur.
  2. La réduction d'escouade de 5 à 3 Ferrailleurs avait fait chuter `W` à `5,8 %` (`15/18` missions `< 15 %` sur l'évaluateur parallèle actuel). Un simple `+20 %` relatif n'apporte que `+10` à `+13` points sur les profils standard (`rangedSkill` ~55–65), insuffisant pour rétablir la létalité ; `+20` points redresse nettement les probabilités sans toucher au vivier tout en restant contenu par le plafond `95 %` et la règle d'échec critique (`R >= 96`).

### Point d'application unique et non-cumul
- `CharacterBody.faction` (`'SALVAGER' | 'SPORED'`) identifie les profils Ferrailleurs (`salvager_standard`, `salvager_foreman` dans `src/game/d100/catalogs.ts`).
- `getHitPreview` (`src/game/d100/resolver.ts`) est **l'unique endroit** qui applique `SALVAGER_PRECISION_BONUS` (`+20` pour `faction === 'SALVAGER'`), tant en `RANGED` qu'en `MELEE` (toutes armes, tous profils).
- En `RANGED`, le bonus est additionné **à l'intérieur de la parenthèse** avant `* accuracyMultiplier` (`×0,5` sur `SHOOT_AND_MOVE`), ce qui évite un plancher artificiellement élevé en tir en mouvement.
- **Vérification de non-cumul** : l'État d'Alerte (`OVERWATCH`), le Chalumeau Purgeur (`fireTorchAt`), le tir à bout portant (`coverPenalty = 0` au contact) et `buildD100TargetPreview` appellent tous `resolveAttack` / `getHitPreview` sans bonus supplémentaire.
- **Visibilité UI** : `getSalvagerPrecisionSummary` (`src/game/d100/adapter.ts`) interroge `getHitPreview` pour afficher la touche nominale actualisée et le détail (`+20 % Ferrailleur` + bonus d'armure) dans `UnitDetailSheet` et `SquadRosterSection`, tandis que `D100TargetPreview` reflète directement `hitThreshold`.

---

## 2. Armures : stabilisateurs de recul (`+10` / `+20` points)

Chaque châssis d'armure apporte désormais **un unique bonus de stabilisation du recul** (`stabilizerBonus` dans `ARMOR_CATALOG`, répliqué sur `PoweredArmor.stabilizerAccuracyBonus` dans `D100_ARMORS` et validé dans `validateArmor`) appliqué sur les attaques à distance (`RANGED`) et **cumulé** avec le bonus général de `+20` points :

| Armure | PA / Palier | Stabilisateur | Raison affichée (1 ligne) | Cumul Ferrailleur (Tir) |
| :--- | :--- | :--- | :--- | :--- |
| `LIGHT` (« Pétrel ») | 5 PA · Léger (`servoTier: 0`) | **+10 %** | Stabilisation du recul (châssis léger) | **+30 pts** |
| `MEDIUM` (« Bastion ») | 4 PA · Standard (`servoTier: 1`) | **+10 %** | Stabilisation du recul (châssis standard) | **+30 pts** |
| `HEAVY` (« Cargo MK-IV ») | 4 PA · Massif (`servoTier: 2`) | **+20 %** | Stabilisation du recul renforcée (armure massive) | **+40 pts** |
| `SUPER_HEAVY` (« Colosse ») | 4 PA · Super-massif (`servoTier: 3`) | **+20 %** | Stabilisation du recul renforcée (armure super-massive) | **+40 pts** |

- `HEAVY` et `SUPER_HEAVY` appartiennent au même palier de masse lourd (`salvagerArmor: 2`, pas de traversée d'allié, bruits de pas lourds) et reçoivent donc toutes deux `+20 %`.
- Aucune donnée d'armure antérieure ne modélisait de stabilisation du recul : ce champ unique remplace toute règle éparse éventuelle et n'est appliqué qu'une seule fois dans `getHitPreview`.
- Les fiches d'armure (`ArmorArmory`, `ArmorDetailModal` via `getArmorStatRows`, `SquadArmorySection`, `MemberEquipmentPickerModal` via `memberEquipmentFilter.ts`, `encyclopediaModel.ts`) affichent ce bonus et sa raison en une ligne.

---

## 3. Premier quart de tour gratuit

- **Règle** : lors de son tour d'activation, le **premier changement de direction** (`TURN`, ±90°) d'un Ferrailleur coûte **0 PA**. Le deuxième quart de tour et les suivants dans la même activation restent payants (**1 PA**).
- **Exception** : l'armure la plus massive (`SUPER_HEAVY` « Colosse », 4 PA, `freeFirstTurn: false` dans `ARMOR_CATALOG`) **paie 1 PA** dès le premier quart de tour.
- **Conditions exactes (`canSalvagerUseFreeTurn` dans `src/game/actions.ts`)** :
  - hors fenêtre de réaction (`!state.reaction`, les réactions continuent de coûter `1 PC`) ;
  - activation non clôturée (`salvager.activation !== 'DONE'`, empêchant un pivot gratuit à `0 PA` après `OVERWATCH` ou `GUARD`) ;
  - quota non encore utilisé dans cette activation (`!salvager.freeTurnUsed`, mis à `false` dans `startMission` et réinitialisé à chaque début de tour dans `beginSalvagerTurnCore`) ;
  - `hasFreeFirstQuarterTurn(armorId) === true`.
- **Synchronisation aperçu / IA / contrôles** :
  - `exploreSalvagerGraph` (`src/game/movePreview.ts`) et `planPath` (`src/game/salvagerAi.ts`) étendent l'espace d'états de `(x, y, dir)` à `(x, y, dir, freeUsed)` (`0 | 1`). Un pas latéral (`TURN + FWD`) est planifié et facturé exactement `0 + 1 = 1 PA` tant que le premier pivot est disponible, puis `1 + 1 = 2 PA` ensuite.
  - `salvagerMoveToTile` (`src/game/engine.ts`) consomme `getSalvagerTurnCost` en miroir strict de l'aperçu.
  - `MobileControls.tsx` et `uxHelpers.ts` utilisent `getActionCostForSalvager(state, m, 'TURN')` pour afficher `0 PA` tant que la gratuité est active.
  - `STANCE_SAFE` (`OVERWATCH`, `GUARD`, `UNJAM`, `SPEND_CP`) et le maintien/rupture du `Tir Soutenu` et de l'orientation post-tir restent inchangés.

---

## 4. Cause racine et correction du bug de déblocage (« visible mais non achetable »)

### Causes racines identifiées
1. **Deux progressions concurrentes** : `SquadPage.tsx`, `MemberEquipmentPickerModal.tsx`, `KitArmory.tsx` (`describeLoadoutUnlockRequirement`), `CampPage.tsx` et `EndDialog.tsx` lisaient la progression locale (`usePlayerProfile().progression`), alors que `ArmorArmory.tsx`, `WorkshopPage.tsx` et les achats serveur/contexte (`useEconomyContext`) validaient contre `shopProgression` (`validatedMissions`). Dès qu'elles divergeaient, du matériel apparaissait débloqué à l'écran mais échouait à l'achat.
2. **Désynchronisation du préfixe historique `role:*`** : `useEconomyContext.ts` et les écrans d'escouade transmettaient `purchasedLoadouts` (`role:*` issu de `economy.purchasedIds`) à `isLoadoutUnlocked(...)`, alors que `isRoleUnlockedForKits` (`src/economy/rules.ts` et `server/pb_hooks/economy.pb.js`) l'ignore volontairement.
3. **Calculs dupliqués entre affichage et achat** : `getFilteredMemberWeapons`, `getFilteredMemberArmors`, `ArmorArmory`, `KitArmory`, `evaluateArmorPurchase`, `evaluateKitPurchase`, `getShopItemState` (`src/game/shop.ts`) et `getShopItemMetaState` (`src/economy/catalogMeta.ts`) réimplémentaient séparément les conditions, et `MemberEquipmentPickerModal` désactivait le bouton `Acheter` sans afficher la raison quand `!opt.canBuyNow`.

### Fonction unique retenue
- **`src/economy/unlockCore.ts`** (`computeConsumableUnlockState`, `computeShopUnlockState`, `isConsumableRoleUnlocked`, `progressionFromKeys`) centralise la logique pure (partagée avec le bundle serveur `server/pb_hooks/lib/economy.cjs` via `npm run build:hooks`).
- **`src/economy/unlockState.ts`** expose la fonction unique **`getEquipmentUnlockState(target, ctx)`** utilisée par l'affichage et le filtrage (`ArmorArmory`, `KitArmory`, `memberEquipmentFilter.ts`), tandis que `evaluateArmorPurchase`, `evaluateKitPurchase`, `isRoleUnlockedForKits`, `getShopItemMetaState` et `getShopItemState` délèguent au même moteur.
- Les trois états retournés sont : `owned` (standard gratuit, cosmétique acquis ou stock présent/plein), `unlocked` (prérequis satisfaits, `canBuy` vérifié avec code et motif explicite), et `locked` (cadenas `🔒` + `Débloqué au contrat N`).
- Tous les écrans escouade/armurerie/atelier consomment désormais `shopProgression` (égale à `progression` en mode local, préservant intégralement la progression existante et les armures déjà acquises).

---

## 5. Chronologie des missions centrée & versionnement

- `src/pages/missionsTimeline.ts` expose `computeCenteredTimelineScrollLeft(metrics)` et `src/pages/MissionsPage.tsx` attache un `ref` à `[data-timeline-track="true"]` avec recentrage automatique au montage, à chaque changement de `viewCenterIndex` / `currentIndex` / catalogue, et sur `ResizeObserver` (`max-sm:px-[calc(50%-92px)]` sur mobile et `first:ml-auto last:mr-auto` sur grand écran). La navigation clavier (`ArrowLeft`/`ArrowRight`/`Home`/`End`) et le retour historique (`← Historique` / `★ Carte N`) restent intacts.
- **`balanceHash` / `generatorVersion`** : `GENERATOR_VERSION` reste à `'2.0.0'` (géométrie inchangée à 3 Ferrailleurs). `buildDefaultBalanceTables()` (`src/game/balanceHash.ts`) inclut explicitement `salvagerPrecisionBonus`, `faction`, `stabilizerBonus`, `freeFirstTurn` et `stabilizerAccuracyBonus`, portant `computeBalanceHash()` à **`3c7b4d7f0bf7f115`**. `public/seed_catalog.json` (`balanceHash: f41e1e776205f530`, `generatorVersion: 1.0.0`) est bien détecté comme périmé (`STALE_BALANCE_HASH` / `STALE_GENERATOR_VERSION`).
