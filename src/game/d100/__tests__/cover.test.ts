import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../../board';
import { fireRiveterAt } from '../../combat';
import { applyGameAction, createInitialState } from '../../engine';
import type { GameState, MissionDef, TileType } from '../../types';
import {
  COVER_PENALTIES,
  buildD100TargetPreview,
  computeCover,
  type CoverBoardState,
} from '..';

function makeOpenBoard(cols = 9, rows = 9): CoverBoardState {
  const grid: TileType[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 1 as TileType),
  );
  return { cols, rows, grid, doors: {} };
}

function makeMissionFromBoard(board: CoverBoardState): MissionDef {
  return {
    id: 'cover-test',
    code: 'TEST',
    title: 'Test Couvert',
    shortObj: 'Tester le couvert',
    desc: 'Test géométrique de couvert automatique',
    winType: 'KILL_COUNT',
    winTarget: 1,
    blackBoxPos: null,
    map: board.grid,
    doors: Object.values(board.doors).map((d) => [d.x1, d.y1, d.x2, d.y2]),
    salvagers: [{ x: 1, y: 4, dir: 1 }],
    initialBlips: [],
  };
}

describe('couvert automatique d100 (source unique aperçu / résolution)', () => {
  it('retourne NONE en salle ouverte, au contact et dans un couloir droit symétrique d’1 case', () => {
    const open = makeOpenBoard();
    expect(computeCover(open, { x: 1, y: 4 }, { x: 6, y: 4 })).toEqual({
      level: 'NONE',
      penalty: 0,
      reason: null,
    });
    expect(computeCover(open, { x: 1, y: 4 }, { x: 2, y: 4 })).toEqual({
      level: 'NONE',
      penalty: 0,
      reason: null,
    });

    // Couloir droit horizontal à y=4 avec cloisons symétriques en y=3 et y=5
    const corridor = makeOpenBoard();
    for (let x = 0; x < corridor.cols; x++) {
      corridor.grid[3][x] = 0;
      corridor.grid[5][x] = 0;
    }
    expect(computeCover(corridor, { x: 1, y: 4 }, { x: 6, y: 4 })).toEqual({
      level: 'NONE',
      penalty: 0,
      reason: null,
    });

    // Carrefour en T (embranchement ouvert en (4,3)) : reste un tir de couloir dégagé (NONE)
    corridor.grid[3][4] = 1;
    corridor.grid[2][4] = 1;
    expect(computeCover(corridor, { x: 1, y: 4 }, { x: 6, y: 4 })).toEqual({
      level: 'NONE',
      penalty: 0,
      reason: null,
    });
  });

  it('applique PARTIAL (-10) pour un mur/pilier adjacent asymétrique et FULL (-20) pour une chicane', () => {
    const board = makeOpenBoard();
    // Pilier asymétrique au nord de la ligne de tir (4,3)
    board.grid[3][4] = 0;
    const partial = computeCover(board, { x: 1, y: 4 }, { x: 6, y: 4 });
    expect(partial.level).toBe('PARTIAL');
    expect(partial.penalty).toBe(COVER_PENALTIES.PARTIAL);

    // Second pilier asymétrique du côté opposé (5,5) → chicane = couvert lourd
    board.grid[5][5] = 0;
    const full = computeCover(board, { x: 1, y: 4 }, { x: 6, y: 4 });
    expect(full.level).toBe('FULL');
    expect(full.penalty).toBe(COVER_PENALTIES.FULL);
  });

  it('gère les portes fermées (directes = FULL -20, latérales/angle = PARTIAL -10)', () => {
    const board = makeOpenBoard();
    const directKey = getEdgeKey(3, 4, 4, 4);
    board.doors[directKey] = { x1: 3, y1: 4, x2: 4, y2: 4, open: false };

    const direct = computeCover(board, { x: 1, y: 4 }, { x: 6, y: 4 });
    expect(direct).toEqual({
      level: 'FULL',
      penalty: COVER_PENALTIES.FULL,
      reason: 'Porte fermée',
    });

    // Porte ouverte : plus de couvert
    board.doors[directKey] = { x1: 3, y1: 4, x2: 4, y2: 4, open: true };
    expect(computeCover(board, { x: 1, y: 4 }, { x: 6, y: 4 }).level).toBe('NONE');

    // Porte fermée latérale longeant la cible (6,4)|(6,3) → PARTIAL -10
    const sideKey = getEdgeKey(6, 4, 6, 3);
    board.doors[sideKey] = { x1: 6, y1: 4, x2: 6, y2: 3, open: false };
    const side = computeCover(board, { x: 1, y: 4 }, { x: 6, y: 4 });
    expect(side).toEqual({
      level: 'PARTIAL',
      penalty: COVER_PENALTIES.PARTIAL,
      reason: 'Porte fermée',
    });
  });

  it('gère les cibles en angle (1 coin = PARTIAL -10, 2 obstacles = FULL -20)', () => {
    const board = makeOpenBoard();
    // Tir diagonal (2,2) -> (4,4) rasant un unique coin en (3,4)
    board.grid[4][3] = 0;
    const oneCorner = computeCover(board, { x: 2, y: 2 }, { x: 4, y: 4 });
    expect(oneCorner.level).toBe('PARTIAL');
    expect(oneCorner.penalty).toBe(COVER_PENALTIES.PARTIAL);

    // Ajout d'un second obstacle d'angle le long du rayon en (3,2) → FULL -12
    board.grid[2][3] = 0;
    const twoCorners = computeCover(board, { x: 2, y: 2 }, { x: 4, y: 4 });
    expect(twoCorners.level).toBe('FULL');
    expect(twoCorners.penalty).toBe(COVER_PENALTIES.FULL);
  });

  it('ignore totalement le couvert sur les tirs de zone (isArea: true)', () => {
    const board = makeOpenBoard();
    board.grid[3][4] = 0;
    board.grid[5][5] = 0;
    board.doors[getEdgeKey(3, 4, 4, 4)] = { x1: 3, y1: 4, x2: 4, y2: 4, open: false };

    expect(computeCover(board, { x: 1, y: 4 }, { x: 6, y: 4 }, { isArea: true })).toEqual({
      level: 'NONE',
      penalty: 0,
      reason: null,
    });
  });

  it('garantit la stricte cohérence entre l’aperçu UI (getHitPreview) et la résolution effective (fireRiveterAt)', () => {
    const board = makeOpenBoard();
    board.grid[3][4] = 0; // Pilier asymétrique → couvert PARTIAL (-10)
    const mission = makeMissionFromBoard(board);

    const start = applyGameAction(createInitialState(0, mission), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission,
      timerEnabled: false,
      seed: 1,
    }).state;

    const salvager = start.salvagers[0];
    const target = {
      id: 's_cov',
      x: 6,
      y: 4,
      dir: 3 as const,
      ap: 6,
      actedThisTurn: false,
      alive: true,
      d100: {
        hp: 28,
        maxHp: 28,
        integrity: 30,
        maxIntegrity: 30,
        energy: 0,
        maxEnergy: 0,
      },
    };
    const armedState: GameState = { ...start, spored: [target] };

    const previewNoCover = buildD100TargetPreview(salvager, target, 'RANGED');
    const previewWithBoard = buildD100TargetPreview(salvager, target, 'RANGED', {
      board: armedState,
    });
    const directCover = computeCover(armedState, salvager, target);

    expect(previewWithBoard.cover).toEqual(directCover);
    expect(previewWithBoard.preview.coverPenalty).toBe(COVER_PENALTIES.PARTIAL);
    expect(previewWithBoard.preview.hitThreshold).toBe(
      previewNoCover.preview.hitThreshold - COVER_PENALTIES.PARTIAL,
    );

    const exactThreshold = Math.round(previewWithBoard.preview.hitThreshold);
    const d100Float = (roll: number) => (roll - 0.5) / 100;

    // Jet exactement égal au seuil avec couvert → touche (dégâts ou élimination)
    const hitRes = fireRiveterAt(armedState, salvager.id, target.id, false, {
      rng: () => d100Float(exactThreshold),
    });
    const hitTarget = hitRes.state.spored[0];
    expect(!hitTarget.alive || hitTarget.d100!.hp < 28).toBe(true);

    // Jet à threshold + 1 (qui aurait touché sans couvert !) → manque à cause du couvert
    const missRes = fireRiveterAt(armedState, salvager.id, target.id, false, {
      rng: () => d100Float(exactThreshold + 1),
    });
    expect(missRes.state.spored[0].alive).toBe(true);
    expect(missRes.state.spored[0].d100!.hp).toBe(28);
  });
});
