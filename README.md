# Space Hulk — Édition Tactique Stricte

Réécriture structurée en **Vite + React + TypeScript** du jeu tactique Space Hulk (Blood Angels vs Genestealers), préservant à l'identique les 4 missions officielles, les règles strictes, le rendu `<canvas>` 2D et l'ergonomie desktop/mobile du jeu d'origine.

La version monofichier d'origine est conservée comme référence fonctionnelle dans [`legacy/index-monofichier.html`](legacy/index-monofichier.html).

## Stack technique

- **React 19** + **TypeScript 5.8** (strict) + **Vite 6**
- **Tailwind CSS v4** (`@tailwindcss/vite` + `@import "tailwindcss"`) et feuilles CSS modulaires (`src/styles/`)
- **Tone.js 15** (import npm chargé paresseusement via `import('tone')`, activable/coupable à chaud)
- **Vitest** pour les tests unitaires sur la logique pure
- **ESLint 9** + **Prettier** pour la qualité et le formatage
- **Polices** : `Orbitron` et `Rajdhani` chargées via Google Fonts dans `index.html` (dégradation propre sur les polices système hors-ligne)

## Architecture

```text
spacehulk/
├── legacy/
│   └── index-monofichier.html  # Jeu monofichier d'origine (référence fonctionnelle)
├── index.html                  # Point d'entrée Vite + polices Google Fonts
└── src/
    ├── main.tsx                # Montage React + import des styles
    ├── App.tsx                 # Disposition globale (HUD, plateau, panneau tactique, modales)
    ├── game/                   # Logique pure, immuable, sans React ni DOM
    │   ├── types.ts            # Types métier : Marine, Stealer, Blip, Door, GameState, GameAction…
    │   ├── missions.ts         # 4 missions officielles et gabarits de l'escouade Blood Angels
    │   ├── board.ts            # Grille, directions, voisinage, portes entre cases, sélection
    │   ├── pathfinding.ts      # bfsPath, canPassBetween, canStepTo, ligne de vue, portées Xenos
    │   ├── combat.ts           # Fulgurant, Tir Soutenu, Enrayement, Lance-Flammes, CàC, victoires
    │   ├── ai.ts               # Révélation des Blips (volontaire 6 PA vs mouvement 0 PA) & IA pas-à-pas
    │   ├── engine.ts           # Machine à états de tour, PA/PC, sablier, intention de clic,
    │   │                       # applyGameAction / applyAiStep (points d'entrée purs, dés seedés)
    │   ├── rules.ts            # Constantes de règles (PA, portées, munitions, sablier, PC)
    │   ├── rng.ts              # PRNG Mulberry32 : génération de cartes et flux de dés de partie
    │   ├── derived.ts          # Sélecteurs mémoïsés (visibilité, menaces, Alerte, déplacements)
    │   ├── generator/          # Génération procédurale (difficulté, synthèse, validation, secours)
    │   └── __tests__/          # Suite Vitest (pureté, déterminisme, règles)
    ├── render/                 # Rendu Canvas 2D découplé de React
    │   ├── drawBoard.ts        # Tuiles, murs, portes blindées, flammes, lignes d'Alerte, portées Xenos
    │   ├── drawUnits.ts        # Terminators, Genestealers, Blips, badges de probabilité, orchestration
    │   └── effects.ts          # Interpolation, chronologie des effets visuels (horodatés côté UI)
    ├── hooks/
    │   ├── gameStore.ts        # Reducer pur : annulation, effets visuels, restauration de sauvegarde
    │   ├── useGame.ts          # Pont React ↔ store (contexte, sablier, cadence IA, pause, sauvegarde)
    │   ├── useAudio.ts         # Synthèse procédurale Tone.js chargée paresseusement
    │   └── useKeyboard.ts      # Raccourcis clavier (voir le Codex des règles en jeu)
    ├── components/
    │   ├── Board.tsx           # <canvas> responsive + boucle requestAnimationFrame
    │   ├── Hud.tsx             # Mission, objectif dynamique, tour, PC, sablier, boutons utilitaires
    │   ├── SquadBar.tsx        # Fiche Terminator sélectionné + sélecteur rapide des 5 Marines
    │   ├── MobileControls.tsx  # Pavé tactique (déplacements, combat, PA/PC) + journal Auspex desktop
    │   ├── MissionsDialog.tsx  # Briefing, prévisualisation de carte, option sablier
    │   ├── RulesDialog.tsx     # Codex des règles strictes
    │   ├── LogDialog.tsx       # Historique Auspex (mobile)
    │   ├── EndDialog.tsx       # Modale Victoire / Défaite et statistiques
    │   └── Toasts.tsx          # Notifications tactiques temporaires
    └── styles/                 # CSS migré depuis le bloc <style> inline
        ├── tokens.css          # Variables CSS (:root)
        ├── base.css            # Règles de base (@layer base) et police Orbitron
        ├── board.css           # Scanlines Auspex et règles canvas
        ├── controls.css        # Boutons tactiques (.tac-btn*) et animations
        ├── modals.css          # Barre de défilement des modales
        └── index.css           # Point d'entrée Tailwind + imports CSS
```

## Lancer le jeu

Deux scripts lancent tout d'une commande (Linux/macOS ; dépendances installées automatiquement) :

| Commande | Usage | Adresse | Base de données |
|---|---|---|---|
| `npm start` | **Développement** : PocketBase + Vite avec rechargement à chaud | http://localhost:5173/spacehulk/ | `server/pb_data` |
| `npm run prod` | **Production locale** : build optimisé servi par PocketBase (jeu + API sur un seul port) | http://127.0.0.1:8090/ | `server/pb_data_prod` |

- `Ctrl+C` arrête tout. En dev, un PocketBase déjà lancé sur le port 8091 est réutilisé.
- `npm run prod -- --no-build` relance la production sans reconstruire le front.
- `PROD_HTTP=0.0.0.0:8090 npm run prod` rend le jeu accessible depuis le réseau local (téléphone sur le même Wi-Fi).
- Les deux bases sont **séparées** : les essais de développement ne touchent pas aux comptes de production.
- Administration PocketBase : `/_/` sur l'adresse du serveur (8091 en dev, 8090 en prod). Au premier lancement d'une base, PocketBase affiche un lien de création du compte administrateur.
- Sauvegarde de la production : `PB_DATA_DIR=server/pb_data_prod ./server/backup.sh`.

## Commandes

```bash
npm install      # Installer les dépendances
npm start        # Tout le jeu en développement (PocketBase + Vite)
npm run prod     # Production locale (build + PocketBase sur :8090)
npm run dev      # Vite seul (PocketBase à lancer à part : ./server/pocketbase.sh)
npm run build    # Vérification TypeScript (tsc -b) + build production Vite
npm run test     # Lancer la suite de tests Vitest
npm run lint     # Vérification ESLint
npm run preview  # Prévisualiser le build production
```

### Variantes de build (`VITE_APP_BASE`)

Le chemin de base (`base`, `start_url`/`scope` du manifest PWA et `navigateFallback` du service worker) est configurable au build via `VITE_APP_BASE` (normalisé pour commencer et finir par `/`) :

```bash
# Défaut : déploiement sous le préfixe /spacehulk/
npm run build

# Racine d'un sous-domaine dédié (ex. https://spacehulk.clavier.dev/)
VITE_APP_BASE=/ npm run build
```

### URL du serveur (`VITE_PB_URL`)

**Hébergement actuel : 100 % local.** Le front et PocketBase tournent sur la même machine : `npm run build` accepte `VITE_PB_URL=http://127.0.0.1:8091` (lue depuis `.env.local`), et `npm run preview` (port 4173) est autorisé par le CORS par défaut de `server/pocketbase.sh`.

```bash
./server/pocketbase.sh   # PocketBase sur http://127.0.0.1:8091
npm run build && npm run preview
```

Le jour d'une mise en ligne pour des joueurs distants, utiliser `npm run build:public` : il **refuse** une `VITE_PB_URL` locale (`localhost`, `127.x`, `::1`), qui viserait la machine du joueur.

```bash
VITE_PB_URL=https://pb.example.org npm run build:public
```

## Conservé et adapté par rapport à l'origine

- **Conservé à l'identique** :
  - Les 4 missions officielles (`Mission Suicide`, `Extermination`, `Sauvetage du C.A.T.`, `Le Piège`), leurs cartes, portes entre cases, déploiements et conditions de victoire/défaite.
  - Toutes les règles tactiques : 4 PA + 1D6 PC, Fulgurant (6+ / Tir Soutenu 5+), État d'Alerte (enrayement sur double, y compris double 6), Lance-Flammes Lourd (zone 3×3, 2+, blocage LdV/déplacement), Corps-à-Corps (3D6 vs 1D6, +1 Sergent, mort instantanée de flanc/dos hors Garde), révélation des Blips (6 PA volontaire vs 0 PA après mouvement), sablier 3 min.
  - Le rendu `<canvas>` 2D, les probabilités affichées sur les cibles et les contrôles, le responsive mobile/desktop et les raccourcis clavier.
- **Adapté structurellement** :
  - **État immuable & logique pure** : `src/game/` ne touche ni à React ni au DOM et accepte des dépendances injectables (`rng`, `now`) pour des tests déterministes.
  - **IA Genestealer pas-à-pas** : la boucle `async/await` + `sleep` d'origine a été convertie en automate pur `stepAiTurn(state)` cadencé par `useGame.ts` avec exactement les mêmes délais d'animation, ce qui permet de tester des tours IA complets de façon synchrone.
  - **Animations 60 FPS découplées** : les coordonnées interpolées (`renderX/Y`, `renderAngle`, `openProgress`) vivent dans un état de rendu local à `Board.tsx` (`RenderAnimState`) pour éviter de re-rendre l'arbre React à chaque frame.
  - **Audio Tone.js npm paresseux** : Tone.js est importé dynamiquement au premier geste utilisateur dans un chunk dédié, au lieu d'un script CDN bloquant. Pour `MetalSynth` (Tone v15), la fréquence est passée à `triggerAttackRelease(freq, duration)` conformément à l'API v15.

## Licence

Projet personnel. Space Hulk est une marque de Games Workshop ; ce dépôt n'utilise aucun asset officiel (graphismes dessinés par code).
