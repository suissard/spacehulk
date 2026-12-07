import { describe, expect, it } from 'vitest';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';
import { initAiTurn, runAiTurnToCompletion } from '../ai';
import {
  ALPHA_RALLY_PARAMS,
  computeSalvagerDistanceField,
  countAlphaRalliedAllies,
  planSpored,
} from '../aiPlanning';
import { getEdgeKey } from '../board';
import { enemyCompositionOf, MOTHER_ENEMY_PRESET_ID } from '../enemyProfile';
import { applyGameAction, createInitialState, startMission } from '../engine';
import { getProceduralMission } from '../missions';
import { createMatchStepper, runMatch } from '../sim/runMatch';
import type { GameState, MissionDef, TileType } from '../types';

function openCorridorState(): GameState {
  const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
    rng: () => 0.5,
  }).state;
  const d1 = getEdgeKey(4, 8, 5, 8);
  const d2 = getEdgeKey(7, 8, 8, 8);
  return {
    ...base,
    entryPoints: [],
    blips: [],
    doors: {
      ...base.doors,
      [d1]: { ...base.doors[d1], open: true },
      [d2]: { ...base.doors[d2], open: true },
    },
  };
}

describe('Axe 4 — IA offensive des monstres standards', () => {
  it('avance et engage directement sans attendre en embuscade même face à plusieurs Ferrailleurs en Alerte', () => {
    const base = openCorridorState();
    // Deux Ferrailleurs en Alerte qui surveillent toute la coursive y=8.
    // Ancienne IA : restait immobile/en embuscade (WAIT). Nouvelle IA : avance sans attendre.
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m, idx) => {
        if (idx === 0) return { ...m, x: 4, y: 8, dir: 1, overwatch: true, alive: true };
        if (idx === 1) return { ...m, x: 3, y: 8, dir: 1, overwatch: true, alive: true };
        return { ...m, alive: false };
      }),
      spored: [{ id: 's_off', x: 15, y: 6, dir: 2, ap: 6, actedThisTurn: false, alive: true }],
    };

    const plan = planSpored(state, state.spored[0], 6, {
      field: computeSalvagerDistanceField(state),
    });
    expect(plan.kind).not.toBe('WAIT');
    expect(plan.kind).toBe('MOVE');
    if (plan.kind === 'MOVE') {
      // Doit descendre dans la coursive y=8 et progresser vers l'ouest (x < 15), pas rester caché en y=6/7.
      expect(plan.node.y).toBe(8);
      expect(plan.node.x).toBeLessThan(15);
    }

    const res = runAiTurnToCompletion(state, { rng: () => 0.99 });
    const st = res.state.spored.find((s) => s.id === 's_off')!;
    expect(st.y).toBe(8);
    expect(st.x).toBeLessThan(12);
  });

  it('engage immédiatement un Ferrailleur à portée de charge même s’il est en Alerte', () => {
    const base = openCorridorState();
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m, idx) =>
        idx === 0 ? { ...m, x: 5, y: 8, dir: 1, overwatch: true, guard: true, alive: true } : { ...m, alive: false },
      ),
      spored: [{ id: 's_atk', x: 9, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    const plan = planSpored(state, state.spored[0], 6, {
      field: computeSalvagerDistanceField(state),
    });
    expect(plan.kind).toBe('ATTACK');

    const res = runAiTurnToCompletion(state, { rng: () => 0.99 });
    expect(res.state.logs.some((l) => l.msg.includes('CàC'))).toBe(true);
  });

  it('contourne un mur en L sans se coincer dans un coin', () => {
    // Salle avec mur intérieur en L bloquant la ligne droite entre (1,5) et (5,5)
    const map: TileType[][] = [
      [0, 0, 0, 0, 0, 0, 0, 0],
      [0, 1, 1, 1, 1, 1, 1, 0],
      [0, 1, 0, 0, 0, 0, 1, 0],
      [0, 1, 0, 0, 0, 0, 1, 0],
      [0, 1, 1, 1, 0, 1, 1, 0],
      [0, 1, 1, 1, 0, 1, 1, 0],
      [0, 0, 0, 0, 0, 0, 0, 0],
    ];
    const mission: MissionDef = {
      id: 'l_wall_test',
      code: 'TEST',
      title: 'Contournement mur',
      shortObj: 'Test',
      desc: 'Test',
      winType: 'KILL_COUNT',
      winTarget: 1,
      blackBoxPos: null,
      map,
      doors: [],
      salvagers: [{ x: 1, y: 5, dir: 1 }],
      initialBlips: [],
      creaturePool: { total: 0, counts: {} },
    };
    let state = applyGameAction(createInitialState(0, mission, 1), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission,
      timerEnabled: false,
      seed: 1,
    }).state;
    state = {
      ...state,
      spored: [{ id: 's_corner', x: 5, y: 5, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    // En 3 tours max, le monstre contourne par (6,1)->(1,1)->(1,4) au lieu de rester bloqué contre le mur x=4
    for (let t = 0; t < 3 && state.phase !== 'GAMEOVER'; t++) {
      state = runAiTurnToCompletion(state, { rng: () => 0.99 }).state;
    }
    const st = state.spored.find((s) => s.id === 's_corner')!;
    expect(st.x < 5 || st.y < 5).toBe(true);
    // Il doit avoir contourné vers le nord puis l'ouest (jamais bloqué en (5,5))
    expect([st.x, st.y]).not.toEqual([5, 5]);
    expect(state.logs.some((l) => l.msg.includes('CàC')) || st.x <= 3).toBe(true);
  });
});

describe('Axe 4 — IA de l’unité Alpha (Chitine Alpha / Mycète-Mère)', () => {
  it('temporise seule, rallie des alliés proches, puis lance l’assaut ensemble une fois le seuil atteint', () => {
    const base = openCorridorState();
    const alphaComp = enemyCompositionOf(MOTHER_ENEMY_PRESET_ID);
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m, idx) =>
        idx === 0 ? { ...m, x: 2, y: 8, dir: 1, alive: true } : { ...m, alive: false },
      ),
      spored: [
        {
          id: 's_alpha',
          x: 10,
          y: 8,
          dir: 3,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          composition: alphaComp,
        },
        { id: 's_ally1', x: 16, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
        { id: 's_ally2', x: 17, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
      ],
    };

    expect(countAlphaRalliedAllies(state, state.spored[0])).toBe(0);

    // Tour 1 : Alpha temporise (ne charge pas seul vers x=2), les alliés se rallient vers l'Alpha (x=10)
    const afterT1 = runAiTurnToCompletion(state, { rng: () => 0.99 }).state;
    const alphaT1 = afterT1.spored.find((s) => s.id === 's_alpha')!;
    const ally1T1 = afterT1.spored.find((s) => s.id === 's_ally1')!;
    const ally2T1 = afterT1.spored.find((s) => s.id === 's_ally2')!;

    expect(alphaT1.x).toBeGreaterThanOrEqual(10); // N'a pas chargé seul vers l'ouest
    expect(ally1T1.x).toBeLessThan(16);
    expect(ally2T1.x).toBeLessThan(17);
    expect(countAlphaRalliedAllies(afterT1, alphaT1)).toBeGreaterThanOrEqual(
      ALPHA_RALLY_PARAMS.minRalliedAllies,
    );

    // Tour 2 : le seuil de ralliement est atteint -> l'Alpha et la meute attaquent ensemble vers le Ferrailleur !
    const afterT2 = runAiTurnToCompletion(afterT1, { rng: () => 0.99 }).state;
    const alphaT2 = afterT2.spored.find((s) => s.id === 's_alpha')!;
    expect(alphaT2.alphaCommitted).toBe(true);
    expect(alphaT2.x).toBeLessThan(alphaT1.x);
  });

  it('ne temporise jamais indéfiniment : déclenche l’assaut passé maxWaitTurns même sans alliés ralliés', () => {
    const base = openCorridorState();
    const alphaComp = enemyCompositionOf(MOTHER_ENEMY_PRESET_ID);
    // Des échos/brèches existent ailleurs (canExpectAllies = true), mais aucun allié ne rejoint l'Alpha.
    let s: GameState = {
      ...base,
      entryPoints: [{ x: 19, y: 5 }],
      creaturePool: { total: 10, remaining: 10, counts: { spored: 10 } },
      salvagers: base.salvagers.map((m, idx) =>
        idx === 0 ? { ...m, x: 2, y: 8, dir: 1, alive: true } : { ...m, alive: false },
      ),
      spored: [
        {
          id: 's_alpha_solo',
          x: 11,
          y: 8,
          dir: 3,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          composition: alphaComp,
        },
      ],
    };

    // Tours 1..maxWaitTurns : temporisation bornée
    for (let t = 0; t < ALPHA_RALLY_PARAMS.maxWaitTurns; t++) {
      s = runAiTurnToCompletion(initAiTurn(s), { rng: () => 0.99 }).state;
    }
    // Au tour suivant, l'Alpha rompt sa temporisation et avance vers le Ferrailleur
    const charged = runAiTurnToCompletion(initAiTurn(s), { rng: () => 0.99 }).state;
    const alphaEnd = charged.spored.find((u) => u.id === 's_alpha_solo')!;
    expect(alphaEnd.alphaCommitted).toBe(true);
    expect(alphaEnd.x).toBeLessThan(11);
  });

  it('est strictement déterministe : deux exécutions avec la même graine donnent exactement la même partie', () => {
    const mission = getProceduralMission(9); // palier 3 avec Mycète-Mère
    const a = runMatch({ mission, seed: 17 });
    const b = runMatch({ mission, seed: 17 });
    expect(a).toEqual(b);

    const traceOf = (seed: number) => {
      const stepper = createMatchStepper({ mission, seed });
      const trace: string[] = [];
      for (let i = 0; i < 60; i++) {
        const frame = stepper.next();
        if (!frame) break;
        const s = frame.state;
        trace.push(
          JSON.stringify({
            turn: s.turn,
            phase: s.phase,
            noise: s.noise,
            pool: s.creaturePool.remaining,
            salvagers: s.salvagers.map((u) => [u.id, u.x, u.y, u.dir, u.alive]),
            spored: s.spored.map((u) => [u.id, u.x, u.y, u.dir, u.alive]),
            blips: s.blips.map((u) => [u.id, u.x, u.y, u.count, u.alive]),
          }),
        );
      }
      return trace;
    };
    expect(traceOf(17)).toEqual(traceOf(17));
  }, 30_000); // 4 parties complètes : dépasse les 5 s par défaut sous charge CI
});
