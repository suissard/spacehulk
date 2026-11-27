# Space Hulk — Édition Tactique

Jeu tactique Space Hulk jouable au navigateur, en **un seul fichier** : `index.html`
(HTML + CSS + JS, aucune compilation, aucune dépendance locale).

## Contenu

- Plateau dessiné sur `<canvas>`, terminator et genestealers, blips, portes, couloirs
- Tour par tour : points d'action, avance/rotation/tir, lance-flammes, corps à corps
- Brouillard de guerre et révélation des blips
- HUD : objectif, tour, points de commandement, chronomètre, journal, badges d'unité
- Contrôles tactiles (croix directionnelle, tir) et clavier
- Ambiance sonore via Tone.js

## Dépendances

Chargées depuis des CDN publics, donc **une connexion Internet est nécessaire** :

- Tailwind CSS (`cdn.tailwindcss.com`)
- Tone.js 14.8.49 (`cdnjs.cloudflare.com`)
- Polices Orbitron et Rajdhani (`fonts.googleapis.com`)

## Lancer en local

```bash
python3 -m http.server 8585
# puis http://127.0.0.1:8585
```

## Licence

Projet personnel. Space Hulk est une marque de Games Workshop ; ce dépôt
n'utilise aucun asset officiel (graphismes dessinés par code).
