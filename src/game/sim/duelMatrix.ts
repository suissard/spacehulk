/**
 * Calcul et agrégation des matrices du banc de duel (distances × monstruosités × nombre de monstres)
 * pour un Ferrailleur et des modificateurs de camp.
 *
 * Pur et déterministe : chaque duel oppose 1 Ferrailleur (attackerCount = 1) à M monstruosités
 * présentes simultanément (1..6), avec calcul de l'écart type d'échantillon sur les valeurs brutes.
 */
import type { ArmorId, LoadoutId } from '../types';
import { wilson, type RateWithCi } from './aggregate';
import {
  DUEL_DEFAULT_ATTACKERS,
  DUEL_DEFAULT_MONSTERS,
  DUEL_MAX_DISTANCE,
  DUEL_MAX_MONSTERS,
  DUEL_MIN_DISTANCE,
  DUEL_MIN_MONSTERS,
  DUEL_MONSTROSITY_IDS,
  runDuel,
  type DuelMonstrosityId,
  type DuelResult,
} from './duel';
import type { DuelUnitModifier } from './duelModifiers';

export const DEFAULT_DUEL_DISTANCES = [2, 4, 6, 8] as const;
export const DEFAULT_DUEL_MONSTER_COUNTS = [1, 2, 3] as const;

export interface DuelUnitDef {
  id: string;
  label: string;
  /** Dotation du Ferrailleur (emplacement L). */
  loadout?: LoadoutId;
  /** Armure du Ferrailleur (emplacement L). */
  armor?: ArmorId;
  /** Modificateurs appliqués au Ferrailleur testé. */
  modifiers?: readonly DuelUnitModifier[];
}

export interface DuelMatrixTask {
  index: number;
  unitId: string;
  squad: Partial<Record<string, LoadoutId>>;
  squadArmors: Partial<Record<string, ArmorId>>;
  attackerCount: number;
  monsterCount: number;
  monstrosity: DuelMonstrosityId;
  distance: number;
  seed: number;
  turnLimit?: number;
  salvagerModifiers?: readonly DuelUnitModifier[];
  sporedModifiers?: readonly DuelUnitModifier[];
}

export interface DuelMatrixEntry {
  unitId: string;
  result: DuelResult;
}

export interface DistributionStats {
  /** Nombre d'itérations brutes (N). */
  n: number;
  /** Moyenne empirique sur les valeurs brutes. */
  mean: number;
  /** Écart type d'échantillon (correction de Bessel, divisé par N - 1 ; 0 si N <= 1). */
  stdDev: number;
  min: number;
  max: number;
  /** Valeurs brutes conservées pour le tracé de l'histogramme. */
  values: readonly number[];
}

export interface DuelMatrixCell {
  unitId: string;
  distance: number;
  monsterCount: number;
  monstrosity: DuelMonstrosityId;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  aborted: number;
  win: RateWithCi;
  avgTurns: number;
  avgSalvagersLost: number;
  avgMonstrosityLost: number;
  avgMonstrosityLostPct: number;
  avgShots: number;
  avgOverwatchShots: number;
  avgOverwatchEntered: number;
  avgMeleeFights: number;
  avgSalvagerHp: number;
  avgSalvagerHpMax: number;
  avgSalvagerHpPct: number;
  avgSalvagerHpOnWin: number;
  avgSalvagerHpOnWinPct: number;
  avgMonstrosityHp: number;
  avgMonstrosityHpMax: number;
  avgMonstrosityHpPct: number;
  avgMonstrosityHpWhenSurvives: number;
  avgMonstrosityHpWhenSurvivesPct: number;
  monstrositySurvivals: number;
  salvagerHpStats: DistributionStats;
  turnsStats: DistributionStats;
}

export interface DuelMatrix {
  unit: DuelUnitDef;
  distances: readonly number[];
  monstrosities: readonly DuelMonstrosityId[];
  rows: readonly (readonly DuelMatrixCell[])[];
  summaryByMonstrosity: readonly DuelMatrixCell[];
  byCellKey: Readonly<Record<string, DuelMatrixCell>>;
}

export type DuelMatrixViewMode = 'BY_COUNT' | 'BY_DISTANCE';

export interface DuelSliceRow {
  readonly key: string;
  readonly label: string;
  readonly sublabel: string;
  readonly cells: readonly DuelMatrixCell[];
}

export interface DuelSliceMatrix {
  readonly unit: DuelUnitDef;
  readonly mode: DuelMatrixViewMode;
  readonly sliceLabel: string;
  readonly monstrosities: readonly DuelMonstrosityId[];
  readonly rows: readonly DuelSliceRow[];
  readonly summaryByMonstrosity: readonly DuelMatrixCell[];
  readonly byCellKey: Readonly<Record<string, DuelMatrixCell>>;
}

export interface DuelMatrixRunConfig {
  units: readonly DuelUnitDef[];
  distances: readonly number[];
  monsterCounts?: readonly number[];
  monstrosities?: readonly DuelMonstrosityId[];
  sporedModifiers?: readonly DuelUnitModifier[];
  iterations: number;
  turnLimit?: number;
}

export function duelCellKey(
  unitId: string,
  distance: number,
  monstrosity: DuelMonstrosityId,
  monsterCount = 1,
): string {
  return `${unitId}::d${distance}::m${monsterCount}::${monstrosity}`;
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

export function normalizeDuelMonsterCounts(counts?: readonly number[]): number[] {
  if (!counts) return [DUEL_DEFAULT_MONSTERS];
  const unique = Array.from(new Set(counts)).sort((a, b) => a - b);
  if (unique.length === 0) {
    throw new Error('Aucun nombre de monstres sélectionné pour le duel.');
  }
  for (const m of unique) {
    if (!Number.isInteger(m) || m < DUEL_MIN_MONSTERS || m > DUEL_MAX_MONSTERS) {
      throw new Error(
        `Nombre de monstres invalide (${m}) : attendu entre ${DUEL_MIN_MONSTERS} et ${DUEL_MAX_MONSTERS}.`,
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

/**
 * Calcule la moyenne et l'écart type d'échantillon (correction de Bessel, divisé par N - 1)
 * directement sur les valeurs brutes des itérations.
 */
export function computeDistributionStats(values: readonly number[]): DistributionStats {
  const n = values.length;
  if (n === 0) {
    return { n: 0, mean: 0, stdDev: 0, min: 0, max: 0, values: [] };
  }
  let sum = 0;
  let min = values[0];
  let max = values[0];
  for (const v of values) {
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const mean = sum / n;
  if (n === 1) {
    return { n, mean, stdDev: 0, min, max, values: [...values] };
  }
  let sqDiffSum = 0;
  for (const v of values) {
    const diff = v - mean;
    sqDiffSum += diff * diff;
  }
  return {
    n,
    mean,
    stdDev: Math.sqrt(sqDiffSum / (n - 1)),
    min,
    max,
    values: [...values],
  };
}

/** Agrège une liste de résultats de duel pour une cellule `(unité, distance, effectif, monstruosité)`. */
export function aggregateDuelCell(
  unitId: string,
  distance: number,
  monstrosity: DuelMonstrosityId,
  results: readonly DuelResult[],
  monsterCount = 1,
): DuelMatrixCell {
  const victories = results.filter((r) => r.outcome === 'VICTORY');
  const losses = results.filter((r) => r.outcome === 'DEFEAT');
  const draws = results.filter((r) => r.outcome === 'ABORTED');
  const finished = results.filter((r) => r.outcome !== 'ABORTED');

  const salvagerHpValues = results.map((r) => r.salvagerHpRemaining);
  const turnValues = finished.map((r) => r.turns);

  const avgSalvagerHp = avg(salvagerHpValues);
  const avgSalvagerHpMax = avg(results.map((r) => r.salvagerHpMax));
  const avgSalvagerHpPct =
    results.length > 0
      ? avg(results.map((r) => (r.salvagerHpMax > 0 ? r.salvagerHpRemaining / r.salvagerHpMax : 0)))
      : 0;
  const avgSalvagerHpOnWin = avg(victories.map((r) => r.salvagerHpRemaining));
  const avgSalvagerHpOnWinPct =
    victories.length > 0
      ? avg(
          victories.map((r) =>
            r.salvagerHpMax > 0 ? r.salvagerHpRemaining / r.salvagerHpMax : 0,
          ),
        )
      : 0;

  const survivingMonsters = results.filter((r) => r.monstrosityHpRemaining > 0);
  const avgMonstrosityHp = avg(results.map((r) => r.monstrosityHpRemaining));
  const avgMonstrosityHpMax = avg(results.map((r) => r.monstrosityHpMax));
  const avgMonstrosityHpPct =
    results.length > 0
      ? avg(
          results.map((r) =>
            r.monstrosityHpMax > 0 ? r.monstrosityHpRemaining / r.monstrosityHpMax : 0,
          ),
        )
      : 0;
  const avgMonstrosityHpWhenSurvives = avg(
    survivingMonsters.map((r) => r.monstrosityHpRemaining),
  );
  const avgMonstrosityHpWhenSurvivesPct =
    survivingMonsters.length > 0
      ? avg(
          survivingMonsters.map((r) =>
            r.monstrosityHpMax > 0 ? r.monstrosityHpRemaining / r.monstrosityHpMax : 0,
          ),
        )
      : 0;

  const avgMonstrosityLost = avg(results.map((r) => r.monstrosityLost));
  const avgMonstrosityLostPct =
    results.length > 0
      ? avg(
          results.map((r) =>
            r.monstrosityTotal > 0 ? r.monstrosityLost / r.monstrosityTotal : 0,
          ),
        )
      : 0;

  return {
    unitId,
    distance,
    monsterCount,
    monstrosity,
    games: results.length,
    wins: victories.length,
    losses: losses.length,
    draws: draws.length,
    aborted: draws.length,
    win: wilson(victories.length, results.length),
    avgTurns: avg(turnValues),
    avgSalvagersLost: avg(results.map((r) => r.salvagersLost)),
    avgMonstrosityLost,
    avgMonstrosityLostPct,
    avgShots: avg(results.map((r) => r.shots)),
    avgOverwatchShots: avg(results.map((r) => r.overwatchShots)),
    avgOverwatchEntered: avg(results.map((r) => r.overwatchEntered)),
    avgMeleeFights: avg(results.map((r) => r.meleeFights)),
    avgSalvagerHp,
    avgSalvagerHpMax,
    avgSalvagerHpPct,
    avgSalvagerHpOnWin,
    avgSalvagerHpOnWinPct,
    avgMonstrosityHp,
    avgMonstrosityHpMax,
    avgMonstrosityHpPct,
    avgMonstrosityHpWhenSurvives,
    avgMonstrosityHpWhenSurvivesPct,
    monstrositySurvivals: survivingMonsters.length,
    salvagerHpStats: computeDistributionStats(salvagerHpValues),
    turnsStats: computeDistributionStats(turnValues),
  };
}

/** Construit le tableau croisé (lignes = distances, colonnes = monstruosités) pour une unité. */
export function buildDuelMatrix(
  unit: DuelUnitDef,
  distances: readonly number[],
  monstrosities: readonly DuelMonstrosityId[],
  entries: readonly DuelMatrixEntry[],
  monsterCount = 1,
): DuelMatrix {
  const sortedDistances = normalizeDuelDistances(distances);
  const buckets = new Map<string, DuelResult[]>();
  const summaryBuckets = new Map<DuelMonstrosityId, DuelResult[]>();

  for (const e of entries) {
    if (e.unitId !== unit.id) continue;
    const mc = e.result.monsterCount ?? 1;
    if (monsterCount > 0 && mc !== monsterCount) continue;

    const bucketKey = `${e.result.distance}::${e.result.monstrosity}`;
    const list = buckets.get(bucketKey);
    if (list) list.push(e.result);
    else buckets.set(bucketKey, [e.result]);

    if (sortedDistances.includes(e.result.distance)) {
      const sumList = summaryBuckets.get(e.result.monstrosity);
      if (sumList) sumList.push(e.result);
      else summaryBuckets.set(e.result.monstrosity, [e.result]);
    }
  }

  const byCellKey: Record<string, DuelMatrixCell> = {};
  const rows = sortedDistances.map((distance) =>
    monstrosities.map((monstrosity) => {
      const key = duelCellKey(unit.id, distance, monstrosity, monsterCount);
      const cell = aggregateDuelCell(
        unit.id,
        distance,
        monstrosity,
        buckets.get(`${distance}::${monstrosity}`) ?? [],
        monsterCount,
      );
      byCellKey[key] = cell;
      return cell;
    }),
  );

  const summaryByMonstrosity = monstrosities.map((monstrosity) => {
    const key = duelCellKey(unit.id, 0, monstrosity, monsterCount);
    const cell = aggregateDuelCell(
      unit.id,
      0,
      monstrosity,
      summaryBuckets.get(monstrosity) ?? [],
      monsterCount,
    );
    byCellKey[key] = cell;
    return cell;
  });

  return {
    unit,
    distances: sortedDistances,
    monstrosities,
    rows,
    summaryByMonstrosity,
    byCellKey,
  };
}

/**
 * Construit une vue matricielle 2D à partir des résultats 3D (distance × nombre × monstruosité) :
 * - `BY_COUNT` : lignes = nombres de monstres, colonnes = monstruosités (à distance fixée ou toutes distances).
 * - `BY_DISTANCE` : lignes = distances, colonnes = monstruosités (à effectif fixé ou tous effectifs).
 */
export function buildDuelSliceMatrix(options: {
  unit: DuelUnitDef;
  mode: DuelMatrixViewMode;
  distances: readonly number[];
  monsterCounts: readonly number[];
  monstrosities: readonly DuelMonstrosityId[];
  entries: readonly DuelMatrixEntry[];
  /** `0` = toutes distances confondues (mode BY_COUNT). */
  fixedDistance: number;
  /** `0` = tous effectifs confondus (mode BY_DISTANCE). */
  fixedMonsterCount: number;
}): DuelSliceMatrix {
  const {
    unit,
    mode,
    distances,
    monsterCounts,
    monstrosities,
    entries,
    fixedDistance,
    fixedMonsterCount,
  } = options;
  const sortedDistances = normalizeDuelDistances(distances);
  const sortedCounts = normalizeDuelMonsterCounts(monsterCounts);

  const byCellKey: Record<string, DuelMatrixCell> = {};
  const summaryBuckets = new Map<DuelMonstrosityId, DuelResult[]>();
  for (const m of monstrosities) summaryBuckets.set(m, []);

  const filtered = entries.filter((e) => {
    if (e.unitId !== unit.id) return false;
    const mc = e.result.monsterCount ?? 1;
    if (!sortedDistances.includes(e.result.distance)) return false;
    if (!sortedCounts.includes(mc)) return false;
    if (mode === 'BY_COUNT' && fixedDistance > 0 && e.result.distance !== fixedDistance) {
      return false;
    }
    if (mode === 'BY_DISTANCE' && fixedMonsterCount > 0 && mc !== fixedMonsterCount) {
      return false;
    }
    return true;
  });

  for (const e of filtered) {
    const list = summaryBuckets.get(e.result.monstrosity);
    if (list) list.push(e.result);
  }

  let rows: DuelSliceRow[];
  let sliceLabel: string;

  if (mode === 'BY_COUNT') {
    sliceLabel =
      fixedDistance > 0
        ? `Distance : ${fixedDistance} case${fixedDistance > 1 ? 's' : ''}`
        : `Synthèse (${sortedDistances.length} distances)`;
    rows = sortedCounts.map((mc) => ({
      key: `m${mc}`,
      label: `${mc} monstre${mc > 1 ? 's' : ''}`,
      sublabel: mc === 1 ? 'Duel individuel' : `${mc} présents ensemble`,
      cells: monstrosities.map((monstrosity) => {
        const cellResults = filtered
          .filter((e) => (e.result.monsterCount ?? 1) === mc && e.result.monstrosity === monstrosity)
          .map((e) => e.result);
        const cell = aggregateDuelCell(unit.id, fixedDistance, monstrosity, cellResults, mc);
        byCellKey[duelCellKey(unit.id, fixedDistance, monstrosity, mc)] = cell;
        return cell;
      }),
    }));
  } else {
    sliceLabel =
      fixedMonsterCount > 0
        ? `Effectif : ${fixedMonsterCount} monstre${fixedMonsterCount > 1 ? 's' : ''}`
        : `Synthèse (${sortedCounts.length} effectifs)`;
    rows = sortedDistances.map((d) => ({
      key: `d${d}`,
      label: `${d} case${d > 1 ? 's' : ''}`,
      sublabel: d <= 2 ? 'Contact / CàC' : 'Tir / Alerte',
      cells: monstrosities.map((monstrosity) => {
        const cellResults = filtered
          .filter((e) => e.result.distance === d && e.result.monstrosity === monstrosity)
          .map((e) => e.result);
        const cell = aggregateDuelCell(unit.id, d, monstrosity, cellResults, fixedMonsterCount);
        byCellKey[duelCellKey(unit.id, d, monstrosity, fixedMonsterCount)] = cell;
        return cell;
      }),
    }));
  }

  const summaryDist = mode === 'BY_COUNT' ? fixedDistance : 0;
  const summaryCount = mode === 'BY_DISTANCE' ? fixedMonsterCount : 0;
  const summaryByMonstrosity = monstrosities.map((monstrosity) => {
    const cell = aggregateDuelCell(
      unit.id,
      summaryDist,
      monstrosity,
      summaryBuckets.get(monstrosity) ?? [],
      summaryCount,
    );
    byCellKey[duelCellKey(unit.id, summaryDist, monstrosity, summaryCount)] = cell;
    return cell;
  });

  return {
    unit,
    mode,
    sliceLabel,
    monstrosities,
    rows,
    summaryByMonstrosity,
    byCellKey,
  };
}

/** Déplie la matrice en tâches unitaires (graines 1..N par cellule). */
export function expandDuelTasks(config: DuelMatrixRunConfig): DuelMatrixTask[] {
  const monstrosities = config.monstrosities ?? DUEL_MONSTROSITY_IDS;
  const distances = normalizeDuelDistances(config.distances);
  const monsterCounts = normalizeDuelMonsterCounts(config.monsterCounts);
  if (!Number.isInteger(config.iterations) || config.iterations < 1) {
    throw new Error(`Nombre d'itérations invalide (${config.iterations}) : attendu >= 1.`);
  }
  const tasks: DuelMatrixTask[] = [];
  let index = 0;
  for (const unit of config.units) {
    const { squad, squadArmors } = unitToSquad(unit);
    for (const distance of distances) {
      for (const monsterCount of monsterCounts) {
        for (const monstrosity of monstrosities) {
          for (let seed = 1; seed <= config.iterations; seed++) {
            tasks.push({
              index: index++,
              unitId: unit.id,
              squad,
              squadArmors,
              attackerCount: DUEL_DEFAULT_ATTACKERS,
              monsterCount,
              monstrosity,
              distance,
              seed,
              turnLimit: config.turnLimit,
              ...(unit.modifiers?.length ? { salvagerModifiers: unit.modifiers } : {}),
              ...(config.sporedModifiers?.length
                ? { sporedModifiers: config.sporedModifiers }
                : {}),
            });
          }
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
  const monsterCounts = normalizeDuelMonsterCounts(config.monsterCounts);
  const tasks = expandDuelTasks({ ...config, distances, monsterCounts, monstrosities });
  const entries: DuelMatrixEntry[] = tasks.map((t) => ({
    unitId: t.unitId,
    result: runDuel({
      distance: t.distance,
      attackerCount: t.attackerCount,
      monsterCount: t.monsterCount,
      monstrosity: t.monstrosity,
      squad: t.squad,
      squadArmors: t.squadArmors,
      seed: t.seed,
      turnLimit: t.turnLimit,
      salvagerModifiers: t.salvagerModifiers,
      sporedModifiers: t.sporedModifiers,
    }),
  }));

  const out: Record<string, DuelMatrix> = {};
  for (const unit of config.units) {
    out[unit.id] = buildDuelMatrix(unit, distances, monstrosities, entries, monsterCounts[0]);
  }
  return out;
}

/** Exécute la matrice (distances × monstruosités) pour une seule unité. */
export function runDuelUnitMatrix(config: {
  unit: DuelUnitDef;
  distances: readonly number[];
  monsterCounts?: readonly number[];
  monstrosities?: readonly DuelMonstrosityId[];
  sporedModifiers?: readonly DuelUnitModifier[];
  iterations: number;
  turnLimit?: number;
}): DuelMatrix {
  return runDuelMatrix({
    units: [config.unit],
    distances: config.distances,
    monsterCounts: config.monsterCounts,
    monstrosities: config.monstrosities,
    sporedModifiers: config.sporedModifiers,
    iterations: config.iterations,
    turnLimit: config.turnLimit,
  })[config.unit.id];
}
