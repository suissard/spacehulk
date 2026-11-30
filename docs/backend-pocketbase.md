# Backend joueurs — PocketBase

Ce document fixe l'architecture de stockage des données joueurs et les règles de sécurité de l'économie (Sceaux de Pureté ⚜, boutique, boosters).

---

## 1. Principes tranchés

1. **Jouer est toujours libre.** Aucune fonctionnalité de jeu (missions, escouade, peinture, codex) ne dépend du réseau. Hors ligne, le jeu tourne exactement comme aujourd'hui.
2. **Aucune récompense sans serveur.** Une mission ne rapporte des ⚜ que si son démarrage **et** sa fin ont été validés par le serveur. Hors ligne : on joue, on ne gagne rien.
3. **Le serveur fait foi pour l'économie.** Solde, inventaire, boosters et journal des transactions n'existent de façon autoritaire que dans PocketBase. Le `localStorage` n'en garde qu'un cache d'affichage.
4. **Le client n'écrit jamais l'économie.** Aucun `create`/`update` client sur `wallets`, `inventory`, `ledger`, `mission_runs`. Tout passe par des routes `pb_hooks` transactionnelles.
5. **Le client ne fournit jamais un prix, un gain ou un tirage.** Il envoie une intention (`itemId`, `missionId`, `boosterId`), le serveur calcule.

---

## 2. Collections

| Collection | Champs principaux | Règles API |
|---|---|---|
| `users` | auth (email/mot de passe, OAuth2 optionnel) | standard PocketBase |
| `wallets` | `user` (unique), `balance`, `totalEarned` | list/view : `@request.auth.id = user` · create/update/delete : verrouillé |
| `inventory` | `user`, `itemId`, `source` (`purchase` \| `booster` \| `progression`) · index unique (`user`, `itemId`) | list/view : propriétaire · écriture : verrouillée |
| `ledger` | `user`, `delta`, `balanceAfter`, `reason`, `refId`, `idempotencyKey` (unique) | list/view : propriétaire · écriture : verrouillée (ajout seul via hooks) |
| `mission_runs` | `user`, `missionId`, `token` (unique), `startedAt`, `completedAt`, `reward`, `firstClear` | view : propriétaire · écriture : verrouillée |
| `progression` | `user`, `data` (JSON versionné) | propriétaire en lecture/écriture |
| `squad_loadout` | `user`, `data` | propriétaire en lecture/écriture |
| `paint` | `user`, `data` | propriétaire en lecture/écriture |

« Verrouillé » = règle laissée vide (`null`) : seuls les superusers et les hooks serveur peuvent écrire.

`progression`, `squad_loadout` et `paint` sont des données de confort : un joueur qui les trafique ne se fait tort qu'à lui-même. **Mais** les prérequis d'achat ne doivent pas s'appuyer sur `progression` écrite par le client : le nombre de niveaux terminés utilisé par `/shop/buy` est dérivé de `mission_runs` (validé serveur).

---

## 3. Routes personnalisées (`pb_hooks/*.pb.js`)

Toutes exigent `@request.auth`, sont exécutées dans `$app.runInTransaction` et passent par le rate limiter intégré.

### `POST /api/missions/start` — `{ missionId }`
- Vérifie que la mission existe dans le catalogue serveur (et qu'elle est débloquée).
- Crée un `mission_runs` avec `token` aléatoire et `startedAt` serveur. Renvoie `{ token }`.
- Si l'appel échoue (hors ligne), la partie se lance quand même, simplement **sans token** → pas de récompense possible.

### `POST /api/missions/complete` — `{ token, outcome: { victory, kills, marinesAlive, squadTotal } }`
- Refuse si token inconnu, déjà consommé, appartenant à un autre joueur ou expiré (validité : 3 h, pour tolérer une coupure courte en fin de mission).
- Refuse si durée `now - startedAt` < durée minimale plausible de la mission.
- **Recalcule** la récompense avec le barème serveur, en bornant les valeurs du client (`kills` ≤ max de la mission, `marinesAlive` ≤ `squadTotal` ≤ taille d'escouade).
- `firstClear` déterminé par le serveur (premier `mission_runs` victorieux pour ce `missionId`).
- Plafond : N missions récompensées par heure et par joueur.
- Crédite `wallets`, écrit `ledger`, renvoie `{ reward, balance }`.

### `POST /api/shop/buy` — `{ itemId, idempotencyKey }`
- Prix et prérequis lus dans le catalogue serveur.
- Vérifie : objet connu, pas déjà possédé, prérequis remplis, solde suffisant.
- Débite, ajoute à `inventory`, écrit `ledger`. Une `idempotencyKey` déjà vue renvoie le résultat précédent sans redébiter.

### `POST /api/boosters/open` — `{ boosterId, idempotencyKey }`
- Même schéma que l'achat ; **tirage aléatoire côté serveur** à partir des tables de drop serveur.
- Gestion des doublons (conversion en ⚜ ou autre règle) décidée côté serveur.
- Renvoie uniquement le résultat du tirage.

---

## 4. Catalogue partagé

Prix, prérequis, barème de récompenses et tables de drop doivent être identiques côté front et serveur. Le runtime JS de PocketBase (goja) n'importe pas le TypeScript du projet :
- extraire les données pures de `src/game/shop.ts` (catalogue, barème) vers un module sans dépendance ;
- générer au build un `pb_hooks/catalog.json` lu par les hooks, et importé tel quel par le front ;
- un test Vitest vérifie que le JSON généré correspond au catalogue TS.

---

## 5. Comportement client

| Situation | Jeu | Récompenses | Boutique / boosters |
|---|---|---|---|
| Connecté, serveur joignable | libre | oui (via token) | oui |
| Connecté, serveur injoignable | libre | non (mission lancée sans token) | lecture du cache, boutons désactivés |
| Non connecté (invité) | libre | non | lecture seule, invitation à créer un compte |

- Les objets possédés sont mis en cache localement pour que les apparences/armes achetées restent utilisables hors ligne.
- L'écran de fin de mission indique clairement « Mission non récompensée — hors connexion » quand il n'y a pas de token.
- Le solde affiché hors ligne est le dernier connu, marqué comme tel.

### Migration des données locales existantes
`progression`, `squad_loadout` et `paint` sont importés tels quels à la première connexion. L'ancienne économie locale (`spacehulk_economy_v1`) n'est **pas** importée telle quelle : import unique plafonné (montant à fixer) ou remise à zéro, à trancher.

---

## 6. Mise en route (phase 1)

```bash
./server/pocketbase.sh superuser upsert admin@example.com 'motdepasse'   # 1er lancement
./server/pocketbase.sh                                                   # http://127.0.0.1:8091
cp .env.example .env.local && npm run dev
```

- Le script télécharge le binaire PocketBase (version figée, somme SHA-256 vérifiée) dans `server/bin/` ; les données vivent dans `server/pb_data/` (ignorés par git).
- Migrations : `server/pb_migrations/`, appliquées automatiquement au démarrage.
- Sans `VITE_PB_URL`, le front n'affiche aucune option de compte et reste 100 % local.
- Synchro front : `src/net/` (client, I/O, fusion pure testée) et `src/hooks/useCloudSync.ts`, branché dans `GameProvider`. La section « Compte & sauvegarde en ligne » est dans Paramètres.
- Résolution des conflits : progression fusionnée sans perte ; escouade et peinture en dernière écriture gagnante ; données locales d'un autre compte écrasées par le serveur, sans fusion.

---

## 7. Phasage

1. **Infra + confort** : binaire PocketBase, auth, collections `progression`/`squad_loadout`/`paint`, couche `storage` front (cache local + sync serveur).
2. **Économie** : `wallets`, `inventory`, `ledger`, catalogue partagé, `/api/shop/buy`. La boutique passe en mode serveur.
3. **Récompenses** : `mission_runs`, `/api/missions/start` + `/complete`, plafonds et rate limits.
4. **Boosters** : tables de drop serveur, `/api/boosters/open`.
5. **Optionnel** : rejouer les parties côté serveur (replay déterministe) si un classement ou de l'argent réel arrive.
