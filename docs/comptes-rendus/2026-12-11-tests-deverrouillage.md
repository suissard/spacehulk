# Compte rendu — Remise au vert des tests après le déverrouillage progressif

- **Branche** : `fix/tests-deverrouillage` (depuis `main` = `ff06494`)
- **Date** : 2026-12-11
- **État initial mesuré** : `Test Files 3 failed | 112 passed (115)` — `Tests 4 failed | 799 passed (803)`
- **État final mesuré** : `Test Files 116 passed (116)` — `Tests 818 passed (818)`

---

## Journal des commits

| Étape | Hash | Message |
| --- | --- | --- |
| 1 | `13affe4` | `fix(sync): purger terranullius_unlock_all_ui_v1 à la déconnexion et étendre A23` |
| 2 | `df7d2ad` | `fix(ui): prendre en compte shopProgression et les données existantes dans navUnlocks` |
| 3 | `b543655` | `fix(test): couvrir états verrouillé/débloqué/unlockAllUi et cohérence des jalons` |
| 4 | `410e2bf` | `feat(test): ajouter non-régression des drapeaux de déblocage avec stockages alternatifs` |
| 5 | *(commit courant)* | `docs: publier le compte-rendu de remise au vert des tests de déverrouillage` |

---

## Analyse des 4 échecs initiaux : produit vs test

| # | Test en échec | Cause mesurée | Nature & action |
| --- | --- | --- | --- |
| 1 | `src/net/__tests__/syncMerge.test.ts` — `couvre l’intégralité des clés localStorage de session déclarées dans src/ (A23)` | La clé `terranullius_unlock_all_ui_v1` ajoutée dans [preferences.ts](file:///home/admini/spacehulk/src/utils/preferences.ts) n’était pas déclarée dans `SESSION_STORAGE_KEYS` de [syncMerge.ts](file:///home/admini/spacehulk/src/net/syncMerge.ts) : le mode « tout afficher » survivait à `purgeSessionStorage()` lors d’une déconnexion. | **Défaut produit corrigé** : export de `UNLOCK_ALL_UI_KEY`, ajout dans `SESSION_STORAGE_KEYS` et documentation JSDoc ; extension du test A23 dans [syncMerge.test.ts](file:///home/admini/spacehulk/src/net/__tests__/syncMerge.test.ts) tout en conservant le scan automatique strict. |
| 2 | `src/pages/__tests__/individualsPages.test.ts` — `affiche le vivier de Ferrailleurs, les affinités et la comparaison dans SquadPage` | `SquadRosterSection` masque désormais le vivier sous `navUnlocks.squadIndividuals` (palier contrat #5). Le test rendait `SquadPage` à progression nulle (`0` contrat). | **Comportement produit volontaire — test adapté et renforcé** : vérification de l’absence à progression nulle, de la présence complète au contrat #5 (avec armures/ravitaillement C#4 mais sans modèles C#6), et de l’affichage intégral sous `unlockAllUi`. |
| 3 | `src/pages/__tests__/timelinePage.test.ts` — `HomePage affiche la barre compacte…` | La frise d’accueil est désormais conditionnée par `navUnlocks.homeTimeline` (`completedContracts > 0 \|\| completedTutorials > 0`). Le test rendait `HomePage` à progression nulle. | **Comportement produit volontaire — test adapté et renforcé** : vérification de l’absence à progression nulle, du déblocage dès 1 module de formation (`tuto1`) ou 1 contrat (`proc:1`) avec fenêtre glissante exacte, et de l’affichage sous `unlockAllUi`. |
| 4 | `src/pages/__tests__/timelinePage.test.ts` — `TimelinePage (/chronologie) affiche le rail en tête…` | `ROLE_UNLOCK_SCHEDULE` est passé de 13 à 19 paliers distincts (17 seuils d’équipements de `0` à `30` + 2 seuils boutique `3` et `5`). Le littéral `13` était codé en dur. | **Comportement produit volontaire — test adapté et renforcé** : assertion de cohérence calcul/rendu (`groupTimelineMilestones(allItems).length`), unicité de chaque `data-milestone-node` sans doublon ni oubli, couverture des paliers conditionnés (`tuto4` anticipé vs `5` contrats), et test séparé expliquant les `19` paliers (`17 + 2`). |

---

## Prévention des régressions d’accessibilité de contenu (stockages alternatifs)

L’audit des cinq nouveaux drapeaux (`homeResources`, `homeTimeline`, `squadArmors`, `squadIndividuals`, `squadPresets`) dans [navUnlocks.ts](file:///home/admini/spacehulk/src/domain/navUnlocks.ts) et [useNavUnlocks.ts](file:///home/admini/spacehulk/src/hooks/useNavUnlocks.ts) a mis en évidence plusieurs risques de masquage pour un joueur légitime dont les données existent déjà ailleurs que dans `PROGRESSION_STORAGE_KEY` :

1. **`shopProgression` ignoré** : en mode connecté/hors-ligne, les contrats validés côté serveur (`serverState.validatedMissions` dans `EconomyContext`) pouvaient être présents alors que `progression` locale était vide ou en retard. `useNavUnlocks` fusionne désormais les clés de `progression.completed` et `shopProgression.completed`.
2. **Modèles d’escouade déjà sauvegardés** : `terranullius_squad_presets_v1` n’est pas purgé à la déconnexion. `hasSquadPresets` garde `SquadPresetsPanel` atteignable si au moins un modèle existe.
3. **Armures/stock déjà présents** : `hasExistingArmorsOrSupplies` conserve l’accès aux châssis et au ravitaillement si `armorStock` ou `kitStock` est non nul, ou si `squadArmors` contient une armure autre que le défaut associé à l’arme (sans débloquer prématurément `squadArmors` quand `TORCH_PURGER` s’apparie simplement avec `HEAVY`).
4. **Historique du vivier de Ferrailleurs** : `hasIndividualsHistory` débloque le vivier si `rotationEpoch > 0` ou si un titulaire initial a déjà été remplacé par une recrue du vivier.
5. **Activité économique / ressources** : `homeTimeline` s’affiche aussi dès qu’une activité économique (`balance > 0` ou `purchasedCount > 0`) ou un stock de ressources (`totalResources > 0`) existe.

Ces cas ainsi que les anciens contrats `classic:*` et l’accessibilité directe par URL (`/escouade`, `/atelier`, `/chronologie`, `/archives`) sont couverts par [navUnlocks.test.ts](file:///home/admini/spacehulk/src/domain/__tests__/navUnlocks.test.ts) et [navUnlocksRegression.test.ts](file:///home/admini/spacehulk/src/pages/__tests__/navUnlocksRegression.test.ts).

---

## Vérifications exécutées

- `npm run lint` : succès (code 0, aucune erreur ESLint).
- `npm test` : **116 fichiers passés / 116**, **818 tests passés / 818** (54,16 s).
- `npm run build` : succès (`build:hooks` + `tsc -b` + `vite build`, 1 313 modules transformés, PWA générée).
