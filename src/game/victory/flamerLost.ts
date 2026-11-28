import type { EndRule } from './types';

/** Défaite (Purge) : le porteur du Lance-Flammes est mort, la salle ne peut plus être purgée. */
export const flamerLost: EndRule = {
  id: 'FLAMER_LOST',
  on: ['MARINE_DEATH'],
  applies: (mission) => mission.winType === 'PURGE_ROOM',
  evaluate: (_state, event) =>
    event.type === 'MARINE_DEATH' && event.marine.isFlamer
      ? {
          victory: false,
          message: `${event.marine.name} est tombé ! Sans Lance-Flammes Lourd, la Salle de Contrôle ne peut plus être purgée.`,
        }
      : null,
};
