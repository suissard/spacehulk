# CAHIER DES CHARGES FONCTIONNEL & TECHNIQUE — TERRA NULLIUS
**Projet :** *Terra Nullius* — Opérations tactiques de récupération en épave (2300)  
**Rôle :** Architecture Gameplay & Règles Métiers  
**Type de jeu :** Tactique au tour par tour asymétrique (Grille orthogonale 2D)

---

## 1. VISION GÉNÉRALE & BOUCLE DE JEU

### 1.1 Concept
*Terra Nullius* est un jeu de tactique asymétrique au tour par tour opposant deux camps dans les coursives pressurisées ou éventrées d'une épave spatiale à la dérive en 2300 :
* **Les Ferrailleurs :** Peu nombreux, lents, protégés par des exosquelettes de récupération surblindés, dotés d'une forte puissance de feu à distance mais exposés au corps à corps. Contraints par une limite de temps par tour.
* **La Verdure (Sporulés & Mycète-Mère) :** Nombreux, rapides, furtifs (système sonar / **Échos**), létaux au corps à corps mais dépourvus d'attaques à distance. Aucune limite de temps par tour.

### 1.2 Structure d'un Tour de Jeu (State Machine)
Une partie se déroule selon un cycle de tours strict composé de 5 phases séquentielles :

1. **Tour des Ferrailleurs - Phase de Commandement :**
   * Tirage aléatoire des Points de Commandement (PC) pour le tour (pool caché à la Verdure).
   * *Option Chef d'équipe :* Possibilité de défausser le tirage pour en effectuer un second (obligatoirement conservé) si au moins un Chef d'équipe (`FOREMAN_CUTTER`) est actif sur le plateau.
   * Démarrage immédiat du chronomètre (Sablier) dès validation des PC.
2. **Tour des Ferrailleurs - Phase d'Action :**
   * Activation séquentielle des Ferrailleurs (4 Points d'Action par unité).
   * Dépense libre des PC pour des actions supplémentaires ou interruptions.
   * Fin de phase : lorsque tous les Ferrailleurs ont agi et que le joueur passe son tour, OU dès que le chronomètre atteint `00:00` (l'action en cours se termine avant la coupure).
3. **Tour de la Verdure - Phase d'Émergence :**
   * Pioche et placement des nouveaux Échos Sonar sur les brèches d'entrée définies par le contrat.
4. **Tour de la Verdure - Phase d'Action :**
   * Activation séquentielle des Échos et Sporulés (6 Points d'Action par entité).
   * Gestion des interruptions en temps réel / tour par tour par le joueur (Tir en Alerte et dépense de PC en réaction).
5. **Phase de Fin du Tour :**
   * Vérification des conditions de victoire/défaite.
   * Révélation des PC utilisés par les Ferrailleurs (vérification de l'intégrité) et réinitialisation du pool.
   * Nettoyage des états temporaires (Pions Alerte, Enrayement, Garde, Flammes, Barrière CEM).
   * Incrémentation du compteur de tours.

---

## 2. MODÉLISATION DU PLATEAU & SPATIALISATION

### 2.1 Grille et Topologie
* **Structure :** Grille carrée divisée en **Sections** (Coursives, Soutes/Baies, Carrefours, Coudes, Impasses). La notion de « Section » est critique pour les effets de zone (**Chalumeau Purgeur**, **Décharge CEM** sur section, surchauffe de l'**Autocanon Rotatif**).
* **Occupation :** 1 seule entité (Ferrailleur, Sporulé, Écho ou Sas fermé) par case. Les objets au sol (ex. Boîte Noire B-09) ne bloquent pas l'occupation.
* **Niveaux multiples (Échelles) :** Certains contrats connectent deux ponts distincts via des cases `Échelle Haut` et `Échelle Bas`. Ces deux cases sont considérées comme adjacentes et de face l'une par rapport à l'autre.

### 2.2 Orientation & Ligne de Vue (LoS)
* **Orientation :** 4 directions cardinales strictes (Nord, Sud, Est, Ouest). Les diagonales sont interdites pour l'orientation.
* **Arc Frontal (Vision & Tir) :** Cône s'élargissant devant le Ferrailleur : 3 cases au rang 1, 5 cases au rang 2, 7 cases au rang 3, etc. Portée théorique illimitée hors État d'Alerte.
* **Algorithme de Ligne de Vue (Raycasting grille) :**
  * Tracer un segment du centre de la case source au centre de la case cible.
  * **Obstructions :** Cloisons/Murs, Sas fermés, Cases en feu, Barrières CEM, et toute autre unité ou Écho.
  * **Règle des coins (Diagonales) :** Si le rayon passe exactement par l'intersection de deux cases diagonales, la vue n'est bloquée que si **les deux** cases contiennent une obstruction.

---

## 3. SYSTÈME DE FURTIVITÉ : LES ÉCHOS SONAR

### 3.1 Mécanique de Pool et Déploiement
* Pool de 22 Échos (`9` de valeur `1`, `4` de valeur `2`, `9` de valeur `3`).
* Valeur masquée au joueur jusqu'à révélation.
* **Brèches d'entrée :** Les Échos sont placés en réserve devant une brèche d'entrée (max 3 en attente par entrée). Entrer sur la première case du plateau coûte 1 PA.
* *Verrouillage de proximité :* Si un Ferrailleur est à $\le 6$ cases d'une brèche au début du tour ennemi, les renforts placés sur cette entrée ce tour-ci ne peuvent pas entrer sur le plateau avant le tour suivant.

### 3.2 Déplacement et Contraintes
* 6 PA par tour, pas d'orientation (déplacement omnidirectionnel à 1 PA/case), peut ouvrir/fermer des sas (1 PA), ne peut pas attaquer ni ramasser d'objet.
* **Interdiction de détection :** Un Écho ne peut pas entrer volontairement dans la LoS d'un Ferrailleur, ni sur une case adjacente à un Ferrailleur (même de dos). *Repli automatique :* En cas de détection accidentelle lors d'un mouvement, l'Écho recule sur sa dernière case valide et perd le reste de ses PA.

### 3.3 Conversion (Révélation)
* **Conversion Volontaire (Tour ennemi) :** Révèle un Écho avant de l'activer et déploie les Sporulés (le 1er sur la case de l'Écho, les suivants sur des cases vides adjacentes) hors de la LoS d'un Ferrailleur.
* **Conversion Involontaire (Détection par LoS) :** Dès qu'un Ferrailleur obtient une LoS sur un Écho (ouverture de sas, déplacement), l'Écho est immédiatement converti et les Sporulés surgissent sur les cases adjacentes disponibles.
* *Règle d'attrition :* S'il n'y a pas assez de cases adjacentes vides ou plus de Sporulés en réserve, les hôtes excédentaires sont perdus (sans compter comme éliminés).
* *Timing d'activation :* Si un Écho est converti avant d'avoir agi durant le tour ennemi, les Sporulés générés héritent de ses 6 PA. Sinon, ils sont inactifs pour le tour.

---

## 4. SYSTÈME D'ACTIONS & POINTS DE COMMANDEMENT

### 4.1 Matrice des Coûts en Points d'Action (PA)
* **Ferrailleurs :** 4 PA / tour.
* **Sporulés & Échos :** 6 PA / tour.

| Action | Ferrailleur | Sporulé | Écho | Règles & Exceptions |
| :--- | :---: | :---: | :---: | :--- |
| **Avancer (1 case)** | $1^*$ | $1^{**}$ | 1 | Diagonale autorisée sauf si bloquée par 2 obstacles adjacents. |
| **Reculer (1 case)** | $2^*$ | $2^{**}$ | 1 | Vers les 3 cases arrière. |
| **Déplacement latéral** | Interdit | $1^{**}$ | 1 | Pas de côté (gauche/droite). |
| **Pivoter $90^\circ$** | $1^*$ | 1 (Gratuit$^{**}$) | N/A | Gratuit pour le Sporulé pendant un déplacement. |
| **Pivoter $180^\circ$** | N/A (2x$90^\circ$) | 1 | N/A | - |
| **Ouvrir / Fermer Sas** | 1 | 1 | 1 | Sas dans l'arc frontal (3 cases devant). Impossible si case occupée. |
| **Tir (Rivetier / Autocanon)** | 1 | N/A | N/A | Peut être combiné gratuitement après un mouvement/pivot ($^*$). |
| **Tir (Chalumeau Purgeur)** | 2 | N/A | N/A | Action isolée uniquement. |
| **Mise en Alerte / Garde**| 2 | N/A | N/A | États mutuellement exclusifs. Perdus si autre action effectuée. |
| **Désenrayer** | 1 | N/A | N/A | Restaure l'état d'Alerte si actif avant l'enrayement. |
| **Attaque Corps à Corps**| 1 | 1 | N/A | Uniquement sur la case directement devant l'unité. |
| **Donner un Objet** | 1 | N/A | N/A | À un allié sur la case directement devant. |
| **Recharger Autocanon**| 4 | N/A | N/A | Une seule fois par contrat. |

### 4.2 Gestion des Points de Commandement (PC)
* **Pendant le tour des Ferrailleurs :** Utilisables à tout moment comme des PA supplémentaires. Permettent de réactiver un Ferrailleur ayant déjà agi ou d'interrompre l'activation en cours.
* **Pendant le tour de la Verdure (Système d'Interruption) :**
  * Déclencheur : Dès qu'un Sporulé effectue une action (mouvement d'une case, ouverture de sas, attaque, placement) dans la LoS d'au moins un Ferrailleur.
  * Résolution : Le joueur peut dépenser des PC pour faire effectuer **une seule action** (même à coût 2 PA) à **n'importe quel Ferrailleur sur le plateau**.
  * Priorité : L'action de PC se résout **avant** les tirs en Alerte et **avant** la prochaine action du Sporulé.

---

## 5. COMBAT À DISTANCE & ARSENAL FERRAILLEURS

### 5.1 Règles Communes & États
* **Tir Soutenu :** Si un Ferrailleur tire au Rivetier Lourd ou à l'Autocanon Rotatif sans détruire sa cible, et tire à nouveau sur la **même cible** lors de son action immédiatement suivante sans se déplacer ni pivoter, il gagne $+1$ à son jet pour toucher.
* **État d'Alerte :** Coûte 2 PA. Permet au Ferrailleur de tirer gratuitement (1 action de tir) à chaque fois qu'un Sporulé effectue une action dans sa LoS à $\le 12$ cases (y compris fermer un sas).

### 5.2 Spécifications des Armes de Tir principales
1. **Rivetier Lourd (`HEAVY_RIVETER`) :**
   * *Profil :* 1 PA | Portée illimitée (`12` en Alerte) | **2D6**, élimine sur **6+** (`5+` en Tir Soutenu).
   * *Enrayement :* En Alerte uniquement, tout **double** aux dés enraye l'arme (un double 6 élimine la cible puis enraye l'arme). Désenrayage : 1 PA.
2. **Autocanon Rotatif (`ROTARY_AUTOCANNON`) :**
   * *Profil :* 1 PA | Portée illimitée (`12` en Alerte) | **3D6**, élimine sur **5+** (`4+` en Tir Soutenu). Ne s'enraye jamais.
   * *Munitions :* 10 tirs. Rechargeable une fois pour 4 PA (`+10` tirs).
   * *Surchauffe critique :* Si l'arme a été rechargée et obtient un **triple**, elle explose : le porteur est mis hors combat et chaque entité/sas dans la **même section** est détruit sur **4+** (`1D6`).
3. **Chalumeau Purgeur (`TORCH_PURGER`) :**
   * *Profil :* 2 PA | Portée 12 cases (LoS requise sur une case de la section cible) | 6 charges max. Ne peut pas se mettre en Alerte.
   * *Aire d'effet :* Affecte **toute la section** ciblée (`1D6` par entité : neutralisée sur **2+**). Ne traverse pas les sas fermés.
   * *Persistance :* La section reste embrasée jusqu'à la fin du tour (bloque LoS et déplacement, détruit les Échos révélés à l'intérieur, impose un jet de survie `2+` à toute entrée).

---

## 6. COMBAT AU CORPS À CORPS (MÊLÉE)

### 6.1 Résolution de Base
* Coût : 1 PA. Cible : Case directement devant l'attaquant.
* **Jets opposés :** Chaque camp lance ses D6 et ne conserve que **son meilleur dé** (hors règle spéciale).
  * Sporulé : **3D6**.
  * Ferrailleur standard (Pince Hydraulique) : **1D6**.
* **Issue du combat :**
  * *Attaquant > Défenseur :* Défenseur neutralisé.
  * *Défenseur > Attaquant (si Défenseur de face) :* Attaquant neutralisé.
  * *Défenseur $\ge$ Attaquant (si Défenseur attaqué de flanc ou de dos) :* Aucune perte, le Défenseur pivote gratuitement pour faire face à l'attaquant.
  * *Égalité (de face) :* Statu quo.
* **Attaque de sas :** Cible passive. Détruit sur un **6** naturel (automatique avec la **Scie de Brèche**).

### 6.2 Modificateurs d'Équipement & États
* **État de Garde (2 PA) :** Permet de relancer 1 dé en mêlée après avoir vu le jet du Sporulé.
* **Chef d'équipe (`FOREMAN_CUTTER`) :** $+1$ au dé de face et **Parade** grâce au Découpeur Plasma (force l'attaquant à relancer son meilleur dé).
* **Doubles Cisailles (`DUAL_SHEARS`) :** Lance **2D6**, garde le meilleur et ajoute $+1$ (de face).
* **Bélier Pneumatique & Bouclier de Coque (`RAM_SHIELD`) :** $+1$ au dé de face ; réduit de **1 dé** l'attaque d'un Sporulé de face (`2D6` au lieu de `3D6`).

---

## 7. UNITÉS SPÉCIALES

### 7.1 L'Opérateur CEM (`CEM_OPERATOR`)
* **Profil :** Ferrailleur équipé d'un Rivetier Lourd et d'une **Pique CEM** (`+1` de face, et possibilité de dépenser de l'Énergie CEM pour transformer une défaite frontale en victoire).
* **Énergie CEM :** Réserve de **20 points** pour toute la mission (non régénérable).
* **Modules CEM (1 module max par tour Ferrailleur, coût 0 PA) :**
  * *Analyse Tactique (1 Énergie) :* Génère `+1` Point de Commandement.
  * *Barrière CEM (2 Énergie) :* Portée 12 cases (sans LoS). Bloque une case vide (mouvement et LoS) jusqu'à la fin du tour.
  * *Décharge CEM (3 Énergie) :* Portée 6 cases (sans LoS). Cible unique (Sporulé/Écho) neutralisée sur **2+**, OU section entière (chaque cible sur **4+**).

### 7.2 Le Mycète-Mère (`mycelium_mother`)
* **Déploiement :** Remplace un Écho de valeur `3` lors de sa conversion dans les contrats avancés (1 seule fois par contrat).
* **Règles Spéciales :**
  * *Biomasse dense :* Nécessite au moins **2 touches simultanées** lors d'une même action de tir pour être éliminé.
  * *Frappe écrasante :* En mêlée (de face), additionne son **meilleur et son plus mauvais dé** (`[6, 4, 2]` $\rightarrow 6 + 2 = 8$).
  * *Isolation mycélienne :* Immunisé à l'attaque directe de **Décharge CEM**.

---

## 8. EXIGENCES TECHNIQUES & UX

### 8.1 Interface & Ergonomie
* **Gestion du Temps (Sablier) :** Timer visuel et sonore (avec option désactivation en mode décontracté) mis en pause automatiquement pendant les animations, modales et phases de réaction.
* **Visualisation Tactique :** Cônes de vision (LoS), coût PA du chemin prévisualisé (rotations `90°`/`180°`, recul à `2 PA`), indicateurs clairs (`Alerte`, `Garde`, `Enrayé`, `Tir Soutenu`, `Section embrasée`, `Barrière CEM`).
* **Gestion des Interruptions :** Panneau d'interruption tactique fluide durant le tour de la Verdure pour les réactions en PC.

### 8.2 Architecture & Déterminisme
* **Seed PRNG (`Mulberry32`) :** Jets de dés, pioche de PC et pile d'Échos reposent sur le générateur déterministe pur dans `src/game/` (découplé des effets visuels).
* **Brouillard d'information :** Valeurs d'Échos et tirages PC isolés du camp adverse jusqu'à révélation.
* **Contrats & Générateur :** Contrats paramétrables combinés à un générateur procédural d'épaves multi-sections.
