import { describe, expect, it } from 'vitest';
import { canSalvagerAct, checkSalvagerAction } from '../actions';
import { initAiTurn, runAiTurnToCompletion, stepAiTurn } from '../ai';
import { computeSections, getEdgeKey, getSectionTiles } from '../board';
import { fireRiveterAt } from '../combat';
import {
  buildD100TargetPreview,
  createInitialSporedD100State,
  getD100MeleeDefenseChance,
} from '../d100';
import { createInitialState, dispatchGameAction, startMission } from '../engine';
import { getSalvagerMoveOptions, hasLineOfSight } from '../pathfinding';
import { RULES } from '../rules';
import type { GameAction, GameState, MissionDef } from '../types';
import { enemyCompositionOf, MOTHER_ENEMY_PRESET_ID } from '../enemyProfile';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

function makeRng(rolls: number[]): () => number {
  let idx = 0;
  return () => {
    const face = rolls[idx] ?? 3;
    idx++;
    return (face - 0.5) / 6;
  };
}

function started(index = 0, mission?: MissionDef): GameState {
  const m = mission ?? REFERENCE_MISSIONS[index];
  return startMission(createInitialState(index, m), index, true, { rng: () => 0.5 }, m).state;
}

function act(state: GameState, action: GameAction, rolls: number[] = []): GameState {
  return dispatchGameAction(state, action, { rng: makeRng(rolls) }).state;
}

/** Contrat I, sas du couloir de déploiement et de la salle ouverts. */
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
  it("accorde autant de PC que de membres vivants de l'escouade +1, sans modale ni relance", () => {
    const s = started(0);
    expect(s.commandPhase).toBe(false);
    const alive = s.salvagers.filter((m) => m.alive).length;
    const bonus = s.mission.balance?.cpBonus ?? 0;
    expect(s.cp).toBe(alive + 1 + bonus);
    expect(s.cpRerollAvailable).toBe(false);
    expect(dispatchGameAction(s, { type: 'REROLL_CP' }).toast).toBeTruthy();
  });

  it("sans Chef d'équipe en vie, pas de retirage ; toute action ferme la fenêtre de retirage", () => {
    const s = started(0);
    const noForeman: GameState = {
      ...s,
      cpRerollAvailable: false,
      salvagers: s.salvagers.map((m) => (m.role === 'FOREMAN' ? { ...m, alive: false } : m)),
    };
    expect(dispatchGameAction(noForeman, { type: 'REROLL_CP' }).toast).toContain('Chef');
    const moved = act({ ...s, selectedSalvagerId: 'm1' }, { type: 'TURN_SALVAGER', deltaDir: 1 });
    expect(moved.cpRerollAvailable).toBe(false);
  });
});

describe('Activation séquentielle des Ferrailleurs', () => {
  it("agir avec un autre Ferrailleur clôt l'activation précédente (PA perdus), un PC réactive", () => {
    let s = { ...openMission1(), selectedSalvagerId: 'm1' };
    // 1er quart de tour gratuit (0 PA), 2e quart de tour payant (1 PA)
    s = act(s, { type: 'TURN_SALVAGER', deltaDir: 1 });
    expect(s.salvagers[0].activation).toBe('ACTIVE');
    expect(s.salvagers[0].ap).toBe(4);
    s = act(s, { type: 'TURN_SALVAGER', deltaDir: 1 });
    expect(s.salvagers[0].ap).toBe(3);

    s = act({ ...s, selectedSalvagerId: 'm2' }, { type: 'TURN_SALVAGER', deltaDir: 1 });
    expect(s.salvagers[0].activation).toBe('DONE');
    expect(s.salvagers[0].ap).toBe(0);
    expect(s.salvagers[1].activation).toBe('ACTIVE');
    expect(s.salvagers[1].ap).toBe(4);
    s = act(s, { type: 'TURN_SALVAGER', deltaDir: 1 });
    expect(s.salvagers[1].ap).toBe(3);

    // Réactivation de Lask (activation DONE : le quart de tour gratuit ne s'applique plus)
    s = act({ ...s, selectedSalvagerId: 'm1' }, { type: 'SPEND_CP' });
    expect(s.salvagers[0].ap).toBe(1);
    s = act(s, { type: 'TURN_SALVAGER', deltaDir: -1 });
    expect(s.salvagers[0].ap).toBe(0);
    expect(s.salvagers[1].activation).toBe('ACTIVE');
    expect(s.salvagers[1].ap).toBe(3);
  });

  it("toute autre action fait perdre l'Alerte et la Garde", () => {
    let s = { ...openMission1(), selectedSalvagerId: 'm1' };
    s = act(s, { type: 'OVERWATCH' });
    expect(s.salvagers[0].overwatch).toBe(true);
    s = act(
      { ...s, salvagers: s.salvagers.map((m, i) => (i === 0 ? { ...m, ap: 4 } : m)) },
      { type: 'TURN_SALVAGER', deltaDir: 1 },
    );
    expect(s.salvagers[0].overwatch).toBe(false);
  });

  it('recule vers les 3 cases arrière pour 2 PA', () => {
    const s = openMission1();
    const lask = { ...s.salvagers[0], x: 6, y: 8, dir: 1 as const };
    const room: GameState = { ...s, salvagers: s.salvagers.map((m, i) => (i === 0 ? lask : m)) };
    const back = getSalvagerMoveOptions(room, lask).filter((o) => o.type.startsWith('BACK'));
    expect(back.map((o) => [o.type, o.x, o.y, o.cost])).toEqual([
      ['BACK', 5, 8, 2],
      ['BACK_L', 5, 7, 2],
      ['BACK_R', 5, 9, 2],
    ]);
  });
});

describe('Fenêtre de réaction pendant le tour Sporulé', () => {
  function reactionState(): GameState {
    const s = openMission1();
    return {
      ...s,
      commandPhase: false,
      cp: 3,
      entryPoints: [],
      blips: [],
      salvagers: s.salvagers.map((m, i) =>
        i === 0
          ? { ...m, x: 5, y: 8, dir: 1 }
          : i === 4
            ? { ...m, x: 5, y: 7, dir: 1 }
            : { ...m, alive: false },
      ),
      spored: [{ id: 's1', x: 12, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
  }

  it("s'ouvre quand un Sporulé agit en vue : une action à PC, n'importe quel Ferrailleur", () => {
    let s = initAiTurn(reactionState());
    for (let i = 0; i < 10 && !s.reaction; i++) s = stepAiTurn(s, { rng: () => 0.5 }).state;
    expect(s.reaction?.stage).toBe('CP');
    expect(canSalvagerAct(s)).toBe(true);
    // L'IA est en pause tant que le joueur n'a pas répondu.
    expect(stepAiTurn(s, { rng: () => 0.5 }).state).toBe(s);

    // Lask tire en réaction : payé en PC, puis la fenêtre se ferme.
    const shot = act({ ...s, selectedSalvagerId: 'm1' }, { type: 'FIRE_BUTTON' }, [1, 2]);
    expect(shot.cp).toBe(2);
    expect(shot.salvagers[0].ap).toBe(s.salvagers[0].ap);
    expect(shot.reaction).toBeNull();
    expect(canSalvagerAct(shot)).toBe(false);
  });

  it('résout automatiquement les tirs d’Alerte de tous les tireurs éligibles sans sélection manuelle (et exclut ceux sans LdV)', () => {
    const base = reactionState();
    // 3 Ferrailleurs en Alerte :
    // - m1 en (6,8) face Est (plus proche, LdV vers (9,8))
    // - m3 en (5,7) face Est (plus loin, LdV dégagée vers (9,8))
    // - m2 en (5,9) face Ouest (armé d'un Rivetier, pas de LdV vers (9,8))
    const armed: GameState = {
      ...base,
      cp: 0,
      reactionsEnabled: true,
      salvagers: base.salvagers.map((m) => {
        if (m.id === 'm1') return { ...m, x: 6, y: 8, dir: 1, alive: true, overwatch: true };
        if (m.id === 'm3') return { ...m, x: 5, y: 7, dir: 1, alive: true, overwatch: true };
        if (m.id === 'm2')
          return { ...m, x: 5, y: 9, dir: 3, ranged: 'HEAVY_RIVETER', alive: true, overwatch: true };
        return { ...m, alive: false };
      }),
      spored: [{ ...base.spored[0], x: 9, y: 8, dir: 3 }],
    };
    const ai = initAiTurn(armed);
    let s: GameState = {
      ...ai,
      ai: { ...ai.ai!, stage: 'SPORED', sporedQueue: ['s1'] },
    };

    // Le Sporulé agit (avance en (8,8)) : aucune fenêtre OVERWATCH ne doit s'ouvrir.
    s = stepAiTurn(s, { rng: () => 0.9 }).state;
    expect(s.reaction).toBeNull();
    // Ordre déterministe : m1 (plus proche) puis m3 (plus loin) ; m2 sans LdV absent.
    expect(s.ai?.overwatchQueue).toEqual(['m1', 'm3']);

    // 1er tir : m1 manque (0.9), pas de consommation de PA/PC.
    const shot1 = stepAiTurn(s, { rng: () => 0.9 }).state;
    expect(shot1.reaction).toBeNull();
    expect(shot1.cp).toBe(0);
    expect(shot1.logs[0].msg).toContain(shot1.salvagers.find((u) => u.id === 'm1')!.name);

    // 2e tir : m3 manque (0.9), m2 ne tire jamais.
    const shot2 = stepAiTurn(shot1, { rng: () => 0.9 }).state;
    expect(shot2.reaction).toBeNull();
    expect(shot2.logs[0].msg).toContain(shot2.salvagers.find((u) => u.id === 'm3')!.name);
    expect(shot2.ai?.overwatchQueue).toEqual([]);
    const m2Name = shot2.salvagers.find((u) => u.id === 'm2')!.name;
    expect(shot2.logs.some((l) => l.msg.includes(m2Name))).toBe(false);
  });

  it('sans réactions activées, le tour se joue sans pause', () => {
    const s = { ...reactionState(), reactionsEnabled: false };
    const res = runAiTurnToCompletion(s, { rng: () => 0.5 });
    expect(res.state.phase).toBe('SALVAGERS');
  });

  it('propose immédiatement un désenrayement en PC lors d’un enrayage en Alerte, conserve l’Alerte et ne boucle pas', () => {
    const base = reactionState();
    const armed: GameState = {
      ...base,
      cp: 2,
      cpSpent: 0,
      reactionsEnabled: true,
      salvagers: base.salvagers.map((m) =>
        m.id === 'm1'
          ? { ...m, x: 5, y: 8, dir: 1, alive: true, overwatch: true, jammed: false }
          : { ...m, alive: false },
      ),
      spored: [{ ...base.spored[0], x: 9, y: 8, dir: 3 }],
    };
    const ai = initAiTurn(armed);
    const queued: GameState = {
      ...ai,
      ai: { ...ai.ai!, stage: 'SPORED', overwatchTargetId: 's1', overwatchQueue: ['m1'] },
    };

    // Échec critique (≥ 96) en Alerte : enraye le Rivetier de m1 et ouvre immédiatement la proposition UNJAM.
    const jammedState = stepAiTurn(queued, { rng: () => 0.97 }).state;
    expect(jammedState.salvagers.find((u) => u.id === 'm1')!.jammed).toBe(true);
    expect(jammedState.salvagers.find((u) => u.id === 'm1')!.overwatch).toBe(true);
    expect(jammedState.reaction?.stage).toBe('UNJAM');
    expect(jammedState.reaction?.unjamSalvagerId).toBe('m1');

    // (a) Acceptation : outil débloqué, 1 PC débité et tracé dans cpSpent, overwatch conservé, pas de boucle.
    const accepted = act(jammedState, { type: 'REACTION_UNJAM' });
    expect(accepted.reaction).toBeNull();
    expect(accepted.cp).toBe(1);
    expect(accepted.cpSpent).toBe(1);
    expect(accepted.salvagers.find((u) => u.id === 'm1')!.jammed).toBe(false);
    expect(accepted.salvagers.find((u) => u.id === 'm1')!.overwatch).toBe(true);

    // Refus : outil reste enrayé, PC intacts, overwatch conservé, fenêtre fermée sans boucle.
    const refused = act(jammedState, { type: 'REACTION_PASS' });
    expect(refused.reaction).toBeNull();
    expect(refused.cp).toBe(2);
    expect(refused.cpSpent).toBe(0);
    expect(refused.salvagers.find((u) => u.id === 'm1')!.jammed).toBe(true);
    expect(refused.salvagers.find((u) => u.id === 'm1')!.overwatch).toBe(true);

    // (b) PC insuffisants : aucune proposition, jeu non bloqué.
    const noCpQueued: GameState = { ...queued, cp: 0 };
    const noCpJammed = stepAiTurn(noCpQueued, { rng: () => 0.97 }).state;
    expect(noCpJammed.salvagers.find((u) => u.id === 'm1')!.jammed).toBe(true);
    expect(noCpJammed.reaction).toBeNull();
  });
});

describe('Armes et équipements', () => {
  it("l'Autocanon Rotatif : 10 tirs, une recharge de 4 PA, explosion sur double échec critique après recharge", () => {
    const s = openMission1();
    const gordo = s.salvagers.find((m) => m.code === 'G')!;
    expect(gordo.ranged).toBe('ROTARY_AUTOCANNON');
    expect(gordo.ammo).toBe(RULES.cannonAmmo);
    const placed: GameState = {
      ...s,
      commandPhase: false,
      selectedSalvagerId: gordo.id,
      salvagers: s.salvagers.map((m) =>
        m.id === gordo.id ? { ...m, x: 5, y: 8, dir: 1 } : m.id === 'm1' ? { ...m, x: 0, y: 8 } : m,
      ),
      spored: [
        {
          id: 's1',
          x: 9,
          y: 8,
          dir: 3,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          d100: createInitialSporedD100State({}),
        },
      ],
    };
    const hit = fireRiveterAt(placed, gordo.id, 's1', false, { rng: () => 0.01 });
    expect(hit.state.spored[0].alive).toBe(false);
    expect(hit.state.salvagers.find((m) => m.id === gordo.id)!.ammo).toBe(9);

    const empty: GameState = {
      ...placed,
      salvagers: placed.salvagers.map((m) => (m.id === gordo.id ? { ...m, ammo: 0 } : m)),
    };
    expect(
      checkSalvagerAction(
        empty,
        empty.salvagers.find((m) => m.id === gordo.id)!,
        'SHOOT',
      ).ok,
    ).toBe(false);
    const reloaded = act(empty, { type: 'RELOAD' });
    const g = reloaded.salvagers.find((m) => m.id === gordo.id)!;
    expect(g.ammo).toBe(RULES.cannonReloadAmmo);
    expect(g.reloaded).toBe(true);
    expect(g.ap).toBe(0);
    expect(
      dispatchGameAction(
        {
          ...reloaded,
          salvagers: reloaded.salvagers.map((m) => (m.id === gordo.id ? { ...m, ap: 4 } : m)),
        },
        { type: 'RELOAD' },
      ).toast,
    ).toContain('déjà');

    const boom = fireRiveterAt(reloaded, gordo.id, 's1', false, { rng: () => 0.99 });
    expect(boom.state.salvagers.find((m) => m.id === gordo.id)!.alive).toBe(false);
    expect(boom.sounds).toContain('EXPLOSION');
  });

  it('Doubles Cisailles et Bélier Pneumatique améliorent le corps-à-corps, sans arme de tir', () => {
    const s = started(1);
    const shearSalvager = s.salvagers.find((m) => m.melee === 'DUAL_SHEARS')!;
    const ramSalvager = s.salvagers.find((m) => m.melee === 'PNEUMATIC_RAM')!;
    const clawSalvager = { ...shearSalvager, melee: 'HYDRAULIC_CLAW' as const };
    const foe = {
      id: 's_test',
      x: 5,
      y: 8,
      dir: 3 as const,
      ap: 6,
      actedThisTurn: false,
      alive: true,
      d100: createInitialSporedD100State({}),
    };
    expect(shearSalvager.ranged).toBeNull();
    expect(
      buildD100TargetPreview(shearSalvager, foe, 'MELEE').preview.maxHpDamage,
    ).toBeGreaterThan(buildD100TargetPreview(clawSalvager, foe, 'MELEE').preview.maxHpDamage);
    expect(getD100MeleeDefenseChance(ramSalvager, false)).toBeGreaterThan(
      getD100MeleeDefenseChance(clawSalvager, false),
    );

    expect(checkSalvagerAction(s, shearSalvager, 'OVERWATCH').ok).toBe(false);
    expect(checkSalvagerAction(s, shearSalvager, 'SHOOT').ok).toBe(false);
  });

  it('enfonce un sas sur jet d100 ≤ 17 % (automatique à la Scie de Brèche) et transfère un objet', () => {
    const s = started(0);
    // Lask (Découpeur) face au sas fermé (4,8)|(5,8) : jet > 17 échoue, jet ≤ 17 réussit.
    const cutter = { ...s, commandPhase: false, selectedSalvagerId: 'm1' };
    const key = getEdgeKey(4, 8, 5, 8);
    expect(dispatchGameAction(cutter, { type: 'ATTACK_DOOR' }, { rng: () => 0.8 }).state.doors[key].open).toBe(false);
    const brokenDoor = dispatchGameAction(cutter, { type: 'ATTACK_DOOR' }, { rng: () => 0.05 }).state.doors[key];
    expect(brokenDoor.open && brokenDoor.destroyed).toBe(true);
    // Scie de Brèche (m3 configuré BREACH_SAW) : automatique, et un sas cisaillé ne se referme plus.
    const saw = {
      ...cutter,
      selectedSalvagerId: 'm3',
      salvagers: cutter.salvagers.map((m) =>
        m.id === 'm3'
          ? { ...m, x: 4, y: 8, melee: 'BREACH_SAW' as const }
          : m.id === 'm1'
            ? { ...m, x: 2, y: 8 }
            : m,
      ),
    };
    expect(saw.salvagers.find((m) => m.id === 'm3')!.melee).toBe('BREACH_SAW');
    const broken = act(saw, { type: 'ATTACK_DOOR' });
    expect(broken.doors[key].destroyed).toBe(true);
    expect(dispatchGameAction(broken, { type: 'TOGGLE_DOOR', doorKey: key }).toast).toContain(
      'cisaillé',
    );

    const box = started(2);
    const carrier = { ...box.salvagers[0], x: 2, y: 2, dir: 1 as const, hasBlackBox: true };
    const receiver = { ...box.salvagers[1], x: 3, y: 2 };
    const gave = act(
      {
        ...box,
        commandPhase: false,
        selectedSalvagerId: carrier.id,
        salvagers: box.salvagers.map((m) =>
          m.id === carrier.id ? carrier : m.id === receiver.id ? receiver : m,
        ),
      },
      { type: 'GIVE_ITEM' },
    );
    expect(gave.salvagers.find((m) => m.id === carrier.id)!.hasBlackBox).toBe(false);
    expect(gave.salvagers.find((m) => m.id === receiver.id)!.hasBlackBox).toBe(true);
  });
});

describe('Opérateur CEM : modules électromagnétiques', () => {
  it('Barrière CEM, Décharge CEM et Analyse Tactique, un seul module par tour', () => {
    const s = started(3); // Sas de Confinement : Opérateur CEM en N
    const cemOp = s.salvagers.find((m) => m.role === 'CEM_OP')!;
    expect(cemOp.cem).toBe(RULES.cemOpEnergy);
    const base: GameState = { ...s, commandPhase: false, cpSpent: 1, cp: s.cp - 1 };

    let barrier = act(base, { type: 'CEM_TARGET', mode: 'CEM_BARRIER' });
    expect(barrier.targetMode).toBe('CEM_BARRIER');
    barrier = act(barrier, { type: 'CANVAS_CLICK', x: 8, y: 2 });
    expect(barrier.barrierTiles['8,2']).toBe(true);
    expect(barrier.salvagers.find((m) => m.id === cemOp.id)!.cem).toBe(
      RULES.cemOpEnergy - RULES.cem.barrier,
    );
    expect(dispatchGameAction(barrier, { type: 'CEM_ANALYZE' }).toast).toContain('Un seul');

    const analyze = act(base, { type: 'CEM_ANALYZE' });
    expect(analyze.cp).toBe(base.cp + 1);

    const withSpored: GameState = {
      ...base,
      spored: [
        { id: 's1', x: cemOp.x + 2, y: cemOp.y, dir: 3, ap: 6, actedThisTurn: false, alive: true },
      ],
    };
    const surge = act(
      act(withSpored, { type: 'CEM_TARGET', mode: 'CEM_SURGE' }),
      { type: 'CANVAS_CLICK', x: cemOp.x + 2, y: cemOp.y },
      [2],
    );
    expect(surge.spored[0].alive).toBe(false);
    const mother = act(
      act(
        {
          ...withSpored,
          spored: [
            { ...withSpored.spored[0], composition: enemyCompositionOf(MOTHER_ENEMY_PRESET_ID) },
          ],
        },
        { type: 'CEM_TARGET', mode: 'CEM_SURGE' },
      ),
      { type: 'CANVAS_CLICK', x: cemOp.x + 2, y: cemOp.y },
      [6],
    );
    expect(mother.spored[0].alive).toBe(true);
  });
});

describe('Plateau : sections et échelles', () => {
  it('découpe la carte en salles, couloirs, intersections et coudes, bornés par les sas', () => {
    const s = started(0);
    expect(getSectionTiles(s, 6, 8)).toHaveLength(9); // salle 3×3
    expect(getSectionTiles(s, 15, 0)).toHaveLength(9); // Baie des Réacteurs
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
    const base = REFERENCE_MISSIONS[3];
    const mission: MissionDef = { ...base, ladders: [[8, 12, 8, 0]] };
    const s = started(3, mission);
    const m = { ...s.salvagers[0], x: 8, y: 12, dir: 2 as const };
    const state: GameState = { ...s, salvagers: s.salvagers.map((u, i) => (i === 0 ? m : u)) };
    const opt = getSalvagerMoveOptions(state, m).find((o) => o.type === 'LADDER');
    expect(opt).toEqual({ type: 'LADDER', x: 8, y: 0, cost: 1 });
    expect(hasLineOfSight(state, 8, 12, 0, 8, 0, 99)).toBe(true);
  });
});
