import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DuelMonstrosityId, DuelResult } from '../../../game/sim/duel';
import {
  buildDuelMatrix,
  duelCellKey,
  type DuelMatrixEntry,
  type DuelTroopDef,
} from '../../../game/sim/duelMatrix';
import { DuelCrossTable, DuelPage } from '../DuelPage';

function makeResult(
  monstrosity: DuelMonstrosityId,
  seed: number,
  outcome: DuelResult['outcome'],
): DuelResult {
  return {
    monstrosity,
    distance: 6,
    seed,
    outcome,
    winner: outcome === 'VICTORY' ? 'SALVAGERS' : 'MONSTROSITY',
    turns: 3,
    salvagersLost: outcome === 'VICTORY' ? 1 : 5,
    salvagersTotal: 5,
    monstrosityLost: outcome === 'VICTORY' ? 1 : 0,
    shots: 8,
    overwatchShots: 3,
    overwatchEntered: 4,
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
    expect(html).toContain('Distance de départ : 6 cases');
    expect(html).toContain('Troupe standard');
    expect(html).toContain('Lancer (240 duels)');
    expect(html).toContain('Tableau croisé');
  });

  it('rend le tableau croisé avec le bon nombre de lignes/colonnes, les taux, les IC et les couleurs', () => {
    const troops: DuelTroopDef[] = [
      { id: 't1', label: 'Troupe Alpha', squad: {}, squadArmors: {} },
      { id: 't2', label: 'Troupe Bêta', squad: {}, squadArmors: {} },
    ];
    const monsters: DuelMonstrosityId[] = ['spored', 'spored_brute', 'mycelium_mother'];
    const entries: DuelMatrixEntry[] = [
      // t1 vs spored : 8/10 = 80 % (vert)
      ...Array.from({ length: 8 }, (_, i) => ({
        troopId: 't1',
        result: makeResult('spored', i + 1, 'VICTORY'),
      })),
      ...Array.from({ length: 2 }, (_, i) => ({
        troopId: 't1',
        result: makeResult('spored', i + 9, 'DEFEAT'),
      })),
      // t1 vs spored_brute : 5/10 = 50 % (ambre)
      ...Array.from({ length: 5 }, (_, i) => ({
        troopId: 't1',
        result: makeResult('spored_brute', i + 1, 'VICTORY'),
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        troopId: 't1',
        result: makeResult('spored_brute', i + 6, 'DEFEAT'),
      })),
      // t2 vs mycelium_mother : 2/10 = 20 % (rouge)
      ...Array.from({ length: 2 }, (_, i) => ({
        troopId: 't2',
        result: makeResult('mycelium_mother', i + 1, 'VICTORY'),
      })),
      ...Array.from({ length: 8 }, (_, i) => ({
        troopId: 't2',
        result: makeResult('mycelium_mother', i + 3, 'DEFEAT'),
      })),
    ];

    const matrix = buildDuelMatrix(troops, monsters, entries);
    const html = renderToStaticMarkup(
      createElement(DuelCrossTable, {
        matrix,
        selectedKey: duelCellKey('t1', 'spored'),
        onSelectCell: () => {},
      }),
    );

    // En-têtes des 3 monstruosités
    expect(html).toContain('Sporulé Infesté');
    expect(html).toContain('Souche Noueuse');
    expect(html).toContain('Mycète-Mère');

    // Lignes des 2 troupes
    expect(html).toContain('Troupe Alpha');
    expect(html).toContain('Troupe Bêta');
    const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/);
    expect(tbodyMatch?.[1].match(/<tr>/g)).toHaveLength(2);
    expect(html.match(/<td /g)).toHaveLength(2 * 3);

    // Taux + IC 95 %
    expect(html).toContain('80 %');
    expect(html).toContain('50 %');
    expect(html).toContain('20 %');
    expect(html).toContain('IC 95 %');

    // Codes couleur
    expect(html).toContain('bg-emerald-950/35');
    expect(html).toContain('bg-amber-950/35');
    expect(html).toContain('bg-red-950/35');

    // Détail de la cellule sélectionnée
    expect(html).toContain('Détail de la cellule');
    expect(html).toContain('Troupe Alpha vs');
    expect(html).toContain('Mises en Alerte');
  });
});
