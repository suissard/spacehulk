import { describe, expect, it } from 'vitest';
import { computeNavUnlocks } from '../navUnlocks';

const fresh = { completedTutorials: 0, completedContracts: 0, balance: 0, purchasedCount: 0 };

describe('dévoilement progressif de la navigation', () => {
  it('un nouveau joueur ne voit ni Escouade ni Atelier', () => {
    expect(computeNavUnlocks(fresh)).toEqual({ squad: false, workshop: false });
  });

  it('un module de Formation dévoile l’Escouade, pas l’Atelier', () => {
    expect(computeNavUnlocks({ ...fresh, completedTutorials: 1 })).toEqual({
      squad: true,
      workshop: false,
    });
  });

  it('un contrat rempli, des Crédits ou un achat dévoilent tout', () => {
    for (const patch of [{ completedContracts: 1 }, { balance: 10 }, { purchasedCount: 1 }]) {
      expect(computeNavUnlocks({ ...fresh, ...patch })).toEqual({ squad: true, workshop: true });
    }
  });
});
