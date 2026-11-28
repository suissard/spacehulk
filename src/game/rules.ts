/**
 * Constantes de règles du jeu, centralisées. Modifier une valeur ici change
 * le comportement du moteur, de l'IA, du rendu et des aides UX de façon cohérente.
 */
export const RULES = {
  /** PA d'un Terminator au début de chaque tour Marine. */
  marineAp: 4,
  /** PA d'un Genestealer ou d'un Blip par activation. */
  stealerAp: 6,
  /** Coût en PA d'un pivot de 90°. */
  turnCost: 1,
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
} as const;
