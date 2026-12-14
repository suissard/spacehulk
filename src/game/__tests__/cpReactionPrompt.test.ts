import { describe, expect, it } from 'vitest';
import {
  initAiTurn,
  isSporedInAttackRange,
  passReaction,
  runAiTurnToCompletion,
  stepAiTurn,
} from '../ai';
import { canSalvagerAct } from '../actions';
import { getEdgeKey } from '../board';
import { applyGameAction, createInitialState, startMission } from '../engine';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';
import type { GameState } from '../types';

function makeBaseState(): GameState {
  const m = REFERENCE_MISSIONS[0];
  const s = startMission(createInitialState(0, m), 0, true, { rng: () => 0.5 }, m).state;
  const doors: GameState['doors'] = {};
  for (const [k, d] of Object.entries(s.doors)) doors[k] = { ...d, open: true };
  return {
    ...s,
    doors,
    commandPhase: false,
    reactionsEnabled: true,
    cp: 3,
    entryPoints: [],
    blips: [],
    blipReserve: [],
    salvagers: s.salvagers.map((m, i) =>
      i === 0 ? { ...m, x: 5, y: 8, dir: 1, ap: 4, overwatch: false } : { ...m, alive: false },
    ),
    spored: [],
  };
}

describe('Invite de points de commandement (moment critique uniquement)', () => {
  it('ne déclenche aucune invite quand un Sporulé entre en vue hors portée d’attaque', () => {
    // m1 est en (5,8) face Est ; s1 est en (14,8) avec seulement 2 PA → s'arrête en (12,8), en vue mais à 7 cases.
    const base = makeBaseState();
    const state: GameState = {
      ...base,
      spored: [{ id: 's1', x: 14, y: 8, dir: 3, ap: 2, actedThisTurn: false, alive: true }],
    };

    const ai = initAiTurn(state);
    let cur: GameState = {
      ...ai,
      ai: { ...ai.ai!, stage: 'SPORED', sporedQueue: ['s1'] },
      spored: ai.spored.map((u) => ({ ...u, ap: 2 })),
    };

    // On force ap = 2 après démarrage d'activation en exécutant jusqu'à 2 pas (s1 reste à distance >= 6)
    let sawCpPrompt = false;
    for (let i = 0; i < 6; i++) {
      const res = stepAiTurn(cur, { rng: () => 0.5 });
      cur = res.state;
      if (cur.reaction?.stage === 'CP') sawCpPrompt = true;
      const s1 = cur.spored.find((u) => u.id === 's1');
      if (s1 && s1.x <= 12) break;
    }

    expect(sawCpPrompt).toBe(false);
    expect(cur.reaction).toBeNull();
    const s1 = cur.spored.find((u) => u.id === 's1')!;
    expect(Math.abs(s1.x - 5)).toBeGreaterThan(1);
  });

  it('ne déclenche pas l’invite si le Sporulé est adjacent derrière un sas fermé', () => {
    const base = makeBaseState();
    const doorKey = getEdgeKey(5, 8, 6, 8);
    const closed: GameState = {
      ...base,
      doors: {
        ...base.doors,
        [doorKey]: {
          key: doorKey,
          x1: 5,
          y1: 8,
          x2: 6,
          y2: 8,
          open: false,
          destroyed: false,
          welded: false,
          hp: 30,
        },
      },
      spored: [{ id: 's1', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    expect(isSporedInAttackRange(closed, closed.spored[0])).toBe(false);
  });

  it('propose l’invite exactement quand un Sporulé arrive à portée d’attaque et laisse agir en PC', () => {
    const base = makeBaseState();
    // m1 en (5,8), s1 en (9,8) : 3 pas pour arriver en (6,8) (adjacent à m1)
    const state: GameState = {
      ...base,
      spored: [{ id: 's1', x: 9, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    let cur = initAiTurn(state);
    let stepsBeforePrompt = 0;
    for (let i = 0; i < 15 && !cur.reaction; i++) {
      cur = stepAiTurn(cur, { rng: () => 0.5 }).state;
      if (!cur.reaction) stepsBeforePrompt += 1;
    }

    expect(cur.reaction?.stage).toBe('CP');
    expect(cur.ai?.cpPromptOfferedThisTurn).toBe(true);
    // Le Sporulé doit être arrivé adjacent à m1 (x=6, y=8) avant que l'invite ne s'ouvre.
    const s1 = cur.spored.find((u) => u.id === 's1')!;
    expect(s1.x).toBe(6);
    expect(s1.y).toBe(8);
    expect(stepsBeforePrompt).toBeGreaterThanOrEqual(2);
    expect(canSalvagerAct(cur)).toBe(true);

    // Le joueur peut dépenser 1 PC pour tirer en réaction
    const shot = applyGameAction({ ...cur, selectedSalvagerId: 'm1' }, { type: 'FIRE_BUTTON' }, { rng: () => 0.1 }).state;
    expect(shot.cp).toBe(2);
    expect(shot.reaction).toBeNull();
  });

  it('n’affiche qu’une seule invite par tour même si trois Sporulés arrivent à portée d’affilée', () => {
    const base = makeBaseState();
    // Trois Sporulés en file devant m1 (5,8) qui arrivent tous à portée d'attaque au même tour
    const state: GameState = {
      ...base,
      cp: 4,
      spored: [
        { id: 's1', x: 7, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
        { id: 's2', x: 7, y: 7, dir: 3, ap: 6, actedThisTurn: false, alive: true },
        { id: 's3', x: 7, y: 9, dir: 3, ap: 6, actedThisTurn: false, alive: true },
      ],
    };

    let cur = initAiTurn(state);
    let cpPrompts = 0;
    let guard = 0;

    while (cur.phase === 'SPORED' && guard < 120) {
      guard += 1;
      if (cur.reaction?.stage === 'CP') {
        cpPrompts += 1;
        // Le joueur ignore l'invite (sans dépenser de PC)
        cur = applyGameAction(cur, { type: 'REACTION_PASS' }).state;
        expect(cur.reaction).toBeNull();
        expect(cur.cp).toBe(4);
      } else if (cur.reaction) {
        cur = passReaction(cur);
      }
      const res = stepAiTurn(cur, { rng: () => 0.9 });
      cur = res.state;
      if (res.done) break;
    }

    expect(cpPrompts).toBe(1);
    expect(cur.cpSpent).toBe(0);
    expect(cur.phase).toBe('SALVAGERS');
  });

  it('permet d’ignorer l’invite sans bloquer le tour et réinitialise le quota au tour suivant', () => {
    const base = makeBaseState();
    const state: GameState = {
      ...base,
      cp: 2,
      spored: [{ id: 's1', x: 7, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    let cur = initAiTurn(state);
    for (let i = 0; i < 10 && !cur.reaction; i++) {
      cur = stepAiTurn(cur, { rng: () => 0.9 }).state;
    }
    expect(cur.reaction?.stage).toBe('CP');

    // Ignorer via REACTION_PASS débloque immédiatement la suite du tour
    cur = applyGameAction(cur, { type: 'REACTION_PASS' }).state;
    expect(cur.reaction).toBeNull();
    const finished = runAiTurnToCompletion(cur, { rng: () => 0.9 });
    expect(finished.state.phase).toBe('SALVAGERS');
    expect(finished.state.turn).toBe(state.turn + 1);

    // Au tour suivant, le quota d'invite PC est bien réinitialisé
    const nextTurnAi = initAiTurn({
      ...finished.state,
      cp: 2,
      spored: [{ id: 's2', x: 7, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    });
    expect(nextTurnAi.ai?.cpPromptOfferedThisTurn).toBe(false);
  });
});
