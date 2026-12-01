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

Toutes les routes sont sous `/api/economy/` (`server/pb_hooks/economy.pb.js`), exigent un compte `users`, s'exécutent dans `runInTransaction` (écritures sérialisées par SQLite) et passent par le rate limiter (20 req / 10 s connecté, 5 invité). Les constantes sont dans `ECONOMY_LIMITS` (`src/economy/rules.ts`).

| Route | Corps | Effet |
|---|---|---|
| `GET /state` | — | solde, total gagné, inventaire, missions validées, import effectué, stock de dotations `kits` |
| `POST /missions/start` | `{ missionKey, kits }` | vérifie et **réserve** les dotations engagées (sinon `rewardable: false`, `code: KITS_MISSING`) ; abandonne les jetons `active` du joueur, dont les dotations sont perdues (jamais les victoires `pending`) ; renvoie un jeton à usage unique, ou `rewardable: false` + raison |
| `POST /missions/complete` | `{ token, outcome }` | vérifie jeton (propriétaire, actif, < 3 h), durée minimale par type de mission (10 s tuto court / 20 s tuto combat / 45 s classique / 35–75 s procédural ; renvoi non destructif `422 RUN_TOO_FAST` si trop rapide), plafond 12 victoires récompensées / h (renvoi non destructif `429 HOURLY_LIMIT`) ; écrête les stats aux bornes plausibles de la mission ; crédite ; rend les dotations des survivants (`outcome.survivingKits`), les autres sont perdues |
| `POST /missions/fail` | `{ token, outcome }` | défaite : clôt le jeton (`abandoned`) sans récompense, rend les dotations des survivants |
| `POST /kits/buy` | `{ loadoutId, quantity, idempotencyKey }` | dotations d'armes consommables : rôle débloqué requis, 1–5 par achat, stock ≤ 10 ; idempotent (voir [economie-dotations.md](economie-dotations.md)) |
| `POST /shop/buy` | `{ itemId, idempotencyKey }` | prix et prérequis serveur (missions **validées par le serveur**) ; débit + inventaire + journal ; rejouer la même clé ne redébite pas |
| `POST /boosters/open` | `{ boosterId, idempotencyKey }` | tirage cryptographique côté serveur ; doublon remboursé à 50 % du prix de l'objet |
| `POST /legacy-import` | `{ economy }` | **désactivé par défaut** ; activable uniquement côté serveur (`LEGACY_IMPORT_ENABLED=1` + `LEGACY_IMPORT_UNTIL`), import unique plafonné à 500 ⚜, rôles (`role:*`) exclus, prérequis de mission appliqués |

Garde-fous complémentaires :
- Une mission procédurale n'est récompensable que jusqu'au secteur `max(10, plus haut validé + 5)` : impossible d'enchaîner des « premières victoires » sur des secteurs lointains.
- Un seul jeton actif par joueur : démarrer une mission invalide la précédente (pas de victoires parallèles).
- Bonus bornés par mission (`missionOutcomeBounds`) : `kills` écrêté au nombre d'ennemis plausible de la mission (ex. 0 pour Tuto I, 15 pour Mission II, 22–46 selon le palier procédural, bonus plafonné à 30 ⚜), `marinesAlive <= squadTotal <= taille d'escouade <= 5`, `turns` écrêté (sans rejeter la victoire).
- Refus non destructifs : une victoire trop rapide (`422`, `code: "RUN_TOO_FAST"`) ou au-delà du plafond horaire (`429`, `code: "HOURLY_LIMIT"`) renvoie `retryable: true` et `retryAfterMs`. Le run passe `status = 'pending'` avec son `outcome` **figé** (les tentatives suivantes ne peuvent plus le modifier). `/missions/start` n'abandonne que les runs `active` : enchaîner la mission suivante ne perd pas la victoire. Le client met la victoire en file (`pendingCompletions`) et **programme sa revalidation** après `retryAfterMs` (+ 750 ms), sans attendre un retour d'onglet. Les runs `pending` expirent au bout de 3 h (`410`) et sont purgés après 30 jours.

---

## 4. Règles partagées

`src/economy/rules.ts` regroupe barème, catalogue, prérequis, reliquaires et import. Il est importé par le front **et** bundlé par esbuild en CommonJS dans `server/pb_hooks/lib/economy.cjs` (`npm run build:hooks`, lancé par `npm run build`). Un test Vitest échoue si le bundle commité n'est plus à jour. `server/pb_hooks/lib/server.cjs` contient les helpers d'accès aux données côté serveur.

Reliquaire du Chapitre (90 ⚜) : finitions d'armes et livrées uniquement, probabilité inversement proportionnelle au prix (taux affichés après ouverture).

---

## 5. Comportement client

| Mode (`economyMode`) | Jeu | Récompenses | Boutique / reliquaires |
|---|---|---|---|
| `online` : connecté, serveur joignable | libre | oui, validées serveur | oui |
| `offline` : connecté, serveur injoignable | libre | non (mission lancée sans jeton) ; une victoire dont seul l'envoi final échoue est renvoyée au retour du réseau (jeton < 3 h) | solde en cache, achats désactivés |
| `guest` : non connecté | libre | non | lecture seule, invitation à se connecter |
| `local` : aucun `VITE_PB_URL` | libre | ancienne économie locale (mode développement, non sécurisé) | locale |

- Inventaire et solde serveur sont mis en cache localement : les apparences achetées restent utilisables hors ligne.
- L'écran de fin de mission affiche la raison d'une victoire non récompensée.
- Code : `src/net/economyApi.ts`, `src/hooks/useServerEconomy.ts` (branché dans `GameProvider`), `src/components/BoosterPanel.tsx`.

### Migration des données locales existantes (`POST /api/economy/legacy-import`)
`progression`, `squad_loadout` et `paint` sont synchronisés à la première connexion. L'import de l'ancienne économie locale (`spacehulk_economy_v1`) est **désactivé par défaut** côté serveur.

Pour ouvrir temporairement la migration d'anciens joueurs, définir les deux variables d'environnement côté processus PocketBase (jamais exposées au client) :
- `LEGACY_IMPORT_ENABLED=1` (ou `true`) : active la route ;
- `LEGACY_IMPORT_UNTIL=2026-12-31` (ou horodatage ISO-8601 complet) : date limite obligatoire après laquelle la route refuse systématiquement, même si `LEGACY_IMPORT_ENABLED=1`.

Règles d'import :
- Plafond strict : **500 ⚜** (cosmétiques les moins chers d'abord, puis solde dans la marge restante).
- Les rôles (`role:*`) sont **toujours exclus**.
- Seuls les objets dont les prérequis sont satisfaits d'après les missions validées par le serveur (mêmes règles que `/shop/buy`) et non déjà possédés sont importés.

Codes d'erreur explicites renvoyés par `POST /api/economy/legacy-import` (`{ code, message }`) :

| HTTP | Code | Raison |
|---|---|---|
| `403` | `LEGACY_IMPORT_DISABLED` | `LEGACY_IMPORT_ENABLED` non activé (état par défaut) |
| `403` | `LEGACY_IMPORT_UNTIL_INVALID` | `LEGACY_IMPORT_UNTIL` absente ou format ISO-8601 invalide |
| `410` | `LEGACY_IMPORT_EXPIRED` | Date limite `LEGACY_IMPORT_UNTIL` dépassée |
| `409` | `LEGACY_ALREADY_IMPORTED` | Compte ayant déjà effectué son import unique |

---

## 6. Mise en route

```bash
./server/pocketbase.sh superuser upsert admin@example.com 'motdepasse'   # 1er lancement
./server/pocketbase.sh                                                   # http://127.0.0.1:8091
cp .env.example .env.local && npm run dev
```

- Le script télécharge le binaire PocketBase (version figée, somme SHA-256 vérifiée) dans `server/bin/` ; les données vivent dans `server/pb_data/` (ignorés par git).
- Migrations : `server/pb_migrations/`, appliquées automatiquement au démarrage.
- Tests d'intégration de la sécurité de l'économie (serveur lancé) : `python3 -I server/tests/economy_api_test.py`.
- Sans `VITE_PB_URL`, le front n'affiche aucune option de compte et reste 100 % local.
- Synchro front : `src/net/` (client, I/O, fusion pure testée) et `src/hooks/useCloudSync.ts`, branché dans `GameProvider`. La section « Compte & sauvegarde en ligne » est dans Paramètres.
- Résolution des conflits : progression fusionnée sans perte ; escouade et peinture en dernière écriture gagnante ; données locales d'un autre compte réinitialisées par défaut (si aucun document distant) ou remplacées par le serveur, sans fusion ni envoi.
- Déconnexion (`logout`) : purge les clés locales liées à la session (`spacehulk_progression_v1`, `spacehulk_squad_loadout_v1`, `spacehulk.paint.v1`, `spacehulk_economy_server_v1`, `spacehulk_mission_run_v1`, `spacehulk_save_v2`, `spacehulk_sync_meta_v1`) et réinitialise l'état en mémoire, tout en conservant les préférences locales de l'appareil (vitesse IA, sablier, mode épuré, onboarding vu).

---

## 7. Configuration réseau, reverse proxy, métadonnées et SMTP

### Origines CORS (`PB_ORIGINS`)
`server/pocketbase.sh` passe explicitement `--origins "$PB_ORIGINS"` à `pocketbase serve` (plus de `*` implicite).
- **Production locale (`npm run prod`)** : front et API servis par PocketBase sur la même origine (`http://127.0.0.1:8092`, 8090 étant souvent pris par un autre PocketBase), donc aucun CORS nécessaire ; `PB_ORIGINS` vaut cette adresse.
- **Défaut local** : `http://127.0.0.1:5173,http://localhost:5173` (`npm run dev`) et `http://127.0.0.1:4173,http://localhost:4173` (`npm run preview`, build servi localement)
- **Production** : définir `PB_ORIGINS=https://votre-domaine.exemple` (liste séparée par virgules si plusieurs origines exactes).

### Reverse proxy et rate limiting (`PB_TRUSTED_PROXY_HEADERS`)
Le rate limiter PocketBase (`*:auth`, `/api/economy/`, `*:create`) repose sur l'IP cliente. La configuration est appliquée au démarrage par `server/pb_hooks/config.pb.js` :

1. **Exposition directe / développement local (sans reverse proxy)** — *comportement par défaut* :
   - Laisser `PB_TRUSTED_PROXY_HEADERS` **vide ou non définie**.
   - `trustedProxy.headers` est forcé à `[]` (désactivé) : aucun client ne peut usurper son IP en forgeant un en-tête `X-Forwarded-For`.
2. **Derrière un reverse proxy (Caddy, nginx, Cloudflare, Tailscale Serve)** :
   - Définir `PB_TRUSTED_PROXY_HEADERS` sur l'en-tête exact injecté/écrasé par le proxy :
     - Caddy / nginx : `PB_TRUSTED_PROXY_HEADERS=X-Forwarded-For`
     - Cloudflare : `PB_TRUSTED_PROXY_HEADERS=CF-Connecting-IP`
   - `PB_TRUSTED_PROXY_LEFTMOST` reste `false` par défaut (lire l'IP la plus à droite ajoutée par le proxy de confiance ; ne passer à `1` que si le proxy garantit la réécriture complète de l'en-tête).
   - **Indispensable** : garder PocketBase lié uniquement sur `127.0.0.1:8091` et bloquer tout accès externe direct au port `8091` (pare-feu), sinon un client direct pourrait contourner le rate limiter en forgeant l'en-tête.

### Métadonnées applicatives (`meta`)
La migration `server/pb_migrations/1764720100_app_metadata.js` initialise :
- `meta.appName` = `Space Hulk`
- `meta.appURL` = `http://127.0.0.1:5173/spacehulk` (URL de développement)
- `meta.senderName` = `Space Hulk` · `meta.senderAddress` = `noreply@spacehulk.local`

En production, surcharger au démarrage via variables d'environnement :
`PB_APP_NAME`, `PB_APP_URL` (ex. `https://votre-domaine.exemple/spacehulk`), `PB_SENDER_NAME`, `PB_SENDER_ADDRESS`.

### Envoi d'emails (SMTP) et politique d'inscription
Le SMTP est **désactivé par défaut** (`smtp.enabled = false`) car aucun identifiant n'est embarqué dans le dépôt. Pour l'activer en production, fournir au processus PocketBase :

| Variable | Exemple / Défaut | Description |
|---|---|---|
| `PB_SMTP_ENABLED` | `1` (ou `0`) | Active/désactive SMTP au démarrage (`PB_SMTP_HOST` requis si `1`) |
| `PB_SMTP_HOST` | `smtp.provider.exemple` | Serveur SMTP |
| `PB_SMTP_PORT` | `587` | Port SMTP (`587` STARTTLS ou `465` TLS implicite) |
| `PB_SMTP_USERNAME` | `apikey` / utilisateur | Identifiant SMTP |
| `PB_SMTP_PASSWORD` | *(secret)* | Mot de passe / clé API SMTP |
| `PB_SMTP_AUTH_METHOD` | `PLAIN` | `PLAIN` ou `LOGIN` |
| `PB_SMTP_TLS` | `0` (`1` pour port 465) | Force TLS implicite au lieu de STARTTLS |
| `PB_SMTP_LOCAL_NAME` | *(vide)* | Nom EHLO/HELO optionnel |

> **Avertissement important (sans SMTP) :**
> - Tant que SMTP n'est pas configuré, **aucun email ne peut être envoyé** : **il n'y a aucune réinitialisation de mot de passe possible** pour un joueur qui perd son mot de passe, ni de vérification d'adresse email.
> - Par défaut, la collection `users` a `createRule = ""` (**inscription libre et non vérifiée**) : n'importe qui peut créer un nombre illimité de comptes. **En production, il est fortement recommandé** soit (a) de configurer SMTP et d'activer `onlyVerified` sur `users`, soit (b) de restreindre `users.createRule` (ex. création réservée à l'administrateur / sur invitation) tant que SMTP n'est pas en place.

---

## 8. Sauvegardes et restauration

### Sauvegardes automatiques PocketBase
La migration `server/pb_migrations/1764720000_enable_backups.js` active les sauvegardes intégrées de PocketBase :
- **Fréquence** : quotidienne à 03h00 (`backups.cron = "0 3 * * *"`).
- **Rétention locale** : 14 archives compressées (`.zip`, compression par défaut) dans `server/pb_data/backups/`.

### Sauvegarde manuelle (`server/backup.sh`)
```bash
./server/backup.sh
```
Le script déclenche immédiatement une sauvegarde cohérente à chaud (`./server/pocketbase.sh backups create`, enregistré par `server/pb_hooks/backups.pb.js`), vérifie l'intégrité de l'archive zip, la copie dans `~/backups/spacehulk/spacehulk_YYYYMMDD_HHMMSS.zip` (permissions `600`), et purge au-delà de **14 archives** (`BACKUP_KEEP=14`, `BACKUP_DEST_DIR` surchargeable). Toute erreur interrompt le script avec un code de sortie non nul.

### Restauration de test (`server/restore.sh`)
```bash
./server/restore.sh ~/backups/spacehulk/spacehulk_YYYYMMDD_HHMMSS.zip
```
Par défaut, l'archive est extraite dans `/tmp/restore-essai` et contrôlée via `PRAGMA integrity_check` (sans jamais toucher à `server/pb_data`). Utilisez `--target <dir>` pour choisir un autre répertoire de test et `--force` si ce répertoire est déjà non vide.

### Procédure de restauration réelle (production)
1. **Arrêter PocketBase** avant toute écriture dans `server/pb_data` :
   ```bash
   systemctl --user stop spacehulk-pocketbase   # ou systemctl stop selon l'hôte
   ```
2. **Conserver une copie de sécurité** de l'état courant :
   ```bash
   cp -a server/pb_data "/tmp/pb_data_avant_restauration_$(date -u +%Y%m%d_%H%M%S)"
   ```
3. **Tester l'archive** dans un répertoire temporaire puis vérifier son contenu :
   ```bash
   ./server/restore.sh ~/backups/spacehulk/spacehulk_YYYYMMDD_HHMMSS.zip --target /tmp/restore-essai --force
   ```
4. **Restaurer vers la base live** (`--force` + confirmation interactive `RESTAURER` obligatoires) :
   ```bash
   ./server/restore.sh ~/backups/spacehulk/spacehulk_YYYYMMDD_HHMMSS.zip --target server/pb_data --force
   ```
5. **Redémarrer PocketBase** et vérifier la santé de l'API (`/api/health` et logs du service) :
   ```bash
   systemctl --user start spacehulk-pocketbase
   ```

### Sauvegarde hors-machine (à configurer par le propriétaire)
Les sauvegardes locales protègent contre les erreurs de manipulation, mais pas contre une panne disque ou la perte de la machine. Deux options au choix (les identifiants sont à fournir par le propriétaire) :

1. **Stockage S3 / Cloudflare R2 intégré à PocketBase** : configurer *Settings → Backups → Use S3 storage* dans le dashboard (`/_/`) avec votre bucket, endpoint, région, `accessKey` et `secret` dédiés en écriture/lecture sur ce seul bucket.
2. **Synchronisation chiffrée externe (`rclone` ou `rsync`)** après `./server/backup.sh` (tâche cron / timer systemd) :
   ```bash
   # Exemple avec un remote rclone chiffré (rclone config → type crypt sur S3/R2/B2) :
   rclone sync ~/backups/spacehulk/ spacehulk-crypt:spacehulk-backups --transfers 2 --checksum

   # Ou copie SSH vers un serveur distant dédié :
   rsync -az --delete ~/backups/spacehulk/ backup@<hote-distant>:/srv/backups/spacehulk/
   ```

---

## 9. Phasage

1. ✅ **Infra + confort** : PocketBase, auth, synchro `progression`/`squad_loadout`/`paint`.
2. ✅ **Économie** : `wallets`, `inventory`, `ledger`, règles partagées, achat serveur.
3. ✅ **Récompenses** : `mission_runs`, jetons start/complete, plafonds et rate limits.
4. ✅ **Reliquaires** : tirage serveur, remboursement des doublons.
5. **Optionnel** : rejouer les parties côté serveur (replay déterministe) si un classement ou de l'argent réel arrive.
