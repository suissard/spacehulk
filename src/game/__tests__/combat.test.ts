import { describe, expect, it } from 'vitest';
import { getActionCost } from '../actions';
import { getEdgeKey } from '../board';
import { selectSelectedMoveOptions } from '../derived';
import { fireRiveterAt, fireTorchAt, getMeleeWinChance, resolveCloseAssault } from '../combat';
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
import type { GameState } from '../types';
import { enemyCompositionOf, MOTHER_ENEMY_PRESET_ID } from '../enemyProfile';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

function makeRng(rolls: number[]): () => number {
  let idx = 0;
  return () => {
    const face = rolls[idx] ?? 1;
    idx++;
    return (face - 0.5) / 6;
  };
}

function makeOpenCorridorState(): GameState {
  const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
    rng: makeRng([3]),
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

describe('combat resolution (riveter, torch, close assault)', () => {
  it('resolves riveter shots (6+ base) and activates Sustained Fire (5+) on the same target', () => {
    const state: GameState = {
      ...makeOpenCorridorState(),
      spored: [{ id: 's1', x: 9, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    // 1er tir : [5, 4] -> manque (6+ requis), mais verrouille sustainedTarget = 's1'.
    // Les PA sont payés par le moteur (activation / PC), pas par la résolution du tir.
    const shot1 = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([5, 4]) });
    const lask1 = shot1.state.salvagers.find((m) => m.id === 'm1')!;
    expect(lask1.ap).toBe(4);
    expect(lask1.sustainedTarget).toBe('s1');
    expect(shot1.state.spored[0].alive).toBe(true);

    // 2e tir sur la même cible : [5, 2] -> touche grâce au Tir Soutenu (5+ requis) !
    const shot2 = fireRiveterAt(shot1.state, 'm1', 's1', false, { rng: makeRng([5, 2]) });
    expect(shot2.state.spored[0].alive).toBe(false);
    expect(shot2.state.kills).toBe(1);
    expect(shot2.sounds).toContain('RIVETER');
    expect(shot2.sounds).toContain('SCREECH');
  });

  it('jams the overwatch riveter on any double: a double 6 kills then jams, Overwatch is kept for the repair', () => {
    const base = makeOpenCorridorState();
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) => (m.id === 'm1' ? { ...m, ap: 2, overwatch: true } : m)),
      spored: [{ id: 's1', x: 9, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    const res = fireRiveterAt(state, 'm1', 's1', true, { rng: makeRng([6, 6]) });
    const lask = res.state.salvagers.find((m) => m.id === 'm1')!;
    expect(lask.ap).toBe(2); // Alerte ne consomme pas de PA
    expect(lask.jammed).toBe(true);
    expect(lask.overwatch).toBe(true); // rétablie par « Désenrayer »
    expect(res.state.spored[0].alive).toBe(false);
    expect(res.sounds).toContain('JAM');

    const miss = fireRiveterAt(state, 'm1', 's1', true, { rng: makeRng([3, 3]) });
    expect(miss.state.spored[0].alive).toBe(true);
    expect(miss.state.salvagers.find((m) => m.id === 'm1')!.jammed).toBe(true);
  });

  it('burns the whole target section with the torch purger (allies included, 2+ per entity)', () => {
    const base = makeOpenCorridorState();
    // Zora (m2) en (4,8) face Est vise la salle 3×3 (5..7, 7..9) ; Lask est dans la salle.
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) =>
        m.id === 'm2'
          ? { ...m, x: 4, y: 8, dir: 1, ap: 4, ammo: 6 }
          : m.id === 'm1'
            ? { ...m, x: 5, y: 9, dir: 1 }
            : m,
      ),
      spored: [
        { id: 's1', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
        { id: 's2', x: 7, y: 7, dir: 3, ap: 6, actedThisTurn: false, alive: true },
      ],
      blips: [{ id: 'b99', x: 7, y: 9, count: 3, alive: true }],
    };

    // Ordre des jets : Sporulés (s1: 2 tué, s2: 1 survit), Échos (b99: 3 détruit), Ferrailleurs (m1: 1 survit)
    const res = fireTorchAt(state, 'm2', 6, 8, { rng: makeRng([2, 1, 3, 1]) });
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
    expect(res.state.kills).toBe(4); // 1 sporulé + 3 de l'écho

    // Le Chalumeau Purgeur ne peut pas embraser sa propre section.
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

  it('enforces persistent Torch Purger hazards: 2+ death on entry, Mother immunity, no opening adjacent doors, and no blip placement in fire', () => {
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

    // 2. Un Ferrailleur entrant dans une case en feu survit sur 1 et meurt sur 2+
    const salvagerBeforeFire: GameState = {
      ...base,
      fireTiles: { '6,8': true },
      salvagers: base.salvagers.map((m) =>
        m.id === 'm1' ? { ...m, x: 5, y: 8, dir: 1, ap: 4 } : m,
      ),
    };
    const survived = salvagerMove(salvagerBeforeFire, 'FWD', { rng: makeRng([1]) });
    expect(survived.state.salvagers[0].alive).toBe(true);
    expect(survived.state.salvagers[0].x).toBe(6);

    const burned = salvagerMove(salvagerBeforeFire, 'FWD', { rng: makeRng([2]) });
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

    // 4. Une Mycète-Mère traverse le feu indemne, tandis qu'un Sporulé normal meurt sur 2+
    const sporedTestState: GameState = {
      ...base,
      entryPoints: [],
      blips: [],
      fireTiles: { '6,8': true },
      salvagers: base.salvagers.map((m, idx) =>
        idx === 0 ? { ...m, x: 5, y: 8, dir: 1 } : { ...m, alive: false },
      ),
      spored: [{ id: 's_norm', x: 7, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    expect(computeSalvagerDistanceField(sporedTestState).cost[8 * base.cols + 7]).toBeLessThan(10);
    const aiInit = initAiTurn({
      ...sporedTestState,
      spored: [
        {
          id: 's_mother',
          x: 7,
          y: 8,
          dir: 3,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          composition: enemyCompositionOf(MOTHER_ENEMY_PRESET_ID),
        },
      ],
    });
    const motherStep = stepAiTurn(aiInit, { rng: makeRng([6]) }).state;
    // Le step initial du tour IA passe REINFORCE -> BLIPS -> SPORED ; vérifions qu'en agissant il traverse vivant
    let cur = motherStep;
    for (let i = 0; i < 6 && cur.phase === 'SPORED' && cur.spored[0].x !== 6; i++) {
      cur = stepAiTurn(cur, { rng: makeRng([6]) }).state;
    }
    expect(cur.spored[0].x).toBe(6);
    expect(cur.spored[0].alive).toBe(true);

    // 5. Sporulé normal : évite une case en feu lorsqu'un contournement sûr existe,
    //    et s'il pénètre dans le feu : 1 survit, 2+ meurt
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

    const survivedFire = resolveSporedFireStep(sporedTestState, 's_norm', 6, 8, makeRng([1]));
    expect(survivedFire.killed).toBe(false);
    expect(survivedFire.state.spored[0].alive).toBe(true);

    const burnedFire = resolveSporedFireStep(sporedTestState, 's_norm', 6, 8, makeRng([2]));
    expect(burnedFire.killed).toBe(true);
    expect(burnedFire.state.spored[0].alive).toBe(false);
    expect(burnedFire.state.kills).toBe(1);

    // Vérifie qu'un START_MISSION / FIRE_BUTTON reste pur et fonctionnel
    const m1 = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 5,
    }).state;
    expect(m1.salvagers[1].ammo).toBe(6);
  });

  it('a Salvager attacked from the flank survives if he rolls at least as high, then turns to face', () => {
    const base = makeOpenCorridorState();
    // Gordo (m3) en (6,8) face Est, Sporulé derrière lui en (5,8)
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) =>
        m.id === 'm3' ? { ...m, x: 6, y: 8, dir: 1, guard: false } : m,
      ),
      spored: [{ id: 's1', x: 5, y: 8, dir: 1, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Ferrailleur 6 vs [1,1,1] : de dos, il ne peut pas tuer, mais tient bon et pivote vers l'Ouest.
    const held = resolveCloseAssault(state, 'm3', 's1', false, { rng: makeRng([6, 1, 1, 1]) });
    const gordo = held.state.salvagers.find((m) => m.id === 'm3')!;
    expect(gordo.alive).toBe(true);
    expect(gordo.dir).toBe(3);
    expect(held.state.spored[0].alive).toBe(true);

    // Ferrailleur 1 vs [6,2,3] : le Sporulé l'emporte.
    const lost = resolveCloseAssault(state, 'm3', 's1', false, { rng: makeRng([1, 6, 2, 3]) });
    expect(lost.state.salvagers.find((m) => m.id === 'm3')!.alive).toBe(false);
  });

  it('Guard rerolls the Salvager die only when he would die (second result is final)', () => {
    const base = makeOpenCorridorState();
    // Chef Lask (m1) en (6,8) face Est en Garde, attaqué par le Nord (6,7) : de flanc, pas de bonus.
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) =>
        m.id === 'm1' ? { ...m, x: 6, y: 8, dir: 1, guard: true } : m,
      ),
      spored: [{ id: 's1', x: 6, y: 7, dir: 2, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Lask 2 vs [6,5,4] -> il allait mourir : relance -> 6, égalité de flanc -> il pivote vers le Nord.
    const res = resolveCloseAssault(state, 'm1', 's1', false, {
      rng: makeRng([2, 6, 5, 4, 6]),
    });
    const lask = res.state.salvagers.find((m) => m.id === 'm1')!;
    expect(lask.alive).toBe(true);
    expect(lask.dir).toBe(0);
    expect(lask.guard).toBe(true); // la Garde persiste après l'attaque
    expect(res.state.spored[0].alive).toBe(true);
  });

  it('Plasma Cutter parry forces the Spored to reroll its best die (front only)', () => {
    const base = makeOpenCorridorState();
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) => (m.id === 'm1' ? { ...m, x: 5, y: 8, dir: 1 } : m)),
      spored: [{ id: 's1', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    // Lask 3 (+1 = 4) vs [6,2,1] -> parade : le 6 est relancé en 1 -> [1,2,1] = 2 -> victoire.
    const res = resolveCloseAssault(state, 'm1', 's1', true, { rng: makeRng([3, 6, 2, 1, 1]) });
    expect(res.state.spored[0].alive).toBe(false);
    expect(res.state.logs[0].msg).toContain('parade');
  });

  it('Mycelium Mother: Mighty Blow adds best and worst die, needs two simultaneous hits', () => {
    const base = makeOpenCorridorState();
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) => (m.id === 'm5' ? { ...m, x: 5, y: 8, dir: 1 } : m)),
      spored: [
        {
          id: 's1',
          x: 6,
          y: 8,
          dir: 3,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          composition: enemyCompositionOf(MOTHER_ENEMY_PRESET_ID),
        },
      ],
    };
    // Nori 5 vs Mycète-Mère [6,4,2] -> 6 + 2 = 8 : le Ferrailleur meurt.
    const melee = resolveCloseAssault(state, 'm5', 's1', false, { rng: makeRng([5, 6, 4, 2]) });
    expect(melee.state.salvagers.find((m) => m.id === 'm5')!.alive).toBe(false);

    const one = fireRiveterAt(state, 'm5', 's1', false, { rng: makeRng([6, 3]) });
    expect(one.state.spored[0].alive).toBe(true);
    const two = fireRiveterAt(state, 'm5', 's1', false, { rng: makeRng([6, 6]) });
    expect(two.state.spored[0].alive).toBe(false);
  });

  it('computes exact melee win probabilities for Foreman, standard Salvager and Guard', () => {
    const standardNoGuard = getMeleeWinChance({ meleeBonus: 0, guard: false });
    const standardGuard = getMeleeWinChance({ meleeBonus: 0, guard: true });
    const foremanNoGuard = getMeleeWinChance({ meleeBonus: 1, guard: false });
    const foremanGuard = getMeleeWinChance({ meleeBonus: 1, guard: true });

    expect(standardNoGuard).toBe(17); // 225 / 1296 ≈ 17.36% -> 17%
    expect(standardGuard).toBeGreaterThan(standardNoGuard);
    expect(foremanNoGuard).toBeGreaterThan(standardNoGuard);
    expect(foremanGuard).toBeGreaterThan(foremanNoGuard);
  });

  it('leaves both fighters alive on a close assault tie', () => {
    const base = makeOpenCorridorState();
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) =>
        m.id === 'm3' ? { ...m, x: 5, y: 8, dir: 1, guard: false, armor: 'MEDIUM' } : m,
      ),
      spored: [{ id: 's1', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Ferrailleur roule 5 vs Sporulé [5, 3, 2] (max 5) -> égalité
    const res = resolveCloseAssault(state, 'm3', 's1', true, {
      rng: makeRng([5, 5, 3, 2]),
    });
    expect(res.state.salvagers.find((m) => m.id === 'm3')!.alive).toBe(true);
    expect(res.state.spored[0].alive).toBe(true);
    expect(res.state.kills).toBe(0);
  });

  it('fires a yellow multi-bullet burst, sends missed shots past the Spored into walls with RICOCHET, and emits SCREECH on victory', () => {
    const state: GameState = {
      ...makeOpenCorridorState(),
      spored: [{ id: 's1', x: 9, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Tir manqué [4, 2] : rafale jaune multiple qui passe par-dessus le Sporulé (9,8) jusqu'au mur (x≈19)
    const miss = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([4, 2, 3, 4, 2, 5, 3]) });
    const missFx = miss.state.fx.find((f) => f.kind === 'EFFECT' && f.effect.type === 'LASER');
    expect(missFx).toBeDefined();
    if (missFx && missFx.kind === 'EFFECT' && missFx.effect.type === 'LASER') {
      expect(missFx.effect.color).toBe('#fbbf24');
      expect(missFx.effect.hit).toBe(false);
      expect(missFx.effect.burst?.length).toBeGreaterThan(1);
      // Chaque balle perdue dépasse la case cible (x=9.5) et percute un mur/bord avec RICOCHET
      expect(missFx.effect.burst!.every((b) => b.ex > 10 && b.hitWall)).toBe(true);
    }
    expect(miss.sounds).toContain('RIVETER');
    expect(miss.sounds).toContain('RICOCHET');

    // Tir réussi [6, 1] : rafale jaune sur la cible sans RICOCHET de mur
    const hit = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([6, 1, 3, 4, 2, 5, 3]) });
    const hitFx = hit.state.fx.find((f) => f.kind === 'EFFECT' && f.effect.type === 'LASER');
    if (hitFx && hitFx.kind === 'EFFECT' && hitFx.effect.type === 'LASER') {
      expect(hitFx.effect.color).toBe('#fbbf24');
      expect(hitFx.effect.hit).toBe(true);
      expect(hitFx.effect.burst!.every((b) => b.hitTarget && !b.hitWall)).toBe(true);
    }
    expect(hit.sounds).toContain('RIVETER');
    expect(hit.sounds).not.toContain('RICOCHET');

    // Victoire PURGE_ROOM (Contrat I) : émet un cri de Sporulé ('SCREECH')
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
    const purgeRes = fireTorchAt(torchWinState, 'm2', 15, 2, { rng: makeRng([4]) });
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
      spored: [{ id: 's_adj', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Tir au Rivetier Lourd à bout portant (1 case devant) via SHOOT_BUTTON
    const shotRes = dispatchGameAction(
      adjacentState,
      { type: 'SHOOT_BUTTON' },
      { rng: makeRng([6, 1, 3, 4, 2, 5, 3]) },
    );
    expect(shotRes.sounds).toContain('RIVETER');
    expect(shotRes.state.spored[0].alive).toBe(false);
    expect(shotRes.state.salvagers[0].ap).toBe(3);

    // Même avec le Rivetier enrayé, MELEE_BUTTON permet toujours d'engager le corps-à-corps
    const jammedState: GameState = {
      ...adjacentState,
      salvagers: adjacentState.salvagers.map((m) => (m.id === 'm1' ? { ...m, jammed: true } : m)),
    };
    const meleeRes = dispatchGameAction(
      jammedState,
      { type: 'MELEE_BUTTON' },
      { rng: makeRng([6, 1, 1, 1]) },
    );
    expect(meleeRes.sounds).toContain('MELEE');
    expect(meleeRes.state.spored[0].alive).toBe(false);
  });

  it('decouples cosmetic riveter tracers from the gameplay RNG stream (M7)', () => {
    const state: GameState = {
      ...makeOpenCorridorState(),
      spored: [{ id: 's1', x: 9, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    const getBurst = (s: GameState) => {
      const ev = s.fx.find((f) => f.kind === 'EFFECT');
      return ev && ev.kind === 'EFFECT' && ev.effect.type === 'LASER' ? ev.effect.burst : undefined;
    };

    let missCalls = 0;
    const missRng = () => {
      missCalls++;
      return (2 - 0.5) / 6;
    };
    const miss = fireRiveterAt(state, 'm1', 's1', false, { rng: missRng });
    expect(missCalls).toBe(2); // exactement 2D6 pour le Rivetier Lourd, zéro tirage cosmétique
    expect(getBurst(miss.state)).toHaveLength(5);

    let hitCalls = 0;
    const hitRng = () => {
      hitCalls++;
      return (6 - 0.5) / 6;
    };
    const hit = fireRiveterAt(state, 'm1', 's1', false, { rng: hitRng });
    expect(hitCalls).toBe(2);
    expect(getBurst(hit.state)).toHaveLength(5);
    expect(getBurst(hit.state)?.every((b) => b.hitTarget)).toBe(true);

    // Déterministe : deux appels identiques produisent la même rafale visuelle
    const hit2 = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([6, 6]) });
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

    // En réaction avec 2 PC disponibles, le Ferrailleur doit pouvoir se déplacer malgré 0 PA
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

    // Ajouter une barrière CEM sur la case devant bloque l'option FWD
    const fwdX = salvager.x + 1;
    const fwdY = salvager.y;
    const withBarrier: GameState = {
      ...reactionState,
      barrierTiles: { [`${fwdX},${fwdY}`]: true },
    };
    const optionsWithBarrier = selectSelectedMoveOptions(withBarrier);
    expect(optionsWithBarrier.some((o) => o.x === fwdX && o.y === fwdY)).toBe(false);
  });

  it('SHOOT_AND_MOVE: tire puis avance d’une case tout droit pour coût(tir) + coût(avance), et gère un obstacle sans exception', () => {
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
      spored: [{ id: 's1', x: 7, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
      selectedSalvagerId: 'm1',
    };

    expect(getActionCost('SHOOT_AND_MOVE')).toBe(getActionCost('SHOOT') + getActionCost('FWD'));

    // Cas 1 : tir réussi + avance tout droit (pas de changement de direction, 2 PA débités)
    const okRes = dispatchGameAction(openState, { type: 'SHOOT_AND_MOVE' }, { rng: makeRng([6, 1]) });
    const mAfter = okRes.state.salvagers.find((u) => u.id === 'm1')!;
    expect(okRes.state.spored.find((s) => s.id === 's1')!.alive).toBe(false);
    expect([mAfter.x, mAfter.y, mAfter.dir]).toEqual([6, 8, 1]);
    expect(mAfter.ap).toBe(4 - getActionCost('SHOOT_AND_MOVE'));

    // Cas 2 : obstacle devant (allié sur (6,8)) avec cible visible dans l'arc frontal (7,7)
    // -> tir effectué, avance refusée, aucune exception, seul le tir est débité
    const blockedState: GameState = {
      ...openState,
      salvagers: openState.salvagers.map((u) =>
        u.id === 'm2' ? { ...u, x: 6, y: 8, dir: 1, alive: true } : u,
      ),
      spored: [{ id: 's1', x: 6, y: 7, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    const blockedRes = dispatchGameAction(
      blockedState,
      { type: 'SHOOT_AND_MOVE' },
      { rng: makeRng([6, 1]) },
    );
    const mBlocked = blockedRes.state.salvagers.find((u) => u.id === 'm1')!;
    expect(blockedRes.state.spored.find((s) => s.id === 's1')!.alive).toBe(false);
    expect([mBlocked.x, mBlocked.y, mBlocked.dir]).toEqual([5, 8, 1]);
    expect(mBlocked.ap).toBe(4 - getActionCost('SHOOT'));
    expect(blockedRes.toast).toContain('avance impossible');

    // Cas 3 : PA insuffisants (1 PA < 2 PA) -> refusé, aucune action gratuite
    const lowApState: GameState = {
      ...openState,
      salvagers: openState.salvagers.map((u) => (u.id === 'm1' ? { ...u, ap: 1 } : u)),
    };
    const lowRes = dispatchGameAction(lowApState, { type: 'SHOOT_AND_MOVE' }, { rng: makeRng([6, 6]) });
    expect(lowRes.state.spored.find((s) => s.id === 's1')!.alive).toBe(true);
    expect(lowRes.state.salvagers.find((u) => u.id === 'm1')!.ap).toBe(1);
    expect(lowRes.toast).toContain('2 PA requis');
  });
});
