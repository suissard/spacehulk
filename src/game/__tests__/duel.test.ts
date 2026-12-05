import { describe, expect, it } from 'vitest';
import { chebyshev, isWalkableTile } from '../board';
import { applyGameAction } from '../engine';
import {
  DUEL_MONSTROSITY_IDS,
  buildDuelMission,
  chooseDuelSalvagerAction,
  createDuelInitialState,
  runDuel,
} from '../sim/duel';
import { runDuelMatrix } from '../sim/duelMatrix';

describe('duel en couloir (module pur)', () => {
  it('valide les bornes de distance, assaillants et monstruosité', () => {
    expect(() => buildDuelMission({ distance: 0, monstrosity: 'spored' })).toThrow();
    expect(() => buildDuelMission({ distance: 13, monstrosity: 'spored' })).toThrow();
    expect(() =>
      buildDuelMission({ distance: 5, attackerCount: 0, monstrosity: 'spored' }),
    ).toThrow();
    expect(() =>
      buildDuelMission({ distance: 5, attackerCount: 6, monstrosity: 'spored' }),
    ).toThrow();
    expect(() =>
      buildDuelMission({
        distance: 5,
        monstrosity: 'inconnu' as (typeof DUEL_MONSTROSITY_IDS)[number],
      }),
    ).toThrow();
  });

  it.each([1, 2, 5, 12])(
    'respecte exactement la distance initiale demandée (%i cases)',
    (distance) => {
      for (const attackerCount of [1, 5]) {
        const { state } = createDuelInitialState({
          distance,
          attackerCount,
          monstrosity: 'spored',
          seed: 1,
        });
        expect(state.salvagers).toHaveLength(attackerCount);
        expect(state.spored).toHaveLength(1);
        const enemy = state.spored[0];
        const minChebyshev = Math.min(
          ...state.salvagers.map((m) => chebyshev(m.x, m.y, enemy.x, enemy.y)),
        );
        const minManhattan = Math.min(
          ...state.salvagers.map((m) => Math.abs(m.x - enemy.x) + Math.abs(m.y - enemy.y)),
        );
        expect(minChebyshev).toBe(distance);
        expect(minManhattan).toBe(distance);
      }
    },
  );

  it('construit un couloir rectiligne et étanche sans issue ni renfort', () => {
    const mission = buildDuelMission({ distance: 6, attackerCount: 5, monstrosity: 'spored_brute' });
    expect(mission.doors).toHaveLength(0);
    expect(mission.wideDoors ?? []).toHaveLength(0);
    expect(mission.initialBlips).toHaveLength(0);
    expect(mission.map).toHaveLength(3);
    expect(mission.map[0].every((t) => t === 0)).toBe(true);
    expect(mission.map[2].every((t) => t === 0)).toBe(true);

    const { state } = createDuelInitialState({
      distance: 6,
      attackerCount: 5,
      monstrosity: 'spored_brute',
      seed: 1,
    });
    expect(state.entryPoints).toHaveLength(0);
    for (let x = 0; x < state.cols; x++) {
      expect(isWalkableTile(state, x, 0)).toBe(false);
      expect(isWalkableTile(state, x, 2)).toBe(false);
    }
    expect(isWalkableTile(state, 0, 1)).toBe(false);
    expect(isWalkableTile(state, state.cols - 1, 1)).toBe(false);
    for (let x = 1; x <= 5 + 6; x++) {
      expect(isWalkableTile(state, x, 1)).toBe(true);
    }
  });

  it('passe en Alerte au-delà de 2 cases et jamais à 2 cases ou moins', () => {
    // À 6 cases (5 assaillants) : le premier tour met en Alerte, sans avancer ni tirer.
    let farState = createDuelInitialState({
      distance: 6,
      attackerCount: 5,
      monstrosity: 'spored',
      seed: 1,
    }).state;
    const farActions: string[] = [];
    for (let i = 0; i < 40 && farState.phase === 'SALVAGERS'; i++) {
      const act = chooseDuelSalvagerAction(farState);
      if (!act) break;
      farActions.push(act.type);
      farState = applyGameAction(farState, act).state;
    }
    expect(farActions).toContain('OVERWATCH');
    expect(farActions).not.toContain('MOVE_SALVAGER');
    expect(farActions).not.toContain('SHOOT_BUTTON');

    // À 2 cases (1 assaillant au contact de tir) : aucune mise en Alerte.
    let closeState = createDuelInitialState({
      distance: 2,
      attackerCount: 1,
      monstrosity: 'spored_brute',
      seed: 1,
    }).state;
    const closeActions: string[] = [];
    for (let i = 0; i < 40 && closeState.phase === 'SALVAGERS'; i++) {
      const act = chooseDuelSalvagerAction(closeState);
      if (!act) break;
      closeActions.push(act.type);
      closeState = applyGameAction(closeState, act).state;
    }
    expect(closeActions).not.toContain('OVERWATCH');
    expect(closeActions.some((t) => t === 'SHOOT_BUTTON' || t === 'MELEE_BUTTON')).toBe(true);
  });

  it('est strictement déterministe (même graine ⇒ même résultat) et couvre les 6 monstruosités', () => {
    const a = runDuel({ distance: 6, monstrosity: 'spored_brute', seed: 7 });
    const b = runDuel({ distance: 6, monstrosity: 'spored_brute', seed: 7 });
    expect(a).toEqual(b);

    for (const monstrosity of DUEL_MONSTROSITY_IDS) {
      const res = runDuel({ distance: 5, monstrosity, seed: 1 });
      expect(res.outcome).not.toBe('ABORTED');
      expect(res.turns).toBeGreaterThanOrEqual(1);
    }
  });

  it('vérifie la simulation réelle 1 troupe standard × 6 monstruosités à 6 cases sur 20 itérations', () => {
    const matrix = runDuelMatrix({
      troops: [{ id: 'std', label: 'Troupe standard', squad: {}, squadArmors: {} }],
      distance: 6,
      iterations: 20,
    });
    expect(matrix.rows).toHaveLength(1);
    expect(matrix.rows[0]).toHaveLength(6);
    for (const cell of matrix.rows[0]) {
      expect(cell.games).toBe(20);
      expect(cell.aborted).toBe(0);
      expect(cell.avgOverwatchEntered).toBeGreaterThan(0);
      expect(cell.win.low).toBeGreaterThanOrEqual(0);
      expect(cell.win.high).toBeLessThanOrEqual(1);
    }

    // À 2 cases en 1v1, aucune mise en Alerte au tour 1
    const closeDuel = runDuel({
      distance: 2,
      attackerCount: 1,
      monstrosity: 'spored',
      seed: 1,
    });
    expect(closeDuel.overwatchEntered).toBe(0);
  });
});
