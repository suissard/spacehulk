/**
 * Constantes cinématiques et fonctions pures partagées entre la physique visuelle
 * (trajectoires de mort) et la règle déterministe d'impact d'obstacle.
 *
 * Aucune dépendance DOM, Canvas ou aléatoire.
 */

export const KILL_PHYSICS_CONSTANTS = {
  /** Vitesse initiale (cases/s) par unité de (force / masse). */
  BASE_VELOCITY: 6.0,
  /** Coefficient d'amortissement visqueux linéaire (s^-1). */
  DAMPING: 4.0,
  /** Vitesse en dessous de laquelle un corps projeté s'immobilise (cases/s). */
  STOP_SPEED: 0.08,
  /** Rayon de collision du corps projeté (en fraction de case). */
  BODY_RADIUS: 0.22,
  /** Seuil de vitesse normale au contact d'un mur déclenchant l'éclatement (cases/s). */
  EXPLODE_SPEED_THRESHOLD: 8.5,
  /** Facteur de restitution normale lors d'un rebond amorti. */
  RESTITUTION: 0.42,
  /** Frottement tangentiel appliqué lors d'un rebond. */
  TANGENTIAL_FRICTION: 0.85,
  /** Nombre maximal de rebonds avant immobilisation forcée. */
  MAX_BOUNCES: 3,
  /** Pas d'intégration fixe (s). */
  SUBSTEP_S: 1 / 120,
  /** Durée maximale de simulation (s), garde-fou contre toute boucle infinie. */
  MAX_DURATION_S: 1.5,
  /** Distance moyenne entre le centre de la case et la bordure d'obstacle adjacente. */
  ADJACENT_OBSTACLE_GAP: 0.28,
  /** Dégâts bruts par unité de vitesse d'impact (PV / (case/s)). */
  IMPACT_DAMAGE_PER_SPEED: 0.55,
  /** Plafond strict de dégâts bruts d'impact d'obstacle (PV). */
  MAX_OBSTACLE_IMPACT_DAMAGE: 12,
} as const;

/**
 * Calcule la vitesse initiale de projection (cases/s) proportionnelle à `force`
 * et inversement proportionnelle à `mass`.
 */
export function computeLaunchSpeed(force: number, mass: number): number {
  if (!Number.isFinite(force) || force <= 0) return 0;
  const safeMass = Number.isFinite(mass) && mass > 0 ? mass : 1.0;
  return (KILL_PHYSICS_CONSTANTS.BASE_VELOCITY * force) / safeMass;
}

/**
 * Vitesse résiduelle après parcours de `distance` cases sous amortissement linéaire
 * (`dv/dt = -DAMPING * v` <=> `dv/dx = -DAMPING`).
 */
export function computeResidualSpeed(launchSpeed: number, distanceTiles: number): number {
  if (!Number.isFinite(launchSpeed) || launchSpeed <= 0) return 0;
  const d = Math.max(0, Number.isFinite(distanceTiles) ? distanceTiles : 0);
  return Math.max(0, launchSpeed - KILL_PHYSICS_CONSTANTS.DAMPING * d);
}

/**
 * Calcule de manière déterministe la vitesse d'impact contre un obstacle bloquant
 * lors d'une projection de règle (armes qui repoussent).
 */
export function computeObstacleImpactSpeed(params: {
  readonly force: number;
  readonly mass: number;
  readonly hits?: number;
  readonly obstacleDistanceTiles?: number;
}): number {
  if (!Number.isFinite(params.force) || params.force <= 0) return 0;
  const hits = Math.max(1, Math.floor(params.hits ?? 1));
  const effectiveForce = params.force * (1 + 0.25 * (hits - 1));
  const v0 = computeLaunchSpeed(effectiveForce, params.mass);
  return computeResidualSpeed(
    v0,
    params.obstacleDistanceTiles ?? KILL_PHYSICS_CONSTANTS.ADJACENT_OBSTACLE_GAP,
  );
}
