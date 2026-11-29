import { getEdgeKey } from './board';
import { getVisibleStealersForMarine } from './pathfinding';
import type { GameState, MissionDef } from './types';

export interface TutorialCoachTip {
  chapterNumber: number;
  totalChapters: number;
  stepNumber: number;
  totalSteps: number;
  title: string;
  instruction: string;
  actionHint: string;
}

/**
 * Les 4 chapitres progressifs du Tutoriel Space Hulk :
 * 1. Manœuvres, Portes & Points de Commandement (sans ennemi)
 * 2. Auspex (Blips), Tir Soutenu & Activation séquentielle
 * 3. État d'Alerte, Désenrayage & Réactions pendant le tour Xenos
 * 4. Spécialistes : Poing Tronçonneur & Lance-Flammes Lourd (débloque le rôle Flamme)
 */
export const TUTORIAL_MISSIONS: readonly MissionDef[] = [
  {
    id: 'tuto1',
    code: 'TUTO I',
    title: 'Manœuvres & Commandement',
    shortObj: "Rejoindre l'Objectif",
    desc: "Chapitre 1/4 (sans ennemi) : apprenez à déplacer un Terminator (4 PA/tour), ouvrir les portes blindées, pivoter dans les angles et convertir vos Points de Commandement en PA supplémentaires.",
    winType: 'REACH_EXIT',
    winTarget: 1,
    catPos: null,
    isTutorial: true,
    tutorialStep: 1,
    purgeRoomCenter: { x: 9, y: 4 },
    squad: { L: 'SERGEANT_SWORD' },
    balance: {
      difficultyBudget: 10,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 0,
      reinforceRampTurn: 99,
      maxBlipSize: 1,
      maxActiveStealers: 0,
      minSpawnDistance: 6,
    },
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 4, 4, 1, 1, 1, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 3, 3, 3, 0],
      [0, 0, 0, 0, 0, 0, 1, 1, 3, 3, 3, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [
      [3, 1, 4, 1],
      [7, 4, 8, 4],
    ],
    marines: [{ x: 2, y: 1, dir: 1 }],
    initialBlips: [],
  },
  {
    id: 'tuto2',
    code: 'TUTO II',
    title: 'Auspex, Tir Soutenu & Mêlée',
    shortObj: 'Éliminer 2 Xenos',
    desc: "Chapitre 2/4 : révélez un écho radar (Blip) en ouvrant une porte, profitez du Tir Soutenu (5+ au lieu de 6+ sur la même cible) et gérez l'ordre d'activation de 2 Terminators.",
    winType: 'KILL_COUNT',
    winTarget: 2,
    catPos: null,
    isTutorial: true,
    tutorialStep: 2,
    squad: { L: 'SERGEANT_SWORD', Z: 'STORM_BOLTER' },
    balance: {
      difficultyBudget: 15,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 0,
      reinforceRampTurn: 99,
      maxBlipSize: 1,
      maxActiveStealers: 4,
      minSpawnDistance: 6,
    },
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0],
      [0, 4, 4, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0],
      [0, 4, 4, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [[2, 3, 3, 3]],
    marines: [
      { x: 2, y: 3, dir: 1 },
      { x: 1, y: 3, dir: 1 },
    ],
    initialBlips: [
      { x: 8, y: 3 },
      { x: 10, y: 1 },
    ],
  },
  {
    id: 'tuto3',
    code: 'TUTO III',
    title: "État d'Alerte & Réactions",
    shortObj: 'Éliminer 3 Xenos',
    desc: "Chapitre 3/4 : verrouillez une salle de tir croisé en État d'Alerte (Overwatch, 2 PA), gérez les fenêtres de Réaction pendant le tour Xenos et désenrayez un Fulgurant bloqué.",
    winType: 'KILL_COUNT',
    winTarget: 3,
    catPos: null,
    isTutorial: true,
    tutorialStep: 3,
    squad: { L: 'SERGEANT_SWORD', Z: 'STORM_BOLTER' },
    balance: {
      difficultyBudget: 20,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 1,
      reinforceRampTurn: 99,
      maxBlipSize: 2,
      maxActiveStealers: 5,
      minSpawnDistance: 7,
    },
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 5, 0],
      [0, 4, 4, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0],
      [0, 4, 4, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [],
    marines: [
      { x: 3, y: 3, dir: 1 },
      { x: 3, y: 2, dir: 1 },
    ],
    initialBlips: [
      { x: 10, y: 1 },
      { x: 11, y: 5 },
    ],
  },
  {
    id: 'tuto4',
    code: 'TUTO IV',
    title: 'Spécialistes : Brèche & Flamme',
    shortObj: 'Purger la Salle (Flamme)',
    desc: "Chapitre 4/4 : pulvérisez une cloison blindée au Poing Tronçonneur, escortez Frère Zael (Lance-Flammes Lourd) et embrasez la Salle de Contrôle pour débloquer définitivement le rôle Spécialiste Flamme !",
    winType: 'PURGE_ROOM',
    winTarget: 1,
    catPos: null,
    isTutorial: true,
    tutorialStep: 4,
    purgeRoomCenter: { x: 10, y: 3 },
    squad: {
      L: 'SERGEANT_SWORD',
      Z: 'HEAVY_FLAMER',
      G: 'CHAINFIST',
    },
    balance: {
      difficultyBudget: 22,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 0,
      reinforceRampTurn: 99,
      maxBlipSize: 2,
      maxActiveStealers: 4,
      minSpawnDistance: 6,
    },
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0],
      [0, 4, 4, 0, 0, 1, 1, 1, 0, 3, 3, 3, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 3, 3, 3, 0],
      [0, 4, 4, 0, 0, 1, 1, 1, 0, 3, 3, 3, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [
      [2, 3, 3, 3],
      [8, 3, 9, 3],
    ],
    marines: [
      { x: 2, y: 2, dir: 1 }, // L : Sgt. Lorenzo
      { x: 1, y: 3, dir: 1 }, // Z : Frère Zael (Lance-Flammes)
      { x: 2, y: 3, dir: 1 }, // G : Frère Goriel (Poing Tronçonneur devant la porte)
    ],
    initialBlips: [{ x: 7, y: 1 }],
  },
];

export function getTutorialMissionByStep(step: number): MissionDef | undefined {
  return TUTORIAL_MISSIONS.find((m) => m.tutorialStep === step);
}

export function getNextTutorialMission(currentMissionId: string): MissionDef | null {
  const idx = TUTORIAL_MISSIONS.findIndex((m) => m.id === currentMissionId);
  if (idx < 0 || idx + 1 >= TUTORIAL_MISSIONS.length) return null;
  return TUTORIAL_MISSIONS[idx + 1];
}

/**
 * Évalue en lecture seule l'état courant d'une partie de tutoriel pour afficher
 * la consigne pas-à-pas exacte correspondant à la progression du joueur sur la carte.
 */
export function getTutorialCoachTip(state: GameState): TutorialCoachTip | null {
  if (!state.started || state.phase === 'GAMEOVER' || !state.mission.isTutorial) {
    return null;
  }

  const totalChapters = TUTORIAL_MISSIONS.length;
  const chapterNumber = state.mission.tutorialStep ?? 1;

  // chap 1 : Manœuvres & Commandement
  if (state.mission.id === 'tuto1') {
    const m = state.marines[0];
    if (!m || !m.alive) return null;
    const d1 = state.doors[getEdgeKey(3, 1, 4, 1)];
    const d2 = state.doors[getEdgeKey(7, 4, 8, 4)];

    if (m.x < 3 && !d1?.open) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 1,
        totalSteps: 4,
        title: 'Avancer (4 PA par tour)',
        instruction:
          'Touchez la case verte devant le Sgt. Lorenzo pour avancer (1 PA). Astuce : tant que le Sergent vit, le bouton « 🎲 Retirer PC » (Équipement) permet de relancer un faible tirage de PC avant votre 1re action.',
        actionHint: 'Cliquez sur la case verte (3, 1)',
      };
    }
    if (!d1?.open) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 2,
        totalSteps: 4,
        title: 'Ouvrir une porte blindée',
        instruction:
          'Une cloison fermée bloque le couloir. Cliquez directement sur la porte devant Lorenzo ou sur « 🚪 Ouvrir » (1 PA, touche E).',
        actionHint: 'Ouvrez la porte devant Lorenzo [E]',
      };
    }
    if (m.y < 4) {
      const outOfAp = m.ap === 0;
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 3,
        totalSteps: 4,
        title: outOfAp
          ? state.cp > 0
            ? 'Dépenser vos Points de Commandement'
            : 'Terminer le tour pour récupérer 4 PA'
          : 'Pivoter dans un angle',
        instruction: outOfAp
          ? state.cp > 0
            ? `Lorenzo est à 0 PA, mais vous avez ${state.cp} PC en réserve ! Cliquez sur « ⚡ +1 PA » (touche C) pour continuer d'avancer ce tour-ci.`
            : 'Plus de PA ni de PC disponibles : cliquez sur « FIN DU TOUR ⏭ » (Espace) pour démarrer un nouveau tour avec 4 PA neufs.'
          : 'Avancez jusqu’au coude Est (6, 1), pivotez à droite avec « ↻ 90° D » (1 PA, touche D), puis descendez vers le Sud.',
        actionHint: outOfAp
          ? state.cp > 0
            ? 'Cliquez sur ⚡ +1 PA [C]'
            : 'Cliquez sur FIN DU TOUR ⏭ [Espace]'
          : 'Avancez au coude puis pivotez ↻ [D]',
      };
    }
    return {
      chapterNumber,
      totalChapters,
      stepNumber: 4,
      totalSteps: 4,
      title: "Sécuriser la Salle d'Objectif",
      instruction: d2?.open
        ? "La voie est libre ! Entrez sur une case dorée « OBJECTIF » pour remporter ce premier chapitre."
        : "Pivotez face à l'Est (« ↺ 90° G », touche Q), ouvrez la seconde porte blindée puis marchez sur une case dorée « OBJECTIF ».",
      actionHint: 'Franchissez la porte et entrez dans OBJECTIF',
    };
  }

  // chap 2 : Auspex, Tir Soutenu & Mêlée
  if (state.mission.id === 'tuto2') {
    const door = state.doors[getEdgeKey(2, 3, 3, 3)];
    const anyVisible = state.marines.some(
      (m) => m.alive && getVisibleStealersForMarine(state, m).length > 0,
    );

    if (!door?.open && state.kills === 0) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 1,
        totalSteps: 3,
        title: 'Révéler un Écho Radar (Blip)',
        instruction:
          "Les cercles verts sur la carte sont des Blips (1 à 3 Genestealers cachés). Ouvrez la porte devant Lorenzo (1 PA) : tout Blip en ligne de vue est immédiatement révélé !",
        actionHint: 'Ouvrez la porte [E] ou clic direct',
      };
    }
    if (anyVisible && state.kills === 0) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 2,
        totalSteps: 3,
        title: 'Tir au Fulgurant & Tir Soutenu',
        instruction:
          "Cliquez sur le Genestealer (ou « 🔥 Tirer » / F, 1 PA : touche sur 6+). Si vous manquez, retirez tout de suite avec le MÊME Terminator : le Tir Soutenu passe à 5+ (56%) ! Utilisez vos PC (+1 PA) au besoin.",
        actionHint: 'Tirez sur le Genestealer visible [F]',
      };
    }
    return {
      chapterNumber,
      totalChapters,
      stepNumber: 3,
      totalSteps: 3,
      title: 'Activation séquentielle & 2e cible',
      instruction:
        "Attention : agir avec un second Terminator clôt définitivement les PA du premier (sauf achat en PC). Avancez, activez « 🛡 Garde » (2 PA) ou « 👁 Alerte » (2 PA) avant la fin du tour et éliminez le 2e Xenos !",
      actionHint: `Xenos éliminés : ${state.kills}/2`,
    };
  }

  // chap 3 : État d'Alerte & Réactions
  if (state.mission.id === 'tuto3') {
    const anyJammed = state.marines.some((m) => m.alive && m.jammed);
    const overwatchCount = state.marines.filter((m) => m.alive && m.overwatch).length;

    if (anyJammed) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 3,
        totalSteps: 3,
        title: 'Fulgurant enrayé !',
        instruction:
          "Un double en tir d'Alerte a enrayé une arme (icône « ! »). Sélectionnez ce Terminator et cliquez sur « 🔧 Désenrayer » (1 PA, touche F), puis remettez-le en Alerte si vous avez 2 PA.",
        actionHint: 'Désenrayez avec 🔧 Désenrayer [F]',
      };
    }
    if (state.phase === 'MARINES' && overwatchCount < 2 && state.kills === 0) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 1,
        totalSteps: 3,
        title: "Verrouiller en État d'Alerte (Overwatch)",
        instruction:
          "Vos 2 Terminators couvrent la salle en tirs croisés ! Activez « 👁 Alerte » (2 PA, touche O) sur Lorenzo PUIS sélectionnez le 2e Marine [2] et activez aussi son Alerte avant de finir le tour.",
        actionHint: `Marines en Alerte : ${overwatchCount}/2 [O]`,
      };
    }
    return {
      chapterNumber,
      totalChapters,
      stepNumber: 2,
      totalSteps: 3,
      title: 'Laisser l’essaim charger dans votre piège',
      instruction:
        "Lancez « FIN DU TOUR ⏭ ». Pendant le tour Xenos, vos Marines en Alerte tirent à chaque pas ennemi en vue ! Si une bannière Réaction / Alertes croisées s'ouvre, validez le tir ou dépensez 1 PC.",
      actionHint: `Tenez la position — Xenos : ${state.kills}/3`,
    };
  }

  // chap 4 : Spécialistes (Poing Tronçonneur & Lance-Flammes Lourd)
  if (state.mission.id === 'tuto4') {
    const firstDoor = state.doors[getEdgeKey(2, 3, 3, 3)];
    const secondDoor = state.doors[getEdgeKey(8, 3, 9, 3)];
    const flamer = state.marines.find((m) => m.alive && m.isFlamer);

    if (firstDoor && !firstDoor.destroyed && !firstDoor.open) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 1,
        totalSteps: 3,
        title: 'Brèche au Poing Tronçonneur',
        instruction:
          "Sélectionnez Frère Goriel (G, Poing Tronçonneur) placé devant la porte et cliquez sur « 🪓 Enfoncer » (1 PA, touche F) : contrairement aux autres Marines, il détruit définitivement toute porte fermée à 100% !",
        actionHint: 'Sélectionnez G [3] puis 🪓 Enfoncer [F]',
      };
    }
    if (!secondDoor?.open || (flamer && flamer.x < 4)) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 2,
        totalSteps: 3,
        title: 'Escorter le Spécialiste Flamme',
        instruction:
          "Dégagez la salle centrale, ouvrez la porte de la Salle de Contrôle à l'Est et avancez Frère Zael (Z, Lance-Flammes Lourd). Protégez-le : il ne peut pas se mettre en Alerte et sa mort cause la défaite !",
        actionHint: 'Ouvrez l’accès Est et avancez Zael (Z)',
      };
    }
    return {
      chapterNumber,
      totalChapters,
      stepNumber: 3,
      totalSteps: 3,
      title: 'Purifier au Lance-Flammes Lourd',
      instruction:
        state.targetMode === 'FLAMER'
          ? 'Ciblage actif : cliquez maintenant sur une case dorée « PURGE » dans la Salle de Contrôle (à 6 cases max en vue) pour tout embraser !'
          : 'Sélectionnez Frère Zael (Z) avec au moins 2 PA (utilisez ⚡ +1 PA si besoin), cliquez sur « 🔥 Flamme » [F], puis visez une case « PURGE » !',
      actionHint:
        state.targetMode === 'FLAMER'
          ? 'Cliquez sur une case PURGE'
          : 'Sélectionnez Z [2] -> 🔥 Flamme [F]',
    };
  }

  return null;
}
