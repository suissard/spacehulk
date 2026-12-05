# Compte rendu — Frise chronologique compacte et discrète

Branche : `feat/chronologie-compacte` (depuis `main` = `b103f02`).

---

## Étape 0 — Note de conception

- **Commit** : `2d321b8` (`docs(chronologie): rediger la note de conception de la frise compacte`)
- **Fichier modifié** : `docs/chronologie-deblocage.md` (ajout de la section « 7. Frise compacte (`UnlockTimelineRail`) »).
- **Décisions clés** :
  - Hauteur totale de la barre bornée à `56 px` (≤ `64 px`), sans cadre, titre ni ombre.
  - Regroupement par palier distinct (`requiredContracts`) : **13 paliers** pour les 65 objets du catalogue (`0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14`).
  - Cible cliquable `44 × 56 px` par point (pastille visuelle `30 × 30 px`, icône `20 × 20 px`, nombre de contrats `10 px` au-dessus).
  - Pas minimal entre centres `48 px` → largeur minimale `624 px` pour 13 paliers (défilement horizontal confiné au rail à `390 px`, tient sur une seule largeur à `1280 px`).

---

## Étape 1 — Composant `UnlockTimelineRail`

- **Commit** : `4e1af25` (`feat(chronologie): ajouter le rail compact UnlockTimelineRail et sa fiche palier`)
- **Fichiers créés** :
  - `src/components/unlockTimelineRailLayout.ts` : fonctions pures `groupTimelineMilestones` et `buildRailLayout(paliers, contratsRemplis)` (géométrie, `fillRatio`, états `acquired` / `current` / `future`, labels ARIA).
  - `src/components/UnlockTimelineRail.tsx` : barre horizontale (`role="list"`), trait de fond `2 px`, barre de remplissage proportionnelle, points cliquables (`min-w-[44px] min-h-[44px] h-[56px]`), navigation clavier (`ArrowLeft` / `ArrowRight` / `Home` / `End`).
  - `src/components/UnlockMilestoneModal.tsx` : fiche de détail du palier réutilisant `ModalDialog`, listant tous les objets du seuil (icône, nom, catégorie) et distinguant acquis / prochain palier / à venir.
  - `src/components/__tests__/UnlockTimelineRail.test.ts` : 6 tests unitaires et de rendu.

---

## Étape 2 — Intégration et nettoyage

- **Commit** : `c106ec3` (`feat(chronologie): integrer la frise compacte et supprimer l'ancien rendu`)
- **Modifications** :
  - `src/pages/HomePage.tsx` : remplacement du panneau « Prochains déblocages » (cartes + titre + bordure) par la barre compacte `UnlockTimelineRail` accompagnée d'un lien discret « Chronologie » vers `/chronologie`.
  - `src/pages/TimelinePage.tsx` : suppression des 3 cartes KPI et des panneaux de filtres ; le rail est placé en tête de page, suivi d'une liste détaillée repliée par défaut (`<details>`).
  - `src/styles/menus.css` : suppression de `.sh-timeline-item` et de sa règle `prefers-reduced-motion` associée.
  - `src/pages/__tests__/timelinePage.test.ts` : mise à jour des assertions d'intégration pour `HomePage` et `TimelinePage`.
- **Fichiers supprimés (code mort)** :
  - `src/components/UnlockTimeline.tsx`
  - `src/components/UnlockDetailModal.tsx`
  - `src/components/__tests__/UnlockTimeline.test.ts`
- **Modèle de données** : `src/economy/unlockTimeline.ts` (`buildUnlockTimeline`) conservé intact sans modification.

---

## Étape 3 — Vérification et mesures

### Mesures structurelles (référence 390 px)

| Critère | Mesure / Valeur | Statut |
| --- | --- | --- |
| Hauteur de la barre (`RAIL_HEIGHT_PX`) | `56 px` (≤ `64 px`) | Conforme |
| Nombre de points (65 objets) | `13` paliers distincts | Conforme |
| Zone cliquable par point | `44 × 56 px` (≥ `44 px`) | Conforme |
| Largeur minimale du rail (13 paliers) | `624 px` (`13 × 48 px`) | Défilement confiné au rail à 390 px, sans débordement de page |
| Aucun chevauchement à 15 paliers | Pas `48 px` (`> 44 px`), positions strictement croissantes | Conforme |

### Progression à 0, 1, 5 et 99 contrats

| Contrats remplis | Paliers `acquired` | Prochain palier (`current`) | Remplissage (`fillRatio`) |
| --- | --- | --- | --- |
| `0` | `[0]` (1 palier) | `1` contrat | `0` (`0 %`) |
| `1` | `[0, 1]` (2 paliers) | `2` contrats | `1/12` (`~8,33 %`) |
| `5` | `[0, 1, 2, 3, 4, 5]` (6 paliers) | `6` contrats | `5/12` (`~41,67 %`) |
| `99` | Tous (`13/13` paliers) | Aucun | `1` (`100 %`) |

### Interaction & détail

- Le clic sur un bouton de palier remonte le `TimelineMilestone` exact (`UnlockTimelineRail.test.ts`).
- `UnlockMilestoneModal` s'ouvre via `ModalDialog` (`role="dialog"`, `aria-modal="true"`) avec le statut du palier et la liste complète des objets débloqués à ce seuil.

### Écarts / limites d'observation

- L'environnement de test Vitest du dépôt s'exécute sous Node (`environment: 'node'`) avec `renderToStaticMarkup` et inspection d'arbre React, sans navigateur headless lancé (aucun serveur démarré conformément aux consignes) ; les cotes en pixels (`56 px`, `44 px`, `48 px`, `overflow-x: auto`) sont vérifiées sur les classes/styles générés et les fonctions de mise en page.

### Commandes de validation finale

- `npm run lint` : 0 erreur, 0 avertissement.
- `npm test` : 82 fichiers de test, 646 tests passés.
- `npm run build` : `build:hooks`, `tsc -b` et `vite build` verts.
