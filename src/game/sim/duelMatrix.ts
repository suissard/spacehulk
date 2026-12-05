/**
 * Calcul et agrégation du tableau croisé (troupes × monstruosités) pour le banc de duel.
 *
 * Pur et déterministe : réutilise `wilson` pour les intervalles de confiance à 95 %.
 */
import type { ArmorId, LoadoutId } from '../types';
import { wilson, type RateWithCi } from './aggregate';
import {
  DUEL_MONSTROSITY_IDS,
  runDuel,
  type DuelMonstrosityId,
  type DuelResult,
} from './duel';

export interface DuelTroopDef {
  id: string;
  label: string;
  squad: Partial<Record<string, LoadoutId>>;
  squadArmors: Partial<Record<string, ArmorId>>;
}

export interface DuelMatrixTask {
  index: number;
  troopId: string;
  squad: Partial<Record<string, LoadoutId>>;
  squadArmors: Partial<Record<string, ArmorId>>;
  monstrosity: DuelMonstrosityId;
  distance: number;
  seed: number;
  turnLimit?: number;
}

export interface DuelMatrixEntry {
  troopId: string;
  result: DuelResult;
}

export interface DuelMatrixCell {
  troopId: string;
  monstrosity: DuelMonstrosityId;
  games: number;
  wins: number;
  losses: number;
  aborted: number;
  win: RateWithCi;
  avgTurns: number;
  avgSalvagersLost: number;
  avgMonstrosityLost: number;
  avgShots: number;
  avgOverwatchShots: number;
  avgOverwatchEntered: number;
  avgMeleeFights: number;
}

export interface DuelMatrix {
  troops: readonly DuelTroopDef[];
  monstrosities: readonly DuelMonstrosityId[];
  rows: readonly (readonly DuelMatrixCell[])[];
  byCellKey: Readonly<Record<string, DuelMatrixCell>>;
}

export interface DuelMatrixRunConfig {
  troops: readonly DuelTroopDef[];
  monstrosities?: readonly DuelMonstrosityId[];
  distance: number;
  iterations: number;
  turnLimit?: number;
}

export function duelCellKey(troopId: string, monstrosity: DuelMonstrosityId): string {
  return `${troopId}::${monstrosity}`;
}

const avg = (xs: readonly number[]): number =>
  xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;

/** Agrège une liste de résultats de duel pour une cellule `(troupe, monstruosité)`. */
export function aggregateDuelCell(
  troopId: string,
  monstrosity: DuelMonstrosityId,
  results: readonly DuelResult[],
): DuelMatrixCell {
  const wins = results.filter((r) => r.outcome === 'VICTORY').length;
  const losses = results.filter((r) => r.outcome === 'DEFEAT').length;
  const aborted = results.filter((r) => r.outcome === 'ABORTED').length;
  const finished = results.filter((r) => r.outcome !== 'ABORTED');

  return {
    troopId,
    monstrosity,
    games: results.length,
    wins,
    losses,
    aborted,
    win: wilson(wins, results.length),
    avgTurns: avg(finished.map((r) => r.turns)),
    avgSalvagersLost: avg(results.map((r) => r.salvagersLost)),
    avgMonstrosityLost: avg(results.map((r) => r.monstrosityLost)),
    avgShots: avg(results.map((r) => r.shots)),
    avgOverwatchShots: avg(results.map((r) => r.overwatchShots)),
    avgOverwatchEntered: avg(results.map((r) => r.overwatchEntered)),
    avgMeleeFights: avg(results.map((r) => r.meleeFights)),
  };
}

/** Construit le tableau croisé (lignes = troupes, colonnes = monstruosités). */
export function buildDuelMatrix(
  troops: readonly DuelTroopDef[],
  monstrosities: readonly DuelMonstrosityId[],
  entries: readonly DuelMatrixEntry[],
): DuelMatrix {
  const buckets = new Map<string, DuelResult[]>();
  for (const e of entries) {
    const key = duelCellKey(e.troopId, e.result.monstrosity);
    const list = buckets.get(key);
    if (list) list.push(e.result);
    else buckets.set(key, [e.result]);
  }

  const byCellKey: Record<string, DuelMatrixCell> = {};
  const rows = troops.map((troop) =>
    monstrosities.map((monstrosity) => {
      const key = duelCellKey(troop.id, monstrosity);
      const cell = aggregateDuelCell(troop.id, monstrosity, buckets.get(key) ?? []);
      byCellKey[key] = cell;
      return cell;
    }),
  );

  return { troops, monstrosities, rows, byCellKey };
}

/** Déplie la matrice en tâches unitaires (graines 1..N par cellule). */
export function expandDuelTasks(config: DuelMatrixRunConfig): DuelMatrixTask[] {
  const monstrosities = config.monstrosities ?? DUEL_MONSTROSITY_IDS;
  if (!Number.isInteger(config.iterations) || config.iterations < 1) {
    throw new Error(`Nombre d'itérations invalide (${config.iterations}) : attendu >= 1.`);
  }
  const tasks: DuelMatrixTask[] = [];
  let index = 0;
  for (const troop of config.troops) {
    for (const monstrosity of monstrosities) {
      for (let seed = 1; seed <= config.iterations; seed++) {
        tasks.push({
          index: index++,
          troopId: troop.id,
          squad: troop.squad,
          squadArmors: troop.squadArmors,
          monstrosity,
          distance: config.distance,
          seed,
          turnLimit: config.turnLimit,
        });
      }
    }
  }
  return tasks;
}

/** Exécute une matrice complète de manière synchrone (tests et vérifications). */
export function runDuelMatrix(config: DuelMatrixRunConfig): DuelMatrix {
  const monstrosities = config.monstrosities ?? DUEL_MONSTROSITY_IDS;
  const tasks = expandDuelTasks({ ...config, monstrosities });
  const entries: DuelMatrixEntry[] = tasks.map((t) => ({
    troopId: t.troopId,
    result: runDuel({
      distance: t.distance,
      monstrosity: t.monstrosity,
      squad: t.squad,
      squadArmors: t.squadArmors,
      seed: t.seed,
      turnLimit: t.turnLimit,
    }),
  }));
  return buildDuelMatrix(config.troops, monstrosities, entries);
}
