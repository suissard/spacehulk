# IA Genestealer : comportements stratégiques

Ce document liste les comportements qu'une IA Genestealer peut développer, en précisant
ceux qui sont déjà en place (`src/game/ai.ts` pour l'exécution pas à pas,
`src/game/aiPlanning.ts` pour la planification) et ceux qui restent des pistes.

## Fonctionnement actuel

À chaque pas, l'unité active replanifie (elle réagit donc aux portes ouvertes, aux
enrayages et aux pertes) :

1. **Champ de distance** : coût en PA jusqu'au Terminator le plus proche, porte fermée
   comprise (+1 PA). Les figurines sont ignorées : un couloir encombré ne fait plus
   « perdre » la cible, ce qui laissait l'ancienne IA immobile (`bfsPath` vers le Marine
   le plus proche à vol d'oiseau, bloqué par les autres figurines).
2. **Portée d'activation** : toutes les cases atteignables avec les PA restants, avec
   pour chacune le chemin qui encaisse le moins de tirs d'Alerte.
3. **Évaluation** de chaque destination (poids dans `AI_WEIGHTS`) :
   - attaque de flanc ou de dos sur un Terminator sans Garde : **1000** (mise à mort automatique) ;
   - attaque frontale (ou sur un Terminator en Garde) : **300**, +20 par attaque supplémentaire possible ;
   - approche : −12 par PA de distance restant ;
   - −30 par tir d'Alerte encaissé sur le trajet (−6 en mode assaut) ;
   - −18 par Terminator qui voit la case d'arrivée (−4 en mode assaut) ;
   - +20 d'embuscade si la case est hors de vue et à portée de charge au tour suivant.

## Comportements

| # | Comportement | Description | Statut |
|---|---|---|---|
| 1 | **Avancée garantie** | Tout Blip ou Genestealer qui peut se rapprocher le fait, même si le chemin direct est bloqué par un allié (contournement ou report). | ✅ |
| 2 | **Gestion des bouchons** | Les unités sont activées de la plus proche à la plus éloignée des Terminators. Une unité bloquée est renvoyée une fois en fin de file. | ✅ |
| 3 | **Attaque de flanc / de dos** | Le Genestealer contourne pour frapper hors de l'arc frontal (mort instantanée sauf Garde). | ✅ |
| 4 | **Ouverture de porte pour frapper** | Une porte fermée entre le Genestealer et sa cible est ouverte (1 PA), puis l'attaque suit. | ✅ |
| 5 | **Esquive de l'Alerte** | Le trajet choisi traverse le moins possible les couloirs couverts par un Terminator en Alerte (non enrayé). | ✅ |
| 6 | **Embuscade derrière un angle** | Faute d'attaque possible, l'unité s'arrête hors de vue, à portée de charge au tour suivant (« attendre dans un coin »). | ✅ |
| 7 | **Blip tapi** | Un Blip n'entre jamais dans une ligne de vue. Au lieu de se révéler à 0 PA (et de se faire abattre), il reste caché au plus près. | ✅ |
| 8 | **Révélation opportuniste** | Un Blip se révèle volontairement (6 PA) dès qu'une attaque est possible ce tour-ci. | ✅ |
| 9 | **Patience limitée / mode assaut** | Après 2 tours sans bouger (`AI_PATIENCE_TURNS`), l'unité accepte de traverser les lignes de tir. Évite qu'une simple Alerte bloque la partie indéfiniment. Le compteur passe du Blip aux Genestealers révélés. | ✅ |
| 10 | **Approche dans le dos** | Un Blip peut se glisser dans l'angle mort d'un Terminator puis se révéler au tour suivant pour une attaque de dos (conséquence de 6, 7 et 8). | ✅ (émergent) |
| 11 | **Vague coordonnée** | Attendre d'être N unités hors de vue avant de charger ensemble, pour saturer l'Alerte (un tir par pas et par Terminator, enrayage sur double). | 💡 piste |
| 12 | **Appât / leurre** | Envoyer un Blip de petite taille (1) attirer les tirs pendant que les autres contournent. Nécessite que l'IA lise la taille de ses Blips. | 💡 piste |
| 13 | **Ciblage prioritaire** | Viser d'abord le Lance-Flammes, le porteur du chat ou le Marine qui progresse vers l'objectif (selon `mission.winType`). | 💡 piste |
| 14 | **Exploiter l'enrayage** | Charger juste après l'enrayage d'un Terminator en Alerte (déjà partiel : un Terminator enrayé n'est plus compté comme menace). | 🟡 partiel |
| 15 | **Défense de l'objectif** | Missions PURGE_ROOM / CAT_RETRIEVAL : garder des unités en embuscade près de la salle ou du chat plutôt que de foncer. | 💡 piste |
| 16 | **Refermer / exploiter les portes** | Laisser une porte fermée entre soi et une Alerte (elle bloque la ligne de vue) et ne l'ouvrir qu'au moment de frapper. | 🟡 partiel (les portes ne sont ouvertes que si elles sont sur le meilleur chemin) |
| 17 | **Saturation des entrées** | Choisir les entrées de renfort les plus proches des Terminators, ou les plus éloignées de leurs lignes de vue, plutôt qu'au hasard. | 💡 piste |
| 18 | **Profils de difficulté** | Faire varier les poids (`AI_WEIGHTS`, patience) selon `mission.balance.tier` : IA prudente en début de campagne, coordonnée ensuite. | 💡 piste |

## Apparition des Genestealers (révélation d'un Blip)

- Le premier Genestealer apparaît **sur la case du Blip**.
- Les suivants apparaissent **en colonne derrière lui**, à l'opposé de son orientation
  (direction de son dernier pas ; à défaut, direction des Terminators).
- Si une case arrière est un mur, en flammes, occupée ou derrière une porte fermée, les
  Genestealers restants **ne peuvent pas apparaître** (un message le signale au journal).
- Les Genestealers révélés regardent dans la direction du Blip.
