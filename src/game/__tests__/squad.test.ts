import { describe, expect, it } from 'vitest';
import { applyGameAction, createInitialState, startMission } from '../engine';
import { SQUAD_SLOTS } from '../missions';
import {
  LOADOUT_CATALOG,
  LOADOUT_ORDER,
  enforceMissionSquadRequirements,
  generateRandomSquadLoadout,
  getMissionSquadConstraints,
  parseSquadLoadoutConfig,
  resolveSquadTemplates,
  validateSquadLoadout,
} from '../squad';
import { createRng } from '../rng';
import { evaluateEndConditions } from '../victory';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

describe('squad composition, constraints and random generator', () => {
  it('provides complete mechanics and tactical advantages metadata for every loadout', () => {
    for (const id of LOADOUT_ORDER) {
      const meta = LOADOUT_CATALOG[id];
      expect(meta.roleLabel.length).toBeGreaterThan(0);
      expect(meta.weaponLabel.length).toBeGreaterThan(0);
      expect(meta.mechanics.length).toBeGreaterThanOrEqual(2);
      expect(meta.advantages.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('requires TORCH_PURGER on PURGE_ROOM missions and flags invalid compositions', () => {
    const purgeMission = REFERENCE_MISSIONS[0]; // PURGE_ROOM
    const killMission = REFERENCE_MISSIONS[1]; // KILL_COUNT

    const purgeConstraints = getMissionSquadConstraints(purgeMission);
    expect(
      purgeConstraints.requirements.some((r) => r.loadoutId === 'TORCH_PURGER' && r.mandatory),
    ).toBe(true);

    const noTorch = {
      L: 'FOREMAN_CUTTER' as const,
      Z: 'HEAVY_RIVETER' as const,
      G: 'ROTARY_AUTOCANNON' as const,
      D: 'BREACH_SAW' as const,
      N: 'CEM_OPERATOR' as const,
    };

    expect(validateSquadLoadout(noTorch, purgeMission).valid).toBe(false);
    expect(validateSquadLoadout(noTorch, killMission).valid).toBe(true);

    const enforced = enforceMissionSquadRequirements(noTorch, purgeMission);
    expect(Object.values(enforced)).toContain('TORCH_PURGER');
    expect(validateSquadLoadout(enforced, purgeMission).valid).toBe(true);
  });

  it('random squad generation always satisfies minimum mission requirements across many seeds', () => {
    const purgeMission = REFERENCE_MISSIONS[0];
    const killMission = REFERENCE_MISSIONS[1];

    for (let s = 1; s <= 40; s++) {
      const rngPurge = createRng(s);
      const squadPurge = generateRandomSquadLoadout(purgeMission, () => rngPurge.next());
      const rolesPurge = SQUAD_SLOTS.map((slot) => squadPurge[slot.code]);
      expect(rolesPurge).toContain('TORCH_PURGER');
      expect(rolesPurge).toContain('FOREMAN_CUTTER');
      expect(rolesPurge.filter((r) => r === 'CEM_OPERATOR').length).toBeLessThanOrEqual(1);
      expect(validateSquadLoadout(squadPurge, purgeMission).valid).toBe(true);

      const rngKill = createRng(s + 100);
      const squadKill = generateRandomSquadLoadout(killMission, () => rngKill.next());
      const rolesKill = SQUAD_SLOTS.map((slot) => squadKill[slot.code]);
      expect(rolesKill).toContain('FOREMAN_CUTTER');
      expect(validateSquadLoadout(squadKill, killMission).valid).toBe(true);
    }
  });

  it('deploys custom squad loadouts in startMission while enforcing PURGE_ROOM torch requirement', () => {
    const customWithoutTorch = {
      L: 'CEM_OPERATOR' as const,
      Z: 'DUAL_SHEARS' as const,
      G: 'RAM_SHIELD' as const,
      D: 'BREACH_SAW' as const,
      N: 'ROTARY_AUTOCANNON' as const,
    };

    // Contrat II (KILL_COUNT): garde exactement la composition personnalisée
    const rng2 = createRng(9);
    const m2 = startMission(
      createInitialState(1, REFERENCE_MISSIONS[1]),
      1,
      false,
      { rng: () => rng2.next() },
      undefined,
      undefined,
      undefined,
      customWithoutTorch,
    ).state;
    expect(m2.salvagers[0].role).toBe('CEM_OP');
    expect(m2.salvagers[1].melee).toBe('DUAL_SHEARS');
    expect(m2.salvagers[2].melee).toBe('PNEUMATIC_RAM');
    expect(m2.salvagers[3].melee).toBe('BREACH_SAW');
    expect(m2.salvagers[4].ranged).toBe('ROTARY_AUTOCANNON');

    // Contrat I (PURGE_ROOM): impose automatiquement un Chalumeau Purgeur à l'emplacement Z
    const m1 = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 12,
      customLoadouts: customWithoutTorch,
    }).state;
    expect(m1.salvagers.some((m) => m.isTorch)).toBe(true);
  });

  it('torchLost only marks PURGE_ROOM objectiveImpossible when the last living torch dies', () => {
    const rng3 = createRng(3);
    const base = startMission(
      createInitialState(0, REFERENCE_MISSIONS[0]),
      0,
      false,
      { rng: () => rng3.next() },
      undefined,
      undefined,
      undefined,
      { Z: 'TORCH_PURGER', D: 'TORCH_PURGER' },
    ).state;
    const zora = { ...base.salvagers[1], alive: false };
    const withOneTorchLeft = {
      ...base,
      salvagers: base.salvagers.map((m) => (m.id === zora.id ? zora : m)),
    };
    const stillPlaying = evaluateEndConditions(withOneTorchLeft, {
      type: 'SALVAGER_DEATH',
      salvager: zora,
    });
    expect(stillPlaying.phase).not.toBe('GAMEOVER');
    expect(stillPlaying.objectiveImpossible).not.toBe(true);

    const dax = { ...withOneTorchLeft.salvagers[3], alive: false };
    const noTorchLeft = {
      ...withOneTorchLeft,
      salvagers: withOneTorchLeft.salvagers.map((m) => (m.id === dax.id ? dax : m)),
    };
    const impossible = evaluateEndConditions(noTorchLeft, {
      type: 'SALVAGER_DEATH',
      salvager: dax,
    });
    expect(impossible.phase).toBe('SALVAGERS');
    expect(impossible.gameOver).toBeNull();
    expect(impossible.objectiveImpossible).toBe(true);
    expect(impossible.objectiveImpossibleReason).toBe('TORCH_LOST');
  });

  it('parses valid saved loadout maps and ignores corrupted values', () => {
    expect(parseSquadLoadoutConfig({ L: 'CEM_OPERATOR', Z: 'BOGUS' })).toEqual({
      L: 'CEM_OPERATOR',
    });
    expect(parseSquadLoadoutConfig({ Z: 'UNKNOWN' })).toBeNull();
    expect(resolveSquadTemplates(REFERENCE_MISSIONS[1], null).length).toBe(5);
  });
});
