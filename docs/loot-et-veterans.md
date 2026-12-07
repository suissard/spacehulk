# Conception : Butin récupérable sur la carte et progression durable par les vétérans (Axe 5)

Date : 2026-12-07  
Branche : `feat/loot-et-veterans` (base `main` = `b68aa53`)

---

## 1. Principes directeurs

1. **Non-pay-to-win strict** : ni les objets de butin, ni les données de combat, ni le niveau de base des recrues ne sont achetables contre de l’argent réel ou par des Crédits de Salvage `¤`. Toute progression provient exclusivement des contrats joués.
2. **Vocabulaire neutre et industriel** : chantiers spatiaux, récupération de pièces, télémétrie tactique et maintenance d’exosquelettes. **Aucune donnée ni référence médicale.**
3. **Préservation des objectifs existants** : le butin est un **bonus optionnel** qui ne remplace jamais les conditions de victoire (`PURGE_ROOM`, `KILL_COUNT`, `BOX_RETRIEVAL`, `SURVIVE_TURNS`, `REACH_EXIT`) et ne perturbe pas le flux PRNG de combat (`state.rngState`).
4. **Seuls les survivants rapportent** : en cas de décès du porteur ou d’échec/abandon du contrat, le butin porté et les données de combat du Ferrailleur tombé sont perdus.

---

## 2. Axe 5a — Butin récupérable sur la carte

### 2.1 Catalogue des objets de butin (`src/game/loot.ts`)

| Identifiant (`LootKind`) | Libellé | Rôle / effet à la récupération | Valeur à l’extraction | Poids de tirage |
| :--- | :--- | :--- | ---: | ---: |
| `SAMPLE` | Échantillon mycélien | Prélèvement biologique d’épave pour analyse | `10 ¤` | 50 % |
| `RELIC` | Relique technique | Composant ancien / calculateur de bord récupéré | `18 ¤` | 25 % |
| `CAPACITOR` | Capsule d’énergie | Consommable : recharge `+15 ÉN` sur la batterie dorsale à la récupération (si châssis alimenté), plus valeur de consigne | `8 ¤` | 25 % |

### 2.2 Placement déterministe et bornes

- **Déterminisme isolé** : le placement est calculé par `generateMissionLoot(mission, matchSeed)` à partir d’un PRNG dédié (`createRng(mixSeed(mission.seed ?? hashString(mission.id), matchSeed))`). Ainsi :
  - même carte + même graine de partie $\Rightarrow$ exactement les mêmes objets aux mêmes coordonnées ;
  - le flux `state.rngState` et `enemySeed` restent strictement inchangés (zéro régression sur les simulations et tests existants).
- **Contraintes géométriques** :
  - cases praticables de type `1` (coursive/salle) ou `3` (baie cible), jamais sur cloison (`0`), baie d’extraction/déploiement (`4`) ni brèche fongique (`5`) ;
  - exclu des cases de départ des Ferrailleurs, de `blackBoxPos`, de `purgeRoomCenter`, des `initialBlips` et des cases à distance BFS `< 3` du déploiement ;
  - uniquement sur des cases atteignables depuis le déploiement (BFS sur les cases praticables, sas franchissables) ;
  - espacement minimal (distance de Manhattan $\ge 3$ entre deux objets quand la géométrie le permet).
- **Bornage de quantité** :
  - désactivé sur les arènes de duel (`duel-*`), les tutoriels (`isTutorial === true`) et les cartes marquées `noLoot: true` ;
  - sur les autres cartes : `0` si `< 6` cases éligibles, `1` si `6..17` cases, sinon `clamp(Math.floor(eligible.length / 22), 2, 4)` (`MAX_LOOT_ITEMS_PER_MISSION = 4`).
  - Valeur maximale extractible par contrat bornée côté client et côté serveur : `MAX_LOOT_CREDITS_PER_MISSION = 72 ¤`.

### 2.3 Récupération et coût en PA

- **Choix retenu : ramassage automatique gratuit (0 PA supplémentaire)** lorsqu’un Ferrailleur **termine son déplacement vivant** sur une case contenant un objet de butin.
- **Justification** :
  1. Cohérence directe avec la récupération de la Boîte Noire `B-09` (`applyPaidStepOutcome` dans `src/game/engine.ts`), déjà automatique dès l’entrée sur la case.
  2. Le joueur a déjà payé le coût en PA du déplacement (`1` à `2` PA par pas) pour se dérouter vers la salle contenant l’objet ; ajouter un coût d’action dédié alourdirait inutilement le budget de 4 PA et multiplierait les boutons sur mobile.
  3. Le ramassage déclenche immédiatement : retrait de `state.loot`, ajout dans `salvager.carriedLoot`, application de l’effet immédiat éventuel (`CAPACITOR` $\to$ `+15 ÉN`), son `'PING'`, texte flottant (`+10 ¤`, `+18 ¤`, `+15 ÉN`), entrée de journal (ton `'objective'`) et notification toast.
- **Annulation (`UNDO`)** : si le déplacement était réversible (aucun dé lancé ni Écho révélé), `next.loot !== prev.loot` et `next.salvagers !== prev.salvagers` restaurent l’objet au sol.

### 2.4 Règlement de fin de contrat et traçabilité (`ledger`)

- **Règle stricte de survie** :
  - en cas de **défaite** ou d’**abandon** (`victory === false`), `0` crédit de butin n’est versé (empêche le contournement « ramasser puis abandonner ») ;
  - en cas de **victoire** (`victory === true`), seuls les objets présents dans `salvager.carriedLoot` des Ferrailleurs **vivants** (`salvager.alive === true`) sont extraits ;
  - tout objet resté au sol (`state.loot`) ou porté par un Ferrailleur tombé au combat est **perdu**.
- **Auditabilité dans le registre (`ledger`)** :
  - **Côté serveur PocketBase** (`server/pb_hooks/economy.pb.js`) :
    - `MissionOutcome.loot?: LootKind[]` est assaini par `sanitizeLootOutcome` (longueur bornée à `4`, types valides uniquement, `0` sur tutoriel ou `salvagersAlive === 0`) et figé dans `run.outcome` lors d’un report `pending` (`422 RUN_TOO_FAST` / `429 HOURLY_LIMIT`) ;
    - le serveur recalcule lui-même `lootCredits = computeLootCredits(lootItems)` sans jamais faire confiance à un montant client, puis écrit une ligne dédiée dans `ledger` via `s.applyDelta(txApp, wallet, lootCredits, { reason: 'loot', refId: run.id, result: { items: lootItems, total: lootCredits } })` ;
    - migration `server/pb_migrations/1765497600_loot_ledger_reason.js` ajoute `'loot'` aux valeurs autorisées de `ledger.reason`.
  - **Côté économie locale hors ligne** (`src/game/shop.ts`, `src/storage/economyStorage.ts`) :
    - `EconomyData` conserve la rétrocompatibilité `version: 1` et ajoute un journal local optionnel `ledger?: LocalLedgerEntry[]` (borné aux 100 dernières opérations) traçant les gains `'mission'`, `'loot'` et les achats.

### 2.5 Affichage

- **Plateau Canvas (`src/render/drawBoard.ts`)** : marqueur distinct de la balise `B-09` (losange/hexagone lumineux propre à chaque `LootKind` : émeraude `ÉCH` pour Échantillon, ambre doré `REL` pour Relique, cyan `ÉN` pour Capsule). Les décals au sol évitent les cases de butin.
- **Équipe & Fiche unité (`SquadBar.tsx`, `UnitDetailSheet.tsx`)** : pastille de butin porté sur le Ferrailleur et détail des objets transportés.
- **Bilan de fin (`EndDialog.tsx`)** : ligne dédiée « Butin extrait : +XX ¤ (N objet(s)) » sur victoire, ou mention du butin perdu en cas de pertes/échec.

---

## 3. Axe 5b — Données de combat et progression des vétérans

### 3.1 Formule des données de combat (`src/game/veterans.ts`)

Les données de combat ne sont collectées que lors d’un **contrat réussi hors tutoriel** (`victory === true && !mission.isTutorial`), et **uniquement par les Ferrailleurs survivants** (`salvager.alive === true`).

Pour chaque survivant, à partir de ses statistiques accumulées en partie (`SalvagerCombatStats`) :
- $D = \max(0, \lfloor \text{damageDealt} \rfloor)$ : PV infligés aux cibles hostiles (tir direct, Alerte, arme de zone, mêlée offensive, décharge CEM ; hors tirs fratricides) ;
- $K = \max(0, \lfloor \text{kills} \rfloor)$ : unités hostiles abattues par ce Ferrailleur ;
- $T = \max(1, \lfloor \text{turnsSurvived} \rfloor)$ : tours survécus dans le contrat.

$$\text{data}(D, K, T) = \min\Big(40,\; \left\lfloor \frac{D}{10} \right\rfloor + 4 \cdot K + \min(8, T)\Big)$$

- **Ferrailleur mort (`!alive`)** : `0` donnée.
- **Plafond par survivant** : `MAX_COMBAT_DATA_PER_SALVAGER = 40`.
- **Plafond par contrat** : `MAX_COMBAT_DATA_PER_MISSION = 200` (5 survivants $\times$ 40).
- **Justification des termes** :
  - $\min(8, T)$ récompense la tenue de terrain même sans abattage (ex. contrat de survie ou porteur de Boîte Noire), tout en empêchant de faire tourner les tours indéfiniment ;
  - $4 \cdot K$ et $\lfloor D/10 \rfloor$ valorisent la contribution offensive directe ;
  - les tutoriels (`isTutorial === true`) produisent `0` donnée afin d’éviter toute boucle de ferme rapide sur le module I.

### 3.2 Progression durable, niveau de base et plafond

Les données cumulées `totalData` font progresser un **niveau de base** `baseLevel` entier de `0` à **`MAX_VETERAN_LEVEL = 4`** :

| Niveau de base | Données cumulées requises | Bonus appliqué aux nouvelles recrues |
| :---: | ---: | :--- |
| `0` | `0` | `+0 Tir · +0 Mêlée` (recrues standard) |
| `1` | `40` | `+2 Tir · +2 Mêlée` (points d100) |
| `2` | `120` | `+4 Tir · +4 Mêlée` |
| `3` | `240` | `+6 Tir · +6 Mêlée` |
| `4` *(Plafond)* | `400` | `+8 Tir · +8 Mêlée` |

- **Application non rétroactive (`src/game/individuals.ts`)** :
  - `generateIndividual(rawSeed, candidateLoadouts, baseLevel = 0)` inscrit `veteranLevel`, `rangedSkillBonus` et `meleeSkillBonus` sur la recrue **au moment de sa génération**.
  - Les individus **déjà générés** (titulaires dans `assignedByCode` et recrues déjà présentes dans `pool`) conservent leurs valeurs d’origine et ne sont **jamais modifiés rétroactivement**.
  - Lors d’un renouvellement du vivier (`rotateIndividualsPool`) ou de la création d’un nouveau vivier, les **nouvelles recrues** générées intègrent le niveau courant.
  - En combat (`src/game/d100/adapter.ts`), `buildSalvagerSnapshot` ajoute `rangedSkillBonus` à `rangedSkill` et `meleeSkillBonus` à `meleeSkill`, toujours bornés dans **`[5, 95]`**.
- **Justification du plafond (`+8` points d100)** :
  - Un Ferrailleur standard a `rangedSkill = 57` et `meleeSkill = 68` (`Chef d'équipe` : `62` et `78`). Avec une affinité d’arme positive (`+5`), un vétéran au plafond atteint `70` au tir et `83` en mêlée (`91` pour un Chef), restant **strictement à l’intérieur de l’échelle `[5, 95]`**.
  - Ce gain (~+8 % de précision brute) récompense 8 à 10 contrats réussis sans jamais annuler l’impact du couvert (`-15 %` / `-30 %`), de la portée, ni du risque d’échec (`5 %` minimum).

### 3.3 Visibilité UI

- **`SquadRosterSection.tsx` (Atelier d’équipe / Vivier)** : encart dédié « Données de combat & Vétérans » affichant :
  - le niveau atteint (`baseLevel / 4`) et l’état de plafond ;
  - le total de données accumulées et la jauge vers le palier suivant ;
  - l’effet concret sur les nouvelles recrues (ex. `+2 Tir · +2 Mêlée sur les nouvelles recrues`) ;
  - un badge sur chaque carte de recrue/titulaire lorsque son bonus vétéran est $> 0$.
- **`EndDialog.tsx`** : affichage des données de combat collectées par les survivants à l’issue d’un contrat réussi.

### 3.4 Persistance, synchronisation multi-appareils et mode hors ligne

- **Clé locale** : `terranullius_veterans_v1` (`VETERAN_STORAGE_KEY`), ajoutée à `SESSION_STORAGE_KEYS` dans `src/net/syncMerge.ts` pour être purgée proprement lors d’une déconnexion (`logout()`).
- **`SyncKind`** : ajout de `'veterans'` à `SYNC_KINDS` (`src/net/syncMerge.ts`) et `usePlayerProfileContext.ts`.
- **Résolution sans perte (`resolveDoc` / `mergeVeteranStates`)** :
  - si `!sameOwner` (changement de compte) : jamais de fuite, réinitialisation ou adoption de la version distante ;
  - sinon : fusion monotone sans perte (`totalData = Math.max(local.totalData, remote.totalData)`, `missionsRecorded = Math.max(...)`, `baseLevel = computeVeteranLevel(totalData)`), idempotente.
- **Hors ligne** : si PocketBase est injoignable, `saveVeteranState` sauvegarde en `localStorage` et `useCloudSync` conserve `dirty = true` dans `terranullius_sync_meta_v1` jusqu’au retour en ligne (`online` / `server.status === 'online'`), déclenchant alors la resynchronisation automatique.
- **Collection PocketBase** (`server/pb_migrations/1765584000_veterans_collection.js`) :
  - collection `veterans` (relation `user` unique + `data` JSON 64 Kio) ;
  - règles d’accès identiques aux collections de confort existantes (`progression`, `individuals`, etc.) :
    - `listRule`, `viewRule`, `deleteRule` : `@request.auth.id != "" && user = @request.auth.id`
    - `createRule` : `@request.auth.id != "" && @request.body.user = @request.auth.id`
    - `updateRule` : `@request.auth.id != "" && user = @request.auth.id && (@request.body.user:isset = false || @request.body.user = @request.auth.id)`

---

## 4. Plan d’implémentation et validation

1. **`docs(loot)`** : présent document de conception.
2. **`feat(loot)`** : Axe 5a complet (modèle, placement, ramassage, rendu, bilan, registre local + serveur + migration `1765497600_loot_ledger_reason.js`).
3. **`feat(rnd)`** : Axe 5b complet (stats de combat par unité, formule, `veterans.ts`, intégration `individuals.ts` + `d100/adapter.ts`, UI Atelier + Bilan, `SyncKind: 'veterans'` + migration `1765584000_veterans_collection.js`).
4. **`test`** : tests unitaires et d’intégration complets (loot, données de combat, niveau de base, synchro/hors-ligne/règles PB, non-régression).
5. **`docs(loot)`** : compte-rendu final `docs/comptes-rendus/2026-12-09-loot-et-veterans.md`.
