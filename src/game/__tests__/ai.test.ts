import { describe, expect, it } from 'vitest';
import {
  checkMarineRevealBlips,
  initAiTurn,
  isBlipSpotted,
  isEntryPointWatchedByMarine,
  isTileWatchedByMarine,
  runAiTurnToCompletion,
  stepAiTurn,
} from '../ai';
import { getEdgeKey, getStepDirection } from '../board';
import { createInitialState, marineFireButton, startMission } from '../engine';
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
  it('reveals a Blip into its hidden count of Genestealers when spotted by a Marine (column behind, closed door blocks)', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const state: GameState = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
      blips: [{ id: 'b10', x: 6, y: 8, count: 3, alive: true }],
    };

    // Le Blip fait face à Lorenzo (Ouest) : 1er Genestealer en (6,8), 2e derrière en (7,8),
    // le 3e serait en (8,8) mais la porte (7,8)|(8,8) est fermée : il ne peut pas apparaître.
    const res = checkMarineRevealBlips(state);
    expect(res.state.blips.find((b) => b.id === 'b10')!.alive).toBe(false);
    const alive = res.state.stealers.filter((s) => s.alive);
    expect(alive.map((s) => [s.x, s.y])).toEqual([
      [6, 8],
      [7, 8],
    ]);
    expect(res.state.logs.some((l) => l.msg.includes("n'ont pas pu apparaître"))).toBe(true);
    expect(res.sounds).toContain('SCREECH');

    // Porte ouverte : la colonne complète de 3 Genestealers peut apparaître.
    const d2 = getEdgeKey(7, 8, 8, 8);
    const open = checkMarineRevealBlips({
      ...state,
      doors: { ...state.doors, [d2]: { ...state.doors[d2], open: true } },
    });
    expect(open.state.stealers.filter((s) => s.alive).map((s) => [s.x, s.y])).toEqual([
      [6, 8],
      [7, 8],
      [8, 8],
    ]);
  });

  it('grants 6 PA (active same turn) on voluntary Blip revelation within 6 steps before moving', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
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
    const step1 = stepAiTurn(afterInit, { rng: () => 0.5 }); // REINFORCE
    const step2 = stepAiTurn(step1.state, { rng: () => 0.5 }); // VOLUNTARY reveal

    expect(step2.state.stealers).toHaveLength(1);
    expect(step2.state.stealers[0].ap).toBe(6);
    expect(step2.state.stealers[0].actedThisTurn).toBe(false);
  });

  it('forbids a Blip from stepping onto a Marine-visible tile: it lurks out of sight instead', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
    // Lorenzo (m1) en (4,8) face Est, portes (4,8)|(5,8) et (7,8)|(8,8) ouvertes.
    // Un Blip caché au détour du couloir en (15,6) descend en (15,7) (1 PA, toujours hors LdV),
    // mais (15,8) est visible par Lorenzo : le Blip ne peut pas y entrer. Il cherche la case
    // cachée la plus proche des Terminators — l'alcôve (11,7), via la porte (12,6)|(11,6) —
    // et y reste tapi sous forme de Blip (embuscade).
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
    expect(result.state.stealers).toHaveLength(0);
    expect(isBlipSpotted(result.state, blip)).toBe(false);
    expect([blip.x, blip.y]).toEqual([11, 7]);
    expect(result.state.turn).toBe(2);
  });

  it('does not spot a Blip in a Marine blind spot (flank or rear) and reveals hidden Blips when killing an obstructing Genestealer', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    // Lorenzo en (5,8) face Est (1) ; un Blip juste dans son dos en (4,8) ou sur son flanc en (5,7)
    // reste hors champ de vision (angle mort).
    const blindSpotState: GameState = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
      marines: base.marines.map((m, idx) =>
        idx === 0 ? { ...m, x: 5, y: 8, dir: 1 } : { ...m, alive: false },
      ),
      blips: [
        { id: 'b_back', x: 4, y: 8, count: 1, alive: true },
        { id: 'b_flank', x: 5, y: 7, count: 1, alive: true },
      ],
    };
    expect(isBlipSpotted(blindSpotState, blindSpotState.blips[0])).toBe(false);
    expect(isBlipSpotted(blindSpotState, blindSpotState.blips[1])).toBe(false);
    expect(checkMarineRevealBlips(blindSpotState).state.stealers).toHaveLength(0);

    // Un Genestealer en (6,8) masque la LdV de Lorenzo (5,8, Est) vers le Blip en (7,8) :
    // dès que Lorenzo l'abat au Fulgurant, le Blip en (7,8) est immédiatement révélé !
    // Le 2e Genestealer devrait apparaître derrière, en (8,8), mais la porte est fermée.
    const maskedState: GameState = {
      ...blindSpotState,
      stealers: [{ id: 's_mask', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
      blips: [{ id: 'b_behind', x: 7, y: 8, count: 2, alive: true }],
    };
    const fireRes = marineFireButton(maskedState, { rng: makeRng([6, 1]) });
    expect(fireRes.state.stealers.find((s) => s.id === 's_mask')!.alive).toBe(false);
    expect(fireRes.state.blips.find((b) => b.id === 'b_behind')!.alive).toBe(false);
    expect(fireRes.state.stealers.filter((s) => s.alive)).toHaveLength(1);
  });

  it('triggers Overwatch fire automatically when a Genestealer advances into line of sight', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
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
    const result = runAiTurnToCompletion(state, { rng: makeRng([6, 2, 3]) });
    expect(result.state.stealers[0].alive).toBe(false);
    expect(result.state.kills).toBe(1);
    expect(result.state.marines[0].alive).toBe(true);
    expect(result.sounds).toContain('BOLTER');
  });

  it('extinguishes fire tiles at end of Stealer turn and triggers Mission IV survival victory after turn 6', () => {
    const base = startMission(createInitialState(3), 3, true, { rng: () => 0.5 }).state;
    const turn6: GameState = {
      ...base,
      turn: 6,
      entryPoints: [],
      blips: [],
      stealers: [],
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

describe('Genestealer facing orientation on movement', () => {
  it('computes cardinal step direction and keeps fallback when stationary', () => {
    expect(getStepDirection(5, 5, 5, 4, 2)).toBe(0); // Nord
    expect(getStepDirection(5, 5, 6, 5, 2)).toBe(1); // Est
    expect(getStepDirection(5, 5, 5, 6, 0)).toBe(2); // Sud
    expect(getStepDirection(5, 5, 4, 5, 2)).toBe(3); // Ouest
    expect(getStepDirection(5, 5, 5, 5, 3)).toBe(3); // Immobile -> inchangé
  });

  it('updates stealer dir to East (1) when stepping East and to South (2) when stepping South', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
    // Couloir horizontal y=6 (x=11..19) et vertical x=15 (y=3..12) sur Mission I.
    // 1) Stealer en (11,6) -> Marine isolé en (19,6) : se déplace vers l'Est -> dir === 1
    const moveEastState: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      doors: {
        ...base.doors,
        [getEdgeKey(11, 6, 12, 6)]: { ...base.doors[getEdgeKey(11, 6, 12, 6)], open: true },
      },
      marines: base.marines.map((m, idx) =>
        idx === 0 ? { ...m, x: 19, y: 6, dir: 1 } : { ...m, alive: false },
      ),
      stealers: [{ id: 's_east', x: 11, y: 6, dir: 2, ap: 6, actedThisTurn: false, alive: true }],
    };

    const eastRes = runAiTurnToCompletion(moveEastState, { rng: () => 0.5 });
    const eastStealer = eastRes.state.stealers.find((s) => s.id === 's_east')!;
    expect(eastStealer.x).toBeGreaterThan(11);
    expect(eastStealer.y).toBe(6);
    expect(eastStealer.dir).toBe(1); // Est

    // 2) Stealer en (15,4) -> Marine isolé en (15,12) : se déplace vers le Sud -> dir === 2
    const moveSouthState: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      marines: base.marines.map((m, idx) =>
        idx === 0 ? { ...m, x: 15, y: 12, dir: 2 } : { ...m, alive: false },
      ),
      stealers: [{ id: 's_south', x: 15, y: 4, dir: 0, ap: 6, actedThisTurn: false, alive: true }],
    };

    const southRes = runAiTurnToCompletion(moveSouthState, { rng: () => 0.5 });
    const southStealer = southRes.state.stealers.find((s) => s.id === 's_south')!;
    expect(southStealer.x).toBe(15);
    expect(southStealer.y).toBeGreaterThan(4);
    expect(southStealer.dir).toBe(2); // Sud
  });

  it('keeps the direction of the final step after a multi-step corner turn and preserves dir across turns', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
    // Stealer en (12,6) -> Marine en (15,11) :
    // 3 pas vers l'Est (12->15, y=6) puis 3 pas vers le Sud (x=15, 6->9).
    // Après le 1er pas vers l'Est : dir=1 ; après les pas vers le Sud : dir=2 (dernier pas).
    const cornerState: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      doors: {
        ...base.doors,
        [getEdgeKey(11, 6, 12, 6)]: { ...base.doors[getEdgeKey(11, 6, 12, 6)], open: true },
      },
      marines: base.marines.map((m, idx) =>
        idx === 0 ? { ...m, x: 15, y: 11, dir: 2 } : { ...m, alive: false },
      ),
      stealers: [{ id: 's_turn', x: 12, y: 6, dir: 0, ap: 6, actedThisTurn: false, alive: true }],
    };

    const init = initAiTurn(cornerState);
    const afterReinforce = stepAiTurn(init, { rng: () => 0.5 }).state;
    // 1er pas : (12,6) -> (13,6) Est
    const afterStep1 = stepAiTurn(afterReinforce, { rng: () => 0.5 }).state;
    expect(afterStep1.stealers[0].x).toBe(13);
    expect(afterStep1.stealers[0].y).toBe(6);
    expect(afterStep1.stealers[0].dir).toBe(1);

    // Fin du tour : arrive en (15,9), dernier pas vers le Sud -> dir === 2
    const finished = runAiTurnToCompletion(afterStep1, { rng: () => 0.5 }).state;
    expect(finished.stealers[0].x).toBe(15);
    expect(finished.stealers[0].y).toBe(9);
    expect(finished.stealers[0].dir).toBe(2);
    expect(finished.phase).toBe('MARINES');

    // Début du tour suivant : conserve son orientation (2) tant qu'il n'a pas re-bougé
    const nextAiInit = initAiTurn(finished);
    expect(nextAiInit.stealers[0].dir).toBe(2);
  });

  it('preserves dir for an immobile or blocked stealer and uses default dir on blip reveal', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
    // Stealer bloqué par le feu sur toutes ses sorties : ne bouge pas, conserve dir === 3 (Ouest)
    const blockedState: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      fireTiles: { '15,4': true, '15,6': true },
      marines: base.marines.map((m, idx) =>
        idx === 0 ? { ...m, x: 15, y: 10, dir: 0 } : { ...m, alive: false },
      ),
      stealers: [
        { id: 's_immobile', x: 15, y: 5, dir: 3, ap: 6, actedThisTurn: false, alive: true },
      ],
    };

    const res = runAiTurnToCompletion(blockedState, { rng: () => 0.5 });
    const immobile = res.state.stealers.find((s) => s.id === 's_immobile')!;
    expect(immobile.x).toBe(15);
    expect(immobile.y).toBe(5);
    expect(immobile.dir).toBe(3);

    // Révélation d'un Blip sans déplacement : il fait face aux Terminators (Ouest = 3)
    const d1 = getEdgeKey(4, 8, 5, 8);
    const revealState: GameState = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
      blips: [{ id: 'b_rev', x: 6, y: 8, count: 2, alive: true }],
    };
    const revealed = checkMarineRevealBlips(revealState).state;
    expect(revealed.stealers.length).toBe(2);
    for (const s of revealed.stealers) {
      expect(s.dir).toBe(3);
    }
  });
});

describe('Genestealer entry point spawn line-of-sight blocking', () => {
  it('blocks blip spawn on any entry point in a Terminator line of sight', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
    // Sur Mission I : entrée (19,5) et entrée (19,9) reliées par le couloir vertical x=19 (y=5..9).
    // On place Lorenzo en (19,7) face Nord (dir=0) : il a l'entrée (19,5) en LdV, pas (19,9).
    const state: GameState = {
      ...base,
      blips: [],
      stealers: [],
      entryPoints: [
        { x: 19, y: 5 },
        { x: 19, y: 9 },
      ],
      marines: base.marines.map((m, idx) =>
        idx === 0 ? { ...m, x: 19, y: 7, dir: 0 } : { ...m, alive: false },
      ),
    };

    expect(isEntryPointWatchedByMarine(state, { x: 19, y: 5 })).toBe(true);
    expect(isEntryPointWatchedByMarine(state, { x: 19, y: 9 })).toBe(false);

    // Même avec turn=3 (desiredReinforce=2), seul le point non surveillé (19,9) peut spawn !
    const aiInit = initAiTurn({ ...state, turn: 3 });
    const reinforceRes = stepAiTurn(aiInit, { rng: () => 0.2 });
    expect(reinforceRes.state.blips).toHaveLength(1);
    expect(reinforceRes.state.blips[0].x).toBe(19);
    expect(reinforceRes.state.blips[0].y).toBe(9);
  });

  it('spawns zero blips when all unoccupied entry points are watched by Terminators', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
    // Marine 1 regarde (19,5) vers le Nord, Marine 2 regarde (19,9) vers le Sud
    const state: GameState = {
      ...base,
      turn: 3,
      blips: [],
      stealers: [],
      entryPoints: [
        { x: 19, y: 5 },
        { x: 19, y: 9 },
      ],
      marines: base.marines.map((m, idx) => {
        if (idx === 0) return { ...m, x: 19, y: 6, dir: 0 };
        if (idx === 1) return { ...m, x: 19, y: 8, dir: 2 };
        return { ...m, alive: false };
      }),
    };

    const aiInit = initAiTurn(state);
    const reinforceRes = stepAiTurn(aiInit, { rng: () => 0.5 });
    expect(reinforceRes.state.blips).toHaveLength(0);
    expect(reinforceRes.sounds).toHaveLength(0);
    expect(
      reinforceRes.state.logs.some((l) => l.msg.includes('verrouillées en ligne de vue')),
    ).toBe(true);
  });

  it('allows blip spawn when line of sight is blocked by a closed door, fire, intermediate unit, or dead marine', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;

    // 1) Feu entre Marine (19,7, dir=0) et entrée (19,5) -> LdV bloquée -> spawn autorisé
    const fireBlocked: GameState = {
      ...base,
      blips: [],
      stealers: [],
      fireTiles: { '19,6': true },
      entryPoints: [{ x: 19, y: 5 }],
      marines: base.marines.map((m, idx) =>
        idx === 0 ? { ...m, x: 19, y: 7, dir: 0 } : { ...m, alive: false },
      ),
    };
    expect(isEntryPointWatchedByMarine(fireBlocked, { x: 19, y: 5 })).toBe(false);
    const afterFire = stepAiTurn(initAiTurn(fireBlocked), { rng: () => 0.5 });
    expect(afterFire.state.blips).toHaveLength(1);
    expect(afterFire.state.blips[0]).toMatchObject({ x: 19, y: 5 });

    // 2) Porte fermée sur Mission II entre Marine (11,6, dir=1) et entrée (16,6) -> LdV bloquée -> spawn autorisé
    const m2Base = startMission(createInitialState(1), 1, true, { rng: () => 0.5 }).state;
    const doorBlocked: GameState = {
      ...m2Base,
      blips: [],
      stealers: [],
      entryPoints: [{ x: 16, y: 6 }],
      marines: m2Base.marines.map((m, idx) =>
        idx === 0 ? { ...m, x: 11, y: 6, dir: 1 } : { ...m, alive: false },
      ),
    };
    expect(isEntryPointWatchedByMarine(doorBlocked, { x: 16, y: 6 })).toBe(false);
    const afterDoor = stepAiTurn(initAiTurn(doorBlocked), { rng: () => 0.5 });
    expect(afterDoor.state.blips).toHaveLength(1);
    expect(afterDoor.state.blips[0]).toMatchObject({ x: 16, y: 6 });

    // 3) Marine mort devant l'entrée -> ne bloque plus le spawn
    const deadMarine: GameState = {
      ...base,
      blips: [],
      stealers: [],
      entryPoints: [{ x: 19, y: 5 }],
      marines: base.marines.map((m, idx) =>
        idx === 0 ? { ...m, x: 19, y: 7, dir: 0, alive: false } : { ...m, alive: false },
      ),
    };
    expect(isEntryPointWatchedByMarine(deadMarine, { x: 19, y: 5 })).toBe(false);
    const afterDead = stepAiTurn(initAiTurn(deadMarine), { rng: () => 0.5 });
    expect(afterDead.state.blips).toHaveLength(1);
  });
});

describe('Genestealer AI tactics', () => {
  it('spawns extra Genestealers in a column behind a moving Blip, facing its direction', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
    const state: GameState = {
      ...base,
      marines: base.marines.map((m, idx) =>
        idx === 0 ? { ...m, x: 19, y: 8, dir: 3 } : { ...m, alive: false },
      ),
      blips: [{ id: 'b_col', x: 13, y: 8, count: 3, alive: true, dir: 1 }],
    };
    const res = checkMarineRevealBlips(state);
    const alive = res.state.stealers.filter((s) => s.alive);
    expect(alive.map((s) => [s.x, s.y])).toEqual([
      [13, 8],
      [12, 8],
      [11, 8],
    ]);
    expect(alive.every((s) => s.dir === 1)).toBe(true);

    // Une figurine juste derrière : seul le premier Genestealer apparaît.
    const blocked = checkMarineRevealBlips({
      ...state,
      stealers: [{ id: 's_back', x: 12, y: 8, dir: 1, ap: 0, actedThisTurn: true, alive: true }],
    });
    expect(blocked.state.stealers.filter((s) => s.alive)).toHaveLength(2);
    expect(blocked.state.stealers.some((s) => s.x === 11)).toBe(false);
  });

  it('moves every Blip of a congested corridor (front ones first)', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const d2 = getEdgeKey(7, 8, 8, 8);
    // Lorenzo regarde vers l'Ouest : le couloir y=8 n'est pas surveillé.
    const state: GameState = {
      ...base,
      entryPoints: [],
      doors: {
        ...base.doors,
        [d1]: { ...base.doors[d1], open: true },
        [d2]: { ...base.doors[d2], open: true },
      },
      marines: base.marines.map((m) => ({ ...m, dir: 3 })),
      // Ordre volontairement inversé : le Blip de queue est activé en premier dans l'ancien code.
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

  it('goes around to strike a Terminator from the flank rather than from the front', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
    // Terminator en (15,8) face Est. Depuis (19,6) : 5 pas jusqu'au front (16,8)
    // ou 5 pas jusqu'au flanc nord (15,7) -> le Genestealer choisit le flanc (mise à mort).
    const state: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      marines: base.marines.map((m, idx) => {
        if (idx === 0) return { ...m, x: 15, y: 8, dir: 1 };
        if (idx === 1) return { ...m, x: 0, y: 8, dir: 3 };
        return { ...m, alive: false };
      }),
      stealers: [{ id: 's_flank', x: 19, y: 6, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    const result = runAiTurnToCompletion(state, { rng: () => 0.5 });
    const st = result.state.stealers.find((s) => s.id === 's_flank')!;
    expect([st.x, st.y]).toEqual([15, 7]);
    expect(result.state.marines[0].alive).toBe(false);
  });

  it('waits out of sight of an Overwatch lane, then charges once its patience runs out', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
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
      stealers: [{ id: 's_lurk', x: 15, y: 5, dir: 2, ap: 6, actedThisTurn: false, alive: true }],
    };
    const cautious = runAiTurnToCompletion(state, { rng: () => 0.5 }).state;
    const lurker = cautious.stealers.find((s) => s.id === 's_lurk')!;
    expect(lurker.alive).toBe(true);
    expect(isTileWatchedByMarine(cautious, lurker)).toBe(false);

    // Après 2 tours d'attente, il passe en mode assaut et s'engage dans le couloir.
    const impatient: GameState = {
      ...state,
      stealers: [{ ...state.stealers[0], x: lurker.x, y: lurker.y, idleTurns: 2 }],
    };
    const charge = runAiTurnToCompletion(impatient, { rng: () => 0.99 }).state;
    const charger = charge.stealers.find((s) => s.id === 's_lurk')!;
    expect(charger.alive ? charger.y : 8).toBe(8);
  });

  it('finishes the turn when several Blips have to wait (no endless re-queueing)', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: () => 0.5 }).state;
    const state: GameState = {
      ...base,
      entryPoints: [],
      fireTiles: { '15,3': true, '15,6': true },
      blips: [
        { id: 'b_w1', x: 15, y: 4, count: 1, alive: true },
        { id: 'b_w2', x: 15, y: 5, count: 1, alive: true },
      ],
    };
    const result = runAiTurnToCompletion(state, { rng: () => 0.5 });
    expect(result.state.phase).toBe('MARINES');
    expect(result.state.turn).toBe(2);
    expect(result.state.blips.every((b) => b.alive && (b.idleTurns ?? 0) === 1)).toBe(true);
  });
});
