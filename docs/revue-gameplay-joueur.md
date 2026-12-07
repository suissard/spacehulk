# Revue des fonctionnalités joueur — base de réorganisation

Date : 2026-12-07 · État de `main` à `9290e95`
Objectif : lister tout ce que le joueur peut faire, puis regrouper par **besoin / envie** plutôt que par système technique.

---

## 1. Inventaire actuel (tel que le joueur le voit)

### 1.1 Navigation principale (8 entrées + paramètres)

| Entrée | Route | Ce qu'on y fait |
| :--- | :--- | :--- |
| Accueil | `/` | Reprendre la partie en cours · « Prochain contrat » + **JOUER** · 4 compteurs (Formation, Équipements, Contrats remplis, Crédits) · frise de déblocage compacte · 6 tuiles vers les sections |
| Briefing | `/camp` | 4 modules de formation (tutoriel), aperçu des rôles déblocables et des individus |
| Contrats | `/missions` | Onglet **Briefing I–IV** (doublon du précédent) / onglet **Aléatoires** : prochaine mission, liste déroulante, saisie d'un n°, raccourcis #1/#5/#20/#50, grille paginée · fiche du contrat (objectif, échos, tours max, description) · équipe déployée avec armes « prêtées » · record & prime · **durée du tour** (minuteur) |
| Comptoir | `/boutique` | Armures · Armes (= dotations consommables) · Finitions (cosmétiques d'arme) · Consortiums (livrées) · **Conteneur scellé** (tirage aléatoire cosmétique, 90 ¤) |
| Équipe | `/escouade` | Bandeaux de statut · choix du Ferrailleur · individus et affinités · **vivier de recrues** (« Renouveler le vivier », comparaison) · niveau vétéran · armurerie châssis/armures · armurerie armes/rôles · livrée et noms |
| Encyclopédie | `/encyclopedie` | Armes, armures, hôtes de la Verdure (fiches détaillées) |
| Chronologie | `/chronologie` | Frise complète des 65 déblocages au fil des contrats |
| Manuel | `/codex` | Règles (PA, probabilités), bestiaire, châssis, raccourcis clavier |
| Paramètres | `/parametres` | Mode épuré, audio, PWA/mise à jour, compte et synchro cloud |

Toutes ces pages existent aussi en **modale par-dessus la partie** (`/jeu/...`), plus le **Journal** (log complet des dés).

### 1.2 En mission

**Actions d'un Ferrailleur (≈ 20)** : avancer / diagonale / reculer / échelle / déplacement vers une case · pivot 90° G/D · ouvrir-fermer un sas · souder · enfoncer · tirer sur un sas · tirer · tir & avance · chalumeau · assaut (mêlée) · alerte · garde · désenrayer · recharger · batterie (énergie) · CEM (analyse, barrière, décharge) · passer la balise · ramasser du butin · dépenser un PC (relancer un dé).

**Outils de partie** : annuler (U / Ctrl+Z) · fin du tour · passer la phase Sporulée · pauses de réaction on/off · portées ennemies [V] · localisateur d'unités · fiche unité au tap · prévisualisation d100 · jauge de bruit · série de kills · minuteur · consigne de tutoriel · journal · abandonner / recommencer · accès aux modales méta (Comptoir, Équipe, Manuel…).

**Objectifs** : purger une salle, atteindre une zone, nombre de kills, récupérer la boîte noire, survivre N tours, limite de tours. **Défaites** : escouade anéantie, opérateur thermique perdu.

**Fin de partie** : bilan, prime détaillée, modale de déblocage, module de formation suivant.

### 1.3 Progression (en grande partie invisible)

- Déblocage des rôles au nombre de contrats remplis.
- Crédits ¤ (primes + butin ramené par les survivants).
- Données de combat → niveau vétéran → bonus des futures recrues (affiché **seulement** dans Équipe).
- Records par contrat (affichés **seulement** dans la fiche d'un contrat).

---

## 2. Besoins et envies du joueur

| # | Besoin / envie | Fréquence | Où c'est aujourd'hui |
| :--- | :--- | :--- | :--- |
| B1 | **Jouer tout de suite** | à chaque session | Accueil (bien) · Contrats (trop d'options) |
| B2 | **Préparer l'escouade** pour le contrat qui vient | avant chaque contrat | éclaté entre Contrats (équipe, prêts, minuteur), Équipe (assignation) et Comptoir (achat) |
| B3 | **Sentir qu'on progresse** / savoir ce qui arrive | après chaque contrat | Accueil (compteurs), Chronologie, Équipe (vétérans), fiche contrat (records) |
| B4 | **Personnaliser** (noms, livrées, finitions) | occasionnel | partagé entre Équipe (livrées, noms) et Comptoir (finitions, consortiums, conteneur) |
| B5 | **Apprendre / comprendre** une règle | début, puis ponctuel | Briefing, onglet Briefing de Contrats, Manuel, Encyclopédie (bestiaire en double avec le Manuel) |
| B6 | **Maîtriser la mission** (lisibilité, rapidité d'action) | en continu | HUD + contrôles mobiles |
| B7 | **Régler l'application** | rare | Paramètres, au même rang que Contrats sur l'accueil |

---

## 3. Frictions constatées

1. **Le tutoriel est à deux endroits** (page Briefing et onglet de Contrats), sous quatre noms : Briefing, Formation, Chantier d'instruction, `camp`.
2. **Préparer un contrat oblige à visiter trois pages.** On achète une dotation au Comptoir, on l'assigne dans Équipe, on la vérifie dans Contrats (avec la mention « Prêt »), et le minuteur se règle encore dans Contrats.
3. **Le Comptoir mélange du fonctionnel et du cosmétique.** Armures et dotations (qui changent la partie) côtoient finitions et livrées (pure apparence). Les livrées gratuites et les noms sont, eux, dans Équipe.
4. **Les noms des onglets du Comptoir ne correspondent pas à leur contenu** : l'onglet « Armes » a pour id `dotations`, et « Finitions » a pour id `armes`.
5. **Choisir un contrat aléatoire est surdimensionné** : cinq manières de choisir un numéro (prochaine, liste, saisie, raccourcis, grille paginée). Le joueur veut « le suivant » ou « rejouer celui-là pour le record ou la prime ».
6. **La progression est éparpillée.** Vétérans, records, chronologie et crédits vivent sur quatre écrans différents, et le bilan de fin de partie ne montre pas les données de combat gagnées.
7. **La consultation est en double.** Le Manuel contient un bestiaire et des châssis, l'Encyclopédie aussi.
8. **Les Paramètres ont le même poids que Contrats** sur l'accueil.
9. **En mission, ≈ 20 actions** dont certaines rares (souder, enfoncer, tirer sur un sas, passer la balise, PC) se disputent l'espace avec les fréquentes (bouger, tirer, alerte, fin du tour).

---

## 4. Proposition de réorganisation (par besoin)

### 4.1 Navigation cible : 4 destinations + paramètres en icône

| Destination | Besoins | Contenu |
| :--- | :--- | :--- |
| **▶ Opérations** (= Accueil) | B1, B3 léger | Reprendre · Prochain contrat + JOUER · *Rejouer un contrat* (liste simple des contrats remplis avec record et prime, au lieu du sélecteur multi-mode) · Formation tant qu'elle n'est pas terminée, puis rangée dans Archives |
| **⚒ Escouade** | B2 | Roster et recrues · équipement (armes + armures) **avec achat sur place** des dotations et armures manquantes · vétérans · contrôle « prêt à déployer » pour le prochain contrat · bouton Déployer |
| **🎨 Atelier** | B4 | Livrées gratuites, consortiums, finitions, noms, conteneur scellé : tout ce qui est apparence, à un seul endroit |
| **📚 Archives** | B5, B3 | Onglets : Formation (rejouer les modules) · Manuel (règles + raccourcis) · Encyclopédie (armes, armures, bestiaire : source unique) · Chronologie · Carrière (records, vétérans, statistiques) |
| ⚙ (icône d'en-tête) | B7 | Paramètres, plus le minuteur de tour comme préférence par défaut |

La page **Comptoir** disparaît en tant que destination : le fonctionnel va dans Escouade, le cosmétique dans Atelier. Le badge « achetable » suit l'objet là où il est utile.

### 4.2 Parcours type après réorganisation

```
Opérations ──▶ [JOUER] ─────────────────────────────▶ Mission
     │                                                  │
     └─▶ Escouade (préparer + acheter + déployer) ──────┘
                                                        ▼
                                    Bilan : prime, butin, données de combat,
                                    niveau vétéran, déblocages ──▶ Opérations
```

### 4.3 Dévoilement progressif (nouveau joueur)

- Avant la formation I terminée : seul **Opérations** (Formation I) est proposé.
- Après la formation IV : apparition d'**Escouade**.
- Premier contrat payé : apparition de l'achat dans Escouade et de l'**Atelier**.
- **Archives** est toujours accessible (c'est de la consultation).

### 4.4 En mission : hiérarchiser les actions

- **Toujours visibles** : se déplacer et pivoter, action principale de l'arme (tir, chalumeau ou assaut), Alerte, Fin du tour, Annuler.
- **Contextuelles**, affichées seulement si elles sont possibles : sas (ouvrir, souder, enfoncer, tirer), recharger, désenrayer, ramasser du butin, passer la balise, CEM.
- **Menu secondaire** : Garde, PC, portées [V], pauses de réaction, journal.

`actions.ts` fournit déjà une source unique des conditions (`checkSalvagerAction`), ce qui rend le masquage contextuel peu coûteux.

### 4.5 Unifier le vocabulaire

| Concept | Terme unique proposé | À retirer |
| :--- | :--- | :--- |
| Tutoriel | **Formation** | Briefing, Chantier d'instruction, camp |
| Groupe de joueurs | **Escouade** | Équipe, Équipage, Atelier d'équipage |
| Partie | **Contrat** | Mission, Secteur, Épave (gardé pour le décor) |
| Équipement acheté par contrat | **Dotation** | « Armes » dans le Comptoir |
| Apparence | **Atelier** | Finitions/Consortiums/Livrées éparpillés |

---

## 5. Décisions à prendre

1. ~~**Comptoir** : le scinder ou garder une page d'achat unique ?~~ **Décidé le 2026-12-07 : scindé.** Les armures et dotations s'achètent dans la section *Ravitaillement* d'Escouade ; finitions, consortiums et conteneur scellé sont dans **Atelier** (`/atelier`, l'ancien `/boutique` y redirige). Les livrées par membre restent pour l'instant dans Escouade.
2. ~~**Choix d'un contrat**~~ **Fait (2026-12-07).** La liste déroulante et les raccourcis #1/#5/#20/#50 sont retirés. Il reste « Prochaine mission », la grille paginée et un champ « Mission n° » pour les joueurs avancés.
3. **Dévoilement progressif** de la navigation : oui / non ?
4. **Conteneur scellé** (tirage aléatoire) : à garder dans un jeu qui se veut « zéro pay-to-win » ? Il ne coûte que des Crédits gagnés en jeu, mais reste une mécanique de loot box.
5. ~~**Bilan de fin de partie**~~ **Fait.** Le bilan affiche déjà les données de combat et la montée de niveau vétéran (le constat du §3.6 était inexact). Il affiche aussi, désormais, les ressources ajoutées au stock.

---

## 6. Suivi des chantiers (2026-12-07)

### Livré

| Chantier | Où | Détail |
| :--- | :--- | :--- |
| Comptoir scindé | `SquadSupplySection`, `WorkshopPage` | Ravitaillement (dotations et armures) dans Escouade ; Atelier réservé à l'apparence ; `/boutique` redirige vers `/atelier`. |
| **Tout acheter** | `MissingSuppliesBanner`, `computeMissingSupplies` (`economy/deployment.ts`) | Bandeau en haut d'Escouade : liste ce qui serait rétrogradé au déploiement et l'achète en un geste, sans ouvrir le Ravitaillement. Prêts de contrat déduits. |
| **Modèles d'équipement** | `game/squadPresets.ts`, `SquadPresetsPanel` | 8 modèles nommés au maximum (armes et armures par emplacement). Un nom existant remplace le modèle. À l'application, la composition est ajustée aux déblocages et au contrat ciblé. |
| **Énergie illimitée** | `ENERGY_SETTINGS` (`game/d100/energy.ts`) | La batterie dorsale ne se vide plus (par tour, sous les coups, en mêlée). L'action « Batterie » et la jauge de la fiche d'unité sont masquées. La mécanique reste intacte : `unlimited: false` la réactive, et ses tests tournent dans ce mode. Les modules CEM de l'opérateur (jauge distincte) ne changent pas. |
| **Ressources à 4 raretés** | `game/resources.ts` | Basique 60 %, Rare 27 %, Épique 10 %, Légendaire 3 %. Chaque objet de butin reçoit une rareté via un tirage séparé, donc la nature et la position du butin ne changent pas. Un halo de couleur sur la carte signale la rareté. Le stock est durable (nature × rareté) : il s'affiche sur l'accueil et le bilan liste les gains. Pas encore d'usage, et les Crédits d'extraction sont inchangés. |
| Vocabulaire | navigation, accueil, Contrats, Manuel | « Briefing » et « Chantier d'instruction » deviennent **Formation** ; « Équipe » et « Atelier d'équipe » deviennent **Escouade**. |

### Limites connues

- **Ressources et modèles : stockés seulement sur l'appareil.** Ils ne sont pas encore synchronisés avec le compte, et sont gardés à la déconnexion (clés d'appareil dans `syncMerge.ts`). Quand les ressources auront un usage, il faudra les passer côté serveur (collection PocketBase, comme les vétérans), sinon elles seront falsifiables.
- **« Tout acheter » non testé dans le navigateur.** Il n'apparaît qu'avec l'économie serveur active, c'est-à-dire avec un compte connecté. Le calcul est couvert par des tests unitaires.

### Livré ensuite (2026-12-07, deuxième passe)

| Chantier | Où | Détail |
| :--- | :--- | :--- |
| Formation : un seul point d'entrée | `MissionsPage` | L'onglet Formation de Contrats est supprimé ; tant que la formation n'est pas finie, un rappel « Continuer la formation → » pointe vers la page Formation, qui lance chaque module. |
| Minuteur de tour | `TurnTimerSetting`, Paramètres › Rythme des contrats | Le réglage quitte Contrats, qui n'affiche plus qu'un rappel avec un lien vers Paramètres. |
| **Archives** | `ArchivesTabs`, `CareerPage` (`/archives`, `/jeu/archives`) | Une seule entrée de menu « Archives » avec quatre onglets : **Carrière** (synthèse, vétérans, ressources par nature × rareté, records des contrats), Manuel, Encyclopédie, Chronologie. L'entrée de menu reste active sur les quatre pages ; le fil d'Ariane devient Accueil › Archives › …. Les anciennes URL fonctionnent toujours. |
| **Dévoilement progressif** | `domain/navUnlocks.ts`, `useNavUnlocks` | Nouveau joueur : Accueil, Formation, Contrats, Archives. **Escouade** apparaît après un module de Formation ou un contrat ; **Atelier** après un premier contrat, des Crédits ou un achat. Sur l'accueil, les tuiles verrouillées restent visibles avec la condition de déblocage. Les pages restent accessibles par URL. Les tuiles Paramètres et Manuel de l'accueil sont remplacées par Archives (Paramètres reste dans l'en-tête). |
| Livrées par membre | `WorkshopLiveryPanel` dans l'Atelier | Choix du Ferrailleur, puis consortium ou finition, appliqué immédiatement (ou à toute l'escouade). L'Escouade n'affiche plus que la livrée courante et un lien « Changer dans l'Atelier → ». Les noms restent dans l'Escouade. |
| Actions en mission | — | Audit : `getVisibleControlIds` n'affiche déjà que les actions possibles. Seule la Batterie posait problème, et elle est masquée. Rien d'autre à changer. |

### Points d'attention

- Depuis l'Escouade, « Changer dans l'Atelier → » quitte la page : une composition non validée avec « Appliquer l'équipe » est perdue, comme pour tout autre lien de la page.
- `simulation.test.ts` échoue parfois lors d'une exécution complète (lenteur sous charge) ; il passe seul et lors de reprises complètes. Ce n'est pas lié à ces chantiers.

### Reste à faire

- Conteneur scellé : décision produit toujours ouverte.
- Ressources et modèles : à synchroniser côté serveur le jour où les ressources auront un usage.
