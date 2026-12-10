import { getEdgeKey } from './board';
import { LOOT_CATALOG } from './lootCatalog';
import { computeMissionCreaturePoolSpec } from './noise';
import { getVisibleSporedForSalvager } from './pathfinding';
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
 * Les 5 modules progressifs du Chantier d'Instruction Terra Nullius :
 * 1. Manœuvres, Sas & Points de Commandement (sans menace)
 * 2. Lidar (Échos), Tir Soutenu & Activation séquentielle
 * 3. État d'Alerte, Désenrayage & Réactions pendant la phase Sporulée
 * 4. Spécialistes : Scie de Brèche & Chalumeau Purgeur (débloque le rôle Thermique)
 * 5. Bruit, Soudure de sas & Extraction de butin
 */
const RAW_TUTORIAL_MISSIONS: readonly MissionDef[] = [
  {
    id: 'tuto1',
    code: 'TUTO I',
    title: 'Manœuvres & Commandement',
    shortObj: "Rejoindre l'Objectif",
    desc: "Module 1/5 (zone saine) : apprenez à déplacer un Ferrailleur (4 PA/tour), ouvrir les sas étanches, pivoter dans les angles et convertir vos Points de Commandement en PA supplémentaires.",
    winType: 'REACH_EXIT',
    winTarget: 1,
    blackBoxPos: null,
    isTutorial: true,
    tutorialStep: 1,
    purgeRoomCenter: { x: 9, y: 4 },
    squad: { L: 'FOREMAN_CUTTER' },
    balance: {
      difficultyBudget: 10,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 0,
      reinforceRampTurn: 99,
      maxBlipSize: 1,
      maxActiveSpored: 0,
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
    salvagers: [{ x: 2, y: 1, dir: 1 }],
    initialBlips: [],
  },
  {
    id: 'tuto2',
    code: 'TUTO II',
    title: 'Lidar, Tir Soutenu & Mêlée',
    shortObj: 'Abattre 2 Sporulés',
    desc: "Module 2/5 : révélez un écho Lidar en ouvrant un sas, profitez du bonus de Tir Soutenu sur la même cible et gérez l'ordre d'activation de 2 Ferrailleurs.",
    winType: 'KILL_COUNT',
    winTarget: 2,
    blackBoxPos: null,
    isTutorial: true,
    tutorialStep: 2,
    squad: { L: 'FOREMAN_CUTTER', Z: 'HEAVY_RIVETER' },
    balance: {
      difficultyBudget: 15,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 0,
      reinforceRampTurn: 99,
      maxBlipSize: 1,
      maxActiveSpored: 4,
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
    salvagers: [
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
    shortObj: 'Abattre 3 Sporulés',
    desc: "Module 3/5 : verrouillez une baie en tir croisé grâce à l'État d'Alerte (2 PA), gérez les fenêtres de Réaction pendant la phase Sporulée et débloquez un Rivetier enrayé.",
    winType: 'KILL_COUNT',
    winTarget: 3,
    blackBoxPos: null,
    isTutorial: true,
    tutorialStep: 3,
    squad: { L: 'FOREMAN_CUTTER', Z: 'HEAVY_RIVETER' },
    balance: {
      difficultyBudget: 20,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 1,
      reinforceRampTurn: 99,
      maxBlipSize: 2,
      maxActiveSpored: 5,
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
    salvagers: [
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
    title: 'Spécialistes : Brèche & Chalumeau',
    shortObj: 'Purger la Baie (Chalumeau)',
    desc: "Module 4/5 : découpez un sas bloqué à la Scie de Brèche, escortez Zora (Chalumeau Purgeur) et incinérez la Baie des Réacteurs pour certifier définitivement le rôle Opérateur Thermique !",
    winType: 'PURGE_ROOM',
    winTarget: 1,
    blackBoxPos: null,
    isTutorial: true,
    tutorialStep: 4,
    purgeRoomCenter: { x: 10, y: 3 },
    squad: {
      L: 'FOREMAN_CUTTER',
      Z: 'TORCH_PURGER',
      G: 'BREACH_SAW',
    },
    balance: {
      difficultyBudget: 22,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 0,
      reinforceRampTurn: 99,
      maxBlipSize: 2,
      maxActiveSpored: 4,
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
    salvagers: [
      { x: 2, y: 2, dir: 1 }, // L : Chef Lask
      { x: 1, y: 3, dir: 1 }, // Z : Zora (Chalumeau Purgeur)
      { x: 2, y: 3, dir: 1 }, // G : Gordo (Scie de Brèche devant le sas)
    ],
    initialBlips: [{ x: 7, y: 1 }],
  },
  {
    id: 'tuto5',
    code: 'TUTO V',
    title: 'Bruit, Soudure & Butin',
    shortObj: "Extraire le butin vers l'Objectif",
    desc: "Module 5/5 : surveillez la jauge de Bruit et le vivier de renforts, soudez un sas pour verrouiller un couloir latéral et ramassez une caisse de butin avant de rejoindre la sortie.",
    winType: 'REACH_EXIT',
    winTarget: 1,
    blackBoxPos: null,
    isTutorial: true,
    tutorialStep: 5,
    squad: { L: 'FOREMAN_CUTTER', Z: 'HEAVY_RIVETER' },
    balance: {
      difficultyBudget: 20,
      tier: 1,
      maxTurns: null,
      cpBonus: 2,
      reinforcePerTurn: 1,
      reinforceRampTurn: 99,
      maxBlipSize: 1,
      maxActiveSpored: 3,
      minSpawnDistance: 6,
    },
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 5, 0],
      [0, 4, 4, 0, 0, 1, 0, 0, 0, 3, 3, 3, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 3, 3, 3, 0],
      [0, 4, 4, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [
      [5, 1, 5, 2],
      [8, 3, 9, 3],
    ],
    salvagers: [
      { x: 2, y: 3, dir: 1 },
      { x: 1, y: 3, dir: 1 },
    ],
    initialBlips: [{ x: 8, y: 1 }],
    loot: [
      {
        id: 'tuto5-loot-1',
        kind: 'SAMPLE',
        x: 5,
        y: 3,
        value: LOOT_CATALOG.SAMPLE.value,
      },
    ],
  },
];

export const TUTORIAL_MISSIONS: readonly MissionDef[] = RAW_TUTORIAL_MISSIONS.map((mission) => ({
  ...mission,
  creaturePool: computeMissionCreaturePoolSpec(mission),
}));

export function getTutorialMissionByStep(step: number): MissionDef | undefined {
  return TUTORIAL_MISSIONS.find((m) => m.tutorialStep === step);
}

export function getNextTutorialMission(currentMissionId: string): MissionDef | null {
  const idx = TUTORIAL_MISSIONS.findIndex((m) => m.id === currentMissionId);
  if (idx < 0 || idx + 1 >= TUTORIAL_MISSIONS.length) return null;
  return TUTORIAL_MISSIONS[idx + 1];
}

/**
 * Évalue en lecture seule l'état courant d'une partie d'instruction pour afficher
 * la consigne pas-à-pas exacte correspondant à la progression du joueur sur la carte.
 */
export function getTutorialCoachTip(state: GameState): TutorialCoachTip | null {
  if (!state.started || state.phase === 'GAMEOVER' || !state.mission.isTutorial) {
    return null;
  }

  const totalChapters = TUTORIAL_MISSIONS.length;
  const chapterNumber = state.mission.tutorialStep ?? 1;

  // module 1 : Manœuvres & Commandement
  if (state.mission.id === 'tuto1') {
    const s = state.salvagers[0];
    if (!s || !s.alive) return null;
    const d1 = state.doors[getEdgeKey(3, 1, 4, 1)];
    const d2 = state.doors[getEdgeKey(7, 4, 8, 4)];

    if (s.x < 3 && !d1?.open) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 1,
        totalSteps: 4,
        title: 'Avancer (4 PA par tour)',
        instruction:
          'Touchez la case cyan devant Chef Lask pour avancer (1 PA). Astuce : chaque tour, l’escouade reçoit autant de PC que de membres en vie, +1 ; dépensez-les pour gagner des PA.',
        actionHint: 'Cliquez sur la case cyan (3, 1)',
      };
    }
    if (!d1?.open) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 2,
        totalSteps: 4,
        title: 'Ouvrir un sas étanche',
        instruction:
          'Un sas fermé bloque la coursive. Cliquez directement sur le sas devant Lask ou sur « 🚪 Ouvrir » (1 PA, touche E).',
        actionHint: 'Ouvrez le sas devant Lask [E]',
      };
    }
    if (s.y < 4) {
      const outOfAp = s.ap === 0;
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
            ? `Lask est à 0 PA, mais vous avez ${state.cp} PC en réserve ! Cliquez sur « ⚡ +1 PA » (touche C) pour continuer d'avancer ce tour-ci.`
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
      title: "Sécuriser la Baie d'Objectif",
      instruction: d2?.open
        ? "La voie est libre ! Entrez sur une case ambre « OBJECTIF » pour valider ce premier module."
        : "Pivotez face à l'Est (« ↺ 90° G », touche Q), ouvrez le second sas puis marchez sur une case ambre « OBJECTIF ».",
      actionHint: 'Franchissez le sas et entrez dans OBJECTIF',
    };
  }

  // module 2 : Lidar, Tir Soutenu & Mêlée
  if (state.mission.id === 'tuto2') {
    const door = state.doors[getEdgeKey(2, 3, 3, 3)];
    const anyVisible = state.salvagers.some(
      (s) => s.alive && getVisibleSporedForSalvager(state, s).length > 0,
    );

    if (!door?.open && state.kills === 0) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 1,
        totalSteps: 3,
        title: 'Révéler un Écho Lidar',
        instruction:
          "Les signaux verts sur la carte sont des Échos (1 à 3 Sporulés dissimulés). Ouvrez le sas devant Lask (1 PA) : tout Écho en ligne de vue est immédiatement identifié !",
        actionHint: 'Ouvrez le sas [E] ou clic direct',
      };
    }
    if (anyVisible && state.kills === 0) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 2,
        totalSteps: 3,
        title: 'Tir au Rivetier & Tir Soutenu',
        instruction:
          "Cliquez sur le Sporulé (ou « 🔥 Tirer » / F, 1 PA). Si vous tirez une seconde fois sur la MÊME cible avec le même Ferrailleur, le Tir Soutenu augmente vos chances de toucher ! Utilisez vos PC (+1 PA) au besoin.",
        actionHint: 'Tirez sur le Sporulé visible [F]',
      };
    }
    return {
      chapterNumber,
      totalChapters,
      stepNumber: 3,
      totalSteps: 3,
      title: 'Activation séquentielle & 2e cible',
      instruction:
        "Attention : agir avec un second Ferrailleur clôt définitivement les PA du premier (sauf achat en PC). Avancez, abattez le 2e Sporulé, puis activez « 🛡 Garde » (2 PA) ou « 👁 Alerte » (2 PA) : une posture clôt l'activation du Ferrailleur !",
      actionHint: `Sporulés abattus : ${state.kills}/2`,
    };
  }

  // module 3 : État d'Alerte & Réactions
  if (state.mission.id === 'tuto3') {
    const anyJammed = state.salvagers.some((s) => s.alive && s.jammed);
    const overwatchCount = state.salvagers.filter((s) => s.alive && s.overwatch).length;

    if (anyJammed) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 3,
        totalSteps: 3,
        title: 'Rivetier enrayé !',
        instruction:
          "Un double en tir d'Alerte a bloqué un percuteur (icône « ! »). Sélectionnez ce Ferrailleur et cliquez sur « 🔧 Désenrayer » (1 PA, touche F), puis remettez-le en Alerte si vous avez 2 PA.",
        actionHint: 'Désenrayez avec 🔧 Désenrayer [F]',
      };
    }
    if (state.phase === 'SALVAGERS' && overwatchCount < 2 && state.kills === 0) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 1,
        totalSteps: 3,
        title: "Verrouiller en État d'Alerte",
        instruction:
          "Vos 2 Ferrailleurs couvrent la baie en tirs croisés ! Activez « 👁 Alerte » (2 PA, touche O) sur Lask PUIS sélectionnez le 2e Ferrailleur [2] et activez aussi son Alerte avant de finir le tour.",
        actionHint: `Ferrailleurs en Alerte : ${overwatchCount}/2 [O]`,
      };
    }
    return {
      chapterNumber,
      totalChapters,
      stepNumber: 2,
      totalSteps: 3,
      title: 'Laisser les Sporulés charger dans votre piège',
      instruction:
        "Lancez « FIN DU TOUR ⏭ ». Pendant la phase Sporulée, vos Ferrailleurs en Alerte tirent à chaque pas ennemi en vue ! Si une bannière Réaction / Alertes croisées s'ouvre, validez le tir ou dépensez 1 PC.",
      actionHint: `Tenez la position — Sporulés : ${state.kills}/3`,
    };
  }

  // module 4 : Spécialistes (Scie de Brèche & Chalumeau Purgeur)
  if (state.mission.id === 'tuto4') {
    const firstDoor = state.doors[getEdgeKey(2, 3, 3, 3)];
    const secondDoor = state.doors[getEdgeKey(8, 3, 9, 3)];
    const torch = state.salvagers.find((s) => s.alive && s.isTorch);

    if (firstDoor && !firstDoor.destroyed && !firstDoor.open) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 1,
        totalSteps: 3,
        title: 'Brèche à la Scie Industrielle',
        instruction:
          "Sélectionnez Gordo (G, Scie de Brèche) placé devant le sas et cliquez sur « 🪓 Cisailler » (1 PA, touche F) : contrairement aux autres outils, il découpe définitivement tout sas fermé à 100% !",
        actionHint: 'Sélectionnez G [3] puis 🪓 Cisailler [F]',
      };
    }
    if (!secondDoor?.open || (torch && torch.x < 4)) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 2,
        totalSteps: 3,
        title: "Escorter l'Opérateur Thermique",
        instruction:
          "Dégagez la baie centrale, ouvrez le sas de la Baie des Réacteurs à l'Est et avancez Zora (Z, Chalumeau Purgeur). Protégez-la : elle ne peut pas se mettre en Alerte et sa perte annule le contrat !",
        actionHint: 'Ouvrez l’accès Est et avancez Zora (Z)',
      };
    }
    return {
      chapterNumber,
      totalChapters,
      stepNumber: 3,
      totalSteps: 3,
      title: 'Purger au Chalumeau Purgeur',
      instruction:
        state.targetMode === 'TORCH'
          ? 'Ciblage actif : cliquez maintenant sur une case ambre « PURGE » dans la Baie des Réacteurs (à 6 cases max en vue) pour tout incinérer !'
          : 'Sélectionnez Zora (Z) avec au moins 2 PA (utilisez ⚡ +1 PA si besoin), cliquez sur « 🔥 Chalumeau » [F], puis visez une case « PURGE » !',
      actionHint:
        state.targetMode === 'TORCH'
          ? 'Cliquez sur une case PURGE'
          : 'Sélectionnez Z [2] -> 🔥 Chalumeau [F]',
    };
  }

  // module 5 : Bruit, Soudure & Butin
  if (state.mission.id === 'tuto5') {
    const northDoor = state.doors[getEdgeKey(5, 1, 5, 2)];
    const eastDoor = state.doors[getEdgeKey(8, 3, 9, 3)];
    const hasLoot = state.salvagers.some(
      (s) => s.alive && (s.carriedLoot?.length ?? 0) > 0,
    );

    if (!hasLoot && (state.loot?.length ?? 0) > 0) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 1,
        totalSteps: 3,
        title: 'Ramasser du butin au sol',
        instruction:
          "Une caisse de butin brille dans la coursive centrale (5, 3). Avancez à côté ou dessus puis cliquez sur sa pastille ou « 📦 Ramasser » (1 PA, touche L) : tout butin porté par un survivant rapporte des Crédits ¤ à l'extraction.",
        actionHint: 'Ramassez la caisse en (5, 3) [L]',
      };
    }
    if (northDoor && !northDoor.welded && !northDoor.destroyed) {
      return {
        chapterNumber,
        totalChapters,
        stepNumber: 2,
        totalSteps: 3,
        title: 'Bruit, Vivier & Soudure de sas',
        instruction:
          "Surveillez la jauge de Bruit en haut : tirs et déplacements attirent des renforts du vivier par la baie Nord. Placez un Ferrailleur en (5, 2) face au sas Nord puis cliquez sur « 🔩 Souder » (2 PA, touche B) pour verrouiller ce flanc.",
        actionHint: 'Soudez le sas Nord [B] (2 PA)',
      };
    }
    return {
      chapterNumber,
      totalChapters,
      stepNumber: 3,
      totalSteps: 3,
      title: "Extraire le butin vers l'Objectif",
      instruction: eastDoor?.open
        ? "Le flanc Nord est scellé et la voie Est est ouverte ! Faites entrer un Ferrailleur dans la zone ambre « OBJECTIF » pour valider le module."
        : "Le flanc Nord est scellé ! Ouvrez le sas Est (1 PA, touche E) puis rejoignez la zone ambre « OBJECTIF » avec votre butin.",
      actionHint: "Rejoignez la zone OBJECTIF à l'Est",
    };
  }

  return null;
}
