# Compte-rendu — Refonte UX Contrats, Escouade & Remise à zéro granulaire

- **Branche** : `feat/ux-contrats-escouade` (depuis `main` `74ec423`)
- **Date** : 2026-12-12

---

## 1. Mesures Avant / Après (viewport 1280×800)

### A. Page Contrats (`src/pages/MissionsPage.tsx`)

| Indicateur | Avant | Après | Gain |
| :--- | :---: | :---: | :---: |
| Clics pour déployer un contrat de la grille | **2 clics** (+ scroll vers le bas) | **1 clic** (bouton `▶ Déployer` sur chaque carte) | **-50 % clics, 0 scroll** |
| Clics pour reprendre la campagne | **2 clics** (sélection reprise + bouton déployer en bas) | **1 clic** (`▶ Déployer #N` dans la barre compacte) | **-50 % clics, 0 scroll** |
| Contrats visibles sans défiler à 1280×800 | ~5 cartes partielles (sans bouton d'action visible) | **6 à 9 cartes** complètes avec bouton `▶ Déployer` | **Objectif ≥ 6 atteint** |
| Nombre de sections au-dessus de la grille | **5 blocs** (compteurs, rappel formation, en-tête courbe 2 lignes, reprise/saut, pagination) | **3 barres compactes** (en-tête 1 ligne, reprise 1 ligne, barre filtres+pagination collante) | **-2 blocs** |
| Hauteur estimée au-dessus de la grille (dans le panneau) | ~315 px | ~155 px | **-160 px (-51 %)** |
| Hauteur du bloc fiche détaillée + bouton bas de page | ~310 px (`min-h-[196px]` + timer + bouton) | **0 px** (intégré dans chaque carte) | **-310 px (-100 %)** |
| Filtres disponibles | Aucun | **3 filtres collants** (palier, type, seeds jouées) | Filtrage en place sans scroll |
| Navigation clavier dédiée | Aucune (tabulation générique) | `←/→` pages, `↑/↓` cartes, `Entrée` déployer | Déploiement 100 % clavier |

### B. Page Escouade (`src/pages/SquadPage.tsx`)

| Indicateur | Avant | Après | Gain |
| :--- | :---: | :---: | :---: |
| Clics pour changer l'armure d'un Ferrailleur | **2 clics** (carte → ouverture modale → « Équiper ») | **1 clic** direct sur la carte châssis | **-50 %, 0 modale** |
| Clics pour changer l'arme (y compris passage châssis minimal) | **2 à 3 clics** (carte → modale → « Passer en … et équiper ») | **1 clic** direct avec adaptation châssis & retour inline | **-50 % à -67 %, 0 modale** |
| Sections empilées simultanément (tous systèmes débloqués) | **8 blocs empilés** (bandeaux, modèles, équipe, fiche, vivier, armures, armes, ravitaillement) | **2 colonnes + 4 onglets** (1 seul onglet visible à la fois) | **Empilement supprimé** |
| Hauteur totale estimée à 1280×800 | **~2 730 px (~3,4 écrans)** | **~1 160 px (~1,45 écran)** | **-57 % (objectif ≤ 1,5 écran atteint)** |
| Visibilité du coût total et bouton de validation | Hors écran (pied non collant à cause d'`overflow-hidden`) | **Toujours visible** (`sticky bottom-0 z-20`) avec coût & conséquences en direct | **Retour temps réel permanent** |

### C. Paramètres — Zone de danger (`src/components/DangerZoneResetSection.tsx`)

- **5 cases indépendantes** (`Progression`, `Économie`, `Escouade`, `Statistiques`, `Tout effacer`), chacune dotée d'un label associé et d'une description explicite.
- **Sécurités** : export JSON de sauvegarde recommandé, récapitulatif explicite des pertes, confirmation par saisie exacte de `EFFACER`, échec propre sans mutation locale si PocketBase est injoignable.
- **Cohérence serveur** : route transactionnelle `POST /api/economy/reset` + pierre tombale `resetAt` dans `syncMerge.ts` / `useCloudSync.ts`.

---

## 2. Liste des tests ajoutés

1. [`src/pages/__tests__/uxContractsSquad.test.ts`](../../src/pages/__tests__/uxContractsSquad.test.ts) (**7 tests**) :
   - Contrats : rendu de 6+ cartes en grille responsive 1/2/3 colonnes sans hauteur fixe arbitraire, déploiement 1 clic, en-tête 1 ligne sans réglages de courbe, reprise compacte, barre de filtres collante ;
   - Contrats : filtrage combiné par palier, type et seeds déjà jouées / non jouées ;
   - Contrats : navigation clavier (`ArrowLeft`, `ArrowRight`, `ArrowDown`, `Enter`, et non-interception dans les champs de formulaire) ;
   - Escouade : disposition 2 colonnes, sélection dans la liste des 5 emplacements, onglets masquant les panneaux secondaires, équipement direct sans modale, barre d'action collante ;
   - Escouade : calcul du coût en direct et des conséquences (standard, engagé en stock, manquant avec alerte rétrogradation, composition invalide) ;
   - Escouade : équipement direct armures/armes respectant les verrous de déblocage, l'adaptation automatique de châssis, le retour au Rivetier Lourd et les modèles (presets) ;
   - Accessibilité : labels `for`/`id` associés sur Contrats et Escouade, `:focus-visible` avec `--border-focus`, cibles tactiles `>= 44 px`.
2. [`src/net/__tests__/granularReset.test.ts`](../../src/net/__tests__/granularReset.test.ts) (**10 tests**) :
   - Validation stricte de la saisie `EFFACER` et refus si aucun domaine sélectionné ;
   - Isolation stricte du domaine **Progression** seul ;
   - Isolation stricte du domaine **Économie** seul ;
   - Isolation stricte du domaine **Escouade** seul ;
   - Isolation stricte du domaine **Statistiques** seul (records/compteurs remis à 0, déblocages et solde préservés, reprise propre des records à la victoire suivante) ;
   - Cumul **Tout effacer** préservant l'intégralité des préférences UI et la configuration de courbe/échelle ;
   - Faux backend PocketBase : vérification que rien ne ressuscite lors d'un `pull` sur le même appareil ni depuis un second appareil en retard (pierre tombale `resetAt`), et qu'une victoire post-reset se synchronise normalement ;
   - Échec propre si le backend PocketBase est injoignable : aucune donnée locale modifiée, zéro divergence ;
   - Export JSON de sauvegarde complet et exempt de jetons sensibles ;
   - Rendu `SettingsPage` : Zone de danger, 5 cases avec labels associés, export JSON, saisie `EFFACER`, bouton désactivé par défaut.

---

## 3. Limites constatées

1. **Tests sans moteur de rendu navigateur (Node + SSR)** : le projet teste ses composants React en environnement `vitest` Node (`renderToStaticMarkup`) sans Playwright ni jsdom ; les hauteurs en pixels à 1280×800 sont donc vérifiées par structure CSS/DOM et calcul de mise en page, et non par mesure `getBoundingClientRect()` dans un navigateur headless.
2. **Import de sauvegarde JSON** : la Zone de danger propose l'export JSON recommandé avant effacement, mais la restauration depuis un fichier JSON exporté n'est pas implémentée (elle poserait des questions de sécurité anti-triche vis-à-vis de l'économie autoritaire PocketBase).
3. **Ressources extraites et modèles d'escouade côté serveur** : comme documenté dans `syncMerge.ts`, `terranullius_resources_v1` et `terranullius_squad_presets_v1` ne disposent pas encore de collection PocketBase dédiée ; ils sont donc effacés localement dans leurs domaines respectifs (`Économie` et `Escouade`).
4. **Filtre « seeds déjà jouées » en mode repli standard** : en l'absence de `seed_catalog.json`, le filtrage s'applique à la page courante de 20 contrats procéduraux (contrairement au mode catalogue où le filtrage porte sur toute la séquence générée).
