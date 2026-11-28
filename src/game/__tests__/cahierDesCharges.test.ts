import { describe, expect, it } from 'vitest';
import { canMarineAct, checkMarineAction } from '../actions';
import { initAiTurn, runAiTurnToCompletion, stepAiTurn } from '../ai';
import { computeSections, getEdgeKey, getSectionTiles } from '../board';
import { fireBolterAt, getMeleeSurvivalChance, getMeleeWinChance } from '../combat';
import { createInitialState, dispatchGameAction, startMission } from '../engine';
import { getSquadTemplates, MISSIONS } from '../missions';
import { getMarineMoveOptions, hasLineOfSight } from '../pathfinding';
import { RULES } from '../rules';
import type { GameAction, GameState, MissionDef } from '../types';

function makeRng(rolls: number[]): () => number {
  let idx = 0;
  return () => {
    const face = rolls[idx] ?? 3;
    idx++;
    return (face - 0.5) / 6;
  };
}

function started(index = 0, mission?: MissionDef): GameState {
  return startMission(createInitialState(index), index, true, { rng: () => 0.5 }, mission).state;
}

function act(state: GameState, action: GameAction, rolls: number[] = []): GameState {
  return dispatchGameAction(state, action, { rng: makeRng(rolls) }).state;
}

/** Mission I, portes du couloir de déploiement et de la salle ouvertes. */
function openMission1(): GameState {
  const base = started(0);
  const d1 = getEdgeKey(4, 8, 5, 8);
  const d2 = getEdgeKey(7, 8, 8, 8);
  return {
    ...base,
    doors: {
      ...base.doors,
      [d1]: { ...base.doors[d1], open: true },
      [d2]: { ...base.doors[d2], open: true },
    },
  };
}

describe('Phase de Commandement', () => {
  it('tire les PC immédiatement sans modale bloquante, et le Sergent peut faire retirer une seule fois avant la 1re action', () => {
    const s = started(0);
    expect(s.commandPhase).toBe(false);
    expect(s.cpRerollAvailable).toBe(true);
    const rerolled = act(s, { type: 'REROLL_CP' }, [6]);
    expect(rerolled.cp).toBe(6);
    expect(rerolled.cpRerollAvailable).toBe(false);
    expect(dispatchGameAction(rerolled, { type: 'REROLL_CP' }).toast).toBeTruthy();
  });

  it('sans Sergent en vie, pas de retirage ; toute action ferme la fenêtre de retirage', () => {
    const s = started(0);
    const noSgt: GameState = {
      ...s,
      cpRerollAvailable: false,
      marines: s.marines.map((m) => (m.role === 'SERGEANT' ? { ...m, alive: false } : m)),
    };
    expect(dispatchGameAction(noSgt, { type: 'REROLL_CP' }).toast).toContain('Sergent');
    const moved = act({ ...s, selectedMarineId: 'm1' }, { type: 'TURN_MARINE', deltaDir: 1 });
    expect(moved.cpRerollAvailable).toBe(false);
  });
});

describe('Activation séquentielle des Terminators', () => {
  it("agir avec un autre Terminator clôt l'activation précédente (PA perdus), un PC réactive", () => {
    let s = { ...openMission1(), selectedMarineId: 'm1' };
    s = act(s, { type: 'TURN_MARINE', deltaDir: 1 });
    expect(s.marines[0].activation).toBe('ACTIVE');
    expect(s.marines[0].ap).toBe(3);

    s = act({ ...s, selectedMarineId: 'm2' }, { type: 'TURN_MARINE', deltaDir: 1 });
    expect(s.marines[0].activation).toBe('DONE');
    expect(s.marines[0].ap).toBe(0);
    expect(s.marines[1].activation).toBe('ACTIVE');

    // Réactivation de Lorenzo avec un PC, sans interrompre Zael.
    s = act({ ...s, selectedMarineId: 'm1' }, { type: 'SPEND_CP' });
    expect(s.marines[0].ap).toBe(1);
    s = act(s, { type: 'TURN_MARINE', deltaDir: -1 });
    expect(s.marines[0].ap).toBe(0);
    expect(s.marines[1].activation).toBe('ACTIVE');
    expect(s.marines[1].ap).toBe(3);
  });

  it("toute autre action fait perdre l'Alerte et la Garde", () => {
    let s = { ...openMission1(), selectedMarineId: 'm1' };
    s = act(s, { type: 'OVERWATCH' });
    expect(s.marines[0].overwatch).toBe(true);
    s = act({ ...s, marines: s.marines.map((m, i) => (i === 0 ? { ...m, ap: 4 } : m)) }, { type: 'TURN_MARINE', deltaDir: 1 });
    expect(s.marines[0].overwatch).toBe(false);
  });

  it('recule vers les 3 cases arrière pour 2 PA', () => {
    const s = openMission1();
    const lorenzo = { ...s.marines[0], x: 6, y: 8, dir: 1 as const };
    const room: GameState = { ...s, marines: s.marines.map((m, i) => (i === 0 ? lorenzo : m)) };
    const back = getMarineMoveOptions(room, lorenzo).filter((o) => o.type.startsWith('BACK'));
    expect(back.map((o) => [o.type, o.x, o.y, o.cost])).toEqual([
      ['BACK', 5, 8, 2],
      ['BACK_L', 5, 7, 2],
      ['BACK_R', 5, 9, 2],
    ]);
  });
});

describe('Fenêtre de réaction pendant le tour Genestealer', () => {
  function reactionState(): GameState {
    const s = openMission1();
    return {
      ...s,
      commandPhase: false,
      cp: 3,
      entryPoints: [],
      blips: [],
      marines: s.marines.map((m, i) =>
        i === 0 ? { ...m, x: 5, y: 8, dir: 1 } : i === 4 ? { ...m, x: 5, y: 7, dir: 1 } : { ...m, alive: false },
      ),
      stealers: [{ id: 's1', x: 12, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
  }

  it("s'ouvre quand un Genestealer agit en vue : une action à PC, n'importe quel Terminator", () => {
    let s = initAiTurn(reactionState());
    for (let i = 0; i < 10 && !s.reaction; i++) s = stepAiTurn(s, { rng: () => 0.5 }).state;
    expect(s.reaction?.stage).toBe('CP');
    expect(canMarineAct(s)).toBe(true);
    // L'IA est en pause tant que le joueur n'a pas répondu.
    expect(stepAiTurn(s, { rng: () => 0.5 }).state).toBe(s);

    // Lorenzo tire en réaction : payé en PC, puis la fenêtre se ferme.
    const shot = act({ ...s, selectedMarineId: 'm1' }, { type: 'FIRE_BUTTON' }, [1, 2]);
    expect(shot.cp).toBe(2);
    expect(shot.marines[0].ap).toBe(s.marines[0].ap);
    expect(shot.reaction).toBeNull();
    expect(canMarineAct(shot)).toBe(false);
  });

  it('laisse choisir les tireurs quand plusieurs Alertes voient la cible', () => {
    const base = reactionState();
    const armed: GameState = {
      ...base,
      cp: 1,
      marines: base.marines.map((m) => (m.alive ? { ...m, overwatch: true } : m)),
      stealers: [{ ...base.stealers[0], x: 9, y: 8 }],
    };
    const ai = initAiTurn(armed);
    let s: GameState = {
      ...ai,
      ai: { ...ai.ai!, stage: 'STEALERS', overwatchTargetId: 's1' },
      reaction: { stealerId: 's1', stage: 'CP', overwatchIds: [], selectedIds: [] },
    };
    // Le joueur renonce à dépenser un PC : choix des tireurs (Alertes croisées).
    s = act(s, { type: 'REACTION_PASS' });
    expect(s.reaction?.stage).toBe('OVERWATCH');
    expect(s.reaction?.overwatchIds).toEqual(['m1', 'm5']);
    s = act(s, { type: 'REACTION_TOGGLE_SHOOTER', marineId: 'm5' });
    expect(s.reaction?.selectedIds).toEqual(['m1']);
    s = act(s, { type: 'REACTION_CONFIRM_SHOOTERS' });
    expect(s.reaction).toBeNull();
    expect(s.ai?.overwatchQueue).toEqual(['m1']);
    // Seul Lorenzo tire : [1,2] manque, la cible reste en vie.
    const shot = stepAiTurn(s, { rng: makeRng([1, 2]) }).state;
    expect(shot.logs[0].msg).toContain(shot.marines[0].name);
  });

  it('sans réactions activées, le tour se joue sans pause', () => {
    const s = { ...reactionState(), reactionsEnabled: false };
    const res = runAiTurnToCompletion(s, { rng: () => 0.5 });
    expect(res.state.phase).toBe('MARINES');
  });
});

describe('Armes et équipements', () => {
  it("le Canon d'Assaut : 3D6 à 5+, 10 tirs, une recharge de 4 PA, explosion sur triple après recharge", () => {
    const s = openMission1();
    const goriel = s.marines.find((m) => m.code === 'G')!;
    expect(goriel.ranged).toBe('ASSAULT_CANNON');
    expect(goriel.ammo).toBe(RULES.cannonAmmo);
    const placed: GameState = {
      ...s,
      commandPhase: false,
      selectedMarineId: goriel.id,
      marines: s.marines.map((m) =>
        m.id === goriel.id ? { ...m, x: 5, y: 8, dir: 1 } : m.id === 'm1' ? { ...m, x: 0, y: 8 } : m,
      ),
      stealers: [{ id: 's1', x: 9, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    const hit = fireBolterAt(placed, goriel.id, 's1', false, { rng: makeRng([5, 1, 1]) });
    expect(hit.state.stealers[0].alive).toBe(false);
    expect(hit.state.marines.find((m) => m.id === goriel.id)!.ammo).toBe(9);

    const empty: GameState = {
      ...placed,
      marines: placed.marines.map((m) => (m.id === goriel.id ? { ...m, ammo: 0 } : m)),
    };
    expect(checkMarineAction(empty, empty.marines.find((m) => m.id === goriel.id)!, 'SHOOT').ok).toBe(false);
    const reloaded = act(empty, { type: 'RELOAD' });
    const g = reloaded.marines.find((m) => m.id === goriel.id)!;
    expect(g.ammo).toBe(RULES.cannonReloadAmmo);
    expect(g.reloaded).toBe(true);
    expect(g.ap).toBe(0);
    expect(dispatchGameAction({ ...reloaded, marines: reloaded.marines.map((m) => (m.id === goriel.id ? { ...m, ap: 4 } : m)) }, { type: 'RELOAD' }).toast).toContain('déjà');

    const boom = fireBolterAt(reloaded, goriel.id, 's1', false, { rng: makeRng([2, 2, 2]) });
    expect(boom.state.marines.find((m) => m.id === goriel.id)!.alive).toBe(false);
    expect(boom.sounds).toContain('EXPLOSION');
  });

  it('Griffes Éclair et Marteau Tonnerre améliorent le corps-à-corps, sans arme de tir', () => {
    const squad = getSquadTemplates(MISSIONS[1]);
    const claws = squad.find((t) => t.melee === 'LIGHTNING_CLAWS')!;
    const hammer = squad.find((t) => t.melee === 'THUNDER_HAMMER')!;
    expect(claws.ranged).toBeNull();
    const fist = { meleeBonus: 0, guard: false, melee: 'POWER_FIST' as const };
    expect(getMeleeWinChance({ ...claws, guard: false })).toBeGreaterThan(getMeleeWinChance(fist));
    expect(getMeleeSurvivalChance({ ...hammer, guard: false })).toBeGreaterThan(getMeleeSurvivalChance(fist));

    const s = started(1);
    const clawMarine = s.marines.find((m) => m.melee === 'LIGHTNING_CLAWS')!;
    expect(checkMarineAction(s, clawMarine, 'OVERWATCH').ok).toBe(false);
    expect(checkMarineAction(s, clawMarine, 'SHOOT').ok).toBe(false);
  });

  it('enfonce une porte sur un 6 (automatique au Poing Tronçonneur) et donne un objet', () => {
    const s = started(0);
    // Lorenzo (Épée) face à la porte fermée (4,8)|(5,8) : il faut un 6 naturel.
    const sword = { ...s, commandPhase: false, selectedMarineId: 'm1' };
    const key = getEdgeKey(4, 8, 5, 8);
    expect(act(sword, { type: 'ATTACK_DOOR' }, [5]).doors[key].open).toBe(false);
    const six = act(sword, { type: 'ATTACK_DOOR' }, [6]).doors[key];
    expect(six.open && six.destroyed).toBe(true);
    // Poing Tronçonneur (Deino) : automatique, et une porte détruite ne se referme plus.
    const fist = {
      ...sword,
      selectedMarineId: 'm4',
      marines: sword.marines.map((m) =>
        m.id === 'm4' ? { ...m, x: 4, y: 8 } : m.id === 'm1' ? { ...m, x: 1, y: 8 } : m,
      ),
    };
    expect(fist.marines.find((m) => m.id === 'm4')!.melee).toBe('CHAINFIST');
    const broken = act(fist, { type: 'ATTACK_DOOR' });
    expect(broken.doors[key].destroyed).toBe(true);
    expect(dispatchGameAction(broken, { type: 'TOGGLE_DOOR', doorKey: key }).toast).toContain('détruite');

    const cat = started(2);
    const carrier = { ...cat.marines[0], x: 2, y: 2, dir: 1 as const, hasCat: true };
    const receiver = { ...cat.marines[1], x: 3, y: 2 };
    const gave = act(
      {
        ...cat,
        commandPhase: false,
        selectedMarineId: carrier.id,
        marines: cat.marines.map((m) => (m.id === carrier.id ? carrier : m.id === receiver.id ? receiver : m)),
      },
      { type: 'GIVE_ITEM' },
    );
    expect(gave.marines.find((m) => m.id === carrier.id)!.hasCat).toBe(false);
    expect(gave.marines.find((m) => m.id === receiver.id)!.hasCat).toBe(true);
  });
});

describe("Archiviste : pouvoirs psychiques", () => {
  it('Barrière de Force, Tempête Psychique et Prescience, un seul pouvoir par tour', () => {
    const s = started(3); // Le Piège : Archiviste en N
    const lib = s.marines.find((m) => m.role === 'LIBRARIAN')!;
    expect(lib.psi).toBe(RULES.librarianPsi);
    const base: GameState = { ...s, commandPhase: false, cpSpent: 1, cp: s.cp - 1 };

    let barrier = act(base, { type: 'PSI_TARGET', mode: 'PSI_BARRIER' });
    expect(barrier.targetMode).toBe('PSI_BARRIER');
    barrier = act(barrier, { type: 'CANVAS_CLICK', x: 8, y: 2 });
    expect(barrier.barrierTiles['8,2']).toBe(true);
    expect(barrier.marines.find((m) => m.id === lib.id)!.psi).toBe(RULES.librarianPsi - RULES.psi.barrier);
    expect(dispatchGameAction(barrier, { type: 'PSI_PRESCIENCE' }).toast).toContain('Un seul');

    const presc = act(base, { type: 'PSI_PRESCIENCE' });
    expect(presc.cp).toBe(base.cp + 1);

    const withStealer: GameState = {
      ...base,
      stealers: [{ id: 's1', x: lib.x + 2, y: lib.y, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    const storm = act(act(withStealer, { type: 'PSI_TARGET', mode: 'PSI_STORM' }), { type: 'CANVAS_CLICK', x: lib.x + 2, y: lib.y }, [2]);
    expect(storm.stealers[0].alive).toBe(false);
    const alpha = act(
      act({ ...withStealer, stealers: [{ ...withStealer.stealers[0], broodlord: true }] }, { type: 'PSI_TARGET', mode: 'PSI_STORM' }),
      { type: 'CANVAS_CLICK', x: lib.x + 2, y: lib.y },
      [6],
    );
    expect(alpha.stealers[0].alive).toBe(true);
  });
});

describe('Plateau : sections et échelles', () => {
  it('découpe la carte en salles, couloirs, intersections et coudes, bornés par les portes', () => {
    const s = started(0);
    expect(getSectionTiles(s, 6, 8)).toHaveLength(9); // salle 3×3
    expect(getSectionTiles(s, 15, 0)).toHaveLength(9); // Salle de Contrôle
    expect(getSectionTiles(s, 11, 8)).toHaveLength(1); // intersection
    // Les sections couvrent tout le sol, et seulement le sol.
    const sections = computeSections(s.grid, s.doors);
    for (let y = 0; y < s.rows; y++) {
      for (let x = 0; x < s.cols; x++) {
        expect(sections[y][x] >= 0).toBe(s.grid[y][x] !== 0);
      }
    }
  });

  it('relie deux niveaux par une échelle : adjacentes, de face, franchissables pour 1 PA', () => {
    const base = MISSIONS[3];
    const mission: MissionDef = { ...base, ladders: [[8, 12, 8, 0]] };
    const s = started(3, mission);
    const m = { ...s.marines[0], x: 8, y: 12, dir: 2 as const };
    const state: GameState = { ...s, marines: s.marines.map((u, i) => (i === 0 ? m : u)) };
    const opt = getMarineMoveOptions(state, m).find((o) => o.type === 'LADDER');
    expect(opt).toEqual({ type: 'LADDER', x: 8, y: 0, cost: 1 });
    expect(hasLineOfSight(state, 8, 12, 0, 8, 0, 99)).toBe(true);
  });
});
