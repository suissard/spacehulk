import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import { startMission } from '../engine';
import { createInitialState } from '../engine';
import {
  bfsPath,
  canPassBetween,
  canStepTo,
  computeEnemyReach,
  hasLineOfSight,
  isInFrontArc,
} from '../pathfinding';
import type { GameState } from '../types';

function makeMission1State(): GameState {
  const init = createInitialState(0);
  return startMission(init, 0, true, { rng: () => 0.5, now: 1000 }).state;
}

describe('pathfinding & line of sight', () => {
  it('blocks orthogonal passage through closed doors and allows it once opened', () => {
    const state = makeMission1State();
    // Porte fermée en Mission I entre (4,8) et (5,8)
    expect(canPassBetween(state, 4, 8, 5, 8)).toBe(false);
    expect(canStepTo(state, 4, 8, 5, 8)).toBe(false);

    const doorKey = getEdgeKey(4, 8, 5, 8);
    const opened: GameState = {
      ...state,
      doors: {
        ...state.doors,
        [doorKey]: { ...state.doors[doorKey], open: true },
      },
    };
    expect(canPassBetween(opened, 4, 8, 5, 8)).toBe(true);
    expect(canStepTo(opened, 4, 8, 5, 8)).toBe(true);
  });

  it('allows diagonal passage only when at least one orthogonal corner is clear', () => {
    const state = makeMission1State();
    // Dans la salle (5..7, 7..9), (5,8) -> (6,7) a les coins (6,8) et (5,7) ouverts
    expect(canPassBetween(state, 5, 8, 6, 7)).toBe(true);
    // Entre (4,8) et (5,7): (4,7) est un mur et (4,8)|(5,8) est une porte fermée -> bloqué
    expect(canPassBetween(state, 4, 8, 5, 7)).toBe(false);
  });

  it('enforces 90-degree front arc and max range for line of sight', () => {
    expect(isInFrontArc(5, 8, 1, 7, 8)).toBe(true); // droit devant (Est)
    expect(isInFrontArc(5, 8, 1, 7, 6)).toBe(true); // diagonale 45° limite
    expect(isInFrontArc(5, 8, 1, 6, 6)).toBe(false); // hors cône 90°
    expect(isInFrontArc(5, 8, 1, 4, 8)).toBe(false); // derrière

    const state = makeMission1State();
    // Couloir Est dégagé entre (8,8) et (19,8) (distance 11)
    expect(hasLineOfSight(state, 8, 8, 1, 19, 8, 18)).toBe(true);
    expect(hasLineOfSight(state, 8, 8, 1, 19, 8, 10)).toBe(false); // au-delà de maxRange
  });

  it('blocks line of sight on closed doors, fire tiles and intermediate units', () => {
    const state = makeMission1State();
    // Sgt. Lorenzo en (4,8) face Est, porte fermée en (4,8)|(5,8)
    expect(hasLineOfSight(state, 4, 8, 1, 6, 8, 18)).toBe(false);

    // Ouvrir la porte (4,8)|(5,8) et vérifier que le feu en (6,8) bloque la vision vers (7,8)
    const doorKey = getEdgeKey(4, 8, 5, 8);
    const withFire: GameState = {
      ...state,
      doors: {
        ...state.doors,
        [doorKey]: { ...state.doors[doorKey], open: true },
      },
      fireTiles: { '6,8': true },
    };
    expect(hasLineOfSight(withFire, 4, 8, 1, 7, 8, 18)).toBe(false);

    // Une unité intermédiaire bloque la LdV derrière elle, mais reste elle-même visible
    const withBlocker: GameState = {
      ...withFire,
      fireTiles: {},
      stealers: [
        { id: 's1', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
      ],
    };
    expect(hasLineOfSight(withBlocker, 4, 8, 1, 6, 8, 18)).toBe(true);
    expect(hasLineOfSight(withBlocker, 4, 8, 1, 7, 8, 18)).toBe(false);
  });

  it('computes shortest BFS path respecting doors and fire obstacles', () => {
    const state = makeMission1State();
    // Depuis (15,8) vers (15,1) (Salle de Contrôle) en passant par la porte (15,2)|(15,3)
    const pathOpenDoors = bfsPath(state, 15, 8, 15, 1, true);
    expect(pathOpenDoors).not.toBeNull();
    expect(pathOpenDoors![0]).toEqual({ x: 15, y: 8 });
    expect(pathOpenDoors![pathOpenDoors!.length - 1]).toEqual({ x: 15, y: 1 });
    expect(pathOpenDoors!.length - 1).toBe(7);

    // Sans ouverture de porte, chemin impossible vers la Salle de Contrôle
    expect(bfsPath(state, 15, 8, 15, 1, false)).toBeNull();

    // Si une flamme bloque le couloir unique en (15,4), chemin impossible
    const blockedByFire: GameState = { ...state, fireTiles: { '15,4': true } };
    expect(bfsPath(blockedByFire, 15, 8, 15, 1, true)).toBeNull();
  });

  it('calculates enemy 6 PA reach including +1 PA door opening cost and threatened marines', () => {
    const state = makeMission1State();
    // Genestealer en (9,8) à 5 cases de Lorenzo (4,8), avec 2 portes fermées (7,8)|(8,8) et (4,8)|(5,8)
    // Coût total : 5 pas + 2 portes = 7 PA > 6 PA -> Lorenzo non menacé
    const reachFar = computeEnemyReach(state, 9, 8, 6, true);
    expect(reachFar.threatenedMarineIds.has('m1')).toBe(false);

    // En (8,8), coût : 4 pas + 2 portes = 6 PA -> Lorenzo est à portée de menace !
    const reachThreat = computeEnemyReach(state, 8, 8, 6, true);
    expect(reachThreat.threatenedMarineIds.has('m1')).toBe(true);
  });
});
