/**
 * Calcul et agrégation du tableau croisé (distances × monstruosités) pour un Ferrailleur.
 *
 * Pur et déterministe : chaque duel oppose 1 seul Ferrailleur à 1 seule monstruosité
 * (attackerCount = 1), et les résultats sont agrégés par (unité × distance × monstruosité).
 */
import type { ArmorId, LoadoutId } from '../types';
import { wilson, type RateWithCi } from './aggregate';
import {
  DUEL_DEFAULT_ATTACKERS,
  DUEL_MAX_DISTANCE,
  DUEL_MIN_DISTANCE,
  DUEL_MONSTROSITY_IDS,
  runDuel,
  type DuelMonstrosityId,
  type DuelResult,
} from './duel';

export const DEFAULT_DUEL_DISTANCES = [2, 4, 6, 8] as const;

export interface DuelUnitDef {
  id: string;
  label: string;
  /** Dotation du Ferrailleur (emplacement L). */
  loadout?: LoadoutId;
  /** Armure du Ferrailleur (emplacement L). */
  armor?: ArmorId;
}

export interface DuelMatrixTask {
  index: number;
  unitId: string;
  squad: Partial<Record<string, LoadoutId>>;
  squadArmors: Partial<Record<string, ArmorId>>;
  attackerCount: number;
  monstrosity: DuelMonstrosityId;
  distance: number;
  seed: number;
  turnLimit?: number;
}

export interface DuelMatrixEntry {
  unitId: string;
  result: DuelResult;
}

export interface DuelMatrixCell {
  unitId: string;
  distance: number;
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
  unit: DuelUnitDef;
  distances: readonly number[];
  monstrosities: readonly DuelMonstrosityId[];
  rows: readonly (readonly DuelMatrixCell[])[];
  summaryByMonstrosity: readonly DuelMatrixCell[];
  byCellKey: Readonly<Record<string, DuelMatrixCell>>;
}

export interface DuelMatrixRunConfig {
  units: readonly DuelUnitDef[];
  distances: readonly number[];
  monstrosities?: readonly DuelMonstrosityId[];
  iterations: number;
  turnLimit?: number;
}

export function duelCellKey(
  unitId: string,
  distance: number,
  monstrosity: DuelMonstrosityId,
): string {
  return `${unitId}::d${distance}::${monstrosity}`;
}

export function normalizeDuelDistances(distances: readonly number[]): number[] {
  const unique = Array.from(new Set(distances)).sort((a, b) => a - b);
  if (unique.length === 0) {
    throw new Error('Aucune distance sélectionnée pour le duel.');
  }
  for (const d of unique) {
    if (!Number.isInteger(d) || d < DUEL_MIN_DISTANCE || d > DUEL_MAX_DISTANCE) {
      throw new Error(
        `Distance de duel invalide (${d}) : attendue entre ${DUEL_MIN_DISTANCE} et ${DUEL_MAX_DISTANCE}.`,
      );
    }
  }
  return unique;
}

function unitToSquad(unit: DuelUnitDef): {
  squad: Partial<Record<string, LoadoutId>>;
  squadArmors: Partial<Record<string, ArmorId>>;
} {
  return {
    squad: unit.loadout ? { L: unit.loadout } : {},
    squadArmors: unit.armor ? { L: unit.armor } : {},
  };
}

const avg = (xs: readonly number[]): number =>
  xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;

/** Agrège une liste de résultats de duel pour une cellule `(unité, distance, monstruosité)`. */
export function aggregateDuelCell(
  unitId: string,
  distance: number,
  monstrosity: DuelMonstrosityId,
  results: readonly DuelResult[],
): DuelMatrixCell {
  const wins = results.filter((r) => r.outcome === 'VICTORY').length;
  const losses = results.filter((r) => r.outcome === 'DEFEAT').length;
  const aborted = results.filter((r) => r.outcome === 'ABORTED').length;
  const finished = results.filter((r) => r.outcome !== 'ABORTED');

  return {
    unitId,
    distance,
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

/** Construit le tableau croisé (lignes = distances, colonnes = monstruosités) pour une unité. */
export function buildDuelMatrix(
  unit: DuelUnitDef,
  distances: readonly number[],
  monstrosities: readonly DuelMonstrosityId[],
  entries: readonly DuelMatrixEntry[],
): DuelMatrix {
  const sortedDistances = normalizeDuelDistances(distances);
  const buckets = new Map<string, DuelResult[]>();
  const summaryBuckets = new Map<DuelMonstrosityId, DuelResult[]>();

  for (const e of entries) {
    if (e.unitId !== unit.id) continue;
    const key = duelCellKey(e.unitId, e.result.distance, e.result.monstrosity);
    const list = buckets.get(key);
    if (list) list.push(e.result);
    else buckets.set(key, [e.result]);

    if (sortedDistances.includes(e.result.distance)) {
      const sumList = summaryBuckets.get(e.result.monstrosity);
      if (sumList) sumList.push(e.result);
      else summaryBuckets.set(e.result.monstrosity, [e.result]);
    }
  }

  const byCellKey: Record<string, DuelMatrixCell> = {};
  const rows = sortedDistances.map((distance) =>
    monstrosities.map((monstrosity) => {
      const key = duelCellKey(unit.id, distance, monstrosity);
      const cell = aggregateDuelCell(unit.id, distance, monstrosity, buckets.get(key) ?? []);
      byCellKey[key] = cell;
      return cell;
    }),
  );

  const summaryByMonstrosity = monstrosities.map((monstrosity) =>
    aggregateDuelCell(unit.id, 0, monstrosity, summaryBuckets.get(monstrosity) ?? []),
  );

  return {
    unit,
    distances: sortedDistances,
    monstrosities,
    rows,
    summaryByMonstrosity,
    byCellKey,
  };
}

/** Déplie la matrice en tâches unitaires 1v1 (graines 1..N par cellule). */
export function expandDuelTasks(config: DuelMatrixRunConfig): DuelMatrixTask[] {
  const monstrosities = config.monstrosities ?? DUEL_MONSTROSITY_IDS;
  const distances = normalizeDuelDistances(config.distances);
  if (!Number.isInteger(config.iterations) || config.iterations < 1) {
    throw new Error(`Nombre d'itérations invalide (${config.iterations}) : attendu >= 1.`);
  }
  const tasks: DuelMatrixTask[] = [];
  let index = 0;
  for (const unit of config.units) {
    const { squad, squadArmors } = unitToSquad(unit);
    for (const distance of distances) {
      for (const monstrosity of monstrosities) {
        for (let seed = 1; seed <= config.iterations; seed++) {
          tasks.push({
            index: index++,
            unitId: unit.id,
            squad,
            squadArmors,
            attackerCount: DUEL_DEFAULT_ATTACKERS,
            monstrosity,
            distance,
            seed,
            turnLimit: config.turnLimit,
          });
        }
      }
    }
  }
  return tasks;
}

/** Exécute une matrice complète de manière synchrone pour un ensemble d'unités. */
export function runDuelMatrix(config: DuelMatrixRunConfig): Record<string, DuelMatrix> {
  const monstrosities = config.monstrosities ?? DUEL_MONSTROSITY_IDS;
  const distances = normalizeDuelDistances(config.distances);
  const tasks = expandDuelTasks({ ...config, distances, monstrosities });
  const entries: DuelMatrixEntry[] = tasks.map((t) => ({
    unitId: t.unitId,
    result: runDuel({
      distance: t.distance,
      attackerCount: t.attackerCount,
      monstrosity: t.monstrosity,
      squad: t.squad,
      squadArmors: t.squadArmors,
      seed: t.seed,
      turnLimit: t.turnLimit,
    }),
  }));

  const out: Record<string, DuelMatrix> = {};
  for (const unit of config.units) {
    out[unit.id] = buildDuelMatrix(unit, distances, monstrosities, entries);
  }
  return out;
}

/** Exécute la matrice (distances × monstruosités) pour une seule unité. */
export function runDuelUnitMatrix(config: {
  unit: DuelUnitDef;
  distances: readonly number[];
  monstrosities?: readonly DuelMonstrosityId[];
  iterations: number;
  turnLimit?: number;
}): DuelMatrix {
  return runDuelMatrix({
    units: [config.unit],
    distances: config.distances,
    monstrosities: config.monstrosities,
    iterations: config.iterations,
    turnLimit: config.turnLimit,
  })[config.unit.id];
}
