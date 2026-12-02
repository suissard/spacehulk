import type { EndRule } from './types';

/** Défaite (Purge) : plus aucun opérateur thermique en vie, la baie ne peut plus être purgée. */
export const torchLost: EndRule = {
  id: 'TORCH_LOST',
  on: ['SALVAGER_DEATH'],
  applies: (mission) => mission.winType === 'PURGE_ROOM',
  evaluate: (state, event) =>
    event.type === 'SALVAGER_DEATH' &&
    event.salvager.isTorch &&
    !state.salvagers.some((m) => m.alive && m.id !== event.salvager.id && m.isTorch)
      ? {
          victory: false,
          message: `${event.salvager.name} est hors combat ! Sans Chalumeau Purgeur, la Baie contaminée ne peut plus être incinérée.`,
        }
      : null,
};
