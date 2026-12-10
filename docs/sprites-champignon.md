# Conception des sprites fongiques — « La Verdure » (Terra Nullius · 2300)

Date : 2026-12-09  
Branche : `feat/sprites-champignon`

---

## 1. Principe visuel et intention de lore

Dans **Terra Nullius**, la menace des épaves n’est pas une faune extraterrestre prédatrice : **« la Verdure » est une contamination fongique** qui envahit les équipages humains piégés à bord. L’horreur repose sur la **reconnaissance** : au premier coup d’œil sur la carte tactique, le joueur doit encore reconnaître un **ancien collègue humain** — sa stature, ses épaules, ses bras, sa combinaison de récupérateur déchirée — avant de percevoir l’envahissement mycélien.

### Éléments identifiables conservés
- **Proportions humaines lisibles** en vue zénithale / léger 3/4 plongeant (orientée plein Sud, `dir = 2`, alignée sur `salvager.svg`) :
  - **Crâne humain arrondi** (jamais allongé), parfois encore coiffé d’un reste de casque fendu ou de collerette de combinaison ;
  - **Épaules et torse humains** habillés d’une combinaison de travail déchirée (tissu industriel délavé rouille/ardoise, sangles, bottes et gants abîmés) laissant apparaître une peau pâle et veinée ;
  - **Deux bras et deux jambes humains**, asymétriques dans le mouvement (démarche titubante, bras ballants ou appui quadrupède humain), jamais de membres surnuméraires.
- **Marqueurs de la Verdure (sobres et abstraits, sans gore)** :
  - **Chapeaux fongiques (polypores et amanites stylisés)** poussant de façon asymétrique sur les épaules, la nuque ou le sommet du crâne ;
  - **Filaments mycéliens** fins s’étirant sur les manches, le dos et le sillage de l’unité ;
  - **Sporanges** en petites grappes sobres ;
  - **Aucun viscère réaliste**, aucun terme médical, aucune effusion sanglante.

### Liste d’exclusions formelles
Sont strictement bannis des géométries, commentaires et noms de fichiers :
- Crâne allongé, mâchoires proéminentes, mandibules ou grappes d’yeux prédateurs ;
- Tubes dorsaux, crêtes vertébrales chitineuses, éperons osseux ou faux géantes ;
- Membres surnuméraires (ex. 6 pattes d’insecte) ;
- Carapace chitineuse et posture biomécanique évoquant un xénomorphe de cinéma.

---

## 2. Archétypes visuels et lisibilité à 64 px

Chaque archétype doit se distinguer **par sa silhouette seule** dès **64 × 64 px** (plus petite taille pré-rasterisée par `computeRasterSize`), tout en restant net jusqu’à **256 × 256 px** :

| Archétype | Identifiant (`SpriteKind` / `bodyId`) | Silhouette attendue en vue de dessus (Sud) |
| :--- | :--- | :--- |
| **Sporulé** (base) | `spored` / `spored_host` | **Humain debout, démarche titubante** : épaules asymétriques légèrement inclinées, un pied avancé et l’autre en retrait, **bras ballants** (manches déchirées, mains pâles), crâne humain rond avec reste de collerette, **chapeaux fongiques sur les épaules** et quelques filaments dorsaux. Sert aussi aux sporulés génériques non typés et au repli. |
| **Rampant Filandreux** | `spored_creeper` / `spored_creeper` | **Humain à quatre pattes, échine arquée** : deux genoux/bottes repliés à l’arrière, dos voûté et étroit marqué par la ligne de la colonne sous le tissu déchiré + petits chapeaux alignés, deux bras humains tendus vers l’avant paumes au sol, tête relevée entre les épaules, **longs filaments mycéliens traînants** à l’arrière. |
| **Souche Noueuse** | `spored_brute` / `spored_brute` | **Masse humanoïde trapue et gonflée** : torse épaissi par de larges polypores ligneux et des amas fongiques sur l’ancienne combinaison lourde, presque méconnaissable, mais **deux jambes écartées et deux bras massifs bien visibles**, tête humaine encastrée sous un large chapeau latéral. |
| **Mycète-Mère** | `mycelium_mother` / `mycelium_mother` | **Grande silhouette dominante** : **large chapeau fongique** asymétrique formant dais au sommet/centre, sous lequel apparaît un **corps humain distendu** (tête pâle inclinée, torse décharné, deux bras et deux jambes pendantes) porté et relié par un **réseau radial de filaments** mycéliens. |
| **Chitine Alpha** *(non déployable)* | — *(armure `carapace_mycelium_mother` dans `src/game/d100/catalogs.ts`)* | Dans le code actuel, « Chitine Alpha » désigne la fiche de blindage d100 portée par `mycelium_mother`, et non une unité distincte de `UNIT_PRESETS`. Aucun preset déployable séparé n’est donc ajouté ; si une unité « hôte presque intact » est ajoutée ultérieurement, son principe reste défini ici (humain droit, calme, combinaison quasi intacte, pousse fongique discrète sur une tempe). |

Les variantes d’équipement du catalogue (`spored_grappler` avec vrilles mycéliennes, `spored_creeper_veiled` avec sacs à spores dorsaux) réutilisent respectivement les corps `spored_host` et `spored_creeper` avec des appendices retravaillés dans le même langage visuel humain-fongique.

---

## 3. Méthode technique et contraintes non négociables

### Cadre, résolution et 4 orientations (`SPRITE_ANGLE_COUNT = 4`)
- **ViewBox unique `400 × 400`** (`width="400" height="400"`), unité orientée nativement vers le **Sud (`dir = 2`)**, pivotée par `angleIndexToSvgRotationRad` pour les 4 orientations discrètes (`0 = N`, `1 = E`, `2 = S`, `3 = O`).
- **Lisibilité en rotation** : la composition privilégie des silhouettes asymétriques à **axe tête-épaules-membres** franc : quelle que soit la rotation (0°, ±90°, 180°), la largeur d’épaules, la position décalée du crâne vers l’avant et la direction des bras/mains indiquent sans ambiguïté le sens du regard, tout en restant lisibles sur le fond sombre des coursives (`#14181e`, `#101419`, `#14210c`).
- **Remplissage du cadre (`SPRITE_SILHOUETTE_FRAME_FILL = 0.92`)** : chaque sprite déclare sa bounding box réelle dans `SPRITE_CONTENT_BOUNDS` (`src/render/sprites.ts`) et dans `BODY_CATALOG` (`src/game/catalog/bodies.ts`). Pour `spored`, la proportion largeur/hauteur reste alignée avec `salvager` afin que l’emprise réelle dans la case reste comprise entre **80 % et 90 %** (tests `sprites.test.ts` invariants).

### Validité XML, styles et couleurs
- **100 % vectoriel** : aucune image bitmap (`<image>` proscrit), uniquement des primitives SVG (`<path>`, `<circle>`, `<ellipse>`, `<rect>`, `<g>`).
- **XML strict** : racine unique `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">`, balises équilibrées, identifiants uniques par document, aucun `&` ou `<` brut (tout bloc `<style>` éventuel encapsulé en `<![CDATA[ ... ]]>`).
- **Aplats sobres et neutres compatibles recoloration** : pas de dégradés complexes multicolores ni de néons criards. Des aplats mats contrastés (peau pâle `#cfd6c4`, combinaisons industrielles délavées `#6b4c3b` / `#475569`, chapeaux fongiques `#65a30d` / `#84cc16` / `#d9f99d`, contours `#11160d`) assurent la netteté dès 64 px et restent compatibles avec une recoloration ultérieure.

---

## 4. Architecture de branchement

Le projet possède deux voies complémentaires qui doivent rester cohérentes :
1. **Sprites statiques par archétype (`public/sprites/` + `src/render/sprites.ts`)** :
   - Extension de `SpriteKind` et `SPRITE_FILES` avec `spored`, `spored_creeper`, `spored_brute`, `mycelium_mother`.
   - Préchargement asynchrone et cache LRU 4 angles sans allocation par frame.
   - **Repli automatique** sur le sprite de base `spored` si un fichier d’archétype manque ou échoue au chargement (`getUnitSpriteFrame` et `drawSpored`).
   - Les créatures génériques sans composition et les blips/replis utilisent `spored`.
2. **Corps et appendices modulaires du catalogue (`src/paint/units/enemy-*.svg` + `src/game/catalog/assets/weapon-fungal-*.svg`)** :
   - Mis à jour selon le même design humain-fongique afin que `composeUnitSvg` (rendu en jeu via `composedFrameCache` et fiches de l’Encyclopédie `EncyclopediaSprite`) affiche exactement la même identité visuelle.
   - Conservation des marqueurs `<!-- SLOT:ARME_DROITE -->`, `<!-- SLOT:ARME_GAUCHE -->`, `<!-- SLOT:BACKPACK -->` et des `id` attendus par `unitComposer.test.ts` (`spored-unit`, `mycelium-mother-unit`, `arme-droite`, `arme-gauche`).

---

## 5. Planche de contrôle visuelle (`?sprites=1`)

Un mode de contrôle isolé, déclenché uniquement par le paramètre d’URL `?sprites=1` (sans aucun impact lorsque le paramètre est absent), affiche :
- Tous les nouveaux sprites (statiques et composés du catalogue) + le Ferrailleur de référence ;
- Sur le **fond de carte réel** du plateau (dalles `#14181e` / `#101419`, brèche `#14210c`, objectif `#2b1c10`, grille et murs `#334155`) ;
- Aux trois tailles **64 px**, **128 px** et **256 px** pré-rasterisées via `rasterizeSpriteAngles`, avec sélecteur des **4 orientations (N/E/S/O)** ;
- **Côte à côte avec l’ancien sprite** (`public/sprites/spored-legacy.svg`, conservé uniquement pour la comparaison visuelle sur cette planche).
