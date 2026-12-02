# Audit UX & ergonomie — Terra Nullius

Synthèse des pistes d'ergonomie et de lisibilité identifiées pour l'interface tactique, le HUD mobile/desktop et les parcours de navigation de **Terra Nullius**.

## P0 — Lisibilité plateau & actions critiques

- **Contraste & signalétique** : séparation nette entre la palette **Ferrailleurs** (acier, rouille `--rust-*`, cyan lidar `--lidar-*`, ambre `--amber-*`) et la contamination **la Verdure** (vert fongique `--spore-*` réservé aux Sporulés, Échos et Mycète-Mère).
- **Prévisualisation d'action** : affichage clair des coûts en `PA` / `PC`, portée du **Chalumeau Purgeur**, cône d'Alerte, dés de mêlée et cibles valides de **Décharge CEM** directement sur la grille.
- **Indicateurs de statut** : icônes distinctes sur le plateau et dans `SquadBar` pour l'état d'Alerte, de Garde, l'enrayage du **Rivetier**, le nombre de cartouches restantes et la jauge d'Énergie CEM.

## P1 — Flux mobile & clavier

- **Contrôles tactiles (`MobileControls.tsx`)** : boutons >= `44px` (`--touch-target`), groupés par fréquence d'usage (mouvement/pivot, tir/Alerte, pouvoirs CEM, fin de tour).
- **Localisation des unités (`SalvagerLocatorOverlay.tsx`)** : repérage rapide des Ferrailleurs hors écran sur grand plateau procédural ou zoomé.
- **Raccourcis clavier (`useKeyboard.ts`)** : navigation au clavier complète entre membres de la bordée, actions contextuelles et accès au manuel (`CodexPage`).

## P2 — Parcours hors mission

- **Chantier d'instruction (`CampPage.tsx`)** : accès direct au didacticiel interactif avec l'équipe par défaut (`Chef Lask`, `Zora`, `Gordo`, `Dax`, `Nori`).
- **Atelier d'équipage & Comptoir (`SquadPage.tsx`, `ShopPage.tsx`)** : validation claire des contraintes de contrat (ex. présence obligatoire d'un `TORCH_PURGER` pour *Brèche Thermique*) avant déploiement.
