# Refonte de la navigation, Contrats (chronologie), Escouade à 3 Ferrailleurs & Atelier par bouton

## 1. Nouvelle structure de navigation

La navigation principale (`src/router/AppLayouts.tsx`, `src/layouts/RootLayout.tsx`) est recentrée sur les seules destinations permanentes, identiques en barre haute desktop et en barre basse mobile :

| Entrée | Route | Visibilité | Rôle |
| :--- | :--- | :--- | :--- |
| **Accueil** | `/` | Toujours visible | Point d'entrée, prochain contrat (`Carte N`), progression et accès rapides |
| **Contrats** | `/missions` | Toujours visible | Chronologie des récompenses + chronologie des missions + invitation Formation si inachevée |
| **Escouade** | `/escouade` | Dévoilement progressif (`navUnlocks.squad`) | Effectif des **3 Ferrailleurs**, boutons **Arme** / **Armure** par membre, Vivier, Modèles, Livrées |
| **Archives** | `/archives` | Desktop (nav) + mobile (icône d'action rapide) | Carrière, Manuel, Encyclopédie, Chronologie complète |
| **Paramètres** | `/parametres` | Icône d'action rapide `⚙️` | Audio, affichage, courbe de campagne, échelle de difficulté, remise à zéro |

### Ce qui a été supprimé de la navigation et pourquoi

1. **Encarts « retour à l'accueil » et gros en-têtes `PageLayout`** (`src/layouts/PageLayout.tsx`, `src/router/AppLayouts.tsx`, `src/domain/routes.ts`) :
   - **Supprimé** : le bandeau `header` plein cadre (`from-amber-950/70 ...`), le bouton `← Accueil` répété sur chaque page, et le fil d'Ariane redondant `Accueil / <Page>` sur les pages principales (`/missions`, `/escouade`, `/archives`, `/parametres`, `/camp`).
   - **Pourquoi** : la barre de navigation principale (en haut sur desktop, en bas sur mobile) assure déjà le retour à l'accueil en un clic depuis n'importe quel écran. Tout l'espace vertical récupéré revient directement au contenu.
   - **Conservé** : les fils d'Ariane utiles qui situent une **sous-page** (`Archives / Manuel`, `Archives / Encyclopédie`, `Archives / Chronologie`, `Admin / …`, ainsi que `Opération / …` sur les modales `/jeu/*`), et un titre `<h1>` accessible (`sr-only`) pour la hiérarchie lecteur d'écran.
2. **Entrée « Formation » retirée de la barre de navigation** :
   - **Supprimé** : l'onglet permanent `🎓 Formation` de la barre principale/basse.
   - **Remplacé par** : une invitation claire et non bloquante (`data-training-invite="true"`) directement en tête de la page **Contrats** tant que les **5 manœuvres** (`tuto1` à `tuto5`) ne sont pas toutes validées ; elle **disparaît complètement** dès que les 5 modules sont acquis. La route `/camp` reste joignable par lien direct tant que la formation est en cours ou via favori.
3. **Entrée « Atelier » en page entière retirée de la navigation** :
   - **Supprimé** : l'entrée `🎨 Atelier` dans la barre de navigation, sur `HomePage`, et dans le `Hud` en partie.
   - **Redirections propres** (`src/router/routeObjects.ts`) : `/atelier` et `/boutique` redirigent (`<Navigate replace />`) vers `/escouade` ; `/jeu/atelier` et `/jeu/boutique` redirigent vers `/jeu/escouade`. Aucun lien existant ni favori ne renvoie de 404.

---

## 2. Correction de la numérotation (`Carte N` vs `seed`)

- **Cause racine identifiée** : `getProceduralMission(seed)` utilisait la graine technique (`seed`) comme `code` (`CONTRAT #2602`) et `missionNumber`. Lorsque `HomePage`, `MissionsPage`, `useGameSession` ou `EndDialog` construisaient une mission à partir d'une `CampaignCard` (`cardNumber: 1, seed: 2602`), la graine fuyait comme numéro visible dans le titre, le bouton de lancement, le HUD et le bouton contrat suivant (`CONTRAT #2603 →`).
- **Correction à la source** (`src/game/missions.ts`, `src/game/campaign.ts`, `src/game/types.ts`, `src/utils/gameUrlSeed.ts`) :
  - `formatCampaignCardLabel(cardNumber)` produit toujours l'index de campagne **1-based** (`Carte 1`, `Carte 12`, …).
  - `CampaignCard` expose `label: "Carte N"` et `resolveCampaignCardMission(card)` retourne une `MissionDef` avec `code: "Carte N"`, `campaignCardNumber: N`, tout en préservant `seed` séparément.
  - Lorsqu'une graine technique doit apparaître (URL `/jeu?seed=1234`, débogage, archive Carrière sans index de campagne), elle est explicitement étiquetée `seed 1234` via `formatSeedLabel(seed)`.

---

## 3. Page Contrats : chronologie à fenêtre glissante

La grille paginée `#1 – #20`, la carte « Reprendre » et la barre de filtres catalogue (`Palier / Type / Statut`) sont **supprimées** au profit d'une vue chronologique en deux étages (`src/pages/MissionsPage.tsx`, `src/pages/missionsTimeline.ts`) :

1. **En haut — Chronologie des récompenses à débloquer** (`data-rewards-timeline="true"`) :
   - Frise horizontale `UnlockTimelineRail` affichant une fenêtre glissante de jalons (2 derniers paliers acquis + 5 prochains paliers à débloquer), position courante marquée (`completedLevels`), clic sur un jalon pour ouvrir sa fiche détaillée, et lien discret `Tout voir →` vers `/chronologie`.
2. **Au centre — Chronologie des missions** (`data-mission-timeline="true"`) :
   - **Action principale 1 clic** sur la carte en cours (`★ Carte N · En cours` → `▶ Jouer Carte N`).
   - **Historique (`index < currentIndex`)** : retour en arrière via `← Historique` / `Avancer →` ou au clavier, chaque carte passée reste **rejouable en 1 clic** (`↺ Rejouer`) avec son type, palier, `D` et record personnel.
   - **Horizon proche (`currentIndex + 1 .. currentIndex + 3`)** : **seules 3 cartes à venir** sont visibles, et **la seule indication autorisée est la difficulté** (palier, `D` et éventuel marqueur de pic). Par typage TypeScript strict (`UpcomingTimelineNode`), aucun champ `missionType`, `title`, `shortObj` ni aperçu de grille n'est transmis ni rendu.
   - **Au-delà (`index > currentIndex + 3`)** : cartes **verrouillées** (`LockedTimelineNode`) visuellement grisées avec cadenas `🔒` et libellé `Verrouillée`, **sans révéler la difficulté** (ni palier, ni `D`, ni pic).

### Choix de lisibilité pour 200+ cartes : fenêtre glissante bornée

- **Choix retenu** : une **fenêtre glissante** de **`9` cartes maximum** (`TIMELINE_PAST_RADIUS = 3`, carte courante `1`, `TIMELINE_UPCOMING_COUNT = 3`, `TIMELINE_LOCKED_TAIL = 2`), combinée au défilement horizontal tactile (`snap-x`) et aux boutons de parcours historique (`← Historique`, `★ Carte N`, `Avancer →`).
- **Pourquoi** : afficher 200+ pastilles dans le DOM nuit à la lisibilité mobile/desktop, alourdit la navigation clavier et pousse l'utilisateur à scroller indéfiniment. La fenêtre glissante garde la carte en cours immédiatement centrée, garantit O(1) nœuds DOM quelle que soit la longueur de la campagne (`200+` ou `1000` cartes), et empêche matériellement de scroller au-delà du mur verrouillé.
- **Accessibilité clavier** (`resolveTimelineKeyboardAction`) :
  - `←` / `→` : parcourt les cartes avec focus visible (`focus-visible:outline-2` + `--border-focus`) et décale automatiquement la fenêtre dans l'historique au bord gauche ;
  - `Début` (`Home`) / `Fin` (`End`) : saute à `Carte 1` ou revient immédiatement sur la carte en cours ;
  - `Entrée` / `Espace` : lance ou rejoue la carte focalisée uniquement si son état est `current` ou `past` (strictement inactif sur `upcoming` et `locked`).

---

## 4. Escouade à 3 Ferrailleurs & règles de l'atelier par bouton

### Passage à 3 Ferrailleurs (`L`, `Z`, `G`)

- `ECONOMY_LIMITS.maxSquad`, `RULES.maxSquad`, `KIT_LIMITS.maxDeployed`, `ARMOR_LIMITS.maxDeployed`, `KIT_LIMITS.maxPerPurchase` et `ARMOR_LIMITS.maxPerPurchase` passent de **5 à 3**.
- L'escouade de départ (`SQUAD_SLOTS`, `DEFAULT_SQUAD_LOADOUT`, `generateInitialSquadIndividuals`, `buildDeploy`, `buildGuaranteedFallbackMission`, `validateGeneratedMission`) compte **3 Ferrailleurs** :
  - **`L` — Chef Lask** (`FOREMAN_CUTTER`)
  - **`Z` — Zora** (`TORCH_PURGER`)
  - **`G` — Gordo** (`ROTARY_AUTOCANNON`, avec variantes procédurales tournantes sur `G`)
- `GENERATOR_VERSION` passe de `1.0.0` à **`2.0.0`** et `balanceHash` intègre `RULES.maxSquad` / `squadSize` (`f41e1e776205f530` → `379dc43861b4cc59`) : tout catalogue généré pour 5 Ferrailleurs est détecté comme périmé (`STALE_GENERATOR_VERSION` / `STALE_BALANCE_HASH`) et le jeu bascule proprement sur le générateur procédural.

### Règles de l'atelier par bouton (`Arme` et `Armure`)

Sur chaque carte des 3 Ferrailleurs dans `SquadPage` (`src/components/ux/SquadRosterSection.tsx`), deux boutons dédiés remplacent la liste géante d'armurerie/ravitaillement :

- **`⚔️ Arme`** (`data-member-weapon-btn={code}`) ouvre `MemberEquipmentPickerModal` en mode `weapon`, filtré strictement par `getFilteredMemberWeapons` (`src/components/ux/memberEquipmentFilter.ts`) :
  1. **Verrous de déblocage** : seules les armes certifiées (ou prêtées obligatoirement par le contrat, ou déjà équipées) apparaissent ; les armes verrouillées sont exclues.
  2. **Compatibilité châssis** : seules les armes compatibles avec l'armure portée par ce Ferrailleur sont proposées (sauf arme obligatoire de contrat avec bascule automatique vers son châssis minimal).
  3. **Abordabilité** : seules les armes gratuites, déjà en stock, prêtées ou achetables avec le solde courant apparaissent, chacune avec son **coût** et ses **effets** (statistiques + affinité personnelle du Ferrailleur).
  4. **Action directe** : `Équiper` (1 clic si gratuite / en stock / hors ligne) ou `Acheter (N ¤)` qui achète et équipe directement.
- **`🛡️ Armure`** (`data-member-armor-btn={code}`) ouvre `MemberEquipmentPickerModal` en mode `armor`, filtré strictement par `getFilteredMemberArmors` :
  1. **Verrous de déblocage** : respecte le palier système `squadArmors` (4 contrats) et `requiredLevels` par châssis (`SUPER_HEAVY` à 2 contrats).
  2. **Compatibilité arme** : seuls les châssis compatibles avec l'arme actuelle de ce Ferrailleur sont affichés.
  3. **Abordabilité** : uniquement le standard gratuit, les châssis en stock ou ceux achetables avec le solde courant, avec **coût** et **effets** (`PA`, `Mêlée`, défense, servomoteurs).
- Un compteur discret en pied de modale résume les éléments masqués (`incompatibles`, `verrouillées`, `hors budget`) sans polluer la sélection. Les livrées de consortium restent accessibles via l'onglet compact **🎨 Livrées** dans l'Escouade.
