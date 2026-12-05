import { describe, expect, it } from 'vitest';
import { checkSalvagerAction } from '../actions';
import { getEdgeKey } from '../board';
import { fireRiveterAt, fireTorchAt } from '../combat';
import { buildD100TargetPreview, createInitialSporedD100State } from '../d100';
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
    const r = rolls[idx] ?? 10;
    idx++;
    return (r - 0.5) / 100;
  };
}

function spored(id: string, x: number, y: number, myceliumMother = false): Spored {
  const composition = myceliumMother ? enemyCompositionOf(MOTHER_ENEMY_PRESET_ID) : undefined;
  return {
    id,
    x,
    y,
    dir: 3,
    ap: 6,
    actedThisTurn: false,
    alive: true,
    ...(composition ? { composition } : {}),
    d100: createInitialSporedD100State({ composition }),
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

  it('expose les aperçus de précision d100 par arme', () => {
    const state = armed('HEAVY_RIVETER', [spored('s1', 9, 8)]);
    const m1 = state.salvagers.find((m) => m.id === 'm1')!;
    const riveterPreview = buildD100TargetPreview(m1, state.spored[0], 'RANGED', { board: state });
    expect(riveterPreview.preview.hitThreshold).toBeGreaterThan(0);

    const cannonState = armed('ROTARY_AUTOCANNON', [spored('s1', 9, 8)]);
    const cannonM1 = cannonState.salvagers.find((m) => m.id === 'm1')!;
    const cannonPreview = buildD100TargetPreview(cannonM1, cannonState.spored[0], 'RANGED', {
      board: cannonState,
    });
    expect(cannonPreview.preview.burstCount).toBeGreaterThanOrEqual(2);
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
  it('Singularité : inflige de lourds dégâts anti-blindage à la Mycète-Mère', () => {
    const state = armed('GRAVITY_LANCE', [spored('a', 9, 8, true)]);
    const res = fireRiveterAt(state, 'm1', 'a', false, { rng: () => 0.01 });
    expect(alive(res.state, 'a')).toBe(false);
    expect(res.state.salvagers.find((m) => m.id === 'm1')!.ammo).toBe(2);
  });

  it('Aiguillon : le projectile traverse et frappe le Sporulé suivant', () => {
    const state = armed('MAG_RAIL', [spored('s1', 9, 8), spored('s2', 11, 8)]);
    const res = fireRiveterAt(state, 'm1', 's1', false, { rng: () => 0.01 });
    expect(alive(res.state, 's1')).toBe(false);
    expect(alive(res.state, 's2')).toBe(false);
    expect(res.state.kills).toBe(state.kills + 2);
  });

  it('Voltigeur : l’arc saute sur un Sporulé adjacent après une élimination', () => {
    const s1 = spored('s1', 9, 8);
    s1.d100 = { ...s1.d100!, hp: 5 };
    const s2 = spored('s2', 10, 8);
    s2.d100 = { ...s2.d100!, hp: 5 };
    const state = armed('ARC_PROJECTOR', [s1, s2]);
    const res = fireRiveterAt(state, 'm1', 's1', false, { rng: () => 0.01 });
    expect(alive(res.state, 's1')).toBe(false);
    expect(alive(res.state, 's2')).toBe(false);
  });

  it('Glas : une cible qui survit est repoussée d’une case', () => {
    const s1 = spored('s1', 9, 8);
    s1.d100 = { ...s1.d100!, hp: 120, maxHp: 120 };
    const state = armed('SONIC_CANNON', [s1]);
    // Jet bas = touche sans tuer -> repoussé de (9,8) à (10,8)
    const res = fireRiveterAt(state, 'm1', 's1', false, { rng: () => 0.1 });
    const after = res.state.spored.find((u) => u.id === 's1')!;
    expect(after.alive).toBe(true);
    expect({ x: after.x, y: after.y }).toEqual({ x: 10, y: 8 });
  });

  it('Frelon : l’explosion touche les figurines voisines de la cible', () => {
    const s1 = spored('s1', 9, 8);
    s1.d100 = { ...s1.d100!, hp: 10 };
    const s2 = spored('s2', 10, 8);
    s2.d100 = { ...s2.d100!, hp: 10 };
    const state = armed('SWARM_MISSILES', [s1, s2]);
    const res = fireRiveterAt(state, 'm1', 's1', false, { rng: () => 0.01 });
    expect(alive(res.state, 's1')).toBe(false);
    expect(alive(res.state, 's2')).toBe(false);
    expect(res.sounds).toContain('EXPLOSION');
  });

  it('Plasma : un échec critique fait surchauffer l’arme, même hors Alerte', () => {
    const state = armed('HELIO_PLASMA', [spored('s1', 9, 8)]);
    const res = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([97, 97]) });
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
    const res = fireTorchAt(state, 'm2', 15, 2, { rng: () => 0.01 });
    expect(res.toast).toBeNull();
    expect(alive(res.state, 's1')).toBe(false);
    expect(Object.keys(res.state.fireTiles)).toHaveLength(0);
    expect(res.state.salvagers.find((m) => m.id === 'm2')!.ammo).toBe(3);
  });
});
