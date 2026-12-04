/**
 * Lots de simulation : description sérialisable (envoyée aux Web Workers), découpage en
 * parties élémentaires à graine déterministe, et résolution des cartes.
 */
import {
  computeBfsDistances,
  buildProceduralMissionDetailed,
  generateSegmentMap,
  hasGenerationOverrides,
  type GenerationOverrides,
  type SegmentDef,
  type SegmentMapOptions,
} from '../generator';
import { getProceduralMission } from '../missions';
import { mixSeed } from '../rng';
import { SALVAGER_AI_PROFILES, type SalvagerAiProfileId } from '../salvagerAi';
import type { ArmorId, LoadoutId, MissionDef } from '../types';
import { runMatch, type MatchResult } from './runMatch';
import { applyMissionOverrides, type SimVariant } from './variants';

export type MapSource =
  | { kind: 'campaign'; number: number }
  | ({ kind: 'segments' } & Omit<SegmentMapOptions, 'customSegments'>)
  | { kind: 'mission'; mission: MissionDef };

export interface SimJob {
  maps: readonly MapSource[];
  /** Parties jouées par carte et par profil d'IA. */
  gamesPerMap: number;
  /** Graine de base : les graines des parties en dérivent (lot reproductible). */
  baseSeed: number;
  policies: readonly SalvagerAiProfileId[];
  reactions?: boolean;
  squad?: Partial<Record<string, LoadoutId>>;
  squadArmors?: Partial<Record<string, ArmorId>>;
  /**
   * Variantes comparées (composition, statistiques) : chaque partie est jouée une fois par
   * variante, avec les mêmes cartes et graines. Absent : une seule variante (`squad`).
   */
  variants?: readonly SimVariant[];
  /** Tronçons de l'éditeur utilisés par les cartes `segments`. */
  customSegments?: readonly SegmentDef[];
  turnLimit?: number;
  /** Plafond de parties du lot (défaut `MAX_TASKS_PER_JOB`). */
  maxTasks?: number;
}

export interface SimTask {
  index: number;
  mapIndex: number;
  seed: number;
  policy: SalvagerAiProfileId;
  /** Index dans `jobVariants(job)`. */
  variant: number;
}

/** Variantes effectives d'un lot (au moins une). */
export function jobVariants(job: SimJob): readonly SimVariant[] {
  if (job.variants && job.variants.length > 0) return job.variants;
  return [{ label: 'Contrat', squad: job.squad, squadArmors: job.squadArmors }];
}

/** Plafond de parties par lot (garde-fou de l'interface). */
export const MAX_TASKS_PER_JOB = 5000;

/** Découpe un lot en parties élémentaires (ordre et graines déterministes). */
export function expandJob(job: SimJob): SimTask[] {
  const tasks: SimTask[] = [];
  const games = Math.max(1, Math.floor(job.gamesPerMap));
  const variants = jobVariants(job).length;
  const cap = job.maxTasks ?? MAX_TASKS_PER_JOB;
  job.maps.forEach((_, mapIndex) => {
    for (let variant = 0; variant < variants; variant++) {
      for (const policy of job.policies) {
        for (let g = 0; g < games; g++) {
          if (tasks.length >= cap) return;
          const index = tasks.length;
          tasks.push({
            index,
            mapIndex,
            policy,
            variant,
            // Même graine pour toutes les variantes : comparaison appariée.
            seed: mixSeed(job.baseSeed, mapIndex * 1_000_003 + g),
          });
        }
      }
    }
  });
  return tasks;
}

/** Libellé court d'une source de carte. */
export function describeMapSource(source: MapSource): string {
  switch (source.kind) {
    case 'campaign':
      return `Contrat #${source.number}`;
    case 'segments':
      return `Tronçons · graine ${source.seed}${source.level ? ` · niveau ${source.level}` : ''}`;
    case 'mission':
      return source.mission.title || source.mission.code;
  }
}

/** Vrai si les réglages de génération peuvent modifier cette source (cartes générées). */
export function isGeneratedSource(source: MapSource): boolean {
  return source.kind === 'campaign' || source.kind === 'segments';
}

export interface ResolvedMap {
  mission: MissionDef;
  /** Contrat de secours (le générateur n'a pas trouvé de carte valide). */
  fallback: boolean;
  attempts: number;
}

/** Construit la carte d'une source avec son diagnostic de génération. */
export function resolveMapDetailed(
  source: MapSource,
  customSegments: readonly SegmentDef[] = [],
  generation?: GenerationOverrides,
): ResolvedMap {
  const gen = hasGenerationOverrides(generation) ? generation : undefined;
  switch (source.kind) {
    case 'campaign':
      return gen
        ? buildProceduralMissionDetailed(source.number, gen)
        : { mission: getProceduralMission(source.number), fallback: false, attempts: 1 };
    case 'segments': {
      const { kind: _kind, ...opts } = source;
      void _kind;
      const r = generateSegmentMap({ ...opts, customSegments, profileOverrides: gen });
      return { mission: r.mission, fallback: r.fallback, attempts: r.attempts };
    }
    case 'mission':
      return { mission: source.mission, fallback: false, attempts: 1 };
  }
}

/** Construit la carte d'une source (pur ; les tronçons de l'éditeur complètent la bibliothèque). */
export function resolveMap(
  source: MapSource,
  customSegments: readonly SegmentDef[] = [],
  generation?: GenerationOverrides,
): MissionDef {
  return resolveMapDetailed(source, customSegments, generation).mission;
}

/** Mesures d'apparition d'une carte : Échos initiaux, brèches et distances au déploiement. */
export function spawnMetrics(mission: MissionDef): {
  blips: number;
  breaches: number;
  minBlipDistance: number | null;
  minBreachDistance: number | null;
} {
  const dist = computeBfsDistances(
    mission.map,
    mission.salvagers.map((s) => ({ x: s.x, y: s.y })),
  );
  const minOf = (pts: readonly { x: number; y: number }[]) => {
    const ds = pts
      .map((p) => dist.get(`${p.x},${p.y}`))
      .filter((d): d is number => d !== undefined);
    return ds.length ? Math.min(...ds) : null;
  };
  const breaches: { x: number; y: number }[] = [];
  mission.map.forEach((row, y) => row.forEach((t, x) => t === 5 && breaches.push({ x, y })));
  return {
    blips: mission.initialBlips.length,
    breaches: breaches.length,
    minBlipDistance: minOf(mission.initialBlips),
    minBreachDistance: minOf(breaches),
  };
}

/** Part des cases identiques entre deux cartes (0 si les dimensions diffèrent). */
export function mapSimilarity(a: MissionDef, b: MissionDef): number {
  if (a.map.length !== b.map.length || a.map[0]?.length !== b.map[0]?.length) return 0;
  let same = 0;
  let total = 0;
  a.map.forEach((row, y) =>
    row.forEach((t, x) => {
      total++;
      if (t === b.map[y][x]) same++;
    }),
  );
  return total ? same / total : 0;
}

/** Joue une partie élémentaire. `cache` évite de régénérer une même carte. */
export function runTask(job: SimJob, task: SimTask, cache?: Map<string, MissionDef>): MatchResult {
  const variants = jobVariants(job);
  const variant = variants[task.variant] ?? variants[0];
  const source = job.maps[task.mapIndex];
  const generation =
    isGeneratedSource(source) && hasGenerationOverrides(variant.generation)
      ? variant.generation
      : undefined;
  const key = generation ? `${task.mapIndex}|${JSON.stringify(generation)}` : `${task.mapIndex}`;
  let mission = cache?.get(key);
  if (!mission) {
    mission = resolveMap(source, job.customSegments, generation);
    cache?.set(key, mission);
  }
  const result = runMatch({
    mission: applyMissionOverrides(mission, variant.mission),
    seed: task.seed,
    policy: SALVAGER_AI_PROFILES[task.policy],
    reactions: job.reactions,
    squad: variant.squad,
    squadArmors: variant.squadArmors,
    stats: variant.stats,
    turnLimit: job.turnLimit,
  });
  return { ...result, variant: variant.label, variantIndex: task.variant };
}
