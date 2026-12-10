import { describe, expect, it } from 'vitest';
import { computeNavUnlocks, getSystemUnlocksAtContract } from '../navUnlocks';

const fresh = {
  completedTutorials: 0,
  completedContracts: 0,
  balance: 0,
  purchasedCount: 0,
  totalResources: 0,
  unlockAllUi: false,
};

describe('dévoilement progressif de la navigation et des systèmes', () => {
  it('un nouveau joueur ne voit ni Escouade, ni Atelier, ni systèmes avancés', () => {
    expect(computeNavUnlocks(fresh)).toEqual({
      squad: false,
      workshop: false,
      squadArmors: false,
      squadIndividuals: false,
      squadPresets: false,
      homeResources: false,
      homeTimeline: false,
    });
  });

  it('un module de Formation dévoile l’Escouade (mode simple) et la frise, pas l’Atelier', () => {
    expect(computeNavUnlocks({ ...fresh, completedTutorials: 1 })).toEqual({
      squad: true,
      workshop: false,
      squadArmors: false,
      squadIndividuals: false,
      squadPresets: false,
      homeResources: false,
      homeTimeline: true,
    });
  });

  it('un contrat rempli, des Crédits ou un achat dévoilent Escouade + Atelier', () => {
    for (const patch of [{ completedContracts: 1 }, { balance: 10 }, { purchasedCount: 1 }]) {
      expect(computeNavUnlocks({ ...fresh, ...patch })).toMatchObject({
        squad: true,
        workshop: true,
        squadArmors: false,
        squadIndividuals: false,
        squadPresets: false,
      });
    }
  });

  it('débloque progressivement Armures (C#4), Vivier (C#5) et Modèles (C#6)', () => {
    expect(computeNavUnlocks({ ...fresh, completedContracts: 4 })).toMatchObject({
      squadArmors: true,
      squadIndividuals: false,
      squadPresets: false,
    });
    expect(computeNavUnlocks({ ...fresh, completedContracts: 5 })).toMatchObject({
      squadArmors: true,
      squadIndividuals: true,
      squadPresets: false,
    });
    expect(computeNavUnlocks({ ...fresh, completedContracts: 6 })).toMatchObject({
      squadArmors: true,
      squadIndividuals: true,
      squadPresets: true,
    });
    expect(getSystemUnlocksAtContract(4).map((m) => m.id)).toEqual(['squad_armors']);
    expect(getSystemUnlocksAtContract(5).map((m) => m.id)).toEqual(['squad_individuals']);
    expect(getSystemUnlocksAtContract(6).map((m) => m.id)).toEqual(['squad_presets']);
    expect(getSystemUnlocksAtContract(3)).toEqual([]);
  });

  it('affiche les ressources dès qu’un stock existe et supporte unlockAllUi', () => {
    expect(computeNavUnlocks({ ...fresh, totalResources: 2 })).toMatchObject({
      homeResources: true,
      homeTimeline: true,
    });
    expect(computeNavUnlocks({ ...fresh, unlockAllUi: true })).toEqual({
      squad: true,
      workshop: true,
      squadArmors: true,
      squadIndividuals: true,
      squadPresets: true,
      homeResources: true,
      homeTimeline: true,
    });
  });

  it('préserve l’accès aux blocs déjà utilisés (armures/ravitaillement, vivier, modèles) même à 0 contrat', () => {
    expect(computeNavUnlocks({ ...fresh, hasExistingArmorsOrSupplies: true })).toMatchObject({
      squad: true,
      squadArmors: true,
      squadIndividuals: false,
      squadPresets: false,
    });
    expect(computeNavUnlocks({ ...fresh, hasIndividualsHistory: true })).toMatchObject({
      squad: true,
      squadArmors: false,
      squadIndividuals: true,
      squadPresets: false,
    });
    expect(computeNavUnlocks({ ...fresh, hasSquadPresets: true })).toMatchObject({
      squad: true,
      squadArmors: false,
      squadIndividuals: false,
      squadPresets: true,
    });
  });

  it('« Tout afficher » lève tous les verrous, même à progression nulle', () => {
    // Régression : le drapeau unlockAllUi traversait jusqu'à computeNavUnlocks
    // sans jamais y être lu — le bouton des Paramètres ne changeait rien.
    const fresh = {
      completedTutorials: 0,
      completedContracts: 0,
      balance: 0,
      purchasedCount: 0,
      totalResources: 0,
      unlockAllUi: true,
    };
    expect(computeNavUnlocks(fresh)).toEqual({
      squad: true,
      workshop: true,
      squadArmors: true,
      squadIndividuals: true,
      squadPresets: true,
      homeResources: true,
      homeTimeline: true,
    });
  });
});
