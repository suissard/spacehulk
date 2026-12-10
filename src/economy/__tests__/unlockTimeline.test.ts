import { describe, expect, it } from 'vitest';
import { KIT_CATALOG } from '../kits';
import { ARMOR_ORDER } from '../../game/armors';
import { SHOP_CATALOG } from '../../game/shop';
import { ROLE_UNLOCK_SCHEDULE } from '../../game/unlocks';
import {
  UNLOCK_CATEGORY_ORDER,
  buildUnlockTimeline,
  formatContractsLabel,
  getDefaultUnlockTimelineCatalogs,
  getNextTimelineMilestone,
  getTimelinePreviewItems,
} from '../unlockTimeline';
import { MELEE_WEAPONS_CATALOG, RANGED_WEAPONS } from '../../game/weapons';

describe('buildUnlockTimeline', () => {
  it('agrège chaque objet des catalogues exactement une fois (aucun oubli, aucun doublon)', () => {
    const timeline = buildUnlockTimeline({ completedContracts: 0 });
    const shopCosmetics = SHOP_CATALOG.filter(
      (item) => item.category === 'armes' || item.category === 'apparences',
    );
    const expectedTotal =
      ROLE_UNLOCK_SCHEDULE.length +
      Object.keys(RANGED_WEAPONS).length +
      MELEE_WEAPONS_CATALOG.length +
      ARMOR_ORDER.length +
      KIT_CATALOG.length +
      shopCosmetics.length;

    expect(timeline.length).toBe(expectedTotal);
    expect(timeline.length).toBe(65);

    const uniqueIds = new Set(timeline.map((item) => item.id));
    expect(uniqueIds.size).toBe(expectedTotal);

    const byCategory = (cat: string) =>
      timeline.filter((item) => item.category === cat).map((item) => item.sourceId);

    expect(new Set(byCategory('role'))).toEqual(
      new Set(ROLE_UNLOCK_SCHEDULE.map((r) => r.loadoutId)),
    );
    expect(new Set(byCategory('ranged'))).toEqual(new Set(Object.keys(RANGED_WEAPONS)));
    expect(new Set(byCategory('melee'))).toEqual(
      new Set(MELEE_WEAPONS_CATALOG.map((m) => m.id)),
    );
    expect(new Set(byCategory('armor'))).toEqual(new Set(ARMOR_ORDER));
    expect(new Set(byCategory('kit'))).toEqual(new Set(KIT_CATALOG.map((k) => k.loadoutId)));
    expect(new Set(byCategory('cosmetic'))).toEqual(new Set(shopCosmetics.map((c) => c.id)));
  });

  it('trie de manière stable et déterministe par contrats requis, catégorie puis nom', () => {
    const a = buildUnlockTimeline({ completedContracts: 2 });
    const b = buildUnlockTimeline({ completedContracts: 2 });
    expect(a).toEqual(b);

    const catRank = new Map(UNLOCK_CATEGORY_ORDER.map((cat, idx) => [cat, idx]));
    for (let i = 1; i < a.length; i += 1) {
      const prev = a[i - 1];
      const curr = a[i];
      expect(prev.requiredContracts).toBeLessThanOrEqual(curr.requiredContracts);
      if (prev.requiredContracts === curr.requiredContracts) {
        const prevRank = catRank.get(prev.category)!;
        const currRank = catRank.get(curr.category)!;
        expect(prevRank).toBeLessThanOrEqual(currRank);
        if (prevRank === currRank) {
          expect(prev.name.localeCompare(curr.name, 'fr')).toBeLessThanOrEqual(0);
        }
      }
    }
  });

  it('dérive correctement les seuils manquants depuis ROLE_UNLOCK_SCHEDULE', () => {
    const timeline = buildUnlockTimeline({ completedContracts: 0 });
    const byId = new Map(timeline.map((item) => [item.id, item]));

    expect(byId.get('cosmetic:weapon:chalumeau-forge')?.requiredContracts).toBe(1);
    expect(byId.get('cosmetic:weapon:bobine-cem')?.requiredContracts).toBe(18);
    expect(byId.get('ranged:GRAVITY_LANCE')?.requiredContracts).toBe(30);
    expect(byId.get('melee:CEM_PIKE')?.requiredContracts).toBe(18);
    expect(byId.get('kit:ROTARY_AUTOCANNON')?.requiredContracts).toBe(6);
    expect(byId.get('armor:SUPER_HEAVY')?.requiredContracts).toBe(2);
  });

  it('calcule correctement les états acquired / next / locked pour 0, 1, 5 et 99 contrats', () => {
    // 0 contrat
    const t0 = buildUnlockTimeline({ completedContracts: 0 });
    expect(t0.filter((i) => i.status === 'acquired').every((i) => i.requiredContracts === 0)).toBe(
      true,
    );
    expect(t0.filter((i) => i.status === 'next').every((i) => i.requiredContracts === 1)).toBe(
      true,
    );
    expect(
      t0.filter((i) => i.status === 'locked').every((i) => i.requiredContracts > 1),
    ).toBe(true);
    expect(getNextTimelineMilestone(t0)?.requiredContracts).toBe(1);

    // 1 contrat
    const t1 = buildUnlockTimeline({ completedContracts: 1 });
    expect(t1.filter((i) => i.status === 'acquired').every((i) => i.requiredContracts <= 1)).toBe(
      true,
    );
    expect(t1.filter((i) => i.status === 'next').every((i) => i.requiredContracts === 2)).toBe(
      true,
    );
    expect(getNextTimelineMilestone(t1)?.remainingContracts).toBe(1);

    // 5 contrats
    const t5 = buildUnlockTimeline({ completedContracts: 5 });
    expect(t5.filter((i) => i.status === 'acquired').every((i) => i.requiredContracts <= 5)).toBe(
      true,
    );
    expect(t5.filter((i) => i.status === 'next').every((i) => i.requiredContracts === 6)).toBe(
      true,
    );
    const gravity5 = t5.find((i) => i.id === 'ranged:GRAVITY_LANCE');
    expect(gravity5?.status).toBe('locked');
    expect(gravity5?.remainingContracts).toBe(25);

    // 99 contrats
    const t99 = buildUnlockTimeline({ completedContracts: 99 });
    expect(t99.every((i) => i.status === 'acquired' && i.remainingContracts === 0)).toBe(true);
    expect(getNextTimelineMilestone(t99)).toBeNull();
  });

  it('prend en compte les rôles débloqués par Tuto IV ou achat anticipé', () => {
    const timeline = buildUnlockTimeline({
      completedContracts: 0,
      unlockedLoadouts: new Set(['TORCH_PURGER']),
    });
    const byId = new Map(timeline.map((item) => [item.id, item]));

    expect(byId.get('role:TORCH_PURGER')?.status).toBe('acquired');
    expect(byId.get('ranged:TORCH_PURGER')?.status).toBe('acquired');
    expect(byId.get('kit:TORCH_PURGER')?.status).toBe('acquired');
    expect(byId.get('cosmetic:weapon:chalumeau-forge')?.status).toBe('acquired');
    // Les autres objets à 1 contrat (ex: neon-cyan) restent le prochain palier
    expect(byId.get('cosmetic:weapon:neon-cyan')?.status).toBe('next');
  });

  it('est dynamique : un objet synthétique ajouté à 12 contrats apparaît à la bonne position', () => {
    const defaults = getDefaultUnlockTimelineCatalogs();
    const syntheticCosmetic = {
      id: 'skin:test-synthetique-12',
      category: 'apparences' as const,
      name: 'Livrée Synthétique Z-12',
      subtitle: 'Prototype de test',
      description: 'Objet injecté pour vérifier le dynamisme de la frise.',
      price: 500,
      icon: '🧪',
      requiredLevels: 12,
    };

    const timeline = buildUnlockTimeline({
      completedContracts: 5,
      catalogs: {
        shopCosmetics: [...defaults.shopCosmetics, syntheticCosmetic],
      },
    });

    const idx = timeline.findIndex((item) => item.id === 'cosmetic:skin:test-synthetique-12');
    expect(idx).toBeGreaterThan(-1);

    const inserted = timeline[idx];
    expect(inserted.requiredContracts).toBe(12);
    expect(inserted.status).toBe('locked');
    expect(inserted.remainingContracts).toBe(7);

    // Doit être après tous les objets < 12 et avant tous les objets > 12 (ex: 14)
    expect(timeline[idx - 1].requiredContracts).toBeLessThanOrEqual(12);
    expect(timeline[idx + 1].requiredContracts).toBeGreaterThanOrEqual(12);
    // À 12 contrats, 'cosmetic' vient après 'kit'
    const last12KitIdx = timeline.findIndex((i) => i.id === 'kit:CRYO_FLECHETTE');
    const first14Idx = timeline.findIndex((i) => i.requiredContracts === 14);
    expect(idx).toBeGreaterThan(last12KitIdx);
    expect(idx).toBeLessThan(first14Idx);
  });

  it('fournit un aperçu compact des 6 prochains éléments et formate les libellés', () => {
    const t0 = buildUnlockTimeline({ completedContracts: 0 });
    const preview0 = getTimelinePreviewItems(t0, 6);
    expect(preview0).toHaveLength(6);
    expect(preview0.every((i) => i.status !== 'acquired')).toBe(true);

    const t99 = buildUnlockTimeline({ completedContracts: 99 });
    const preview99 = getTimelinePreviewItems(t99, 6);
    expect(preview99).toHaveLength(6);
    expect(preview99.every((i) => i.status === 'acquired')).toBe(true);

    expect(formatContractsLabel(0)).toBe('Départ');
    expect(formatContractsLabel(1)).toBe('1 contrat');
    expect(formatContractsLabel(5)).toBe('5 contrats');
  });
});
