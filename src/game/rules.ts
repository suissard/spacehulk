/**
 * Constantes de règles du jeu, centralisées. Modifier une valeur ici change
 * le comportement du moteur, de l'IA, du rendu et des aides UX de façon cohérente.
 */
export const RULES = {
  /** PA d'un Terminator au début de chaque tour Marine. */
  marineAp: 4,
  /** PA d'un Genestealer ou d'un Blip par activation. */
  stealerAp: 6,
  /** Durée par défaut du sablier du tour Marine (secondes). */
  turnTimerSeconds: 90,
  /** Charges de prométhium du Lance-Flammes Lourd. */
  flamerAmmo: 6,
  /** Munitions du Fulgurant (illimitées en pratique, valeur finie pour rester sérialisable). */
  bolterAmmo: 99,
  /** Munitions du Canon d'Assaut, et munitions ajoutées par l'unique rechargement. */
  cannonAmmo: 10,
  cannonReloadAmmo: 10,
  /**
   * Portée de la ligne de vue (tir, détection des Blips) : théoriquement infinie,
   * bornée ici par une valeur supérieure à toute carte.
   */
  bolterRange: 99,
  /** Portée maximale d'un tir en État d'Alerte. */
  overwatchRange: 12,
  /** Portée maximale du Lance-Flammes. */
  flamerRange: 12,
  /** Plafond de Points de Commandement par tour. */
  maxCommandPoints: 8,
  /** PA accordés par Point de Commandement dépensé. */
  apPerCommandPoint: 1,
  /** Taille maximale d'un Blip (nombre de Genestealers) hors équilibrage de mission. */
  maxBlipSize: 3,

  /** Pioche de Blips : nombre de pions par valeur. */
  blipDeck: { 1: 9, 2: 4, 3: 9 } as Record<number, number>,
  /** Blips en attente au maximum devant un même point d'entrée. */
  entryReserveMax: 3,
  /** Un Terminator à cette distance (cases) ou moins d'une entrée y retarde les renforts. */
  entryLockDistance: 6,

  /** Archiviste : réserve de Points Psi de la mission et portées des pouvoirs. */
  librarianPsi: 20,
  psi: {
    prescience: 1,
    barrier: 2,
    storm: 3,
    barrierRange: 12,
    stormRange: 6,
  },
  /** Hache de Force : Points Psi dépensés au maximum automatiquement pour gagner un combat. */
  forceAxeAutoMax: 4,

  /** Coûts en PA des actions d'un Terminator. */
  marineCosts: {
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
    flamer: 2,
    reload: 4,
    give: 1,
    ladder: 1,
  },

  /** Coûts en PA des actions d'un Genestealer ou d'un Blip. */
  stealerCosts: {
    /** Avancer (devant, diagonales avant) ou pas de côté. */
    step: 1,
    /** Reculer vers l'une des 3 cases arrière (Genestealer révélé). */
    back: 2,
    /** Pivoter de 90° ou 180° sur place (un pivot de 90° est gratuit après un pas). */
    turn: 1,
    door: 1,
    attack: 1,
    /** Entrer sur la première case du plateau depuis la réserve d'une entrée. */
    enter: 1,
  },

  /** Seuils et nombres de dés (D6). */
  dice: {
    /** Dés lancés par un tir de Fulgurant (une touche par dé atteignant le seuil). */
    bolterDice: 2,
    /** Seuil de touche du Fulgurant. */
    bolterHit: 6,
    /** Seuil de touche en Tir Soutenu (même cible, sans autre action). */
    sustainedHit: 5,
    /** Canon d'Assaut : dés, seuil, seuil en Tir Soutenu. */
    cannonDice: 3,
    cannonHit: 5,
    cannonSustainedHit: 4,
    /** Explosion du Canon d'Assaut : chaque figurine/porte de la section détruite sur ce seuil. */
    cannonExplosion: 4,
    /** Seuil pour calciner une figurine dans la section du Lance-Flammes. */
    flamerKill: 2,
    /** Tempête Psychique : cible unique / section entière. */
    stormSingle: 2,
    stormSection: 4,
    /** Attaque d'une porte au corps-à-corps : détruite sur ce résultat naturel. */
    doorAttack: 6,
    /** Dés lancés par un Genestealer au corps-à-corps (on garde le meilleur). */
    stealerMeleeDice: 3,
  },
} as const;
