/**
 * Constantes de règles du jeu, centralisées. Modifier une valeur ici change
 * le comportement du moteur, de l'IA, du rendu et des aides UX de façon cohérente.
 */
export const RULES = {
  /** Effectif maximal et de départ de l'escouade de Ferrailleurs. */
  maxSquad: 3,
  /** PA d'un Ferrailleur au début de chaque tour de l'équipe. */
  salvagerAp: 4,
  /** PA d'un Sporulé ou d'un Écho par activation. */
  sporedAp: 6,
  /** Durée par défaut du chrono du tour d'équipe (secondes). */
  turnTimerSeconds: 90,
  /** Cartouches thermiques du Chalumeau Purgeur. */
  torchAmmo: 6,
  /** Munitions du Rivetier Lourd (illimitées en pratique, valeur finie pour rester sérialisable). */
  riveterAmmo: 99,
  /** Munitions de l'Autocanon Rotatif, et munitions ajoutées par l'unique rechargement. */
  cannonAmmo: 10,
  cannonReloadAmmo: 10,
  /**
   * Portée de la ligne de vue (tir, détection des Échos) : théoriquement infinie,
   * bornée ici par une valeur supérieure à toute carte.
   */
  riveterRange: 99,
  /** Portée maximale d'un tir en État d'Alerte. */
  overwatchRange: 12,
  /** Portée maximale du Chalumeau Purgeur. */
  torchRange: 12,
  /**
   * Points de Commandement accordés chaque tour : un par membre vivant de l'escouade,
   * plus ce bonus fixe (hors bonus d'équilibrage du contrat).
   */
  cpPerTurnBonus: 1,
  /** Plafond de Points de Commandement par tour (garde-fou, au-delà de toute escouade). */
  maxCommandPoints: 12,
  /**
   * Tir en mouvement (tir automatique par case avancée) : coût historique en PA et multiplicateur
   * appliqué au seuil de touche (`0.3` = précision fortement réduite pour compenser la cadence par pas).
   */
  moveAndShoot: {
    cost: 1,
    accuracyMultiplier: 0.3,
  },
  /**
   * Masquage de la ligne de vue. Chaque case traversée par le rayon ajoute son score de
   * masquage ; la vue est coupée dès que le total atteint `threshold`. Cloisons, sas fermés,
   * feu et Barrières CEM bloquent toujours. Une unité ordinaire masque 1 : il en faut deux
   * pour couper la vue. Les grosses armures et grosses souches masquent à elles seules.
   */
  lineOfSight: {
    threshold: 2,
    /** Score d'une unité ordinaire (Ferrailleur, Sporulé, Écho). */
    unit: 1,
    /** Score par châssis de Ferrailleur (absent = `unit`). */
    salvagerArmor: { HEAVY: 2, SUPER_HEAVY: 2 } as Partial<Record<string, number>>,
    /** Score par corps ennemi (absent = `unit`). */
    sporedBody: { spored_brute: 2, mycelium_mother: 2 } as Partial<Record<string, number>>,
  },
  /**
   * Châssis de Ferrailleur qu'un allié peut traverser (sans s'y arrêter), et qui peuvent
   * eux-mêmes traverser un allié. Les armures supérieures au standard bloquent le passage.
   */
  passThroughArmors: ['LIGHT', 'MEDIUM'] as readonly string[],
  /** PA accordés par Point de Commandement dépensé. */
  apPerCommandPoint: 1,
  /** Taille maximale d'un Écho (nombre de Sporulés) hors équilibrage de contrat. */
  maxBlipSize: 3,

  /** Pioche d'Échos : nombre de pions par valeur. */
  blipDeck: { 1: 9, 2: 4, 3: 9 } as Record<number, number>,
  /** Échos en attente au maximum devant une même brèche d'accès. */
  entryReserveMax: 3,
  /** Un Ferrailleur à cette distance (cases) ou moins d'une brèche y retarde les renforts. */
  entryLockDistance: 6,

  /** Opérateur CEM : réserve d'Énergie CEM du contrat et portées des modules. */
  cemOpEnergy: 20,
  cem: {
    analyze: 1,
    barrier: 2,
    surge: 3,
    barrierRange: 12,
    surgeRange: 6,
  },
  /** Pique CEM : charges dépensées au maximum automatiquement pour gagner un corps-à-corps. */
  cemPikeAutoMax: 4,

  /** Structure des sas étanches (points de vie et bonus de soudure). */
  door: {
    baseHp: 30,
    weldBonusHp: 30,
  },

  /** Coûts en PA des actions d'un Ferrailleur. */
  salvagerCosts: {
    forward: 1,
    diagonal: 1,
    back: 2,
    turn: 1,
    door: 1,
    weld: 2,
    overwatch: 2,
    guard: 2,
    unjam: 1,
    shoot: 1,
    melee: 1,
    torch: 2,
    reload: 4,
    give: 1,
    ladder: 1,
    pickupLoot: 1,
    sealSpawn: 2,
  },

  /** Coûts en PA des actions d'un Sporulé ou d'un Écho. */
  sporedCosts: {
    /** Avancer (devant, diagonales avant) ou pas de côté. */
    step: 1,
    /** Reculer vers l'une des 3 cases arrière (Sporulé révélé). */
    back: 2,
    /** Pivoter de 90° ou 180° sur place (un pivot de 90° est gratuit après un pas). */
    turn: 1,
    door: 1,
    attack: 1,
    /** Entrer sur la première case de l'épave depuis la réserve d'une brèche. */
    enter: 1,
  },
} as const;
