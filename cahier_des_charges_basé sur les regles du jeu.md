# CAHIER DES CHARGES FONCTIONNEL & TECHNIQUE
**Projet :** Adaptation numérique du jeu de plateau *Space Hulk* (4e édition)  
**Rôle :** Architecture Gameplay & Règles Métiers  
**Type de jeu :** Tactique au tour par tour asymétrique (Grille orthogonale 2D/3D)

---

## 1. VISION GÉNÉRALE & BOUCLE DE JEU

### 1.1 Concept
*Space Hulk* est un jeu de tactique asymétrique au tour par tour opposant deux factions dans les couloirs exigus d'un vaisseau spatial abandonné :
* **Les Space Marines (Terminators) :** Peu nombreux, lents, lourdement armés, disposant d'une puissance de feu dévastatrice à distance mais vulnérables au corps à corps. Contraints par une limite de temps par tour.
* **Les Genestealers :** Nombreux, rapides, furtifs (système de radar/"Blips"), létaux au corps à corps mais dépourvus d'attaques à distance. Aucune limite de temps par tour.

### 1.2 Structure d'un Tour de Jeu (State Machine)
Une partie se déroule selon un cycle de tours strict composé de 5 phases séquentielles :

1. **Tour des Space Marines - Phase de Commandement :**
   * Tirage aléatoire des Points de Commandement (PC) pour le tour (pool caché au joueur Genestealer).
   * *Option Sergent :* Possibilité de défausser le tirage pour en effectuer un second (obligatoirement conservé) si au moins un Sergent est en vie sur le plateau.
   * Démarrage immédiat du chronomètre (Sablier) dès validation des PC.
2. **Tour des Space Marines - Phase d'Action :**
   * Activation séquentielle des figurines (4 Points d'Action par figurine).
   * Dépense libre des PC pour des actions supplémentaires ou interruptions.
   * Fin de phase : lorsque toutes les figurines ont agi et que le joueur passe son tour, OU dès que le chronomètre atteint `00:00` (l'action en cours se termine avant la coupure).
3. **Tour des Genestealers - Phase de Renforts :**
   * Pioche et placement des nouveaux Blips sur les points d'entrée définis par la mission.
4. **Tour des Genestealers - Phase d'Action :**
   * Activation séquentielle des Blips et Genestealers (6 Points d'Action par entité).
   * Gestion des interruptions en temps réel/tour par tour par le joueur Space Marine (Tir en Alerte et dépense de PC en réaction).
5. **Phase de Fin du Tour :**
   * Vérification des conditions de victoire/défaite.
   * Révélation des PC utilisés par le Space Marine (vérification de l'intégrité) et réinitialisation du pool.
   * Nettoyage des états temporaires (Pions Alerte, Enrayement, Garde, Flammes, Barrière de Force).
   * Incrémentation du compteur de tours.

---

## 2. MODÉLISATION DU PLATEAU & SPATIALISATION

### 2.1 Grille et Topologie
* **Structure :** Grille carrée divisée en **Sections** (Couloirs, Pièces, Intersections, Coudes, Impasses). La notion de "Section" est critique pour les effets de zone (Lance-flammes, Tempête Psychique, Explosion du Canon d'Assaut).
* **Occupation :** 1 seule entité (Figurine, Blip ou Porte fermée) par case. Les objets au sol ne bloquent pas l'occupation.
* **Niveaux multiples (Échelles) :** Certains scénarios connectent deux grilles distinctes via des cases `Échelle Haut` et `Échelle Bas`. Ces deux cases sont considérées comme adjacentes et de face l'une par rapport à l'autre.

### 2.2 Orientation & Ligne de Vue (LoS)
* **Orientation :** 4 directions cardinales strictes (Nord, Sud, Est, Ouest). Les diagonales sont interdites pour l'orientation.
* **Arc Frontal (Vision & Tir) :** Cône s'élargissant devant la figurine : 3 cases au rang 1, 5 cases au rang 2, 7 cases au rang 3, etc. Portée théorique infinie.
* **Algorithme de Ligne de Vue (Raycasting grille) :**
  * Tracer un segment du centre de la case source au centre de la case cible.
  * **Obstructions :** Murs, Portes fermées, Cases en feu, Barrières de force, Générateurs de champ de force, et toute autre figurine ou Blip.
  * **Règle des coins (Diagonales) :** Si le rayon passe exactement par l'intersection de deux cases diagonales, la vue n'est bloquée que si **les deux** cases contiennent une obstruction.

---

## 3. SYSTÈME DE FURTIVITÉ : LES BLIPS

### 3.1 Mécanique de Pool et Déploiement
* Pool de 22 Blips (9x valeur `1`, 4x valeur `2`, 9x valeur `3`).
* Valeur masquée au joueur Space Marine jusqu'à révélation.
* **Zones d'entrée :** Les Blips sont placés en réserve devant un point d'entrée (max 3 en attente par entrée). Entrer sur la première case du plateau coûte 1 PA.
* *Verrouillage de proximité :* Si un Space Marine est à $\le 6$ cases d'un point d'entrée au début du tour Genestealer, les renforts placés sur cette entrée ce tour-ci ne peuvent pas entrer sur le plateau avant le tour suivant.

### 3.2 Déplacement et Contraintes
* 6 PA par tour, pas d'orientation (déplacement omnidirectionnel à 1 PA/case), peut ouvrir/fermer des portes (1 PA), ne peut pas attaquer ni ramasser d'objet.
* **Interdiction de détection :** Un Blip ne peut pas entrer volontairement dans la LoS d'un Space Marine, ni sur une case adjacente à un Space Marine (même de dos). *Fallback automatique :* En cas de détection accidentelle lors d'un mouvement, le Blip recule sur sa dernière case valide et perd le reste de ses PA.

### 3.3 Conversion (Révélation)
* **Conversion Volontaire (Tour Genestealer) :** Le joueur révèle un Blip avant de l'activer. Il place lui-même les figurines (la 1ère sur la case du Blip, les suivantes sur des cases vides adjacentes) en choisissant leur orientation. Interdit de placer une figurine dans la LoS d'un Space Marine.
* **Conversion Involontaire (Détection par LoS) :** Dès qu'un Space Marine obtient une LoS sur un Blip (ouverture de porte, déplacement), le Blip est immédiatement converti. **C'est le joueur Space Marine qui choisit les cases de placement** des figurines adjacentes, mais le joueur Genestealer choisit leur orientation.
* *Règle d'attrition :* S'il n'y a pas assez de cases adjacentes vides ou plus de figurines en réserve, les Genestealers excédentaires sont perdus (sans compter comme éliminés).
* *Timing d'activation :* Si un Blip est converti avant d'avoir agi durant le tour Genestealer, les figurines générées héritent de ses 6 PA. Sinon, elles sont inactives pour le tour.

---

## 4. SYSTÈME D'ACTIONS & POINTS DE COMMANDEMENT

### 4.1 Matrice des Coûts en Points d'Action (PA)
* **Space Marines :** 4 PA / tour.
* **Genestealers & Blips :** 6 PA / tour.

| Action | Space Marine | Genestealer | Blip | Règles & Exceptions |
| :--- | :---: | :---: | :---: | :--- |
| **Avancer (1 case)** | $1^*$ | $1^{**}$ | 1 | Diagonale autorisée sauf si bloquée par 2 obstacles adjacents. |
| **Reculer (1 case)** | $2^*$ | $2^{**}$ | 1 | Vers les 3 cases arrière. |
| **Déplacement latéral** | Interdit | $1^{**}$ | 1 | Pas de côté (gauche/droite). |
| **Pivoter $90^\circ$** | $1^*$ | 1 (Gratuit$^{**}$) | N/A | Gratuit pour le Genestealer pendant un déplacement. |
| **Pivoter $180^\circ$** | N/A (2x$90^\circ$) | 1 | N/A | - |
| **Ouvrir / Fermer Porte** | 1 | 1 | 1 | Porte dans l'arc frontal (3 cases devant). Impossible si case occupée. |
| **Tir (Fulgurant / Canon)** | 1 | N/A | N/A | Peut être combiné gratuitement après un mouvement/pivot ($^*$). |
| **Tir (Lance-flammes)** | 2 | N/A | N/A | Action isolée uniquement. |
| **Mise en Alerte / Garde**| 2 | N/A | N/A | États mutuellement exclusifs. Perdus si autre action effectuée. |
| **Réparer Enrayement** | 1 | N/A | N/A | Restaure l'état d'Alerte si actif avant l'enrayement. |
| **Attaque Corps à Corps**| 1 | 1 | N/A | Uniquement sur la case directement devant la figurine. |
| **Donner un Objet** | 1 | 1 | N/A | À un allié sur la case directement devant. |
| **Recharger Canon d'Assaut**| 4 | N/A | N/A | Une seule fois par partie. |

### 4.2 Gestion des Points de Commandement (PC)
* **Pendant le tour Space Marine :** Utilisables à tout moment comme des PA supplémentaires. Permettent de réactiver une figurine ayant déjà terminé son tour ou d'interrompre l'activation en cours d'une autre figurine.
* **Pendant le tour Genestealer (Système d'Interruption) :**
  * Déclencheur : Dès qu'un Genestealer effectue une action (1 case de mouvement, ouverture de porte, attaque, placement suite à conversion) dans la LoS d'au moins un Space Marine.
  * Résolution : Le joueur Space Marine peut dépenser des PC pour faire effectuer **une seule action** (même à coût 2 PA) à **n'importe quel Space Marine sur la carte**.
  * Priorité : L'action de PC se résout **avant** les tirs en Alerte et **avant** la prochaine action du Genestealer.

---

## 5. COMBAT À DISTANCE & ARSENAL SPACE MARINE

### 5.1 Règles Communes & États
* **Tir Soutenu (Sustained Fire) :** Si un Marine tire au Fulgurant ou Canon d'Assaut sans tuer sa cible, et tire à nouveau sur la **même cible** lors de son action immédiatement suivante sans se déplacer ni pivoter, il gagne $+1$ à son jet pour toucher. *Perte du bonus :* Déplacement, perte de LoS, action d'un autre Genestealer que la cible, ou fin du tour.
* **État d'Alerte (Overwatch) :** Coûte 2 PA. Permet au Marine de tirer gratuitement (1 action de tir) à chaque fois qu'un Genestealer effectue une action dans sa LoS à $\le 12$ cases (y compris une porte qui se ferme).
  * *Alertes croisées :* Si plusieurs Marines voient l'action, le joueur doit déclarer lesquels tirent avant de lancer les dés.

### 5.2 Spécifications des Armes de Tir
1. **Fulgurant (Storm Bolter) :**
   * *Profil :* 1 PA | Portée illimitée (12 en Alerte) | **2D6**, tue sur **6+** (5+ avec Tir Soutenu).
   * *Enrayement :* En état d'Alerte uniquement, tout **double** aux dés enraye l'arme (un double 6 tue la cible puis enraye l'arme). Nécessite 1 PA pour être réparé.
2. **Canon d'Assaut (Assault Cannon) :**
   * *Profil :* 1 PA | Portée illimitée (12 en Alerte) | **3D6**, tue sur **5+** (4+ avec Tir Soutenu). Ne s'enraye jamais.
   * *Munitions :* 10 tirs. Rechargeable une fois pour 4 PA (+10 tirs).
   * *Incident de tir :* Si l'arme a été rechargée et obtient un **triple** (ex: 2-2-2), l'arme explose : le porteur est tué, et chaque figurine/porte dans la **même section** est détruite sur **4+** (1D6).
3. **Lance-Flammes Lourd (Heavy Flamer) :**
   * *Profil :* 2 PA | Portée 12 cases (LoS requise sur une case de la section cible) | 6 munitions max. Ne peut pas se mettre en Alerte.
   * *Aire d'effet :* Affecte **toute la section** ciblée. Lance **1D6** par entité (Figurine ou Blip) dans la section : détruite sur **2+**. Ne traverse pas les portes fermées.
   * *Persistance :* La section reste en feu jusqu'à la fin du tour (bloque LoS et mouvement, tue les Blips convertis à l'intérieur, inflige un jet de survie 2+ à toute figurine entrant dans la section).

---

## 6. COMBAT AU CORPS À CORPS (MÊLÉE)

### 6.1 Résolution de Base
* Coût : 1 PA. Cible : Case directement devant l'attaquant.
* **Jets opposés :** Chaque camp lance son pool de D6 et ne conserve que **son meilleur dé** (sauf règle spéciale).
  * Genestealer : **3D6**.
  * Space Marine standard : **1D6**.
* **Issue du combat :**
  * *Attaquant > Défenseur :* Défenseur tué.
  * *Défenseur > Attaquant (si Défenseur de face) :* Attaquant tué.
  * *Défenseur $\ge$ Attaquant (si Défenseur attaqué de flanc ou de dos) :* Aucun mort, le Défenseur pivote gratuitement pour faire face à l'attaquant.
  * *Égalité (de face) :* Match nul, aucun mort.
* **Attaque de porte :** Cible passive. Détruite sur un **6** naturel (automatique avec un Poing Tronçonneur).

### 6.2 Modificateurs d'Équipement & États
* **État de Garde (2 PA) :** Permet au Marine de relancer 1 dé au corps à corps après avoir vu le jet du Genestealer (le second résultat est définitif). Persiste même après avoir été attaqué.
* **Sergent :** $+1$ au résultat du dé (de face).
* **Griffes Éclair (Lightning Claws) :** Lance **2D6**, garde le meilleur et ajoute $+1$ (de face). En Garde, ne relance qu'un seul dé.
* **Épée Énergétique (Power Sword) :** $+1$ au dé (Sergent). Permet de **parer** (de face) : force l'adversaire à relancer un de ses dés choisi par le joueur Marine (avant d'utiliser une éventuelle relance de Garde).
* **Marteau Tonnerre & Bouclier Tempête :** $+1$ au dé pour le Marteau ($+2$ total avec bonus Sergent) de face. Le Bouclier réduit de **1 dé** le pool de l'attaquant de face (un Genestealer ne lance plus que 2D6).

---

## 7. UNITÉS SPÉCIALES (HÉROS)

### 7.1 L'Archiviste (Space Marine)
* **Profil :** Vétéran ($+1$ en mêlée de face), équipé d'un Fulgurant et d'une Hache de Force.
* **Points Psi :** Pool de **20 points** pour toute la mission (non régénérable).
* **Hache de Force :** Après les jets et relances de mêlée (de face), peut dépenser $X$ Points Psi pour ajouter $+X$ à son score final.
* **Pouvoirs Psychiques (1 pouvoir max par tour Space Marine, coût 0 PA, utilisable à tout moment du tour SM) :**
  * *Prescience (1 Pt Psi) :* Récupère 1 Point de Commandement déjà dépensé ce tour-ci.
  * *Barrière de Force (2 Pts Psi) :* Portée 12 cases (sans LoS). Bloque une case vide (mouvement et LoS) jusqu'à la fin du tour.
  * *Tempête Psychique (3 Pts Psi) :* Portée 6 cases (sans LoS). Cible unique (Genestealer/Blip) détruite sur **2+**, OU cible une section entière (chaque Genestealer/Blip détruit sur **4+**).

### 7.2 Le Genestealer Alpha (Broodlord)
* **Déploiement :** Remplace un Blip de valeur `3` lors de sa conversion (1 seule fois par mission).
* **Règles Spéciales :**
  * *Difficile à tuer :* Immunisé aux attaques à distance ne générant qu'une seule touche (ex: Lance-flammes lourd). Nécessite au moins **2 touches simultanées** lors d'une même action de tir pour être éliminé.
  * *Coup Puissant :* En mêlée (de face), additionne son **meilleur et son plus mauvais dé** (ex: `[6, 4, 2]` $\rightarrow 6 + 2 = 8$).
  * *Résistance Mentale :* Totalement immunisé au pouvoir *Tempête Psychique*.

---

## 8. EXIGENCES TECHNIQUES & UX POUR L'ADAPTATION JEU VIDÉO

### 8.1 Interface & Ergonomie (UI/UX)
* **Gestion du Temps (Sablier) :** Implémenter un timer visuel et sonore clair (ex: 60 à 90 secondes selon la difficulté) avec option de désactivation en mode "Décontracté/Solo". Mettre en pause le timer automatiquement pendant les animations longues (tirs, conversions de blips, jets de dés) pour ne pas pénaliser le joueur sur des temps de rendu.
* **Visualisation Tactique :**
  * Affichage dynamique des cônes de Ligne de Vue (LoS) au survol d'une case ou d'une unité.
  * Prévisualisation du coût en PA du chemin (Pathfinding tenant compte du coût de rotation $90^\circ$/$180^\circ$ et du recul à 2 PA).
  * Indicateurs visuels explicites pour les états (`Alerte`, `Garde`, `Enrayé`, `Tir Soutenu`, `Section en feu`).
* **Gestion des Interruptions (Multijoueur & IA) :**
  * Créer une fenêtre de réaction ("Reaction Prompt") fluide durant le tour Genestealer lorsqu'une unité entre dans la LoS d'un Marine, permettant de déclencher un tir d'Alerte manuel ou de dépenser un PC sans casser le rythme du jeu.

### 8.2 Architecture & Règles Métiers (Backend / Engine)
* **Déterminisme & Seed RNG :** Tous les jets de dés (D6), la pioche de PC et le mélange de la pile de Blips doivent reposer sur un générateur pseudo-aléatoire (PRNG) séquentiel pour permettre les fonctionnalités de *Replay*, de *Undo* (en mode solo sans révélation d'information cachée) et la synchronisation réseau.
* **Brouillard de Guerre Strict (Anti-Triche Multijoueur) :** En mode PvP en ligne, le serveur ne doit **jamais** envoyer au client Space Marine la valeur réelle des Blips tant qu'ils ne sont pas convertis, ni envoyer au client Genestealer la valeur du pion de Points de Commandement avant la phase de Fin du Tour.
* **Éditeur de Missions / Data-Driven Design :** Structurer les cartes (assemblage de tuiles/sections), les conditions de victoire, les points d'entrée, les objets transportables et les règles spéciales (ex: dépressurisation, torpilles d'abordage) sous forme de fichiers de configuration (JSON/ScriptableObjects) afin d'intégrer facilement les 16 missions officielles et d'éventuels scénarios personnalisés.