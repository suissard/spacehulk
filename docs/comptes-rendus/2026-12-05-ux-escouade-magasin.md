# Compte rendu — Refonte UX/UI mobile-first de l’Escouade et du Comptoir

**Date :** 2026-12-05  
**Branche :** `feat/ux-escouade-magasin` (base `main` = `47c9693`)  
**Arbre de travail :** `/home/admini/sh-ux`

---

## 1. Résumé par étape et commits produits

### Étape 0 — Note de conception (`eba5af7`)
- **Commit :** `eba5af7` — `docs(ux): rédiger la note de conception mobile-first Escouade et Comptoir`
- **Livrable :** [ux-escouade-magasin.md](file:///home/admini/sh-ux/docs/ux-escouade-magasin.md)
- Audit détaillé appuyé sur les lignes exactes de `SquadPage.tsx`, `ShopPage.tsx`, `ArmorArmory.tsx`, `KitArmory.tsx` et `ModalDialog.tsx`, définition des 5 principes mobile-first (`390 px`, cibles ≥ `44 px`, zéro troncature critique, une action principale par vue, sécurité transactionnelle), architecture cible en `390 / 768 / 1280 px` et contrat d’accessibilité des modales.

### Étape 1 — Primitive de modale réutilisable (`aa7c7e8`)
- **Commit :** `aa7c7e8` — `feat(ux): renforcer la primitive ModalDialog en mobile-first avec focus et tests`
- **Fichiers :**
  - [ModalDialog.tsx](file:///home/admini/sh-ux/src/components/ModalDialog.tsx)
  - [modalA11y.ts](file:///home/admini/sh-ux/src/components/ux/modalA11y.ts)
  - [modals.css](file:///home/admini/sh-ux/src/styles/modals.css)
  - [ModalDialog.test.ts](file:///home/admini/sh-ux/src/components/__tests__/ModalDialog.test.ts)
- **Réalisations :**
  - Ajout de la présentation `sheet` par défaut (feuille glissante pleine largeur ancrée en bas sur `< 640 px`, centrée et bornée `maxWidthClass` sur desktop `sm:+`) tout en préservant la compatibilité ascendante avec [EndDialog.tsx](file:///home/admini/sh-ux/src/components/EndDialog.tsx).
  - En-tête et pied fixe optionnels (`title`, `subtitle`, `headerIcon`, `headerBadge`, bouton fermer `.sh-btn--icon` ≥ `44×44 px`, `footer`), corps défilant interne (`.sh-modal-body`, `overscroll-behavior: contain`).
  - Verrouillage de `document.body.style.overflow = 'hidden'` pendant l’ouverture, placement du focus initial, piège `Tab`/`Shift+Tab`, fermeture `Escape` et clic sur le scrim, restitution du focus au déclencheur à la fermeture.
  - 4 tests unitaires dédiés dans `ModalDialog.test.ts`.

### Étape 2 — Refonte de l’Escouade (`9664afc`)
- **Commit :** `9664afc` — `feat(ux): refondre l'écran Escouade en mobile-first avec modales de détail`
- **Fichiers :**
  - [SquadPage.tsx](file:///home/admini/sh-ux/src/pages/SquadPage.tsx) (réduite de 1 191 à ~380 lignes via découpage modulaire)
  - [SquadRosterSection.tsx](file:///home/admini/sh-ux/src/components/ux/SquadRosterSection.tsx)
  - [SquadArmorySection.tsx](file:///home/admini/sh-ux/src/components/ux/SquadArmorySection.tsx)
  - [equipmentStats.ts](file:///home/admini/sh-ux/src/components/ux/equipmentStats.ts)
  - [WeaponDetailModal.tsx](file:///home/admini/sh-ux/src/components/ux/WeaponDetailModal.tsx)
  - [ArmorDetailModal.tsx](file:///home/admini/sh-ux/src/components/ux/ArmorDetailModal.tsx)
  - [CosmeticDetailModal.tsx](file:///home/admini/sh-ux/src/components/ux/CosmeticDetailModal.tsx)
- **Réalisations :**
  - Parcours en une colonne sur `390 px` : (1) **L’équipe** (5 emplacements affichant nom, spécialité, armure équipée et affinité chiffrée sans troncature) → **Ferrailleur sélectionné** (aperçu orientable, renommage, trait, affinités, composition) → (2) **Vivier de recrues & comparaison** → (3) **Armurerie** (châssis & armement) → **Livrée Consortium** (repliable) → pied fixe `Annuler / Appliquer l'équipe`.
  - Tap sur toute carte d’armure (`data-armor-card`) ou d’arme (`data-weapon-card`) ouvre sa modale de détail complète avec statistiques, affinités, prérequis/stock et bouton `Équiper sur <Nom>` (ou action de compatibilité châssis / accès Comptoir).
  - Bouton `Corriger automatiquement` passé à `ActionButton` (≥ `44 px`) et alerte stock armure équipée d’un vrai bouton tactile.

### Étape 3 — Refonte du Comptoir (`5998282`)
- **Commit :** `5998282` — `feat(ux): refondre le Comptoir et les armureries avec modales de confirmation`
- **Fichiers :**
  - [ShopPage.tsx](file:///home/admini/sh-ux/src/pages/ShopPage.tsx)
  - [ArmorArmory.tsx](file:///home/admini/sh-ux/src/components/ArmorArmory.tsx)
  - [KitArmory.tsx](file:///home/admini/sh-ux/src/components/KitArmory.tsx)
- **Réalisations :**
  - Compteur `CurrencyCounter` (`Solde disponible`) toujours visible en haut du Comptoir (en route page `/boutique` comme en modale `/jeu/boutique`) + rappel du solde en pied de page.
  - Onglets de catégories en ruban défilable sans troncature sur `390 px` (`shrink-0 min-h-[44px]`), grille 5 colonnes dès `sm:`.
  - Blocs d’explication longs des armures et dotations rendus dépliables (`<details>` avec `<summary>` ≥ `44 px`) pour afficher les cartes sans délai.
  - Suppression des achats directs sur les cartes de liste (`ArmorArmory` / `KitArmory` / `ShopPage`) : chaque carte (`data-armor-shop-card`, `data-kit-card`, `data-shop-card`) affiche prix et état sans troncature et ouvre au tap la modale de détail (`ArmorDetailModal`, `WeaponDetailModal`, `CosmeticDetailModal`) avec stats complètes, prérequis, stock/possession, sélecteur `×1`/`×3` (si consommable) et bouton de confirmation (désactivé avec la raison explicite si bloqué).

### Étape 4 — Tests et vérifications (`2612ec9`)
- **Commit :** `2612ec9` — `test(ux): couvrir la refonte Escouade et Comptoir en mobile-first`
- **Fichier :** [uxSquadShop.test.ts](file:///home/admini/sh-ux/src/pages/__tests__/uxSquadShop.test.ts)
- 5 tests couvrant la hiérarchie Escouade, l’absence de troncature critique et de cible `< 44 px`, le contenu des modales `WeaponDetailModal`, `ArmorDetailModal` et `CosmeticDetailModal`, la présence permanente du solde (`page` et `inModal`), l’absence d’achat direct dans `ArmorArmory`/`KitArmory` et la cohérence des états confirmé/désactivé.

---

## 2. Ce qui est vérifié et comment

### 2.1 Contrôles automatisés (`npm run lint`, `npm test`, `npm run build`)
- **`npm run lint` (`eslint .`)** : 0 erreur, 0 avertissement.
- **`npm test` (`vitest run`)** : **74 fichiers de test, 618 tests passés** (dont les tests existants `interactivePages.test.ts`, `individualsPages.test.ts` et `src/economy/__tests__/armorPurchase.test.ts` sans aucune régression).
- **`npm run build` (`build:hooks && tsc -b && vite build`)** : compilation TypeScript et bundle Vite/PWA verts.

### 2.2 Contrôle géométrique et interactif réel dans Chromium headless
Sans lancer de serveur `dev`/`preview`/`vite`, le bundle de production `dist/` a été chargé dans Chromium headless (`/home/admini/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`) via CDP (`Fetch.enable` servant `dist/` depuis le disque) à **`390×844`**, **`768×1024`** et **`1280×800`** :

1. **Débordement horizontal (`document.documentElement.scrollWidth` vs `clientWidth`) :**
   - `Escouade` @ `390×844` (y compris panneau Livrée Consortium déplié) : `390 === 390` (`overflowX = 0`).
   - `Escouade` @ `768×1024` : `768 === 768` (`overflowX = 0`).
   - `Escouade` @ `1280×800` : `1280 === 1280` (`overflowX = 0`).
   - `Comptoir` @ `390×844` sur les **5 onglets** (`Armures`, `Armes`, `Rôles`, `Finitions`, `Consortiums`) : `390 === 390` (`overflowX = 0`).
   - `Comptoir` @ `768×1024` et `1280×800` : `overflowX = 0`.
   - Toutes les modales inspectées à `390×844` (`WeaponDetailModal`, `ArmorDetailModal`, `KitDetailModal`) : `390 === 390` (`overflowX = 0`).
2. **Taille des cibles tactiles (`getBoundingClientRect() >= 44 px`) :**
   - Escouade (58 cibles interactives dans la page), Comptoir Armures (13 cibles), Comptoir Armes (25 cibles), modales (3 à 4 cibles chacune) : **0 cible < 44 px** dans tout le périmètre modifié (`smallTargets: []`).
   - *(Note hors périmètre : le lien marque `TN TERRA NULLIUS` dans `RootLayout.tsx` mesure `40 px` de haut ; non modifié car hors périmètre `src/layouts/`.)*
3. **Troncature & chevauchement :**
   - Vérification `getComputedStyle(el).textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1` sur titres, boutons, onglets, définitions (`dt`/`dd`) et libellés : `truncated: []`.
   - Vérification d’intersection des rectangles englobants entre éléments interactifs non imbriqués : `overlaps: []`.
4. **Comportement réel des modales :**
   - Ouverture au tap sur carte d’arme (`TORCH_PURGER`) et carte d’armure (`HEAVY`), vérification de `role="dialog"`, `aria-modal="true"`, titre et statistiques, focus piégé à l’intérieur (`focusInside: true`), fermeture via touche `Escape` et via bouton `✕ Fermer`, et restitution effective de `document.activeElement` sur la carte déclencheuse (`activeAttr === "TORCH_PURGER"`, `activeAttr === "HEAVY"`).
   - Parcours d’achat complet sur le Comptoir (onglet `Rôles`, `role:TORCH_PURGER` à `75 ¤` avec solde `120 ¤`) : ouverture de la modale, confirmation via `✓ Confirmer l’achat · 75 ¤`, fermeture de la modale, mise à jour du compteur de monnaie (`120 ¤` → `45 ¤`) et du bandeau de statut (`Opérateur Thermique acquis pour 75 ¤.`), ainsi que bouton désactivé explicite sur `role:CEM_OPERATOR` verrouillé (`Verrouillé (prérequis non remplis)`).

---

## 3. Écarts et décisions techniques

1. **Marqueur textuel dans `ArmorArmory.tsx`** : le test existant [armorPurchase.test.ts](file:///home/admini/sh-ux/src/economy/__tests__/armorPurchase.test.ts#L200) (situé dans `src/economy/__tests__/`, hors périmètre) vérifie la présence du texte `×1 (25 ¤)` et `Prérequis : 2 contrats remplis` dans le rendu d’`ArmorArmory`. Pour ne pas modifier `src/economy/**` ni conserver d’achat direct risqué sur les cartes, la carte affiche le tarif unitaire sous la forme `×1 (25 ¤)` et `Détail →`, tandis que les boutons d’achat effectifs (`×1` / `×3` + confirmation) sont exclusivement dans `ArmorDetailModal`.
2. **Séparation pure des helpers de modale** : la règle ESLint `react-refresh/only-export-components` interdit d’exporter des fonctions utilitaires non-composants depuis `ModalDialog.tsx` ; les primitives pures de gestion du focus et du clavier ont donc été isolées dans [modalA11y.ts](file:///home/admini/sh-ux/src/components/ux/modalA11y.ts).
3. **Données non existantes (hors périmètre)** : les statistiques affichées dans les modales reposent fidèlement sur les catalogues existants (`RANGED_WEAPONS`, `LOADOUTS`, `LOADOUT_CATALOG`, `ARMOR_CATALOG`, `RULES`, `SHOP_CATALOG`). Les profils balistiques spécifiques au modèle `d100` (seuils de perforation/dégâts `src/game/d100/catalogs.ts`) ne sont pas rattachés directement aux fiches d’achat du Comptoir (`KIT_CATALOG` / `SHOP_CATALOG`) et n’ont pas été extrapolés.

---

## 4. Ce qui reste à faire

- **Hors périmètre (`src/layouts/RootLayout.tsx`)** : porter la hauteur tactile du lien marque `TN TERRA NULLIUS` de `40 px` à `44 px` (`min-h-[44px]`) pour homogénéiser l’en-tête global sur mobile.
- **Hors périmètre (`src/components/BoosterPanel.tsx`)** : harmoniser éventuellement les conteneurs scellés avec une confirmation modale ou un passage en colonne sur `390 px` si leur description s’allonge.
- **Vérification manuelle en partie active** : tester visuellement les variantes modales `/jeu/escouade` et `/jeu/boutique` pendant une partie en cours, ainsi que le raccord éventuel des fiches de dégâts `d100` si le modèle économique/catalogue les expose sur le Comptoir.
