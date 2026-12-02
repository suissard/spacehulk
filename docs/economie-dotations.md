# Économie des dotations consommables (`src/economy/kits.ts` & `rules.ts`)

Système d'armement consommable engagé avant le déploiement d'une bordée de **Ferrailleurs**, indexé en **Crédits de Salvage (`¤`)**.

## 1. Principe & séparation des couches

- `FOREMAN_CUTTER` (Chef d'équipe) et `HEAVY_RIVETER` (Ferrailleur standard) restent **gratuits et illimités** (`STANDARD_ISSUE_LOADOUTS`).
- Toutes les spécialisations et armes expérimentales peuvent être acquises au Comptoir en tant que **dotations consommables** (`1` kit consommé par membre équipé au déploiement ou à la résolution du contrat).
- La source de vérité unique (`src/economy/kits.ts` + `src/economy/rules.ts`) est compilée vers PocketBase via `npm run build:hooks` afin de garantir exactement les mêmes prix et récompenses entre le client hors-ligne et le serveur.

## 2. Grille tarifaire (`KIT_CATALOG` dans `src/economy/kits.ts`)

| Catégorie | Identifiant | Libellé | Coût (`¤`) | Rôle clé |
| :--- | :--- | :--- | :--- | :--- |
| Standard | `FOREMAN_CUTTER` / `HEAVY_RIVETER` | Chef d'équipe / Ferrailleur | `0 ¤` | Dotations de base illimitées |
| Spécialiste | `TORCH_PURGER` | Opérateur Thermique | `15 ¤` | Purge de zone & contrats thermiques |
| Spécialiste | `BREACH_SAW` | Brèche | `15 ¤` | Cisaillage auto des sas + Rivetier |
| Spécialiste | `ROTARY_AUTOCANNON` | Arme Lourde | `20 ¤` | Salves `3D6`, perce le Mycète-Mère |
| Spécialiste | `DUAL_SHEARS` | Découpeur | `20 ¤` | Mêlée `2D6 + 1`, verrouillage de soute |
| Spécialiste | `RAM_SHIELD` | Bouclier | `25 ¤` | Défense frontale `-1` dé ennemi |
| Spécialiste | `CEM_OPERATOR` | Opérateur CEM | `30 ¤` | Analyse (`+1 PC`), Barrière & Décharge |
| Expérimental | `PULSE_CARBINE` .. `GRAVITY_LANCE` | Arsenal expérimental (`10` modèles) | `15–25 ¤` | Armes spéciales débloquées |

## 3. Équilibre gains / dépenses

- Un contrat standard réussi rapporte suffisamment de **Crédits de Salvage (`¤`)** et de primes de survie (`salvagersAlive`) pour financer l'engagement d'un ou deux spécialistes sans bloquer le joueur en cas d'échec (les dotations de base gratuites permettent toujours de repartir en mission).
- Le déblocage permanent des **rôles** et les **Conteneurs scellés** (`conteneur-scelle`) restent cumulables via le Comptoir (`src/game/shop.ts`) et le journal des missions.
