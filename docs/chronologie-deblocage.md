# Chronologie de déblocage du matériel

Document de conception — « Terra Nullius — Salvage Tactique · 2300 ».

## 1. Inventaire des sources de déblocage

### Sources existantes dans le code

| Catalogue / Domaine | Fichier & lignes | Champ de déblocage existant | Nombre d'objets |
| --- | --- | --- | --- |
| **Rôles (qualifications)** | `src/game/unlocks.ts:25-117` (`ROLE_UNLOCK_SCHEDULE`) | `minLevelsCompleted` (0 à 14) + `altTutorialId` (`tuto4`) | 18 |
| **Armures (châssis)** | `src/game/armors.ts:44-137` (`ARMOR_CATALOG`) et `src/economy/armors.ts:33-55` (`ARMOR_KIT_CATALOG`) | `requiredLevels` (`LIGHT`: 0, `MEDIUM`: 0, `HEAVY`: 0, `SUPER_HEAVY`: 2) | 4 |
| **Boutique — Rôles (anticipation)** | `src/game/shop.ts:300-475` (`SHOP_CATALOG`, catégorie `roles`) et `src/economy/catalogMeta.ts:96-111` | `requiredLevels` (0 à 5) : prérequis de **licence anticipée payante**, distinct de la progression gratuite (`ROLE_UNLOCK_SCHEDULE`) | 16 |
| **Boutique — Finitions d'armes** | `src/game/shop.ts:478-521` (`SHOP_CATALOG`, catégorie `armes`) | `requiredLevels` sur 2 objets (`cuivre-usine`: 0, `neon-cyan`: 1) ; `requiredLoadout` sur 2 objets (`chalumeau-forge` → `TORCH_PURGER`, `bobine-cem` → `CEM_OPERATOR`) | 4 |
| **Boutique — Livrées / Consortiums** | `src/game/shop.ts:524-567` (`SHOP_CATALOG`, catégorie `apparences`) | `requiredLevels` (`laiton-lourd`: 0, `noir-carbone`: 1, `braise-soudure`: 3, `chrome-directoire`: 5) | 4 |
| **Armes à distance** | `src/game/weapons.ts:67-378` (`RANGED_WEAPONS`) | **Aucun champ propre** ; liées 1-pour-1 à un `LoadoutId` via `RANGED_TO_LOADOUT` (`src/components/encyclopedia/encyclopediaModel.ts:115-129`) | 13 |
| **Armes de mêlée** | `src/components/encyclopedia/encyclopediaModel.ts:145-219` (`MELEE_WEAPONS_META`) | **Aucun champ propre** ; liées à un `LoadoutId` (`meta.loadoutId`) | 6 |
| **Dotations consommables** | `src/economy/kits.ts:43-60` (`KIT_CATALOG`) | **Aucun champ propre** ; liées à un `LoadoutId` (`kit.loadoutId`) | 16 |
| **Livrées gratuites de base** | `src/paint/palette.ts:39-318` (`CONSORTIUM_PRESETS`) | **Aucune règle de déblocage** : disponibles d'office dans l'atelier | 10 |
| **Équipement ennemi** | `src/game/catalog/equipment.ts:421-639` | **Non déblocable** (réservé aux unités de la Verdure) | — |

### Objets sans caractérisation propre ou écartés

1. **Armes à distance (`RANGED_WEAPONS`)**, **Armes de mêlée (`MELEE_WEAPONS_META`)** et **Dotations (`KIT_CATALOG`)** : ne portent pas de `requiredLevels` dédié mais dépendent directement d'un `LoadoutId` dont le seuil de progression est défini dans `ROLE_UNLOCK_SCHEDULE`.
2. **Finitions `weapon:chalumeau-forge` et `weapon:bobine-cem`** : portent `requiredLoadout` (`TORCH_PURGER` et `CEM_OPERATOR`) sans `requiredLevels` numérique.
3. **Livrées gratuites (`CONSORTIUM_PRESETS`)** et **Équipement ennemi** : aucune règle de déblocage (toujours disponibles dès l'installation pour les premières, non accessibles au joueur pour les secondes). Conformément à l'exigence de vérité du jeu, ils sont **explicitement exclus** de la chronologie des déblocages plutôt que d'afficher une promesse fausse.

---

## 2. Modèle de données et règle d'attribution

### Source unique de vérité par objet

Chaque entrée `UnlockTimelineItem` de la chronologie possède un unique entier `requiredContracts: number` (nombre de contrats hors chantier d'instruction requis, `0` = disponible dès le départ). Il n'existe **jamais** deux champs concurrents pour un même objet :

1. **Rôles (`role`)** : `ROLE_UNLOCK_SCHEDULE[id].minLevelsCompleted` (`src/game/unlocks.ts`). Note : `SHOP_CATALOG` définit un `requiredLevels` plus bas pour l'achat anticipé au Comptoir, mais la chronologie représente la **progression par contrats** (seule source de déblocage naturel).
2. **Armes à distance (`ranged`)** : dérivé de `ROLE_UNLOCK_SCHEDULE[RANGED_TO_LOADOUT[weaponId]].minLevelsCompleted` (ordre de puissance et palier d'apparition identiques au rôle porteur).
3. **Armes de mêlée (`melee`)** : dérivé de `ROLE_UNLOCK_SCHEDULE[meleeMeta.loadoutId].minLevelsCompleted`.
4. **Dotations (`kit`)** : dérivé de `ROLE_UNLOCK_SCHEDULE[kit.loadoutId].minLevelsCompleted`.
5. **Armures (`armor`)** : `ARMOR_CATALOG[armorId].requiredLevels`.
6. **Finitions & Consortiums (`cosmetic`)** : `item.requiredLevels` si défini, sinon `ROLE_UNLOCK_SCHEDULE[item.requiredLoadout].minLevelsCompleted` (`chalumeau-forge` → 1 contrat, `bobine-cem` → 9 contrats).

### Table complète obtenue (65 objets)

| Contrats requis | Catégorie | Identifiant | Nom | Source de la règle |
| --- | --- | --- | --- | --- |
| 0 | Rôle | `role:FOREMAN_CUTTER` | Chef d'équipe | `ROLE_UNLOCK_SCHEDULE` |
| 0 | Rôle | `role:HEAVY_RIVETER` | Ferrailleur | `ROLE_UNLOCK_SCHEDULE` |
| 0 | Arme à distance | `ranged:HEAVY_RIVETER` | Rivetier Lourd | Dérivé de `HEAVY_RIVETER` |
| 0 | Arme de mêlée | `melee:HYDRAULIC_CLAW` | Pince Hydraulique | Dérivé de `HEAVY_RIVETER` |
| 0 | Arme de mêlée | `melee:PLASMA_CUTTER` | Découpeur Plasma | Dérivé de `FOREMAN_CUTTER` |
| 0 | Armure | `armor:LIGHT` | Combinaison de Coque « Pétrel » | `ARMOR_CATALOG.LIGHT.requiredLevels` |
| 0 | Armure | `armor:MEDIUM` | Scaphandre de Chantier « Bastion » | `ARMOR_CATALOG.MEDIUM.requiredLevels` |
| 0 | Armure | `armor:HEAVY` | Exosquelette Servo « Cargo MK-IV » | `ARMOR_CATALOG.HEAVY.requiredLevels` |
| 0 | Finition / Consortium | `weapon:cuivre-usine` | Cuivre Usiné | `SHOP_CATALOG` (`requiredLevels: 0`) |
| 0 | Finition / Consortium | `skin:laiton-lourd` | Directoire Laiton | `SHOP_CATALOG` (`requiredLevels: 0`) |
| 1 | Rôle | `role:TORCH_PURGER` | Opérateur Thermique | `ROLE_UNLOCK_SCHEDULE` (ou Tuto IV) |
| 1 | Arme à distance | `ranged:TORCH_PURGER` | Chalumeau Purgeur | Dérivé de `TORCH_PURGER` |
| 1 | Dotation | `kit:TORCH_PURGER` | Chalumeau Purgeur | Dérivé de `TORCH_PURGER` |
| 1 | Finition / Consortium | `weapon:neon-cyan` | Arc Lidar Cyan | `SHOP_CATALOG` (`requiredLevels: 1`) |
| 1 | Finition / Consortium | `weapon:chalumeau-forge` | Forge Industrielle | Dérivé de `requiredLoadout: TORCH_PURGER` |
| 1 | Finition / Consortium | `skin:noir-carbone` | Équipe Nuit-Zéro | `SHOP_CATALOG` (`requiredLevels: 1`) |
| 2 | Rôle | `role:BREACH_SAW` | Brèche | `ROLE_UNLOCK_SCHEDULE` |
| 2 | Rôle | `role:PULSE_CARBINE` | Opérateur Lyre | `ROLE_UNLOCK_SCHEDULE` |
| 2 | Arme à distance | `ranged:PULSE_CARBINE` | Carabine à Impulsions « Lyre » | Dérivé de `PULSE_CARBINE` |
| 2 | Arme de mêlée | `melee:BREACH_SAW` | Scie de Brèche | Dérivé de `BREACH_SAW` |
| 2 | Armure | `armor:SUPER_HEAVY` | Châssis de Démantèlement « Colosse » | `ARMOR_CATALOG.SUPER_HEAVY.requiredLevels` |
| 2 | Dotation | `kit:BREACH_SAW` | Scie de Brèche | Dérivé de `BREACH_SAW` |
| 2 | Dotation | `kit:PULSE_CARBINE` | Carabine à Impulsions « Lyre » | Dérivé de `PULSE_CARBINE` |
| 3 | Rôle | `role:ROTARY_AUTOCANNON` | Arme Lourde | `ROLE_UNLOCK_SCHEDULE` |
| 3 | Arme à distance | `ranged:ROTARY_AUTOCANNON` | Autocanon Rotatif | Dérivé de `ROTARY_AUTOCANNON` |
| 3 | Dotation | `kit:ROTARY_AUTOCANNON` | Autocanon Rotatif | Dérivé de `ROTARY_AUTOCANNON` |
| 3 | Finition / Consortium | `skin:braise-soudure` | Syndicat Pyro-Soudure | `SHOP_CATALOG` (`requiredLevels: 3`) |
| 4 | Rôle | `role:ARC_PROJECTOR` | Électro-Soudeur | `ROLE_UNLOCK_SCHEDULE` |
| 4 | Rôle | `role:CRYO_FLECHETTE` | Cryo-Tireur | `ROLE_UNLOCK_SCHEDULE` |
| 4 | Arme à distance | `ranged:ARC_PROJECTOR` | Projecteur à Arc « Voltigeur » | Dérivé de `ARC_PROJECTOR` |
| 4 | Arme à distance | `ranged:CRYO_FLECHETTE` | Fusil à Fléchettes Cryo | Dérivé de `CRYO_FLECHETTE` |
| 4 | Dotation | `kit:ARC_PROJECTOR` | Projecteur à Arc « Voltigeur » | Dérivé de `ARC_PROJECTOR` |
| 4 | Dotation | `kit:CRYO_FLECHETTE` | Fusil à Fléchettes Cryo | Dérivé de `CRYO_FLECHETTE` |
| 5 | Rôle | `role:DUAL_SHEARS` | Découpeur | `ROLE_UNLOCK_SCHEDULE` |
| 5 | Arme de mêlée | `melee:DUAL_SHEARS` | Doubles Cisailles | Dérivé de `DUAL_SHEARS` |
| 5 | Dotation | `kit:DUAL_SHEARS` | Doubles Cisailles | Dérivé de `DUAL_SHEARS` |
| 5 | Finition / Consortium | `skin:chrome-directoire` | Corps Inspecteur | `SHOP_CATALOG` (`requiredLevels: 5`) |
| 6 | Rôle | `role:COHERENT_BEAM` | Pointeur Laser | `ROLE_UNLOCK_SCHEDULE` |
| 6 | Rôle | `role:SONIC_CANNON` | Sonicien | `ROLE_UNLOCK_SCHEDULE` |
| 6 | Arme à distance | `ranged:COHERENT_BEAM` | Faisceau Cohérent L-9 | Dérivé de `COHERENT_BEAM` |
| 6 | Arme à distance | `ranged:SONIC_CANNON` | Canon Sonique « Glas » | Dérivé de `SONIC_CANNON` |
| 6 | Dotation | `kit:COHERENT_BEAM` | Faisceau Cohérent L-9 | Dérivé de `COHERENT_BEAM` |
| 6 | Dotation | `kit:SONIC_CANNON` | Canon Sonique « Glas » | Dérivé de `SONIC_CANNON` |
| 7 | Rôle | `role:RAM_SHIELD` | Bouclier | `ROLE_UNLOCK_SCHEDULE` |
| 7 | Arme de mêlée | `melee:PNEUMATIC_RAM` | Bélier Pneumatique & Bouclier | Dérivé de `RAM_SHIELD` |
| 7 | Dotation | `kit:RAM_SHIELD` | Bélier Pneumatique | Dérivé de `RAM_SHIELD` |
| 8 | Rôle | `role:HELIO_PLASMA` | Plasmiste | `ROLE_UNLOCK_SCHEDULE` |
| 8 | Rôle | `role:THERMAL_LANCE` | Thermiste Arc | `ROLE_UNLOCK_SCHEDULE` |
| 8 | Arme à distance | `ranged:HELIO_PLASMA` | Torche Plasma Héliaque | Dérivé de `HELIO_PLASMA` |
| 8 | Arme à distance | `ranged:THERMAL_LANCE` | Projecteur Thermique « Arc-Bleu » | Dérivé de `THERMAL_LANCE` |
| 8 | Dotation | `kit:HELIO_PLASMA` | Torche Plasma Héliaque | Dérivé de `HELIO_PLASMA` |
| 8 | Dotation | `kit:THERMAL_LANCE` | Projecteur Thermique « Arc-Bleu » | Dérivé de `THERMAL_LANCE` |
| 9 | Rôle | `role:CEM_OPERATOR` | Opérateur CEM | `ROLE_UNLOCK_SCHEDULE` |
| 9 | Arme de mêlée | `melee:CEM_PIKE` | Pique CEM | Dérivé de `CEM_OPERATOR` |
| 9 | Dotation | `kit:CEM_OPERATOR` | Pique & Modules CEM | Dérivé de `CEM_OPERATOR` |
| 9 | Finition / Consortium | `weapon:bobine-cem` | Bobinage CEM | Dérivé de `requiredLoadout: CEM_OPERATOR` |
| 10 | Rôle | `role:SWARM_MISSILES` | Artilleur Frelon | `ROLE_UNLOCK_SCHEDULE` |
| 10 | Arme à distance | `ranged:SWARM_MISSILES` | Nuée de Micro-Missiles « Frelon » | Dérivé de `SWARM_MISSILES` |
| 10 | Dotation | `kit:SWARM_MISSILES` | Nuée de Micro-Missiles « Frelon » | Dérivé de `SWARM_MISSILES` |
| 12 | Rôle | `role:MAG_RAIL` | Tireur Magnétique | `ROLE_UNLOCK_SCHEDULE` |
| 12 | Arme à distance | `ranged:MAG_RAIL` | Fusil Magnétique « Aiguillon » | Dérivé de `MAG_RAIL` |
| 12 | Dotation | `kit:MAG_RAIL` | Fusil Magnétique « Aiguillon » | Dérivé de `MAG_RAIL` |
| 14 | Rôle | `role:GRAVITY_LANCE` | Gravitiste | `ROLE_UNLOCK_SCHEDULE` |
| 14 | Arme à distance | `ranged:GRAVITY_LANCE` | Lance à Singularité | Dérivé de `GRAVITY_LANCE` |
| 14 | Dotation | `kit:GRAVITY_LANCE` | Lance à Singularité | Dérivé de `GRAVITY_LANCE` |

---

## 3. Dynamisme à l'exécution

La fonction pure `buildUnlockTimeline(input)` accepte un objet `catalogs` (par défaut les catalogues réels : `ROLE_UNLOCK_SCHEDULE`, `RANGED_WEAPONS`, `MELEE_WEAPONS_META`, `ARMOR_CATALOG`, `KIT_CATALOG`, `SHOP_CATALOG`).

- Aucun identifiant, palier ou libellé n'est codé en dur dans la frise ni dans ses composants.
- Ajouter un nouvel objet dans l'un de ces catalogues (avec son `minLevelsCompleted`, `requiredLevels` ou `requiredLoadout`) l'injecte automatiquement dans le calcul, le trie par `(requiredContracts, categoryOrder, name)`, calcule son état (`acquired` / `next` / `locked`) et l'affiche sur le rail.
- Un test unitaire dédié injecte un objet synthétique à **12 contrats** dans un catalogue de test et vérifie qu'il apparaît à la position exacte attendue.

---

## 4. Structure visuelle

- **Rail horizontal défilant** (`overflow-x: auto`, `overscroll-behavior-x: contain`, `overscroll-behavior-y: auto`) : fonctionne sur mobile 390 px sans aucun débordement horizontal de la page.
- **Repère « Vous êtes ici »** : inséré sur le rail à la frontière entre les objets `acquired` et le premier objet `next`, affichant le compteur de contrats remplis.
- **États visuels** :
  - `acquired` : badge « Acquis », opacité pleine, coche discrète.
  - `next` : premier palier verrouillé (`requiredContracts === minLockedContracts`), mis en évidence par une bordure et un halo ambre/cyan discret et le libellé « Prochain · X contrat(s) ».
  - `locked` : aspect atténué, badge « X contrat(s) » ou « Encore Y ».
- **Différenciation par catégorie** : liseré supérieur coloré par catégorie (`role`, `ranged`, `melee`, `armor`, `kit`, `cosmetic`).
- **Icônes** : réutilise `RoleWeaponIcon` (rôles, armes à distance, dotations), `EncyclopediaSprite` (armures, mêlée) et pastille de couleur + icône pour les finitions/consortiums.
- **Interaction & Accessibilité** : chaque carte est un `<button>` d'au moins `44 × 44 px`, focusable au clavier, ouvrant une fiche de détail via `ModalDialog` (enrichie avec les données de `buildEncyclopediaEntries()` lorsqu'elles existent).

---

## 5. Animation « Timelapse » et accessibilité mouvement

- À l'affichage de la frise, les éléments apparaissent progressivement par index (`--stagger-index`, délai borné pour rester fluide même à 65 éléments) via la classe CSS `.sh-timeline-item`.
- Sous `@media (prefers-reduced-motion: reduce)`, toute animation et transition est désactivée (`animation: none; opacity: 1; transform: none;`) pour un affichage immédiat et complet.

---

## 6. Emplacement et navigation

- **Accueil (`HomePage`)** : section compacte « Chronologie du matériel » affichant un aperçu des **6 prochains éléments** (ou les derniers acquis si tout est débloqué) et un lien « Voir toute la chronologie → » vers `/chronologie`.
- **Vue dédiée (`/chronologie` et `/jeu/chronologie`)** : page complète `ChronologiePage` avec rappel du nombre de contrats remplis en tête, filtres par état (`Tous`, `Prochains`, `Verrouillés`, `Acquis`) et par catégorie, et la frise complète.
- **Navigation** : ajout de `ROUTES.timeline = '/chronologie'` (et `ROUTES.gameTimeline = '/jeu/chronologie'`) dans `src/domain/routes.ts`, accès rapide mobile dans la barre d'en-tête (`AppRootLayout`) et lien depuis `SquadPage` et `MissionsPage` en remplacement du texte « Prochain rôle débloqué ».

---

## 7. Frise compacte (`UnlockTimelineRail`)

Remplacement des cartes et onglets par une **barre horizontale fine et discrète** (hauteur totale ≤ 64 px, sans cadre ni ombre portée).

### Schéma de la barre

```
  0      1      2      3      4      ...     14       ← nombre de contrats requis (10 px)
──●──────●──────◉──────○──────○──────...──────○──     ← rail 2 px (plein à gauche, atténué à droite)
 [✓]    [✓]   [ico]  [ico]  [ico]           [ico]     ← point 30×30 px (icône 20×20 px) dans cible 44×56 px
```

- **Trait de fond** : ligne horizontale de `2 px` d'épaisseur (`slate-700/70`), centrée verticalement sur les points (`top: 33 px`).
- **Trait rempli** : segment superposé (`cyan-400/80` / `emerald-400/80`) de largeur `fillRatio * 100 %`, calculé par interpolation linéaire par morceaux entre les positions des paliers selon `completedContracts`.
- **États des points** :
  - `acquired` (palier déjà débloqué) : pastille pleine (`emerald-950/90`, bordure `emerald-400/70`), opacité 100 %, coche discrète (`✓`, 10 px) en coin supérieur droit de la pastille ; reste visible pour consulter les anciens éléments débloqués.
  - `current` (prochain palier à débloquer) : pastille mise en valeur (`amber-950/80`, bordure `amber-400`), opacité 100 %.
  - `future` (paliers verrouillés ultérieurs) : pastille atténuée (`slate-900/70`, bordure `slate-700/70`, `opacity-60`).

### Dimensions exactes (390 px et 1280 px)

| Paramètre | Mobile (390 px) | Bureau (1280 px) |
| --- | --- | --- |
| Largeur utile du conteneur | `~358 px` (marges page `16 px × 2`) | `768 px` (`max-w-3xl`) |
| Hauteur totale de la barre | `56 px` (≤ `64 px`) | `56 px` (≤ `64 px`) |
| Zone cliquable par point | `44 × 56 px` (≥ `44 px`) | `44 × 56 px` (≥ `44 px`) |
| Pastille visuelle | `30 × 30 px` | `30 × 30 px` |
| Icône dans la pastille | `20 × 20 px` | `20 × 20 px` |
| Libellé au-dessus (contrats) | `10 px` (`leading-[14px]`) | `10 px` (`leading-[14px]`) |
| Pas minimal entre centres (`minStepPx`) | `48 px` | `48 px` |
| Largeur rail pour 13 paliers | `620 px` (`> 358 px` → défilement horizontal du rail seul) | `100 %` (`768 px ≥ 620 px` → tient sans défilement) |

### Regroupement par palier

- **Un point = un palier distinct (`requiredContracts`)**, et non un point par objet. Les 65 objets du catalogue actuel se regroupent en **13 paliers** (`0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14`).
- Si un palier regroupe **15 objets** (ou plus), il reste représenté par **un seul point** sur la barre ; son icône représentative est celle du premier objet du palier selon l'ordre canonique (`role` > `ranged` > `melee` > `armor` > `kit` > `cosmetic`).
- Le clic sur le point ouvre `ModalDialog` qui liste **tous les objets** débloqués à ce seuil (icône, nom, catégorie).

### Adaptation au nombre de paliers (3 vs 15+)

- **Peu de paliers (ex. 3)** : largeur totale requise = `3 × 48 = 144 px` ≤ largeur conteneur (`358 px` ou `768 px`). Le rail occupe `100 %` de la largeur disponible sans défilement, et les points sont répartis uniformément (`0 %`, `50 %`, `100 %` entre les centres extrêmes).
- **Beaucoup de paliers (15+)** : largeur minimale du rail = `N × 48 px` (ex. `15 × 48 = 720 px`, `20 × 48 = 960 px`). Dès que `N × 48 px` dépasse la largeur du conteneur, seul le rail défile horizontalement (`overflow-x: auto`, `overscroll-behavior-x: contain`) ; la page reste strictement bornée à `390 px` sans débordement horizontal, et l'espacement minimal de `48 px` entre centres garantit l'absence de chevauchement (cibles `44 px` + `4 px` d'écart minimal).

### Distinction « acquis » vs « à venir » dans le détail (`ModalDialog`)

- **Palier acquis** : bandeau sobre émeraude (`✓ Acquis — X contrat(s)`) ; chaque objet de la liste affiche son icône, son nom et sa catégorie.
- **Prochain palier (`current`)** : bandeau ambre (`🔓 Prochain palier — encore Y contrat(s) (réalisés/requis)`), indiquant exactement ce qu'il reste à faire pour le débloquer.
- **Palier futur (`future`)** : bandeau neutre (`🔒 À venir — requis : X contrat(s), encore Y`), avec mention éventuelle d'un déblocage anticipé (ex. Chantier IV) si applicable.
