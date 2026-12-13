# Refonte UX — Pages Contrats, Escouade & Remise à zéro granulaire

## 1. Objectif

Réduire le défilement vertical et le nombre d'actions nécessaires pour accomplir les tâches principales sur les pages **Contrats** (`MissionsPage`) et **Escouade** (`SquadPage`), et introduire une **remise à zéro granulaire** cohérente avec PocketBase dans les **Paramètres** (`SettingsPage`).

Le principe directeur : **moins d'actions pour la tâche principale**, sans masquer d'information utile derrière des tiroirs cachés qui déplaceraient simplement les clics.

---

## 2. Page Contrats — Avant / Après

### Avant
La page empilait verticalement :
1. Bandeau compteurs + accès rapides (~56 px)
2. Bannière séparée de rappel Formation (~54 px)
3. En-tête de campagne sur 2 lignes incluant la configuration de courbe (`Hausses : +1 / 40 cartes · Pic mineur … · Cumul actif`) et la légende des pics (~84 px)
4. Barre « Reprendre » + formulaire d'accès direct (~60 px)
5. Barre de pagination séparée (~48 px)
6. Grille 5 colonnes de cartes de sélection (cliquer sélectionnait seulement, sans déployer)
7. Fiche détaillée à hauteur minimale réservée (`min-h-[196px]`) + durée de tour + bouton global `DÉPLOYER L'ÉQUIPE` tout en bas (~320 px)

Pour lancer un contrat depuis la grille, il fallait **sélectionner une carte**, **défiler jusqu'en bas**, puis **cliquer sur le bouton de validation** (2 clics + 1 scroll).

### Après
1. **En-tête compact sur une seule ligne** (`data-campaign-header="compact"`) : `Cartes 1-40 · Recrue · prochaine hausse dans N cartes`, compteurs (`✓ sect.`, `🔓 équipements`), lien `Chronologie des déblocages →`, lien discret `Courbe →` (vers Paramètres), bouton `Escouade` et pastille compacte `Formation` si inachevée.
2. **Carte « Reprendre » compacte** (`data-resume-bar="compact"`) : une ligne, un seul bouton `▶ Déployer #N` qui lance directement la partie en **1 clic**.
3. **Barre collante de filtres et pagination** (`sticky top-0 z-10`, `data-sticky-filters="true"`) :
   - filtres **Palier**, **Type de mission**, **Statut (toutes / non jouées / déjà jouées)** ;
   - accès direct par numéro + pagination `← / →` regroupés sur la même barre.
4. **Grille responsive sans hauteur fixe arbitraire** (`grid-cols-1 md:grid-cols-2 lg:grid-cols-3`, conteneur `max-w-5xl`) :
   - 3 colonnes sur desktop large, 2 en tablette, 1 sur mobile ;
   - chaque carte affiche : numéro, marqueur de pic compact (`▲ PIC`, `▲▲ MAJEUR`, `▲▲ CUMUL` avec libellé lecteur d'écran), type, palier, indice `D`, et **un unique bouton `▶ Déployer`** (1 clic) ;
   - sur un viewport **1280×800**, au moins **6 contrats** (2 à 3 rangées de 3 cartes) sont visibles dès l'arrivée sans défiler.
5. **Navigation clavier** (`src/pages/missionsUx.ts`) :
   - `←` / `→` (ou `PageUp` / `PageDown`) changent de page ;
   - `↑` / `↓` déplacent la sélection et le focus entre les cartes ;
   - `Entrée` déploie immédiatement la carte sélectionnée ;
   - focus visible conservé (`focus-visible:outline-2` + `--border-focus`).

### Ce qui a été retiré de la page Contrats et pourquoi
- **Récapitulatif détaillé de la courbe de difficulté et légende des pics** : ces réglages vivent déjà dans **Paramètres** (`Courbe de difficulté de la campagne` et `Échelle des paliers`). Les répéter dans Contrats ajoutait ~45 px de bruit visuel à chaque visite. Un lien discret `Courbe →` suffit pour y accéder.
- **Bannière séparée de rappel Formation** : remplacée par un bouton compact `🎓 Formation X/4` dans la barre d'en-tête tant que la formation n'est pas terminée (gain ~54 px, même visibilité).
- **Fiche contrat détaillée `min-h-[196px]` et bouton global `DÉPLOYER L'ÉQUIPE` en bas de page** : remplacés par le déploiement en **1 clic** sur chaque carte et sur la barre « Reprendre », supprimant l'aller-retour sélection → défilement → validation.

---

## 3. Page Escouade — Avant / Après

### Avant
La page empilait en une seule colonne verticale (~2 730 px, ~3,4 écrans à 1280×800) :
1. Bandeaux d'état + équipements manquants
2. Panneau des Modèles d'équipement
3. Grille des 5 Ferrailleurs
4. Fiche du Ferrailleur sélectionné
5. Panneau complet du Vivier de recrues + progression Vétérans + comparaison
6. Armurerie des Châssis (cliquer ouvrait `ArmorDetailModal`)
7. Armurerie des 17 Armes (cliquer ouvrait `WeaponDetailModal`)
8. Section complète du Ravitaillement (achat armures & dotations)
9. Pied d'action (dont `sticky bottom-0` était neutralisé par `overflow-hidden` sur le conteneur parent).

Changer l'armure puis l'arme d'un Ferrailleur exigeait d'ouvrir et fermer 2 modales en cascade et de faire défiler plusieurs écrans.

### Après
1. **Disposition en deux colonnes** (`lg:grid-cols-[270px_minmax(0,1fr)]`, conteneur `max-w-5xl`, `data-squad-layout="two-column"`) :
   - **Colonne gauche** (`lg:sticky lg:top-2`) : liste verticale des **5 Ferrailleurs** (`SquadRosterList`), sélection instantanée dans la liste sans navigation, bouton de réinitialisation globale.
   - **Colonne droite** : fiche compacte du Ferrailleur sélectionné (`SquadMemberHeader`) + barre d'**onglets** (`data-squad-tabs="true"`).
2. **Sections longues en onglets** (`role="tablist"` / `role="tabpanel"` avec `hidden`) :
   - `⚔️ Équipement` (actif par défaut) : Châssis (4 cartes sur 1 ligne en `xl:grid-cols-4`) + Armement (grille compacte `xl:grid-cols-3`) + lien Atelier.
   - `👥 Vivier & Recrues` (débloqué au contrat #5).
   - `📋 Modèles` (débloqué au contrat #6).
   - `🛒 Ravitaillement` (débloqué au contrat #4).
3. **Équipement direct en 1 clic, sans modale en cascade** (`src/components/ux/squadUx.ts`) :
   - cliquer une armure l'équipe immédiatement et signale en ligne si l'arme lourde doit repasser au Rivetier Lourd ;
   - cliquer une arme débloquée l'équipe immédiatement (en passant automatiquement au châssis minimal requis avec un retour en ligne immédiat) ;
   - les verrous de déblocage restent strictement appliqués (message en ligne sur clic d'une arme verrouillée) ;
   - un bouton discret `ⓘ` sur chaque carte permet toujours d'ouvrir `ArmorDetailModal` / `WeaponDetailModal` si le joueur souhaite consulter les statistiques détaillées.
4. **Barre d'action collante en bas avec coût et conséquences en direct** (`sticky bottom-0 z-20`, `data-sticky-action-bar="true"`) :
   - `overflow-hidden` retiré du conteneur non-modal afin que la barre reste réellement collée au bas du viewport ;
   - `computeSquadLiveSummary` recalcule en direct pendant l'édition le coût engagé (`kitsValue + armorsValue`), le coût des équipements manquants à acheter, le solde disponible et les conséquences (rétrogradation en standard, perte au combat, ou erreur de validation).

---

## 4. Remise à zéro granulaire dans les Paramètres

### Sémantique exacte de chaque case

| Case | Ce qui est effacé (local + PocketBase) | Ce qui reste intact |
| :--- | :--- | :--- |
| **Progression** | `progression` (`completed = {}`), `played_catalog_seeds`, `campaign_index`, sauvegarde de partie en cours (`save_v2`), jeton/file de mission (`mission_run`, `pending_completions`), et lignes `mission_runs` côté PocketBase (`validatedMissions = []`). | Portefeuille, inventaire, stocks d'armures/dotations, ressources, effectif/peinture/vétérans/individus/modèles, préférences UI, `seed_catalog.json`. |
| **Économie** | Portefeuille (`balance = 0`, `totalEarned = 0`), stocks d'armures et dotations (`wallets.kits = {}`, `armor_stock`), inventaire de l'Atelier (`inventory`, `economy.purchasedIds`), journal `ledger`, ressources extraites (`resources`), clés d'idempotence. | Progression, contrats joués, index de campagne, `mission_runs`, escouade/vétérans/individus/modèles, préférences UI, `seed_catalog.json`. |
| **Escouade** | Composition d'armes (`squad_loadout = null`), armures d'équipe (`squad_armor = null`), noms et livrées (`paint` par défaut), vivier et titulaires (`individuals` neuf), données et niveau vétérans (`veterans = 0`), modèles enregistrés (`squad_presets = []`). | Progression, portefeuille, inventaire, stocks, ressources, records de contrats, préférences UI, `seed_catalog.json`. |
| **Statistiques** | Records de chaque contrat (`bestTurns = 0`, `bestKills = 0`, `bestSalvagersAlive = 0`, `completions = 0`, `lastCompletedAt = ''`), `veterans.missionsRecorded = 0`, `totalEarned = 0`, `outcome`/`reward` sur `mission_runs`. | **Déblocages et clés complétées** (`getCompletedLevelsCount`, `validatedMissions`), solde (`balance`), inventaire, stocks, ressources, niveau vétéran (`totalData`, `baseLevel`), escouade, préférences UI, `seed_catalog.json`. |
| **Tout effacer** | Cumul exact des 4 cases ci-dessus. | **Toujours intacts** : préférences d'interface (audio, mode épuré, vitesse IA, sablier, dévoilement progressif, utilisation du catalogue, courbe de campagne, échelle de difficulté, onboarding vu) et catalogue de seeds (`public/seed_catalog.json`). |

### Protections utilisateur
- **Confirmation par saisie exacte** du mot `EFFACER` (pas de `window.confirm()`).
- **Rappel explicite** des domaines et données qui seront perdus avant soumission.
- **Annonce d'irréversibilité** + bouton **Exporter JSON** (`terra-nullius-sauvegarde-YYYY-MM-DD.json`, sans jeton d'authentification) proposé avant effacement.

### Garantie de cohérence PocketBase (anti-résurrection & hors-ligne)
Le piège classique d'une remise à zéro client-seul est double :
1. Les collections autoritaires (`wallets`, `inventory`, `ledger`, `mission_runs`) sont en lecture seule côté client : effacer `localStorage` seul laisse le serveur intact et le prochain `refresh` restaure argent, inventaire et contrats validés.
2. Les collections de confort `progression` et `veterans` utilisent une **fusion sans perte** (`mergeProgression`, `mergeVeteranStates`) dans `syncMerge.ts` : effacer localement puis synchroniser fusionne l'ancien état distant dans l'état vide et ressuscite les données.

Notre architecture résout les deux points explicitement :
1. **Route serveur transactionnelle `POST /api/economy/reset`** (`server/pb_hooks/economy.pb.js`) : exécute dans une unique transaction SQLite (`runInTransaction`) les suppressions/remises à zéro sur `wallets`, `inventory`, `ledger` et `mission_runs` selon les domaines cochés, puis renvoie le nouveau `ServerEconomyState`.
2. **Pierre tombale `resetAt` dans `SyncEnvelope<T>` et `LocalDocMeta`** (`src/net/syncMerge.ts`, `src/hooks/useCloudSync.ts`) :
   - lors d'une remise à zéro, `commitResetDocs` pousse d'abord sur PocketBase chaque document de confort concerné avec `{ v: 1, updatedAt: resetAt, resetAt, payload }` ;
   - dans `resolveDoc`, si un côté porte un `resetAt` plus récent que le `updatedAt` de l'autre côté, la remise à zéro **l'emporte sans fusion** (même pour `progression` et `veterans`), empêchant aussi bien le `pull` ultérieur sur le même appareil qu'un second appareil en retard de ressusciter les données effacées ;
   - toute nouvelle partie jouée après `resetAt` (`updatedAt > resetAt`) reprend normalement la fusion sans perte.
3. **Ordre serveur-d'abord & échec propre hors ligne** (`src/net/granularReset.ts`) :
   - si l'utilisateur est connecté et que le serveur est injoignable (ou qu'un appel PocketBase échoue), `executeGranularReset` échoue immédiatement avec un message explicite et **ne modifie aucune donnée locale**, évitant toute divergence.
