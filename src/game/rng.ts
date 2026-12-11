import type { MissionDef } from './types';

export interface SeededRng {
  /** Retourne un flottant pseudo-aléatoire dans [0, 1). */
  next(): number;
  /** Retourne un entier inclusif dans [min, max]. */
  int(min: number, max: number): number;
  /** Sélectionne un élément d'un tableau non vide. */
  pick<T>(items: readonly T[]): T;
  /** Retourne une copie mélangée (Fisher-Yates). */
  shuffle<T>(items: readonly T[]): T[];
  /** Retourne true avec la probabilité p ∈ [0, 1]. */
  chance(probability: number): boolean;
  /** Dérive un nouveau générateur déterministe indépendant via un sel. */
  fork(salt: number): SeededRng;
}

/**
 * Mélange de graine 32 bits (finaliseur Murmur3 / SplitMix32) pour éviter
 * toute corrélation entre graines consécutives (1, 2, 3…).
 */
export function mixSeed(seed: number, salt = 0): number {
  let h = (Math.trunc(seed) ^ Math.imul(Math.trunc(salt) + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Dérive une graine déterministe pour la tentative `attempt` d'une mission donnée.
 */
export function deriveSeed(missionNumber: number, attempt = 0): number {
  return mixSeed(missionNumber * 2654435761, attempt * 1013904223 + 0x51f2a9c3);
}

/**
 * Dérive une sous-graine déterministe pour un domaine (`'SIM'`, `'LOOT'`, …) et un index `i`.
 */
export function deriveSubSeed(seed: number, domain: string, index = 0): number {
  const domainHash = hashString(domain);
  const indexed = mixSeed(seed, domainHash ^ Math.imul(Math.trunc(index) + 1, 0x9e3779b9));
  return mixSeed(indexed, domainHash + Math.trunc(index));
}

/**
 * PRNG déterministe Mulberry32 (période 2^32, sans état global ni Math.random).
 */
export function createRng(seed: number): SeededRng {
  let state = mixSeed(seed, 0x1b873593) || 0x6d2b79f5;

  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min: number, max: number): number => {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    return lo + Math.floor(next() * (hi - lo + 1));
  };

  const pick = <T,>(items: readonly T[]): T => {
    if (items.length === 0) {
      throw new Error('Cannot pick from an empty array');
    }
    return items[Math.floor(next() * items.length)];
  };

  const shuffle = <T,>(items: readonly T[]): T[] => {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  };

  const chance = (probability: number): boolean => next() < probability;

  const fork = (salt: number): SeededRng => createRng(mixSeed(state, salt));

  return { next, int, pick, shuffle, chance, fork };
}

/**
 * Empreinte FNV-1a 32 bits déterministe d'une chaîne.
 */
export function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Hash stable d'un contrat généré (carte, sas, ferrailleurs, échos, objectif, équilibrage)
 * utilisé pour vérifier le déterminisme strict.
 */
export function hashMission(mission: MissionDef): string {
  const payload = JSON.stringify({
    id: mission.id,
    code: mission.code,
    title: mission.title,
    winType: mission.winType,
    winTarget: mission.winTarget,
    maxTurns: mission.maxTurns ?? null,
    blackBoxPos: mission.blackBoxPos,
    map: mission.map,
    doors: mission.doors,
    salvagers: mission.salvagers,
    initialBlips: mission.initialBlips,
    balance: mission.balance ?? null,
  });
  const h1 = hashString(payload).toString(16).padStart(8, '0');
  const h2 = hashString(`tn:${payload.length}:${payload}`).toString(16).padStart(8, '0');
  return `${h1}${h2}`;
}

/**
 * Flux Mulberry32 à état explicite : l'état 32 bits est stocké dans `GameState.rngState`
 * pour que le reducer reste pur (même état + même action ⇒ même résultat) et que
 * les parties soient rejouables / sérialisables.
 */
export interface RngStream {
  /** Retourne un flottant dans [0, 1) et fait avancer l'état interne. */
  next: () => number;
  /** État courant à réinjecter dans `GameState.rngState`. */
  getState: () => number;
}

export function seedRngState(seed: number): number {
  return mixSeed(seed, 0x1b873593) || 0x6d2b79f5;
}

export function createRngStream(initialState: number): RngStream {
  let state = initialState | 0;
  return {
    next: () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    getState: () => state,
  };
}
