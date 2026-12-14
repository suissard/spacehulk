import { describe, expect, it } from 'vitest';
import { getActionCost } from '../actions';
import { getEdgeKey } from '../board';
import { selectSelectedMoveOptions } from '../derived';
import { fireRiveterAt, fireTorchAt, resolveCloseAssault } from '../combat';
import { createInitialSporedD100State, getD100MeleeDefenseChance } from '../d100';
import {
  applyGameAction,
  createInitialState,
  dispatchGameAction,
  salvagerMove,
  salvagerToggleDoor,
  startMission,
} from '../engine';
import {
  convertBlipToSpored,
  getPlacementCandidates,
  initAiTurn,
  resolveSporedFireStep,
  stepAiTurn,
} from '../ai';
import { computeSalvagerDistanceField, planSpored } from '../aiPlanning';
import type { GameState, Spored } from '../types';
import { RULES } from '../rules';
import { getHitPreview } from '../d100/resolver';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  D100_ENEMY_MELEE_WEAPONS,
  D100_LAUNCHERS,
} from '../d100/catalogs';
import { enemyCompositionOf, MOTHER_ENEMY_PRESET_ID } from '../enemyProfile';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

function makeRng(rolls: number[]): () => number {
  let idx = 0;
  return () => {
    const r = rolls[idx] ?? 10;
    idx++;
    return (r - 0.5) / 100;
  };
}

function makeSpored(id: string, x: number, y: number, extra: Partial<Spored> = {}): Spored {
  return {
    id,
    x,
    y,
    dir: 3,
    ap: 6,
    actedThisTurn: false,
    alive: true,
    ...extra,
    d100: extra.d100 ?? createInitialSporedD100State({ composition: extra.composition }),
  };
}

function makeOpenCorridorState(): GameState {
  const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
    rng: () => 0.5,
  }).state;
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

describe('combat resolution d100 (riveter, torch, close assault)', () => {
  it('resolves riveter shots and activates Sustained Fire on the same target', () => {
    const state: GameState = {
      ...makeOpenCorridorState(),
      spored: [makeSpored('s1', 9, 8)],
    };

    // 1er tir : [95, 95] -> manque, mais verrouille sustainedTarget = 's1'.
    const shot1 = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([95, 95]) });
    const lask1 = shot1.state.salvagers.find((m) => m.id === 'm1')!;
    expect(lask1.ap).toBe(4);
    expect(lask1.sustainedTarget).toBe('s1');
    expect(shot1.state.spored[0].alive).toBe(true);

    // 2e tir sur la même cible : critiques [2, 100, 2, 100] -> abat le Sporulé.
    const shot2 = fireRiveterAt(shot1.state, 'm1', 's1', false, { rng: () => 0.01 });
    expect(shot2.state.spored[0].alive).toBe(false);
    expect(shot2.state.kills).toBe(1);
    expect(shot2.sounds).toContain('RIVETER');
    expect(shot2.sounds).toContain('SCREECH');
  });

  it('jams the overwatch riveter on critical failure: can kill then jam while keeping Overwatch for repair', () => {
    const base = makeOpenCorridorState();
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) => (m.id === 'm1' ? { ...m, ap: 2, overwatch: true } : m)),
      spored: [
        makeSpored('s1', 9, 8, {
          d100: { ...createInitialSporedD100State({}), hp: 5 },
        }),
      ],
    };

    // 1er projectile touche/tue (roll 2, dmg 100), 2e projectile échec critique (roll 97) -> enrayage
    const res = fireRiveterAt(state, 'm1', 's1', true, { rng: makeRng([2, 100, 97]) });
    const lask = res.state.salvagers.find((m) => m.id === 'm1')!;
    expect(lask.ap).toBe(2);
    expect(lask.jammed).toBe(true);
    expect(lask.overwatch).toBe(true);
    expect(res.state.spored[0].alive).toBe(false);
    expect(res.sounds).toContain('JAM');

    const miss = fireRiveterAt(state, 'm1', 's1', true, { rng: makeRng([97, 97]) });
    expect(miss.state.spored[0].alive).toBe(true);
    expect(miss.state.salvagers.find((m) => m.id === 'm1')!.jammed).toBe(true);
  });

  it('burns the whole target section with the torch purger (allies included)', () => {
    const base = makeOpenCorridorState();
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) =>
        m.id === 'm2'
          ? { ...m, x: 4, y: 8, dir: 1, ap: 4, ammo: 6 }
          : m.id === 'm1'
            ? { ...m, x: 5, y: 9, dir: 1 }
            : m,
      ),
      spored: [makeSpored('s1', 6, 8), makeSpored('s2', 7, 7)],
      blips: [{ id: 'b99', x: 7, y: 9, count: 3, alive: true }],
    };

    // s1 touche/tue [2,100,50], s2 manque [98], b99 touche/détruit [2,100,50], m1 manque [98]
    const res = fireTorchAt(state, 'm2', 6, 8, {
      rng: makeRng([2, 100, 50, 98, 2, 100, 50, 98]),
    });
    const zora = res.state.salvagers.find((m) => m.id === 'm2')!;
    expect(res.toast).toBeNull();
    expect(zora.ap).toBe(4);
    expect(zora.ammo).toBe(5);
    expect(zora.weapon).toBe('Chalumeau Purgeur');
    expect(Object.keys(res.state.fireTiles)).toHaveLength(9);
    expect(res.state.fireTiles['5,7']).toBe(true);
    expect(res.state.fireTiles['4,8']).toBeUndefined();
    expect(res.state.spored.find((s) => s.id === 's1')!.alive).toBe(false);
    expect(res.state.spored.find((s) => s.id === 's2')!.alive).toBe(true);
    expect(res.state.blips.find((b) => b.id === 'b99')!.alive).toBe(false);
    expect(res.state.salvagers.find((m) => m.id === 'm1')!.alive).toBe(true);
    expect(res.state.kills).toBe(4);

    const own = fireTorchAt(
      {
        ...state,
        salvagers: state.salvagers.map((m) => (m.id === 'm2' ? { ...m, x: 5, y: 8 } : m)),
      },
      'm2',
      6,
      8,
    );
    expect(own.toast).toContain('section où se trouve');
  });

  it('enforces persistent Torch Purger hazards: d100 thermal hazard on entry, Mother immunity, no opening adjacent doors, and no blip placement in fire', () => {
    const base = makeOpenCorridorState();
    const doorKey = getEdgeKey(7, 8, 8, 8);

    // 1. Une porte fermée donnant sur une case en feu ne peut pas être ouverte
    const doorNextToFire: GameState = {
      ...base,
      doors: { ...base.doors, [doorKey]: { ...base.doors[doorKey], open: false } },
      fireTiles: { '8,8': true },
      salvagers: base.salvagers.map((m) =>
        m.id === 'm1' ? { ...m, x: 7, y: 8, dir: 1, ap: 4 } : m,
      ),
    };
    const deniedDoor = salvagerToggleDoor(doorNextToFire, doorKey);
    expect(deniedDoor.toast).toContain('section en feu');
    expect(deniedDoor.state.doors[doorKey].open).toBe(false);

    // 2. Un Ferrailleur entrant dans une case en feu peut esquiver (jet haut) ou succomber (critique bas)
    const salvagerBeforeFire: GameState = {
      ...base,
      fireTiles: { '6,8': true },
      salvagers: base.salvagers.map((m) =>
        m.id === 'm1' ? { ...m, x: 5, y: 8, dir: 1, ap: 4 } : m,
      ),
    };
    const survived = salvagerMove(salvagerBeforeFire, 'FWD', { rng: () => 0.99 });
    expect(survived.state.salvagers[0].alive).toBe(true);
    expect(survived.state.salvagers[0].x).toBe(6);

    const fragile = {
      ...salvagerBeforeFire,
      salvagers: salvagerBeforeFire.salvagers.map((m) =>
        m.id === 'm1' && m.d100 ? { ...m, d100: { ...m.d100, hp: 5 } } : m,
      ),
    };
    const burned = salvagerMove(fragile, 'FWD', { rng: () => 0.01 });
    expect(burned.state.salvagers[0].alive).toBe(false);

    // 3. Aucun Sporulé ne peut être placé dans une case en feu lors d'une conversion,
    //    et un Écho converti sur une case en feu est immédiatement détruit
    const originFire: GameState = {
      ...base,
      fireTiles: { '6,8': true, '7,8': true },
      blips: [{ id: 'b_fire', x: 6, y: 8, count: 3, alive: true }],
    };
    const candidates = getPlacementCandidates(originFire, { x: 5, y: 8 });
    expect(candidates.some((c) => c.x === 6 && c.y === 8)).toBe(false);

    const conv = convertBlipToSpored(originFire, 'b_fire', true, 'SALVAGER');
    expect(conv.state.blips[0].alive).toBe(false);
    expect(conv.state.spored.filter((s) => s.alive)).toHaveLength(0);
    expect(conv.state.kills).toBe(3);

    // 4. Une Mycète-Mère traverse le feu indemne, tandis qu'un Sporulé normal brûle
    const sporedTestState: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      fireTiles: { '6,8': true },
      salvagers: base.salvagers.map((m, idx) =>
        idx === 0 ? { ...m, x: 5, y: 8, dir: 1 } : { ...m, alive: false },
      ),
      spored: [makeSpored('s_norm', 7, 8)],
    };
    expect(computeSalvagerDistanceField(sporedTestState).cost[8 * base.cols + 7]).toBeLessThan(10);
    const aiInit = initAiTurn({
      ...sporedTestState,
      spored: [
        makeSpored('s_mother', 7, 8, {
          composition: enemyCompositionOf(MOTHER_ENEMY_PRESET_ID),
        }),
      ],
    });
    let cur = stepAiTurn(aiInit, { rng: () => 0.01 }).state;
    for (let i = 0; i < 6 && cur.phase === 'SPORED' && cur.spored[0].x !== 6; i++) {
      cur = stepAiTurn(cur, { rng: () => 0.01 }).state;
    }
    expect(cur.spored[0].x).toBe(6);
    expect(cur.spored[0].alive).toBe(true);

    // 5. Sporulé normal : évite une case en feu lorsqu'un contournement sûr existe,
    //    et s'il pénètre dans le feu : esquive (jet haut) ou meurt (jet bas)
    const dodgePlan = planSpored(
      {
        ...sporedTestState,
        salvagers: base.salvagers.map((m, idx) =>
          idx === 0 ? { ...m, x: 5, y: 8, dir: 3, guard: false } : { ...m, alive: false },
        ),
      },
      sporedTestState.spored[0],
      6,
      { field: computeSalvagerDistanceField(sporedTestState) },
    );
    expect(dodgePlan.kind).toBe('ATTACK');
    if (dodgePlan.kind === 'ATTACK') {
      expect(dodgePlan.node.fireSteps).toBe(0);
    }

    const survivedFire = resolveSporedFireStep(sporedTestState, 's_norm', 6, 8, () => 0.99);
    expect(survivedFire.killed).toBe(false);
    expect(survivedFire.state.spored[0].alive).toBe(true);

    const burnedFire = resolveSporedFireStep(sporedTestState, 's_norm', 6, 8, () => 0.01);
    expect(burnedFire.killed).toBe(true);
    expect(burnedFire.state.spored[0].alive).toBe(false);
    expect(burnedFire.state.kills).toBe(1);

    const m1 = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 5,
    }).state;
    expect(m1.salvagers[1].ammo).toBe(6);
  });

  it('a Salvager attacked from the flank survives and turns to face when not killed', () => {
    const base = makeOpenCorridorState();
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) =>
        m.id === 'm3' ? { ...m, x: 6, y: 8, dir: 1, guard: false } : m,
      ),
      spored: [makeSpored('s1', 5, 8, { dir: 1 })],
    };

    // Jet manqué (100) ou non fatal -> Gordo tient bon et pivote vers l'Ouest
    const held = resolveCloseAssault(state, 'm3', 's1', false, { rng: () => 0.99 });
    const gordo = held.state.salvagers.find((m) => m.id === 'm3')!;
    expect(gordo.alive).toBe(true);
    expect(gordo.dir).toBe(3);
    expect(held.state.spored[0].alive).toBe(true);

    // Ferrailleur affaibli touché par un critique -> le Sporulé l'emporte
    const weakState: GameState = {
      ...state,
      salvagers: state.salvagers.map((m) =>
        m.id === 'm3' && m.d100 ? { ...m, d100: { ...m.d100, hp: 5 } } : m,
      ),
    };
    const lost = resolveCloseAssault(weakState, 'm3', 's1', false, { rng: () => 0.01 });
    expect(lost.state.salvagers.find((m) => m.id === 'm3')!.alive).toBe(false);
  });

  it('Guard increases melee defense probability and persists after an enemy assault', () => {
    const base = makeOpenCorridorState();
    const lask = base.salvagers.find((m) => m.id === 'm1')!;
    expect(getD100MeleeDefenseChance(lask, true)).toBeGreaterThan(
      getD100MeleeDefenseChance(lask, false),
    );

    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) =>
        m.id === 'm1' ? { ...m, x: 6, y: 8, dir: 1, guard: true } : m,
      ),
      spored: [makeSpored('s1', 6, 7, { dir: 2 })],
    };

    const res = resolveCloseAssault(state, 'm1', 's1', false, { rng: () => 0.99 });
    const after = res.state.salvagers.find((m) => m.id === 'm1')!;
    expect(after.alive).toBe(true);
    expect(after.dir).toBe(0);
    expect(after.guard).toBe(true);
  });

  it('Mycelium Mother resists a single close assault and hits hard in return', () => {
    const base = makeOpenCorridorState();
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) => (m.id === 'm3' ? { ...m, x: 5, y: 8, dir: 1, ranged: 'HEAVY_RIVETER', melee: 'HYDRAULIC_CLAW' } : m)),
      spored: [
        makeSpored('s1', 6, 8, {
          composition: enemyCompositionOf(MOTHER_ENEMY_PRESET_ID),
        }),
      ],
    };
    const melee = resolveCloseAssault(state, 'm3', 's1', false, { rng: () => 0.01 });
    expect(melee.state.salvagers.find((m) => m.id === 'm3')!.alive).toBe(false);

    const one = fireRiveterAt(state, 'm3', 's1', false, { rng: () => 0.1 });
    expect(one.state.spored[0].alive).toBe(true);
  });

  it('leaves both fighters alive on a close assault when neither dies', () => {
    const base = makeOpenCorridorState();
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) =>
        m.id === 'm3' ? { ...m, x: 5, y: 8, dir: 1, guard: false, armor: 'MEDIUM' } : m,
      ),
      spored: [makeSpored('s1', 6, 8)],
    };

    const res = resolveCloseAssault(state, 'm3', 's1', true, { rng: () => 0.99 });
    expect(res.state.salvagers.find((m) => m.id === 'm3')!.alive).toBe(true);
    expect(res.state.spored[0].alive).toBe(true);
    expect(res.state.kills).toBe(0);
  });

  it('fires a yellow multi-bullet burst, sends missed shots past the Spored into walls with RICOCHET, and emits SCREECH on victory', () => {
    const state: GameState = {
      ...makeOpenCorridorState(),
      spored: [makeSpored('s1', 9, 8)],
    };

    const miss = fireRiveterAt(state, 'm1', 's1', false, { rng: () => 0.95 });
    const missFx = miss.state.fx.find((f) => f.kind === 'EFFECT' && f.effect.type === 'LASER');
    expect(missFx).toBeDefined();
    if (missFx && missFx.kind === 'EFFECT' && missFx.effect.type === 'LASER') {
      expect(missFx.effect.color).toBe('#fbbf24');
      expect(missFx.effect.hit).toBe(false);
      expect(missFx.effect.burst?.length).toBeGreaterThan(1);
      expect(missFx.effect.burst!.every((b) => b.ex > 10 && b.hitWall)).toBe(true);
    }
    expect(miss.sounds).toContain('RIVETER');
    expect(miss.sounds).toContain('RICOCHET');

    const hit = fireRiveterAt(state, 'm1', 's1', false, { rng: () => 0.01 });
    const hitFx = hit.state.fx.find((f) => f.kind === 'EFFECT' && f.effect.type === 'LASER');
    if (hitFx && hitFx.kind === 'EFFECT' && hitFx.effect.type === 'LASER') {
      expect(hitFx.effect.color).toBe('#fbbf24');
      expect(hitFx.effect.hit).toBe(true);
      expect(hitFx.effect.burst!.every((b) => b.hitTarget && !b.hitWall)).toBe(true);
    }
    expect(hit.sounds).toContain('RIVETER');
    expect(hit.sounds).not.toContain('RICOCHET');

    const torchWinState: GameState = {
      ...makeOpenCorridorState(),
      salvagers: state.salvagers.map((m) =>
        m.id === 'm2' ? { ...m, x: 15, y: 4, dir: 0, ap: 4, ammo: 6 } : m,
      ),
      doors: {
        ...state.doors,
        [getEdgeKey(15, 2, 15, 3)]: { ...state.doors[getEdgeKey(15, 2, 15, 3)], open: true },
      },
    };
    const purgeRes = fireTorchAt(torchWinState, 'm2', 15, 2, { rng: () => 0.01 });
    expect(purgeRes.state.phase).toBe('GAMEOVER');
    expect(purgeRes.state.gameOver?.victory).toBe(true);
    expect(purgeRes.sounds).toContain('SCREECH');
  });

  it('allows shooting at point-blank range in close combat as well as engaging melee even when jammed', () => {
    const base = makeOpenCorridorState();
    const adjacentState: GameState = {
      ...base,
      commandPhase: false,
      salvagers: base.salvagers.map((m) =>
        m.id === 'm1' ? { ...m, x: 5, y: 8, dir: 1, ap: 4 } : m,
      ),
      spored: [
        makeSpored('s_adj', 6, 8, {
          d100: { ...createInitialSporedD100State({}), hp: 10 },
        }),
      ],
    };

    const shotRes = dispatchGameAction(
      adjacentState,
      { type: 'SHOOT_BUTTON' },
      { rng: () => 0.01 },
    );
    expect(shotRes.sounds).toContain('RIVETER');
    expect(shotRes.state.spored[0].alive).toBe(false);
    expect(shotRes.state.salvagers[0].ap).toBe(3);

    const jammedState: GameState = {
      ...adjacentState,
      salvagers: adjacentState.salvagers.map((m) => (m.id === 'm1' ? { ...m, jammed: true } : m)),
    };
    const meleeRes = dispatchGameAction(
      jammedState,
      { type: 'MELEE_BUTTON' },
      { rng: () => 0.01 },
    );
    expect(meleeRes.sounds).toContain('MELEE');
    expect(meleeRes.state.spored[0].alive).toBe(false);
  });

  it('decouples cosmetic riveter tracers from the gameplay RNG stream (M7)', () => {
    const state: GameState = {
      ...makeOpenCorridorState(),
      spored: [makeSpored('s1', 9, 8)],
    };

    const getBurst = (s: GameState) => {
      const ev = s.fx.find((f) => f.kind === 'EFFECT');
      return ev && ev.kind === 'EFFECT' && ev.effect.type === 'LASER' ? ev.effect.burst : undefined;
    };

    let missCalls = 0;
    const missRng = () => {
      missCalls++;
      return 0.95;
    };
    const miss = fireRiveterAt(state, 'm1', 's1', false, { rng: missRng });
    expect(missCalls).toBe(2); // 2 jets de touche pour la rafale de 2 coups, zéro tirage cosmétique
    expect(getBurst(miss.state)).toHaveLength(5);

    let hitCalls = 0;
    const hitRng = () => {
      hitCalls++;
      return 0.01;
    };
    const hit = fireRiveterAt(state, 'm1', 's1', false, { rng: hitRng });
    expect(hitCalls).toBe(4); // 2 × (jet de touche + jet de dégâts)
    expect(getBurst(hit.state)).toHaveLength(5);
    expect(getBurst(hit.state)?.every((b) => b.hitTarget)).toBe(true);

    const hit2 = fireRiveterAt(state, 'm1', 's1', false, { rng: () => 0.01 });
    expect(getBurst(hit2.state)).toEqual(getBurst(hit.state));
  });

  it('invalidates selectSelectedMoveOptions on barrierTiles, cp and reaction changes (M7)', () => {
    const base = makeOpenCorridorState();
    const salvager = base.salvagers.find((m) => m.id === 'm1')!;
    const blockedState: GameState = {
      ...base,
      selectedSalvagerId: 'm1',
      salvagers: base.salvagers.map((m) => (m.id === 'm1' ? { ...m, ap: 0 } : m)),
      cp: 0,
      reaction: null,
    };

    expect(selectSelectedMoveOptions(blockedState)).toHaveLength(0);

    const reactionState: GameState = {
      ...blockedState,
      cp: 2,
      reaction: {
        sporedId: 's1',
        stage: 'CP',
        overwatchIds: [],
        selectedIds: [],
      },
    };
    const reactionOptions = selectSelectedMoveOptions(reactionState);
    expect(reactionOptions.length).toBeGreaterThan(0);

    const fwdX = salvager.x + 1;
    const fwdY = salvager.y;
    const withBarrier: GameState = {
      ...reactionState,
      barrierTiles: { [`${fwdX},${fwdY}`]: true },
    };
    const optionsWithBarrier = selectSelectedMoveOptions(withBarrier);
    expect(optionsWithBarrier.some((o) => o.x === fwdX && o.y === fwdY)).toBe(false);
  });

  it('SHOOT_AND_MOVE (Avancer et tirer) : avance d’une case puis tire pour 1 PA, et refuse si le pas est bloqué', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const openState: GameState = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
      salvagers: base.salvagers.map((m) =>
        m.id === 'm1' ? { ...m, x: 5, y: 8, dir: 1, ap: 4, alive: true } : { ...m, alive: false },
      ),
      spored: [makeSpored('s1', 7, 8)],
      selectedSalvagerId: 'm1',
    };

    expect(getActionCost('SHOOT_AND_MOVE')).toBe(RULES.moveAndShoot.cost);
    expect(getActionCost('SHOOT_AND_MOVE')).toBe(1);

    const okRes = dispatchGameAction(openState, { type: 'SHOOT_AND_MOVE' }, { rng: () => 0.01 });
    const mAfter = okRes.state.salvagers.find((u) => u.id === 'm1')!;
    expect([mAfter.x, mAfter.y, mAfter.dir]).toEqual([6, 8, 1]);
    expect(okRes.state.spored.find((s) => s.id === 's1')!.alive).toBe(false);
    expect(mAfter.ap).toBe(4 - 1);

    // Un allié devant (on ne peut pas s'arrêter sur sa case) : action refusée, rien ne change.
    const blockedState: GameState = {
      ...openState,
      salvagers: openState.salvagers.map((u) =>
        u.id === 'm2' ? { ...u, x: 6, y: 8, dir: 1, alive: true } : u,
      ),
    };
    const blockedRes = dispatchGameAction(blockedState, { type: 'SHOOT_AND_MOVE' }, { rng: () => 0.01 });
    expect(blockedRes.state.salvagers.find((u) => u.id === 'm1')!.x).toBe(5);
    expect(blockedRes.state.spored.find((s) => s.id === 's1')!.alive).toBe(true);
    expect(blockedRes.toast).toContain('bloqué');

    const noApState: GameState = {
      ...openState,
      cp: 0,
      salvagers: openState.salvagers.map((u) => (u.id === 'm1' ? { ...u, ap: 0 } : u)),
    };
    const noApRes = dispatchGameAction(noApState, { type: 'SHOOT_AND_MOVE' }, { rng: () => 0.01 });
    expect(noApRes.state.spored.find((s) => s.id === 's1')!.alive).toBe(true);
    expect(noApRes.toast).toContain('1 PA requis');
  });

  it('le tir en mouvement applique le multiplicateur réduit RULES.moveAndShoot.accuracyMultiplier', () => {
    const attacker = { body: D100_BODIES.salvager_standard, armor: D100_ARMORS.MEDIUM };
    const defender = { body: D100_BODIES.spored_host, armor: D100_ENEMY_ARMORS.spored_host };
    const launcher = D100_LAUNCHERS.heavy_riveter;
    const ammo = Object.values(D100_AMMUNITIONS).find(
      (a) => a.ammoCategory === launcher.compatibleAmmoCategory,
    )!;
    const input = { kind: 'RANGED' as const, attacker, defender, launcher, ammo, distance: 3 };
    const full = getHitPreview(input);
    const moving = getHitPreview({ ...input, accuracyMultiplier: RULES.moveAndShoot.accuracyMultiplier });
    expect(moving.rawHitThreshold).toBeCloseTo(
      full.rawHitThreshold * RULES.moveAndShoot.accuracyMultiplier,
    );
  });
});

describe('Équilibrage des Sporulés de base', () => {
  it('un Sporulé Infesté tue un Ferrailleur en armure standard en ~3 coups (pas de one-shot)', () => {
    const preview = getHitPreview({
      kind: 'MELEE',
      attacker: { body: D100_BODIES.spored_host, armor: D100_ENEMY_ARMORS.spored_host },
      defender: { body: D100_BODIES.salvager_standard, armor: D100_ARMORS.MEDIUM },
      weapon: D100_ENEMY_MELEE_WEAPONS.fungal_claws,
      defenderEnergyAfter: 100,
    } as Parameters<typeof getHitPreview>[0]);
    const hp = D100_BODIES.salvager_standard.maxHP;
    // Même un coup critique (×1,5) ne tue pas d'un coup.
    expect(preview.maxHpDamage * 1.5).toBeLessThan(hp);
    const avg = (preview.minHpDamage + preview.maxHpDamage) / 2;
    expect(hp / avg).toBeGreaterThanOrEqual(2.5);
    expect(hp / avg).toBeLessThanOrEqual(3.5);
  });
});
