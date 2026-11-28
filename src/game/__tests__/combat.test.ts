import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import {
  fireBolterAt,
  fireFlamerAt,
  getMeleeWinChance,
  resolveCloseAssault,
} from '../combat';
import { createInitialState, startMission } from '../engine';
import type { GameState } from '../types';

function makeRng(rolls: number[]): () => number {
  let idx = 0;
  return () => {
    const face = rolls[idx] ?? 1;
    idx++;
    return (face - 0.5) / 6;
  };
}

function makeOpenCorridorState(): GameState {
  const base = startMission(createInitialState(0), 0, true, { rng: makeRng([3]) }).state;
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

describe('combat resolution (bolter, flamer, close assault)', () => {
  it('resolves bolter shots (6+ base) and activates Sustained Fire (5+) on the same target', () => {
    const state: GameState = {
      ...makeOpenCorridorState(),
      stealers: [{ id: 's1', x: 9, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    // 1er tir : [5, 4] -> manque (6+ requis), mais verrouille sustainedTarget = 's1'
    const shot1 = fireBolterAt(state, 'm1', 's1', false, { rng: makeRng([5, 4]) });
    const lorenzo1 = shot1.state.marines.find((m) => m.id === 'm1')!;
    expect(lorenzo1.ap).toBe(3);
    expect(lorenzo1.sustainedTarget).toBe('s1');
    expect(shot1.state.stealers[0].alive).toBe(true);

    // 2e tir sur la même cible : [5, 2] -> touche grâce au Tir Soutenu (5+ requis) !
    const shot2 = fireBolterAt(shot1.state, 'm1', 's1', false, { rng: makeRng([5, 2]) });
    expect(shot2.state.stealers[0].alive).toBe(false);
    expect(shot2.state.kills).toBe(1);
    expect(shot2.sounds).toContain('BOLTER');
    expect(shot2.sounds).toContain('SCREECH');
  });

  it('jams overwatch bolter on any double (including double 6) without killing target or spending PA', () => {
    const base = makeOpenCorridorState();
    const state: GameState = {
      ...base,
      marines: base.marines.map((m) => (m.id === 'm1' ? { ...m, ap: 2, overwatch: true } : m)),
      stealers: [{ id: 's1', x: 9, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    const res = fireBolterAt(state, 'm1', 's1', true, { rng: makeRng([6, 6]) });
    const lorenzo = res.state.marines.find((m) => m.id === 'm1')!;
    expect(lorenzo.ap).toBe(2); // Alerte ne consomme pas de PA
    expect(lorenzo.jammed).toBe(true);
    expect(lorenzo.overwatch).toBe(false);
    expect(res.state.stealers[0].alive).toBe(true); // Enrayement annule le tir
    expect(res.sounds).toContain('JAM');
  });

  it('resolves heavy flamer 3x3 blast, decrements ammo/PA, creates fire tiles and burns blips & stealers', () => {
    const base = makeOpenCorridorState();
    // Placer Frère Zael (m2) en (5,8) face Est, tirer sur (6,8) dans la salle 3x3 (5..7, 7..9)
    const state: GameState = {
      ...base,
      marines: base.marines.map((m) =>
        m.id === 'm2' ? { ...m, x: 5, y: 8, dir: 1, ap: 4, ammo: 6 } : m,
      ),
      stealers: [
        { id: 's1', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
        { id: 's2', x: 7, y: 7, dir: 3, ap: 6, actedThisTurn: false, alive: true },
      ],
      blips: [{ id: 'b99', x: 7, y: 9, count: 3, alive: true }],
    };

    // La boucle (dy=-1..1, dx=-1..1) visite (7,7) avant (6,8) :
    // s2 (7,7) roule 1 (survit), s1 (6,8) roule 2 (tué sur 2+), b99 (count=3) calciné automatiquement
    const res = fireFlamerAt(state, 'm2', 6, 8, { rng: makeRng([1, 2]) });
    const zael = res.state.marines.find((m) => m.id === 'm2')!;
    expect(res.toast).toBeNull();
    expect(zael.ap).toBe(2);
    expect(zael.ammo).toBe(5);
    // L'arme affichée est dérivée des munitions par l'UI (formatMarineWeapon), pas stockée.
    expect(zael.weapon).toBe('Lance-Flammes Lourd');
    expect(res.state.fireTiles['6,8']).toBe(true);
    expect(res.state.fireTiles['7,7']).toBe(true);
    expect(res.state.stealers.find((s) => s.id === 's1')!.alive).toBe(false);
    expect(res.state.stealers.find((s) => s.id === 's2')!.alive).toBe(true);
    expect(res.state.blips.find((b) => b.id === 'b99')!.alive).toBe(false);
    expect(res.state.kills).toBe(4); // 1 stealer + 3 du blip
  });

  it('instantly kills a Marine attacked from flank or rear when not in Guard', () => {
    const base = makeOpenCorridorState();
    // Frère Goriel (m3) en (6,8) face Est, Genestealer derrière lui en (5,8)
    const state: GameState = {
      ...base,
      marines: base.marines.map((m) =>
        m.id === 'm3' ? { ...m, x: 6, y: 8, dir: 1, guard: false } : m,
      ),
      stealers: [{ id: 's1', x: 5, y: 8, dir: 1, ap: 6, actedThisTurn: false, alive: true }],
    };

    const res = resolveCloseAssault(state, 'm3', 's1', false, { rng: makeRng([6, 1, 1, 1]) });
    expect(res.state.marines.find((m) => m.id === 'm3')!.alive).toBe(false);
    expect(res.state.stealers[0].alive).toBe(true);
  });

  it('turns a Guarding Marine to face a flank attacker and uses 2D6 keep highest + melee bonus', () => {
    const base = makeOpenCorridorState();
    // Sgt. Lorenzo (m1, meleeBonus +1) en (6,8) face Est en Garde, attaqué par le Nord (6,7)
    const state: GameState = {
      ...base,
      marines: base.marines.map((m) =>
        m.id === 'm1' ? { ...m, x: 6, y: 8, dir: 1, guard: true } : m,
      ),
      stealers: [{ id: 's1', x: 6, y: 7, dir: 2, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Lorenzo roule [2, 6] (+1 -> 7) vs Genestealer [6, 5, 4] (max 6) -> Lorenzo gagne et se tourne vers Nord (0)
    const res = resolveCloseAssault(state, 'm1', 's1', false, {
      rng: makeRng([2, 6, 6, 5, 4]),
    });
    const lorenzo = res.state.marines.find((m) => m.id === 'm1')!;
    expect(lorenzo.alive).toBe(true);
    expect(lorenzo.dir).toBe(0);
    expect(res.state.stealers[0].alive).toBe(false);
    expect(res.state.kills).toBe(1);
  });

  it('computes exact melee win probabilities for Sergeant, standard Marine and Guard', () => {
    const standardNoGuard = getMeleeWinChance({ meleeBonus: 0, guard: false });
    const standardGuard = getMeleeWinChance({ meleeBonus: 0, guard: true });
    const sergeantNoGuard = getMeleeWinChance({ meleeBonus: 1, guard: false });
    const sergeantGuard = getMeleeWinChance({ meleeBonus: 1, guard: true });

    expect(standardNoGuard).toBe(17); // 225 / 1296 ≈ 17.36% -> 17%
    expect(standardGuard).toBeGreaterThan(standardNoGuard);
    expect(sergeantNoGuard).toBeGreaterThan(standardNoGuard);
    expect(sergeantGuard).toBeGreaterThan(sergeantNoGuard);
  });

  it('leaves both fighters alive on a close assault tie', () => {
    const base = makeOpenCorridorState();
    const state: GameState = {
      ...base,
      marines: base.marines.map((m) =>
        m.id === 'm3' ? { ...m, x: 5, y: 8, dir: 1, guard: false } : m,
      ),
      stealers: [{ id: 's1', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Marine roule 5 vs Genestealer [5, 3, 2] (max 5) -> égalité
    const res = resolveCloseAssault(state, 'm3', 's1', true, {
      rng: makeRng([5, 5, 3, 2]),
    });
    expect(res.state.marines.find((m) => m.id === 'm3')!.alive).toBe(true);
    expect(res.state.stealers[0].alive).toBe(true);
    expect(res.state.kills).toBe(0);
  });

  it('fires a yellow multi-bullet burst, sends missed shots past the Genestealer into walls with RICOCHET, and emits SCREECH on victory', () => {
    const state: GameState = {
      ...makeOpenCorridorState(),
      stealers: [{ id: 's1', x: 9, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Tir manqué [4, 2] : rafale jaune multiple qui passe par-dessus le Genestealer (9,8) jusqu'au mur (x≈19)
    const miss = fireBolterAt(state, 'm1', 's1', false, { rng: makeRng([4, 2, 3, 4, 2, 5, 3]) });
    const missFx = miss.state.fx.find((f) => f.kind === 'EFFECT' && f.effect.type === 'LASER');
    expect(missFx).toBeDefined();
    if (missFx && missFx.kind === 'EFFECT' && missFx.effect.type === 'LASER') {
      expect(missFx.effect.color).toBe('#facc15');
      expect(missFx.effect.hit).toBe(false);
      expect(missFx.effect.burst?.length).toBeGreaterThan(1);
      // Chaque balle perdue dépasse la case cible (x=9.5) et percute un mur/bord avec RICOCHET
      expect(missFx.effect.burst!.every((b) => b.ex > 10 && b.hitWall)).toBe(true);
    }
    expect(miss.sounds).toContain('BOLTER');
    expect(miss.sounds).toContain('RICOCHET');

    // Tir réussi [6, 1] : rafale jaune sur la cible sans RICOCHET de mur
    const hit = fireBolterAt(state, 'm1', 's1', false, { rng: makeRng([6, 1, 3, 4, 2, 5, 3]) });
    const hitFx = hit.state.fx.find((f) => f.kind === 'EFFECT' && f.effect.type === 'LASER');
    if (hitFx && hitFx.kind === 'EFFECT' && hitFx.effect.type === 'LASER') {
      expect(hitFx.effect.color).toBe('#facc15');
      expect(hitFx.effect.hit).toBe(true);
      expect(hitFx.effect.burst!.every((b) => b.hitTarget && !b.hitWall)).toBe(true);
    }
    expect(hit.sounds).toContain('BOLTER');
    expect(hit.sounds).not.toContain('RICOCHET');

    // Victoire PURGE_ROOM (Mission I) : émet un cri de Genestealer ('SCREECH')
    const flamerWinState: GameState = {
      ...makeOpenCorridorState(),
      marines: state.marines.map((m) =>
        m.id === 'm2' ? { ...m, x: 15, y: 4, dir: 0, ap: 4, ammo: 6 } : m,
      ),
      doors: {
        ...state.doors,
        [getEdgeKey(15, 2, 15, 3)]: { ...state.doors[getEdgeKey(15, 2, 15, 3)], open: true },
      },
    };
    const purgeRes = fireFlamerAt(flamerWinState, 'm2', 15, 2, { rng: makeRng([4]) });
    expect(purgeRes.state.phase).toBe('GAMEOVER');
    expect(purgeRes.state.gameOver?.victory).toBe(true);
    expect(purgeRes.sounds).toContain('SCREECH');
  });
});
