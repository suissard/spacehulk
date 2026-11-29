# Conception — Accueil, Boutique, Code couleur sémantique et Stabilité de mise en page

Document décisionnel pour l'évolution de Space Hulk (React + TypeScript + Vite + PWA) vers une ergonomie de jeu mobile moderne : zéro saut de mise en page, identité chromatique cohérente des actions, écran d'accueil hub et boutique non-pay-to-win persistée localement.

---

## 1. Audit de l'instabilité de mise en page

| Zone | Fichier : ligne | Cause du saut | Correctif retenu |
| :--- | :--- | :--- | :--- |
| Badge de phase HUD | `src/components/Hud.tsx:133-139` | Largeur automatique selon le libellé (`MARINES` / `XENOS` / `VICTOIRE` / `VOTRE TOUR` / `TOUR XENOS`) qui décale le bloc mission. | Largeur minimale réservée (`min-w-[82px]` compact, `min-w-[106px]` medium/wide) + `text-center`. |
| Badge « Hors ligne » HUD | `src/components/Hud.tsx:141-150` | Monté/démonté conditionnellement dans le flux flex principal, poussant code et objectif de mission. | Positionnement absolu discret (`top-0.5 right-1`) ou emplacement hors flux principal sans décaler les éléments voisins. |
| Compteurs HUD & bouton `⏩` | `src/components/Hud.tsx:189-226,259-269` | Chiffres non tabulaires (`9` → `10`, `1/12` → `10/12`) + bouton `⏩` monté uniquement pendant `STEALERS` qui décale les compteurs et outils. | `.sh-tabular` (`font-variant-numeric: tabular-nums`), largeurs réservées (`min-w-[54px]` Tour, `min-w-[48px]` PC, `min-w-[62px]` Temps), suppression du bouton `⏩` redondant dans le HUD (conservé dans le panneau Xenos). |
| Fiche Terminator & pilule PA | `src/components/SquadBar.tsx:30,66-90` | Badge d'état (`PRÊT` / `PORTE C.A.T.`) à largeur libre ; `pipSlots = Math.max(4, apCount)` ajoute 1 à 2 barres quand un PC est dépensé ; compteur PA non tabulaire ; nom/arme sans `title`. | Badge d'état à largeur fixe (`min-w-[88px] max-w-[88px] text-center truncate`), toujours 4 barres PA fixes (`getFixedApPipCount`), `sh-tabular` + `min-w-[4.5ch] text-right`, `title` complet. |
| Puces d'escouade | `src/components/SquadBar.tsx:134-171` | `u.ap` sans `tabular-nums` et icône d'état (`●`/`👁`/`🛡`/`!`) de largeur variable. | Hauteur fixe `h-[54px]`, `sh-tabular` sur PA, slot d'icône fixe `w-4 h-4 inline-flex items-center justify-center`. |
| Pavé de commandes tactiques (cause majeure mobile) | `src/components/MobileControls.tsx:311-538` | Aucune hauteur minimale sur le conteneur : passer de 1 à 6 boutons, au bandeau `skip-ai` ou au message `0 PA` modifie la hauteur de `.sh-sidebar`, déclenche le `ResizeObserver` (`src/components/Board.tsx:196-199`) et redimensionne le plateau. De plus, `.tac-btn` passe à la ligne et `showSpendCp`/`showUndo` font varier la largeur de `FIN DU TOUR`. | Hauteur réservée stable (`min-h-[176px] lg:min-h-[212px]`), zone haute (`min-h-[112px]`) + zone basse (`min-h-[50px]`), boutons `.sh-btn--tac` à hauteur fixe (`50px`), `sh-tabular` et troncature 1 ligne avec `title`/`data-tooltip`. |
| Contrôles de zoom plateau | `src/components/Board.tsx:554-594` | Boutons `−` et `+` montés/démontés selon `zoomLevel`, déplaçant le bouton central `1×`/`1.4×` sous le doigt à chaque tap. | Conserver les 3 boutons montés en permanence avec `ariaDisabled` aux bornes et largeur fixe `min-w-[44px]` + `sh-tabular`. |
| Cartes & briefing Missions | `src/components/MissionsDialog.tsx:231-240,391-419,572-605,622-650,657-762` | Badges `✓`/`✓ Validé` conditionnels sur les cartes et bloc `curRecord` monté/démonté dans le briefing qui fait sauter le bouton Déployer. | Cartes à hauteur fixe (`h-[72px]`, `h-[64px]`, `h-[54px]`), emplacement badge réservé (`invisible`/`visible`), fiche briefing `min-h-[196px]` avec ligne pied toujours rendue (record ou gain estimé `⚜`). |
| Cartes de rôles Éditeur | `src/components/PaintWorkshopDialog.tsx:588-675` | Cartes de rôles sans hauteur fixe et bloc d'exigence verrouillée monté/démonté dans la fiche détail. | Cartes `h-[64px]`, panneau détail `min-h-[180px]`, compteurs tabulaires. |
| Superposition Toasts / Zoom | `src/components/Toasts.tsx:14-29` | Toast placé en `bottom-3` sans hauteur réservée, chevauche le zoom (`bottom-2.5`) à 390 px de large. | Décalage `bottom-14 sm:bottom-3` et `min-h-[38px]` sans débordement horizontal. |

---

## 2. Système de couleurs sémantiques

Tous les boutons s'appuient sur le composant unique `ActionButton` et 6 variantes sémantiques. Chaque couple texte/fond respecte un contraste **≥ 4,5:1** (WCAG 2.1 AA) sur les 3 états (repos, survol/focus, désactivé).

| Token (`variant`) | Usage exclusif dans toute l'app | Repos (fond / texte) | Contraste repos | Survol & Focus (fond / texte) | Contraste survol | Désactivé (fond / texte) | Contraste désactivé | Bordure |
| :--- | :--- | :--- | :---: | :--- | :---: | :--- | :---: | :--- |
| `combat` (rouge) | Tirer, Assaut CàC, Enfoncer porte, Feu d'alerte croisée, Abandonner mission, Forcer rechargement, Tout réinitialiser | `#991b1b` / `#ffffff` | **8,31:1** | `#b91c1c` / `#ffffff` | **6,47:1** | `#2e1215` / `#e5a3a8` | **8,35:1** | `#ef4444` |
| `deplacement` (bleu) | Pivots 90° G/D, Échelle, Ouvrir/Fermer porte, Donner C.A.T., Appliquer cosmétique à l'escouade | `#1e40af` / `#ffffff` | **8,72:1** | `#1d4ed8` / `#ffffff` | **6,70:1** | `#13203b` / `#a9c5f5` | **9,24:1** | `#60a5fa` |
| `defense` (ambre) | État d'Alerte, Position de Garde, Désenrayer, Recharger, Retirer PC, `+1 PA` (PC), **Fin de tour**, Mettre à jour | `#92400e` / `#ffffff` | **7,09:1** | `#b45309` / `#ffffff` | **5,02:1** | `#33200e` / `#ecc794` | **9,72:1** | `#f59e0b` |
| `special` (violet) | Lance-Flammes Lourd, Pouvoirs Psi (Prescience, Barrière, Tempête, Tempête de section), Accélérer tour Xenos, Escouade aléatoire | `#6d28d9` / `#ffffff` | **7,10:1** | `#7c3aed` / `#ffffff` | **5,70:1** | `#24163d` / `#cbb5f7` | **9,14:1** | `#a78bfa` |
| `valider` (vert) | **JOUER** (accueil), Déployer / Lancer l'entraînement, Acheter / Confirmer en boutique, Appliquer escouade, Mission/Tuto suivant, Installer PWA | `#166534` / `#ffffff` | **7,13:1** | `#15803d` / `#ffffff` | **5,02:1** | `#102b1c` / `#9ad6b0` | **9,12:1** | `#4ade80` |
| `neutre` (gris) | Navigation (Accueil, Missions, Camp, Boutique, Escouade, Paramètres, Codex, Journal), Annuler, Fermer, Passer réaction, Pause, Vitesse IA, Zoom, Placement auto | `#334155` / `#f8fafc` | **9,90:1** | `#475569` / `#f8fafc` | **7,24:1** | `#1a2332` / `#9fb0c5` | **7,13:1** | `#64748b` |

**Décision sur « Fin de tour »** : classé en **`defense` (ambre)** en permanence. Terminer son tour bascule l'escouade en phase défensive (Alertes/Garde/Réactions) face au tour Genestealer. Lorsqu'il ne reste plus ni PA ni PC (`readyToEndTurn`), le bouton ajoute un anneau lumineux `.sh-btn--active` sans changer de variante sémantique.

**Accessibilité des boutons indisponibles** : les actions tactiques ou achats indisponibles qui doivent rester annonçables et explicatifs utilisent `aria-disabled="true"` (conservant le focus clavier et le clic vers un toast/bandeau explicatif), avec des couleurs désactivées explicites à ≥ 7,1:1 au lieu d'une opacité réduite illisible.

---

## 3. Arborescence d'écrans

```text
Accueil (HomeScreen)
├── Bandeau reprise partie active (si started && !GAMEOVER) ──▶ Plateau tactique
├── Bandeau « Prochaine mission » (objectif, palier, gain ⚜, JOUER) ──▶ Plateau tactique
├── Progression : Tutoriel x/4 · Rôles x/8 · Missions réussies · Solde ⚜
├── Raccourcis :
│   ├── Camp d'entraînement (OnboardingDialog — Tutoriel I–IV + rôles)
│   ├── Missions (MissionsDialog — Tutoriel / Procédurales / Classiques)
│   ├── Boutique (ShopDialog — Rôles / Armes / Apparences)
│   ├── Escouade (PaintWorkshopDialog — Armes, noms & Chapitres)
│   ├── Paramètres (SettingsDialog — Mode épuré, audio, PWA)
│   └── Codex (RulesDialog — Règles strictes & raccourcis)
└── État PWA discret (si non installée : Installer / Safari iOS / Hors ligne prêt)

Plateau tactique (Hud + Board + SquadBar + MobileControls)
├── Bouton 🏠 Accueil (retour non destructif, sauvegarde conservée)
├── Bouton 🛒 Boutique · ⚔️ Escouade · 🗺️ Missions · 📜 Journal · 📖 Codex · ⚙️ Paramètres
└── Fin de partie (EndDialog) ──▶ Gains ⚜ + Mission suivante / Rejouer / Missions / Accueil
```

---

## 4. Économie de la boutique

- **Monnaie** : **Sceaux de Pureté (`⚜`)**.
- **Persistance** : `localStorage` sous la clé versionnée `spacehulk_economy_v1` (`{ version: 1, balance, totalEarned, purchasedIds }`), tolérant JSON corrompu, version inconnue, champs invalides ou erreurs de quota. Aucun serveur, aucun achat réel.
- **Gains (victoire uniquement)** :
  - Tutoriel (I–IV) : `25 ⚜` à la 1re réussite, `5 ⚜` si rejoué.
  - Mission classique : `60 ⚜` à la 1re réussite, `20 ⚜` si rejouée.
  - Mission procédurale (palier 1 à 5) : `40 + tier * 15 ⚜` (`55` à `115 ⚜`) à la 1re réussite ; `Math.round(base * 0.35)` si rejouée.
  - Bonus de performance (hors tutoriel) : `+15 ⚜` si escouade intacte (`marinesAlive === squadTotal`) + `2 ⚜` par Xenos abattu (plafonné à `+30 ⚜`).
- **Règle non-pay-to-win** :
  1. Zéro statistique ou avantage numérique vendu (aucun bonus de PA, PC, portée ou jet de dé).
  2. Les 6 rôles déblocables sont **tous** accessibles gratuitement via `src/game/unlocks.ts` (victoires) ; la boutique permet seulement un déblocage anticipé avec les Sceaux gagnés en jouant, et marque automatiquement « Possédé » tout rôle déjà débloqué par victoires.
  3. Les catégories *Armes* et *Apparences* sont 100 % cosmétiques (recouloration SVG des 5 zones d'arme ou des 19 zones d'armure de Chapitre).
- **Catalogue (14 articles)** :
  - **Rôles (6)** :
    - `role:HEAVY_FLAMER` — Spécialiste Flamme (`75 ⚜`, prérequis : `0` niv.)
    - `role:CHAINFIST` — Brèche Tronçonneur (`110 ⚜`, prérequis : `0` niv.)
    - `role:ASSAULT_CANNON` — Arme Lourde (`150 ⚜`, prérequis : `1` niv.)
    - `role:LIGHTNING_CLAWS` — Assaut Griffes Éclair (`200 ⚜`, prérequis : `2` niv.)
    - `role:THUNDER_HAMMER` — Bouclier & Marteau (`260 ⚜`, prérequis : `3` niv.)
    - `role:LIBRARIAN` — Archiviste Psyker (`340 ⚜`, prérequis : `4` niv.)
  - **Armes (4 finitions cosmétiques)** :
    - `weapon:bolter-or` — Dorure Relique (`60 ⚜`, `0` niv.)
    - `weapon:plasma-emeraude` — Champ Émeraude (`90 ⚜`, `1` niv.)
    - `weapon:pyro-forge` — Forge Pyroclaste (`120 ⚜`, prérequis rôle `HEAVY_FLAMER`)
    - `weapon:warp-amethyste` — Relique Warp Améthyste (`160 ⚜`, prérequis rôle `LIBRARIAN`)
  - **Apparences (4 Chapitres exclusifs, en plus des 10 gratuits)** :
    - `skin:sanguinary-gold` — Garde Sanguinienne (`80 ⚜`, `0` niv.)
    - `skin:death-company` — Compagnie de la Mort (`110 ⚜`, `1` niv.)
    - `skin:legion-damned` — Légion des Damnés (`150 ⚜`, `3` niv.)
    - `skin:custodes-auramite` — Auramite Impériale (`220 ⚜`, `5` niv.)
