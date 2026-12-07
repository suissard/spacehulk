import {
  RESOURCE_STORAGE_KEY,
  createEmptyResourceState,
  parseResourceState,
  type ResourceState,
} from '../game/resources';

export function loadResourceState(): ResourceState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return createEmptyResourceState();
    const raw = window.localStorage.getItem(RESOURCE_STORAGE_KEY);
    return raw ? parseResourceState(JSON.parse(raw)) : createEmptyResourceState();
  } catch {
    return createEmptyResourceState();
  }
}

export function saveResourceState(state: ResourceState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(RESOURCE_STORAGE_KEY, JSON.stringify(parseResourceState(state)));
  } catch {
    // Quota ou navigation privée : le stock reste en mémoire pour la session.
  }
}
