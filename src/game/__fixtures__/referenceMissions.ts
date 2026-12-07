/**
 * Cartes de référence du moteur (anciens contrats faits main « CONTRAT I à IV »).
 *
 * Retirées du jeu : les contrats des joueurs sont tous générés par le générateur à
 * tronçons. Ces cartes ne servent plus que de jeux d'essai stables aux tests unitaires
 * (géométrie connue : portes, brèches, Baie des Réacteurs…). Ne pas importer depuis le code
 * de l'application.
 */
import { computeMissionCreaturePoolSpec } from '../noise';
import type { MissionDef } from '../types';

// Tuiles : 0=Cloison/Vide, 1=Coursive/Baie, 3=Baie des Réacteurs, 4=Sas/Extraction, 5=Brèche Sporulée
const RAW_REFERENCE_MISSIONS: readonly MissionDef[] = [
  {
    id: 'mission1',
    code: 'CONTRAT I',
    title: 'Brèche Thermique',
    shortObj: 'Purger la Baie (Chalumeau)',
    desc: "Épave « Cargo-88 » : escortez Zora (Chalumeau Purgeur) jusqu'à la Baie des Réacteurs au nord-est et incinérez la colonie fongique.",
    winType: 'PURGE_ROOM',
    winTarget: 1,
    blackBoxPos: null,
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 5],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
      [4, 4, 4, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 5],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 5, 1, 5, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [
      [4, 8, 5, 8],
      [7, 8, 8, 8],
      [6, 9, 6, 10],
      [6, 12, 6, 13],
      [7, 14, 8, 14],
      [11, 6, 12, 6],
      [15, 2, 15, 3],
    ],
    salvagers: [
      { x: 4, y: 8, dir: 1 }, // L : Chef Lask
      { x: 3, y: 8, dir: 1 }, // Z : Zora
      { x: 2, y: 8, dir: 1 }, // G : Gordo
      { x: 1, y: 8, dir: 1 }, // D : Dax
      { x: 0, y: 8, dir: 1 }, // N : Nori
    ],
    initialBlips: [
      { x: 19, y: 5 },
      { x: 16, y: 12 },
    ],
  },
  {
    id: 'mission2',
    code: 'CONTRAT II',
    title: 'Nettoyage de Coursive',
    shortObj: 'Abattre 10 Sporulés',
    desc: "Progressez dans le complexe de coursives en croix et abattez au moins 10 Sporulés grâce à vos tirs croisés en État d'Alerte.",
    winType: 'KILL_COUNT',
    squad: { D: 'DUAL_SHEARS', N: 'RAM_SHIELD' },
    winTarget: 10,
    blackBoxPos: null,
    map: [
      [0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0],
      [0, 4, 4, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 5],
      [0, 4, 4, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0],
    ],
    doors: [
      [2, 6, 3, 6],
      [7, 6, 8, 6],
      [12, 6, 13, 6],
      [6, 3, 6, 4],
      [11, 3, 11, 4],
      [6, 8, 6, 9],
      [11, 8, 11, 9],
    ],
    salvagers: [
      { x: 2, y: 6, dir: 1 },
      { x: 2, y: 5, dir: 1 },
      { x: 2, y: 7, dir: 1 },
      { x: 1, y: 6, dir: 1 },
      { x: 1, y: 5, dir: 1 },
    ],
    initialBlips: [
      { x: 6, y: 1 },
      { x: 11, y: 11 },
      { x: 15, y: 6 },
    ],
  },
  {
    id: 'mission3',
    code: 'CONTRAT III',
    title: 'Extraction Boîte Noire',
    shortObj: 'Extraire la Boîte Noire',
    desc: "Récupérez la Boîte Noire B-09 (icône cyan) dans la soute est en marchant dessus, puis ramenez-la dans le sas d'extraction ouest.",
    winType: 'BOX_RETRIEVAL',
    squad: { N: 'CEM_OPERATOR' },
    winTarget: 1,
    blackBoxPos: { x: 14, y: 6 },
    extractionZone: [
      { x: 1, y: 5 },
      { x: 2, y: 5 },
      { x: 1, y: 6 },
      { x: 2, y: 6 },
      { x: 1, y: 7 },
      { x: 2, y: 7 },
    ],
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 5, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0],
      [0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0],
      [0, 4, 4, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0],
      [0, 4, 4, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0],
      [0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0],
      [0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 5, 0, 0],
    ],
    doors: [
      [2, 6, 3, 6],
      [6, 6, 7, 6],
      [9, 6, 10, 6],
      [12, 6, 13, 6],
      [8, 3, 8, 4],
      [14, 3, 14, 4],
      [8, 8, 8, 9],
      [14, 8, 14, 9],
    ],
    salvagers: [
      { x: 2, y: 6, dir: 1 },
      { x: 2, y: 5, dir: 1 },
      { x: 2, y: 7, dir: 1 },
      { x: 1, y: 6, dir: 1 },
      { x: 1, y: 5, dir: 1 },
    ],
    initialBlips: [
      { x: 8, y: 1 },
      { x: 14, y: 2 },
      { x: 8, y: 11 },
    ],
  },
  {
    id: 'mission4',
    code: 'CONTRAT IV',
    title: 'Sas Verrouillé (Défense)',
    shortObj: 'Survivre 6 tours',
    desc: "Votre équipe est cernée au cœur d'un carrefour pressurisé ! Verrouillez les coursives en Alerte et tenez 6 tours complets jusqu'au retour de la navette remorqueuse.",
    winType: 'SURVIVE_TURNS',
    squad: { D: 'RAM_SHIELD', N: 'CEM_OPERATOR' },
    myceliumMother: true,
    winTarget: 6,
    blackBoxPos: null,
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 4, 4, 4, 0, 0, 1, 0, 0, 0, 0],
      [5, 1, 1, 1, 1, 1, 1, 4, 4, 4, 1, 1, 1, 1, 1, 1, 5],
      [0, 0, 0, 0, 1, 0, 0, 4, 4, 4, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [
      [8, 4, 8, 5],
      [8, 7, 8, 8],
      [6, 6, 7, 6],
      [9, 6, 10, 6],
    ],
    salvagers: [
      { x: 8, y: 5, dir: 0 },
      { x: 8, y: 6, dir: 1 },
      { x: 9, y: 6, dir: 1 },
      { x: 8, y: 7, dir: 2 },
      { x: 7, y: 6, dir: 3 },
    ],
    initialBlips: [
      { x: 8, y: 1 },
      { x: 15, y: 6 },
      { x: 1, y: 6 },
    ],
  },
];

export const REFERENCE_MISSIONS: readonly MissionDef[] = RAW_REFERENCE_MISSIONS.map((mission) => ({
  ...mission,
  creaturePool: computeMissionCreaturePoolSpec(mission),
}));

