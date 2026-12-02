# Identité visuelle, accueil & Comptoir du Consortium — Terra Nullius 2300

Principes graphiques et organisation de la vitrine et du Comptoir (`src/styles/tokens.css`, `src/pages/ShopPage.tsx`, `src/game/shop.ts`).

## 1. Palette « Terra Nullius 2300 » (`src/styles/tokens.css`)

La direction artistique remplace toute esthétique gothique par un thème industriel **acier / rouille / néon lidar**, en réservant strictement le vert à la menace fongique (**la Verdure**) :

- **Fonds acier & charbon** : `--surface-canvas: #08090a`, `--surface-base: #0c0e10`, `--surface-panel: #16191d`, `--surface-elevated: #22262c`.
- **Rouille industrielle (identité Ferrailleurs & danger thermique)** : `--rust-400: #e07a42`, `--rust-500: #c25927`, `--rust-600: #9a4219`.
- **Néon Lidar / Cyan (HUD tactique, télémétrie, CEM)** : `--lidar-300: #67e8f9`, `--lidar-400: #22d3ee`, `--lidar-500: #06b6d4`.
- **Ambre sécurité (commandement, PA, crédits `¤`, balises)** : `--amber-300: #fcd34d`, `--amber-400: #fbbf24`, `--amber-500: #f59e0b`.
- **Vert fongique exclusif ennemis (« la Verdure »)** : `--spore-300: #bef264`, `--spore-400: #84cc16`, `--spore-500: #65a30d`, `--spore-700: #3f6212`.

## 2. Typographie & ergonomie

- Titres : `'Orbitron'` (`--font-display`), corps de texte et HUD : `'Rajdhani'` (`--font-body`).
- Cibles tactiles minimales `--touch-target: 44px`, contrastes conformes sur `--surface-panel` et `--surface-elevated`.

## 3. Comptoir du Consortium & atelier de livrées

- **Monnaie unique** : **Crédits de Salvage (`¤`)** gagnés sur les contrats (bonus selon la difficulté et le nombre de Ferrailleurs évacués).
- **Livrées d'exosquelettes gratuites (`src/paint/palette.ts`)** : `10` schémas de consortiums industriels disponibles dès le départ (`Consortium Fer-Rouille`, `Kestrel Orbital`, etc.).
- **Catalogue boutique (`src/game/shop.ts`)** :
  - **Finitions d'armes (`weapon:*`)** : `cuivre-usine` (`60 ¤`), `neon-cyan` (`90 ¤`), `chalumeau-forge` (`120 ¤`), `bobine-cem` (`160 ¤`).
  - **Livrées premium (`skin:*`)** : `laiton-lourd` (`80 ¤`), `noir-carbone` (`110 ¤`), `braise-soudure` (`150 ¤`), `chrome-directoire` (`220 ¤`).
  - **Conteneur scellé (`conteneur-scelle`)** : obtention par contrat ou achat au comptoir pour débloquer des récompenses aléatoires sans doublon.
- **Armurerie de dotations (`KitArmory.tsx`)** : achat et mise en réserve des kits consommables pour la prochaine opération (`src/economy/kits.ts`).
