import type { EndRule } from './types';

/** Défaite (Purge) : plus aucun porteur de Lance-Flammes en vie, la salle ne peut plus être purgée. */
export const flamerLost: EndRule = {
  id: 'FLAMER_LOST',
  on: ['MARINE_DEATH'],
  applies: (mission) => mission.winType === 'PURGE_ROOM',
  evaluate: (state, event) =>
    event.type === 'MARINE_DEATH' &&
    event.marine.isFlamer &&
    !state.marines.some((m) => m.alive && m.id !== event.marine.id && m.isFlamer)
      ? {
          victory: false,
          message: `${event.marine.name} est tombé ! Sans Lance-Flammes Lourd, la Salle de Contrôle ne peut plus être purgée.`,
        }
      : null,
};
