/**
 * Constantes de règles du jeu, centralisées. Modifier une valeur ici change
 * le comportement du moteur, de l'IA, du rendu et des aides UX de façon cohérente.
 */
export const RULES = {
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
  /** Plafond de Points de Commandement par tour. */
  maxCommandPoints: 8,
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

  /** Coûts en PA des actions d'un Ferrailleur. */
  salvagerCosts: {
    forward: 1,
    diagonal: 1,
    back: 2,
    turn: 1,
    door: 1,
    overwatch: 2,
    guard: 2,
    unjam: 1,
    shoot: 1,
    melee: 1,
    torch: 2,
    reload: 4,
    give: 1,
    ladder: 1,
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

  /** Seuils et nombres de dés (D6). */
  dice: {
    /** Dés lancés par un tir de Rivetier Lourd (une touche par dé atteignant le seuil). */
    riveterDice: 2,
    /** Seuil de touche du Rivetier Lourd. */
    riveterHit: 6,
    /** Seuil de touche en Tir Soutenu (même cible, sans autre action). */
    sustainedHit: 5,
    /** Autocanon Rotatif : dés, seuil, seuil en Tir Soutenu. */
    cannonDice: 3,
    cannonHit: 5,
    cannonSustainedHit: 4,
    /** Explosion de l'Autocanon Rotatif : chaque unité/sas de la section détruit sur ce seuil. */
    cannonExplosion: 4,
    /** Seuil pour calciner un hôte dans la section du Chalumeau Purgeur. */
    torchKill: 2,
    /** Décharge CEM : cible unique / section entière. */
    surgeSingle: 2,
    surgeSection: 4,
    /** Attaque d'un sas au corps-à-corps : forcé sur ce résultat naturel. */
    doorAttack: 6,
    /** Dés lancés par un Sporulé au corps-à-corps (on garde le meilleur). */
    sporedMeleeDice: 3,
  },
} as const;
