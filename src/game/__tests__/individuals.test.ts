import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import {
  buildSalvagerSnapshot,
  D100_BODIES,
} from '../d100';
import { fireRiveterAt } from '../combat';
import { applyGameAction, createInitialState } from '../engine';
import {
  applyRangedAffinityHit,
  compareIndividuals,
  describeIndividualAffinities,
  generateIndividual,
  generateInitialSquadIndividuals,
  generateRecruitPool,
  getIndividualLoadoutBonus,
} from '../individuals';
import { LOADOUT_CATALOG } from '../squad';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

describe('individus aléatoires et affinités d’armes', () => {
  it('génère un individu de manière 100 % déterministe à partir d’une graine', () => {
    const a1 = generateIndividual(123456);
    const a2 = generateIndividual(123456);
    const b = generateIndividual(654321);

    expect(a1).toEqual(a2);
    expect(a1.id).toBe(a2.id);
    expect(a1.name).not.toBe('');
    expect(a1.trait).not.toBe('');
    expect(a1.id).not.toBe(b.id);
  });

  it('garantit des affinités bornées, distinctes et équilibrées', () => {
    for (let s = 1; s <= 120; s += 1) {
      const ind = generateIndividual(s * 997);
      expect(ind.affinities.length).toBeGreaterThanOrEqual(2);
      expect(ind.affinities.length).toBeLessThanOrEqual(3);

      const weapons = new Set(ind.affinities.map((a) => a.loadoutId));
      expect(weapons.size).toBe(ind.affinities.length);

      let absSum = 0;
      let netSum = 0;
      for (const aff of ind.affinities) {
        expect([-1, 0, 1]).toContain(aff.rangedHitMod);
        expect([-1, 0, 1]).toContain(aff.meleeMod);
        absSum += Math.abs(aff.rangedHitMod) + Math.abs(aff.meleeMod);
        netSum += aff.rangedHitMod + aff.meleeMod;
      }
      expect(absSum).toBeLessThanOrEqual(3);
      expect(netSum).toBeGreaterThanOrEqual(0);
      expect(netSum).toBeLessThanOrEqual(1);
    }
  });

  it('borne le seuil de touche de tir entre 2+ et 6+', () => {
    expect(applyRangedAffinityHit(6, 1)).toBe(5);
    expect(applyRangedAffinityHit(2, 1)).toBe(2);
    expect(applyRangedAffinityHit(6, -1)).toBe(6);
    expect(applyRangedAffinityHit(5, -1)).toBe(6);
  });

  it('applique les affinités de tir et de mêlée dans le moteur de combat', () => {
    const base = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 42,
    }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const armed = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
      spored: [{ id: 's1', x: 6, y: 8, dir: 3 as const, ap: 6, actedThisTurn: false, alive: true }],
    };

    const shooter = armed.salvagers[0];
    const baseSnap = buildSalvagerSnapshot(shooter);
    // Affinité +1 Tir / +1 Mêlée se traduit par +5 % sur les compétences d100.
    const withBonus = {
      ...armed,
      salvagers: armed.salvagers.map((u, i) =>
        i === 0 ? { ...u, affinityHitMod: 1, affinityMeleeMod: 1 } : u,
      ),
    };
    const bonusSnap = buildSalvagerSnapshot(withBonus.salvagers[0]);
    expect(bonusSnap.body.rangedSkill).toBe(baseSnap.body.rangedSkill + 5);
    expect(bonusSnap.body.meleeSkill).toBe(baseSnap.body.meleeSkill + 5);

    const fixedMiss = () => 0.99; // jet 100 -> échec
    const missRes = fireRiveterAt(armed, shooter.id, 's1', false, { rng: fixedMiss });
    expect(missRes.state.spored.find((s) => s.id === 's1')?.alive).toBe(true);

    const fixedCrit = () => 0.01; // jet 2 -> critique
    const hitRes = fireRiveterAt(withBonus, shooter.id, 's1', false, { rng: fixedCrit });
    expect(hitRes.state.spored.find((s) => s.id === 's1')?.d100?.hp ?? 0).toBeLessThan(
      D100_BODIES.spored_host.maxHP,
    );
  });

  it('génère un vivier qui tourne de façon déterministe selon le cycle', () => {
    const squadA = generateInitialSquadIndividuals(2026);
    const squadB = generateInitialSquadIndividuals(2026);
    expect(squadA).toEqual(squadB);
    expect(squadA).toHaveLength(5);

    const pool0 = generateRecruitPool(2026, 0, 6);
    const pool1 = generateRecruitPool(2026, 1, 6);
    expect(pool0).toHaveLength(6);
    expect(pool1).toHaveLength(6);
    expect(pool0.map((p) => p.id)).not.toEqual(pool1.map((p) => p.id));
    expect(pool0).toEqual(generateRecruitPool(2026, 0, 6));
  });

  it('produit des descriptions et comparaisons lisibles en français', () => {
    const a = generateIndividual(111);
    const b = generateIndividual(222);
    const lines = describeIndividualAffinities(a, (id) => LOADOUT_CATALOG[id].shortLabel);
    expect(lines.length).toBe(a.affinities.length);
    expect(lines[0]).toMatch(/Tir|Mêlée/);

    const cmp = compareIndividuals(a, b, a.preferredLoadoutId);
    expect(typeof cmp.summary).toBe('string');
    expect(getIndividualLoadoutBonus(a, a.preferredLoadoutId)).toBeDefined();
  });
});
