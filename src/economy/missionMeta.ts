import type { WinType } from '../game/types';

/**
 * Métadonnées légères des contrats fixes (chantier d'instruction) utilisées côté serveur (`economy.cjs`) sans embarquer les cartes ASCII,
 * les textes narratifs ni le générateur procédural.
 *
 * Un test unitaire vérifie l'alignement strict avec `TUTORIAL_MISSIONS`.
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
  {
    id: 'tuto5',
    winType: 'REACH_EXIT',
    winTarget: 1,
    salvagerCount: 2,
    initialBlipCount: 1,
    reinforcePerTurn: 1,
    maxActiveSpored: 3,
    maxBlipSize: 1,
  },
];
