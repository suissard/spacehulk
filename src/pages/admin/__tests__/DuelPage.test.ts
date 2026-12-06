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
    seed,
    outcome,
    winner: outcome === 'VICTORY' ? 'SALVAGERS' : 'MONSTROSITY',
    turns: 3,
    salvagersLost: outcome === 'VICTORY' ? 0 : 1,
    salvagersTotal: 1,
    monstrosityLost: outcome === 'VICTORY' ? 1 : 0,
    shots: 8,
    overwatchShots: 3,
    overwatchEntered: 2,
    meleeFights: 1,
    kills: outcome === 'VICTORY' ? 1 : 0,
    endMessage: '',
  };
}

describe('DuelPage et DuelCrossTable (rendu)', () => {
  it('affiche le formulaire de duel avec les paramètres par défaut', () => {
    const html = renderToStaticMarkup(createElement(DuelPage));
    expect(html).toContain('Paramètres du duel en couloir');
    expect(html).toContain('Les 6 monstruosités');
    expect(html).toContain('Ferrailleur standard');
    expect(html).toContain('Lancer (240 duels)');
    expect(html).toContain('Tableau croisé');
  });

  it('rend le tableau croisé avec le bon nombre de lignes/colonnes, les taux, les IC et les couleurs', () => {
    const unit: DuelUnitDef = { id: 'u1', label: 'Ferrailleur Alpha' };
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

    expect(html).toContain('Sporulé Infesté');
    expect(html).toContain('Souche Noueuse');
    expect(html).toContain('Mycète-Mère');

    expect(html).toContain('2 cases');
    expect(html).toContain('8 cases');
    const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/);
    expect(tbodyMatch?.[1].match(/<tr>/g)).toHaveLength(2);
    expect(html.match(/<td /g)).toHaveLength(2 * 3);

    expect(html).toContain('80 %');
    expect(html).toContain('50 %');
    expect(html).toContain('20 %');
    expect(html).toContain('IC 95 %');

    expect(html).toContain('bg-emerald-950/35');
    expect(html).toContain('bg-amber-950/35');
    expect(html).toContain('bg-red-950/35');

    expect(html).toContain('Détail de la cellule');
    expect(html).toContain('Ferrailleur Alpha (d=2) vs');
    expect(html).toContain('Mises en Alerte');
  });
});
