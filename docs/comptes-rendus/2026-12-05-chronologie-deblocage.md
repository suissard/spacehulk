# Compte rendu — Chronologie de déblocage du matériel

Date : 2026-12-05
Branche : `feat/chronologie-deblocage` (depuis `main` = `24b5b9d`)

## Étape 0 — Conception (`9125d85`)

- Rédaction de `docs/chronologie-deblocage.md` avant tout code.
- Inventaire complet des sources de déblocage (`src/game/unlocks.ts`, `src/game/armors.ts`, `src/economy/armors.ts`, `src/game/shop.ts`, `src/economy/catalogMeta.ts`, `src/game/weapons.ts`, `src/economy/kits.ts`, `src/paint/palette.ts`).
- Définition d'une source unique de vérité par objet (`requiredContracts`), avec dérivation des valeurs manquantes depuis `ROLE_UNLOCK_SCHEDULE` et exclusion explicite des livrées gratuites de départ (`CONSORTIUM_PRESETS`) et de l'équipement ennemi.

## Étape 1 — Modèle et calcul pur (`ba7c856`)

- Mutualisation de `MELEE_WEAPONS_CATALOG` et `RANGED_TO_LOADOUT` dans `src/game/weapons.ts` (réutilisés par `src/components/encyclopedia/encyclopediaModel.ts` et `src/economy/unlockTimeline.ts`, sans duplication).
- Création de `src/economy/unlockTimeline.ts` (`buildUnlockTimeline`, `getTimelinePreviewItems`, `getNextTimelineMilestone`, `formatContractsLabel`).
- Placement dans `src/economy/` pour respecter l'architecture sans cycle inter-modules (vérifié par `src/hooks/__tests__/useGameContexts.test.ts`).
- Tests unitaires dans `src/economy/__tests__/unlockTimeline.test.ts` (7 tests) :
  - Couverture exacte des 65 objets (18 rôles + 13 armes à distance + 6 armes de mêlée + 4 armures + 16 dotations + 8 finitions/consortiums), sans oubli ni doublon.
  - Tri stable et déterministe (`requiredContracts`, catégorie, nom).
  - États `acquired`, `next`, `locked` vérifiés à 0, 1, 5 et 99 contrats, ainsi qu'avec `unlockedLoadouts` (Tuto IV).
  - Test de dynamisme : ajout synthétique de `skin:test-synthetique-12` à 12 contrats, vérifié à sa position exacte.

## Étape 2 — Composant de frise et modale (`0184825`)

- Ajout des styles `.sh-timeline-rail` (`overflow-x: auto`, `overscroll-behavior-x: contain`, `overscroll-behavior-y: auto`) et `.sh-timeline-item` (timelapse progressif + repli complet sous `prefers-reduced-motion: reduce`) dans `src/styles/menus.css`.
- Création de `src/components/UnlockTimeline.tsx` (rail défilant, repère « Vous êtes ici », mise en évidence du prochain palier, liseré de couleur par catégorie, cibles ≥ 44 px, `role="list"`, `aria-live="polite"`).
- Création de `src/components/UnlockDetailModal.tsx` basé sur `ModalDialog` et enrichi avec `buildEncyclopediaEntries()` et `EncyclopediaSprite` / `RoleWeaponIcon`.
- Tests dans `src/components/__tests__/UnlockTimeline.test.ts` (3 tests) : rendu des 65 boutons, repère joueur, classes ≥ 44 px, mise en évidence et ouverture de fiche avec stats d'encyclopédie.

## Étape 3 — Intégration (`aa51ce3`)

- Ajout des routes `/chronologie` et `/jeu/chronologie` dans `src/domain/routes.ts`, `src/router/routeObjects.ts` et accès rapide mobile/desktop dans `src/router/AppLayouts.tsx`.
- Création de `src/pages/TimelinePage.tsx` (compteurs en tête, filtres par état et par catégorie ≥ 44 px, frise complète).
- Ajout de la section compacte « Prochains déblocages » (6 éléments + lien « Voir toute la chronologie → ») sur `src/pages/HomePage.tsx`.
- Remplacement du texte « Prochain rôle débloqué » / « · Prochain : … » dans `src/pages/SquadPage.tsx` et `src/pages/MissionsPage.tsx` par un renvoi vers la chronologie.
- Tests d'intégration dans `src/pages/__tests__/timelinePage.test.ts` (3 tests).

## Étape 4 — Vérification et métriques

- **Comptage réel vs affiché** : catalogue réel = **65** objets déblocables ; frise `/chronologie` = **65** cartes rendues (vérifié automatiquement dans `unlockTimeline.test.ts` et `timelinePage.test.ts`).
- **Mobile 390 px & ergonomie** :
  - Aucun débordement horizontal de la page : conteneurs `min-w-0 w-full`, rail défilant confiné (`.sh-timeline-rail` avec `overscroll-behavior-x: contain; overscroll-behavior-y: auto;`).
  - Cibles tactiles ≥ 44 px : `min-h-[44px]` sur toutes les cartes de frise (`w-[124px]`), boutons de filtres et bouton de fermeture de modale.
  - Libellés lisibles sans troncature critique (`leading-tight break-words`).
- **Dynamisme** : prouvé par le test d'injection synthétique à 12 contrats dans `unlockTimeline.test.ts`.
- **Qualité** : `npm run lint`, `npm test` (82 fichiers, 643 tests) et `npm run build` verts.

## Écarts et points ouverts

- **Écart mineur** : aucune capture visuelle dans un navigateur réel n'a été prise, conformément à la contrainte « Aucun serveur lancé » ; la conformité 390 px et `overscroll-behavior` est vérifiée par inspection CSS et tests SSR (`renderToStaticMarkup`).
- **Point ouvert** : les achats anticipés de rôles au Comptoir (`SHOP_CATALOG` catégorie `roles`, `requiredLevels` 0 à 5) restent affichés au Comptoir comme voie payante distincte ; la chronologie reflète la progression naturelle par contrats (`ROLE_UNLOCK_SCHEDULE`), et marque automatiquement un rôle comme acquis s'il est acheté au Comptoir.
