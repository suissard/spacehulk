# Conception — Physique de mort des monstres et dégâts d'impact d'obstacle

Ce document formalise l'architecture et les réglages retenus avant implémentation pour deux fonctionnalités liées mais strictement découplées :

1. **Physique de mort des monstres** *(visuel uniquement)* : projection à la mort selon force et masse, collision sur cloisons/obstacles (rebond amorti ou explosion en gerbe visqueuse abstraite), et couche de décals persistants semi-transparents.
2. **Dégâts d'impact d'obstacle** *(règle de jeu déterministe)* : dégâts supplémentaires bornés infligés dans la réduction d'état lorsqu'une arme qui repousse projette un monstre vivant contre un mur, un sas fermé ou un obstacle.

---

## 1. Séparation stricte Visuel / Règle

Le piège principal consiste à laisser la physique visuelle influencer le moteur de jeu (PV, éliminations, consommation de `rngState`, position de jeu). L'architecture impose une frontière infranchissable :

| Domaine | Rôle | Où il vit | Effet sur `GameState` / `rngState` |
| :--- | :--- | :--- | :--- |
| **Physique de mort & décals** | Simulation de trajectoire post-mortem, rebonds, éclatement mural, animation de corps glissant, taches/éclaboussures persistantes | `src/render/killPhysics.ts`, `src/render/killDecals.ts`, `src/render/effects.ts`, `src/render/drawBoard.ts`, `src/render/drawUnits.ts` | **Aucun.** Ne lit les résultats du moteur que via des `FxEvent` transitoires (`KILL_PHYSICS`, `DECAL_SPLASH`) consommés hors du reducer de jeu. Ne consomme **jamais** `state.rngState`. |
| **Règle d'impact d'obstacle** | Repousse d'1 case sur cible vivante ou dégâts cinétiques supplémentaires contre obstacle pour les armes qui repoussent | `src/game/d100/knockback.ts`, `src/game/d100/statuses.ts`, `src/game/combat.ts` | **Totalement déterministe dans la réduction d'état.** Identique dans le jeu interactif, le banc de duel IA-vs-IA (`duel.ts`), le simulateur (`runMatch.ts`) et le harnais de calibrage (`calibrate-d100.mjs`). |

**Garantie d'isolation :** activer, désactiver ou modifier les constantes purement visuelles (rebonds, décals, durée de glissade) ne change jamais le nombre de monstres tués, les PV restants ni le déroulement d'une partie simulée.

---

## 2. Champ `knockback` explicite et masses des unités

### 2.1. Choix du champ explicite dans le catalogue d100

Une dérivation depuis les dégâts est inadaptée : un rayon laser ou thermique inflige de lourds dégâts sans impulsion mécanique, tandis qu'un canon sonique ou un bélier pneumatique possède une forte poussée par rapport à ses dégâts directs.

Nous ajoutons un champ optionnel explicite `knockback?: KnockbackSpec` dans `src/game/d100/types.ts` sur `RangedLauncher`, `Ammunition` et `MeleeWeapon` :

```ts
export interface KnockbackSpec {
  /** Puissance d'impulsion mécanique/sonique (> 0, en unités de référence). */
  readonly force: number;
  /** Nature physique de l'impulsion. */
  readonly kind: 'kinetic' | 'sonic';
}
```

Pour un tir, l'impulsion effective est résolue par `resolveKnockbackSpec(launcher, ammo)` : `ammo.knockback ?? launcher.knockback ?? null` (la munition précise ou surcharge le châssis, ex. cartouche IEM sans recul sur Rivetier Lourd).

### 2.2. Armes concernées

Seules les armes générant une poussée cinétique ou sonique reçoivent `knockback`. Les armes purement thermiques (`torch_purger`, `thermal_lance`), électriques/arcs (`arc_projector`, `pulse_carbine`, `cem_surge`, `cem_pike`), laser (`coherent_beam`), cryogéniques légères (`cryo_flechette`), d'implosion (`gravity_lance`) et de coupe (`plasma_cutter`, `breach_saw`, `dual_shears`) n'en portent **aucun**.

| Catalogue | Identifiant | Arme | `knockback` (`force`, `kind`) | Repousse cible vivante (règle) ? |
| :--- | :--- | :--- | :--- | :--- |
| Lanceur & Munition | `sonic_cannon` / `ammo_sonic_wave` | Canon Sonique « Glas » | `{ force: 3.2, kind: 'sonic' }` | **Oui** (`special: 'REPEL'` + statut `KNOCKBACK`) |
| Munition | `ammo_mag_slug` | Pénétrateur Magnétique « Aiguillon » | `{ force: 2.6, kind: 'kinetic' }` | Non (visuel à la mort) |
| Munition | `ammo_micro_missile` | Nuée de Micro-Missiles « Frelon » | `{ force: 2.4, kind: 'kinetic' }` | Non (visuel à la mort) |
| Munition | `ammo_autocannon_ap` | Obus Rotatif Perforant 20mm | `{ force: 1.8, kind: 'kinetic' }` | Non (visuel à la mort) |
| Munition | `ammo_rivet_tungsten_ap` | Rivet Tungstène Perforant | `{ force: 1.0, kind: 'kinetic' }` | Non (visuel à la mort) |
| Munition | `ammo_plasma_cell` | Cellule Plasma Héliaque | *(aucun)* | Non |
| Mêlée | `pneumatic_ram` | Bélier Pneumatique | `{ force: 2.8, kind: 'kinetic' }` | Non (statut `STUN`, visuel à la mort) |
| Mêlée | `hydraulic_claw` | Pince Hydraulique | `{ force: 1.2, kind: 'kinetic' }` | Non (visuel à la mort) |

### 2.3. Masse explicite des corps (`D100_BODIES`)

Chaque corps de `CharacterBody` reçoit un champ optionnel `mass?: number` (défaut `1.0`) validé dans `validateBody` (`> 0`).

| Corps (`bodyId`) | Unité | Masse | Comportement visuel attendu |
| :--- | :--- | ---: | :--- |
| `spored_creeper` | Rampant Filandreux | `0.7` | Léger : projeté loin, explose aisément contre une cloison proche |
| `spored_host` | Sporulé Infesté | `1.0` | Masse de référence |
| `spored_brute` | Souche Noueuse | `2.6` | Lourd : recul modéré, rebondit plutôt qu'il n'explose |
| `mycelium_mother` | Mycète-Mère | `3.5` | Très massif : déplacement court, ne se désagrège pas sur un tir |
| `salvager_standard` | Ferrailleur Standard | `1.2` | Référence Ferrailleur |
| `salvager_foreman` | Chef d'Équipe | `1.3` | Référence Chef |

---

## 3. Physique visuelle et déterminisme

### 3.1. Équations de mouvement et seuils

À la mort d'un monstre, s'il subit une impulsion `force > 0` depuis `(originX, originY)` :

- **Direction** : vecteur unitaire opposé à l'impact `(dx, dy) = normalize(target.x - originX, target.y - originY)` (repli sur la direction opposée à l'orientation du monstre si `origin === target`).
- **Vitesse initiale** :
  $$v_0 = K_v \cdot \frac{\text{force}}{\text{mass}}, \quad K_v = 6.0\text{ cases/s}$$
- **Amortissement visqueux linéaire** ($\frac{dv}{dt} = -\gamma v$, avec $\gamma = 4.0\text{ s}^{-1}$, seuil d'arrêt $v_{\text{stop}} = 0.08\text{ cases/s}$) :
  - En champ libre, la distance parcourue vaut $D \approx \frac{v_0 - v_{\text{stop}}}{\gamma} \propto \frac{\text{force}}{\text{mass}}$ : **strictement linéaire** en `force` dans la plage utile et **inversement proportionnelle** à `mass`.
  - Pas d'intégration fixe (`dt = 1/120 s`, garde-fou de durée max) avec détection de collision AABB/cercle (`r = 0.22` case) séparée par axe contre :
    1. Les limites du plateau et les cloisons (`grid[y][x] === 0`) ;
    2. Les sas fermés (`isDoorClosedBetween`) ;
    3. Les barrières CEM (`barrierTiles`).
  - Un corps ne traverse jamais un mur ni un sas fermé.
- **Contact sur obstacle** :
  - On évalue la composante normale de vitesse résiduelle $v_n = |v \cdot n|$.
  - Si $v_n \ge V_{\text{explode}}$ ($V_{\text{explode}} = 8.5\text{ cases/s}$) : le corps **explose** en gerbe visqueuse abstraite (éclaboussure murale + gouttes au sol, pas de silhouette restante).
  - Si $v_n < V_{\text{explode}}$ : le corps **rebondit** avec restitution normale `RESTITUTION = 0.42` et friction tangentielle `0.85`, en déposant une traînée légère au sol (`BOUNCE_TRAIL`).
  - Le nombre de rebonds est strictement borné à `MAX_BOUNCES = 3`. Au-delà (ou dès que $\|v\| \le v_{\text{stop}}$), le corps s'immobilise et dépose une silhouette atténuée au sol (`CORPSE`).

### 3.2. Déterminisme de la physique visuelle

La physique visuelle ne touche jamais `state.rngState` ni `Math.random()`. Chaque événement `KILL_PHYSICS` ou `DECAL_SPLASH` reçoit une graine locale calculée dans `combat.ts` par hachage déterministe :

```ts
seed = mixSeed(mixSeed(state.enemySeed ?? 0x9e3779b9, hashString(targetId)), state.nextLogId)
```

À partir de cette graine locale, `createRng(seed)` alimente :
- la micro-dispersion angulaire des gouttes et taches visqueuses ;
- le spin visuel et la géométrie procédurale des éclaboussures.

Ainsi, à graine de partie et suite d'actions identiques (y compris dans `MatchViewer` ou lors d'un replay de duel), le comportement visuel est 100 % reproductible sans jamais perturber les jets de dés de la partie.

---

## 4. Couche de décals persistants et performance mobile

### 4.1. Où elle vit, capacité et cycle de vie

- **Stockage d'état UI** : `VisualTimeline.killDecals: KillDecal[]` dans `src/render/effects.ts` (rattaché au store UI `StoreState.visuals`, jamais dans `GameState`).
- **Types de décals** (vocabulaire sobre, formes géométriques abstraites) :
  - `SHOT_SPLASH` : petite tache visqueuse sur impact de tir ordinaire (touche non mortelle ou mort sans projection).
  - `BOUNCE_TRAIL` : traînée légère laissée à chaque rebond contre un mur.
  - `WALL_EXPLOSION` : gerbe visqueuse élargie lors d'une explosion murale au-dessus du seuil de vitesse.
  - `CORPSE` : silhouette abstraite posée au sol lorsque le corps projeté (ou abattu sur place) s'immobilise.
- **Opacité bornée** : strictement comprise dans `[0.30, 0.45]` (`KILL_DECAL_OPACITY.MIN = 0.30`, `MAX = 0.45`), dessinée sous le brouillard tactique, les marqueurs d'objectif, les portes et toutes les unités, et clippée aux tuiles marchables pour ne jamais masquer une case, une unité ou l'interface.
- **Plafond strict** : `MAX_KILL_DECALS = 72` entrées par couche. Lorsqu'un ajout dépasse 72 entrées, les plus anciens sont évincés en FIFO (`slice(-72)`).
- **Vidage** : la couche est remise à zéro à chaque changement de contrat (`PREVIEW_MISSION`), nouveau déploiement (`START_MISSION`) ou abandon (`ABANDON_MISSION`), ainsi qu'en cas de changement de `missionKey` dans le cache de rendu.

### 4.2. Sauvegarde compacte, versionnée et bornée

Les décals persistants sont sauvegardés dans `SaveEnvelope` (`src/utils/savegame.ts`) sans incrémenter `SAVE_VERSION` (reste à `3` pour préserver la compatibilité ascendante totale) via un champ optionnel versionné :

```ts
killDecals?: {
  v: 1;
  items: CompactKillDecal[]; // tuple compact [kindCode, x, y, angle, scale, opacity, seed, bodyCode], max 72 entrées
};
```

- Aucune donnée d'image (ni PNG, ni DataURL, ni canvas sérialisé) n'est jamais écrite.
- Les sauvegardes v2 et v3 existantes sans `killDecals` sont chargées sans erreur (`killDecals = []`).
- Toute liste dépassant 72 entrées ou contenant des entrées malformées est nettoyée et tronquée à l'import comme à l'export.

### 4.3. Performance mobile (calque persistant hors-écran)

Redessiner jusqu'à 72 éclaboussures composées (ellipses, gouttes, dégradés alpha) à 60 Hz sur GPU mobile pénalise le budget par frame. Nous utilisons donc un **calque `OffscreenCanvas` persistant** (`killDecalsSurface` dans `src/render/killDecals.ts`, repli `HTMLCanvasElement` si `OffscreenCanvas` est absent) :

1. Tant qu'aucun nouveau décal n'apparaît et que `(missionKey, tileSize, dpr, canvasWidth, canvasHeight)` ne change pas, `drawBoardLayers` effectue un **unique `ctx.drawImage(surface, 0, 0, cssW, cssH)`** par frame (`O(1)`).
2. Lorsqu'un décal devient visible (`now >= decal.appearAt`, ou immédiatement en `reducedMotion`), seul le changement de signature `(visibleCount, firstId, lastId)` déclenche une mise à jour du calque (et incrémentale si seul un ajout en queue s'est produit sans éviction).
3. En environnement headless sans `OffscreenCanvas`/`document` (tests unitaires), repli direct borné à `MAX_KILL_DECALS`.

---

## 5. Règle : dégâts d'impact d'obstacle

### 5.1. Portée de la règle

Seules les attaques qui **repoussent** une cible vivante (`def.special === 'REPEL'` comme le Canon Sonique « Glas », ou le déclenchement du statut `KNOCKBACK`) peuvent infliger des dégâts d'impact d'obstacle. Un tir non-repoussant (Rivetier Lourd, Autocanon, Rail Magnétique, Faisceau L-9, etc.) n'inflige **aucun** dégât d'impact d'obstacle, même si son `knockback` visuel projette les monstres lorsqu'ils meurent.

### 5.2. Calcul déterministe dans la réduction d'état

Lorsqu'une attaque repoussante touche une cible qui survit aux dégâts directs (`!killed && hits > 0`), la résolution de poussée s'exécute **exactement une fois** :

1. Si la case derrière la cible (à l'opposé de l'attaquant) est libre et franchissable (`getRepelTile`), la cible recule d'1 case sans subir de choc mural.
2. Si cette case est bloquée (cloison, bord de carte, sas fermé, barrière CEM ou case occupée) :
   - Vitesse d'impact déterministe :
     $$v_0 = K_v \cdot \frac{\text{force} \cdot (1 + 0.25 \cdot \max(0, \text{hits} - 1))}{\text{mass}}, \quad v_{\text{impact}} = \max(0, v_0 - \gamma \cdot d_{\text{obstacle}})$$
     avec $d_{\text{obstacle}} = 0.28\text{ case}$ (distance centre → bordure de tuile).
   - Dégâts bruts d'impact bornés :
     $$D_{\text{impact\_brut}} = \min\left(D_{\max},\; v_{\text{impact}} \cdot K_{\text{dmg}}\right)$$
     avec $K_{\text{dmg}} = 0.55\text{ PV/(case/s)}$ et borne stricte $D_{\max} = 12\text{ PV}$.
   - Filtrage par résistance cinétique de l'armure/carapace (`KINETIC`, plancher à 0 % pour ne pas amplifier) via `computeKnockbackImpactDamage(armor, { impactSpeed })` :
     $$D_{\text{impact}} = \text{round}_2\left(D_{\text{impact\_brut}} \cdot \max\left(0, 1 - \frac{\max(0, R_{\text{KINETIC}})}{100}\right)\right)$$
   - Ordre de grandeur : un Canon Sonique (`force = 3.2`, 1 touche) contre un Sporulé (`mass = 1.0`, `R_KINETIC = 0%`) bloqué contre un mur inflige `~9.94 PV` (2 touches → plafonné à `12 PV`) ; contre une Souche (`mass = 2.6`, `R_KINETIC = 15%`) → `~2.93 PV` ; contre un Mycète-Mère (`mass = 3.5`, `R_KINETIC = 20%`) → `~1.92 PV`.
   - Si ces dégâts réduisent `hp <= 0`, la cible est abattue contre l'obstacle et les conditions de fin de contrat sont évaluées.

*Rétrocompatibilité* : `computeKnockbackImpactDamage(armor)` appelé sans options conserve sa valeur historique de `2 PV` modulée par `KINETIC`.
