import { describe, expect, it } from 'vitest';
import { ARMOR_CATALOG, ARMOR_ORDER } from '../../../game/armors';
import { ENEMY_PRESETS } from '../../../game/enemyProfile';
import { RANGED_WEAPONS } from '../../../game/weapons';
import { D100_MELEE_WEAPONS } from '../../../game/d100/catalogs';
import {
  buildEncyclopediaEntries,
  filterAndSortEncyclopediaEntries,
} from '../encyclopediaModel';

describe('encyclopediaModel — transformation pure des catalogues', () => {
  const entries = buildEncyclopediaEntries();

  it('correspond exactement aux catalogues réels sans oubli ni entrée fantôme', () => {
    const rangedCount = Object.keys(RANGED_WEAPONS).length;
    const meleeCount = Object.keys(D100_MELEE_WEAPONS).length;
    const armorCount = ARMOR_ORDER.length;
    const monsterCount = ENEMY_PRESETS.length;

    const weapons = entries.filter((e) => e.category === 'weapon');
    const armors = entries.filter((e) => e.category === 'armor');
    const monsters = entries.filter((e) => e.category === 'monster');

    expect(weapons).toHaveLength(rangedCount + meleeCount);
    expect(armors).toHaveLength(armorCount);
    expect(monsters).toHaveLength(monsterCount);
    expect(entries).toHaveLength(rangedCount + meleeCount + armorCount + monsterCount);

    for (const id of Object.keys(RANGED_WEAPONS)) {
      expect(entries.some((e) => e.id === `weapon:${id}`)).toBe(true);
    }
    for (const id of Object.keys(D100_MELEE_WEAPONS)) {
      expect(entries.some((e) => e.id === `weapon:${id.toUpperCase()}`)).toBe(true);
    }
    for (const id of ARMOR_ORDER) {
      expect(entries.some((e) => e.id === `armor:${id}`)).toBe(true);
    }
    for (const preset of ENEMY_PRESETS) {
      expect(entries.some((e) => e.id === `monster:${preset.id}`)).toBe(true);
    }
  });

  it('fournit un nom, une référence de sprite et des statistiques normalisées pour chaque entrée', () => {
    const ids = new Set<string>();
    for (const entry of entries) {
      expect(entry.id.trim().length).toBeGreaterThan(0);
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);

      expect(entry.name.trim().length).toBeGreaterThan(0);
      expect(entry.categoryLabel.trim().length).toBeGreaterThan(0);
      expect(entry.summary.trim().length).toBeGreaterThan(0);
      expect(entry.sprite).toBeDefined();
      if (entry.sprite.kind === 'salvager-loadout') {
        expect(entry.sprite.loadoutId.length).toBeGreaterThan(0);
      } else {
        expect(entry.sprite.spec.bodyId.length).toBeGreaterThan(0);
      }

      expect(entry.primaryStats.length).toBeGreaterThan(0);
      for (const stat of entry.primaryStats) {
        expect(stat.label.trim().length).toBeGreaterThan(0);
        expect(stat.value.trim().length).toBeGreaterThan(0);
      }
      expect(entry.detailSections.length).toBeGreaterThan(0);
    }
  });

  it('reflète fidèlement les valeurs des catalogues sans divergence', () => {
    const riveter = entries.find((e) => e.id === 'weapon:HEAVY_RIVETER');
    expect(riveter?.name).toBe(RANGED_WEAPONS.HEAVY_RIVETER.name);
    expect(riveter?.priceCredits).toBe(0);

    const colosse = entries.find((e) => e.id === 'armor:SUPER_HEAVY');
    expect(colosse?.name).toBe(ARMOR_CATALOG.SUPER_HEAVY.name);
    expect(colosse?.priceCredits).toBe(ARMOR_CATALOG.SUPER_HEAVY.price);
    expect(colosse?.primaryStats.some((s) => s.label === 'Points d’Action' && s.value === '3')).toBe(
      true,
    );

    const mother = entries.find((e) => e.id === 'monster:mycelium_mother');
    expect(mother?.name).toBe('Mycète-Mère');
    expect(
      mother?.primaryStats.some((s) => s.label === 'Coups pour tuer' && s.value === '2 touches simultanées'),
    ).toBe(true);
  });

  it('filtre par catégorie, recherche sans accent/casse et trie correctement', () => {
    const filteredMonsters = filterAndSortEncyclopediaEntries(entries, {
      category: 'monster',
      query: 'mycete',
      sort: 'catalog',
    });
    expect(filteredMonsters.map((e) => e.id)).toEqual(['monster:mycelium_mother']);

    const sortedByName = filterAndSortEncyclopediaEntries(entries, {
      category: 'armor',
      query: '',
      sort: 'name',
    });
    expect(sortedByName.map((e) => e.name)).toEqual(
      [...sortedByName.map((e) => e.name)].sort((a, b) => a.localeCompare(b, 'fr')),
    );

    const sortedByCost = filterAndSortEncyclopediaEntries(entries, {
      category: 'armor',
      query: '',
      sort: 'cost',
    });
    expect(sortedByCost[0].priceCredits).toBe(0);
    expect(sortedByCost[sortedByCost.length - 1].priceCredits).toBe(40);
  });
});
