import type { WinType } from '../game/types';

/**
 * Métadonnées légères des missions fixes (tutoriels et campagne classique)
 * utilisées côté serveur (`economy.cjs`) sans embarquer les cartes ASCII,
 * les textes narratifs ni le générateur procédural.
 *
 * Un test unitaire vérifie l'alignement strict avec `MISSIONS` et `TUTORIAL_MISSIONS`.
 */
export interface TutorialMissionMeta {
  id: string;
  winType: WinType;
  winTarget: number;
  marineCount: number;
  initialBlipCount: number;
  reinforcePerTurn: number;
  maxActiveStealers: number;
  maxBlipSize: number;
}

export interface ClassicMissionMeta {
  id: string;
  winType: WinType;
  winTarget: number;
  marineCount: number;
  initialBlipCount: number;
  broodlord: boolean;
}

export const TUTORIAL_MISSION_META: readonly TutorialMissionMeta[] = [
  {
    id: 'tuto1',
    winType: 'REACH_EXIT',
    winTarget: 1,
    marineCount: 1,
    initialBlipCount: 0,
    reinforcePerTurn: 0,
    maxActiveStealers: 0,
    maxBlipSize: 1,
  },
  {
    id: 'tuto2',
    winType: 'KILL_COUNT',
    winTarget: 2,
    marineCount: 2,
    initialBlipCount: 2,
    reinforcePerTurn: 0,
    maxActiveStealers: 4,
    maxBlipSize: 1,
  },
  {
    id: 'tuto3',
    winType: 'KILL_COUNT',
    winTarget: 3,
    marineCount: 2,
    initialBlipCount: 2,
    reinforcePerTurn: 1,
    maxActiveStealers: 5,
    maxBlipSize: 2,
  },
  {
    id: 'tuto4',
    winType: 'PURGE_ROOM',
    winTarget: 1,
    marineCount: 3,
    initialBlipCount: 1,
    reinforcePerTurn: 0,
    maxActiveStealers: 4,
    maxBlipSize: 2,
  },
];

export const CLASSIC_MISSION_META: readonly ClassicMissionMeta[] = [
  {
    id: 'mission1',
    winType: 'PURGE_ROOM',
    winTarget: 1,
    marineCount: 5,
    initialBlipCount: 2,
    broodlord: false,
  },
  {
    id: 'mission2',
    winType: 'KILL_COUNT',
    winTarget: 10,
    marineCount: 5,
    initialBlipCount: 3,
    broodlord: false,
  },
  {
    id: 'mission3',
    winType: 'CAT_RETRIEVAL',
    winTarget: 1,
    marineCount: 5,
    initialBlipCount: 3,
    broodlord: false,
  },
  {
    id: 'mission4',
    winType: 'SURVIVE_TURNS',
    winTarget: 6,
    marineCount: 5,
    initialBlipCount: 3,
    broodlord: true,
  },
];
