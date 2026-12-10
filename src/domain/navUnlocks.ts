/**
 * Dévoilement progressif de la navigation et des systèmes avancés :
 * - Phase 0 (0 contrat, Tutos) : Accueil épuré, Formation, Contrats, Archives.
 * - Phase 1 (1 tuto ou C#1) : Escouade (Armement simple) puis Atelier (dès C#1 / Crédits).
 * - Phase 2 (Palier 2) :
 *   - C#4 : Armures & Ravitaillement
 *   - C#5 : Vivier d'Individus (recrues & affinités)
 *   - C#6 : Modèles d'escouade (Presets)
 * Les pages restent accessibles par URL et l'option `unlockAllUi` (Paramètres) permet
 * à un joueur expérimenté de tout afficher immédiatement. Module pur.
 */
export interface NavUnlockInput {
  completedTutorials: number;
  completedContracts: number;
  balance: number;
  purchasedCount: number;
  totalResources?: number;
  /** Signaux d'usage déjà enregistré (stockage alternatif ou progression antérieure au dévoilement). */
  hasExistingArmorsOrSupplies?: boolean;
  hasIndividualsHistory?: boolean;
  hasSquadPresets?: boolean;
  unlockAllUi?: boolean;
}

export interface NavUnlocks {
  squad: boolean;
  workshop: boolean;
  squadArmors: boolean;
  squadIndividuals: boolean;
  squadPresets: boolean;
  homeResources: boolean;
  homeTimeline: boolean;
}

export interface SystemUnlockMilestone {
  id: 'squad_armors' | 'squad_individuals' | 'squad_presets';
  requiredContracts: number;
  icon: string;
  title: string;
  description: string;
}

export const SYSTEM_UNLOCK_MILESTONES: readonly SystemUnlockMilestone[] = [
  {
    id: 'squad_armors',
    requiredContracts: 4,
    icon: '🛡️',
    title: 'Armures & Ravitaillement',
    description:
      'Équipez des châssis Légers ou Lourds et achetez des dotations spécialisées dans l’Escouade.',
  },
  {
    id: 'squad_individuals',
    requiredContracts: 5,
    icon: '🧑‍🔧',
    title: 'Vivier de Recrues & Affinités',
    description:
      'Recrutez des Ferrailleurs aux traits uniques et comparez leurs affinités d’armes dans l’Escouade.',
  },
  {
    id: 'squad_presets',
    requiredContracts: 6,
    icon: '📋',
    title: 'Modèles d’escouade (Presets)',
    description:
      'Enregistrez et appliquez en un clic vos compositions favorites d’armes et d’armures.',
  },
];

export const NAV_UNLOCK_HINTS = {
  squad: 'terminez un module de Formation ou un contrat',
  workshop: 'remplissez un premier contrat pour gagner des Crédits',
  squadArmors: 'remplissez 4 contrats (Palier 2 · Escarmouche)',
  squadIndividuals: 'remplissez 5 contrats',
  squadPresets: 'remplissez 6 contrats',
} as const;

export function computeNavUnlocks(input: NavUnlockInput): NavUnlocks {
  if (input.unlockAllUi) {
    return {
      squad: true,
      workshop: true,
      squadArmors: true,
      squadIndividuals: true,
      squadPresets: true,
      homeResources: true,
      homeTimeline: true,
    };
  }
  const hasEconomyActivity = input.balance > 0 || input.purchasedCount > 0;
  const workshop = input.completedContracts > 0 || hasEconomyActivity;
  const squad =
    workshop ||
    input.completedTutorials > 0 ||
    Boolean(input.hasExistingArmorsOrSupplies) ||
    Boolean(input.hasIndividualsHistory) ||
    Boolean(input.hasSquadPresets);
  // « Tout afficher » (Paramètres) court-circuite la progression : sans ce retour
  // anticipé, le drapeau traversait jusqu'ici sans jamais être lu, et un joueur
  // qui l'activait ne voyait rien changer.
  if (input.unlockAllUi) {
    return {
      squad: true,
      workshop: true,
      squadArmors: true,
      squadIndividuals: true,
      squadPresets: true,
      homeResources: true,
      homeTimeline: true,
    };
  }
  return {
    squad,
    workshop,
    squadArmors: input.completedContracts >= 4 || Boolean(input.hasExistingArmorsOrSupplies),
    squadIndividuals: input.completedContracts >= 5 || Boolean(input.hasIndividualsHistory),
    squadPresets: input.completedContracts >= 6 || Boolean(input.hasSquadPresets),
    homeResources: (input.totalResources ?? 0) > 0,
    homeTimeline:
      input.completedContracts > 0 ||
      input.completedTutorials > 0 ||
      hasEconomyActivity ||
      (input.totalResources ?? 0) > 0,
  };
}

/** Systèmes nouvellement débloqués exactement à ce palier de contrats réussis. */
export function getSystemUnlocksAtContract(completedContracts: number): SystemUnlockMilestone[] {
  return SYSTEM_UNLOCK_MILESTONES.filter((m) => m.requiredContracts === completedContracts);
}
