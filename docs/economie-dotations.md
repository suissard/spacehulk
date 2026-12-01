# Dotations d'armes : équipement perdable

Les règles vivent dans [`src/economy/kits.ts`](../src/economy/kits.ts). Le fichier est partagé entre le front et le serveur (bundle `server/pb_hooks/lib/economy.cjs`). Le serveur fait foi.

## Principe

| Élément | Nature | Comment l'obtenir | Peut se perdre ? |
|---|---|---|---|
| **Rôle** (Brèche, Archiviste…) | Licence permanente | Victoires, ou achat dans l'onglet *Rôles* | Non |
| **Dotation d'arme** (Poing Tronçonneur, Hache de Force…) | Consommable | Onglet *Armes* de la boutique | **Oui** |
| Fulgurant, Sergent | Équipement réglementaire | Toujours disponible, illimité | Non |
| Finitions, apparences | Cosmétiques permanents | Onglets *Finitions* et *Apparences*, reliquaires | Non |

- Un spécialiste déployé dans une mission récompensée emporte **une dotation**. Le serveur la **réserve** au lancement (`/missions/start`, champ `kits`).
- En fin de mission (victoire `/missions/complete` ou défaite `/missions/fail`) :
  - la dotation d'un Terminator **survivant** revient au stock ;
  - celle d'un Terminator **tombé** est **perdue**.
- Une mission **abandonnée** ou **relancée** (nouveau `/missions/start`), ou un jeton expiré, perd toutes les dotations engagées. Sans cette règle, on pourrait quitter une partie mal engagée sans rien risquer.
- Le serveur ne rend jamais plus de dotations qu'il n'en a réservé, et au plus une par survivant déclaré.
- Le Lance-Flammes imposé par une mission de Purge est **prêté** : il n'est ni facturé, ni perdu.
- Sans dotation en stock, le Terminator part au Fulgurant. L'éditeur d'escouade et le lancement de mission le signalent.
- L'achat d'une licence de rôle offre 1 dotation de départ.
- Les dotations ne s'appliquent que sur un compte connecté avec serveur joignable. Hors ligne ou en invité, le jeu reste libre : aucune réservation et aucune récompense, conformément à la règle « pas de gain sans serveur ».

## Équilibrage

Gains de référence pour une victoire rejouée (8 éliminations, 1 mort) :

| Palier | Missions | Gain d'une victoire rejouée | Gain d'une première victoire |
|---|---|---|---|
| 1 | 1–3 | 35 ⚜ | ≈ 71 ⚜ |
| 2 | 4–8 | 41 ⚜ | ≈ 86 ⚜ |
| 3 | 9–18 | 50 ⚜ | ≈ 105 ⚜ |

Chaque prix est calé sur le palier où son rôle se débloque :

| Dotation | Rôle débloqué après | Prix |
|---|---|---|
| Lance-Flammes Lourd | 1 mission (ou Tuto IV) | 15 ⚜ |
| Poing Tronçonneur | 2 missions | 15 ⚜ |
| Canon d'Assaut | 3 missions | 20 ⚜ |
| Griffes Éclair | 5 missions | 20 ⚜ |
| Marteau Tonnerre | 7 missions | 25 ⚜ |
| Hache de Force (Archiviste) | 9 missions | 30 ⚜ |

Contraintes vérifiées par `src/economy/__tests__/kits.test.ts` :

- **Perte moyenne** : avec 2 spécialistes et ~25 % de pertes par Terminator, la perte reste **≤ ⅓ d'une victoire rejouée** au palier de déblocage. Les dotations restent ainsi rentables à jouer.
- **Vrai coût** : chaque dotation vaut au moins ⅓ d'une victoire rejouée de palier 1, donc perdre un Terminator se ressent.
- **Déroute totale** : perdre l'escouade la plus chère coûte 110 ⚜, soit environ une première victoire de palier 3. C'est douloureux mais rattrapable.
- **Pas de spirale de ruine** : l'équipement réglementaire est gratuit, donc on peut toujours rejouer pour regagner des Sceaux.

Plafonds : 10 dotations par type en stock, 5 par achat.

### Réglages

Tous les leviers sont dans `src/economy/kits.ts` :
- `KIT_CATALOG` : les prix ;
- `KIT_LIMITS` : stock maximal, quantité par achat, dotations offertes avec une licence.

Après modification, lancer `npm run build:hooks` puis redémarrer PocketBase.
