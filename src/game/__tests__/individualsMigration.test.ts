import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SLOT_CODES,
  assignPoolIndividualToSlot,
  buildAffinitiesByCode,
  createDefaultIndividualsState,
  parseAndMigrateIndividualsState,
  rotateIndividualPool,
} from '../individuals';
import { parseSquadLoadoutConfig } from '../squad';

describe('migration et vivier des individus', () => {
  it('migre une sauvegarde sans individus en générant un vivier déterministe et en préservant les noms personnalisés', () => {
    const migrated = parseAndMigrateIndividualsState(null, DEFAULT_SLOT_CODES, {
      L: 'Sergent Vane',
      Z: 'Brann',
    });

    expect(Object.keys(migrated.assignedByCode)).toEqual(DEFAULT_SLOT_CODES);
    expect(migrated.assignedByCode.L.name).toBe('Sergent Vane');
    expect(migrated.assignedByCode.Z.name).toBe('Brann');
    expect(migrated.pool.length).toBe(6);
  });

  it('tolère un JSON corrompu ou un rôle/arme inconnu sans lever d’erreur', () => {
    const legacyWithUnknownWeapon = {
      version: 1,
      baseSeed: 42,
      rotationEpoch: 2,
      assignedByCode: {
        L: {
          id: 'ind-legacy',
          seed: 99,
          name: 'Kael',
          affinities: [
            { loadoutId: 'OBSOLETE_ROLE_XYZ', rangedHitMod: 1, meleeMod: 0 },
            { loadoutId: 'HEAVY_RIVETER', rangedHitMod: 1, meleeMod: 0 },
          ],
        },
      },
      pool: [],
    };

    const parsed = parseAndMigrateIndividualsState(legacyWithUnknownWeapon, DEFAULT_SLOT_CODES);
    expect(parsed.assignedByCode.L.name).toBe('Kael');
    expect(parsed.assignedByCode.L.affinities.some((a) => (a.loadoutId as string) === 'OBSOLETE_ROLE_XYZ')).toBe(false);
    expect(parsed.assignedByCode.L.affinities[0].loadoutId).toBe('HEAVY_RIVETER');
    expect(parsed.pool.length).toBe(6);

    const corrupted = parseAndMigrateIndividualsState('{bad-json', DEFAULT_SLOT_CODES);
    expect(Object.keys(corrupted.assignedByCode)).toEqual(DEFAULT_SLOT_CODES);

    // Vérifie aussi que squad_loadout tolère un rôle inconnu
    const legacyLoadout = parseSquadLoadoutConfig({ L: 'UNKNOWN_ROLE_99', Z: 'TORCH_PURGER' });
    expect(legacyLoadout).toEqual({ Z: 'TORCH_PURGER' });
  });

  it('permet de recruter une recrue du vivier sur un emplacement et de faire tourner le vivier', () => {
    const initial = createDefaultIndividualsState(777);
    const firstRecruit = initial.pool[0];
    const previousLeader = initial.assignedByCode.L;

    const swapped = assignPoolIndividualToSlot(initial, 'L', firstRecruit.id);
    expect(swapped.assignedByCode.L.id).toBe(firstRecruit.id);
    expect(swapped.pool.some((p) => p.id === previousLeader.id)).toBe(true);

    const rotated = rotateIndividualPool(swapped);
    expect(rotated.rotationEpoch).toBe(initial.rotationEpoch + 1);
    expect(rotated.pool).toHaveLength(6);
    expect(rotated.pool[0].id).not.toBe(initial.pool[0].id);

    const affMap = buildAffinitiesByCode(rotated, { L: firstRecruit.preferredLoadoutId });
    expect(affMap.L.individualId).toBe(firstRecruit.id);
  });
});
