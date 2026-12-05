# Compte rendu — Page Encyclopédie (« Terra Nullius »)

Date : 2026-12-05  
Branche : `feat/encyclopedie` (arbre de travail `/home/admini/sh-encyclo`)

---

## Étape 0 — Conception (`docs/encyclopedie.md`)
- **Commit** : `bfb243d` (`docs(encyclopedie): conception, sources de vérité et structure de la page`)
- **Réalisé** :
  - Cartographie complète des sources de vérité avec `fichier:ligne` pour les armes à distance (`src/game/weapons.ts`), armes de mêlée (`src/game/catalog/equipment.ts`, `src/game/combat.ts`, `src/game/d100/catalogs.ts`), armures (`src/game/armors.ts`, `src/game/catalog/bodies.ts`, `src/economy/armors.ts`), munitions d100 (`src/game/d100/catalogs.ts`), profils et presets ennemis (`src/game/catalog/units.ts`, `src/game/enemyProfile.ts`, `src/game/enemyRoster.ts`).
  - Documentation du pipeline de rendu des sprites (`composeSalvagerSvg`, `composeUnitSpecSvg`, `recolorSalvagerSvg`, `DEFAULT_SALVAGE_PALETTE`, `src/render/sprites.ts`).
  - Définition de la structure responsive (390 px / 768 px / 1280 px) et des règles de non-invention de données.

## Étape 1 — Modèle de données d'affichage
- **Commit** : `b9c592b` (`feat(encyclopedie): modèle de données d'affichage et tests unitaires`)
- **Réalisé** :
  - Création de `src/components/encyclopedia/encyclopediaModel.ts` : fonction pure `buildEncyclopediaEntries()` transformant les catalogues réels en 29 entrées normalisées (13 armes à distance + 6 armes de mêlée = 19 armes, 4 armures, 6 monstres), sans accès DOM ni état.
  - Fonction pure `filterAndSortEncyclopediaEntries()` (filtrage par catégorie, recherche insensible à la casse et aux accents, tri par ordre du catalogue, nom A→Z ou coût).
  - Tests unitaires dans `src/components/encyclopedia/__tests__/encyclopediaModel.test.ts` (4 tests) vérifiant l’exactitude des comptes par rapport aux catalogues, l’absence d’entrée fantôme, la présence de nom/sprite/stats et la fidélité des valeurs.

## Étape 2 — Page, composants et navigation
- **Commit** : `7d9713e` (`feat(encyclopedie): page, composants d'affichage, route et navigation`)
- **Réalisé** :
  - `src/components/encyclopedia/EncyclopediaSprite.tsx` : rendu SVG fidèle via `composeSalvagerSvg` / `composeUnitSpecSvg` encodé en data URI.
  - `src/components/encyclopedia/EncyclopediaCard.tsx` : carte tactile (`min-h-[76px]`, `min-w-0`, titre non tronqué) avec sprite, badge de catégorie, prix et ligne de synthèse.
  - `src/components/encyclopedia/EncyclopediaDetailModal.tsx` : réutilisation directe de `src/components/ModalDialog.tsx` (non modifié) affichant toutes les sections D6 et d100 ainsi que les affinités/contraintes.
  - `src/pages/EncyclopediaPage.tsx` : 3 sections filtrables (Armes, Armures, Monstres), recherche, tri, grille mobile-first (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`).
  - Routes `/encyclopedie` et `/jeu/encyclopedie` ajoutées dans `src/domain/routes.ts` et `src/router/routeObjects.ts`, et entrée `Encyclopédie` (📚) ajoutée dans `src/router/AppLayouts.tsx`.
  - Aucune modification sur les fichiers hors périmètre (`SquadPage.tsx`, `ShopPage.tsx`, `ArmorArmory.tsx`, `KitArmory.tsx`, `ModalDialog.tsx`).

## Étape 3 — Tests et vérification
- **Commit** : `3470f05` (`test(encyclopedie): tests de rendu, complétude des catalogues et fiches`)
- **Réalisé & vérifié** :
  - `src/pages/__tests__/encyclopediaPage.test.ts` (5 tests via `renderToStaticMarkup` et `MemoryRouter`) :
    - Montage de `/encyclopedie` (RootLayout + PageLayout) et `/jeu/encyclopedie` (GameLayout + ModalLayout).
    - Vérification du compte exact des cartes rendues et des sprites SVG (`19` armes + `4` armures + `6` monstres = `29` cartes et `29` sprites).
    - Vérification du filtrage par recherche et du rendu des fiches de détail (`HEAVY_RIVETER`, `SUPER_HEAVY`, `mycelium_mother`).
    - Vérification des classes mobile-first (`grid-cols-1`, `min-w-0`, `min-h-[44px]`, absence de `truncate` sur `<h3>`).
  - Suite complète exécutée : `npm run lint` (0 erreur), `npm test` (74 fichiers, 618 tests passés), `npm run build` (`build:hooks`, `tsc -b`, `vite build` verts).

---

## Liste exhaustive de ce qui n’est pas couvert

1. **Vérification visuelle interactive en navigateur réel (390 px / 768 px / 1280 px)** : aucun serveur (`npm run dev`/`preview`/`vite`) n’étant autorisé, le rendu pixel, le défilement réel des modales et l’absence de débordement horizontal n’ont pas été inspectés dans un navigateur headless ; la vérification repose sur l’analyse statique des classes Tailwind et les tests `renderToStaticMarkup`.
2. **Interactions DOM client (clics sur onglets, saisie clavier dans `<input type="search">`, fermeture `Escape` de la modale)** : l’environnement de test Vitest du dépôt étant en mode Node (`react-dom/server`) sans `jsdom`/`@testing-library/react`, ces interactions n’ont pas été simulées dans un DOM navigateur (la logique de filtrage/tri sous-jacente est testée unitairement, et `ModalDialog` est réutilisé tel quel).
3. **Équipements de l’Éclaireur (`rivet_carbine`, `utility_blade`)** : présents dans `src/game/catalog/equipment.ts` pour le preset `scout_recon`, mais absents de `RANGED_WEAPONS` et `D100_MELEE_WEAPONS` ; ils ne figurent pas comme entrées autonomes dans les sections Armes afin de garder une correspondance 1:1 avec les armes jouables de l’arsenal.
4. **Demandes hors périmètre** : `src/components/ModalDialog.tsx` a été réutilisé tel quel sans modification.
