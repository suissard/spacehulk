import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DuelMonstrosityId, DuelResult } from '../../../game/sim/duel';
import {
  buildDuelMatrix,
  duelCellKey,
  type DuelMatrixEntry,
  type DuelUnitDef,
} from '../../../game/sim/duelMatrix';
import { DuelCrossTable, DuelPage } from '../DuelPage';

function makeResult(
  monstrosity: DuelMonstrosityId,
  distance: number,
  seed: number,
  outcome: DuelResult['outcome'],
): DuelResult {
  return {
    monstrosity,
    distance,
    monsterCount: 1,
    seed,
    outcome,
    winner: outcome === 'VICTORY' ? 'SALVAGERS' : 'MONSTROSITY',
    turns: 3,
    salvagersLost: outcome === 'VICTORY' ? 0 : 1,
    salvagersTotal: 1,
    monstrosityLost: outcome === 'VICTORY' ? 1 : 0,
    monstrosityTotal: 1,
    salvagerHpRemaining: outcome === 'VICTORY' ? 20 : 0,
    salvagerHpMax: 26,
    monstrosityHpRemaining: outcome === 'VICTORY' ? 0 : 28,
    monstrosityHpMax: 28,
    shots: 8,
    overwatchShots: 3,
    overwatchEntered: distance > 2 ? 2 : 0,
    meleeFights: distance <= 2 ? 2 : 0,
    kills: outcome === 'VICTORY' ? 1 : 0,
    endMessage: '',
  };
}

describe('DuelPage et DuelCrossTable (rendu 1v1)', () => {
  it('affiche le formulaire de duel 1v1 avec les paramètres par défaut', () => {
    const html = renderToStaticMarkup(createElement(DuelPage));
    expect(html).toContain('Comparateur de puissance des monstruosités (1v1)');
    expect(html).toContain('Les 6 monstruosités');
    expect(html).toContain('Distances testées (4 sélectionnées)');
    expect(html).toContain('Ferrailleur standard');
    expect(html).toContain('Dotation (arme)');
    expect(html).toContain('Armure');
    expect(html).toContain('Lancer (960 duels)');
    expect(html).toContain('Tableau croisé (Distances × Monstruosités)');
  });

  it('rend le tableau croisé (distances × monstruosités) avec synthèse, taux, IC et couleurs', () => {
    const unit: DuelUnitDef = {
      id: 'u1',
      label: 'Riveuse Carapace',
      loadout: 'HEAVY_RIVETER',
    };
    const distances = [2, 8];
    const monsters: DuelMonstrosityId[] = ['spored', 'spored_brute', 'mycelium_mother'];
    const entries: DuelMatrixEntry[] = [
      // d=2 vs spored : 8/10 = 80 % (vert)
      ...Array.from({ length: 8 }, (_, i) => ({
        unitId: 'u1',
        result: makeResult('spored', 2, i + 1, 'VICTORY'),
      })),
      ...Array.from({ length: 2 }, (_, i) => ({
        unitId: 'u1',
        result: makeResult('spored', 2, i + 9, 'DEFEAT'),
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
        selectedKey: duelCellKey('u1', 2, 'spored'),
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
    const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/);
    expect(tbodyMatch?.[1].match(/<tr>/g)).toHaveLength(2);
    const tfootMatch = html.match(/<tfoot>([\s\S]*?)<\/tfoot>/);
    expect(tfootMatch?.[1].match(/<tr>/g)).toHaveLength(1);
    expect(html.match(/<td /g)).toHaveLength(3 * 3);

    expect(html).toContain('80 %');
    expect(html).toContain('50 %');
    expect(html).toContain('20 %');
    expect(html).toContain('IC 95 %');

    expect(html).toContain('bg-emerald-950/35');
    expect(html).toContain('bg-amber-950/35');
    expect(html).toContain('bg-red-950/35');

    expect(html).toContain('Détail de la cellule');
    expect(html).toContain('Riveuse Carapace (2 cases) vs');
    expect(html).toContain('Mises en Alerte');
  });
});
