import type { UnitD100State } from '../types';

/**
 * Interrupteur de la mécanique de batterie dorsale (ÉN).
 *
 * Décision produit du 2026-12-07 : la gestion d'énergie en cours de contrat n'apporte rien
 * au joueur. Tant que `unlimited` vaut `true`, la batterie ne se vide jamais (ni par tour,
 * ni sous les coups, ni en mêlée) et l'action « Batterie » n'est plus proposée.
 * Toute la mécanique reste en place : repasser à `false` la réactive telle quelle.
 * Les tests peuvent basculer l'interrupteur pour couvrir la mécanique dormante.
 */
export const ENERGY_SETTINGS: { unlimited: boolean } = { unlimited: true };

/** Vrai si la batterie dorsale est actuellement illimitée. */
export function isEnergyUnlimited(): boolean {
  return ENERGY_SETTINGS.unlimited;
}

/** Coût en PA de l'action tactique de recharge de batterie. */
export const ENERGY_RECHARGE_AP_COST = 2;

/** Fraction de `maxEnergy` restaurée par une action de recharge (40 %). */
export const ENERGY_RECHARGE_FRACTION = 0.4;

export type RechargeCheck =
  | { readonly ok: true; readonly gain: number }
  | { readonly ok: false; readonly reason: string };

/** Calcule le gain effectif d'énergie (plafonné à `maxEnergy - energy`). */
export function computeRechargeGain(
  d100: Pick<UnitD100State, 'energy' | 'maxEnergy'>,
): number {
  if (d100.maxEnergy <= 0 || d100.energy >= d100.maxEnergy) return 0;
  const raw = Math.ceil(d100.maxEnergy * ENERGY_RECHARGE_FRACTION);
  return Math.max(0, Math.min(d100.maxEnergy - d100.energy, raw));
}

/** Vérifie si la batterie d'une unité d100 peut être rechargée ce tour-ci. */
export function canRechargeEnergy(d100: UnitD100State | undefined): RechargeCheck {
  if (isEnergyUnlimited()) {
    return { ok: false, reason: 'Énergie illimitée : aucune recharge nécessaire.' };
  }
  if (!d100 || d100.maxEnergy <= 0) {
    return {
      ok: false,
      reason: 'Cette armure ne dispose pas de batterie de servomoteurs.',
    };
  }
  if (d100.empDisabled) {
    return {
      ok: false,
      reason: 'Servomoteurs verrouillés par IEM — recharge impossible ce tour.',
    };
  }
  if (d100.energy >= d100.maxEnergy) {
    return {
      ok: false,
      reason: 'Batterie déjà chargée au maximum.',
    };
  }
  return { ok: true, gain: computeRechargeGain(d100) };
}

/** Applique la recharge (+40 % `maxEnergy`, plafonnée à `maxEnergy`) sans muter l'entrée. */
export function applyEnergyRecharge(d100: UnitD100State): {
  readonly next: UnitD100State;
  readonly gained: number;
} {
  const gain = computeRechargeGain(d100);
  if (gain <= 0) {
    return { next: d100, gained: 0 };
  }
  const nextEnergy = Math.min(d100.maxEnergy, d100.energy + gain);
  return {
    next: { ...d100, energy: nextEnergy },
    gained: Math.round((nextEnergy - d100.energy) * 100) / 100,
  };
}

/** Applique la consommation passive par tour (`energyDrainPerTurn`), bornée à 0. */
export function applyTurnEnergyDrain(
  d100: UnitD100State,
  drainPerTurn: number,
): UnitD100State {
  if (isEnergyUnlimited() || drainPerTurn <= 0 || d100.maxEnergy <= 0) return d100;
  const nextEnergy = Math.max(0, d100.energy - drainPerTurn);
  if (nextEnergy === d100.energy) return d100;
  return { ...d100, energy: nextEnergy };
}
