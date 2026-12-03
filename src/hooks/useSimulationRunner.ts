import { useCallback, useEffect, useRef, useState } from 'react';
import { expandJob, type SimJob, type SimTask } from '../game/sim/jobs';
import type { MatchResult } from '../game/sim/runMatch';
import type { SimWorkerRequest, SimWorkerResponse } from '../workers/simWorker';

export type SimRunStatus = 'idle' | 'running' | 'done' | 'cancelled' | 'error';

export interface SimRunState {
  status: SimRunStatus;
  total: number;
  completed: number;
  results: MatchResult[];
  errors: string[];
  startedAt: number | null;
  finishedAt: number | null;
  workers: number;
}

const IDLE: SimRunState = {
  status: 'idle',
  total: 0,
  completed: 0,
  results: [],
  errors: [],
  startedAt: null,
  finishedAt: null,
  workers: 0,
};

/** Nombre de workers : cœurs disponibles moins un, entre 1 et 8. */
export function poolSize(tasks: number): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  return Math.max(1, Math.min(8, cores - 1, tasks));
}

/** Répartit les parties entre workers (entrelacé, pour équilibrer les cartes lourdes). */
export function splitTasks(tasks: readonly SimTask[], workers: number): SimTask[][] {
  const buckets: SimTask[][] = Array.from({ length: workers }, () => []);
  tasks.forEach((t, i) => buckets[i % workers].push(t));
  return buckets;
}

/**
 * Lance un lot de simulation sur un pool de Web Workers (mode rapide, sans rendu).
 * Les résultats arrivent au fil de l'eau ; l'annulation termine les workers.
 */
export function useSimulationRunner() {
  const [run, setRun] = useState<SimRunState>(IDLE);
  const workersRef = useRef<Worker[]>([]);
  const pendingRef = useRef<MatchResult[]>([]);
  const flushRef = useRef<number | null>(null);

  const stopWorkers = useCallback(() => {
    for (const w of workersRef.current) w.terminate();
    workersRef.current = [];
    if (flushRef.current !== null) {
      window.clearInterval(flushRef.current);
      flushRef.current = null;
    }
  }, []);

  useEffect(() => stopWorkers, [stopWorkers]);

  const flush = useCallback(() => {
    if (pendingRef.current.length === 0) return;
    const batch = pendingRef.current;
    pendingRef.current = [];
    setRun((prev) => ({
      ...prev,
      results: [...prev.results, ...batch],
      completed: prev.completed + batch.length,
    }));
  }, []);

  const start = useCallback(
    (job: SimJob) => {
      stopWorkers();
      pendingRef.current = [];
      const tasks = expandJob(job);
      if (tasks.length === 0) return;
      const size = poolSize(tasks.length);
      let doneWorkers = 0;
      setRun({
        ...IDLE,
        status: 'running',
        total: tasks.length,
        startedAt: Date.now(),
        workers: size,
      });
      // Regroupe les mises à jour d'état (des centaines de résultats par seconde).
      flushRef.current = window.setInterval(flush, 250);
      splitTasks(tasks, size).forEach((bucket) => {
        const worker = new Worker(new URL('../workers/simWorker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = (e: MessageEvent<SimWorkerResponse>) => {
          const msg = e.data;
          if (msg.type === 'result') pendingRef.current.push(msg.result);
          else if (msg.type === 'error') {
            setRun((prev) => ({
              ...prev,
              errors: [...prev.errors, msg.message],
              completed: prev.completed + 1,
            }));
          } else if (msg.type === 'done') {
            doneWorkers++;
            if (doneWorkers === size) {
              flush();
              stopWorkers();
              setRun((prev) => ({ ...prev, status: 'done', finishedAt: Date.now() }));
            }
          }
        };
        worker.onerror = (e) => {
          setRun((prev) => ({
            ...prev,
            status: 'error',
            errors: [...prev.errors, e.message || 'Erreur du worker'],
          }));
          stopWorkers();
        };
        worker.postMessage({ type: 'run', job, tasks: bucket } satisfies SimWorkerRequest);
        workersRef.current.push(worker);
      });
    },
    [flush, stopWorkers],
  );

  const cancel = useCallback(() => {
    flush();
    stopWorkers();
    setRun((prev) =>
      prev.status === 'running' ? { ...prev, status: 'cancelled', finishedAt: Date.now() } : prev,
    );
  }, [flush, stopWorkers]);

  const load = useCallback(
    (results: MatchResult[]) => {
      stopWorkers();
      setRun({
        ...IDLE,
        status: 'done',
        total: results.length,
        completed: results.length,
        results,
      });
    },
    [stopWorkers],
  );

  return { run, start, cancel, load };
}
