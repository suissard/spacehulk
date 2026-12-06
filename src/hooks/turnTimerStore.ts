import type { GamePhase } from '../game/types';

export interface TurnTimerSnapshot {
  timeLeft: number;
  timerEnabled: boolean;
  phase: GamePhase;
}

export interface TurnTimerStore {
  getSnapshot: () => TurnTimerSnapshot;
  subscribe: (listener: () => void) => () => void;
  /** Synchronise intégralement le chrono (démarrage de contrat, nouveau tour, reprise). */
  sync: (next: TurnTimerSnapshot) => void;
  /** Met à jour uniquement l'état d'activation et la phase sans écraser `timeLeft`. */
  syncMeta: (meta: { timerEnabled: boolean; phase: GamePhase }) => void;
  /** Décrémente d'une seconde sans notifier les contextes React globaux ; renvoie le temps restant. */
  tick: () => number;
}

/**
 * Store externe dédié au sablier de tour, consommé uniquement via `useSyncExternalStore`
 * par l'affichage du chrono (`TurnTimerBadge`), afin d'éviter tout re-rendu de l'arbre de jeu à 1 Hz.
 */
export function createTurnTimerStore(initial: TurnTimerSnapshot): TurnTimerStore {
  let snapshot: TurnTimerSnapshot = { ...initial };
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) listener();
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    sync: (next) => {
      if (
        snapshot.timeLeft === next.timeLeft &&
        snapshot.timerEnabled === next.timerEnabled &&
        snapshot.phase === next.phase
      ) {
        return;
      }
      snapshot = { ...next };
      emit();
    },
    syncMeta: (meta) => {
      if (snapshot.timerEnabled === meta.timerEnabled && snapshot.phase === meta.phase) {
        return;
      }
      snapshot = { ...snapshot, timerEnabled: meta.timerEnabled, phase: meta.phase };
      emit();
    },
    tick: () => {
      if (snapshot.phase !== 'SALVAGERS' || !snapshot.timerEnabled) {
        return snapshot.timeLeft;
      }
      const nextLeft = Math.max(0, snapshot.timeLeft - 1);
      if (nextLeft !== snapshot.timeLeft) {
        snapshot = { ...snapshot, timeLeft: nextLeft };
        emit();
      }
      return nextLeft;
    },
  };
}
