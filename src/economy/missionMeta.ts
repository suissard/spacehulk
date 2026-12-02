import type { WinType } from '../game/types';

/**
 * Métadonnées légères des contrats fixes (chantier d'instruction et campagne principale)
 * utilisées côté serveur (`economy.cjs`) sans embarquer les cartes ASCII,
 * les textes narratifs ni le générateur procédural.
 *
 * Un test unitaire vérifie l'alignement strict avec `MISSIONS` et `TUTORIAL_MISSIONS`.
 */
export interface TutorialMissionMeta {
  id: string;
  winType: WinType;
  winTarget: number;
  salvagerCount: number;
  initialBlipCount: number;
  reinforcePerTurn: number;
  maxActiveSpored: number;
  maxBlipSize: number;
}

export interface ClassicMissionMeta {
  id: string;
  winType: WinType;
  winTarget: number;
  salvagerCount: number;
  initialBlipCount: number;
  myceliumMother: boolean;
}

export const TUTORIAL_MISSION_META: readonly TutorialMissionMeta[] = [
  {
    id: 'tuto1',
    winType: 'REACH_EXIT',
    winTarget: 1,
    salvagerCount: 1,
    initialBlipCount: 0,
    reinforcePerTurn: 0,
    maxActiveSpored: 0,
    maxBlipSize: 1,
  },
  {
    id: 'tuto2',
    winType: 'KILL_COUNT',
    winTarget: 2,
    salvagerCount: 2,
    initialBlipCount: 2,
    reinforcePerTurn: 0,
    maxActiveSpored: 4,
    maxBlipSize: 1,
  },
  {
    id: 'tuto3',
    winType: 'KILL_COUNT',
    winTarget: 3,
    salvagerCount: 2,
    initialBlipCount: 2,
    reinforcePerTurn: 1,
    maxActiveSpored: 5,
    maxBlipSize: 2,
  },
  {
    id: 'tuto4',
    winType: 'PURGE_ROOM',
    winTarget: 1,
    salvagerCount: 3,
    initialBlipCount: 1,
    reinforcePerTurn: 0,
    maxActiveSpored: 4,
    maxBlipSize: 2,
  },
];

export const CLASSIC_MISSION_META: readonly ClassicMissionMeta[] = [
  {
    id: 'mission1',
    winType: 'PURGE_ROOM',
    winTarget: 1,
    salvagerCount: 5,
    initialBlipCount: 2,
    myceliumMother: false,
  },
  {
    id: 'mission2',
    winType: 'KILL_COUNT',
    winTarget: 10,
    salvagerCount: 5,
    initialBlipCount: 3,
    myceliumMother: false,
  },
  {
    id: 'mission3',
    winType: 'BOX_RETRIEVAL',
    winTarget: 1,
    salvagerCount: 5,
    initialBlipCount: 3,
    myceliumMother: false,
  },
  {
    id: 'mission4',
    winType: 'SURVIVE_TURNS',
    winTarget: 6,
    salvagerCount: 5,
    initialBlipCount: 3,
    myceliumMother: true,
  },
];
