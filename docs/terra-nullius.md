# Terra Nullius (2300) — Bible d'univers & référence technique

Document de référence de la refonte narrative et visuelle **Terra Nullius**, jeu de tactique au tour par tour sur grille dans l'univers industriel de l'an 2300. Les mécaniques, probabilités de dés, coûts en PA/PC et comportements d'IA restent strictement identiques à l'original ; seuls l'univers, la terminologie, la direction artistique et les identifiants publics ont été créés sur mesure.

---

## 1. Pitch & univers (2300)

En 2300, l'espace profond hors des routes assurées appartient aux **consortiums de récupération**, aux assureurs de fret et aux cartels de démantèlement. Des épaves de convois miniers, cargos cryo et stations orbitales abandonnées dérivent sans pavillon — zones juridiques franches classées **Terra Nullius**.

Les équipages d'intervention — les **Ferrailleurs** — sont déployés en scaphandres industriels pressurisés et surblindés pour inspecter des coques mortes, extraire des **Boîtes Noires (B-09)** ou stériliser des soutes avant remorquage. Leur ennemi n'est pas une armée ni un empire : c'est une **contamination fongique biologique** surnommée **la Verdure**, capable d'infiltrer les systèmes de survie, de dissoudre les joints et d'animer les équipages décédés.

Ton général : acier rouillé, câbles dénudés, lampes de chantier, néons lidar cyan et alertes ambre — sans aucune esthétique gothique ou religieuse.

---

## 2. Faction des Ferrailleurs

Entrepreneurs sous contrat de consortiums industriels (ex. *Consortium Fer-Rouille*, *Kestrel Orbital* — 10 livrées gratuites disponibles dans `src/paint/palette.ts`).

Équipe par défaut (`SQUAD_SLOTS` dans `src/game/missions.ts`) :
- **`L` — Chef Lask** : chef de bordée et coordinateur tactique.
- **`Z` — Zora** : opératrice d'assaut / purge thermique.
- **`G` — Gordo** : porteur d'armement lourd ou appui.
- **`D` — Dax** : spécialiste brèche et sécurisation de coursives.
- **`N` — Nori** : éclaireur / découpeur de proximité.

---

## 3. Menace fongique : « la Verdure »

Un pathogène fongique luminescent vert acide qui colonise les atmosphères confinées des épaves et réanime les hôtes humains en réseaux mycéliens coordonnés.

| Entité | Rôle | Profil (`src/game/catalog/bodies.ts`) | Couleur signature |
| :--- | :--- | :--- | :--- |
| **Écho (Sonar)** | Signature thermique / acoustique sur le détecteur avant contact visuel (`1–3` hôtes cachés). | Révélé en ligne de vue ou converti dans les soutes par le moteur d'émergence. | Vert fongique / Alerte |
| **Sporulé Infesté** (`spored_host`) | Hôte humain piloté par le mycélium ; extrêmement rapide (`6 PA`), redoutable en mêlée (`3D6`, meilleur dé retenu). | Éliminé sur `1` touche de tir standard ou `2+` au Chalumeau Purgeur. | Vert acide (`#84cc16`) |
| **Rampant Filandreux** (`spored_creeper`) | Hôte décharné et rapide (`8 PA`, recul à `1 PA`) mais fragile en mêlée (`2D6`). Variante voilée (Sacs à Spores) : visable à `6` cases ou moins. | Palier 2+ (voilé : palier 4+). | Vert mousse pâle |
| **Souche Noueuse** (`spored_brute`) | Masse ligneuse lente (`4 PA`), `2` touches requises, Éperons (`+1` en mêlée) et Vrilles (saisie : pas de recul). | Palier 3+. | Écorce grise & mousse verte |
| **Mycète-Mère** (`mycelium_mother`) | Organisme hôte hypertrophié servant de nœud directeur aux Sporulés ; absorbe davantage d'impacts (`2` touches requises en tir direct) et domine le corps-à-corps. | Apparaît dans les contrats avancés ou vagues d'invasion. | Vert spore profond & bioluminescent |

Chaque hôte est une **composition** corps + appendices (`src/game/catalog/units.ts`) ; le moteur en
tire les statistiques (`src/game/enemyProfile.ts`). Appendices : Griffes, Faux (choc violent),
Vrilles Agrippantes (saisie), Sacs à Spores (voile), Éperons Ligneux (`+1` en mêlée).

---

## 4. Rôles & équipements des Ferrailleurs

### 4.1 Dotations de base (8 rôles dans `src/game/squad.ts`)

| ID | Rôle | Armement principal | Rôle tactique | Coût kit (`¤`) |
| :--- | :--- | :--- | :--- | :--- |
| `HEAVY_RIVETER` | Ferrailleur | Rivetier Lourd (`2D6`), Pince Hydraulique (`1D6`) | Tenue de coursive, État d'Alerte fiable (munitions continues) | Standard (`0 ¤`) |
| `FOREMAN_CUTTER` | Chef d'équipe | Rivetier Lourd (`2D6`), Découpeur Plasma (`+1`, Parade) | Relance du dé de PC `1×/tour` tant qu'il est actif | Standard (`0 ¤`) |
| `TORCH_PURGER` | Opérateur Thermique | Chalumeau Purgeur (`6` charges, portée `12`, tue sur `2+`) | Purge de zone / baies réacteurs ; pas d'État d'Alerte | `15 ¤` |
| `BREACH_SAW` | Brèche | Rivetier Lourd (`2D6`) + Scie de Brèche | Cisaillage automatique des sas fermés (`1` attaque) | `15 ¤` |
| `ROTARY_AUTOCANNON` | Arme Lourde | Autocanon Rotatif (`3D6`, `10` tirs + `1` recharge) | Saturation lourde sans enrayage ; surchauffe possible après recharge | `20 ¤` |
| `DUAL_SHEARS` | Découpeur | Doubles Cisailles Hydrauliques (`2D6 + 1` de face) | Spécialiste mêlée pure, sans arme de tir | `20 ¤` |
| `RAM_SHIELD` | Bouclier | Bélier Pneumatique (`+1`) & Bouclier de Coque | Réduit l'attaque ennemie de face d'un dé ; sans arme de tir | `25 ¤` |
| `CEM_OPERATOR` | Opérateur CEM | Rivetier Lourd + Modules CEM (`20` Énergie) & Pique CEM | Analyse (`+1 PC`), Barrière électromagnétique, Décharge à travers les cloisons | `30 ¤` |

### 4.2 Arsenal expérimental (10 dotations déblocables)

Carabine à Impulsions « Lyre » (`PULSE_CARBINE`), Projecteur à Arc « Voltigeur » (`ARC_PROJECTOR`), Fusil à Fléchettes Cryo (`CRYO_FLECHETTE`), Faisceau Cohérent L-9 (`COHERENT_BEAM`), Canon Sonique « Glas » (`SONIC_CANNON`), Torche Plasma Héliaque (`HELIO_PLASMA`), Projecteur Thermique « Arc-Bleu » (`THERMAL_LANCE`), Nuée de Micro-Missiles « Frelon » (`SWARM_MISSILES`), Fusil Magnétique « Aiguillon » (`MAG_RAIL`) et Lance à Singularité (`GRAVITY_LANCE`). Kits facturés entre `15 ¤` et `25 ¤` (voir `src/economy/kits.ts` et `src/game/weapons.ts`).

---

## 5. Économie, objets & contrats

- **Monnaie** : **Crédits de Salvage (`¤`)** (`CURRENCY_NAME = 'Crédits de Salvage'`, `CURRENCY_SYMBOL = '¤'` dans `src/game/shop.ts`).
- **Contrats principaux (`src/game/missions.ts`)** :
  1. **Brèche Thermique** (`mission1`) — Purger la Baie au Chalumeau.
  2. **Nettoyage de Coursive** (`mission2`) — Abattre `10` Sporulés.
  3. **Extraction Boîte Noire** (`mission3`) — Localiser et extraire la **Boîte Noire B-09** (`blackBoxPos`).
  4. **Sas Verrouillé** (`mission4`) — Tenir `6` tours face à l'invasion.
- **Conteneurs & boutique (`src/game/shop.ts`)** :
  - Finitions d'armes (`weapon:*`, ex. `cuivre-usine` `60 ¤`, `neon-cyan` `90 ¤`, `chalumeau-forge` `120 ¤`, `bobine-cem` `160 ¤`).
  - Livrées d'exosquelettes (`skin:*`, ex. `laiton-lourd` `80 ¤`, `noir-carbone` `110 ¤`, `braise-soudure` `150 ¤`, `chrome-directoire` `220 ¤`).
  - **Conteneur scellé** (`conteneur-scelle`) : récompense ou achat donnant un objet cosmétique / équipement tiré côté serveur.

---

## 6. Palette visuelle « Terra Nullius 2300 » (`src/styles/tokens.css`)

- **Surfaces acier / charbon** : `--surface-canvas` (`#08090a`), `--surface-base` (`#0c0e10`), `--surface-panel` (`#16191d`), `--surface-elevated` (`#22262c`), `--surface-elevated-hover` (`#2d333b`).
- **Rouille industrielle (identité Ferrailleurs & danger thermique)** : `--rust-400` (`#e07a42`), `--rust-500` (`#c25927`), `--rust-600` (`#9a4219`), `--rust-700` (`#7c3415`), `--rust-800` (`#5c2510`).
- **Néon Lidar / Cyan (HUD tactique, télémétrie, CEM)** : `--lidar-300` (`#67e8f9`), `--lidar-400` (`#22d3ee`), `--lidar-500` (`#06b6d4`), `--lidar-600` (`#0891b2`).
- **Ambre industriel (commandement, PA, crédits `¤`)** : `--amber-300` (`#fcd34d`), `--amber-400` (`#fbbf24`), `--amber-500` (`#f59e0b`), `--amber-600` (`#d97706`).
- **Vert fongique exclusif ennemis (« la Verdure »)** : `--spore-200` (`#d9f99d`), `--spore-300` (`#bef264`), `--spore-400` (`#84cc16`), `--spore-500` (`#65a30d`), `--spore-700` (`#3f6212`), `--spore-900` (`#1a2e05`).

---

## 7. Compatibilité base de données, dépôt & garde IP

- **Compatibilité PocketBase (`server/pb_migrations/`)** : les noms techniques des collections SQLite (`wallets`, `inventory`, `ledger`, `mission_runs`, `progression`, `squad_loadout`, `paint`, `kits`) ainsi que les endpoints `/api/economy/*` ont été conservés intacts afin de préserver les données existantes sans migration destructive. Les anciens champs de compatibilité côté client acceptent encore les éventuels payloads historiques tout en exposant les identifiants Terra Nullius (`salvagersAlive`, `conteneur-scelle`, `FOREMAN_CUTTER`, etc.). La migration `server/pb_migrations/1764979200_terra_nullius_metadata.js` met à jour les métadonnées PocketBase (`Terra Nullius`).
- **Nom du dépôt** : le répertoire et le dépôt Git conservent volontairement leur nom système historique (`spacehulk`), conformément au périmètre fixé ; toute l'interface, les routes (`/terra-nullius/`), le manifeste PWA et le serveur affichent **Terra Nullius**.
- **Garde de pureté IP (`src/game/__tests__/purity.test.ts`)** : la suite Vitest inclut une vérification automatique sur tout `src/**/*.{ts,tsx,css,svg,json,js}` qui échoue immédiatement si un terme sous licence tiers réapparaît.
