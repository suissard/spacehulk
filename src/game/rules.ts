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
  turnTimerSeconds: 180,
  /** Charges de prométhium du Lance-Flammes Lourd. */
  flamerAmmo: 6,
  /** Munitions du Fulgurant (illimitées en pratique, valeur finie pour rester sérialisable). */
  bolterAmmo: 99,
  /** Portée de ligne de vue du Fulgurant, de l'Alerte et de la détection des Blips. */
  bolterRange: 18,
  /** Portée maximale du Lance-Flammes. */
  flamerRange: 12,
  /** Plafond de Points de Commandement par tour. */
  maxCommandPoints: 8,
  /** PA accordés par Point de Commandement dépensé. */
  apPerCommandPoint: 1,
  /** Taille maximale d'un Blip (nombre de Genestealers) hors équilibrage de mission. */
  maxBlipSize: 3,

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
  },

  /** Coûts en PA des actions d'un Genestealer ou d'un Blip. */
  stealerCosts: {
    step: 1,
    door: 1,
    attack: 1,
  },

  /** Seuils et nombres de dés (D6). */
  dice: {
    /** Dés lancés par un tir de Fulgurant (touche si au moins un atteint le seuil). */
    bolterDice: 2,
    /** Seuil de touche du Fulgurant. */
    bolterHit: 6,
    /** Seuil de touche en Tir Soutenu (même cible, sans autre action). */
    sustainedHit: 5,
    /** Seuil pour calciner une figurine dans la zone du Lance-Flammes. */
    flamerKill: 2,
    /** Dés lancés par un Genestealer au corps-à-corps (on garde le meilleur). */
    stealerMeleeDice: 3,
    /** Dés lancés par un Terminator en Garde (on garde le meilleur). */
    guardMeleeDice: 2,
  },
} as const;
