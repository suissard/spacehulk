import { describe, expect, it } from 'vitest';
import { canSalvagerAct } from '../actions';
import {
  checkSalvagerRevealBlips,
  convertBlipToSpored,
  createBlipDeck,
  initAiTurn,
  isBlipSpotted,
  isTileWatchedBySalvager,
  runAiTurnToCompletion,
  stepAiTurn,
} from '../ai';
import { computeSalvagerDistanceField, planSpored, sporedStepCost } from '../aiPlanning';
import { getEdgeKey, getStepDirection } from '../board';
import { createInitialState, salvagerFireButton, startMission } from '../engine';
import type { GameState } from '../types';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

function makeRng(rolls: number[]): () => number {
  let idx = 0;
  return () => {
    const face = rolls[idx] ?? 3;
    idx++;
    return (face - 0.5) / 6;
  };
}

describe('Spored AI & strict Blip revelation rules', () => {
  it('converts a spotted Blip involuntarily: first figure on the Blip, the Salvager player places the others', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const state: GameState = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
      blips: [{ id: 'b10', x: 6, y: 8, count: 3, alive: true }],
    };

    const res = checkSalvagerRevealBlips(state);
    expect(res.state.blips.find((b) => b.id === 'b10')!.alive).toBe(false);
    // Placement automatique : aucun blocage, les 3 Sporulés sont immédiatement sur le plateau.
    expect(res.state.placement).toBeNull();
    expect(canSalvagerAct(res.state)).toBe(true);
    const aliveSpored = res.state.spored.filter((s) => s.alive);
    expect(aliveSpored).toHaveLength(3);
    expect([aliveSpored[0].x, aliveSpored[0].y]).toEqual([6, 8]);
    expect(aliveSpored[0].dir).toBe(3); // la Verdure l'oriente vers les Ferrailleurs
    expect(res.sounds).toContain('SCREECH');
    expect(res.state.logs.some((l) => l.msg.includes('3 Sporulés'))).toBe(true);

    // Déterminisme : un second appel sur le même état produit exactement les mêmes cases.
    const res2 = checkSalvagerRevealBlips(state);
    expect(res2.state.spored.map((s) => [s.x, s.y, s.dir])).toEqual(
      res.state.spored.map((s) => [s.x, s.y, s.dir]),
    );
  });

  it('automatically resolves multiple consecutive blips in a single reveal pass without blocking', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const state: GameState = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
      blips: [
        { id: 'b20', x: 6, y: 7, count: 2, alive: true },
        { id: 'b21', x: 6, y: 9, count: 2, alive: true },
      ],
    };
    const res = checkSalvagerRevealBlips(state);
    expect(res.state.placement).toBeNull();
    expect(res.state.blips.every((b) => !b.alive)).toBe(true);
    expect(res.state.spored.filter((s) => s.alive)).toHaveLength(4);
    expect(canSalvagerAct(res.state)).toBe(true);
  });

  it('loses the extra Spored when no adjacent tile is free (not counted as kills)', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    // Couloir de déploiement y=8 : Écho en (4,8) au contact de Lask en (3,8) face Est, sas fermé devant.
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m, i) =>
        i === 0 ? { ...m, x: 3, y: 8, dir: 1 } : { ...m, x: i - 1, y: 8, dir: 1 },
      ),
      blips: [{ id: 'b11', x: 4, y: 8, count: 3, alive: true }],
    };
    const res = checkSalvagerRevealBlips(state);
    expect(res.state.spored.filter((s) => s.alive)).toHaveLength(1);
    expect(res.state.placement).toBeNull();
    expect(res.state.kills).toBe(0);
    expect(res.state.logs.some((l) => l.msg.includes('dispersés faute de place'))).toBe(true);
  });

  it('grants 6 PA (active same turn) on voluntary Blip revelation within 6 steps before moving', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    // Placer un seul Écho (count=1) en (9,8), à 5 cases de Lask (4,8), sans renforts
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
      // Lask regarde vers l'Ouest (3) pour ne pas bloquer la LdV avant son tour
      salvagers: base.salvagers.map((m) => (m.id === 'm1' ? { ...m, dir: 3 } : m)),
      blips: [{ id: 'b1', x: 9, y: 8, count: 1, alive: true }],
    };

    // Étape 1 (REINFORCE) -> Étape 2 (BLIPS: révélation volontaire à <= 6 cases)
    const afterInit = initAiTurn(state);
    const step1 = stepAiTurn(afterInit, { rng: () => 0.5 }); // REINFORCE
    const step2 = stepAiTurn(step1.state, { rng: () => 0.5 }); // VOLUNTARY reveal

    expect(step2.state.spored).toHaveLength(1);
    expect(step2.state.spored[0].ap).toBe(6);
    expect(step2.state.spored[0].actedThisTurn).toBe(false);
  });

  it('forbids a Blip from stepping onto a Salvager-visible tile: it lurks out of sight instead', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    // Lask (m1) en (4,8) face Est, sas (4,8)|(5,8) et (7,8)|(8,8) ouverts.
    // Un Écho caché au détour du couloir en (15,6) descend en (15,7) (1 PA, toujours hors LdV),
    // mais (15,8) est visible par Lask : l'Écho ne peut pas y entrer. Il cherche la case
    // cachée la plus proche des Ferrailleurs — l'alcôve (11,7), via le sas (12,6)|(11,6) —
    // et y reste tapi sous forme d'Écho (embuscade).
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

    const result = runAiTurnToCompletion(state, { rng: () => 0.5 });
    const blip = result.state.blips[0];
    expect(blip.alive).toBe(true);
    expect(result.state.spored).toHaveLength(0);
    expect(isBlipSpotted(result.state, blip)).toBe(false);
    expect([blip.x, blip.y]).toEqual([11, 7]);
    expect(result.state.turn).toBe(2);
  });

  it('does not spot a Blip in a Salvager blind spot (flank or rear) and reveals hidden Blips when killing an obstructing Spored', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    // Lask en (5,8) face Est (1) ; un Écho juste dans son dos en (4,8) ou sur son flanc en (5,7)
    // reste hors champ de vision (angle mort).
    const blindSpotState: GameState = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
      salvagers: base.salvagers.map((m, idx) =>
        idx === 0 ? { ...m, x: 5, y: 8, dir: 1 } : { ...m, alive: false },
      ),
      blips: [
        { id: 'b_back', x: 4, y: 8, count: 1, alive: true },
        { id: 'b_flank', x: 5, y: 7, count: 1, alive: true },
      ],
    };
    expect(isBlipSpotted(blindSpotState, blindSpotState.blips[0])).toBe(false);
    expect(isBlipSpotted(blindSpotState, blindSpotState.blips[1])).toBe(false);
    expect(checkSalvagerRevealBlips(blindSpotState).state.spored).toHaveLength(0);

    // Un Sporulé en (6,8) masque la LdV de Lask (5,8, Est) vers l'Écho en (7,8) :
    // dès que Lask l'abat au Rivetier Lourd, l'Écho en (7,8) est immédiatement révélé !
    // Le 2e Sporulé devrait apparaître derrière, en (8,8), mais le sas est fermé.
    const maskedState: GameState = {
      ...blindSpotState,
      spored: [{ id: 's_mask', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
      blips: [{ id: 'b_behind', x: 7, y: 8, count: 2, alive: true }],
    };
    const fireRes = salvagerFireButton(maskedState, { rng: () => 0.01 });
    expect(fireRes.state.spored.find((s) => s.id === 's_mask')!.alive).toBe(false);
    expect(fireRes.state.blips.find((b) => b.id === 'b_behind')!.alive).toBe(false);
    expect(fireRes.state.placement).toBeNull();
    expect(fireRes.state.spored.filter((s) => s.alive)).toHaveLength(2);
  });

  it('triggers Overwatch fire automatically when a Spored advances into line of sight', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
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
      salvagers: base.salvagers.map((m) => (m.id === 'm1' ? { ...m, overwatch: true } : m)),
      spored: [{ id: 's1', x: 10, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Overwatch critique -> abat le Sporulé avant qu'il n'atteigne Lask !
    const result = runAiTurnToCompletion(state, { rng: () => 0.01 });
    expect(result.state.spored[0].alive).toBe(false);
    expect(result.state.kills).toBe(1);
    expect(result.state.salvagers[0].alive).toBe(true);
    expect(result.sounds).toContain('RIVETER');
  });

  it('extinguishes fire tiles at end of Spored turn and triggers Contract IV survival victory after turn 6', () => {
    const base = startMission(createInitialState(3, REFERENCE_MISSIONS[3]), 3, true, {
      rng: () => 0.5,
    }).state;
    const turn6: GameState = {
      ...base,
      turn: 6,
      entryPoints: [],
      blips: [],
      spored: [],
      fireTiles: { '8,4': true },
    };

    const result = runAiTurnToCompletion(turn6, { rng: () => 0.5 });
    expect(Object.keys(result.state.fireTiles)).toHaveLength(0);
    expect(result.state.turn).toBe(7);
    expect(result.state.phase).toBe('GAMEOVER');
    expect(result.state.gameOver?.victory).toBe(true);
    expect(result.sounds).toContain('SCREECH');
  });
});

describe('Spored facing orientation on movement', () => {
  it('computes cardinal step direction and keeps fallback when stationary', () => {
    expect(getStepDirection(5, 5, 5, 4, 2)).toBe(0); // Nord
    expect(getStepDirection(5, 5, 6, 5, 2)).toBe(1); // Est
    expect(getStepDirection(5, 5, 5, 6, 0)).toBe(2); // Sud
    expect(getStepDirection(5, 5, 4, 5, 2)).toBe(3); // Ouest
    expect(getStepDirection(5, 5, 5, 5, 3)).toBe(3); // Immobile -> inchangé
  });

  it('pays 1 PA forward or sideways and 2 PA backward, depending on its facing', () => {
    expect(sporedStepCost(1, 1, 0)).toBe(1); // avancer
    expect(sporedStepCost(1, 1, 1)).toBe(1); // diagonale avant
    expect(sporedStepCost(1, 0, 1)).toBe(1); // pas de côté
    expect(sporedStepCost(1, -1, 0)).toBe(2); // reculer
    expect(sporedStepCost(1, -1, -1)).toBe(2); // diagonale arrière
  });

  it('only strikes the tile directly in front: turns first (1 PA) when the Salvager is beside it', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const state: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      salvagers: base.salvagers.map((m, idx) =>
        idx === 0 ? { ...m, x: 15, y: 8, dir: 1 } : { ...m, alive: false },
      ),
      // Sporulé au nord du Ferrailleur mais tourné vers l'Est.
      spored: [{ id: 's1', x: 15, y: 7, dir: 1, ap: 6, actedThisTurn: false, alive: true }],
    };
    const plan = planSpored(state, state.spored[0], 6, {
      field: computeSalvagerDistanceField(state),
    });
    expect(plan.kind).toBe('ATTACK');
    if (plan.kind === 'ATTACK') {
      expect(plan.node.firstStep).toEqual({ kind: 'TURN', dir: 2, cost: 1 });
    }
    const step = stepAiTurn(stepAiTurn(initAiTurn(state), { rng: () => 0.5 }).state, {
      rng: () => 0.5,
    }).state;
    expect(step.spored[0].dir).toBe(2);
    expect(step.spored[0].ap).toBe(5);
  });

  it('keeps its facing when blocked and across turns', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const blockedState: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      fireTiles: { '15,4': true, '15,6': true, '14,6': true, '16,6': true },
      salvagers: base.salvagers.map((m, idx) =>
        idx === 0 ? { ...m, x: 15, y: 10, dir: 0 } : { ...m, alive: false },
      ),
      spored: [{ id: 's_immobile', x: 15, y: 5, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    const res = runAiTurnToCompletion(blockedState, { rng: () => 0.5 });
    const immobile = res.state.spored.find((s) => s.id === 's_immobile')!;
    expect([immobile.x, immobile.y, immobile.dir]).toEqual([15, 5, 3]);
    expect(initAiTurn(res.state).spored[0].dir).toBe(3);
  });

  it('advances toward a distant Salvager along a corridor', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const state: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      salvagers: base.salvagers.map((m, idx) =>
        idx === 0 ? { ...m, x: 15, y: 12, dir: 2 } : { ...m, alive: false },
      ),
      spored: [{ id: 's_south', x: 15, y: 4, dir: 0, ap: 6, actedThisTurn: false, alive: true }],
    };
    const res = runAiTurnToCompletion(state, { rng: () => 0.5 });
    const st = res.state.spored.find((s) => s.id === 's_south')!;
    expect(st.x).toBe(15);
    // Demi-tour (1 PA) puis 5 pas vers le Sud.
    expect(st.y).toBe(9);
  });
});

describe('Blip reinforcements: hidden deck, entry reserves and proximity lock', () => {
  it('builds a shuffled hidden deck of 22 Blips (9×1, 4×2, 9×3)', () => {
    const deck = createBlipDeck(makeRng([1, 2, 3, 4, 5, 6]));
    expect(deck).toHaveLength(22);
    expect(deck.filter((v) => v === 1)).toHaveLength(9);
    expect(deck.filter((v) => v === 2)).toHaveLength(4);
    expect(deck.filter((v) => v === 3)).toHaveLength(9);
  });

  it('places reinforcements in reserve at the entries, delayed one turn if a Salvager is within 6 squares', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const state: GameState = {
      ...base,
      noise: 55,
      blips: [],
      spored: [],
      // Lask en (19,7) : à 2 cases des entrées (19,5) et (19,9).
      salvagers: base.salvagers.map((m, idx) => (idx === 0 ? { ...m, x: 19, y: 7, dir: 0 } : m)),
      entryPoints: [{ x: 19, y: 5 }],
    };
    const res = stepAiTurn(initAiTurn(state), { rng: () => 0.5 }).state;
    expect(res.blips).toHaveLength(0);
    expect(res.blipReserve).toHaveLength(1);
    expect(res.blipReserve[0].availableTurn).toBe(state.turn + 1);
    expect(res.ai?.blipQueue).not.toContain(res.blipReserve[0].id);

    const far: GameState = { ...state, salvagers: base.salvagers };
    const resFar = stepAiTurn(initAiTurn(far), { rng: () => 0.5 }).state;
    expect(resFar.blipReserve[0].availableTurn).toBe(state.turn);
    expect(resFar.ai?.blipQueue).toContain(resFar.blipReserve[0].id);
  });

  it('keeps at most 3 Blips waiting in front of one entry', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const full: GameState = {
      ...base,
      blips: [],
      entryPoints: [{ x: 19, y: 5 }],
      blipReserve: [1, 2, 3].map((n) => ({
        id: `r${n}`,
        count: 1,
        entryIndex: 0,
        availableTurn: 99,
      })),
    };
    const res = stepAiTurn(initAiTurn(full), { rng: () => 0.5 }).state;
    expect(res.blipReserve).toHaveLength(3);
  });

  it('enters the board for 1 PA, never onto an entry watched by a Salvager', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const reserve = [{ id: 'r1', count: 1, entryIndex: 0, availableTurn: 1 }];
    const state: GameState = {
      ...base,
      noise: 55,
      blips: [],
      spored: [],
      entryPoints: [{ x: 19, y: 5 }],
      blipReserve: reserve,
      mission: { ...base.mission, balance: undefined, initialBlips: [] },
    };
    // Aucun renfort supplémentaire ce tour (tour 1 = 1 renfort, entrée déjà pleine ? non) : on saute REINFORCE.
    const init = {
      ...initAiTurn(state),
      ai: { ...initAiTurn(state).ai!, stage: 'BLIPS' as const, blipQueue: ['r1'] },
    };
    const entered = stepAiTurn(init, { rng: () => 0.5 }).state;
    expect(entered.blipReserve).toHaveLength(0);
    expect(entered.blips.map((b) => [b.x, b.y])).toEqual([[19, 5]]);
    expect(entered.ai?.activeBlipAp).toBe(5);

    // Lask regarde l'entrée depuis (19,8) face Nord : l'Écho reste en réserve.
    const watched: GameState = {
      ...init,
      salvagers: base.salvagers.map((m, idx) => (idx === 0 ? { ...m, x: 19, y: 8, dir: 0 } : m)),
    };
    expect(isTileWatchedBySalvager(watched, { x: 19, y: 5 })).toBe(true);
    const blocked = stepAiTurn(watched, { rng: () => 0.5 }).state;
    expect(blocked.blipReserve).toHaveLength(1);
    expect(blocked.blips).toHaveLength(0);
  });
});

describe('Spored AI tactics', () => {
  it('voluntary conversion: the Spored AI places the extras next to the Blip, out of sight', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m, idx) =>
        idx === 0 ? { ...m, x: 19, y: 8, dir: 3 } : { ...m, alive: false },
      ),
      blips: [{ id: 'b_col', x: 15, y: 10, count: 3, alive: true, dir: 2 }],
    };
    const res = convertBlipToSpored(state, 'b_col', true, 'SPORED');
    const alive = res.state.spored.filter((s) => s.alive);
    expect(alive).toHaveLength(3);
    expect(res.state.placement).toBeNull();
    for (const s of alive) {
      expect(Math.max(Math.abs(s.x - 15), Math.abs(s.y - 10))).toBeLessThanOrEqual(1);
      expect(isTileWatchedBySalvager(res.state, s)).toBe(false);
      expect(s.ap).toBe(6);
    }
  });

  it('moves every Blip of a congested corridor (front ones first)', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const d2 = getEdgeKey(7, 8, 8, 8);
    // Lask regarde vers l'Ouest : le couloir y=8 n'est pas surveillé.
    const state: GameState = {
      ...base,
      entryPoints: [],
      doors: {
        ...base.doors,
        [d1]: { ...base.doors[d1], open: true },
        [d2]: { ...base.doors[d2], open: true },
      },
      salvagers: base.salvagers.map((m) => ({ ...m, dir: 3 })),
      // Ordre volontairement inversé : l'Écho de queue était activé en premier dans l'ancien code.
      blips: [
        { id: 'b_rear', x: 19, y: 8, count: 1, alive: true },
        { id: 'b_mid', x: 18, y: 8, count: 1, alive: true },
        { id: 'b_front', x: 17, y: 8, count: 1, alive: true },
      ],
    };

    const result = runAiTurnToCompletion(state, { rng: () => 0.5 });
    for (const id of ['b_rear', 'b_mid', 'b_front']) {
      const before = state.blips.find((b) => b.id === id)!;
      const after = result.state.blips.find((b) => b.id === id);
      const moved = !after?.alive || after.x !== before.x || after.y !== before.y;
      expect(moved).toBe(true);
    }
  });

  it('goes around to strike a Salvager from the flank rather than from the front', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    // Ferrailleur en (15,8) face Est. Depuis (19,6) : 5 pas jusqu'au front (16,8)
    // ou 5 pas jusqu'au flanc nord (15,7) -> le Sporulé choisit le flanc (mise à mort).
    const state: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      salvagers: base.salvagers.map((m, idx) => {
        if (idx === 0) return { ...m, x: 15, y: 8, dir: 1 };
        if (idx === 1) return { ...m, x: 0, y: 8, dir: 3 };
        return { ...m, alive: false };
      }),
      spored: [{ id: 's_flank', x: 19, y: 6, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    const result = runAiTurnToCompletion(state, { rng: () => 0.5 });
    const st = result.state.spored.find((s) => s.id === 's_flank')!;
    expect([st.x, st.y]).toEqual([15, 7]);
    // De flanc, le Ferrailleur ne peut pas tuer le Sporulé : l'assaut a bien eu lieu.
    expect(result.state.logs.some((l) => l.msg.includes('CàC'))).toBe(true);
  });

  it('waits out of sight of an Overwatch lane, then charges once its patience runs out', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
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
      salvagers: base.salvagers.map((m) => (m.id === 'm1' ? { ...m, overwatch: true } : m)),
      spored: [{ id: 's_lurk', x: 15, y: 5, dir: 2, ap: 6, actedThisTurn: false, alive: true }],
    };
    const cautious = runAiTurnToCompletion(state, { rng: () => 0.5 }).state;
    const lurker = cautious.spored.find((s) => s.id === 's_lurk')!;
    expect(lurker.alive).toBe(true);
    expect(isTileWatchedBySalvager(cautious, lurker)).toBe(false);

    // Après 2 tours d'attente, il passe en mode assaut et s'engage dans le couloir.
    const impatient: GameState = {
      ...state,
      spored: [{ ...state.spored[0], x: lurker.x, y: lurker.y, idleTurns: 2 }],
    };
    const charge = runAiTurnToCompletion(impatient, { rng: () => 0.99 }).state;
    const charger = charge.spored.find((s) => s.id === 's_lurk')!;
    expect(charger.alive ? charger.y : 8).toBe(8);
  });

  it('finishes the turn when several Blips have to wait (no endless re-queueing)', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const state: GameState = {
      ...base,
      entryPoints: [],
      barrierTiles: { '15,3': true, '15,6': true },
      blips: [
        { id: 'b_w1', x: 15, y: 4, count: 1, alive: true },
        { id: 'b_w2', x: 15, y: 5, count: 1, alive: true },
      ],
    };
    const result = runAiTurnToCompletion(state, { rng: () => 0.5 });
    expect(result.state.phase).toBe('SALVAGERS');
    expect(result.state.turn).toBe(2);
    expect(result.state.blips.every((b) => b.alive && (b.idleTurns ?? 0) === 1)).toBe(true);
  });

  it('always attacks the closest reachable target in sight rather than a softer farther one', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    // Sporulé en (15,8) face Ouest ;
    // - m1 (Chef, solide au CàC + Garde) tout près en (13,8) à 2 cases
    // - m5 (plus faible, de dos) plus loin en (18,8) à 3 cases
    const state: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      salvagers: base.salvagers.map((m) => {
        if (m.id === 'm1') return { ...m, x: 13, y: 8, dir: 1, guard: true, alive: true };
        if (m.id === 'm5') return { ...m, x: 18, y: 8, dir: 1, guard: false, alive: true };
        return { ...m, alive: false };
      }),
      spored: [{ id: 's_close', x: 15, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    const field = computeSalvagerDistanceField(state);
    const plan = planSpored(state, state.spored[0], 6, { field });
    expect(plan.kind).toBe('ATTACK');
    if (plan.kind === 'ATTACK') {
      expect(plan.salvagerId).toBe('m1');
    }
  });

  it('never retreats to a sheltered tile when a prey is already within claw reach', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    // Sporulé en (15,8) face Ouest, déjà au contact de m1 en (14,8) (Chef + Garde + Alerte).
    // Des cases abritées hors ligne de vue existent en (15,7) / (15,9) : il doit attaquer sans bouger.
    const state: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      salvagers: base.salvagers.map((m) =>
        m.id === 'm1'
          ? { ...m, x: 14, y: 8, dir: 1, guard: true, overwatch: true, meleeBonus: 4, alive: true }
          : { ...m, alive: false },
      ),
      spored: [{ id: 's_claw', x: 15, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    const field = computeSalvagerDistanceField(state);
    const plan = planSpored(state, state.spored[0], 6, { field });
    expect(plan.kind).toBe('ATTACK');
    if (plan.kind === 'ATTACK') {
      expect(plan.salvagerId).toBe('m1');
      expect(plan.node.firstStep).toBeNull();
      expect([plan.node.x, plan.node.y]).toEqual([15, 8]);
    }
  });
});
