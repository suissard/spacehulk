# Compte-rendu — Campagne dynamique et courbe de difficulté

- **Branche** : `feat/campagne-difficulte` (depuis `main` `717cf89`)
- **Date** : 2026-12-12
- **Catalogue analysé** : `public/seed_catalog.json` (`2 015` entrées, `balanceHash=f41e1e776205f530`, `generatorVersion=1.0.0`)

---

## 1. Travail réalisé

### Courbe de difficulté & séquence (`feat(campagne)`)
- Création du module pur [`src/game/campaign.ts`](../../src/game/campaign.ts) (sans `Math.random`, sans état global ni accès stockage/DOM) :
  - Configuration typée unique `CampaignCurveConfig` (`DEFAULT_CAMPAIGN_CURVE_CONFIG`, `CAMPAIGN_CURVE_BOUNDS`, `sanitizeCampaignCurveConfig`).
  - Fonction pure `computeCampaignCurvePoint(index, config, availableTiers)` calculant le palier de base (`tierStepMaps`, défaut `40`), les pics mineurs (`spikeEveryMaps = 10`, `spikeTierDelta = 1`), les pics majeurs (`bigSpikeEveryMaps = 20`, `bigSpikeTierDelta = 2`), le cumul optionnel (`spikeCumulative = true`), le bornage à `5` et le repli explicite vers le palier inférieur le plus haut peuplé (`resolveAvailableTier`).
  - Générateur déterministe `generateCampaignSequence(catalog, length, options)` respectant strictement la priorité **unicité de seed > variété de type > palier exact**, avec recyclage propre en cas d'épuisement complet et repli `source: 'fallback'` si le catalogue est absent, vide ou périmé (`balanceHash` / `generatorVersion`).
- Persistance dans [`src/utils/preferences.ts`](../../src/utils/preferences.ts) et [`src/hooks/useUiPreferencesContext.ts`](../../src/hooks/useUiPreferencesContext.ts) :
  - `USE_SEED_CATALOG_KEY` actif par défaut (`!== '0'`).
  - `CAMPAIGN_CURVE_CONFIG_KEY` (`terranullius_campaign_curve_v1`) et `CAMPAIGN_INDEX_KEY` (`terranullius_campaign_index_v1`).

### Interface utilisateur (`feat(ui)`)
- Helpers visuels et accessibilité dans [`src/components/CampaignDifficulty.tsx`](../../src/components/CampaignDifficulty.tsx) : badges de paliers (*Recrue*, *Standard*, *Vétéran*, *Critique*, *Suicidaire*) et marqueurs sobres de pics (`▲ PIC`, `▲▲ MAJEUR`, `▲▲ CUMUL`) avec textes dédiés pour lecteurs d'écran (`sr-only` + `aria-label`).
- [`src/pages/SettingsPage.tsx`](../../src/pages/SettingsPage.tsx) : exposition des 6 paramètres de la courbe de difficulté avec bouton de réinitialisation.
- [`src/pages/MissionsPage.tsx`](../../src/pages/MissionsPage.tsx) : remplacement de la liste séquentielle par la campagne dynamique (en-tête « Cartes X-Y · Palier » + « prochaine hausse dans N cartes », reprise sur l'index stocké ou le premier contrat non rempli, grille paginée avec palier, score de dangerosité et marqueurs de pics, lancement inchangé via `getProceduralMission(seed)`), avec repli transparent sur la grille standard si le catalogue est absent ou périmé.
- [`src/pages/HomePage.tsx`](../../src/pages/HomePage.tsx) et [`src/hooks/useGameSession.ts`](../../src/hooks/useGameSession.ts) : affichage du prochain contrat de campagne sur l'accueil et avancement automatique de l'index de campagne lors d'une victoire.

### Tests & Documentation (`test(campagne)`, `docs(campagne)`)
- Tests unitaires dans [`src/game/__tests__/campaign.test.ts`](../../src/game/__tests__/campaign.test.ts) couvrant périodicité `0..200`, cumul à la position `20`, bornage à `5` et repli sur `T5` (6 entrées), variété sans répétition sur `60` et `200` cartes + pénurie, déterminisme, modification de `tierStepMaps = 10` et repli catalogue absent/périmé.
- Tests d'interface et de persistance dans [`src/pages/__tests__/campaignUi.test.ts`](../../src/pages/__tests__/campaignUi.test.ts).
- Spécification complète et exemple `0..60` dans [`docs/campagne-difficulte.md`](../campagne-difficulte.md).

---

## 2. Distribution réelle de la séquence sur 200 cartes

Mesurée sur `public/seed_catalog.json` (`2 015` entrées) avec `DEFAULT_CAMPAIGN_CURVE_CONFIG` (`40 / 10 / 20`, `spikeCumulative = true`) :

- **Total généré** : `200` cartes
- **Seeds uniques** : `200 / 200` (`0` doublon, `0` recyclage)
- **Répétitions consécutives de type** : `0` (`0` relâchement de variété)
- **Replis de palier** : `42` (tous dus à l'épuisement des `6` entrées du palier 5, basculées vers le palier 4)

### Répartition par palier (`0..199`)

| Palier | Libellé | Cartes obtenues | Catalogue disponible |
| :---: | :--- | :---: | :---: |
| `1` | Recrue | `37` | `119` |
| `2` | Standard | `38` | `283` |
| `3` | Vétéran | `38` | `620` |
| `4` | Critique | `81` | `987` |
| `5` | Suicidaire | `6` | `6` |

### Répartition par type de mission (`0..199`)

| Type | Cartes obtenues | Part |
| :--- | :---: | :---: |
| `ASSASSINATION` | `56` | `28.0 %` |
| `KILL_COUNT` | `37` | `18.5 %` |
| `PURGE_ROOM` | `34` | `17.0 %` |
| `DEFEND` | `28` | `14.0 %` |
| `SECURE` | `23` | `11.5 %` |
| `BOX_RETRIEVAL` | `22` | `11.0 %` |

---

## 3. Limites connues

1. **Rareté du palier 5 dans le catalogue actuel (`6` entrées)** : au-delà de la 6e carte visant le palier 5 (à partir de la position `140` avec la courbe par défaut, puis sur l'ensemble du bloc `160..199`), les cartes se replient sur le palier 4 (*Critique*). Un re-baking ultérieur enrichissant le palier 5 corrigera automatiquement ce plafond sans modifier le code de campagne.
2. **Déséquilibre `ASSASSINATION` au palier 1 (`90 / 119`)** : le lissage du type majoritaire permet d'éviter toute répétition consécutive sur tout le palier 1 (`37` cartes), au prix d'une fréquence d'apparition d'`ASSASSINATION` d'environ 1 carte sur 2 en début de campagne.
3. **Vérification serveur d'éligibilité (`checkMissionEligibility`)** : en mode connecté PocketBase, `economy.cjs` borne toujours le `missionNumber` d'une seed à `max(10, highest + 5)`. Comme les seeds du catalogue ont des numéros compris entre `1` et `~3100`, le mode hors-ligne/local fonctionne sans restriction tandis qu'une future évolution serveur devra aligner l'éligibilité sur la campagne.
