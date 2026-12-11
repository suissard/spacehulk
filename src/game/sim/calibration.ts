/**
 * Banc de mesure reproductible du modèle de combat d100 et comparaison à la référence figée
 * (`docs/calibrage/corpus-v2-d100.json` par défaut, ou `--ref=v1` pour l'archive `corpus-v1-d6.json`).
 *
 * Pur TypeScript (zéro dépendance Node, DOM ou localStorage). Exécuté en local
 * via `scripts/calibrate-d100.mjs` ou depuis Vitest.
 */
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';
import { getProceduralMission } from '../missions';
import { SALVAGER_AI_PROFILES } from '../salvagerAi';
import type { MissionDef, WinType } from '../types';
import {
  aggregateResults,
  computeBalanceHash,
  wilson,
  type EnemyTypeStats,
  type MeleeStats,
  type RateWithCi,
  type WeaponStats,
} from './aggregate';
import { runMatch, type MatchOutcome, type MatchResult } from './runMatch';

export const CALIBRATION_CORPUS_VERSION = 'corpus-v2';
export const CALIBRATION_CORPUS_V1_VERSION = 'corpus-v1';
export const CALIBRATION_POLICY_ID = 'prudent' as const;
export const CALIBRATION_TURN_LIMIT = 40;
export const CALIBRATION_REACTIONS = true;

export const CALIBRATION_SEEDS: readonly number[] = Array.from({ length: 40 }, (_, i) => i + 1);

export interface CalibrationContractSpec {
  readonly id: string;
  readonly label: string;
  readonly source: 'procedural' | 'reference';
  readonly mission: MissionDef;
}

export interface CalibrationTiming {
  readonly totalMs: number;
  readonly avgMsPerMatch: number;
  readonly medianMs: number;
  readonly minMs: number;
  readonly maxMs: number;
}

export interface CalibrationBucketStats {
  readonly key: string;
  readonly label: string;
  readonly games: number;
  readonly victories: number;
  readonly failedExtracted?: number;
  readonly defeats: number;
  readonly aborted: number;
  readonly win: RateWithCi;
  readonly defeatRate: number;
  readonly avgTurns: number;
  readonly avgTurnsVictory: number;
  readonly avgTurnsDefeat: number;
  readonly avgLosses: number;
  readonly avgKills: number;
  readonly lossCauses: readonly { readonly cause: string; readonly count: number }[];
  readonly defeatReasons: readonly { readonly reason: string; readonly count: number }[];
  readonly timing?: CalibrationTiming;
}

export interface CalibrationContractStats extends CalibrationBucketStats {
  readonly winType: WinType;
  readonly tier: number | null;
  readonly hasMother: boolean;
}

export interface CalibrationReport {
  readonly corpusVersion: string;
  readonly date?: string;
  readonly balanceHash?: string;
  readonly model: string;
  readonly policyId: string;
  readonly reason?: string;
  readonly seeds: readonly number[];
  readonly turnLimit: number;
  readonly reactions: boolean;
  readonly global: CalibrationBucketStats;
  readonly byContract: readonly CalibrationContractStats[];
  readonly diagnostics: {
    readonly weapons: readonly WeaponStats[];
    readonly melee: readonly MeleeStats[];
    readonly enemies: readonly EnemyTypeStats[];
    readonly refusals: number;
    readonly forcedEnds: number;
  };
}

export interface CalibrationContractDelta {
  readonly key: string;
  readonly label: string;
  readonly winType: WinType;
  readonly referenceRate: number;
  readonly d100Rate: number;
  readonly deltaPts: number;
  readonly absDeltaPts: number;
  readonly wilsonOverlap: boolean;
  readonly within10Pts: boolean;
  readonly referenceAvgMs: number | null;
  readonly d100AvgMs: number | null;
}

export interface CalibrationComparison {
  readonly corpusVersion: string;
  readonly globalReferenceRate: number;
  readonly globalD100Rate: number;
  readonly globalDeltaPts: number;
  readonly globalAbsDeltaPts: number;
  readonly globalWilsonOverlap: boolean;
  readonly maxContractAbsDeltaPts: number;
  readonly worstContractKey: string;
  readonly referenceAvgMsPerMatch: number | null;
  readonly d100AvgMsPerMatch: number | null;
  readonly timeRatio: number | null;
  readonly criteria: {
    readonly globalWithin3Pts: boolean;
    readonly globalWilsonOverlaps: boolean;
    readonly allContractsWithin10Pts: boolean;
    readonly timeWithin1_5x: boolean | null;
    readonly allPassed: boolean;
  };
  readonly byContract: readonly CalibrationContractDelta[];
}

export interface RunCalibrationOptions {
  readonly seeds?: readonly number[];
  readonly contracts?: readonly CalibrationContractSpec[];
  readonly date?: string;
  readonly reason?: string;
  readonly now?: () => number;
  readonly onContractDone?: (contractStats: CalibrationContractStats, index: number, total: number) => void;
}

/** Retourne le corpus fixe de 8 contrats (procéduraux #1..#6 + 2 cartes fixes de référence). */
export function getCalibrationCorpus(): readonly CalibrationContractSpec[] {
  const procedural = [1, 2, 3, 4, 5, 6].map((n) => {
    const mission = getProceduralMission(n);
    return {
      id: mission.id,
      label: `Procédural #${n} (${mission.winType})`,
      source: 'procedural' as const,
      mission,
    };
  });

  const m2 = REFERENCE_MISSIONS[1];
  const m4 = REFERENCE_MISSIONS[3];
  return [
    ...procedural,
    {
      id: m2.id,
      label: `${m2.code} · ${m2.title}`,
      source: 'reference' as const,
      mission: m2,
    },
    {
      id: m4.id,
      label: `${m4.code} · ${m4.title}`,
      source: 'reference' as const,
      mission: m4,
    },
  ];
}

function avg(xs: readonly number[]): number {
  return xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Normalise un message de défaite moteur pour regrouper les causes de défaite. */
export function normalizeDefeatReason(message: string, outcome?: MatchOutcome): string {
  if (outcome === 'FAILED_EXTRACTED') return 'Extraction de secours (échec)';
  const trimmed = message.trim();
  if (!trimmed) return 'inconnue';
  const low = trimmed.toLowerCase();
  if (
    low.includes('extraction de secours') ||
    low.includes('repli sans objectif') ||
    (low.includes('objectif impossible') && low.includes('extraction'))
  ) {
    return 'Extraction de secours (échec)';
  }
  if (low.includes('décimée') || low.includes('tous les ferrailleurs')) return 'Escouade décimée';
  if (low.includes('opérateur thermique') || low.includes('chalumeau')) {
    return 'Opérateur thermique neutralisé';
  }
  if (low.includes('boîte noire') && low.includes('perdue')) return 'Boîte noire irrécupérable';
  if (low.includes('temps') || low.includes('limite de tours') || low.includes('tours')) {
    return 'Limite de tours atteinte';
  }
  return trimmed.split(/[—.!]/)[0].trim() || 'Autre défaite';
}

function computeTiming(durations: readonly number[]): CalibrationTiming {
  if (durations.length === 0) {
    return { totalMs: 0, avgMsPerMatch: 0, medianMs: 0, minMs: 0, maxMs: 0 };
  }
  const sorted = [...durations].sort((a, b) => a - b);
  const totalMs = durations.reduce((a, b) => a + b, 0);
  const mid = Math.floor(sorted.length / 2);
  const medianMs =
    sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return {
    totalMs: round2(totalMs),
    avgMsPerMatch: round2(totalMs / durations.length),
    medianMs: round2(medianMs),
    minMs: round2(sorted[0]),
    maxMs: round2(sorted[sorted.length - 1]),
  };
}

function countMapToSorted<K extends string>(
  entries: Iterable<string>,
  keyName: K,
): Array<Record<K, string> & { readonly count: number }> {
  const counts = new Map<string, number>();
  for (const item of entries) {
    counts.set(item, (counts.get(item) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([val, count]) => ({ [keyName]: val, count }) as Record<K, string> & { count: number })
    .sort((a, b) => b.count - a.count || String(a[keyName]).localeCompare(String(b[keyName])));
}

function buildBucketStats(
  key: string,
  label: string,
  results: readonly MatchResult[],
  durations: readonly number[],
): CalibrationBucketStats {
  const victories = results.filter((r) => r.outcome === 'VICTORY');
  const failedExtracted = results.filter((r) => r.outcome === 'FAILED_EXTRACTED');
  const defeats = results.filter(
    (r) => r.outcome === 'DEFEAT' || r.outcome === 'FAILED_EXTRACTED',
  );
  const finished = results.filter((r) => r.outcome !== 'ABORTED');
  const games = results.length;

  const lossCauses = countMapToSorted(
    results.flatMap((r) => r.lossCauses),
    'cause',
  );
  const defeatReasons = countMapToSorted(
    defeats.map((r) => normalizeDefeatReason(r.endMessage, r.outcome)),
    'reason',
  );

  return {
    key,
    label,
    games,
    victories: victories.length,
    failedExtracted: failedExtracted.length,
    defeats: defeats.length,
    aborted: games - finished.length,
    win: wilson(victories.length, games),
    defeatRate: games > 0 ? defeats.length / games : 0,
    avgTurns: round2(avg(finished.map((r) => r.turns))),
    avgTurnsVictory: round2(avg(victories.map((r) => r.turns))),
    avgTurnsDefeat: round2(avg(defeats.map((r) => r.turns))),
    avgLosses: round2(avg(results.map((r) => r.salvagersLost))),
    avgKills: round2(avg(results.map((r) => r.kills))),
    lossCauses,
    defeatReasons,
    timing: computeTiming(durations),
  };
}

/** Exécute le banc complet sur le corpus fixe et retourne le rapport structuré. */
export function runCalibrationBenchmark(options: RunCalibrationOptions = {}): CalibrationReport {
  const contracts = options.contracts ?? getCalibrationCorpus();
  const seeds = options.seeds ?? CALIBRATION_SEEDS;
  const now = options.now ?? (() => performance.now());
  const policy = SALVAGER_AI_PROFILES[CALIBRATION_POLICY_ID];

  const allResults: MatchResult[] = [];
  const allDurations: number[] = [];
  const byContract: CalibrationContractStats[] = [];

  contracts.forEach((contract, index) => {
    const contractResults: MatchResult[] = [];
    const contractDurations: number[] = [];

    for (const seed of seeds) {
      const t0 = now();
      const res = runMatch({
        mission: contract.mission,
        seed,
        policy,
        reactions: CALIBRATION_REACTIONS,
        turnLimit: CALIBRATION_TURN_LIMIT,
      });
      const dt = Math.max(0, now() - t0);
      contractResults.push(res);
      contractDurations.push(dt);
      allResults.push(res);
      allDurations.push(dt);
    }

    const base = buildBucketStats(contract.id, contract.label, contractResults, contractDurations);
    const stats: CalibrationContractStats = {
      ...base,
      winType: contract.mission.winType,
      tier: contract.mission.balance?.tier ?? null,
      hasMother: Boolean(contract.mission.myceliumMother),
    };
    byContract.push(stats);
    options.onContractDone?.(stats, index, contracts.length);
  });

  const agg = aggregateResults(allResults);

  return {
    corpusVersion: CALIBRATION_CORPUS_VERSION,
    ...(options.date ? { date: options.date } : {}),
    balanceHash: computeBalanceHash(),
    model: 'd100',
    policyId: CALIBRATION_POLICY_ID,
    ...(options.reason ? { reason: options.reason } : {}),
    seeds: [...seeds],
    turnLimit: CALIBRATION_TURN_LIMIT,
    reactions: CALIBRATION_REACTIONS,
    global: buildBucketStats('global', 'Global', allResults, allDurations),
    byContract,
    diagnostics: {
      weapons: agg.weapons,
      melee: agg.melee,
      enemies: agg.enemies ?? [],
      refusals: agg.refusals,
      forcedEnds: allResults.reduce((acc, r) => acc + r.forcedEnds, 0),
    },
  };
}

function intervalsOverlap(a: RateWithCi, b: RateWithCi): boolean {
  return Math.max(a.low, b.low) <= Math.min(a.high, b.high);
}

/**
 * Retire les mesures de temps machine (`timing`) d'un rapport pour obtenir un artefact
 * JSON 100 % déterministe d'une machine ou exécution à l'autre.
 */
export function stripCalibrationTiming(report: CalibrationReport): CalibrationReport {
  const stripBucket = <T extends CalibrationBucketStats>(bucket: T): T => {
    const { timing: _timing, ...rest } = bucket;
    void _timing;
    return rest as T;
  };
  return {
    ...report,
    global: stripBucket(report.global),
    byContract: report.byContract.map(stripBucket),
  };
}

/** Compare deux rapports (référence figée vs d100) selon les critères d'équivalence. */
export function compareCalibrationReports(
  reference: CalibrationReport,
  d100: CalibrationReport,
): CalibrationComparison {
  const byKey = new Map(d100.byContract.map((c) => [c.key, c]));
  const deltas: CalibrationContractDelta[] = [];

  for (const ref of reference.byContract) {
    const cand = byKey.get(ref.key);
    if (!cand) {
      throw new Error(`Contrat manquant dans le rapport d100 : ${ref.key}`);
    }
    const deltaPts = round2((cand.win.rate - ref.win.rate) * 100);
    const absDeltaPts = round2(Math.abs(deltaPts));
    deltas.push({
      key: ref.key,
      label: ref.label,
      winType: ref.winType,
      referenceRate: ref.win.rate,
      d100Rate: cand.win.rate,
      deltaPts,
      absDeltaPts,
      wilsonOverlap: intervalsOverlap(ref.win, cand.win),
      within10Pts: absDeltaPts <= 10,
      referenceAvgMs: ref.timing ? ref.timing.avgMsPerMatch : null,
      d100AvgMs: cand.timing ? cand.timing.avgMsPerMatch : null,
    });
  }

  const globalDeltaPts = round2((d100.global.win.rate - reference.global.win.rate) * 100);
  const globalAbsDeltaPts = round2(Math.abs(globalDeltaPts));
  const globalWilsonOverlap = intervalsOverlap(reference.global.win, d100.global.win);

  let worst = deltas[0];
  for (const d of deltas) {
    if (!worst || d.absDeltaPts > worst.absDeltaPts) worst = d;
  }

  const refAvg = reference.global.timing ? reference.global.timing.avgMsPerMatch : null;
  const d100Avg = d100.global.timing ? d100.global.timing.avgMsPerMatch : null;
  const timeRatio =
    refAvg !== null && d100Avg !== null && refAvg > 0 ? round2(d100Avg / refAvg) : null;

  const globalWithin3Pts = globalAbsDeltaPts <= 3;
  const allContractsWithin10Pts = deltas.every((d) => d.within10Pts);
  const timeWithin1_5x = timeRatio !== null ? timeRatio <= 1.5 : null;

  return {
    corpusVersion: reference.corpusVersion,
    globalReferenceRate: reference.global.win.rate,
    globalD100Rate: d100.global.win.rate,
    globalDeltaPts,
    globalAbsDeltaPts,
    globalWilsonOverlap,
    maxContractAbsDeltaPts: worst ? worst.absDeltaPts : 0,
    worstContractKey: worst ? worst.key : '',
    referenceAvgMsPerMatch: refAvg,
    d100AvgMsPerMatch: d100Avg,
    timeRatio,
    criteria: {
      globalWithin3Pts,
      globalWilsonOverlaps: globalWilsonOverlap,
      allContractsWithin10Pts,
      timeWithin1_5x,
      allPassed:
        globalWithin3Pts &&
        globalWilsonOverlap &&
        allContractsWithin10Pts &&
        timeWithin1_5x !== false,
    },
    byContract: deltas,
  };
}

function pct(rate: number): string {
  return `${(rate * 100).toFixed(1)} %`;
}

function ciStr(w: RateWithCi): string {
  return `[${(w.low * 100).toFixed(1)} % ; ${(w.high * 100).toFixed(1)} %]`;
}

function msStr(value: number | null | undefined): string {
  return typeof value === 'number' ? `${value.toFixed(1)} ms` : '—';
}

/** Formate un rapport unique en tableau Markdown lisible. */
export function formatCalibrationMarkdown(report: CalibrationReport): string {
  const lines: string[] = [
    `### Résultats ${report.model.toUpperCase()} (${report.global.games} parties, politique \`${report.policyId}\`)`,
    '',
    '| Contrat | Type | Parties | Victoire | IC Wilson 95 % | Défaite | Tours moy. | Pertes moy. | Temps/partie |',
    '| :--- | :--- | ---: | ---: | :---: | ---: | ---: | ---: | ---: |',
  ];

  for (const c of report.byContract) {
    lines.push(
      `| ${c.label} | ${c.winType} | ${c.games} | ${pct(c.win.rate)} (${c.victories}/${c.games}) | ${ciStr(c.win)} | ${pct(c.defeatRate)} | ${c.avgTurns.toFixed(2)} | ${c.avgLosses.toFixed(2)} | ${msStr(c.timing?.avgMsPerMatch)} |`,
    );
  }

  const g = report.global;
  lines.push(
    `| **Global** | — | **${g.games}** | **${pct(g.win.rate)}** (${g.victories}/${g.games}) | **${ciStr(g.win)}** | **${pct(g.defeatRate)}** | **${g.avgTurns.toFixed(2)}** | **${g.avgLosses.toFixed(2)}** | **${msStr(g.timing?.avgMsPerMatch)}** |`,
  );
  return lines.join('\n');
}

/** Formate le tableau comparatif Référence figée vs d100 et le verdict des critères. */
export function formatComparisonMarkdown(cmp: CalibrationComparison): string {
  const lines: string[] = [
    '### Comparaison Référence figée vs d100',
    '',
    '| Contrat | Réf. | d100 | Écart (pts) | IC chevauche | ≤ 10 pts | Temps Réf. | Temps d100 |',
    '| :--- | ---: | ---: | ---: | :---: | :---: | ---: | ---: |',
  ];

  for (const row of cmp.byContract) {
    const sign = row.deltaPts >= 0 ? '+' : '';
    lines.push(
      `| ${row.label} | ${pct(row.referenceRate)} | ${pct(row.d100Rate)} | ${sign}${row.deltaPts.toFixed(1)} | ${row.wilsonOverlap ? 'Oui' : 'Non'} | ${row.within10Pts ? 'OK' : 'NON'} | ${msStr(row.referenceAvgMs)} | ${msStr(row.d100AvgMs)} |`,
    );
  }

  const gSign = cmp.globalDeltaPts >= 0 ? '+' : '';
  lines.push(
    `| **Global** | **${pct(cmp.globalReferenceRate)}** | **${pct(cmp.globalD100Rate)}** | **${gSign}${cmp.globalDeltaPts.toFixed(1)}** | **${cmp.globalWilsonOverlap ? 'Oui' : 'Non'}** | — | **${msStr(cmp.referenceAvgMsPerMatch)}** | **${msStr(cmp.d100AvgMsPerMatch)}** |`,
  );
  lines.push('');
  lines.push(
    `- Critère 1 (écart global ≤ 3 pts & IC Wilson chevauchants) : ${cmp.criteria.globalWithin3Pts && cmp.criteria.globalWilsonOverlaps ? 'VALIDÉ' : 'ÉCHOUÉ'} (${gSign}${cmp.globalDeltaPts.toFixed(1)} pts, chevauchement=${cmp.globalWilsonOverlap ? 'oui' : 'non'})`,
  );
  lines.push(
    `- Critère 2 (aucun contrat > 10 pts d'écart) : ${cmp.criteria.allContractsWithin10Pts ? 'VALIDÉ' : 'ÉCHOUÉ'} (max=${cmp.maxContractAbsDeltaPts.toFixed(1)} pts sur \`${cmp.worstContractKey}\`)`,
  );
  const timeStatus =
    cmp.criteria.timeWithin1_5x === null
      ? 'NON MESURÉ (référence figée sans timing)'
      : cmp.criteria.timeWithin1_5x
        ? 'VALIDÉ'
        : 'ÉCHOUÉ';
  const ratioLabel = cmp.timeRatio !== null ? `${cmp.timeRatio.toFixed(2)}×` : '—';
  lines.push(`- Critère 3 (temps d100 ≤ 1,5× Réf.) : ${timeStatus} (ratio=${ratioLabel})`);
  lines.push(`- **Verdict global : ${cmp.criteria.allPassed ? 'ÉQUIVALENCE DÉMONTRÉE' : 'NON ATTEINT'}**`);
  return lines.join('\n');
}
