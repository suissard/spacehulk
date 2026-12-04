# Architecture applicative — Terra Nullius

Référence des routes, gabarits d'interface, séparation des bundles et catalogues d'actifs.

## 1. Routes & gabarits (`src/domain/routes.ts`)

Base Vite et PWA : `/terra-nullius/` (voir `vite.config.ts` et `src/pwa/pwaConfig.ts`).

| Route | Gabarit | Titre | Contenu principal |
| :--- | :--- | :--- | :--- |
| `/` | `showcase` | `Terra Nullius` | Vitrine 2300, aperçu tactique et lancement rapide |
| `/camp` | `subpage` | `CHANTIER D’INSTRUCTION` | Didacticiel, sélection du contrat et débriefings |
| `/missions` | `subpage` | `CONTRATS & ÉPAVES` | Formation + contrats procéduraux (générateur à tronçons) |
| `/boutique` | `subpage` | `COMPTOIR DU CONSORTIUM` | Crédits de Salvage (`¤`), dotations, livrées & Conteneurs scellés |
| `/escouade` | `subpage` | `ATELIER D'ÉQUIPAGE` | Composition des Ferrailleurs (`5` slots) & livrées SVG |
| `/codex` | `subpage` | `MANUEL — RÈGLES STRICTES` | Règles PA/PC, armes, menace fongique, raccourcis |
| `/parametres` | `subpage` | `PARAMÈTRES` | Audio, ergonomie, compte cloud PocketBase |
| `/jeu`, `/jeu/*` | `game` | Plateau tactique | Canvas plein écran, HUD, barre d'escouade et contrôles |

## 2. Séparation des contextes & bundles

- État tactique isolé dans `src/hooks/gameStore.ts` + `src/hooks/useGame.ts` ; chargement à la demande sur `/jeu`.
- État économique et progression partagés via `useEconomyContext.ts`, `useServerEconomy.ts` et `useCloudSync.ts` (cache hors-ligne + synchronisation serveur optionnelle).
- Préférences locales dans `usePreferencesContext.ts`.
- Découpage PWA (`vite.config.ts`) : assets précachés avec le préfixe `terranullius` (`APP_CACHE_PREFIX`).

## 3. Catalogue unifié d'unités & d'équipements (`src/game/catalog/`)

Trois registres typés pilotent à la fois les règles, les tooltips UI, la boutique et le compositeur de sprites Canvas/SVG (`src/render/unitComposer.ts`, `src/paint/salvagerParts/`) :

- **Châssis (`bodies.ts`)** :
  - `salvagers` : `exo_rig_heavy` (*Exosquelette Lourd MK-IV*), `salvager_scout` (*Éclaireur de Coque*) ;
  - `verdure` : `spored_host` (*Sporulé Infesté*), `mycelium_mother` (*Mycète-Mère*).
- **Équipements (`equipment.ts`)** : Rivetier Lourd, Autocanon Rotatif, Chalumeau Purgeur, Découpeur Plasma, Pince Hydraulique, Scie de Brèche, Doubles Cisailles, Bélier Pneumatique & Bouclier, Pique CEM, ainsi que les 10 armes expérimentales et variantes fongiques (*Griffes Fongiques*, *Faux Mycéliennes*).
- **Ferrailleurs / Rôles (`salvagers.ts` / `squad.ts`)** : dotations combinant un châssis, une arme droite, une arme gauche, des modules de paquetage et les couleurs de consortium (`src/paint/palette.ts`).
