import { getRangedWeapon } from '../combat';
import type { GameState } from '../types';
import { isAreaWeapon } from '../weapons';
import type { EndRule } from './types';

/** Vrai si au moins un Ferrailleur vivant dispose d'une arme de zone thermique capable de purger. */
export function hasLivingTorchOperator(state: Pick<GameState, 'salvagers'>): boolean {
  return state.salvagers.some(
    (m) => m.alive && (m.isTorch || isAreaWeapon(getRangedWeapon(m))),
  );
}

/**
 * Défaite immédiate (Purge, tutoriels uniquement) : plus aucun opérateur thermique en vie.
 * Sur les contrats hors tutoriels, la perte du chalumeau bascule `state.objectiveImpossible`
 * via `markObjectiveImpossible` sans terminer la partie (repli d'urgence possible).
 */
export const torchLost: EndRule = {
  id: 'TORCH_LOST',
  on: ['SALVAGER_DEATH'],
  applies: (mission) => mission.winType === 'PURGE_ROOM' && Boolean(mission.isTutorial),
  evaluate: (state, event) => {
    if (state.objectiveComplete || state.objectiveImpossible) return null;
    if (event.type !== 'SALVAGER_DEATH') return null;
    const wasTorch = event.salvager.isTorch || isAreaWeapon(getRangedWeapon(event.salvager));
    if (!wasTorch) return null;
    const hasLivingTorch = state.salvagers.some(
      (m) => m.alive && m.id !== event.salvager.id && (m.isTorch || isAreaWeapon(getRangedWeapon(m))),
    );
    return !hasLivingTorch
      ? {
          victory: false,
          outcome: 'TORCH_LOST',
          reason: 'TORCH_LOST',
          message: `${event.salvager.name} est hors combat ! Sans Chalumeau Purgeur, la Baie contaminée ne peut plus être incinérée.`,
        }
      : null;
  },
};
