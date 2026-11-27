import { describe, expect, it } from 'vitest';
import {
  checkMarineRevealBlips,
  initAiTurn,
  runAiTurnToCompletion,
  stepAiTurn,
} from '../ai';
import { getEdgeKey } from '../board';
import { createInitialState, startMission } from '../engine';
import type { GameState } from '../types';

function makeRng(rolls: number[]): () => number {
  let idx = 0;
  return () => {
    const face = rolls[idx] ?? 3;
    idx++;
    return (face - 0.5) / 6;
  };
}

describe('Genestealer AI & strict Blip revelation rules', () => {
  it('reveals a Blip into its hidden count of Genestealers when spotted by a Marine', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5, now: 1000 }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const state: GameState = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
      blips: [{ id: 'b10', x: 6, y: 8, count: 3, alive: true }],
    };

    const res = checkMarineRevealBlips(state, 2000);
    expect(res.state.blips.find((b) => b.id === 'b10')!.alive).toBe(false);
    expect(res.state.stealers.filter((s) => s.alive)).toHaveLength(3);
    expect(res.sounds).toContain('SCREECH');
  });

  it('grants 6 PA (active same turn) on voluntary Blip revelation within 6 steps before moving', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5, now: 1000 }).state;
    // Placer un seul Blip (count=1) en (9,8), à 5 cases de Lorenzo (4,8), sans renforts
    const d1 = getEdgeKey(4, 8, 5, 8);
    const d2 = getEdgeKey(7, 8, 8, 8);
    const state: GameState = {
      ...base,
      entryPoints: [],
      doors: {
        ...base.doors,
        [d1]: { ...base.doors[d1], open: true },
        [d2]: { ...base.doors[d2], open: true },
      },
      // Lorenzo regarde vers l'Ouest (3) pour ne pas bloquer la LdV avant son tour
      marines: base.marines.map((m) => (m.id === 'm1' ? { ...m, dir: 3 } : m)),
      blips: [{ id: 'b1', x: 9, y: 8, count: 1, alive: true }],
    };

    // Étape 1 (REINFORCE) -> Étape 2 (BLIPS: révélation volontaire à <= 6 cases)
    const afterInit = initAiTurn(state);
    const step1 = stepAiTurn(afterInit, { rng: () => 0.5, now: 2000 }); // REINFORCE
    const step2 = stepAiTurn(step1.state, { rng: () => 0.5, now: 2100 }); // VOLUNTARY reveal

    expect(step2.state.stealers).toHaveLength(1);
    expect(step2.state.stealers[0].ap).toBe(6);
    expect(step2.state.stealers[0].actedThisTurn).toBe(false);
  });

  it('grants 0 PA for the turn when a Blip is revealed AFTER spending PA to move', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5, now: 1000 }).state;
    // Lorenzo (m1) en (4,8) face Est, portes (4,8)|(5,8) et (7,8)|(8,8) ouvertes.
    // Un Blip caché au détour du couloir en (15,6) (distance > 6 cases et hors LdV de (4,8)) :
    // il va descendre vers (15,8) en dépensant des PA, entrer dans la LdV Est de Lorenzo, et révéler à 0 PA !
    const d1 = getEdgeKey(4, 8, 5, 8);
    const d2 = getEdgeKey(7, 8, 8, 8);
    const state: GameState = {
      ...base,
      entryPoints: [],
      doors: {
        ...base.doors,
        [d1]: { ...base.doors[d1], open: true },
        [d2]: { ...base.doors[d2], open: true },
      },
      blips: [{ id: 'b_move', x: 15, y: 6, count: 1, alive: true }],
    };

    const result = runAiTurnToCompletion(state, { rng: () => 0.5, now: 3000 });
    expect(result.state.blips[0].alive).toBe(false);
    expect(result.state.stealers).toHaveLength(1);
    // Le Genestealer révélé en (15,8) a reçu 0 PA ce tour et n'a pas avancé plus loin vers Lorenzo !
    expect(result.state.stealers[0].x).toBe(15);
    expect(result.state.stealers[0].y).toBe(8);
    expect(result.state.turn).toBe(2);
  });

  it('triggers Overwatch fire automatically when a Genestealer advances into line of sight', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5, now: 1000 }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const d2 = getEdgeKey(7, 8, 8, 8);
    const state: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      doors: {
        ...base.doors,
        [d1]: { ...base.doors[d1], open: true },
        [d2]: { ...base.doors[d2], open: true },
      },
      marines: base.marines.map((m) => (m.id === 'm1' ? { ...m, overwatch: true } : m)),
      stealers: [{ id: 's1', x: 10, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Overwatch roule [6, 2] -> abat le Genestealer avant qu'il n'atteigne Lorenzo !
    const result = runAiTurnToCompletion(state, { rng: makeRng([6, 2, 3]), now: 4000 });
    expect(result.state.stealers[0].alive).toBe(false);
    expect(result.state.kills).toBe(1);
    expect(result.state.marines[0].alive).toBe(true);
    expect(result.sounds).toContain('BOLTER');
  });

  it('extinguishes fire tiles at end of Stealer turn and triggers Mission IV survival victory after turn 6', () => {
    const base = startMission(createInitialState(3), 3, true, { rng: () => 0.5, now: 1000 }).state;
    const turn6: GameState = {
      ...base,
      turn: 6,
      entryPoints: [],
      blips: [],
      stealers: [],
      fireTiles: { '8,4': true },
    };

    const result = runAiTurnToCompletion(turn6, { rng: () => 0.5, now: 5000 });
    expect(Object.keys(result.state.fireTiles)).toHaveLength(0);
    expect(result.state.turn).toBe(7);
    expect(result.state.phase).toBe('GAMEOVER');
    expect(result.state.gameOver?.victory).toBe(true);
  });
});
