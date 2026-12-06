# Conception — Page Encyclopédie (« Terra Nullius »)

Ce document définit l’architecture, les sources de vérité, le rendu visuel et les limites de données de la page **Encyclopédie** (`/encyclopedie`).

---

## 1. Sources de vérité (aucune duplication de valeurs)

L’encyclopédie **lit directement** les catalogues et modules existants. Aucune valeur de jeu (dégâts, portées, PA, blindage, prix, PV, probabilités) n’est recopiée en dur dans l’interface.

### 1.1 Armes à distance
- **Règles D6 (moteur principal)** : `src/game/weapons.ts:69-312` (`RANGED_WEAPONS`, 13 armes : 3 standard/lourdes `HEAVY_RIVETER`, `ROTARY_AUTOCANNON`, `TORCH_PURGER` + 10 expérimentales `EXPERIMENTAL_WEAPON_IDS` `src/game/weapons.ts:383-394`).
  - Portée, mode (`DIRECT` / `AREA`), dés, seuil de touche, Tir Soutenu, munitions, rechargement, État d’Alerte, enrayage (`JamRule`), capacité spéciale (`CHAIN`, `PIERCE`, `REPEL`, `BLAST`, `ANTI_ALPHA`), seuil d’explosion/chaîne (`specialHit`), calcination de zone (`areaKill`, `persistentFire`).
  - Helpers de synthèse : `describeWeaponSummary` (`src/game/weapons.ts:424-431`) et `describeWeaponRules` (`src/game/weapons.ts:434-462`).
- **Catalogue d’équipement & sprites** : `src/game/catalog/equipment.ts:57-318` (`EQUIPMENT_CATALOG` : `heavy_riveter`, `torch_purger`, `rotary_autocannon`, `rivet_carbine` et les 10 armes expérimentales `pulse_carbine` → `gravity_lance`).
  - Compatibilité châssis (`requiredBodyTags`) et prérequis (`prerequisite`).
- **Modèle d100 (lanceurs & munitions)** :
  - Lanceurs : `src/game/d100/catalogs.ts:275-501` (`D100_LAUNCHERS`, 13 lanceurs mappés via `RANGED_MAPPING` dans `src/game/d100/adapter.ts:49-102`).
  - Munitions d100 : `src/game/d100/catalogs.ts:503-730` (`D100_AMMUNITIONS`, associées par `compatibleAmmoCategory` / `RANGED_MAPPING`).
- **Prix et accès boutique** :
  - Dotations consommables : `src/economy/kits.ts` (`KIT_CATALOG`), équipement de base gratuit `STANDARD_ISSUE_LOADOUTS` (`src/economy/kits.ts`).
  - Déblocage des qualifications : `src/game/unlocks.ts` (`ROLE_UNLOCK_SCHEDULE` par contrats réussis ou Chantier IV).

### 1.2 Armes de mêlée & équipements tactiques de main gauche
- **Catalogue d’équipement & sprites** : `src/game/catalog/equipment.ts:120-157` (main droite mêlée : `pneumatic_ram`, `dual_shear_right`) et `src/game/catalog/equipment.ts:320-435` (main gauche : `hydraulic_claw`, `plasma_cutter`, `breach_saw`, `dual_shear_left`, `hull_shield`, `cem_pike`, `utility_blade`).
- **Règles D6 de mêlée** :
  - `src/game/combat.ts:220-223` (bonus de mêlée `+1` pour `DUAL_SHEARS` et `PNEUMATIC_RAM`, `2D6` pour `DUAL_SHEARS` contre `1D6` sinon).
  - `src/game/combat.ts:268` et `339` (`PLASMA_CUTTER` : Parade, force la relance du meilleur dé ennemi et +1 en mêlée de face).
  - `src/game/combat.ts:284` (`CEM_PIKE` : dépense automatique d’énergie CEM, jusqu’à `RULES.cemPikeAutoMax` = 4 charges dans `src/game/rules.ts:52`).
  - `src/game/combat.ts:308` (`PNEUMATIC_RAM` / Bouclier : protection défensive frontale).
  - `src/game/combat.ts:1275` (`BREACH_SAW` : ouverture/destruction de sas).
  - Textes de synthèse des rôles associés : `src/game/squad.ts:50-200` (`LOADOUT_CATALOG`).
- **Modèle d100 (mêlée)** : `src/game/d100/catalogs.ts:732-835` (`D100_MELEE_WEAPONS`, 6 armes mappées via `MELEE_MAPPING` dans `src/game/d100/adapter.ts:104-111`).

### 1.3 Armures (châssis Ferrailleurs)
- **Règles & caractéristiques D6** : `src/game/armors.ts:44-137` (`ARMOR_CATALOG`, ordre canonique `ARMOR_ORDER` à `src/game/armors.ts:40`) :
  - `LIGHT` (`armor_light`, Combinaison de Coque « Pétrel », 5 PA, 15 ¤).
  - `MEDIUM` (`armor_medium`, Scaphandre de Chantier « Bastion », 4 PA, gratuit/illimité).
  - `HEAVY` (`armor_heavy`, Exosquelette Servo « Cargo MK-IV », 4 PA, +1 mêlée de face, 25 ¤).
  - `SUPER_HEAVY` (`armor_super_heavy`, Châssis de Démantèlement « Colosse », 3 PA, +1 mêlée de face, -1 dé d’attaque ennemi de face, 40 ¤, 2 contrats requis).
- **Compatibilité armures ↔ dotations** : `src/game/armors.ts:143-169` (`LOADOUT_REQUIRED_ARMOR`).
- **Châssis physiques & points d’ancrage** : `src/game/catalog/bodies.ts:16-170` (`BODY_CATALOG` : `armor_light`, `armor_medium`, `armor_heavy`, `armor_super_heavy`).
- **Modèle d100 (intégrité, réductions, résistances par type, énergie)** : `src/game/d100/catalogs.ts:99-184` (`D100_ARMORS`).
- **Prix & limites de stock** : `src/economy/armors.ts:33-64` (`ARMOR_KIT_CATALOG`).

### 1.4 Monstres (unités de la Verdure)
- **Corps fongiques** : `src/game/catalog/bodies.ts:252-397` (`spored_host`, `spored_creeper`, `spored_brute`, `mycelium_mother`).
- **Compositions / Presets complets** : `src/game/catalog/units.ts:129-202` (`UNIT_PRESETS` faction `'fungal'` : `spored`, `spored_grappler`, `spored_creeper`, `spored_creeper_veiled`, `spored_brute`, `mycelium_mother` — 6 entrées).
- **Appendices fongiques** : `src/game/catalog/equipment.ts:493-632` (`fungal_claws_*`, `fungal_scythes_*`, `fungal_tendrils_*`, `fungal_spore_sacs`, `fungal_thorn_spurs_*`).
- **Profils calculés & descriptions** : `src/game/enemyProfile.ts:65-111` (`ENEMY_PRESETS`, `getEnemyProfileOf`) et `src/game/enemyProfile.ts:172-188` (`describeEnemyStats`, `describeEnemyTraits`).
- **Apparition par palier de contrat** : `src/game/generator/difficulty.ts` (`ENEMY_ROSTER_WEIGHTS`, utilisé par `src/game/enemyRoster.ts:18-26`).
- **Modèle d100 (PV, compétences, esquive, carapaces, résistances, armes naturelles)** :
  - Corps : `src/game/d100/catalogs.ts:44-95` (`D100_BODIES`).
  - Carapaces & résistances par type : `src/game/d100/catalogs.ts:187-272` (`D100_ENEMY_ARMORS`).
  - Armes naturelles : `src/game/d100/catalogs.ts:838-907` (`D100_ENEMY_MELEE_WEAPONS`, mappées via `ENEMY_MELEE_BY_BODY` dans `src/game/d100/adapter.ts:113-118`).

---

## 2. Images et fidélité du rendu

En jeu, les unités ne sont pas des images PNG figées mais des **SVG vectoriels assemblés par couches et recolorés dynamiquement** :
1. **Assets SVG bruts** importés via `?raw` depuis `src/paint/units/*.svg` et `src/game/catalog/assets/*.svg` dans `src/game/catalog/bodies.ts:1-8` et `src/game/catalog/equipment.ts:1-36`.
2. **Composition en couches** : `composeUnitSpec` (`src/game/catalog/compose.ts`) résout le corps (`bodyId`) et les emplacements (`backpack`, `right`, `left`, `overlay`), puis `composeUnitSvg` (`src/paint/unitComposer.ts:325-383`) injecte chaque fragment SVG sur les points d’ancrage normalisés (`computeAnchoredLayerTransform`) en isolant les `id` SVG (`scopeConflictingSvgIds`).
3. **Palette** : pour la faction `'salvage'`, `recolorSalvagerSvg(assembled, palette)` (`src/paint/unitComposer.ts:376-381`) applique `DEFAULT_SALVAGE_PALETTE` (ou la palette personnalisée du joueur). Pour la faction `'fungal'`, les couleurs natives des SVG ennemis sont conservées.
4. **Rendu sur le plateau** : `src/render/sprites.ts` pré-rasterise ces mêmes SVG composés via `composeUnitSvg` sur `OffscreenCanvas` (cadrage normalisé par `computeSpriteFraming`, `src/render/sprites.ts:105-142`).

**Décision pour l’Encyclopédie** :
- Un composant dédié `EncyclopediaSprite` utilisera directement les fonctions officielles du moteur :
  - **Monstres** : `composeUnitSpecSvg({ bodyId, equipment, roleId }, null)` depuis `src/paint/unitComposer.ts:388-390` pour chaque `UnitPresetDef` fongique.
  - **Armures** : `composeSalvagerSvg(showcaseLoadout, DEFAULT_SALVAGE_PALETTE, armorId)` depuis `src/paint/salvagerSvg.ts:122-129` (identique à `ArmorArmory.tsx:34-54`).
  - **Armes** :
    - Armes à distance / dotations : `composeSalvagerSvg(loadoutId, DEFAULT_SALVAGE_PALETTE, minArmor)` pour afficher l’arme montée sur le châssis compatible tel qu’en jeu, ou `composeUnitSpecSvg` sur `armor_medium` / `armor_heavy` pour les armes isolées sans `loadoutId` (ex. `rivet_carbine` sur `salvager_scout`, `hydraulic_claw` sur `armor_medium`).
  - L’affichage utilise un encodage `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` dans une balise `<img>` (ou rendu SVG sûr), exactement comme `ArmorArmory.tsx:19-21`, afin d’éviter tout conflit d’ID SVG dans le DOM tout en garantissant un rendu **strictement identique au plateau**.

---

## 3. Structure de la page et navigation

### 3.1 Route et navigation
- **Route principale** : `/encyclopedie` (`ROUTES.encyclopedia` dans `src/domain/routes.ts`, montée sous `AppPageLayout` dans `src/router/routeObjects.ts`).
- **Route modale en partie** : `/jeu/encyclopedie` (`ROUTES.gameEncyclopedia`), permettant de consulter l’encyclopédie en cours de partie via `AppModalLayout`.
- **Entrée de navigation** : ajoutée dans `navItems` de `AppRootLayout` (`src/router/AppLayouts.tsx:44-59`) avec le libellé clair **`Encyclopédie`** (icône `📚`).

### 3.2 Organisation du contenu
1. **En-tête de filtrage** :
   - **3 onglets / filtres de section** (ou « Tout » + les 3 sections : **Armes**, **Armures**, **Monstres**) avec compteur d’entrées par section.
   - **Champ de recherche** par nom / libellé / sous-catégorie (filtrage temps réel insensible à la casse et aux accents).
   - **Sélecteur de tri** lisible (ordre du catalogue, nom A→Z, coût/palier croissant).
2. **Grille des cartes (3 sections clairement identifiées)** :
   - Chaque carte affiche :
     - le **sprite** rendu fidèlement ;
     - le **nom** (jamais tronqué de façon critique) ;
     - une **ligne de synthèse** (type, portée ou blindage/PA, prix si applicable) ;
     - un **indicateur de catégorie** (Arme de tir, Arme de mêlée, Armure, Monstre).
   - Le clic / tap sur une carte ouvre la **fiche de détail**.
3. **Fiche de détail (modale via `ModalDialog`)** :
   - Réutilisation de `src/components/ModalDialog.tsx` tel quel (sans le modifier).
   - En-tête : sprite agrandi, nom, catégorie, sous-catégorie / faction, description factuelle.
   - **Toutes les statistiques disponibles** :
     - **Armes** : statistiques D6 (PA, portée, dés, seuil de touche, Tir Soutenu, munitions, rechargement, Alerte, enrayage, capacité spéciale, prérequis d’armure/licence, prix) + bloc **Modèle d100** (lanceur : portée optimale/max, rafale, chargeur, multiplicateur ; munition associée : type de dégâts, dégâts min-max, pénétration d’armure, critique, effet de statut ; ou arme de mêlée d100).
     - **Armures** : statistiques D6 (PA/tour, niveau de servomoteur, bonus de mêlée de face, réduction de dés ennemis, prix, contrats requis, armes compatibles) + bloc **Modèle d100** (intégrité, réduction fixe, absorption %, réserve d’énergie, drain/tour, bonus servo, résistances par type).
     - **Monstres** : caractéristiques de combat D6 (PA, coût de recul, dés et bonus de mêlée, mode de décompte, touches simultanées pour tuer, particularités `grapple` / `sporeVeilRange` / `alpha` / immunités `FIRE`/`CEM`/`BLAST`, paliers d’apparition) + bloc **Modèle d100** (PV max, mêlée %, esquive, force, initiative, carapace & résistances par type, résistances aux statuts, arme naturelle).

### 3.3 Comportement responsive (Mobile-first)
- **390 px (mobile)** : grille 1 colonne, onglets et barre de recherche empilés sans débordement horizontal (`min-w-0`, `w-full`), zones tactiles ≥ 44 px (`min-h-[44px]`), noms lisibles sur plusieurs lignes si nécessaire (pas de `truncate` sur les titres critiques).
- **768 px (tablette)** : grille 2 colonnes, barre de filtres en ligne.
- **1280 px (desktop)** : grille 3 colonnes (`lg:grid-cols-3`), modale de détail confortable (`max-w-2xl`).

---

## 4. Ce que l’on n’invente pas (données absentes du code)

Conformément à la règle de fidélité au jeu :
- **Aucune statistique « de flavour » ou lore inventé** : seules les descriptions factuelles présentes dans les catalogues ou dérivées des règles sont affichées. Si un champ `description` est absent, aucune phrase inventée n’est générée.
- **Armes de mêlée isolées sans prix** : `HYDRAULIC_CLAW` (équipement de base) et `utility_blade` (`scout_recon`) n’ont pas de prix unitaire dans `KIT_CATALOG` (les prix portent sur les dotations `LoadoutId`, ex. `BREACH_SAW`, `DUAL_SHEARS`, `RAM_SHIELD`, `CEM_OPERATOR`). Pour les armes sans prix propre, on indique « Équipement de base (inclus) » ou « Inclus dans la dotation » — jamais un prix inventé.
- **Ennemis sans prix ni blindage D6 chiffré** : en mode D6, les ennemis n’ont ni prix ni sauvegarde d’armure chiffrée (leur résistance repose sur `wounds` = touches simultanées et `immunities`). On n’affiche pas de « blindage D6 » fictif ; les résistances chiffrées par type (`KINETIC`, `FIRE`, `ELECTRIC`, `PLASMA`, `ANTIMATTER`) sont affichées uniquement dans le bloc **Modèle d100** issu de `D100_ENEMY_ARMORS` (`src/game/d100/catalogs.ts:187-272`).
- **Portée des armes de mêlée** : les armes de mêlée agissent uniquement au contact (case adjacente). Aucune portée numérique en cases n’existe dans le code pour la mêlée : on affiche « Contact (adjacent) ».
- **Armes d’Éclaireur (`rivet_carbine`, `utility_blade`)** : présentes dans `EQUIPMENT_CATALOG` (`src/game/catalog/equipment.ts:159, 421`) et `UNIT_PRESETS` (`scout_recon`), mais absentes de `RANGED_WEAPONS` / `D100_LAUNCHERS` / `D100_MELEE_WEAPONS`. Elles exposent uniquement leurs `stats` de `EQUIPMENT_CATALOG` (aucune stat d100 inventée).
