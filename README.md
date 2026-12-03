# Terra Nullius (2300) — Opérations tactiques en épave

Adaptation tactique sur grille au tour par tour dans l'univers industriel de l'an 2300 : une bordée de **Ferrailleurs** en exosquelette de récupération inspecte et stérilise des épaves à la dérive face à une contamination fongique agressive surnommée **la Verdure** (**Sporulés** et **Mycète-Mère**).

Pour la référence complète d'univers, de classes, d'armes et de palette, voir [docs/terra-nullius.md](docs/terra-nullius.md).

Outils d'équilibrage réservés aux administrateurs (banc de simulation IA contre IA, générateur de cartes par tronçons, éditeur d'épaves, rôle admin PocketBase) : voir [docs/outils-admin.md](docs/outils-admin.md).

## Démarrage rapide

```bash
npm install
npm run dev
```

Application servie en développement sur `http://localhost:5173/terra-nullius/`.

Autres commandes utiles :

- `npm run preview` : prévisualisation du build Vite local (`http://localhost:4173/terra-nullius/`).
- `npm test` : suite de tests Vitest (`src/`, incluant la garde de pureté IP `src/game/__tests__/purity.test.ts`).
- `npm run lint` : vérification ESLint.
- `npm run build` : génère les hooks serveur (`npm run build:hooks`), type-check (`tsc -b`) et produit le bundle PWA dans `dist/`.
- `./server/pocketbase.sh` : lance le backend PocketBase local optionnel (port `8091`, métadonnées, sauvegardes, économie et conteneurs scellés).

## Fonctionnalités principales

- **Contrats scénarisés & générateur procédural** : 4 contrats principaux (*Brèche Thermique*, *Nettoyage de Coursive*, *Extraction Boîte Noire*, *Sas Verrouillé*) plus un générateur d'épaves paramétrable (5 à 10 sections, géométrie de coursives, sas verrouillés, baies d'émergence calculées et briefing automatique).
- **Système de tour strict** :
  - **Ferrailleurs** : `4 PA` par unité + Points de Commandement (`1–6 PC`, relançables `1×/tour` tant que le Chef d'équipe `FOREMAN_CUTTER` est actif), déplacements directionnels, pas latéraux, ouverture/fermeture/destruction de sas, tir direct (**Rivetier Lourd**, **Autocanon Rotatif** avec chargeur et risque de surchauffe après rechargement), **Chalumeau Purgeur** à combustion persistante, état d'**Alerte** avec enrayage possible sur double, **Garde** en mêlée, **Modules CEM** (`Analyse`, `Barrière`, `Décharge` et `Pique CEM`), plus 10 armes expérimentales déblocables.
  - **La Verdure (IA)** : pose et conversion d'**Échos Sonar**, déplacements cachés, assauts de **Sporulés** composables corps + appendices (Sporulé `6 PA` / `3D6`, Rampant, Agrippeur, Souche, **Mycète-Mère** à `2` touches requises au tir), champ de distance et planification tactique décrite dans [docs/ai-strategies.md](docs/ai-strategies.md).
- **Audio synthétique Web Audio** : signaux sonar, tirs industriels, torches plasma, décharges CEM et alarmes sans dépendance externe.
- **Économie, atelier & PWA** : récompenses en **Crédits de Salvage (`¤`)**, dotations consommables avant mission, atelier de peinture d'exosquelette (`10` livrées de consortiums gratuites + finitions déblocables) et mode hors-ligne PWA.

## Architecture du dépôt

- `src/game/` : moteur pur (`engine.ts`, `actions.ts`, `combat.ts`, `ai.ts`, `aiPlanning.ts`, `weapons.ts`, `squad.ts`, `missions.ts`, `generator/`, `catalog/`, `__tests__/`).
- `src/render/` : moteur de rendu Canvas 2D, tuiles procédurales, effets de tir/flammes/CEM, sprites SVG composites (`unitComposer.ts`, `sprites.ts`).
- `src/paint/` : atelier de livrées et pièces SVG des exosquelettes (`salvagerParts/`, `palette.ts`).
- `src/components/` & `src/pages/` : interface tactile/clavier React + Tailwind CSS (Accueil, Chantier d'instruction, Contrats, Comptoir du Consortium, Atelier d'équipage, Manuel strict, Paramètres, plateau de jeu).
- `src/economy/` & `server/` : règles de progression, dotations, synchronisation cloud et hooks PocketBase (`server/pb_hooks/`, `server/pb_migrations/`).

> Le dossier racine du dépôt conserve son nom système historique (`spacehulk`), tandis que l'ensemble du jeu, des textes, des routes (`/terra-nullius/`) et des métadonnées affiche **Terra Nullius**.
