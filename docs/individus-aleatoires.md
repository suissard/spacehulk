# Conception : Remplacement des rôles figés par des individus aléatoires à affinités d’armes

Date : 2026-12-04  
Branche : `feat/individus-et-armures`

## 1. Constat produit

Aujourd’hui, l’équipe de Ferrailleurs repose sur des **rôles/dotations figés** (`LoadoutId`, `ROLE_UNLOCK_SCHEDULE`, `isLoadoutUnlocked`, `purchasedLoadouts`, `getNextRoleUnlock`, `describeLoadoutUnlockRequirement`). Chaque emplacement de l’escouade choisit une arme dans une liste statique de spécialisations, sans singularité entre les membres d’équipage : deux Ferrailleurs portant le même équipement sont interchangeables.

L’objectif est de remplacer cette notion de « rôle figé » par des **individus** — des Ferrailleurs singuliers tirés aléatoirement de façon déterministe, dotés d’un **nom**, d’une **apparence** et d’**affinités d’armes** (bonus, malus ou neutralité), réunis dans un **vivier renouvelable** et 100 % accessibles gratuitement par la progression.

---

## 2. État des lieux précis (`fichier:ligne`)

### 2.1 Définition des rôles et déblocages
- `src/game/types.ts:27-35` : type `SalvagerRole` (`FOREMAN`, `TORCH`, `SALVAGER`, `AUTOCANNON`, `SHEARS`, `RAM`, `CEM_OP`).
- `src/game/types.ts:68-86` : type `LoadoutId` (18 équipements).
- `src/game/types.ts:88-108` : `SalvagerTemplate` (porte `role`, `loadout`, `armor`, `meleeBonus`).
- `src/game/squad.ts:22-48` : `SQUAD_LOADOUT_STORAGE_KEY`, `SquadLoadoutMap`, `LOADOUT_ORDER`, `LOADOUT_CATALOG` (libellés `roleLabel`, `weaponLabel`).
- `src/game/unlocks.ts:8-117` : `RoleUnlockRule`, `ROLE_UNLOCK_SCHEDULE`.
- `src/game/unlocks.ts:134-240` : `isLoadoutUnlocked`, `getUnlockedLoadouts`, `getUnlockedLoadoutList`, `getNextRoleUnlock`, `getNewlyUnlockedLoadouts`, `describeLoadoutUnlockRequirement`.

### 2.2 Contextes et persistance
- `src/hooks/useEconomyContext.ts:64-66` : expose `purchasedLoadouts`, `unlockedLoadouts`.
- `src/hooks/useEconomyContext.ts:241-254` : calcule `roleProgression`, `purchasedLoadouts`, `unlockedLoadouts`.
- `src/hooks/useGame.ts:57-59,233-235` : réexpose `purchasedLoadouts`, `unlockedLoadouts`.
- `src/hooks/usePreferencesContext.ts:139,149` : synchronise `squad_loadout` via `syncMerge`.
- `src/net/syncMerge.ts:23-28` : `SyncKind = 'progression' | 'squad_loadout' | 'paint'`.
- `src/economy/catalogMeta.ts:2,181,192,213` : `isLoadoutUnlocked` pour les articles de boutique.
- `src/economy/deployment.ts:75,86` : `unlockedLoadouts` pour le déploiement.
- `src/economy/rules.ts:26,352` : `isLoadoutUnlocked` côté serveur (`economy.cjs:308,1218`).

### 2.3 Écrans UI
- `src/pages/SquadPage.tsx:29-34,69-70,97,103,146,148,260,285,291,298,504,744,843` : sélection des rôles/dotations, vérification `isLoadoutUnlocked`, affichage `getNextRoleUnlock` et `describeLoadoutUnlockRequirement`.
- `src/pages/MissionsPage.tsx:10,59-60,110-111,123,140,209,621` : compteur `rôles`, `getNextRoleUnlock`, `isLoadoutUnlocked`, `resolveSquadTemplates`.
- `src/pages/CampPage.tsx:5,18,31,119` : aperçu des « Spécialisations d’équipe » / « rôles spécialisés ».
- `src/pages/HomePage.tsx:29,82,211` : compteur « Rôles X/18 » sur la carte d’accès rapide.
- `src/components/EndDialog.tsx:4,16,39` : affichage du prochain déblocage via `getNextRoleUnlock`.
- `src/components/KitArmory.tsx:22,84` : utilise `unlockedLoadouts` pour vérifier l’accès aux dotations d’armes.

---

## 3. Modèle de données proposé (`Individual`)

### 3.1 Structure d’un individu
```ts
export interface WeaponAffinity {
  loadoutId: LoadoutId;
  /** Modificateur au jet de tir (+1 = touche 1 point plus facilement, -1 = 1 point plus difficile). */
  rangedHitMod: -1 | 0 | 1;
  /** Modificateur au score de corps-à-corps (+1 ou -1). */
  meleeMod: -1 | 0 | 1;
  /** Libellé court en français pour l’UI. */
  label: string;
}

export interface Individual {
  id: string;
  seed: number;
  name: string;
  callsign: string;
  trait: string;
  palette: PaintPalette;
  /** Arme de prédilection (celle portant la meilleure affinité positive). */
  preferredLoadoutId: LoadoutId;
  /** 2 à 3 affinités ciblées sur des équipements du jeu ; toutes les autres armes sont neutres (0). */
  affinities: readonly WeaponAffinity[];
}
```

### 3.2 Génération déterministe
- Utilise exclusivement `createRng`, `mixSeed` et `hashString` de `src/game/rng.ts` (aucun `Math.random` dans le générateur).
- Même `seed` ⇒ exactement le même `Individual` (`id`, `name`, `callsign`, `trait`, `palette`, `affinities`).
- Noms et traits générés à partir de listes francophones neutres (vocabulaire de chantier spatial / démantèlement, **aucun terme médical**).

### 3.3 Formule d’affinité, équilibre et bornes
- Chaque individu reçoit **2 ou 3 affinités** sur des `LoadoutId` distincts :
  - **1 affinité majeure positive** sur une arme débloquée ou courante : `+1` au tir (`rangedHitMod: 1`) **ou** `+1` en mêlée (`meleeMod: 1`) pour les armes de contact/hybrides.
  - **1 affinité secondaire** : soit un bonus `+1` sur une deuxième arme (50 % des profils), soit un malus `-1` sur une arme différente (50 % des profils).
  - **1 malus ciblé** (`-1` au tir ou en mêlée) si l’individu possède déjà deux bonus, de sorte que le **bilan net** reste toujours borné dans `[-1, +1]` (et `Σ(|mods|) ≤ 3`).
- **Application en combat (`src/game/combat.ts`)** :
  - Tir direct (`resolveRangedShot`) : seuil effectif = `clamp(baseHit - rangedHitMod, 2, 6)`. Un `1` reste toujours un échec, un `6` reste toujours une touche.
  - Corps-à-corps (`getSalvagerMeleeProfile`) : bonus effectif = `baseBonus + meleeMod`.
- **Équilibre** : un écart de `±1` sur un dé D6 représente ~16,7 % de chance de touche par dé. C’est suffisant pour orienter la composition d’équipe et la comparaison entre deux individus, sans jamais rendre un individu obligatoire pour réussir un contrat.

### 3.4 Vivier renouvelable & règle anti-pay-to-win
- **Équipe active** : 5 individus assignés aux 5 emplacements historiques (`A`, `L`, `Z`, `G`, `C`).
- **Vivier de recrutement (`IndividualPoolState`)** :
  - `baseSeed: number` (initialisé une fois de manière déterministe ou aléatoire à la création du profil, persisté).
  - `rotationEpoch: number` (s’incrémente automatiquement à chaque contrat complété ou sur demande du joueur via « Renouveler le vivier »).
  - `roster: Individual[]` : 5 titulaires + 4 à 6 recrues disponibles dans le vivier du cycle courant (`derivePoolSeed(baseSeed, rotationEpoch)`).
- **Aucun pay-to-win** : tous les individus du vivier sont recrutables gratuitement. Les armes/équipements continuent de se débloquer via les victoires (et le comptoir ne fait que gagner du temps sur les équipements, sans aucun individu exclusif payant).

---

## 4. Stratégie de migration et compatibilité des sauvegardes

1. **Clés existantes conservées** :
   - `progression` (`terranullius_progression_v1` + PocketBase `progression`) : inchangé.
   - `squad_loadout` (`terranullius_squad_loadout_v1` + PocketBase `squad_loadout`) : inchangé dans son format `{ [slotCode]: LoadoutId }`. Un identifiant inconnu ou absent est ignoré et remplacé par `'HEAVY_RIVETER'` sans erreur.
   - `wallets` (PocketBase) : inchangé.
2. **Nouvelle sauvegarde locale** (`terranullius_individuals_v1`) :
   - Stocke `{ version: 1, baseSeed, rotationEpoch, assignedIds, pool }`.
   - Si absente ou corrompue (partie existante ou sauvegarde héritée), une migration douce génère immédiatement un vivier initial déterministe et affecte 5 titulaires aux 5 emplacements `SQUAD_SLOTS` en préservant les noms/couleurs personnalisés éventuels de `paintConfig`.
3. **Couche de compatibilité** :
   - Les fonctions d’accès aux équipements (`isLoadoutUnlocked`, `unlockedLoadouts`, `purchasedLoadouts`) restent disponibles pour l’arsenal et les contrats exigeant un équipement spécifique (ex. Chalumeau en Purge), mais l’UI ne présente plus de « rôles » figés : elle met en avant les **individus**, leurs **affinités d’armes** et leur **équipement**.

---

## 5. Plan d’implémentation par étapes

1. **Étape 1 (`docs(individus)`)** : Ce document de conception.
2. **Étape 2 (`feat(individus)`)** : Modèle `src/game/individuals.ts` + génération déterministe via `src/game/rng.ts` + intégration des affinités dans `SalvagerTemplate`/`Salvager`/`combat.ts` + tests unitaires.
3. **Étape 3 (`feat(individus)`)** : Vivier renouvelable, persistance `localStorage`, migration douce des sauvegardes existantes, exposition dans `usePreferencesContext` / `useGame` + tests de migration.
4. **Étape 4 (`feat(individus)`)** : Adaptation des écrans (`SquadPage` avec comparaison côte-à-côte de deux individus et renouvellement du vivier, `MissionsPage`, `CampPage`, `HomePage`, `EndDialog`) + tests de rendu avec rôle hérité/inconnu.

---

## 6. Risques identifiés et parades

| Risque | Impact | Parade |
| --- | --- | --- |
| Déséquilibre d’une affinité trop forte | Un individu devient obligatoire | Bornes strictes `[-1, +1]` sur `hit`/`melee`, seuil de tir borné à `[2, 6]`, bilan net `[-1, +1]`. |
| Crash sur sauvegarde ancienne (`squad_loadout` avec rôle inconnu ou `individuals` absent) | Écran bloqué | Assainissement systématique avec fallback sur `'HEAVY_RIVETER'` et génération déterministe du vivier initial. |
| Cycles TypeScript entre `src/game/` et `src/hooks/` | Échec du test `useGameContexts.test.ts` | Garder `individuals.ts` pur dans `src/game/` (zéro import React/DOM). |
| Désynchronisation `economy.cjs` | Échec de `rules.test.ts` | Ne pas introduire d’import UI dans `src/economy/`, lancer `npm run build` à chaque étape. |
