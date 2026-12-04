import { describe, expect, it } from 'vitest';
import { buildBoardFromMission, getDoorGroupKeys, getEdgeKey } from '../../game/board';
import { generateSegmentMission } from '../../game/generator';

import {
  applyTool,
  commit,
  createBlankMap,
  createBlankSegment,
  fromMission,
  initHistory,
  paintSegment,
  pickEdge,
  redo,
  resizeMap,
  segmentFromDef,
  segmentToDef,
  toMission,
  undo,
  validateEditorMap,
  validateEditorSegment,
  type EditorMap,
} from '../mapEditor';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';

/** Couloir horizontal de coursive sur la ligne `y`, de `x0` à `x1`. */
function corridor(m: EditorMap, y: number, x0: number, x1: number): EditorMap {
  let out = m;
  for (let x = x0; x <= x1; x++) out = applyTool(out, { kind: 'tile', tile: 1 }, x + 0.5, y + 0.5);
  return out;
}

describe('éditeur de cartes : outils', () => {
  it('peint les tuiles et ignore les clics hors carte', () => {
    const m = createBlankMap(10, 8);
    const painted = applyTool(m, { kind: 'tile', tile: 1 }, 2.4, 3.9);
    expect(painted.map[3][2]).toBe(1);
    expect(applyTool(painted, { kind: 'tile', tile: 1 }, 2.1, 3.1)).toBe(painted);
    expect(applyTool(m, { kind: 'tile', tile: 1 }, -1, 3)).toBe(m);
    expect(applyTool(m, { kind: 'tile', tile: 1 }, 50, 3)).toBe(m);
  });

  it('sélectionne l’arête la plus proche du pointeur', () => {
    expect(pickEdge(2.5, 3.05)).toEqual([2, 2, 2, 3]);
    expect(pickEdge(2.95, 3.5)).toEqual([2, 3, 3, 3]);
    expect(pickEdge(2.5, 3.97)).toEqual([2, 3, 2, 4]);
    expect(pickEdge(2.02, 3.5)).toEqual([1, 3, 2, 3]);
  });

  it('bascule un sas simple seulement entre deux cases praticables', () => {
    const m = corridor(createBlankMap(10, 8), 3, 1, 6);
    const withDoor = applyTool(m, { kind: 'door' }, 3.97, 3.5);
    expect(withDoor.doors).toEqual([[3, 3, 4, 3]]);
    expect(applyTool(withDoor, { kind: 'door' }, 3.97, 3.5).doors).toEqual([]);
    // Arête vers une cloison : refusée.
    expect(applyTool(m, { kind: 'door' }, 3.5, 3.02)).toBe(m);
  });

  it('pose un sas de 2 cases (remplace les portes simples), le retire et refuse les chevauchements', () => {
    let m = corridor(corridor(createBlankMap(10, 8), 3, 1, 6), 4, 1, 6);
    m = applyTool(m, { kind: 'door' }, 3.97, 3.5);
    m = applyTool(m, { kind: 'wideDoor' }, 3.97, 3.5);
    expect(m.wideDoors).toEqual([[3, 3, 4, 3]]);
    expect(m.doors).toEqual([]);
    const board = buildBoardFromMission(toMission(m));
    expect(getDoorGroupKeys(board.doors, getEdgeKey(3, 3, 4, 3))).toHaveLength(2);
    // Un sas large décalé d'une case chevaucherait le premier.
    expect(applyTool(m, { kind: 'wideDoor' }, 3.97, 4.5)).toBe(m);
    // Cliquer avec l'outil « sas » sur un battant retire le sas large.
    expect(applyTool(m, { kind: 'door' }, 3.97, 4.5).wideDoors).toEqual([]);
    // Sas large dont le second battant tomberait dans une cloison : refusé.
    const single = corridor(createBlankMap(10, 8), 3, 1, 6);
    expect(applyTool(single, { kind: 'wideDoor' }, 3.97, 3.5)).toBe(single);
  });

  it('place 5 Ferrailleurs au plus, sur le déploiement, réoriente puis retire', () => {
    let m = createBlankMap(10, 8);
    for (let x = 1; x <= 3; x++)
      for (let y = 1; y <= 2; y++) m = applyTool(m, { kind: 'tile', tile: 4 }, x + 0.5, y + 0.5);
    expect(applyTool(m, { kind: 'spawn', dir: 1 }, 6.5, 6.5)).toBe(m);
    const spots = [
      [1, 1],
      [2, 1],
      [3, 1],
      [1, 2],
      [2, 2],
      [3, 2],
    ];
    for (const [x, y] of spots) m = applyTool(m, { kind: 'spawn', dir: 1 }, x + 0.5, y + 0.5);
    expect(m.salvagers).toHaveLength(5);
    m = applyTool(m, { kind: 'spawn', dir: 2 }, 1.5, 1.5);
    expect(m.salvagers[0].dir).toBe(2);
    m = applyTool(m, { kind: 'spawn', dir: 2 }, 1.5, 1.5);
    expect(m.salvagers).toHaveLength(4);
  });

  it('nettoie sas, Ferrailleurs et marqueurs quand on mure leurs cases ou qu’on réduit la carte', () => {
    let m = corridor(createBlankMap(10, 8), 3, 1, 8);
    m = applyTool(m, { kind: 'door' }, 4.97, 3.5);
    m = applyTool(m, { kind: 'blip' }, 8.5, 3.5);
    m = applyTool(m, { kind: 'blackBox' }, 7.5, 3.5);
    expect(m.doors).toHaveLength(1);
    const walled = applyTool(m, { kind: 'tile', tile: 0 }, 5.5, 3.5);
    expect(walled.doors).toEqual([]);
    const small = resizeMap(m, 7, 7);
    expect(small.map[0]).toHaveLength(7);
    expect(small.initialBlips).toEqual([]);
    expect(small.blackBoxPos).toBeNull();
  });

  it('annule et rétablit', () => {
    const a = createBlankMap(8, 8);
    const b = applyTool(a, { kind: 'tile', tile: 1 }, 1.5, 1.5);
    let h = commit(initHistory(a), b);
    expect(commit(h, b)).toBe(h);
    h = undo(h);
    expect(h.present).toBe(a);
    h = redo(h);
    expect(h.present).toBe(b);
    expect(undo(initHistory(a)).present).toBe(a);
  });
});

describe('éditeur de cartes : conversion et validation', () => {
  it('une carte générée reprise dans l’éditeur reste valide et identique une fois convertie', () => {
    const generated = generateSegmentMission({ seed: 12, level: 6, wideChance: 1 });
    const edited = fromMission(generated, 6);
    expect(validateEditorMap(edited)).toEqual([]);
    const back = toMission(edited);
    expect(back.map).toEqual(generated.map);
    expect(back.wideDoors).toEqual(generated.wideDoors);
    expect(back.salvagers).toEqual(generated.salvagers);
    expect(back.generator).toBe('editor');
    expect(back.isProcedural).toBeUndefined();
  });

  it('un contrat classique se charge dans l’éditeur', () => {
    const edited = fromMission(REFERENCE_MISSIONS[0]);
    expect(edited.map.length).toBe(REFERENCE_MISSIONS[0].map.length);
    expect(edited.salvagers.length).toBeLessThanOrEqual(5);
  });

  it('signale les violations d’une carte vide ou incomplète', () => {
    const violations = validateEditorMap(createBlankMap());
    expect(violations.some((v) => v.includes('équipe invalide'))).toBe(true);
    expect(violations.some((v) => v.includes('brèches'))).toBe(true);
  });
});

describe('éditeur de tronçons', () => {
  it('peint un tronçon valide et le convertit aller-retour', () => {
    let seg = createBlankSegment();
    for (let x = 0; x < 7; x++) seg = paintSegment(seg, x, 3, 1);
    seg = paintSegment(seg, 3, 3, 'X');
    expect(validateEditorSegment(seg)).toEqual([]);
    const def = segmentToDef(seg, 'id-test');
    expect(def.rows[3]).toBe('...X...');
    expect(segmentFromDef(def)).toEqual(seg);
  });

  it('refuse le déploiement et signale les prises invalides', () => {
    let seg = createBlankSegment();
    expect(paintSegment(seg, 2, 2, 4)).toBe(seg);
    for (let x = 0; x < 7; x++) seg = paintSegment(seg, x, 1, 1);
    expect(validateEditorSegment(seg).length).toBeGreaterThan(0);
  });
});
