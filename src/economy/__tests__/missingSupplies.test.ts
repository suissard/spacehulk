import { describe, expect, it } from 'vitest';
import { ALL_LOADOUT_IDS } from '../../game/individuals';
import { getProceduralMission } from '../../game/missions';
import { computeMissingSupplies } from '../deployment';
import { getKitDef } from '../kits';
import { getArmorKitDef } from '../armors';

const mission = getProceduralMission(8);

describe('computeMissingSupplies (bouton « Tout acheter »)', () => {
  it('liste les dotations absentes du stock et leur coût total', () => {
    const loadouts = {
      L: 'FOREMAN_CUTTER',
      Z: 'TORCH_PURGER',
      G: 'TORCH_PURGER',
      D: 'HEAVY_RIVETER',
      N: 'HEAVY_RIVETER',
    } as const;
    const missing = computeMissingSupplies(
      mission,
      loadouts,
      { L: 'MEDIUM', Z: 'MEDIUM', G: 'MEDIUM', D: 'MEDIUM', N: 'MEDIUM' },
      ALL_LOADOUT_IDS,
      { TORCH_PURGER: 0 },
      {},
    );
    const torch = missing.kits.find((k) => k.id === 'TORCH_PURGER');
    // Un éventuel prêt de contrat couvre le minimum imposé ; le reste est à acheter.
    expect(torch?.quantity ?? 0).toBeGreaterThanOrEqual(1);
    expect(missing.total).toBe(
      missing.kits.reduce((s, l) => s + l.quantity * getKitDef(l.id)!.price, 0) +
        missing.armors.reduce((s, l) => s + l.quantity * getArmorKitDef(l.id)!.price, 0),
    );
  });

  it('ne manque rien quand le stock couvre tout', () => {
    const loadouts = {
      L: 'FOREMAN_CUTTER',
      Z: 'TORCH_PURGER',
      G: 'HEAVY_RIVETER',
      D: 'HEAVY_RIVETER',
      N: 'HEAVY_RIVETER',
    } as const;
    const missing = computeMissingSupplies(
      mission,
      loadouts,
      null,
      ALL_LOADOUT_IDS,
      { TORCH_PURGER: 5 },
      { HEAVY: 5, LIGHT: 5, SUPER_HEAVY: 5 },
    );
    expect(missing.count).toBe(0);
    expect(missing.total).toBe(0);
  });

  it('compte les armures consommables manquantes', () => {
    const loadouts = {
      L: 'FOREMAN_CUTTER',
      Z: 'HEAVY_RIVETER',
      G: 'HEAVY_RIVETER',
      D: 'HEAVY_RIVETER',
      N: 'HEAVY_RIVETER',
    } as const;
    const missing = computeMissingSupplies(
      mission,
      loadouts,
      { Z: 'HEAVY', G: 'HEAVY' },
      ALL_LOADOUT_IDS,
      {},
      {},
    );
    expect(missing.armors.find((a) => a.id === 'HEAVY')?.quantity).toBe(2);
  });

  it('ignore une mécanique non appliquée (stock null) et les formations', () => {
    const loadouts = { Z: 'TORCH_PURGER' } as const;
    expect(
      computeMissingSupplies(mission, loadouts, { Z: 'HEAVY' }, ALL_LOADOUT_IDS, null, null).count,
    ).toBe(0);
    expect(
      computeMissingSupplies(
        { ...mission, isTutorial: true },
        loadouts,
        null,
        ALL_LOADOUT_IDS,
        {},
        {},
      ).count,
    ).toBe(0);
  });
});
