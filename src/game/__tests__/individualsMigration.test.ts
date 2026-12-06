import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SLOT_CODES,
  INDIVIDUAL_ROSTER_VERSION,
  assignPoolIndividualToSlot,
  buildAffinitiesByCode,
  createDefaultIndividualsState,
  deriveAccountIndividualsState,
  generateIndividual,
  parseAndMigrateIndividualsState,
  rotateIndividualPool,
  syncIndividualNamesFromPaint,
} from '../individuals';
import { SQUAD_SLOTS } from '../missions';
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

  it('aligne DEFAULT_SLOT_CODES sur SQUAD_SLOTS et génère des individus + affinités pour D et N (A22)', () => {
    const expectedCodes = SQUAD_SLOTS.map((slot) => slot.code);
    expect(DEFAULT_SLOT_CODES).toEqual(expectedCodes);
    expect(DEFAULT_SLOT_CODES).toEqual(['L', 'Z', 'G', 'D', 'N']);

    const state = createDefaultIndividualsState(2026);
    expect(Object.keys(state.assignedByCode)).toEqual(expectedCodes);
    expect(state.assignedByCode.D).toBeDefined();
    expect(state.assignedByCode.N).toBeDefined();
    expect(state.assignedByCode.A).toBeUndefined();
    expect(state.assignedByCode.C).toBeUndefined();

    const affinities = buildAffinitiesByCode(state, {
      L: state.assignedByCode.L?.preferredLoadoutId ?? 'FOREMAN_CUTTER',
      Z: state.assignedByCode.Z?.preferredLoadoutId ?? 'HEAVY_RIVETER',
      G: state.assignedByCode.G?.preferredLoadoutId ?? 'TORCH_PURGER',
      D: state.assignedByCode.D?.preferredLoadoutId ?? 'HEAVY_RIVETER',
      N: state.assignedByCode.N?.preferredLoadoutId ?? 'HEAVY_RIVETER',
    });
    expect(affinities.D?.individualId).toBe(state.assignedByCode.D?.id);
    expect(affinities.N?.individualId).toBe(state.assignedByCode.N?.id);

    const withLegacyNames = parseAndMigrateIndividualsState(null, DEFAULT_SLOT_CODES, {
      D: 'Dax Perso',
      N: 'Nori Perso',
    });
    expect(withLegacyNames.assignedByCode.D?.name).toBe('Dax Perso');
    expect(withLegacyNames.assignedByCode.N?.name).toBe('Nori Perso');
  });

  it('migre une sauvegarde v1 réelle (A/C → D/N) sans perdre aucun individu, ignore les codes inconnus et reste idempotente (A22)', () => {
    const indL = { ...generateIndividual(101), name: 'Lask Perso' };
    const indZ = { ...generateIndividual(102), name: 'Zora Perso' };
    const indG = { ...generateIndividual(103), name: 'Gordo Perso' };
    const indA = { ...generateIndividual(104), name: 'Dax V1' };
    const indC = { ...generateIndividual(105), name: 'Nori V1' };
    const indUnknown = { ...generateIndividual(106), name: 'Fantôme' };
    const pool = [generateIndividual(201), generateIndividual(202)];

    const v1Save = {
      version: 1,
      baseSeed: 98765,
      rotationEpoch: 3,
      assignedByCode: {
        L: indL,
        Z: indZ,
        G: indG,
        A: indA,
        C: indC,
        X_UNKNOWN: indUnknown,
      },
      pool,
    };

    const migrated = parseAndMigrateIndividualsState(JSON.stringify(v1Save));
    expect(INDIVIDUAL_ROSTER_VERSION).toBe(2);
    expect(migrated.version).toBe(2);
    expect(migrated.baseSeed).toBe(98765);
    expect(migrated.rotationEpoch).toBe(3);
    expect(Object.keys(migrated.assignedByCode)).toEqual(['L', 'Z', 'G', 'D', 'N']);
    expect(migrated.assignedByCode.L.id).toBe(indL.id);
    expect(migrated.assignedByCode.Z.id).toBe(indZ.id);
    expect(migrated.assignedByCode.G.id).toBe(indG.id);
    expect(migrated.assignedByCode.D.id).toBe(indA.id);
    expect(migrated.assignedByCode.D.name).toBe('Dax V1');
    expect(migrated.assignedByCode.N.id).toBe(indC.id);
    expect(migrated.assignedByCode.N.name).toBe('Nori V1');
    expect(migrated.assignedByCode.A).toBeUndefined();
    expect(migrated.assignedByCode.C).toBeUndefined();
    expect(migrated.assignedByCode.X_UNKNOWN).toBeUndefined();
    expect(migrated.pool.map((p) => p.id)).toEqual(pool.map((p) => p.id));

    // Idempotence : relire un état déjà migré en v2 produit exactement le même résultat.
    const secondPass = parseAndMigrateIndividualsState(JSON.stringify(migrated));
    expect(secondPass).toEqual(migrated);
  });

  it('migre un vivier localStorage existant contenant palette sans perdre ni noms ni affectations (A4)', () => {
    const base = rotateIndividualPool(rotateIndividualPool(createDefaultIndividualsState(4242)));
    const firstPoolRecruit = base.pool[0];
    const withRecruit = assignPoolIndividualToSlot(base, 'Z', firstPoolRecruit.id);
    const customSaved = {
      ...withRecruit,
      assignedByCode: {
        ...withRecruit.assignedByCode,
        L: {
          ...withRecruit.assignedByCode.L,
          name: 'Caporal Varn',
          palette: { armor: '#123456', visor: '#abcdef' },
        },
        Z: {
          ...withRecruit.assignedByCode.Z,
          name: 'Zora Custom',
          palette: { armor: '#654321' },
        },
      },
      pool: withRecruit.pool.map((ind, idx) =>
        idx === 0 ? { ...ind, palette: { armor: '#999999' } } : ind,
      ),
    };

    const migrated = parseAndMigrateIndividualsState(JSON.stringify(customSaved));
    expect(migrated.rotationEpoch).toBe(withRecruit.rotationEpoch);
    expect(migrated.assignedByCode.L.name).toBe('Caporal Varn');
    expect(migrated.assignedByCode.Z.id).toBe(firstPoolRecruit.id);
    expect(migrated.assignedByCode.Z.name).toBe('Zora Custom');
    expect('palette' in migrated.assignedByCode.L).toBe(false);
    expect('palette' in migrated.assignedByCode.Z).toBe(false);
    expect('palette' in migrated.pool[0]).toBe(false);

    const synced = syncIndividualNamesFromPaint(migrated, {
      L: 'Sergent Varn Renommé',
      Z: 'Zora Custom',
    });
    expect(synced.assignedByCode.L.name).toBe('Sergent Varn Renommé');
    expect(synced.assignedByCode.Z.name).toBe('Zora Custom');
  });

  it('dérive un vivier déterministe par compte et compteur de contrats (A4)', () => {
    const a1 = deriveAccountIndividualsState('pb-user-42', 3, { L: 'Chef Kael' });
    const a2 = deriveAccountIndividualsState('pb-user-42', 3, { L: 'Chef Kael' });
    const nextContract = deriveAccountIndividualsState('pb-user-42', 4);
    const otherUser = deriveAccountIndividualsState('pb-user-99', 3);

    expect(a2).toEqual(a1);
    expect(a1.assignedByCode.L.name).toBe('Chef Kael');
    expect(nextContract.baseSeed).toBe(a1.baseSeed);
    expect(nextContract.rotationEpoch).toBe(4);
    expect(nextContract.pool.map((p) => p.id)).not.toEqual(a1.pool.map((p) => p.id));
    expect(otherUser.baseSeed).not.toBe(a1.baseSeed);
  });
});
