import { generateMission } from './generator';
import type { MarineTemplate, MissionDef } from './types';

// Tuiles : 0=Vide/Mur, 1=Couloir/Salle, 3=Salle de Contrôle, 4=Déploiement/Extraction, 5=Entrée Xenos
export const MISSIONS: MissionDef[] = [
  {
    id: 'mission1',
    code: 'MISSION I',
    title: 'Mission Suicide',
    shortObj: 'Purger la Salle (Flamme)',
    desc: "Carte officielle (Launch Control Room) : amenez Frère Zael (Lance-Flammes Lourd) jusqu'à la Salle de Contrôle au nord-est et embrasez-la pour purifier le nid Xenos.",
    winType: 'PURGE_ROOM',
    winTarget: 1,
    catPos: null,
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
    marines: [
      { x: 4, y: 8, dir: 1 }, // L : Lorenzo
      { x: 3, y: 8, dir: 1 }, // Z : Zael
      { x: 2, y: 8, dir: 1 }, // G : Goriel
      { x: 1, y: 8, dir: 1 }, // D : Deino
      { x: 0, y: 8, dir: 1 }, // N : Noctis
    ],
    initialBlips: [
      { x: 19, y: 5 },
      { x: 16, y: 12 },
    ],
  },
  {
    id: 'mission2',
    code: 'MISSION II',
    title: 'Extermination',
    shortObj: 'Éliminer 10 Xenos',
    desc: "Progressez dans le complexe de couloirs en croix et abattez au moins 10 Genestealers grâce à vos tirs croisés en État d'Alerte.",
    winType: 'KILL_COUNT',
    winTarget: 10,
    catPos: null,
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
    marines: [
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
    code: 'MISSION III',
    title: 'Sauvetage du C.A.T.',
    shortObj: 'Extraire le C.A.T.',
    desc: "Récupérez l'unité robotique C.A.T. (icône cyan) dans la salle est en marchant dessus, puis ramenez-la dans la zone de déploiement ouest.",
    winType: 'CAT_RETRIEVAL',
    winTarget: 1,
    catPos: { x: 14, y: 6 },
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
    marines: [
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
    code: 'MISSION IV',
    title: 'Le Piège (Défense)',
    shortObj: 'Survivre 6 tours',
    desc: "Votre escouade est encerclée au centre d'un carrefour blindé ! Verrouillez les couloirs en Alerte et survivez 6 tours complets jusqu'à la téléportation.",
    winType: 'SURVIVE_TURNS',
    winTarget: 6,
    catPos: null,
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
    marines: [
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

export const CLASSIC_MISSIONS: readonly MissionDef[] = MISSIONS;

const proceduralCache = new Map<number, MissionDef>();

/**
 * Retourne la mission procédurale déterministe pour un numéro de mission (>= 1),
 * avec mise en cache en mémoire pour éviter toute régénération répétée en UI.
 */
export function getProceduralMission(missionNumber: number): MissionDef {
  const n = Math.max(1, Math.floor(missionNumber));
  const cached = proceduralCache.get(n);
  if (cached) return cached;
  const generated = generateMission(n);
  proceduralCache.set(n, generated);
  return generated;
}

/**
 * Résout une mission par index 0-based :
 * - 0..3 : les 4 missions historiques officielles (compatibilité stricte conservée)
 * - >= 4 : missions procédurales générées pour seed = index + 1
 */
export function getMissionByIndex(missionIndex: number): MissionDef {
  if (missionIndex >= 0 && missionIndex < MISSIONS.length) {
    return MISSIONS[missionIndex];
  }
  return getProceduralMission(Math.max(1, missionIndex + 1));
}

export const SQUAD_TEMPLATES: MarineTemplate[] = [
  {
    id: 'm1',
    code: 'L',
    name: 'Sgt. Lorenzo',
    role: 'SERGEANT',
    weapon: 'Fulgurant + Épée',
    isFlamer: false,
    meleeBonus: 1,
  },
  {
    id: 'm2',
    code: 'Z',
    name: 'Frère Zael',
    role: 'FLAMER',
    weapon: 'Lance-Flammes Lourd',
    isFlamer: true,
    meleeBonus: 0,
  },
  {
    id: 'm3',
    code: 'G',
    name: 'Frère Goriel',
    role: 'MARINE',
    weapon: 'Fulgurant',
    isFlamer: false,
    meleeBonus: 0,
  },
  {
    id: 'm4',
    code: 'D',
    name: 'Frère Deino',
    role: 'MARINE',
    weapon: 'Fulgurant',
    isFlamer: false,
    meleeBonus: 0,
  },
  {
    id: 'm5',
    code: 'N',
    name: 'Frère Noctis',
    role: 'MARINE',
    weapon: 'Fulgurant',
    isFlamer: false,
    meleeBonus: 0,
  },
];
