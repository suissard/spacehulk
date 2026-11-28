import { describe, expect, it } from 'vitest';
import { applyGameAction, createInitialState, startMission } from '../engine';
import { MISSIONS, SQUAD_SLOTS } from '../missions';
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

  it('requires HEAVY_FLAMER on PURGE_ROOM missions and flags invalid compositions', () => {
    const purgeMission = MISSIONS[0]; // PURGE_ROOM
    const killMission = MISSIONS[1]; // KILL_COUNT

    const purgeConstraints = getMissionSquadConstraints(purgeMission);
    expect(purgeConstraints.requirements.some((r) => r.loadoutId === 'HEAVY_FLAMER' && r.mandatory)).toBe(true);

    const noFlamer = {
      L: 'SERGEANT_SWORD' as const,
      Z: 'STORM_BOLTER' as const,
      G: 'ASSAULT_CANNON' as const,
      D: 'CHAINFIST' as const,
      N: 'LIBRARIAN' as const,
    };

    expect(validateSquadLoadout(noFlamer, purgeMission).valid).toBe(false);
    expect(validateSquadLoadout(noFlamer, killMission).valid).toBe(true);

    const enforced = enforceMissionSquadRequirements(noFlamer, purgeMission);
    expect(Object.values(enforced)).toContain('HEAVY_FLAMER');
    expect(validateSquadLoadout(enforced, purgeMission).valid).toBe(true);
  });

  it('random squad generation always satisfies minimum mission requirements across many seeds', () => {
    const purgeMission = MISSIONS[0];
    const killMission = MISSIONS[1];

    for (let s = 1; s <= 40; s++) {
      const rngPurge = createRng(s);
      const squadPurge = generateRandomSquadLoadout(purgeMission, () => rngPurge.next());
      const rolesPurge = SQUAD_SLOTS.map((slot) => squadPurge[slot.code]);
      expect(rolesPurge).toContain('HEAVY_FLAMER');
      expect(rolesPurge).toContain('SERGEANT_SWORD');
      expect(rolesPurge.filter((r) => r === 'LIBRARIAN').length).toBeLessThanOrEqual(1);
      expect(validateSquadLoadout(squadPurge, purgeMission).valid).toBe(true);

      const rngKill = createRng(s + 100);
      const squadKill = generateRandomSquadLoadout(killMission, () => rngKill.next());
      const rolesKill = SQUAD_SLOTS.map((slot) => squadKill[slot.code]);
      expect(rolesKill).toContain('SERGEANT_SWORD');
      expect(validateSquadLoadout(squadKill, killMission).valid).toBe(true);
    }
  });

  it('deploys custom squad loadouts in startMission while enforcing PURGE_ROOM flamer requirement', () => {
    const customWithoutFlamer = {
      L: 'LIBRARIAN' as const,
      Z: 'LIGHTNING_CLAWS' as const,
      G: 'THUNDER_HAMMER' as const,
      D: 'CHAINFIST' as const,
      N: 'ASSAULT_CANNON' as const,
    };

    // Mission II (KILL_COUNT): garde exactement la composition personnalisée
    const rng2 = createRng(9);
    const m2 = startMission(
      createInitialState(1),
      1,
      false,
      { rng: () => rng2.next() },
      undefined,
      undefined,
      undefined,
      customWithoutFlamer,
    ).state;
    expect(m2.marines[0].role).toBe('LIBRARIAN');
    expect(m2.marines[1].melee).toBe('LIGHTNING_CLAWS');
    expect(m2.marines[2].melee).toBe('THUNDER_HAMMER');
    expect(m2.marines[3].melee).toBe('CHAINFIST');
    expect(m2.marines[4].ranged).toBe('ASSAULT_CANNON');

    // Mission I (PURGE_ROOM): impose automatiquement un Lance-Flammes Lourd à l'emplacement Z
    const m1 = applyGameAction(createInitialState(0), {
      type: 'START_MISSION',
      missionIndex: 0,
      timerEnabled: false,
      seed: 12,
      customLoadouts: customWithoutFlamer,
    }).state;
    expect(m1.marines.some((m) => m.isFlamer)).toBe(true);
  });

  it('flamerLost only ends PURGE_ROOM defeat when the last living flamer dies', () => {
    const rng3 = createRng(3);
    const base = startMission(
      createInitialState(0),
      0,
      false,
      { rng: () => rng3.next() },
      undefined,
      undefined,
      undefined,
      { Z: 'HEAVY_FLAMER', D: 'HEAVY_FLAMER' },
    ).state;
    const zael = { ...base.marines[1], alive: false };
    const withOneFlamerLeft = {
      ...base,
      marines: base.marines.map((m) => (m.id === zael.id ? zael : m)),
    };
    const stillPlaying = evaluateEndConditions(withOneFlamerLeft, {
      type: 'MARINE_DEATH',
      marine: zael,
    });
    expect(stillPlaying.phase).not.toBe('GAMEOVER');

    const deino = { ...withOneFlamerLeft.marines[3], alive: false };
    const noFlamerLeft = {
      ...withOneFlamerLeft,
      marines: withOneFlamerLeft.marines.map((m) => (m.id === deino.id ? deino : m)),
    };
    const lost = evaluateEndConditions(noFlamerLeft, {
      type: 'MARINE_DEATH',
      marine: deino,
    });
    expect(lost.phase).toBe('GAMEOVER');
    expect(lost.gameOver?.victory).toBe(false);
  });

  it('parses valid saved loadout maps and ignores corrupted values', () => {
    expect(parseSquadLoadoutConfig({ L: 'LIBRARIAN', Z: 'BOGUS' })).toEqual({ L: 'LIBRARIAN' });
    expect(parseSquadLoadoutConfig({ Z: 'UNKNOWN' })).toBeNull();
    expect(resolveSquadTemplates(MISSIONS[1], null).length).toBe(5);
  });
});
