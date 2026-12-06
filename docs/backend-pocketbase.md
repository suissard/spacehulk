# Backend PocketBase & Économie Terra Nullius

Documentation de l'architecture serveur optionnelle (PocketBase `0.40.6`), des sauvegardes et des choix de compatibilité de base de données.

## 1. Vue d'ensemble

Le client fonctionne 100 % hors ligne via stockage local, et peut se connecter à un serveur PocketBase (`VITE_PB_URL`) pour :
- l'authentification des joueurs (`users`),
- le portefeuille sécurisé de **Crédits de Salvage (`¤`)** et le journal d'audit (`wallets`, `ledger`),
- l'inventaire cosmétique (`inventory`), le tirage côté serveur de **Conteneurs scellés** (`conteneur-scelle`), l'armurerie consommable (`kits`),
- l'enregistrement anti-doublon des victoires (`mission_runs`), la progression (`progression`), la composition d'équipe (`squad_loadout`), les palettes (`paint`) et le vivier d'individus (`individuals`).

## 2. Scripts et hooks serveur (`server/`)

- Identifiants superuser : `npm start` et `npm run prod` les exigent à chaque lancement (variables `SUPERUSER_EMAIL` / `SUPERUSER_PASSWORD`, `--superuser-email` ou saisie masquée) et les appliquent via `superuser upsert`. Rien n'est écrit sur disque ; en cas d'oubli, relancer avec de nouvelles valeurs remet le mot de passe à jour.
- Lanceur : `./server/pocketbase.sh` (écoute locale par défaut sur `127.0.0.1:8091`, CORS restreint par `PB_ORIGINS` aux origines locales dev/preview).
- Sauvegarde horodatée : `./server/backup.sh` crée une archive `terranullius_YYYYMMDD_HHMMSS.zip` dans `~/backups/terra-nullius/` (rétention `14` archives par défaut).
- Restauration sécurisée : `./server/restore.sh <archive.zip>` restaure vers `/tmp/restore-essai` par défaut et bloque tout écrasement d'une base live sans `--force` et confirmation explicite.
- Hooks (`server/pb_hooks/`) :
  - `config.pb.js` : lecture des variables `PB_TRUSTED_PROXY_HEADERS`, `PB_APP_*`, `PB_SMTP_*`.
  - `economy.pb.js` + `lib/economy.cjs` (générés par `npm run build:hooks` depuis `src/economy/`) : calcul faisant autorité des récompenses de mission, achats boutique, tirages `conteneur-scelle` et achat/consommation des kits.
  - `backups.pb.js` & `maintenance.pb.js` : cron de sauvegarde et nettoyage des tâches anciennes.

## 3. Endpoints HTTP personnalisés (`/api/economy/*`)

- `POST /api/economy/complete-mission` : crédite la récompense selon la difficulté et `salvagersAlive` (anti-replay via `runId`), attribue éventuellement un `conteneur-scelle`, consomme les kits engagés.
- `POST /api/economy/purchase-item` : achat sécurisé de finitions (`weapon:*`) ou livrées (`skin:*`).
- `POST /api/economy/open-chest` : ouverture atomique d'un **Conteneur scellé** (`conteneur-scelle`) ou d'une variante boutique avec résolution anti-doublon.
- `POST /api/economy/purchase-kit` : achat d'une dotation consommable (`TORCH_PURGER`, `BREACH_SAW`, `ROTARY_AUTOCANNON`, `DUAL_SHEARS`, `RAM_SHIELD`, `CEM_OPERATOR`, ou dotation expérimentale).

## 4. Compatibilité SQLite & migrations (`server/pb_migrations/`)

Afin de ne pas casser les bases PocketBase existantes lors du passage à **Terra Nullius** :
1. Les noms internes de collections (`wallets`, `inventory`, `ledger`, `mission_runs`, `progression`, `squad_loadout`, `paint`, `individuals`, `kits`) et de colonnes SQLite (`marinesAlive` dans le schéma historique de `mission_runs` côté DB, rempli avec `salvagersAlive`) sont **conservés intentionnellement** côté stockage.
2. Les payloads API acceptent les clés Terra Nullius (`salvagersAlive`, `conteneur-scelle`, `FOREMAN_CUTTER`, etc.) tout en préservant les fallbacks de compatibilité nécessaires.
3. Les migrations `1764720100_app_metadata.js` et `1764979200_terra_nullius_metadata.js` configurent les métadonnées applicatives sur **Terra Nullius** (`http://127.0.0.1:5173/terra-nullius`, `noreply@terranullius.local`).

## 5. Tests API serveur

Les tests d'intégration Python (`server/tests/economy_api_test.py` et `server/tests/admin_api_test.py`) démarrent un PocketBase isolé dans un dossier temporaire et vérifient la création de compte, les récompenses de contrat (`salvagersAlive`), les achats (`skin:laiton-lourd`, `weapon:cuivre-usine`), l'ouverture de `conteneur-scelle`, les dotations (`BREACH_SAW`, `TORCH_PURGER`, `CEM_OPERATOR`), le contrôle d'accès admin (`dev_*`, isolation inter-admins sur `updateRule`/`deleteRule`) et les rejets anti-triche.

## 6. Durcissement HTTP : Content-Security-Policy (Caddy dev & prod)

La politique CSP est délivrée par en-tête HTTP côté reverse proxy (jamais via balise `<meta>` dans `index.html`, afin de couvrir `frame-ancestors` et de rester alignée entre dev tailnet `/spacehulk/` et production `/`).

- **Dev tailnet (`/spacehulk/` + `/spacehulk-pb/`)** : généré automatiquement par `~/bin/caddy-sync` dans le bloc `handle_path /spacehulk/*`.
- **Production (`/` derrière Caddy sur la VM)** : appliquer l'en-tête sur les routes du front uniquement (`@frontend not path /api/* /_/*`) afin de ne pas bloquer l'interface d'administration PocketBase `/_/` :

```caddyfile
example.com {
	@frontend not path /api/* /_/*
	header @frontend Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; worker-src 'self' blob:; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'"

	reverse_proxy 127.0.0.1:8092
}
```

### Justification de chaque directive

| Directive | Valeur | Raison applicative |
|---|---|---|
| `default-src` | `'self'` | Repli strict sur l'origine courante (`/spacehulk/` ou `/`). |
| `script-src` | `'self'` | Bundles Vite + `importScripts` du Service Worker Workbox sans script inline ni `eval`. |
| `style-src` | `'self' 'unsafe-inline'` | Feuille CSS Vite + `fonts/fonts.css` + attributs `style={{ ... }}` React et verrouillage scroll `ModalDialog`. |
| `img-src` | `'self' data: blob:` | Icônes/sprites statiques, aperçus SVG `data:image/svg+xml` (Encyclopédie/Comptoir) et rastérisation Canvas via `URL.createObjectURL(Blob)` (`sprites.ts`). |
| `font-src` | `'self'` | Polices locales Orbitron/Rajdhani (`public/fonts/*.woff2`). |
| `worker-src` | `'self' blob:` | Service Worker (`sw.js`), Web Workers de simulation (`simWorker-*.js`) et détection AudioWorklet `Tone.js`. |
| `connect-src` | `'self'` | Appels PocketBase sur la même origine (`/spacehulk-pb` ou `/api/*`) et chargement des SVG `sprites/*.svg`. |
| `manifest-src` | `'self'` | Manifeste PWA (`manifest.webmanifest`). |
| `object-src` | `'none'` | Interdit tout greffon (`<object>`, `<embed>`). |
| `base-uri` | `'self'` | Empêche le détournement de `<base>`. |
| `frame-ancestors` | `'self'` | Empêche l'intégration en `<iframe>` tierce (anti-clickjacking). |
