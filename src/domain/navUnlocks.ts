/**
 * Dévoilement progressif de la navigation : un nouveau joueur ne voit d'abord que
 * l'essentiel (Accueil, Formation, Contrats, Archives) ; Escouade puis Atelier
 * apparaissent quand ils deviennent utiles. Les pages restent accessibles par URL :
 * seules les entrées de menu et les tuiles d'accueil sont concernées. Module pur.
 */
export interface NavUnlockInput {
  completedTutorials: number;
  completedContracts: number;
  balance: number;
  purchasedCount: number;
}

export interface NavUnlocks {
  squad: boolean;
  workshop: boolean;
}

export const NAV_UNLOCK_HINTS = {
  squad: 'terminez un module de Formation ou un contrat',
  workshop: 'remplissez un premier contrat pour gagner des Crédits',
} as const;

export function computeNavUnlocks(input: NavUnlockInput): NavUnlocks {
  const hasEconomyActivity = input.balance > 0 || input.purchasedCount > 0;
  const workshop = input.completedContracts > 0 || hasEconomyActivity;
  return {
    squad: workshop || input.completedTutorials > 0,
    workshop,
  };
}
