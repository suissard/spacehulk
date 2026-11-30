# Architecture Applicative, Routage, Layouts & Registre d'Unités

Ce document décrit l'architecture de l'application **Space Hulk** (React 19 + TypeScript + Vite + PWA) suite à la mise en place du routage URL, des layouts composables et du modèle déclaratif corps + équipement rapporté.

---

## 1. Arborescence des routes et choix d'architecture

L'application utilise `react-router-dom` (`BrowserRouter`) avec un `basename` dérivé dynamiquement de `import.meta.env.BASE_URL` via `normalizeRouterBasename()` (`src/router/routes.ts`) :
- en production (`base: '/spacehulk/'`), `basename = '/spacehulk'` ;
- si `VITE_APP_BASE=/`, `basename = '/'`.

### Choix tranché : Pages dédiées hors partie + Routes modales en partie

- **Hors partie (`/`, `/camp`, `/missions`, `/boutique`, `/escouade`, `/codex`, `/parametres`)** : chaque écran est une **page dédiée** dotée d'une URL propre, d'un fil d'Ariane et d'une navigation globale (`RootLayout` + `PageLayout`).
- **En partie (`/jeu` et `/jeu/*`)** : les écrans accessibles en cours de mission (`/jeu/camp`, `/jeu/missions`, `/jeu/boutique`, `/jeu/escouade`, `/jeu/codex`, `/jeu/parametres`, `/jeu/journal`) sont montés comme **routes modales imbriquées** (`GameLayout` + `ModalLayout` via `<Outlet />`).
  - **Pourquoi ?** Garder `Board` et la boucle `requestAnimationFrame` montés en arrière-plan préserve l'état d'animation, le niveau de zoom, la position de scroll et évite toute ré-allocation de surfaces canvas.
  - **Suspension automatique** : dans `src/hooks/useGame.ts`, `halted` vaut `true` dès que `location.pathname !== '/jeu'`, suspendant immédiatement le sablier et l'IA Genestealer lorsqu'une route modale `/jeu/*` est ouverte.
  - **Persistance d'état inter-écrans** : la catégorie active de la boutique (`shopCategory`), l'onglet et la mission sélectionnée dans Missions (`missionsTab`, `missionsProcNumber`, `missionsClassicIdx`, `missionsTutorialIdx`), ainsi que l'économie et l'escouade restent conservés dans `GameProvider` et `localStorage`.

```text
/                         ── HomePage (RootLayout)
├── /camp                 ── CampPage (RootLayout → PageLayout)
├── /missions             ── MissionsPage (RootLayout → PageLayout)
├── /boutique             ── ShopPage (RootLayout → PageLayout)
├── /escouade             ── SquadPage (RootLayout → PageLayout)
├── /codex                ── CodexPage (RootLayout → PageLayout)
├── /parametres           ── SettingsPage (RootLayout → PageLayout)
└── /*                    ── NotFoundPage 404 (RootLayout → PageLayout)

/jeu                      ── Plateau tactique actif (GameLayout)
├── /jeu/camp             ── CampPage en surcouche (GameLayout → ModalLayout)
├── /jeu/missions         ── MissionsPage en surcouche (GameLayout → ModalLayout)
├── /jeu/boutique         ── ShopPage en surcouche (GameLayout → ModalLayout)
├── /jeu/escouade         ── SquadPage en surcouche (GameLayout → ModalLayout)
├── /jeu/codex            ── CodexPage en surcouche (GameLayout → ModalLayout)
├── /jeu/parametres       ── SettingsPage en surcouche (GameLayout → ModalLayout)
└── /jeu/journal          ── LogPage en surcouche (GameLayout → ModalLayout)
```

---

## 2. Matrice `page → layouts`

Chaque layout dans `src/layouts/` est **indépendant de toute logique métier** (il ne consomme ni `useGame` ni `usePwa`, et expose des props pures + `<Outlet />`). Le branchement applicatif est isolé dans `src/router/AppLayouts.tsx`.

| Route | Page / Écran | Layouts montés (ordre externe → interne) | Rôle des layouts |
| :--- | :--- | :--- | :--- |
| `/` | `HomePage` | `RootLayout` | En-tête, solde `⚜`, navigation principale desktop/mobile, pied PWA |
| `/camp` | `CampPage` | `RootLayout` → `PageLayout` | Chrome global + fil d'Ariane, titre `<h1>`, actions retour |
| `/missions` | `MissionsPage` | `RootLayout` → `PageLayout` | Chrome global + fil d'Ariane, titre `<h1>`, actions retour |
| `/boutique` | `ShopPage` | `RootLayout` → `PageLayout` | Chrome global + fil d'Ariane, titre `<h1>`, actions retour |
| `/escouade` | `SquadPage` | `RootLayout` → `PageLayout` | Chrome global + fil d'Ariane, titre `<h1>`, actions retour |
| `/codex` | `CodexPage` | `RootLayout` → `PageLayout` | Chrome global + fil d'Ariane, titre `<h1>`, actions retour |
| `/parametres` | `SettingsPage` | `RootLayout` → `PageLayout` | Chrome global + fil d'Ariane, titre `<h1>`, actions retour |
| `*` | `NotFoundPage` | `RootLayout` → `PageLayout` | Chrome global + page 404 thématique |
| `/jeu` | Plateau tactique | `GameLayout` | `Hud`, `Board`, barre latérale (`SquadBar` + `MobileControls`), surcouches |
| `/jeu/camp` | `CampPage (inModal)` | `GameLayout` → `ModalLayout` | Plateau conservé + dialogue accessible (`role="dialog"`, `aria-modal`, piège focus, `Échap`) |
| `/jeu/missions` | `MissionsPage (inModal)` | `GameLayout` → `ModalLayout` | Plateau conservé + dialogue accessible |
| `/jeu/boutique` | `ShopPage (inModal)` | `GameLayout` → `ModalLayout` | Plateau conservé + dialogue accessible |
| `/jeu/escouade` | `SquadPage (inModal)` | `GameLayout` → `ModalLayout` | Plateau conservé + dialogue accessible |
| `/jeu/codex` | `CodexPage (inModal)` | `GameLayout` → `ModalLayout` | Plateau conservé + dialogue accessible |
| `/jeu/parametres` | `SettingsPage (inModal)` | `GameLayout` → `ModalLayout` | Plateau conservé + dialogue accessible |
| `/jeu/journal` | `LogPage` | `GameLayout` → `ModalLayout` | Plateau conservé + journal Auspex |

---

## 3. Deep-link, serveur de dev, production & PWA

1. **Développement local (`npm run dev`)** : Vite applique nativement le fallback SPA sous `base: '/spacehulk/'`. Accéder directement à `http://localhost:5173/spacehulk/boutique` sert `index.html` puis `BrowserRouter` résout `/boutique`.
2. **Prévisualisation locale (`npm run preview`)** : `vite preview` sert le dossier `dist/` sous `/spacehulk/`. Remarque : le serveur statique intégré de Vite Preview ne réécrit pas automatiquement les sous-routes profondes sans middleware dédié ; en production, un reverse-proxy doit renvoyer `/spacehulk/index.html` sur les routes non-fichiers :
   ```nginx
   location /spacehulk/ {
     try_files $uri $uri/ /spacehulk/index.html;
   }
   ```
3. **Service Worker PWA (`vite-plugin-pwa` / Workbox)** : dans `vite.config.ts`, `navigateFallback: "${BASE}index.html"` génère dans `dist/sw.js` une `NavigationRoute` pointant vers `/spacehulk/index.html`. En mode hors-ligne, recharger directement `/spacehulk/boutique` ou `/spacehulk/escouade` reste servi par le cache Workbox.

---

## 4. Modèle extensible : corps + équipement rapporté (`src/game/catalog/`)

L'objectif est de déclarer personnages jouables, ennemis et armes **en données pures** sans dupliquer la logique de rendu ni l'éditeur.

### Schéma du registre

- **`bodies.ts` (`BODY_CATALOG`)** — `BodyDef` :
  - `id`, `name`, `shortName`, `faction` (`'imperium' | 'xenos'`), `playable`, `scale`
  - `baseStats` (`ap`, `armorSave`, `meleeDice`, `meleeBonus`, `wounds`)
  - `allowedSlots` (`'left' | 'right' | 'backpack' | 'overlay'`)
  - `compatibilityTags` (ex. `['imperium', 'terminator', 'heavy', 'psi-capable']`)
  - `anchors` : **deux points d'ancrage obligatoires** `left` et `right` en coordonnées normalisées `[0..1]` du viewBox carré 400×400 orienté Sud (ex. `terminator_indomitus` : `right: { x: 0.29, y: 0.63 }`, `left: { x: 0.71, y: 0.625 }`), plus `backpack` et `overlay` optionnels.
  - `contentBounds` & `svgAsset` (+ `fallbackVisual` si SVG absent).
  - Châssis inclus : **2 jouables** (`terminator_indomitus`, `veteran_scout`) et **2 ennemis** (`genestealer_purestrain`, `broodlord_alpha`).

- **`equipment.ts` (`EQUIPMENT_CATALOG`)** — `EquipmentDef` :
  - `id`, `name`, `shortName`, `faction`, `compatibleSlots`, `requiredBodyTags`, `prerequisite`
  - `anchorPoint` (`{ x, y }` normalisé `[0..1]`)
  - `svgAsset` (+ `fallbackShape`, `fallbackColor` pour le fallback vectoriel)
  - `stats` (`rangedWeapon`, `meleeWeapon`, `meleeBonus`, `range`, `dice`, `hitOn`, `ammo`, `psiMax`, `grantsOverwatch`).

- **`units.ts` (`UNIT_PRESETS`)** — `UnitSpec = { bodyId, equipment: { right, left, backpack?, overlay? }, roleId }` :
  - Relie les 8 `LoadoutId` Terminator existants via `LOADOUT_TO_UNIT_ID`, plus `scout_recon`, `genestealer` et `broodlord`.

- **`compose.ts`** :
  - `checkEquipmentCompatibility(body, equip, slot)` vérifie `allowedSlots`, `compatibleSlots`, `faction` et `requiredBodyTags`.
  - `composeUnitSpec(spec)` refuse toute arme inconnue ou incompatible et fusionne les stats.
  - `SquadPage.tsx` consomme directement `composeUnitSpec(resolveLoadoutToUnitSpec(...))`.

### Ajouter une unité en 3 étapes (zéro code de rendu)

1. Ajouter un corps dans `BODY_CATALOG` (ou réutiliser `terminator_indomitus` / `veteran_scout`) avec ses ancrages `left`/`right`.
2. Ajouter les équipements dans `EQUIPMENT_CATALOG` avec leur `anchorPoint` et `requiredBodyTags`.
3. Ajouter l'entrée déclarative `{ bodyId, equipment: { right, left }, roleId }` dans `UNIT_PRESETS`.

---

## 5. Rendu en couches & cache LRU sans allocation par frame

- **`src/render/unitComposer.ts`** :
  - `computeAnchoredLayerTransform(bodyAnchor, weaponAnchor)` calcule la translation/rotation/échelle rigide alignant l'arme sur la main correspondante **sans déformer le corps** (transformation identité quand les coordonnées coïncident).
  - `composeUnitSvg(composition, palette)` assemble corps + paquetage + main droite + main gauche + insigne, avec fallback vectoriel (`buildVectorFallbackBodySvg`, `buildVectorFallbackEquipmentSvg`) si un `svgAsset` manque, puis applique `recolorTerminatorSvg(svg, palette)`.
  - `drawProceduralComposedUnit(...)` fournit un repli Canvas 2D synchrone orienté avec l'angle du pion.
- **`src/render/sprites.ts`** :
  - La clé de cache canonique est générée **hors boucle `requestAnimationFrame`** par `makeUnitCompositionCacheKey` / `makeUnitCompositionAngleKeys` sous la forme :
    `${bodyId}|r:${right}|l:${left}|bp:${backpack}|ov:${overlay}|p:${paletteHash}|a:${angleIndex}`
  - `preloadUnitComposition(spec, palette)` pré-rasterise les 4 orientations discrètes (`0=N, 1=E, 2=S, 3=O`) sur `OffscreenCanvas` et les stocke dans `composedFrameCache` (`SpriteVariantLruCache`, capacité bornée `MAX_COMPOSED_FRAME_CACHE_ENTRIES = 48`).
  - Pendant le rendu 60 FPS (`drawUnits.ts`), `getComposedUnitFrame(angleKeys[dir])` effectue une simple lecture `Map.get` par référence de chaîne déjà précalculée : **zéro allocation d'objet, zéro concaténation de chaîne et zéro évaluation SVG par frame**.
