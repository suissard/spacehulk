# Compte-rendu — Axe 5 : Butin sur la carte et progression des vétérans

Date : 2026-12-07 (lot 2026-12-09)  
Branche : `feat/loot-et-veterans` (depuis `main` = `b68aa53`)

---

## Synthèse des commits

| Étape | Hash | Message | Vérification au commit |
| :---: | :---: | :--- | :--- |
| 1 | `3a3230c` | `docs(loot): concevoir le butin sur la carte, les données de combat et la progression des vétérans` | `lint` + `build` verts |
| 2 | `511c699` | `feat(loot): implémenter le butin sur la carte, son rendu et sa traçabilité économique` | `lint` + `build` + 747/747 tests verts |
| 3 | `7236b32` | `feat(rnd): ajouter les données de combat, la progression des vétérans et la synchro cloud` | `lint` + `build` + 747/747 tests verts |
| 4 | `cb10700` | `test: couvrir butin, données de combat, niveau de base, synchro et non-régression` | `lint` + `build` + **760/760** tests verts (108 fichiers) |
| 5 | *(commit docs final)* | `docs(loot): publier le compte-rendu loot et vétérans` | `lint` + `build` + 760/760 tests verts |

---

## Axe 5a — Butin récupérable sur la carte

### Ce qui a été implémenté

1. **Catalogue et règles partagées (`src/game/lootCatalog.ts`)** :
   - Trois types d’objets de butin neutres et industriels (`LootKind`) :
     - `SAMPLE` (*Échantillon mycélien*, `10 ¤`, poids 50 %) ;
     - `RELIC` (*Relique technique*, `18 ¤`, poids 25 %) ;
     - `CAPACITOR` (*Capsule d’énergie*, `8 ¤` + `+15 ÉN` immédiat à la récupération, poids 25 %).
   - Bornes strictes : `MAX_LOOT_ITEMS_PER_MISSION = 4`, `MAX_LOOT_CREDITS_PER_MISSION = 72 ¤`.
   - Assainissement déterministe (`sanitizeLootList`, `computeLootCredits`).

2. **Placement déterministe et ramassage (`src/game/loot.ts`, `src/game/engine.ts`, `src/game/combat.ts`)** :
   - `generateMissionLoot(mission, matchSeed)` utilise un PRNG dédié (`mixSeed(baseSeed, (matchSeed >>> 0) ^ 0x4c4f4f54)`) : **aucune consommation du flux `state.rngState`** ni de `enemySeed`.
   - Exclusion des arènes de duel (`noLoot: true` dans `src/game/sim/duel.ts`), tutoriels (`isTutorial`), cases bloquées, `blackBoxPos`, `purgeRoomCenter`, `initialBlips` et cases à distance BFS `< 3` du déploiement ; espacement Manhattan `>= 3` favorisé.
   - **Coût en PA = 0 PA supplémentaire** : le Ferrailleur ramasse automatiquement l’objet lorsqu’il **termine son déplacement vivant** sur la case (`collectLootAtSalvagerPosition` dans `salvagerMove`, `salvagerMoveToTile`, `salvagerShootAndMove`). Ce choix reste cohérent avec la Boîte Noire `B-09` et évite une surcharge d’actions sur un budget de 4 PA.
   - `isUndoableChange` (`src/hooks/gameStore.ts`) inclut `next.loot !== prev.loot` afin qu’un `UNDO` sur un pas réversible restaure le butin au sol.
   - Si un Ferrailleur meurt (`killSalvager`), son `carriedLoot` est vidé et consigné comme perdu ; en fin de mission, `getExtractedLoot` ne retient que le butin porté par les Ferrailleurs **vivants** lors d’une **victoire** (`victory === true`).

3. **Affichage et traçabilité économique (`src/render/drawBoard.ts`, HUD/Atelier/Bilan, `src/economy/rules.ts`, `server/pb_hooks/economy.pb.js`)** :
   - **Plateau Canvas** (`drawBoard.ts`) : marqueur losange distinct par type (`ÉCH` émeraude, `REL` ambre, `ÉN` cyan), exclu des décals au sol.
   - **Interface** (`SquadBar.tsx`, `UnitDetailSheet.tsx`, `Hud.tsx`, `EndDialog.tsx`) : pastilles de butin porté, retour flottant/journal à la récupération, bilan détaillé d’extraction et de pertes en fin de partie.
   - **Registre local (`src/game/shop.ts`, `src/storage/economyStorage.ts`)** : `appendLocalLedger` trace chaque crédit `'mission'`, `'loot'` et chaque achat (borné aux 100 dernières écritures).
   - **Serveur PocketBase (`server/pb_hooks/economy.pb.js`, `server/pb_migrations/1765497600_loot_ledger_reason.js`)** :
     - `sanitizeLootOutcome` valide `outcome.loot` (types autorisés, max 4 objets, `[]` si tutoriel ou `salvagersAlive === 0`) et le fige en `pending` ;
     - le serveur recalcule lui-même `lootCredits = computeLootCredits(lootItems)` et crédite le portefeuille via `s.applyDelta(..., { reason: 'loot', refId: run.id, result: lootSummary })`.

### Preuves (`src/game/__tests__/loot.test.ts` — 6 tests)

- Déterminisme par carte/graine et bornes (`2..4` objets, `<= 72 ¤`, désactivé sur duel/tutoriel/`noLoot`).
- Isolation PRNG : `state.rngState` et `state.blips` strictement identiques avec ou sans butin.
- Ramassage à 0 PA en fin de déplacement, recharge `+15 ÉN` par `CAPACITOR` et restauration par `UNDO`.
- Extraction uniquement pour les survivants sur victoire (butin des morts et du plateau perdu ; 0 en défaite/abandon).
- Trace `'loot'` dans le registre local, assainissement serveur et présence de `'loot'` dans la migration `1765497600_loot_ledger_reason.js` et `economy.pb.js`.
- Hydratation sans perte en `SAVE_VERSION = 4` et non-régression d’un contrat sans butin.

---

## Axe 5b — Données de combat et vétérans

### Ce qui a été implémenté

1. **Collecte en combat et formule (`src/game/veterans.ts`, `src/game/combat.ts`, `src/game/ai.ts`)** :
   - Suivi par unité (`SalvagerCombatStats` : `damageDealt`, `kills`, `turnsSurvived`) mis à jour lors des tirs, effets d’armes, attaques de mêlée offensives, décharges CEM et débuts de tour Ferrailleur.
   - À l’issue d’un **contrat réussi hors tutoriel** (`victory === true && !mission.isTutorial`), chaque survivant (`alive === true`) rapporte :
     $$\text{data}(D, K, T) = \min\Big(40,\; \left\lfloor \frac{D}{10} \right\rfloor + 4 \cdot K + \min(8, T)\Big)$$
     et `0` pour tout Ferrailleur mort, en défaite/abandon ou en tutoriel. Plafond contrat : `MAX_COMBAT_DATA_PER_MISSION = 200`.

2. **Niveau de base durable et non rétroactif (`src/game/veterans.ts`, `src/game/individuals.ts`, `src/game/d100/adapter.ts`)** :
   - Paliers `VETERAN_LEVEL_THRESHOLDS = [0, 40, 120, 240, 400]` $\to$ `baseLevel` entier de `0` à `MAX_VETERAN_LEVEL = 4` (`SKILL_BONUS_PER_LEVEL = 2`, plafond `+8 Tir · +8 Mêlée` sur `MAX_RECRUIT_SKILL_BONUS = 8`).
   - `generateIndividual`, `generateRecruitPool`, `deriveAccountIndividualsState` et `rotateIndividualPool` inscrivent `veteranLevel`, `rangedSkillBonus` et `meleeSkillBonus` **uniquement lors de la génération de nouvelles recrues** ; les individus existants restent inchangés.
   - `buildSalvagerSnapshot` applique ce bonus borné par `[5, 95]` sur les seuils d100 : même au niveau plafond `4` avec une affinité positive, le seuil reste dans `[5, 95]` et conserve l’impact du couvert et le plancher d’échec de `5 %`.

3. **Visibilité UI (`src/components/ux/SquadRosterSection.tsx`, `src/pages/SquadPage.tsx`, `src/components/EndDialog.tsx`)** :
   - Panneau « Données de combat & Vétérans » dans l’Atelier d’équipe affichant le niveau (`0..4`), les données cumulées, la jauge vers le palier suivant, l’effet concret (`+X Tir · +X Mêlée sur les nouvelles recrues`) et les badges sur les fiches concernées.
   - Ligne dédiée dans `EndDialog.tsx` récapitulant les données collectées par les survivants.

4. **Persistance, synchronisation et sécurité PocketBase (`src/storage/veteranStorage.ts`, `src/net/syncMerge.ts`, `src/hooks/usePlayerProfileContext.ts`, `server/pb_migrations/1765584000_veterans_collection.js`)** :
   - Ajout de `'veterans'` à `SYNC_KINDS` et de `VETERAN_STORAGE_KEY` (`terranullius_veterans_v1`) à `SESSION_STORAGE_KEYS` (purgée au `logout`).
   - `mergeVeteranStates` réalise une fusion monotone sans perte (`Math.max` sur `totalData` et `missionsRecorded`, recalcul autoritaire de `baseLevel`), et bloque toute fuite lors d’un changement de compte (`!sameOwner`).
   - Collection PocketBase `veterans` avec règles propriétaires strictes identiques aux collections de confort existantes (`user = @request.auth.id` sur `listRule`, `viewRule`, `deleteRule`, `updateRule`, et `@request.body.user = @request.auth.id` sur `createRule`).

### Preuves (`src/game/__tests__/veterans.test.ts` — 4 tests, `src/net/__tests__/veteransSync.test.ts` — 3 tests)

- Formule `computeSalvagerCombatData` : proportionnalité aux dégâts, abattages et tours survécus, `0` pour les morts, plafond à `40`.
- Enregistrement réel en combat (`fireRiveterAt`, `resolveCloseAssault`) et absence de gain en défaite/tutoriel.
- Amélioration durable des nouvelles recrues au fil des niveaux (`+4`, puis plafond `+8`), non-rétroactivité sur les titulaires existants, et maintien des seuils d100 dans `[5, 95]`.
- Rendu effectif du panneau Atelier (`SquadRosterSection`) avec niveau, jauge et libellé d’effet.
- Sérialisation/fusion sans perte, purge à la déconnexion, conservation hors ligne puis resynchronisation au retour du serveur via `usePlayerProfileContext`/`useCloudSync`, et présence des règles d’accès dans `1765584000_veterans_collection.js`.

---

## Écarts et points d’attention

1. **`SAVE_VERSION = 4` conservée sans perte** : plutôt qu’une rupture de schéma, les champs `loot`, `carriedLoot`, `combatStats` et bonus vétérans sont optionnels avec hydratation par défaut dans `src/utils/savegame.ts` et `src/game/individuals.ts`, préservant intégralement la lecture des sauvegardes existantes.
2. **Champ propriétaire `user` sur `veterans`** : dans `1765584000_veterans_collection.js`, la règle filtre sur `user = @request.auth.id` (et `@request.body.user = @request.auth.id` à la création) au lieu de `author`, afin de rester strictement cohérent avec les collections de confort déjà en production (`progression`, `squad_loadout`, `paint`, `individuals`).
3. **Économie strictement non pay-to-win** : aucune conversion argent réel $\leftrightarrow$ butin ou niveau vétéran ; les deux mécaniques dépendent exclusivement des contrats joués.

---

## Procédure de vérification visuelle

1. Lancer le client Vite en développement local (`npm run dev`), démarrer un contrat standard (ex. module II ou mission procédurale hors tutoriel).
2. Observer sur le plateau Canvas la présence de 2 à 4 marqueurs losanges (`ÉCH` émeraude, `REL` ambre, `ÉN` cyan) distincts de la balise `B-09`.
3. Déplacer un Ferrailleur jusqu’à l’une de ces cases : vérifier le ramassage gratuit en fin de mouvement, l’entrée dans le journal de combat, le texte flottant, la pastille sur `SquadBar` / `UnitDetailSheet` et (+15 ÉN) pour une capsule `CAPACITOR`.
4. Terminer le contrat sur une victoire avec au moins un survivant : vérifier dans `EndDialog` l’affichage du butin extrait (`+XX ¤`) et des données de combat collectées.
5. Ouvrir l’écran Équipe / Vivier (`SquadPage`), renouveler le vivier une fois le palier 1 (`40` données) atteint, et vérifier l’encart « Données de combat & Vétérans » ainsi que le badge `+2 Tir · +2 Mêlée` sur les nouvelles recrues uniquement.

---

## Ce qui reste à faire côté production

1. **Sauvegarder la base PocketBase (`pb_data/`)** avant déploiement.
2. **Déployer les nouvelles migrations** dans `server/pb_migrations/` :
   - `1765497600_loot_ledger_reason.js` (ajout de `'loot'` à `ledger.reason`) ;
   - `1765584000_veterans_collection.js` (création de la collection `veterans` avec règles propriétaires strictes).
3. **Déployer les hooks serveur et le bundle associé** :
   - `server/pb_hooks/economy.pb.js` ;
   - `server/pb_hooks/lib/economy.cjs` (généré par `npm run build:hooks`).
4. **Déployer le frontend compilé** (`dist/`, généré par `npm run build`).
5. **Redémarrer PocketBase** pour appliquer automatiquement les migrations et recharger `pb_hooks`, puis vérifier dans l’interface d’administration PocketBase la présence de la collection `veterans` (avec ses 5 règles d’accès) et de la valeur `loot` sur `ledger.reason`.
