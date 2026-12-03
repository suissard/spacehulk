/**
 * Lots de simulation : description sérialisable (envoyée aux Web Workers), découpage en
 * parties élémentaires à graine déterministe, et résolution des cartes.
 */
import { generateSegmentMission, type SegmentDef, type SegmentMapOptions } from '../generator';
import { CLASSIC_MISSIONS, getProceduralMission } from '../missions';
import { mixSeed } from '../rng';
import { SALVAGER_AI_PROFILES, type SalvagerAiProfileId } from '../salvagerAi';
import type { ArmorId, LoadoutId, MissionDef } from '../types';
import { runMatch, type MatchResult } from './runMatch';

export type MapSource =
  | { kind: 'classic'; index: number }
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
  /** Tronçons de l'éditeur utilisés par les cartes `segments`. */
  customSegments?: readonly SegmentDef[];
  turnLimit?: number;
}

export interface SimTask {
  index: number;
  mapIndex: number;
  seed: number;
  policy: SalvagerAiProfileId;
}

/** Plafond de parties par lot (garde-fou de l'interface). */
export const MAX_TASKS_PER_JOB = 5000;

/** Découpe un lot en parties élémentaires (ordre et graines déterministes). */
export function expandJob(job: SimJob): SimTask[] {
  const tasks: SimTask[] = [];
  const games = Math.max(1, Math.floor(job.gamesPerMap));
  job.maps.forEach((_, mapIndex) => {
    for (const policy of job.policies) {
      for (let g = 0; g < games; g++) {
        if (tasks.length >= MAX_TASKS_PER_JOB) return;
        const index = tasks.length;
        tasks.push({
          index,
          mapIndex,
          policy,
          seed: mixSeed(job.baseSeed, mapIndex * 1_000_003 + g),
        });
      }
    }
  });
  return tasks;
}

/** Libellé court d'une source de carte. */
export function describeMapSource(source: MapSource): string {
  switch (source.kind) {
    case 'classic':
      return CLASSIC_MISSIONS[source.index]?.code ?? `Classique #${source.index}`;
    case 'campaign':
      return `Contrat #${source.number}`;
    case 'segments':
      return `Tronçons · graine ${source.seed}${source.level ? ` · niveau ${source.level}` : ''}`;
    case 'mission':
      return source.mission.title || source.mission.code;
  }
}

/** Construit la carte d'une source (pur ; les tronçons de l'éditeur complètent la bibliothèque). */
export function resolveMap(
  source: MapSource,
  customSegments: readonly SegmentDef[] = [],
): MissionDef {
  switch (source.kind) {
    case 'classic':
      return CLASSIC_MISSIONS[source.index] ?? CLASSIC_MISSIONS[0];
    case 'campaign':
      return getProceduralMission(source.number);
    case 'segments': {
      const { kind: _kind, ...opts } = source;
      void _kind;
      return generateSegmentMission({ ...opts, customSegments });
    }
    case 'mission':
      return source.mission;
  }
}

/** Joue une partie élémentaire. `cache` évite de régénérer une même carte. */
export function runTask(job: SimJob, task: SimTask, cache?: Map<number, MissionDef>): MatchResult {
  let mission = cache?.get(task.mapIndex);
  if (!mission) {
    mission = resolveMap(job.maps[task.mapIndex], job.customSegments);
    cache?.set(task.mapIndex, mission);
  }
  return runMatch({
    mission,
    seed: task.seed,
    policy: SALVAGER_AI_PROFILES[task.policy],
    reactions: job.reactions,
    squad: job.squad,
    squadArmors: job.squadArmors,
    turnLimit: job.turnLimit,
  });
}
