/**
 * Tirage de la composition d'un Sporulé révélé, pondéré selon le palier du contrat.
 *
 * Déterministe sans consommer le flux de dés : la valeur est un hachage de la graine des
 * compositions (`GameState.enemySeed`, figée au lancement) et de l'identifiant de l'unité.
 * Une partie rejouée avec la même graine fait apparaître exactement les mêmes unités.
 */
import { ENEMY_ROSTER_WEIGHTS } from './generator/difficulty';
import { DEFAULT_ENEMY_PRESET_ID, enemyCompositionOf } from './enemyProfile';
import { getUnitPreset } from './catalog/units';
import { hashString, mixSeed } from './rng';
import type { EnemyComposition, GameState, MissionDef } from './types';

const DEFAULT_WEIGHTS: Readonly<Record<string, number>> = { [DEFAULT_ENEMY_PRESET_ID]: 1 };
const ROSTER_SALT = 0x5e0f_ba11;

/** Table de poids applicable au contrat (tutoriels et contrats sans palier : Sporulé seul). */
export function getEnemyRosterWeights(
  mission: Pick<MissionDef, 'balance' | 'isTutorial'>,
): Readonly<Record<string, number>> {
  if (mission.isTutorial) return DEFAULT_WEIGHTS;
  const tier = mission.balance?.tier;
  if (!tier) return DEFAULT_WEIGHTS;
  const clamped = Math.min(5, Math.max(1, Math.round(tier)));
  return ENEMY_ROSTER_WEIGHTS[clamped] ?? DEFAULT_WEIGHTS;
}

/** Choisit un preset dans `weights` pour une valeur `u` uniforme dans [0, 1). */
export function pickWeightedPreset(weights: Readonly<Record<string, number>>, u: number): string {
  const entries = Object.entries(weights).filter(([id, w]) => w > 0 && getUnitPreset(id));
  const total = entries.reduce((n, [, w]) => n + w, 0);
  if (total <= 0) return DEFAULT_ENEMY_PRESET_ID;
  let acc = u * total;
  for (const [id, w] of entries) {
    if (acc < w) return id;
    acc -= w;
  }
  return entries[entries.length - 1][0];
}

/** Graine des compositions d'une partie (repli : identité du contrat). */
function rosterSeed(state: Pick<GameState, 'enemySeed' | 'mission'>): number {
  return state.enemySeed ?? state.mission.seed ?? hashString(state.mission.id);
}

/** Preset tiré pour l'unité d'identifiant numérique `entityId`. */
export function rollEnemyPresetId(
  state: Pick<GameState, 'enemySeed' | 'mission'>,
  entityId: number,
): string {
  const weights = getEnemyRosterWeights(state.mission);
  const keys = Object.keys(weights);
  if (keys.length === 1) return keys[0];
  const u = mixSeed(mixSeed(rosterSeed(state), ROSTER_SALT), entityId) / 0x1_0000_0000;
  return pickWeightedPreset(weights, u);
}

/**
 * Composition tirée pour l'unité `entityId`. `undefined` pour le Sporulé par défaut (l'état
 * reste identique à celui d'avant les compositions).
 */
export function rollEnemyComposition(
  state: Pick<GameState, 'enemySeed' | 'mission'>,
  entityId: number,
): EnemyComposition | undefined {
  const id = rollEnemyPresetId(state, entityId);
  return id === DEFAULT_ENEMY_PRESET_ID ? undefined : enemyCompositionOf(id);
}
