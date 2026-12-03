/// <reference lib="webworker" />
/**
 * Web Worker du banc de simulation : joue les parties qu'on lui confie et renvoie chaque
 * résultat dès qu'il est prêt. L'annulation se fait en terminant le worker.
 */
import { runTask, type SimJob, type SimTask } from '../game/sim/jobs';
import type { MatchResult } from '../game/sim/runMatch';
import type { MissionDef } from '../game/types';

export type SimWorkerRequest = { type: 'run'; job: SimJob; tasks: SimTask[] };
export type SimWorkerResponse =
  | { type: 'result'; index: number; result: MatchResult }
  | { type: 'error'; index: number; message: string }
  | { type: 'done' };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (e: MessageEvent<SimWorkerRequest>) => {
  if (e.data.type !== 'run') return;
  const { job, tasks } = e.data;
  const cache = new Map<number, MissionDef>();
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
};
