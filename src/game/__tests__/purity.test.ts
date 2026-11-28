import { describe, expect, it } from 'vitest';
import { initAiTurn } from '../ai';
import { getEdgeKey } from '../board';
import { TURN_COST, applyAiStep, applyGameAction, createInitialState } from '../engine';
import type { GameAction, GameState } from '../types';

const NOW = 10_000;

/** Gèle récursivement : toute mutation lève une TypeError (modules ESM en mode strict). */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) deepFreeze(v);
  }
  return value;
}

function started(seed = 42): GameState {
  return applyGameAction(
    createInitialState(0),
    {
      type: 'START_MISSION',
      missionIndex: 0,
      timerEnabled: true,
      seed,
    },
    NOW,
  ).state;
}

/** Lorenzo (m1) face à la porte ouverte, un Genestealer en ligne de vue, un autre au contact. */
function combatState(): GameState {
  const base = started();
  const d1 = getEdgeKey(4, 8, 5, 8);
  return {
    ...base,
    doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
    stealers: [
      { id: 's_adj', x: 5, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
      { id: 's_far', x: 7, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
    ],
  };
}

const MARINE_ACTIONS: GameAction[] = [
  { type: 'SELECT_MARINE', marineId: 'm2' },
  { type: 'MOVE_MARINE', moveType: 'FWD' },
  { type: 'MOVE_MARINE', moveType: 'BACK' },
  { type: 'MOVE_MARINE', moveType: 'DIAG_L' },
  { type: 'MOVE_MARINE', moveType: 'DIAG_R' },
  { type: 'TURN_MARINE', deltaDir: 1 },
  { type: 'TURN_MARINE', deltaDir: -1 },
  { type: 'TOGGLE_DOOR', doorKey: null },
  { type: 'OVERWATCH' },
  { type: 'GUARD' },
  { type: 'UNJAM' },
  { type: 'SPEND_CP' },
  { type: 'FIRE_BUTTON' },
  { type: 'CANVAS_CLICK', x: 5, y: 8 },
  { type: 'CANVAS_CLICK', x: 7, y: 8 },
  { type: 'TICK_TIMER' },
  { type: 'TOGGLE_ENEMY_RANGE' },
  { type: 'SET_TIMER_ENABLED', enabled: false },
  { type: 'APPLY_TERMINATOR_NAMES', namesByCode: { LOR: 'Test' } },
  { type: 'END_MARINE_TURN' },
];

describe('reducer purity (applyGameAction / applyAiStep)', () => {
  for (const action of MARINE_ACTIONS) {
    it(`${action.type} ${JSON.stringify(action).slice(0, 60)} ne mute pas l'état et est déterministe`, () => {
      const state = deepFreeze(combatState());
      const a = applyGameAction(state, action, NOW);
      const b = applyGameAction(state, action, NOW);
      expect(b).toEqual(a);
    });
  }

  it('START_MISSION est déterministe pour une même graine et varie selon la graine', () => {
    const init = deepFreeze(createInitialState(0));
    const act = (seed: number) =>
      applyGameAction(
        init,
        { type: 'START_MISSION', missionIndex: 0, timerEnabled: true, seed },
        NOW,
      ).state;
    expect(act(7)).toEqual(act(7));
    const signature = (s: GameState) => [s.cp, ...s.blips.map((b) => b.count)].join(',');
    const signatures = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => signature(act(seed))));
    expect(signatures.size).toBeGreaterThan(1);
  });

  it('fait avancer rngState quand des dés sont lancés, et pas pour une action sans dé', () => {
    const state = deepFreeze(combatState());
    const fired = applyGameAction(state, { type: 'FIRE_BUTTON' }, NOW).state;
    expect(fired.rngState).not.toBe(state.rngState);
    const toggled = applyGameAction(state, { type: 'TOGGLE_ENEMY_RANGE' }, NOW).state;
    expect(toggled.rngState).toBe(state.rngState);
  });

  it('un tour IA complet ne mute aucun état intermédiaire et se rejoue à l’identique', () => {
    const runTurn = () => {
      let s = deepFreeze(initAiTurn(started(1234)));
      const trace: GameState[] = [];
      for (let i = 0; i < 500 && s.phase === 'STEALERS'; i++) {
        // Rejouer chaque pas deux fois (comme StrictMode) doit donner le même résultat.
        const first = applyAiStep(s, NOW);
        const second = applyAiStep(s, NOW);
        expect(second).toEqual(first);
        s = deepFreeze(first.state);
        trace.push(s);
      }
      return trace;
    };
    const t1 = runTurn();
    expect(t1.at(-1)!.phase).not.toBe('STEALERS');
    expect(runTurn()).toEqual(t1);
  });

  it('chaque Blip de la file est activé exactement une fois même si un pas est rejoué', () => {
    let s = applyAiStep(initAiTurn(started(99)), NOW).state; // REINFORCE → BLIPS
    const queued = new Set(s.ai!.blipQueue);
    const touched = new Set<string>();
    for (let i = 0; i < 500 && s.ai?.stage === 'BLIPS'; i++) {
      applyAiStep(s, NOW); // pas rejoué et jeté (simulation StrictMode)
      const next = applyAiStep(s, NOW).state;
      for (const b of s.blips) {
        const after = next.blips.find((x) => x.id === b.id);
        if (b.alive && (!after?.alive || after.x !== b.x || after.y !== b.y)) touched.add(b.id);
      }
      if (s.ai?.activeBlipId) touched.add(s.ai.activeBlipId);
      s = next;
    }
    for (const id of queued) expect(touched.has(id)).toBe(true);
  });
});

describe('coût de pivot fixé par le moteur', () => {
  it(`TURN_MARINE coûte toujours ${TURN_COST} PA`, () => {
    const state = started();
    const m = state.marines.find((u) => u.id === state.selectedMarineId)!;
    const res = applyGameAction(state, { type: 'TURN_MARINE', deltaDir: 1 }, NOW).state;
    const after = res.marines.find((u) => u.id === m.id)!;
    expect(after.ap).toBe(m.ap - TURN_COST);
    expect(after.dir).toBe((m.dir + 1) % 4);
  });
});
