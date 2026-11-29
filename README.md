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

## Commandes

```bash
npm install      # Installer les dépendances
npm run dev      # Serveur de développement Vite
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
