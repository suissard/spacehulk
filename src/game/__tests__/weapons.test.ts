import { describe, expect, it } from 'vitest';
import { checkSalvagerAction } from '../actions';
import { getEdgeKey } from '../board';
import { fireRiveterAt, fireTorchAt, getRangedHitChance } from '../combat';
import { createInitialState, startMission } from '../engine';
import { LOADOUTS, buildSalvagerTemplate } from '../missions';
import { getVisibleSporedForSalvager } from '../pathfinding';
import { resolveShotFx } from '../shotFx';
import type { GameState, RangedWeaponId, Spored } from '../types';
import {
  EXPERIMENTAL_WEAPON_IDS,
  RANGED_WEAPONS,
  isWeaponJamRoll,
  weaponStartingAmmo,
} from '../weapons';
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

function spored(id: string, x: number, y: number, myceliumMother = false): Spored {
  return {
    id,
    x,
    y,
    dir: 3,
    ap: 6,
    actedThisTurn: false,
    alive: true,
    ...(myceliumMother ? { composition: enemyCompositionOf(MOTHER_ENEMY_PRESET_ID) } : {}),
  };
}

/** Couloir ouvert du Contrat I ; m1 (4,8) tourné vers l'est, armé de `weapon`. */
function armed(weapon: RangedWeaponId, sporedList: Spored[]): GameState {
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
    salvagers: base.salvagers.map((m) =>
      m.id === 'm1'
        ? {
            ...m,
            ...buildSalvagerTemplate({ id: m.id, code: m.code, name: m.name }, weapon),
            x: 4,
            y: 8,
            dir: 1,
            ammo: weaponStartingAmmo(weapon),
          }
        : m,
    ),
    spored: sporedList,
  };
}

const alive = (s: GameState, id: string) => s.spored.find((u) => u.id === id)!.alive;

describe('arsenal expérimental : données', () => {
  it('chaque arme expérimentale est une dotation complète avec un profil visuel dédié', () => {
    for (const id of EXPERIMENTAL_WEAPON_IDS) {
      expect(LOADOUTS[id].ranged).toBe(id);
      const tpl = buildSalvagerTemplate({ id: 'x', code: 'X', name: 'X' }, id);
      expect(resolveShotFx(tpl).id).toBe(RANGED_WEAPONS[id].equipmentId);
    }
  });

  it('garde les profils historiques inchangés', () => {
    expect(getRangedHitChance('HEAVY_RIVETER', false)).toBe(31);
    expect(getRangedHitChance('ROTARY_AUTOCANNON', false, 2)).toBe(26);
  });

  it('applique la bonne règle d’enrayage', () => {
    expect(isWeaponJamRoll('HEAVY_RIVETER', [3, 3], true)).toBe(true);
    expect(isWeaponJamRoll('HEAVY_RIVETER', [3, 3], false)).toBe(false);
    expect(isWeaponJamRoll('PULSE_CARBINE', [3, 3, 1], true)).toBe(false);
    expect(isWeaponJamRoll('PULSE_CARBINE', [3, 3, 3], true)).toBe(true);
    expect(isWeaponJamRoll('HELIO_PLASMA', [2, 2], false)).toBe(true);
    expect(isWeaponJamRoll('ARC_PROJECTOR', [4, 4], true)).toBe(false);
  });
});

describe('arsenal expérimental : résolution', () => {
  it('Singularité : une seule touche abat la Mycète-Mère', () => {
    const state = armed('GRAVITY_LANCE', [spored('a', 9, 8, true)]);
    const res = fireRiveterAt(state, 'm1', 'a', false, { rng: makeRng([3]) });
    expect(alive(res.state, 'a')).toBe(false);
    expect(res.state.salvagers.find((m) => m.id === 'm1')!.ammo).toBe(2);
    expect(getRangedHitChance('GRAVITY_LANCE', false, 2)).toBe(67);
  });

  it('Aiguillon : le projectile traverse et frappe le Sporulé suivant', () => {
    const state = armed('MAG_RAIL', [spored('s1', 9, 8), spored('s2', 11, 8)]);
    const res = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([3, 3]) });
    expect(alive(res.state, 's1')).toBe(false);
    expect(alive(res.state, 's2')).toBe(false);
    expect(res.state.kills).toBe(state.kills + 2);
  });

  it('Voltigeur : l’arc saute sur un Sporulé adjacent après une élimination', () => {
    const state = armed('ARC_PROJECTOR', [spored('s1', 9, 8), spored('s2', 10, 8)]);
    const res = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([6, 1, 4]) });
    expect(alive(res.state, 's1')).toBe(false);
    expect(alive(res.state, 's2')).toBe(false);
  });

  it('Glas : une cible qui survit est repoussée d’une case', () => {
    const state = armed('SONIC_CANNON', [spored('s1', 9, 8)]);
    const res = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([1, 2]) });
    const s1 = res.state.spored.find((u) => u.id === 's1')!;
    expect(s1.alive).toBe(true);
    expect({ x: s1.x, y: s1.y }).toEqual({ x: 10, y: 8 });
  });

  it('Frelon : l’explosion touche les figurines voisines de la cible', () => {
    const state = armed('SWARM_MISSILES', [spored('s1', 9, 8), spored('s2', 10, 8)]);
    const res = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([3, 4]) });
    expect(alive(res.state, 's1')).toBe(false);
    expect(alive(res.state, 's2')).toBe(false);
    expect(res.sounds).toContain('EXPLOSION');
  });

  it('Plasma : un double fait surchauffer l’arme, même hors Alerte', () => {
    const state = armed('HELIO_PLASMA', [spored('s1', 9, 8)]);
    const res = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([2, 2]) });
    const m1 = res.state.salvagers.find((m) => m.id === 'm1')!;
    expect(m1.jammed).toBe(true);
    expect(m1.ammo).toBe(7);
  });

  it('portée : les Fléchettes Cryo ne voient pas au-delà de 6 cases', () => {
    const state = armed('CRYO_FLECHETTE', [spored('near', 9, 8), spored('far', 11, 8)]);
    const m1 = state.salvagers.find((m) => m.id === 'm1')!;
    expect(getVisibleSporedForSalvager(state, m1).map((s) => s.id)).toEqual(['near']);
  });

  it('Alerte et munitions : refus explicites selon l’arme', () => {
    const beam = armed('COHERENT_BEAM', [spored('s1', 9, 8)]);
    const m1 = beam.salvagers.find((m) => m.id === 'm1')!;
    expect(checkSalvagerAction(beam, m1, 'OVERWATCH').ok).toBe(false);
    expect(checkSalvagerAction(beam, m1, 'SHOOT').ok).toBe(true);

    const dry = armed('GRAVITY_LANCE', [spored('s1', 9, 8)]);
    const emptySalvager = { ...dry.salvagers.find((m) => m.id === 'm1')!, ammo: 0 };
    const check = checkSalvagerAction(dry, emptySalvager, 'SHOOT');
    expect(check.ok).toBe(false);
    expect(!check.ok && check.reason).toContain('à sec');
  });

  it('Arc-Bleu : purge la section sans y laisser d’incendie', () => {
    const base = armed('THERMAL_LANCE', []);
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) =>
        m.id === 'm2'
          ? {
              ...m,
              ...buildSalvagerTemplate({ id: m.id, code: m.code, name: m.name }, 'THERMAL_LANCE'),
              x: 15,
              y: 4,
              dir: 0,
              ap: 4,
              ammo: weaponStartingAmmo('THERMAL_LANCE'),
            }
          : m,
      ),
      doors: {
        ...base.doors,
        [getEdgeKey(15, 2, 15, 3)]: { ...base.doors[getEdgeKey(15, 2, 15, 3)], open: true },
      },
      spored: [spored('s1', 15, 2)],
    };
    const res = fireTorchAt(state, 'm2', 15, 2, { rng: makeRng([2]) });
    expect(res.toast).toBeNull();
    expect(alive(res.state, 's1')).toBe(false);
    expect(Object.keys(res.state.fireTiles)).toHaveLength(0);
    expect(res.state.salvagers.find((m) => m.id === 'm2')!.ammo).toBe(3);
  });
});
