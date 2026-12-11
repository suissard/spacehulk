import { getRangedWeapon } from '../combat';
import { isAreaWeapon } from '../weapons';
import type { EndRule } from './types';

/** Défaite (Purge) : plus aucun opérateur thermique en vie tant que des secteurs restent à purger. */
export const torchLost: EndRule = {
  id: 'TORCH_LOST',
  on: ['SALVAGER_DEATH'],
  applies: (mission) => mission.winType === 'PURGE_ROOM',
  evaluate: (state, event) => {
    if (state.objectiveComplete) return null;
    if (event.type !== 'SALVAGER_DEATH') return null;
    const wasTorch = event.salvager.isTorch || isAreaWeapon(getRangedWeapon(event.salvager));
    if (!wasTorch) return null;
    const hasLivingTorch = state.salvagers.some(
      (m) => m.alive && m.id !== event.salvager.id && (m.isTorch || isAreaWeapon(getRangedWeapon(m))),
    );
    return !hasLivingTorch
      ? {
          victory: false,
          message: `${event.salvager.name} est hors combat ! Sans Chalumeau Purgeur, la Baie contaminée ne peut plus être incinérée.`,
        }
      : null;
  },
};
