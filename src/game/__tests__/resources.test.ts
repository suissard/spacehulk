import { describe, expect, it } from 'vitest';
import { generateMissionLoot, normalizeLootItems } from '../loot';
import { getProceduralMission } from '../missions';
import {
  MAX_RESOURCE_STACK,
  RARITY_DEFS,
  RARITY_ORDER,
  addExtractedResources,
  createEmptyResourceState,
  getLootRarity,
  mergeResourceStates,
  parseResourceState,
  pickRarity,
  totalsByRarity,
} from '../resources';

describe('ressources à quatre raretés', () => {
  it('définit Basique, Rare, Épique, Légendaire avec des poids décroissants', () => {
    expect(RARITY_ORDER.map((r) => RARITY_DEFS[r].label)).toEqual([
      'Basique',
      'Rare',
      'Épique',
      'Légendaire',
    ]);
    const weights = RARITY_ORDER.map((r) => RARITY_DEFS[r].weight);
    expect([...weights].sort((a, b) => b - a)).toEqual(weights);
    expect(pickRarity(0)).toBe('BASIC');
    expect(pickRarity(0.9999)).toBe('LEGENDARY');
    expect(pickRarity(Number.NaN)).toBe('BASIC');
  });

  it('attribue une rareté déterministe au butin généré, sans changer sa nature ni sa position', () => {
    for (let n = 1; n <= 30; n += 1) {
      const mission = getProceduralMission(n);
      const a = generateMissionLoot(mission, 7);
      const b = generateMissionLoot(mission, 7);
      expect(a).toEqual(b);
      for (const item of a) expect(RARITY_ORDER).toContain(item.rarity);
    }
  });

  it('accepte les anciennes sauvegardes sans rareté (Basique) et rejette une rareté inconnue', () => {
    const items = normalizeLootItems([
      { id: 'a', kind: 'RELIC', x: 1, y: 2 },
      { id: 'b', kind: 'SAMPLE', x: 3, y: 4, rarity: 'EPIC' },
      { id: 'c', kind: 'SAMPLE', x: 3, y: 4, rarity: 'MYTHIQUE' },
    ]);
    expect(items.map(getLootRarity)).toEqual(['BASIC', 'EPIC', 'BASIC']);
  });

  it('cumule le stock par nature et rareté, borné et fusionnable', () => {
    const { next, gains } = addExtractedResources(createEmptyResourceState(), [
      { kind: 'RELIC', rarity: 'LEGENDARY' },
      { kind: 'SAMPLE' },
      { kind: 'SAMPLE', rarity: 'BASIC' },
    ]);
    expect(next.stock.RELIC.LEGENDARY).toBe(1);
    expect(next.stock.SAMPLE.BASIC).toBe(2);
    expect(gains[0]).toEqual({ kind: 'RELIC', rarity: 'LEGENDARY', quantity: 1 });
    expect(totalsByRarity(next)).toEqual({ BASIC: 2, RARE: 0, EPIC: 0, LEGENDARY: 1 });

    const parsed = parseResourceState({
      stock: { SAMPLE: { BASIC: 1e9, RARE: -4, EPIC: 'x' }, UNKNOWN: { BASIC: 3 } },
    });
    expect(parsed.stock.SAMPLE).toEqual({
      BASIC: MAX_RESOURCE_STACK,
      RARE: 0,
      EPIC: 0,
      LEGENDARY: 0,
    });
    expect(mergeResourceStates(next, parsed).stock.SAMPLE.BASIC).toBe(MAX_RESOURCE_STACK);
  });
});
