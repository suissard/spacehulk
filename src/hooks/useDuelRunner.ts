import { useCallback, useEffect, useRef, useState } from 'react';
import { runDuel } from '../game/sim/duel';
import {
  expandDuelTasks,
  type DuelMatrixEntry,
  type DuelMatrixRunConfig,
  type DuelMatrixTask,
} from '../game/sim/duelMatrix';
import type { SimWorkerRequest, SimWorkerResponse } from '../workers/simWorker';
import { poolSize } from './useSimulationRunner';

export type DuelRunStatus = 'idle' | 'running' | 'done' | 'cancelled' | 'error';

export interface DuelRunState {
  status: DuelRunStatus;
  total: number;
  completed: number;
  entries: DuelMatrixEntry[];
  errors: string[];
  startedAt: number | null;
  finishedAt: number | null;
  workers: number;
}

const IDLE: DuelRunState = {
  status: 'idle',
  total: 0,
  completed: 0,
  entries: [],
  errors: [],
  startedAt: null,
  finishedAt: null,
  workers: 0,
};

function splitDuelTasks(tasks: readonly DuelMatrixTask[], workers: number): DuelMatrixTask[][] {
  const buckets: DuelMatrixTask[][] = Array.from({ length: workers }, () => []);
  tasks.forEach((t, i) => buckets[i % workers].push(t));
  return buckets;
}

/**
 * Exécute une matrice de duels en arrière-plan via le pool `simWorker.ts`,
 * avec repli par lots asynchrones si `Worker` est indisponible.
 */
export function useDuelRunner() {
  const [run, setRun] = useState<DuelRunState>(IDLE);
  const workersRef = useRef<Worker[]>([]);
  const pendingRef = useRef<DuelMatrixEntry[]>([]);
  const flushRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);

  const stop = useCallback(() => {
    cancelledRef.current = true;
    for (const w of workersRef.current) w.terminate();
    workersRef.current = [];
    if (flushRef.current !== null) {
      window.clearInterval(flushRef.current);
      flushRef.current = null;
    }
  }, []);

  useEffect(() => stop, [stop]);

  const flush = useCallback(() => {
    if (pendingRef.current.length === 0) return;
    const batch = pendingRef.current;
    pendingRef.current = [];
    setRun((prev) => ({
      ...prev,
      entries: [...prev.entries, ...batch],
      completed: prev.completed + batch.length,
    }));
  }, []);

  const start = useCallback(
    (config: DuelMatrixRunConfig) => {
      stop();
      cancelledRef.current = false;
      pendingRef.current = [];

      let tasks: DuelMatrixTask[];
      try {
        tasks = expandDuelTasks(config);
      } catch (err) {
        setRun({
          ...IDLE,
          status: 'error',
          errors: [(err as Error).message],
        });
        return;
      }
      if (tasks.length === 0) return;

      if (typeof Worker === 'undefined') {
        setRun({
          ...IDLE,
          status: 'running',
          total: tasks.length,
          startedAt: Date.now(),
          workers: 0,
        });
        let cursor = 0;
        const stepBatch = () => {
          if (cancelledRef.current) return;
          const batchEntries: DuelMatrixEntry[] = [];
          const batchErrors: string[] = [];
          const sliceStart = performance.now();
          while (cursor < tasks.length && performance.now() - sliceStart < 80) {
            const t = tasks[cursor++];
            try {
              const result = runDuel({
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
              });
              batchEntries.push({ unitId: t.unitId, result });
            } catch (err) {
              batchErrors.push((err as Error).message);
            }
          }
          const done = cursor >= tasks.length;
          setRun((prev) => ({
            ...prev,
            entries: [...prev.entries, ...batchEntries],
            errors: batchErrors.length ? [...prev.errors, ...batchErrors] : prev.errors,
            completed: prev.completed + batchEntries.length + batchErrors.length,
            status: done ? 'done' : 'running',
            finishedAt: done ? Date.now() : null,
          }));
          if (!done) setTimeout(stepBatch, 0);
        };
        setTimeout(stepBatch, 0);
        return;
      }

      const size = poolSize(tasks.length);
      let doneWorkers = 0;
      setRun({
        ...IDLE,
        status: 'running',
        total: tasks.length,
        startedAt: Date.now(),
        workers: size,
      });
      flushRef.current = window.setInterval(flush, 200);
      splitDuelTasks(tasks, size).forEach((bucket) => {
        const worker = new Worker(new URL('../workers/simWorker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = (e: MessageEvent<SimWorkerResponse>) => {
          const msg = e.data;
          if (msg.type === 'duelResult') {
            pendingRef.current.push({ unitId: msg.unitId, result: msg.result });
          } else if (msg.type === 'duelError') {
            setRun((prev) => ({
              ...prev,
              errors: [...prev.errors, msg.message],
              completed: prev.completed + 1,
            }));
          } else if (msg.type === 'duelDone') {
            doneWorkers++;
            if (doneWorkers === size) {
              flush();
              stop();
              setRun((prev) => ({ ...prev, status: 'done', finishedAt: Date.now() }));
            }
          }
        };
        worker.onerror = (e) => {
          setRun((prev) => ({
            ...prev,
            status: 'error',
            errors: [...prev.errors, e.message || 'Erreur du worker de duel'],
          }));
          stop();
        };
        workersRef.current.push(worker);
        worker.postMessage({ type: 'runDuel', tasks: bucket } satisfies SimWorkerRequest);
      });
    },
    [flush, stop],
  );

  const cancel = useCallback(() => {
    flush();
    stop();
    setRun((prev) =>
      prev.status === 'running' ? { ...prev, status: 'cancelled', finishedAt: Date.now() } : prev,
    );
  }, [flush, stop]);

  const reset = useCallback(() => {
    stop();
    setRun(IDLE);
  }, [stop]);

  return { run, start, cancel, reset };
}
