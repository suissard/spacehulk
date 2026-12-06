import { createContext, createElement, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { TurnTimerSnapshot, TurnTimerStore } from './turnTimerStore';

const TurnTimerContext = createContext<TurnTimerStore | null>(null);

export function TurnTimerProvider({
  store,
  children,
}: {
  store: TurnTimerStore;
  children: ReactNode;
}) {
  return createElement(TurnTimerContext.Provider, { value: store }, children);
}

/**
 * Abonnement granulaire au sablier : ne re-rende que le composant appelant
 * lors des tics à 1 Hz, sans invalider `GameStateContext` ni l'arbre de jeu.
 */
export function useTurnTimer(): TurnTimerSnapshot {
  const store = useContext(TurnTimerContext);
  if (!store) {
    throw new Error('useTurnTimer must be used inside <TurnTimerProvider>');
  }
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
