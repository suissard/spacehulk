import { describe, expect, it } from 'vitest';
import { buildBoardFromMission, getDoorGroupKeys } from '../board';
import { applyGameAction, createInitialState } from '../engine';
import {
  BLACK_BOX_ROOM_TEMPLATES,
  ORIENTATIONS,
  PURGE_ROOM_TEMPLATES,
  ROOM_TEMPLATES,
  SEGMENT_LIBRARY,
  SEGMENT_MAP_BOUNDS,
  computeDifficultyProfile,
  deriveSockets,
  fitSegmentDef,
  buildProceduralMission,
  proceduralWinType,
  generateSegmentMap,
  generateSegmentMission,
  orientSegment,
  parseSegmentRows,
  tilesToRows,
  validateGeneratedMission,
  validateSegmentDef,
  type SegmentDef,
  type SegmentSockets,
} from '../generator';
import { buildBreach, buildCorridor, buildDeploy, buildRoom } from '../generator/segments/carve';
import { hashMission } from '../rng';
import { playSalvagerTurn, playSporedPhase } from '../salvagerAi';
import type { GameState, MissionDef, WinType } from '../types';

const LANE_CHOICES: (readonly number[] | undefined)[] = [undefined, [3], [2, 3], [3, 4]];

/** Toutes les combinaisons de prises (4 côtés × {fermé, étroit, large haut, large bas}). */
function allSocketCombos(minDegree: number): SegmentSockets[] {
  const out: SegmentSockets[] = [];
  for (let n = 0; n < 4 ** 4; n++) {
    const s: SegmentSockets = {};
    let deg = 0;
    for (let side = 0; side < 4; side++) {
      const lanes = LANE_CHOICES[Math.floor(n / 4 ** side) % 4];
      if (lanes) {
        s[side as 0 | 1 | 2 | 3] = lanes;
        deg++;
      }
    }
    if (deg >= minDegree) out.push(s);
  }
  return out;
}

function walkableCount(tiles: number[][]): number {
  return tiles.flat().filter((t) => t !== 0).length;
}

describe('tronçons : bibliothèque, prises et orientations', () => {
  it('chaque tronçon dessiné de la bibliothèque est valide', () => {
    for (const def of SEGMENT_LIBRARY) {
      expect(validateSegmentDef(def), def.id).toEqual([]);
    }
  });

  it('un couloir paramétrique a exactement les prises demandées, pour toute combinaison', () => {
    for (const sockets of allSocketCombos(2)) {
      const seg = buildCorridor(sockets);
      expect(deriveSockets(seg.tiles)).toEqual(sockets);
      expect(validateSegmentDef({ kind: seg.kind, rows: tilesToRows(seg.tiles) })).toEqual([]);
    }
  });

  it('salles, salles d’objectif et alcôves de brèche respectent les prises demandées', () => {
    for (const sockets of allSocketCombos(1)) {
      for (const tpl of [...ROOM_TEMPLATES, ...PURGE_ROOM_TEMPLATES, ...BLACK_BOX_ROOM_TEMPLATES]) {
        const seg = buildRoom(tpl, sockets);
        expect(deriveSockets(seg.tiles), tpl.id).toEqual(sockets);
        expect(validateSegmentDef({ kind: 'baie', rows: tilesToRows(seg.tiles) }), tpl.id).toEqual(
          [],
        );
      }
    }
    for (const side of [0, 1, 2, 3] as const) {
      for (const lanes of [[3], [2, 3], [3, 4]]) {
        for (const bend of [-1, 0, 1] as const) {
          const seg = buildBreach({ [side]: lanes }, bend);
          expect(deriveSockets(seg.tiles)).toEqual({ [side]: lanes });
          expect(seg.tiles.flat().filter((t) => t === 5)).toHaveLength(1);
        }
      }
    }
  });

  it('la baie de déploiement pose 3 Ferrailleurs et un sas (simple ou large) sur la sortie', () => {
    for (const lanes of [[3], [2, 3], [3, 4]]) {
      const seg = buildDeploy(1, lanes);
      expect(seg.spawns).toHaveLength(3);
      expect(deriveSockets(seg.tiles)).toEqual({ 1: lanes });
      expect((seg.doors?.length ?? 0) + (seg.wideDoors?.length ?? 0)).toBe(1);
      expect(seg.wideDoors?.length ?? 0).toBe(lanes.length === 2 ? 1 : 0);
    }
  });

  it('les 8 orientations conservent la forme et trouvent les prises voulues', () => {
    const def = SEGMENT_LIBRARY.find((d) => d.id === 'coude-large')!;
    const base = parseSegmentRows(def.rows);
    const sockets = deriveSockets(base.tiles)!;
    const seen = new Set<string>();
    for (const o of ORIENTATIONS) {
      const oriented = orientSegment(
        { kind: def.kind, sourceId: def.id, tiles: base.tiles, sockets },
        o,
      );
      expect(walkableCount(oriented.tiles)).toBe(walkableCount(base.tiles));
      expect(deriveSockets(oriented.tiles)).toEqual(oriented.sockets);
      seen.add(JSON.stringify(oriented.sockets));
      const fit = fitSegmentDef(def, oriented.sockets);
      expect(fit && deriveSockets(fit.tiles)).toEqual(oriented.sockets);
    }
    expect(seen.size).toBe(8);
  });

  it('rejette un tronçon personnalisé mal formé', () => {
    const bad = (rows: string[]) => validateSegmentDef({ kind: 'couloir', rows });
    expect(bad(['###'])).not.toEqual([]);
    expect(
      bad(['#######', '#######', '#######', '.......', '#######', '#######', '#.....#']),
    ).not.toEqual([]);
    expect(
      bad(['#######', '#######', '#######', '...#...', '#######', '#######', '#######']),
    ).not.toEqual([]);
    expect(
      bad(['#######', '#######', '#######', '#######', '#######', '#######', '#######']),
    ).not.toEqual([]);
  });
});

describe('générateur de cartes à tronçons (graine)', () => {
  it('même graine et mêmes options ⇒ carte identique ; graines différentes ⇒ cartes différentes', () => {
    for (const seed of [1, 42, 2026, 987654321]) {
      const a = generateSegmentMission({ seed, level: 8 });
      const b = generateSegmentMission({ seed, level: 8 });
      expect(a).toEqual(b);
      expect(hashMission(a)).toBe(hashMission(b));
    }
    const hashes = new Set(
      Array.from({ length: 30 }, (_, i) => hashMission(generateSegmentMission({ seed: i + 1 }))),
    );
    expect(hashes.size).toBe(30);
    // Options différentes, même graine : carte différente mais toujours déterministe.
    const big = generateSegmentMission({ seed: 5, cells: { cols: 4, rows: 3 } });
    expect(big).toEqual(generateSegmentMission({ seed: 5, cells: { cols: 4, rows: 3 } }));
    expect(hashMission(big)).not.toBe(
      hashMission(generateSegmentMission({ seed: 5, cells: { cols: 3, rows: 2 } })),
    );
  });

  it('produit des cartes valides (invariants de jouabilité) sur 150 graines et 5 niveaux', () => {
    const winTypes = new Set<WinType>();
    let withWide = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const level = [1, 5, 12, 25, 40][seed % 5];
      const res = generateSegmentMap({ seed, level });
      expect(res.fallback, `graine ${seed}`).toBe(false);
      const m = res.mission;
      const W = m.map[0].length;
      const H = m.map.length;
      const check = validateGeneratedMission(
        m,
        { ...computeDifficultyProfile(level), colsRange: [W, W], rowsRange: [H, H] },
        { mapBounds: SEGMENT_MAP_BOUNDS },
      );
      expect(check.violations, `graine ${seed}`).toEqual([]);
      expect(m.generator).toBe('segments');
      expect(m.isProcedural).toBeUndefined();
      expect(m.missionNumber).toBeUndefined();
      winTypes.add(m.winType);
      if ((m.wideDoors ?? []).length > 0) withWide++;
    }
    expect(winTypes.size).toBe(6);
    expect(withWide).toBeGreaterThan(100);
  }, 30_000);

  it('les raccords larges deviennent des sas de 2 cases jumelés dans le moteur', () => {
    const m = generateSegmentMission({ seed: 3, wideChance: 1 });
    expect((m.wideDoors ?? []).length).toBeGreaterThan(0);
    const board = buildBoardFromMission(m);
    for (const [x1, y1, x2, y2] of m.wideDoors!) {
      const key = `${Math.min(x1, x2)},${Math.min(y1, y2)}-${Math.max(x1, x2)},${Math.max(y1, y2)}`;
      const keys = getDoorGroupKeys(
        board.doors,
        Object.keys(board.doors).find((k) => {
          const d = board.doors[k];
          return (
            `${Math.min(d.x1, d.x2)},${Math.min(d.y1, d.y2)}-${Math.max(d.x1, d.x2)},${Math.max(d.y1, d.y2)}` ===
            key
          );
        })!,
      );
      expect(keys).toHaveLength(2);
    }
    // Sans raccord large, aucun sas de 2 cases hors baie de déploiement.
    const narrow = generateSegmentMission({ seed: 3, wideChance: 0 });
    expect(narrow.wideDoors ?? []).toEqual([]);
  });

  it('respecte le type de contrat et la taille de grille imposés', () => {
    for (const winType of [
      'PURGE_ROOM',
      'BOX_RETRIEVAL',
      'KILL_COUNT',
      'DEFEND',
      'SURVIVE_TURNS',
      'ASSASSINATION',
      'SECURE',
    ] as const) {
      const m = generateSegmentMission({ seed: 77, winType, cells: { cols: 3, rows: 3 } });
      expect(m.winType).toBe(winType);
      expect(m.map.length).toBe(21);
      expect(m.map[0].length).toBe(21);
      if (winType === 'PURGE_ROOM') expect(m.purgeRoomCenter).not.toBeNull();
      if (winType === 'DEFEND') {
        expect(m.holdZoneTiles?.length).toBeGreaterThanOrEqual(9);
        expect(m.extractionZone?.length).toBeGreaterThan(0);
      }
      if (winType === 'BOX_RETRIEVAL') {
        expect(m.blackBoxPos).not.toBeNull();
        expect(m.extractionZone?.length).toBeGreaterThan(0);
      }
      if (winType === 'ASSASSINATION') {
        expect(m.boss).toBeDefined();
        expect(['mycelium_mother', 'spored_brute']).toContain(m.boss!.presetId);
        expect((m.bossRoomTiles ?? []).length).toBeGreaterThanOrEqual(16);
      }
      if (winType === 'SECURE') {
        const entryTiles = m.map.flat().filter((t) => t === 5).length;
        expect(entryTiles).toBeGreaterThanOrEqual(3);
        expect(entryTiles).toBeLessThanOrEqual(5);
        expect(m.winTarget).toBeGreaterThanOrEqual(2);
        expect(m.winTarget).toBeLessThanOrEqual(entryTiles);
      }
    }
  });

  it('utilise les tronçons personnalisés de l’éditeur quand leurs prises conviennent', () => {
    const custom: SegmentDef = {
      id: 'perso-test',
      name: 'Couloir perso',
      kind: 'couloir',
      rows: ['#######', '#######', '#.....#', '.......', '#.....#', '#######', '#######'],
    };
    expect(validateSegmentDef(custom)).toEqual([]);
    let used = false;
    for (let seed = 1; seed <= 40 && !used; seed++) {
      const res = generateSegmentMap({
        seed,
        wideChance: 0,
        customChance: 1,
        customSegments: [custom],
      });
      used = res.layout.some((c) => c.sourceId === 'perso-test');
    }
    expect(used).toBe(true);
  });

  it('les cartes à tronçons se jouent de bout en bout dans le moteur (IA contre IA)', () => {
    for (const seed of [11, 12, 13]) {
      const mission = generateSegmentMission({ seed, level: 6 });
      let state: GameState = applyGameAction(createInitialState(0, mission), {
        type: 'START_MISSION',
        missionIndex: 0,
        mission,
        timerEnabled: false,
        seed,
      }).state;
      expect(state.phase).toBe('SALVAGERS');
      const refusals: string[] = [];
      for (let turn = 0; turn < 6 && state.phase !== 'GAMEOVER'; turn++) {
        const t = playSalvagerTurn(state);
        refusals.push(...t.refusals);
        state = t.state;
        if (state.phase === 'SPORED') {
          const v = playSporedPhase(state);
          refusals.push(...v.refusals);
          state = v.state;
        }
      }
      expect(refusals).toEqual([]);
      expect(['SALVAGERS', 'GAMEOVER']).toContain(state.phase);
    }
  }, 15000);
});

describe('non-régression des contrats du jeu (générateur à tronçons)', () => {
  it('les contrats procéduraux 1..20 restent identiques (v2.0.0 — 3 Ferrailleurs)', () => {
    const expected = [
      '663d3cd14af7efe2',
      '3e1c2c66030b5bff',
      '3046c739f6b38e82',
      '547e7c5dcfffd2bf',
      '49249e441131a2f1',
      '150aa743833ef2b3',
      '697e2bf473beae41',
      '38ba1f62a588787a',
      '8434034d50499c1d',
      '4bb44da3fcf68bdd',
      '2d219037fa81ce0c',
      '325faf6e14a60283',
      'c29e543587b8352b',
      '52fc4d84e584a7db',
      '38311b0932915921',
      '8123b6030a54e39e',
      'ac063692ab686f56',
      '1ac986bd857241f5',
      'b834ea897e5502cb',
      '9a1d8d6130048ea8',
    ];
    const actual = expected.map((_, i) => hashMission(buildProceduralMission(i + 1) as MissionDef));
    expect(actual).toEqual(expected);
  });

  it('un contrat est une carte à tronçons de niveau n, au type imposé par son numéro', () => {
    for (const n of [1, 2, 3, 4, 9, 30]) {
      const m = buildProceduralMission(n);
      const seg = generateSegmentMission({ seed: n, level: n, winType: proceduralWinType(n) });
      expect(m.map).toEqual(seg.map);
      expect(m.code).toBe(`CONTRAT #${n}`);
      expect(m.missionNumber).toBe(n);
    }
    expect([1, 2, 3, 4].map((n) => buildProceduralMission(n).winType).sort()).toEqual([
      'BOX_RETRIEVAL',
      'DEFEND',
      'KILL_COUNT',
      'PURGE_ROOM',
    ]);
  });
});
