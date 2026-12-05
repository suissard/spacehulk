# Note de conception UX/UI — Refonte mobile-first de l’Escouade et du Comptoir

**Projet :** Terra Nullius — Salvage Tactique · 2300  
**Branche :** `feat/ux-escouade-magasin` (base `main` = `47c9693`)  
**Largeur de référence mobile :** `390 px` (paliers adaptatifs `768 px` et `1280 px`)  
**Périmètre :** `ModalDialog.tsx`, `SquadPage.tsx`, `ShopPage.tsx`, `ArmorArmory.tsx`, `KitArmory.tsx`, `src/styles/*`, nouveaux composants sous `src/components/ux/`.

---

## 1. Le problème (audit sur le code réel)

### 1.1 Écran Escouade (`src/pages/SquadPage.tsx`, 1 191 lignes)
1. **Sélecteur des 5 Ferrailleurs illisible à `390 px` (`SquadPage.tsx:505-579`)** :
   - La grille `grid-cols-5 gap-1.5` (`SquadPage.tsx:508`) divise ~`342 px` utiles (`390 px` moins les marges de `RootLayout.tsx:114` et `SquadPage.tsx:401`) en 5 colonnes de ~`63 px`.
   - Conséquence : le nom (`SquadPage.tsx:564-566`, `text-[11px] truncate`) et le couple spécialité/affinité (`SquadPage.tsx:567-575`, `text-[10px] truncate`) sont tronqués dès 6 à 7 caractères (ex. `Autocanon` ou `Chalumeau · +1 Tir`).
   - L’armure équipée par chaque emplacement est totalement absente de cette barre (`SquadPage.tsx:529-577`) : le joueur doit inspecter les 5 emplacements un par un pour connaître leur châssis.
2. **Empilement monolithique et hiérarchie plate (`SquadPage.tsx:401-1172`)** :
   - La page enchaîne sans séparation claire : bandeau mission (`411-454`), bandeau dotations (`456-476`), alertes (`478-502`), 5 onglets (`505-579`), fiche d’édition + renommage + affinités (`582-690`), vivier de 6 recrues + comparaison (`693-811`), 4 armures (`814-895`), 18 armes + fiche technique inline (`898-1046`), accordéon peinture (`1049-1165`) et réinitialisation (`1167-1171`).
   - Sur téléphone, modifier l’armement ou l’armure du Ferrailleur actif éloigne visuellement sa fiche et son aperçu, et le panneau de mécanique d’arme (`991-1045`) se trouve tout en bas hors champ lors d’un tap sur une carte verrouillée.
3. **Cibles tactiles insuffisantes et troncatures sur cartes (`SquadPage.tsx:486-492, 716-749, 830-895, 908-988`)** :
   - Bouton « Corriger automatiquement » à `min-h-[40px]` (`489`, sous les `44 px` requis).
   - Lien « Acheter » dans l’alerte armure sans zone tactile (`886-892`, simple `<button className="underline ...">`).
   - Cartes du vivier en `grid-cols-2` (`716`) sans hauteur minimale explicite, avec nom et trait tronqués (`738, 745`).
   - Cartes d’armure en `grid-cols-2` (`830`) avec `text-[11px] truncate` (`853`), `text-[10px] truncate` (`868`) et `text-[9px] truncate` (`873`) : les bonus de mêlée/défense et le niveau de servomoteurs sont coupés.
   - 18 cartes d’armement fixées à `h-[64px]` (`931`) avec nom de rôle et d’arme tronqués (`942-949, 983-985`) ; aucune modale dédiée ne permet de lire les statistiques d’arme (dés, seuil, portée, munitions, Alerte, enrayage, affinité individuelle chiffrée) ni celles d’armure (PA, bonus mêlée, dés défensifs, armes compatibles).

### 1.2 Écran Comptoir (`src/pages/ShopPage.tsx`, `src/components/ArmorArmory.tsx`, `src/components/KitArmory.tsx`)
1. **Solde absent en contexte modal (`ShopPage.tsx:133-419`, `AppLayouts.tsx:250-271`)** :
   - Hors partie (`AppRootLayout`), le solde est dans le header global ; en cours de partie (`/jeu/boutique`, `inModal={true}`), `ModalLayout` n’affiche pas `CurrencyCounter`. Seul `Total cumulé en campagne` apparaît en pied de `ShopPage.tsx:409-411`. Le joueur ne voit donc pas son solde disponible pendant l’achat.
2. **Risque d’achat accidentel ou confirmé à l’étroit (`ArmorArmory.tsx:160-178`, `KitArmory.tsx:152-201`, `ShopPage.tsx:331-376`)** :
   - Dans `ArmorArmory.tsx:160-178`, les boutons `×1` et `×3` achètent **sans confirmation** dès le premier tap, exposant à une dépense involontaire sur mobile. En outre, un bouton désactivé n’explique pas un solde insuffisant (`ArmorArmory.tsx:148-157` n’affiche que `LEVEL_LOCKED`).
   - Dans `KitArmory.tsx:152-168` et `ShopPage.tsx:331-345`, la confirmation inline comprime `Annuler` + `✓ Confirmer …` dans un pied de carte étroit à `390 px`.
3. **Troncatures et densité sur `390 px` (`ShopPage.tsx:145, 175, 289-316`, `ArmorArmory.tsx:99`, `KitArmory.tsx:56-78, 121-125`)** :
   - Onglets en `grid-cols-2 sm:grid-cols-5` (`ShopPage.tsx:145`) avec `truncate` (`175`) créant une 3e ligne orpheline sur mobile.
   - Pavé d’explication permanent de 4 puces en haut de `KitArmory.tsx:56-78` (~`160 px` de hauteur avant la première carte).
   - Titres d’armures (`ArmorArmory.tsx:99`), d’armes (`KitArmory.tsx:121-125`) et de rôles/finitions/consortiums (`ShopPage.tsx:289-300`) tous tronqués en `truncate`, avec description coupée par `line-clamp-2` (`ShopPage.tsx:314`).
   - Absence de statistiques complètes d’arme (dés, seuil, portée, Alerte, munition, armure minimale) avant d’acheter une qualification ou une dotation.

### 1.3 Primitive de modale (`src/components/ModalDialog.tsx`, `src/styles/modals.css`)
- Centrage unique (`flex items-center justify-center`, `ModalDialog.tsx:106`) avec marges périphériques sur `390 px`, sans comportement feuille glissante / plein écran mobile.
- Pas de blocage de défilement de la page sous-jacente (`body`), pas de classes d’entrée cohérentes (`sh-scrim-enter`, `sh-modal-enter`), et filtrage de focus dépendant uniquement d’`offsetParent !== null` (`ModalDialog.tsx:64`).
- Aucun test unitaire dédié couvrant ouverture, fermeture Échap, clic fond, et restitution du focus au déclencheur.

---

## 2. Les principes retenus (mobile first — référence `390 px`)

1. **Lisibilité zéro troncature des données critiques** : à `390 px`, aucun nom d’unité, rôle/spécialité, affinité chiffrée (`+1 Tir`, `-1 Mêlée`), armure, prix ou état d’achat n’est coupé par `truncate` ou `line-clamp` sur les vues principales et les modales. Les listes en une colonne sur mobile remplacent les grilles serrées à 5 ou 2 colonnes quand le texte l’exige.
2. **Cibles tactiles ≥ `44 px` et zone de tap claire** : tous les boutons, onglets, cartes interactives et fermetures respectent `min-h-[44px]` (≥ `44×44 px`), avec espacement suffisant (`gap-2` / `8 px`) pour éviter les erreurs au pouce.
3. **Hiérarchie claire en une colonne & une action principale par vue** :
   - Sur **Escouade**, le parcours suit l’ordre naturel de décision : **(1) L’équipe (5 emplacements) → (2) Le Ferrailleur actif & son vivier de recrues → (3) L’armurerie (armures & armes)**, avec une action principale fixe en pied de page (`Appliquer l’équipe`).
   - Sur **Comptoir**, le solde reste visible tout au long du parcours, et chaque carte est un point d’entrée vers la **modale de détail**, où se trouve l’action principale unique d’achat (avec quantité si consommable).
4. **Sécurité transactionnelle par modale de détail** : on ne dépense jamais sur un tap impulsif dans la liste. Taper une carte d’arme, d’armure, de rôle ou d’apparence ouvre une modale claire montrant toutes les stats, les prérequis, le stock/possession et le bouton d’achat explicite (ou la raison exacte de son blocage).
5. **Cohérence de primitive unique** : toutes les fenêtres contextuelles utilisent exclusivement `ModalDialog` (`role="dialog"`, `aria-modal="true"`, feuille glissante sur mobile, boîte bornée sur desktop, focus piégé et restitué).

---

## 3. Structure cible des deux écrans (390 px / 768 px / 1280 px)

### 3.1 Écran Escouade (`SquadPage.tsx` + composants `src/components/ux/`)

| Zone | Contenu & rôle | `390 px` (Mobile) | `768 px` (Tablette) | `1280 px` (Desktop) |
|---|---|---|---|---|
| **1. Bandeau contrat & alertes** | Contrat ciblé (`code`, titre), progression prochain rôle, alertes contraintes/dotations + boutons `Aléatoire`, `Défaut`, `Corriger` (`>=44px`) | Empilement vertical 1 col. | Ligne synthétique avec actions à droite | Ligne synthétique compacte |
| **2. L’équipe (5 emplacements)** | Liste des 5 titulaires : code, icône d’arme, nom complet du Ferrailleur, spécialité/arme, **affinité chiffrée** sur cette arme, **armure équipée** + badge prêt/requis | **1 colonne** de 5 cartes tactiles (`min-h-[56px]`), zéro troncature | Grille `2` puis `5` colonnes si large, libellés multi-lignes lisibles | Grille 5 cartes spacieuses ou colonne maître-détail |
| **3. Ferrailleur sélectionné & Vivier** | Sous-bloc **Titulaire actif** (aperçu SVG orientable, renommage, trait, toutes ses affinités, châssis/mains) + sous-bloc **Vivier de recrues** (cycle, renouveler, cartes recrues avec trait + affinités chiffrées + comparaison côte-à-côte + bouton `Affecter`) | **1 colonne** : Titulaire actif puis Vivier en pile verticale (cartes recrues en 1 col.) | Vivier en `2` colonnes + comparaison 2 cols | Disposition 2 colonnes : Titulaire à gauche, Vivier + comparaison à droite |
| **4. Armurerie (Armures & Armes)** | **4 cartes d’armure** + **18 cartes d’armement**. Chaque carte affiche les infos essentielles sans troncature et s’équipe ou **ouvre la modale de détail** au tap (et un bouton/tap clair pour inspecter/équiper) | **1 colonne** pour armures & armes (ou liste structurée lisible sans troncature) | Grille `2` colonnes | Grille `2` à `4` colonnes |
| **5. Livrée Consortium (optionnel)** | Accordéon replié par défaut : choix Consortium, finitions d’armes, appliquer à l’équipe | Accordéon pleine largeur, options en 1 col. | Grille 2 cols | Grille 2 cols |
| **6. Pied fixe** | Action secondaire (`Annuler`/`Retour`) + **Action principale** (`Appliquer l’équipe`) | Boutons `48 px` en pied collant | Idem | Idem |

> Note d’interaction Escouade : Taper une carte d’**armure** ou d’**arme** ouvre sa **modale de détail** (ou propose l’inspection complète avec bouton principal `Équiper sur <Ferrailleur>` / `Débloquer au Comptoir` / `Acheter des châssis`). Les actions existantes (affecter une recrue, renommer, rotation du vivier, aléatoire, défaut, peinture Consortium/finitions, appliquer) sont toutes conservées.

### 3.2 Écran Comptoir (`ShopPage.tsx` + `ArmorArmory.tsx` + `KitArmory.tsx` + `src/components/ux/`)

| Zone | Contenu & rôle | `390 px` (Mobile) | `768 px` (Tablette) | `1280 px` (Desktop) |
|---|---|---|---|---|
| **1. Barre de contexte & solde** | **Compteur de solde `¤` toujours visible** (avec delta animé) + accès rapide `Équipe` (`>=44px`) + bandeau statut `role="status"` | Barre compacte sticky en haut de la vue | Barre horizontale avec solde à droite | Idem |
| **2. Onglets catégories** | `Armures`, `Armes`, `Rôles`, `Finitions`, `Consortiums` avec compteur (`×stock` ou `acquis/total`) | Ruban horizontal défilable (`overflow-x-auto`, boutons `shrink-0 min-h-[44px]`, zéro troncature) | Grille 5 colonnes égales | Grille 5 colonnes égales |
| **3. Catalogue & conteneurs** | Aide repliable concise (`<details>` / bouton dépliable pour dotations/armures), `BoosterPanel`, puis liste de **cartes compactes et lisibles** : icône/aperçu, nom complet, sous-titre/rôle, badge d’état immédiat (`Possédé`, `En stock ×N`, `Disponible`, `Solde bas`, `Verrouillé`), prix visible (`¤`) | **1 colonne** de cartes aérées (`>=44px`), tap sur toute la carte = ouverture modale | Grille **2 colonnes** | Grille **2 à 3 colonnes** |
| **4. Pied fixe** | Total cumulé en campagne + bouton `Fermer` si `inModal` | Empilement propre sans débordement | Ligne horizontale | Ligne horizontale |

---

## 4. Contrat des modales de détail

Toutes les modales de détail s’appuient sur `ModalDialog` (`src/components/ModalDialog.tsx`).

### 4.1 Ouverture & fermeture
- **Ouverture** : **tap direct sur la carte** de l’arme, de l’armure, du rôle, de la finition ou du consortium (la carte entière est interactive : `<button>` ou élément interactif sémantique dédié avec focus visible et hauteur ≥ `44 px`, jamais un petit bouton `i` discret).
- **Fermeture** :
  1. Bouton explicite `✕` / `Fermer` en en-tête (cible ≥ `44×44 px`, `aria-label="Fermer …"`).
  2. Touche clavier `Escape` (`Échap`).
  3. Tap / clic sur le fond assombri (`.sh-modal-scrim`).

### 4.2 Contenu des modales de détail

#### A. Modale Arme / Rôle (`WeaponDetailModal`)
- **En-tête** : icône vectorielle (`RoleWeaponIcon`), nom de l’arme, nom du rôle/spécialité, badge de statut (débloqué / verrouillé / requis par contrat / stock dotation).
- **Statistiques complètes** (issues de `RANGED_WEAPONS`, `LOADOUT_CATALOG`, `ARMOR_CATALOG`) :
  - Mode de tir (Direct ou Zone), Dés & seuil de touche (ex. `2D6 sur 5+`, Tir Soutenu `4+`, ou gabarit section `2+`), Portée (`illimitée` ou `N cases`), Munitions / rechargement, État d’Alerte & règle d’enrayage/surchauffe, Capacité spéciale (Arc en chaîne, Perforant, Onde de choc, Explosion, Anti-Alpha) et profil corps-à-corps / modules CEM le cas échéant.
  - **Armure minimale requise** (`servoLabel` + nom de châssis).
- **Affinités** (en contexte Escouade ou avec l’équipe) : bonus/malus chiffré du Ferrailleur sélectionné sur cette arme (`+1 Tir`, `-1 Mêlée`, `Neutre`), et rappel du ou des titulaires ayant une affinité pour cette arme.
- **Disponibilité, prix & prérequis** :
  - État de déblocage du rôle (`débloqué`, `prêt de contrat`, ou `prérequis exact`), stock de dotations (`×N / 10`), prix de la qualification ou prix de la dotation unitaire (`¤`).
- **Action principale** :
  - Contexte **Escouade** : `Équiper sur <Nom>` (désactivé avec raison explicite si rôle verrouillé ou châssis insuffisant ; bouton secondaire vers changement d’armure ou Comptoir si pertinent).
  - Contexte **Comptoir (Rôles)** : `Acheter qualification · <Prix> ¤` (ou `Appliquer` / `Déjà possédé`, ou bouton désactivé avec raison explicite : `Prérequis manquant`, `Il manque X ¤`, `Connexion requise` / `Hors ligne`).
  - Contexte **Comptoir (Armes / Dotations)** : sélecteur de quantité (`×1` / `×3`) + bouton unique `Acheter ×Q · <Total> ¤` (désactivé avec raison explicite si rôle verrouillé, stock plein, solde insuffisant ou hors ligne).

#### B. Modale Armure (`ArmorDetailModal`)
- **En-tête** : aperçu SVG du scaphandre/exosquelette (`composeSalvagerSvg`), nom complet, catégorie (`Armure Légère` / `Standard` / `Lourde` / `Super-Lourde`), badge de stock (`Illimité` ou `Stock : N/10`).
- **Statistiques complètes** (issues de `ARMOR_CATALOG`) :
  - Points d’Action par tour (`3`, `4` ou `5 PA`),
  - Niveau de servomoteurs (`Sans`, `Niv. 1`, `Niv. 2`, `Niv. 3`),
  - Bonus de mêlée de face (`+0` / `+1`),
  - Modificateur défensif frontal (`0` / `-1 dé ennemi`),
  - Liste des armes compatibles avec ce palier de servomoteurs.
- **Disponibilité, prix & prérequis** : coût unitaire (`Gratuit` ou `15/25/40 ¤`), règle consommable, prérequis en contrats remplis (`requiredLevels`).
- **Action principale** :
  - Contexte **Escouade** : `Équiper sur <Nom>` (avertit si l’arme actuelle sera réinitialisée ou si stock = 0 en mode strict).
  - Contexte **Comptoir (Armures)** : sélecteur quantité (`×1` / `×3`) + bouton unique `Acheter ×Q · <Total> ¤` (désactivé avec raison explicite si `LEVEL_LOCKED`, `STOCK_FULL`, `INSUFFICIENT_FUNDS`, ou mode hors ligne/invité).

#### C. Modale Finition / Consortium (`CosmeticDetailModal`)
- Aperçu SVG réel avec la livrée ou finition appliquée, nom, sous-titre, description complète, prérequis/prix/statut, et action unique (`Acheter · <Prix> ¤` ou `Appliquer à toute l’équipe`, ou bouton désactivé avec raison explicite).

### 4.3 Accessibilité de la primitive `ModalDialog`
- `role="dialog"`, `aria-modal="true"`, `aria-labelledby={titleId}`, `aria-describedby={descriptionId}` (si fourni).
- **Présentation responsive** : feuille glissante pleine largeur ancrée en bas sur mobile (`< 640 px`, `max-h-[92dvh]`, coins supérieurs arrondis, défilement interne avec `overscroll-contain`), centrée à largeur bornée (`maxWidthClass`) sur `sm:` / desktop.
- **Cycle de focus** :
  - À l’ouverture, mémorisation de `document.activeElement` et placement du focus sur le premier élément focusable (ou le conteneur `tabIndex={-1}`).
  - Piège `Tab` / `Shift+Tab` bouclant à l’intérieur de la modale.
  - Verrouillage du scroll du `document.body` pendant l’ouverture.
  - À la fermeture (bouton, `Échap`, clic fond, ou passage `open -> false`), **restitution systématique du focus** à l’élément déclencheur si toujours présent dans le DOM.

---

## 5. Ce que nous ne changeons pas

- **Routage et navigation globale** : aucune modification de `src/router/**`, `src/layouts/**`, `src/domain/routes.ts` ni des barres de navigation.
- **Moteur tactique et règles de jeu** : aucune modification de `src/game/**` (ni règles d100, ni coûts PA, ni génération d’individus, ni catalogue d’armes/armures).
- **Règles économiques et réseau** : aucune modification de `src/economy/**`, `src/net/**`, `server/**`.
- **Contrats fonctionnels existants** : toutes les capacités actuelles de `SquadPage` (renommage, rotation du vivier, comparaison, affectation, aléatoire, défaut, peinture Consortium, finitions, validation mission) et de `ShopPage` (5 catégories, BoosterPanel, application immédiate des cosmétiques possédés) sont préservées.
- **`EndDialog.tsx`** : conserve son contenu et ses animations ; il bénéficie automatiquement du renforcement de `ModalDialog` sans régression visuelle.
- **Dépendances & serveur** : aucun ajout de paquet npm, aucun lancement de serveur de développement.

---

## 6. État réalisé (mise à jour de fin de mission)

- **Primitive modale (`ModalDialog.tsx`, `src/components/ux/modalA11y.ts`, `src/styles/modals.css`)** : présentation feuille glissante pleine largeur sur mobile (`sheet`, `max-h-[92dvh]`, coins supérieurs arrondis) et modale centrée bornée sur desktop (`sm:`), verrouillage du défilement du `body`, défilement interne `overscroll-contain`, piège à focus `Tab`/`Shift+Tab`, fermeture sur `Escape` et clic fond, et restitution systématique du focus au déclencheur. Couvert par `src/components/__tests__/ModalDialog.test.ts`.
- **Modales de détail partagées (`src/components/ux/WeaponDetailModal.tsx`, `ArmorDetailModal.tsx`, `CosmeticDetailModal.tsx`, `equipmentStats.ts`)** : statistiques complètes des 18 rôles/armes et 4 châssis d’armure, affinités d’équipage chiffrées, disponibilité/prérequis/stock, et action principale contextuelle (équiper ou acheter avec raison explicite si bloqué).
- **Escouade (`src/pages/SquadPage.tsx`, `SquadRosterSection.tsx`, `SquadArmorySection.tsx`)** : parcours mobile en une colonne à `390 px` (1. L’équipe 5 emplacements → Ferrailleur actif → 2. Vivier de recrues & comparaison → 3. Armurerie châssis & armes → Livrée Consortium optionnelle), zéro troncature sur les libellés critiques, cibles ≥ `44 px`, toutes les actions existantes conservées.
- **Comptoir (`src/pages/ShopPage.tsx`, `src/components/ArmorArmory.tsx`, `src/components/KitArmory.tsx`)** : compteur `CurrencyCounter` (`Solde disponible`) toujours visible en en-tête (mode page et mode modale), onglets défilables sans troncature à `390 px`, aides repliables (`<details>`), cartes compactes ouvrant la modale de détail au tap (zéro achat involontaire au tap direct), sélecteur de quantité `×1`/`×3` et bouton de confirmation désactivé avec motif explicite si impossible.
- **Vérification (`src/pages/__tests__/uxSquadShop.test.ts` + contrôle Chromium headless à `390×844`, `768×1024`, `1280×800`)** : `overflowX = 0` (`scrollWidth === clientWidth`), aucune cible `< 44 px` dans le périmètre, aucun chevauchement et aucune troncature détectée.
