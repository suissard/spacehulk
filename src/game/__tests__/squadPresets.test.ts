import { describe, expect, it } from 'vitest';
import {
  MAX_SQUAD_PRESETS,
  parseSquadPresets,
  removeSquadPreset,
  upsertSquadPreset,
  type SquadPreset,
} from '../squadPresets';

const base = {
  loadouts: { L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER' },
  armors: { Z: 'HEAVY' },
} as const;

describe('modèles d’équipement', () => {
  it('enregistre, remplace par nom (casse ignorée) et supprime', () => {
    const first = upsertSquadPreset([], { name: 'Purge', ...base }, new Date(1000));
    if ('error' in first) throw new Error(first.error);
    expect(first.presets).toHaveLength(1);
    expect(first.replaced).toBe(false);

    const again = upsertSquadPreset(first.presets, {
      name: '  purge ',
      loadouts: { L: 'HEAVY_RIVETER' },
      armors: {},
    });
    if ('error' in again) throw new Error(again.error);
    expect(again.replaced).toBe(true);
    expect(again.presets).toHaveLength(1);
    expect(again.presets[0].loadouts.L).toBe('HEAVY_RIVETER');
    expect(again.presets[0].id).toBe(first.presets[0].id);

    expect(removeSquadPreset(again.presets, again.presets[0].id)).toEqual([]);
  });

  it('refuse une composition vide et respecte le plafond', () => {
    expect('error' in upsertSquadPreset([], { name: 'x', loadouts: {}, armors: {} })).toBe(true);
    let presets: SquadPreset[] = [];
    for (let i = 0; i < MAX_SQUAD_PRESETS; i += 1) {
      const r = upsertSquadPreset(presets, { name: `M${i}`, ...base }, new Date(i));
      if ('error' in r) throw new Error(r.error);
      presets = r.presets;
    }
    expect('error' in upsertSquadPreset(presets, { name: 'trop', ...base })).toBe(true);
  });

  it('parse défensivement le stockage (entrées corrompues, doublons, armes inconnues)', () => {
    const parsed = parseSquadPresets([
      { id: 'a', name: 'A', loadouts: { L: 'FOREMAN_CUTTER', Z: 'NOPE' }, armors: { Z: 'BAD' } },
      { id: 'a', name: 'doublon', loadouts: { L: 'FOREMAN_CUTTER' } },
      { id: 'b', name: 'vide', loadouts: { Z: 'NOPE' } },
      null,
      'texte',
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].loadouts).toEqual({ L: 'FOREMAN_CUTTER' });
    expect(parsed[0].armors).toEqual({});
    expect(parseSquadPresets('pas un tableau')).toEqual([]);
  });
});
