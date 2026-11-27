# Audit UX/UI — Space Hulk (Édition Tactique Stricte)

## Verdict

L'architecture technique (React + TypeScript + Canvas 2D) est saine et le rendu de base est propre, mais **l'interface laisse le joueur dans le flou sur trois axes critiques** :
1. **Feedback lacunaire** : les clics invalides sur le plateau restent totalement muets, la portée de tir frontale n'est pas matérialisée avant de tirer, et les boutons désactivés ne disent jamais *pourquoi* une action est refusée.
2. **Ergonomie mobile et accessibilité insuffisantes** : les cibles tactiles du HUD et de la barre d'escouade descendent jusqu'à 22–28 px, le mode paysage mobile écrase le plateau, les 4 modales n'ont ni sémantique ARIA ni fermeture `Escape` ni piège de focus, et aucun état `:focus-visible` ni `prefers-reduced-motion` n'existe.
3. **Prise en main et lisibilité de l'état** : aucune introduction ne guide la première partie, la phase active (`MARINES`) n'est pas affichée en jeu, les munitions restantes du Lance-Flammes ne se mettent jamais à jour dans la fiche d'unité, et le design system (`tokens.css`) est quasi inutilisé au profit de couleurs codées en dur.

---

## Problèmes priorisés

### P0 — Bloquants (feedback, lisibilité critique, ergonomie tactile)

#### 1. Clics plateau invalides silencieux et boutons désactivés muets
- **Preuve** : `src/game/engine.ts:451-519` (`handleCanvasClick` retourne `ok(state)` sans toast à la ligne 518), `src/components/Board.tsx:83-92`, `src/components/MobileControls.tsx:71-182`.
- **Impact joueur** : Lorsqu'un joueur clique sur un Genestealer hors arc frontal, une porte fermée sur le côté, une case hors de portée ou un mur, rien ne se passe — impossible de savoir si le clic a été enregistré ou quelle règle empêche l'action. De même, les boutons `disabled` bloquent les clics alors que le moteur (`src/game/engine.ts:208,265,297,308,337-339,355,388,411,423-426,439,444`) contient déjà les messages explicatifs précis.
- **Correctif** :
  - Ajouter un retour visuel sur le plateau au clic (impulsion de case valide / flash rouge discret de refus) et un helper de diagnostic en lecture seule (`explainCanvasClick`) qui affiche un toast explicite (« Hors arc frontal 90° », « Porte fermée devant », « 2 PA requis », « Tour Genestealer en cours »).
  - Remplacer le blocage silencieux des boutons d'action par `aria-disabled` + déclenchement d'une explication claire au clic/tap afin qu'aucune interaction ne reste sans réponse.

#### 2. Portée de tir, arc frontal et cases atteignables peu lisibles sur le plateau
- **Preuve** : `src/render/drawBoard.ts:279-292`, `src/render/drawUnits.ts:112-128`, `src/render/drawUnits.ts:157-170`.
- **Impact joueur** :
  - L'arc de tir du Terminator sélectionné n'est dessiné que sur `0.85` case (`drawUnits.ts:125`) : le joueur ne voit pas quelles cases du couloir sont en ligne de vue frontale avant de tirer ou de pivoter.
  - Les cases atteignables (`drawBoard.ts:284-290`) sont vert pâle (`rgba(34,197,94,0.22)`), sans indication de coût (1 PA vs 2 PA en recul) et se confondent avec le voile vert des portées Blips (`drawBoard.ts:221`).
  - Les portes actionnables devant le Marine sélectionné ne sont pas mises en évidence.
  - Les pastilles d'état sur le plateau (`drawUnits.ts:158-169`) sont de simples points de couleur sans symbole (bleu `#0284c7` vs `#2563eb` pour Alerte vs Garde, illisibles pour les daltoniens).
  - Le mode ciblage Lance-Flammes ne montre pas l'aperçu 3×3 de la zone embrasée et n'affiche pas de bandeau d'annulation dédié.
- **Correctif** :
  - Dessiner un halo pulsant plus net autour du Marine sélectionné, un aperçu discret des cases en ligne de vue frontale, le coût en PA (`1` / `2`) dans les cases de déplacement avec un marquage distinct des portées Blips, un surlignage de la porte actionnable, et des lettres/symboles sur les pastilles d'état (`!`, `👁`, `🛡`, `C`).
  - En mode `FLAMER`, afficher un bandeau persistant sur le plateau avec bouton « Annuler (Échap) » et prévisualiser la zone 3×3 au survol desktop.

#### 3. Cibles tactiles inférieures à 44 px, paysage mobile cassé et zoom bloqué
- **Preuve** :
  - Boutons utilitaires du HUD en `w-7 h-7` = 28×28 px (`src/components/Hud.tsx:72,84,92,100`).
  - Boutons d'escouade en `py-0.5 text-[10px]` ≈ 22 px de haut (`src/components/SquadBar.tsx:57`).
  - Boutons tactiques en `h-10` = 40 px (`src/components/MobileControls.tsx:73,83,93,104,114,124,138,150,162,174`).
  - Boutons de fermeture modale en 28–32 px (`src/components/MissionsDialog.tsx:37`, `RulesDialog.tsx:17`, `LogDialog.tsx:17`).
  - Passage en disposition horizontale uniquement à `lg:` (1024 px) (`src/App.tsx:28,31`), ce qui écrase le plateau sur smartphone en paysage (ex. 844×390 px).
  - `maximum-scale=1.0, user-scalable=no` dans `index.html:7` (bloque le zoom d'accessibilité WCAG 1.4.4) et absence de `viewport-fit=cover` / `env(safe-area-inset-*)`.
- **Correctif** :
  - Garantir `min-h-[44px] min-w-[44px]` sur toutes les cibles tactiles (HUD, escouade, pavé tactique, fermeture de modales).
  - Basculer la disposition plateau + contrôles côte à côte en paysage mobile via une règle dédiée (`landscape` + faible hauteur), avec panneau latéral scrollable/compact et respect des `safe-area-inset-*`.
  - Retirer `user-scalable=no` / `maximum-scale=1.0` de `index.html`, ajouter `viewport-fit=cover`, et appliquer `touch-action: manipulation` sur les contrôles interactifs.

#### 4. Modales inaccessibles et absence de gestion du focus/clavier
- **Preuve** : `src/components/MissionsDialog.tsx:22-41`, `src/components/RulesDialog.tsx:8-21`, `src/components/LogDialog.tsx:8-21`, `src/components/EndDialog.tsx:11-43`, `src/hooks/useKeyboard.ts:13-36`, `src/styles/*.css`.
- **Impact joueur** :
  - Aucune modale n'a `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, fermeture via `Escape`, clic sur l'arrière-plan, piège de focus (`Tab`/`Shift+Tab`), ni restauration du focus à la fermeture.
  - Aucun style `:focus-visible` dans toute l'application : un joueur au clavier ne sait pas quel bouton est focalisé.
  - `useKeyboard.ts:32-35` capture `Espace` globalement même si le focus clavier est sur un bouton (risque de terminer le tour en voulant activer un bouton au clavier).
  - Les boutons icônes du HUD (`Hud.tsx:68-103`) n'ont pas d'`aria-label` ni `aria-pressed` (seulement `title`, inutilisable sur tactile).
  - `Toasts.tsx` et la bannière de phase n'ont pas `role="status"` / `aria-live="polite"`.
- **Correctif** :
  - Créer un composant réutilisable `ModalDialog` avec `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, focus trap complet, fermeture `Escape` + clic backdrop (si autorisé), et restauration du focus.
  - Ajouter `:focus-visible` cohérent sur tous les éléments interactifs, `aria-label` / `aria-pressed` sur tous les boutons icônes, et `aria-live` sur les toasts/transitions.
  - Sécuriser `useKeyboard.ts` (ignorer `Espace`/`Entrée` quand un bouton/input est focalisé ou gérer proprement, ajouter raccourcis `1`–`5` pour sélectionner un Marine et `Escape` pour quitter le mode Lance-Flammes).

---

### P1 — Majeurs (clarté d'état, première partie, hiérarchie)

#### 5. Phase active, PA/PC et munitions Lance-Flammes peu lisibles d'un coup d'œil
- **Preuve** : `src/components/Hud.tsx:31-67`, `src/components/SquadBar.tsx:16-40`, `src/components/Board.tsx:107-111`, `src/game/missions.ts:206`.
- **Impact joueur** :
  - Pendant le tour du joueur (`MARINES`), aucun indicateur explicite ne dit « TOUR MARINES » ni ne signale clairement la transition de tour.
  - Les PA du Marine sélectionné sont un petit badge `text-xs` sans représentation visuelle des points restants, et le bouton `FIN DU TOUR` ne prévient pas s'il reste encore des PA utilisables sur l'escouade.
  - `SquadBar.tsx:28` affiche `sel.weapon` qui est statiquement `'Lance-Flammes (6)'` (`missions.ts:206`) : quand Frère Zael consomme des charges, le compteur reste figé à `(6)` !
- **Correctif** :
  - Afficher un badge de phase lisible dans le HUD (`VOTRE TOUR` / `TOUR XENOS`) + un bandeau temporaire de transition de tour sur le plateau.
  - Afficher les PA sous forme de pastilles visuelles + chiffre lisible, indiquer dynamiquement les charges restantes du Lance-Flammes (`sel.ammo/6`), et afficher sur le bouton `FIN DU TOUR` un indicateur discret du total de PA restants de l'escouade (et mettre en surbrillance « Finir le tour » quand tous les PA sont à 0).

#### 6. Aucun onboarding de première partie
- **Preuve** : `src/components/MissionsDialog.tsx:22-107`, `src/hooks/useGame.ts:87`, `src/components/RulesDialog.tsx:22-64`.
- **Impact joueur** : Un nouveau joueur arrive sur un choix de 4 missions avec du jargon (« Sablier Strict », « Purger la Salle (Flamme) ») puis se retrouve face à une grille de 12 boutons codés (`1 PA`, `2 PA`, `Grd`, `Prt`, `PC`) sans savoir par quoi commencer.
- **Correctif** :
  - Intégrer un guide rapide concis (but + 3 étapes clés : **1. Sélectionner**, **2. Agir avec 4 PA + PC**, **3. Finir le tour / Alerte**) affiché au premier lancement (mémorisé en `localStorage`, ré-ouvrable en un clic, fermable instantanément), sans noyer le joueur ni bloquer l'accès rapide aux missions.

#### 7. Contraste insuffisant, micro-typographies (`9px`/`10px`) et absence de `prefers-reduced-motion`
- **Preuve** : `src/components/Hud.tsx:48,55,62`, `src/components/SquadBar.tsx:20,33,57,60`, `src/components/MobileControls.tsx:77,87,97,108,118,128,144,154,168,178`, `src/App.tsx:37-39`, `src/styles/controls.css:29,38,41-49`, `src/render/effects.ts:98-101`.
- **Impact joueur** : Les étiquettes `9px` et `10px`, `text-slate-500` sur fond sombre (`#0f172a` / `black/60`, contraste ~3.3–3.8:1 < 4.5:1), et `opacity: 0.28` sur les boutons indisponibles nuisent à la lisibilité à 1 mètre et sur mobile en extérieur. Les animations de pulsation et le tremblement d'écran (`applyShakeTransform`) ne respectent pas `prefers-reduced-motion: reduce`.
- **Correctif** :
  - Rehausser les tailles minimales à `11px–12px` pour les libellés secondaires et `13px–16px` pour les indicateurs critiques (Tour, PA, PC, phase).
  - Remplacer les teintes trop sombres (`text-slate-500`, `text-slate-400` sur fond bleu-gris) par des tokens textuels ≥ 4.5:1 (`--text-primary`, `--text-secondary`, `--text-muted`).
  - Respecter `@media (prefers-reduced-motion: reduce)` en CSS et dans le rendu Canvas (désactivation du screen-shake et des pulsations rapides).

---

### P2 — Polish & Cohérence

#### 8. Design system fragmenté et tokens non exploités
- **Preuve** : `src/styles/tokens.css:1-8`, `src/styles/controls.css:2-74`, `src/styles/modals.css:2-13`, `src/styles/board.css:2-5`, `src/components/Board.tsx:98`.
- **Impact joueur & maintenabilité** : 5 des 6 variables CSS de `tokens.css` ne sont jamais référencées ; les couleurs, ombres, rayons et bordures sont dupliqués en dur entre CSS et classes Tailwind ; `.auspex-scanlines` dans `board.css` est du code mort.
- **Correctif** : Consolider tous les tokens sémantiques (surfaces, textes, accents Blood Angels / Auspex / Alerte / Xenos / Danger / Focus, espacements, rayons, ombres, durées d'animation, tailles de cible tactile) dans `src/styles/tokens.css` et les consommer dans `base.css`, `board.css`, `controls.css`, `modals.css`.

#### 9. Modale de fin de partie rigide et visuelle ambiguë
- **Preuve** : `src/components/EndDialog.tsx:11-44`.
- **Impact joueur** : La bordure est toujours `border-amber-500` même en cas de défaite (ligne 12), et le joueur ne peut pas jeter un œil au plateau final avant de rejouer.
- **Correctif** : Différencier clairement Victoire (or/émeraude) et Défaite (cramoisi), ajouter un bouton « Voir le plateau » (avec un bouton flottant « Résultat » pour rouvrir la modale), et structurer les statistiques en cartes lisibles.

#### 10. Libellés abrégés cryptiques sur le pavé d'actions
- **Preuve** : `src/components/MobileControls.tsx:31,40,47,166,177` (`Désenr.`, `Flam`, `Sout.`, `Prt`, `Grd`).
- **Impact joueur** : Des abréviations comme `Prt`, `Grd`, `Sout.` obligent à deviner le sens de l'action sur mobile (où `title` n'existe pas).
- **Correctif** : Utiliser des libellés français complets et concis (`Porte` / `Ouvrir` / `Fermer`, `Garde`, `Flamme`, `Soutenu`, `Désenrayer`) avec rappel discret des raccourcis clavier sur desktop (`lg:`).
