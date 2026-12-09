import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DuelMonstrosityId, DuelResult } from '../../../game/sim/duel';
import {
  buildDuelMatrix,
  buildDuelSliceMatrix,
  duelCellKey,
  type DuelMatrixEntry,
  type DuelUnitDef,
} from '../../../game/sim/duelMatrix';
import { resolveSalvagerEffectivePreview } from '../../../game/sim/duelModifierPreview';
import { buildHistogramBins } from '../duelHistogramBins';
import { DuelModifierPanel } from '../DuelModifierPanel';
import { DuelCrossTable, DuelPage } from '../DuelPage';

function makeResult(
  monstrosity: DuelMonstrosityId,
  distance: number,
  seed: number,
  outcome: DuelResult['outcome'],
  overrides: Partial<DuelResult> = {},
): DuelResult {
  const monsterCount = overrides.monsterCount ?? 1;
  return {
    monstrosity,
    distance,
    monsterCount,
    seed,
    outcome,
    winner: outcome === 'VICTORY' ? 'SALVAGERS' : outcome === 'DEFEAT' ? 'MONSTROSITY' : 'NONE',
    turns: 3,
    salvagersLost: outcome === 'VICTORY' ? 0 : 1,
    salvagersTotal: 1,
    monstrosityLost: outcome === 'VICTORY' ? monsterCount : 0,
    monstrosityTotal: monsterCount,
    salvagerHpRemaining: outcome === 'VICTORY' ? 20 : 0,
    salvagerHpMax: 26,
    monstrosityHpRemaining: outcome === 'VICTORY' ? 0 : 28 * monsterCount,
    monstrosityHpMax: 28 * monsterCount,
    shots: 8,
    overwatchShots: 3,
    overwatchEntered: distance > 2 ? 2 : 0,
    meleeFights: distance <= 2 ? 2 : 0,
    kills: outcome === 'VICTORY' ? monsterCount : 0,
    endMessage: '',
    ...overrides,
  };
}

describe('DuelPage, DuelCrossTable, modificateurs et histogramme', () => {
  it('affiche le formulaire complet (distances, nombre de monstres, panneaux de modificateurs)', () => {
    const html = renderToStaticMarkup(createElement(DuelPage));
    expect(html).toContain('Banc de duel — Puissance, modificateurs et nombre');
    expect(html).toContain('Les 6 monstruosités');
    expect(html).toContain('Nombre de monstres simultanés');
    expect(html).toContain('Distances testées (4 sélectionnées)');
    expect(html).toContain('Modificateurs Ferrailleur');
    expect(html).toContain('Modificateurs Sporulé');
    expect(html).toContain('Ferrailleur vétéran');
    expect(html).toContain('Sporulé affaibli');
    expect(html).toContain('Réinitialiser');
    expect(html).toContain('Monstres × Nombre');
    expect(html).toContain('Monstres × Distances');
    // 1 unité × 4 distances × 3 effectifs × 6 monstres × 20 itérations = 1440 duels
    expect(html).toContain('Lancer (1440 duels)');
  });

  it('borne la valeur affichée des modificateurs (jamais d’esquive > 100 %)', () => {
    const mods = [{ id: 'm1', property: 'baseDodge' as const, op: 'FLAT' as const, value: 200 }];
    const preview = resolveSalvagerEffectivePreview({
      loadout: 'HEAVY_RIVETER',
      modifiers: mods,
    });
    const html = renderToStaticMarkup(
      createElement(DuelModifierPanel, {
        camp: 'SALVAGER',
        title: 'Modificateurs Ferrailleur',
        modifiers: mods,
        preview,
        previewLabel: 'Rivetier · Bastion',
        onChange: () => {},
      }),
    );

    expect(html).toContain('100 %');
    expect(html).toContain('(borné [0..100])');
    expect(html).not.toContain('210 %');
  });

  it('rend le tableau croisé, les PV restants et l’histogramme SVG avec N, μ et σ', () => {
    const unit: DuelUnitDef = {
      id: 'u1',
      label: 'Riveuse Carapace',
      loadout: 'HEAVY_RIVETER',
    };
    const distances = [2, 8];
    const monsters: DuelMonstrosityId[] = ['spored', 'spored_brute', 'mycelium_mother'];
    const entries: DuelMatrixEntry[] = [
      // d=2 vs spored : 8/10 = 80 % (vert) avec PV variés pour l'histogramme
      ...Array.from({ length: 8 }, (_, i) => ({
        unitId: 'u1',
        result: makeResult('spored', 2, i + 1, 'VICTORY', {
          salvagerHpRemaining: 14 + (i % 4) * 3,
          turns: 2 + (i % 3),
        }),
      })),
      ...Array.from({ length: 2 }, (_, i) => ({
        unitId: 'u1',
        result: makeResult('spored', 2, i + 9, 'DEFEAT', {
          salvagerHpRemaining: 0,
          monstrosityHpRemaining: 16,
          turns: 4,
        }),
      })),
      // d=2 vs spored_brute : 5/10 = 50 % (ambre)
      ...Array.from({ length: 5 }, (_, i) => ({
        unitId: 'u1',
        result: makeResult('spored_brute', 2, i + 1, 'VICTORY'),
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        unitId: 'u1',
        result: makeResult('spored_brute', 2, i + 6, 'DEFEAT'),
      })),
      // d=8 vs mycelium_mother : 2/10 = 20 % (rouge)
      ...Array.from({ length: 2 }, (_, i) => ({
        unitId: 'u1',
        result: makeResult('mycelium_mother', 8, i + 1, 'VICTORY'),
      })),
      ...Array.from({ length: 8 }, (_, i) => ({
        unitId: 'u1',
        result: makeResult('mycelium_mother', 8, i + 3, 'DEFEAT'),
      })),
    ];

    const matrix = buildDuelMatrix(unit, distances, monsters, entries);
    const html = renderToStaticMarkup(
      createElement(DuelCrossTable, {
        matrix,
        selectedKey: duelCellKey('u1', 2, 'spored', 1),
        onSelectCell: () => {},
      }),
    );

    expect(html).toContain('Riveuse Carapace');
    expect(html).toContain('Sporulé Infesté');
    expect(html).toContain('Souche Noueuse');
    expect(html).toContain('Mycète-Mère');

    expect(html).toContain('2 cases');
    expect(html).toContain('8 cases');
    expect(html).toContain('Synthèse');
    expect(html).toContain('80 %');
    expect(html).toContain('50 %');
    expect(html).toContain('20 %');
    expect(html).toContain('IC 95 %');

    expect(html).toContain('bg-emerald-950/35');
    expect(html).toContain('bg-amber-950/35');
    expect(html).toContain('bg-red-950/35');

    // Récapitulatif PV restants, issues V/D/Nul et histogramme SVG
    expect(html).toContain('Détail de la cellule');
    expect(html).toContain('PV restants Ferrailleur');
    expect(html).toContain('PV restants Monstre (si survit)');
    expect(html).toContain('Issues (V / D / Nul)');
    expect(html).toContain('Distribution des itérations');
    expect(html).toContain('Itérations (N)');
    expect(html).toContain('Moyenne (μ)');
    expect(html).toContain('Écart type (σ)');
    expect(html).toContain('Limite statistique');
    expect(html).toContain('<svg');
  });

  it('rend la vue Monstres × Nombre à distance fixée et découpe les classes d’histogramme', () => {
    const unit: DuelUnitDef = { id: 'u1', label: 'Ferrailleur', loadout: 'HEAVY_RIVETER' };
    const entries: DuelMatrixEntry[] = [
      { unitId: 'u1', result: makeResult('spored', 4, 1, 'VICTORY', { monsterCount: 1 }) },
      { unitId: 'u1', result: makeResult('spored', 4, 2, 'DEFEAT', { monsterCount: 3 }) },
    ];
    const slice = buildDuelSliceMatrix({
      unit,
      mode: 'BY_COUNT',
      distances: [4],
      monsterCounts: [1, 3],
      monstrosities: ['spored'],
      entries,
      fixedDistance: 4,
      fixedMonsterCount: 1,
    });
    const html = renderToStaticMarkup(
      createElement(DuelCrossTable, {
        matrix: slice,
        selectedKey: null,
        onSelectCell: () => {},
      }),
    );
    expect(html).toContain('Nombre \\ Monstruosité');
    expect(html).toContain('1 monstre');
    expect(html).toContain('3 monstres');
    expect(html).toContain('Distance : 4 cases');

    const { bins } = buildHistogramBins([0, 5, 10, 26], 26, 8);
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(4);
  });
});
