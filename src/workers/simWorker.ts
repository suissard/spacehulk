/// <reference lib="webworker" />
/**
 * Web Worker du banc de simulation : joue les parties qu'on lui confie et renvoie chaque
 * résultat dès qu'il est prêt. L'annulation se fait en terminant le worker.
 */
import { runDuel, type DuelResult } from '../game/sim/duel';
import type { DuelMatrixTask } from '../game/sim/duelMatrix';
import { runTask, type SimJob, type SimTask } from '../game/sim/jobs';
import type { MatchResult } from '../game/sim/runMatch';
import type { MissionDef } from '../game/types';

export type SimWorkerRequest =
  | { type: 'run'; job: SimJob; tasks: SimTask[] }
  | { type: 'runDuel'; tasks: DuelMatrixTask[] };

export type SimWorkerResponse =
  | { type: 'result'; index: number; result: MatchResult }
  | { type: 'error'; index: number; message: string }
  | { type: 'done' }
  | { type: 'duelResult'; index: number; unitId: string; result: DuelResult }
  | { type: 'duelError'; index: number; message: string }
  | { type: 'duelDone' };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (e: MessageEvent<SimWorkerRequest>) => {
  if (e.data.type === 'run') {
    const { job, tasks } = e.data;
    const cache = new Map<string, MissionDef>();
    for (const task of tasks) {
      try {
        const result = runTask(job, task, cache);
        ctx.postMessage({ type: 'result', index: task.index, result } satisfies SimWorkerResponse);
      } catch (err) {
        ctx.postMessage({
          type: 'error',
          index: task.index,
          message: (err as Error).message,
        } satisfies SimWorkerResponse);
      }
    }
    ctx.postMessage({ type: 'done' } satisfies SimWorkerResponse);
    return;
  }

  if (e.data.type === 'runDuel') {
    for (const task of e.data.tasks) {
      try {
        const result = runDuel({
          distance: task.distance,
          attackerCount: task.attackerCount,
          monsterCount: task.monsterCount,
          monstrosity: task.monstrosity,
          squad: task.squad,
          squadArmors: task.squadArmors,
          seed: task.seed,
          turnLimit: task.turnLimit,
          salvagerModifiers: task.salvagerModifiers,
          sporedModifiers: task.sporedModifiers,
        });
        ctx.postMessage({
          type: 'duelResult',
          index: task.index,
          unitId: task.unitId,
          result,
        } satisfies SimWorkerResponse);
      } catch (err) {
        ctx.postMessage({
          type: 'duelError',
          index: task.index,
          message: (err as Error).message,
        } satisfies SimWorkerResponse);
      }
    }
    ctx.postMessage({ type: 'duelDone' } satisfies SimWorkerResponse);
  }
};
