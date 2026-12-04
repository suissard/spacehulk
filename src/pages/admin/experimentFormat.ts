import type { ExperimentMetric } from '../../game/sim/experiment';
import { num, pct } from './adminFormat';

/** Valeur formatée d'une métrique (au moins une décimale hors pourcentage). */
export function formatMetric(metric: ExperimentMetric, v: number, digits = 1): string {
  return metric === 'win' ? pct(v, digits) : num(v, Math.max(1, digits));
}

/** Écart formaté (points de % pour le taux de victoire). */
export function formatDelta(metric: ExperimentMetric, v: number): string {
  return metric === 'win' ? `${(v * 100).toFixed(1)} pts` : num(v, 2);
}
