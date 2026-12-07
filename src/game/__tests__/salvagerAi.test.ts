import { describe, expect, it } from 'vitest';
import { initAiTurn, runAiTurnToCompletion } from '../ai';
import { getEdgeKey } from '../board';
import { applyGameAction, createInitialState } from '../engine';
import { getProceduralMission } from '../missions';
import { computeAllEnemyThreats } from '../pathfinding';
import { createRngStream } from '../rng';
import {
  SALVAGER_AI_PROFILES,
  chooseReaction,
  chooseSalvagerAction,
  getObjectiveRunnerId,
  playSalvagerTurn,
  playSporedPhase,
  type SalvagerAiPolicy,
} from '../salvagerAi';
import type { GameAction, GameState, MissionDef } from '../types';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

const prudent = SALVAGER_AI_PROFILES.prudent;
const offensif = SALVAGER_AI_PROFILES.offensif;

function start(mission: MissionDef, seed: number): GameState {
  return applyGameAction(createInitialState(0, mission), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission,
    timerEnabled: false,
    seed,
  }).state;
}

/** Phase Verdure jouée par `runAiTurnToCompletion`, dés tirés de `state.rngState` (déterministe). */
function runVerdure(state: GameState): GameState {
  const stream = createRngStream(state.rngState);
  const res = runAiTurnToCompletion(state, { rng: stream.next });
  return { ...res.state, rngState: stream.getState(), fx: [] };
}

interface GameRecord {
  state: GameState;
  turns: number;
  actions: GameAction[];
  refusals: string[];
  forcedEnds: number;
  maxActionsInTurn: number;
}

/** Partie complète : IA des Ferrailleurs contre IA de la Verdure. */
function playGame(
  mission: MissionDef,
  seed: number,
  policy: SalvagerAiPolicy,
  opts: { reactions?: boolean; maxTurns?: number } = {},
): GameRecord {
  let state = start(mission, seed);
  const record: GameRecord = {
    state,
    turns: 0,
    actions: [],
    refusals: [],
    forcedEnds: 0,
    maxActionsInTurn: 0,
  };
  while (state.phase !== 'GAMEOVER' && record.turns < (opts.maxTurns ?? 30)) {
    const turn = playSalvagerTurn(state, policy);
    record.actions.push(...turn.actions);
    record.refusals.push(...turn.refusals);
    record.maxActionsInTurn = Math.max(record.maxActionsInTurn, turn.actions.length);
    if (turn.forcedEnd) record.forcedEnds++;
    state = turn.state;
    if (state.phase === 'GAMEOVER') break;
    if (opts.reactions) {
      const verdure = playSporedPhase(state, policy);
      record.refusals.push(...verdure.refusals);
      state = verdure.state;
    } else {
      state = runVerdure(state);
    }
    record.turns++;
  }
  record.state = state;
  return record;
}

const BATCH: MissionDef[] = [
  ...REFERENCE_MISSIONS,
  getProceduralMission(1),
  getProceduralMission(2),
  getProceduralMission(3),
  getProceduralMission(4),
];

describe('IA des Ferrailleurs — profils', () => {
  it('expose deux profils avec leurs poids', () => {
    expect(Object.keys(SALVAGER_AI_PROFILES).sort()).toEqual(['offensif', 'prudent']);
    for (const p of [prudent, offensif]) {
      expect(p.weights.kill).toBeGreaterThan(0);
      expect(p.weights.death).toBeGreaterThan(0);
    }
    expect(offensif.weights.death).toBeLessThan(prudent.weights.death);
    expect(offensif.cpReserve).toBeLessThanOrEqual(prudent.cpReserve);
  });
});

describe('IA des Ferrailleurs — parties complètes', () => {
  it("n'émet que des actions acceptées par le moteur et termine toujours son tour", () => {
    const games: GameRecord[] = [];
    for (const mission of BATCH) games.push(playGame(mission, 1, prudent, { reactions: true }));
    for (const mission of BATCH.slice(0, 4)) games.push(playGame(mission, 2, offensif));
    for (const g of games) {
      expect(g.refusals).toEqual([]);
      expect(g.forcedEnds).toBe(0);
      expect(g.maxActionsInTurn).toBeLessThan(120);
      expect(g.state.phase).toBe('GAMEOVER');
    }
  }, 60_000);

  it('est déterministe pour une même graine', () => {
    const mission = getProceduralMission(3);
    const a = playGame(mission, 7, prudent, { reactions: true, maxTurns: 6 });
    const b = playGame(mission, 7, prudent, { reactions: true, maxTurns: 6 });
    expect(b.actions).toEqual(a.actions);
    expect(b.state).toEqual(a.state);
  }, 30_000);

  it('gagne au moins une partie sur un lot de contrats faciles (contre runAiTurnToCompletion)', () => {
    const easy = [REFERENCE_MISSIONS[1], getProceduralMission(2), getProceduralMission(4)];
    let wins = 0;
    for (const mission of easy) {
      for (const seed of [1, 2]) {
        if (playGame(mission, seed, prudent).state.gameOver?.victory) wins++;
      }
    }
    expect(wins).toBeGreaterThanOrEqual(1);
  }, 60_000);
});

describe('IA des Ferrailleurs — prudence', () => {
  it('ne quitte pas sa position quand le contrat demande de tenir (aucune raison d’avancer)', () => {
    const g = playGame(REFERENCE_MISSIONS[3], 1, prudent, { maxTurns: 4 });
    expect(g.actions.filter((a) => a.type === 'MOVE_SALVAGER')).toEqual([]);
    expect(g.actions.some((a) => a.type === 'OVERWATCH')).toBe(true);
  }, 30_000);

  it('ne termine pas dans une case couverte sans garder de quoi se mettre en Alerte', () => {
    // Contrats sans limite de tours : aucune pression de délai ne justifie la prise de risque.
    // Le coureur d'un contrat à déplacement compte les PC de l'équipe dans sa réserve.
    let checked = 0;
    for (const mission of REFERENCE_MISSIONS.slice(0, 3)) {
      let state = start(mission, 3);
      for (let turn = 0; turn < 6 && state.phase !== 'GAMEOVER'; turn++) {
        let guard = 0;
        while (state.phase === 'SALVAGERS' && guard++ < 200) {
          const action = chooseSalvagerAction(state, prudent)!;
          const covered = computeAllEnemyThreats(state).sporedTiles;
          const before = state;
          state = applyGameAction(state, action).state;
          if (action.type !== 'MOVE_SALVAGER' || state.gameOver?.victory) continue;
          const mover = state.salvagers.find((u) => u.id === before.selectedSalvagerId)!;
          if (mover.alive && covered.has(`${mover.x},${mover.y}`)) {
            checked++;
            const runner = getObjectiveRunnerId(before) === mover.id;
            expect(mover.ap + (runner ? state.cp : 0)).toBeGreaterThanOrEqual(
              prudent.stanceApReserve,
            );
          }
        }
        if (state.phase === 'SPORED') state = runVerdure(state);
      }
    }
    expect(checked).toBeGreaterThan(0);
  }, 30_000);
});

describe('IA des Ferrailleurs — contrats à déplacement', () => {
  /** Contrat III (Boîte Noire) sans ennemi, Chef Lask seul en (5,6) tourné vers l'est. */
  function boxRun(extra: Partial<GameState> = {}): GameState {
    const base = start(REFERENCE_MISSIONS[2], 11);
    return {
      ...base,
      cpRerollAvailable: false,
      blips: [],
      blipReserve: [],
      spored: [],
      salvagers: base.salvagers.map((m) =>
        m.code === 'L' ? { ...m, x: 5, y: 6, dir: 1 as const } : { ...m, alive: false },
      ),
      ...extra,
    };
  }

  it('le coureur dépense les PC de l’équipe pour avancer vers la Boîte Noire', () => {
    const state = boxRun({ cp: 3 });
    const lask = state.salvagers.find((m) => m.code === 'L')!;
    expect(getObjectiveRunnerId(state)).toBe(lask.id);
    const t = playSalvagerTurn(state, prudent);
    expect(t.refusals).toEqual([]);
    expect(t.actions.filter((a) => a.type === 'SPEND_CP')).toHaveLength(3);
    const after = t.state.salvagers.find((m) => m.id === lask.id)!;
    // 4 PA + 3 PC : un sas ouvert et six pas dans la coursive.
    expect(after.x).toBeGreaterThanOrEqual(10);
  });

  it('passe la Boîte Noire à l’équipier posté devant, plus près de l’extraction', () => {
    const base = boxRun({ cp: 0, blackBoxPos: null });
    const lask = base.salvagers.find((m) => m.code === 'L')!;
    const zora = base.salvagers.find((m) => m.code === 'Z')!;
    let state: GameState = {
      ...base,
      selectedSalvagerId: lask.id,
      salvagers: base.salvagers.map((m) =>
        m.id === lask.id
          ? { ...m, dir: 3 as const, hasBlackBox: true }
          : m.id === zora.id
            ? { ...m, alive: true, x: 4, y: 6, dir: 3 as const }
            : m,
      ),
    };
    expect(chooseSalvagerAction(state, prudent)).toEqual({ type: 'GIVE_ITEM' });
    state = applyGameAction(state, { type: 'GIVE_ITEM' }).state;
    expect(state.salvagers.find((m) => m.id === zora.id)!.hasBlackBox).toBe(true);
    // Le nouveau porteur, pas encore activé, repart aussitôt vers l'extraction.
    const t = playSalvagerTurn(state, prudent);
    expect(t.refusals).toEqual([]);
    expect(t.state.gameOver?.victory).toBe(true);
  });

  it('remporte le contrat en passant la boîte à un équipier déjà dans l’extraction', () => {
    const base = boxRun({ cp: 0, blackBoxPos: null });
    const lask = base.salvagers.find((m) => m.code === 'L')!;
    const zora = base.salvagers.find((m) => m.code === 'Z')!;
    const door = getEdgeKey(2, 6, 3, 6);
    const state: GameState = {
      ...base,
      doors: { ...base.doors, [door]: { ...base.doors[door], open: true } },
      selectedSalvagerId: lask.id,
      // Lask (1 PA) fait face à Zora ; les deux cases d'extraction en diagonale sont occupées.
      salvagers: base.salvagers.map((m) => {
        const done = { alive: true, activation: 'DONE' as const, ap: 0 };
        if (m.id === lask.id)
          return { ...m, x: 3, y: 6, dir: 3 as const, hasBlackBox: true, ap: 1 };
        if (m.id === zora.id) return { ...m, ...done, x: 2, y: 6 };
        if (m.code === 'G') return { ...m, ...done, x: 2, y: 5 };
        if (m.code === 'D') return { ...m, ...done, x: 2, y: 7 };
        return m;
      }),
    };
    const t = playSalvagerTurn(state, prudent);
    expect(t.refusals).toEqual([]);
    expect(t.actions).toContainEqual({ type: 'GIVE_ITEM' });
    expect(t.state.gameOver?.victory).toBe(true);
  });
});

describe('IA des Ferrailleurs — décisions ponctuelles', () => {
  /** Chef Lask face au sas ouvert, Zora en retrait, les autres hors de la carte de test. */
  function duel(): GameState {
    const base = start(REFERENCE_MISSIONS[0], 42);
    const d1 = getEdgeKey(4, 8, 5, 8);
    return {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
    };
  }

  it('embrase une section chargée au Chalumeau (visée puis tir)', () => {
    const base = start(REFERENCE_MISSIONS[0], 5);
    const d = getEdgeKey(7, 8, 8, 8);
    let state: GameState = {
      ...base,
      cp: 0,
      cpRerollAvailable: false,
      doors: { ...base.doors, [d]: { ...base.doors[d], open: true } },
      blips: [],
      spored: [
        { id: 's1', x: 9, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
        { id: 's2', x: 10, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
      ],
      salvagers: base.salvagers.map((m) =>
        m.code === 'Z' ? { ...m, x: 6, y: 8, dir: 1 as const } : { ...m, alive: false },
      ),
      selectedSalvagerId: base.salvagers.find((m) => m.code === 'Z')!.id,
    };
    const ammo = state.salvagers.find((m) => m.code === 'Z')!.ammo;
    const first = chooseSalvagerAction(state, prudent)!;
    expect(first.type).toBe('SHOOT_BUTTON');
    state = applyGameAction(state, first).state;
    expect(state.targetMode).toBe('TORCH');
    const click = chooseSalvagerAction(state, prudent)!;
    expect(click.type).toBe('CANVAS_CLICK');
    const res = applyGameAction(state, click);
    expect(res.state.targetMode).toBeNull();
    expect(res.state.salvagers.find((m) => m.code === 'Z')!.ammo).toBe(ammo - 1);
  });

  it('tire sur un Sporulé au contact plutôt que de finir son tour', () => {
    const base = duel();
    // Seul le Chef de tête reste en jeu : les autres verraient l'ennemi à travers lui.
    const state: GameState = {
      ...base,
      cpRerollAvailable: false,
      salvagers: base.salvagers.map((m) => (m.code === 'L' ? m : { ...m, alive: false })),
      spored: [{ id: 's_adj', x: 5, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    const action = chooseSalvagerAction(state, prudent)!;
    expect(['SHOOT_BUTTON', 'MELEE_BUTTON']).toContain(action.type);
    const res = applyGameAction(state, action);
    expect(res.state).not.toBe(state);
  });

  it('place automatiquement les hôtes révélés et valide les tireurs en Alerte', () => {
    const base = duel();
    const placing: GameState = {
      ...base,
      placement: {
        origin: { x: 6, y: 8 },
        remaining: 1,
        canAct: false,
        dir: 3,
        candidates: [{ x: 7, y: 8 }],
      },
    };
    expect(chooseReaction(placing, prudent)).toEqual({ type: 'AUTO_PLACE_SPORED' });
    expect(chooseSalvagerAction(placing, prudent)).toEqual({ type: 'AUTO_PLACE_SPORED' });

    const verdure = initAiTurn(base);
    const overwatch: GameState = {
      ...verdure,
      reaction: {
        sporedId: 'x',
        stage: 'OVERWATCH',
        overwatchIds: ['m1', 'm3'],
        selectedIds: ['m1', 'm3'],
      },
    };
    expect(chooseReaction(overwatch, prudent)).toEqual({ type: 'REACTION_CONFIRM_SHOOTERS' });
    expect(chooseReaction(base, prudent)).toBeNull();
  });

  it('dépense un PC en réaction pour tirer sur un Sporulé qui menace, sinon passe', () => {
    const base = duel();
    const verdure = initAiTurn({
      ...base,
      spored: [{ id: 's_adj', x: 5, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    });
    const window: GameState = {
      ...verdure,
      cp: 3,
      reaction: { sporedId: 's_adj', stage: 'CP', overwatchIds: [], selectedIds: [] },
    };
    let state = window;
    let action = chooseReaction(state, prudent)!;
    if (action.type === 'SELECT_SALVAGER') {
      state = applyGameAction(state, action).state;
      action = chooseReaction(state, prudent)!;
    }
    expect(['SHOOT_BUTTON', 'CANVAS_CLICK', 'MELEE_BUTTON']).toContain(action.type);
    const res = applyGameAction(state, action);
    expect(res.toast === null || res.state !== state).toBe(true);
    expect(res.state.cp).toBe(2);

    expect(chooseReaction({ ...window, cp: 0 }, prudent)).toEqual({ type: 'REACTION_PASS' });
  });
});
