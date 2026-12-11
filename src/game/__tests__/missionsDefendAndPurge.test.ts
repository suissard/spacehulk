import { describe, expect, it } from 'vitest';
import { getObjectiveIcon, getObjectiveSummary } from '../../utils/uxHelpers';
import { parseGameSeedParams, resolveUrlSeedMission } from '../../utils/gameUrlSeed';
import { parseSavedSession, serializeGame } from '../../utils/savegame';
import { computeBfsDistances } from '../generator/gridAnalysis';
import { buildGuaranteedFallbackMission } from '../generator/fallback';
import {
  ALL_PROCEDURAL_WIN_TYPES,
  PA_OPT_MAX_RATIO,
  SEGMENT_MAP_BOUNDS,
  WIN_TYPE_WEIGHTS_BY_TIER,
  buildProceduralMission,
  chooseWinTypeByTier,
  computeDifficultyProfile,
  computeMissionOptimalAp,
  generateSegmentMap,
  generateSegmentMission,
  proceduralWinType,
  resolveMissionReinforceBalance,
  resolvePurgeMultiSectorPoolCap,
  validateGeneratedMission,
} from '../generator';
import { initAiTurn, stepAiTurn } from '../ai';
import { computeMissionCreaturePoolSpec } from '../noise';
import { createInitialState, startMission } from '../engine';
import { createRng, mixSeed } from '../rng';
import { playSalvagerTurn, playSporedPhase } from '../salvagerAi';
import { WIN_TYPE_LABELS } from '../sim/aggregate';
import { runMatch } from '../sim/runMatch';
import { TUTORIAL_MISSIONS } from '../tutorial';
import type { GameState, MissionDef, WinType } from '../types';
import { evaluateEndConditions } from '../victory';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

function startCustomMission(mission: MissionDef, seed = 42): GameState {
  return startMission(
    createInitialState(0, mission, seed),
    0,
    false,
    { rng: () => 0.5 },
    mission,
  ).state;
}

function makeDefendMission(overrides: Partial<MissionDef> = {}): MissionDef {
  return {
    id: 'test-defend',
    code: 'TEST-DEF',
    title: 'Bastion test',
    shortObj: 'Tenir la zone 3 tours',
    desc: 'Tenir la zone centrale 3 tours puis extraire.',
    winType: 'DEFEND',
    winTarget: 3,
    blackBoxPos: null,
    isExtractionAtEntry: true,
    extractionZone: [
      { x: 1, y: 1 },
      { x: 1, y: 2 },
    ],
    holdZoneTiles: [
      { x: 4, y: 1 },
      { x: 5, y: 1 },
      { x: 6, y: 1 },
      { x: 4, y: 2 },
      { x: 5, y: 2 },
      { x: 6, y: 2 },
      { x: 4, y: 3 },
      { x: 5, y: 3 },
      { x: 6, y: 3 },
    ],
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 4, 1, 1, 1, 1, 1, 1, 0],
      [0, 4, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 0, 0, 1, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 5, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [
      [1, 1, 2, 1],
      [3, 1, 4, 1],
      [5, 3, 5, 4],
    ],
    salvagers: [
      { x: 1, y: 1, dir: 1 },
      { x: 1, y: 2, dir: 1 },
    ],
    initialBlips: [],
    maxTurns: 20,
    ...overrides,
  };
}

function makeMultiPurgeMission(overrides: Partial<MissionDef> = {}): MissionDef {
  return {
    id: 'test-purge-2',
    code: 'TEST-PURGE',
    title: 'Purge double',
    shortObj: 'Purger 2 secteurs',
    desc: 'Purger les 2 secteurs infestés.',
    winType: 'PURGE_ROOM',
    winTarget: 2,
    blackBoxPos: null,
    isExtractionAtEntry: true,
    purgeRoomCenter: { x: 5, y: 2 },
    infestedSectors: [
      {
        id: 'sector-1',
        label: 'Secteur S1',
        center: { x: 5, y: 2 },
        tiles: [
          { x: 4, y: 1 },
          { x: 5, y: 1 },
          { x: 4, y: 2 },
          { x: 5, y: 2 },
        ],
      },
      {
        id: 'sector-2',
        label: 'Secteur S2',
        center: { x: 11, y: 2 },
        tiles: [
          { x: 10, y: 1 },
          { x: 11, y: 1 },
          { x: 10, y: 2 },
          { x: 11, y: 2 },
        ],
      },
    ],
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 4, 1, 1, 3, 3, 0, 0, 0, 0, 3, 3, 0],
      [0, 4, 1, 1, 3, 3, 1, 1, 1, 1, 3, 3, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [
      [1, 1, 2, 1],
      [3, 1, 4, 1],
      [5, 2, 6, 2],
      [9, 2, 10, 2],
    ],
    salvagers: [
      { x: 1, y: 1, dir: 1 },
      { x: 1, y: 2, dir: 1 },
    ],
    squad: { L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER' },
    initialBlips: [],
    maxTurns: 25,
    ...overrides,
  };
}

describe('Jalon 3b — Missions DEFEND et PURGE multi-secteurs', () => {
  describe('1. DEFEND — HOLD_ZONE, compteur T_hold avec RAZ et cycle extraction', () => {
    it("n'avance pas quand la zone est vide et ne se gagne jamais en restant hors zone", () => {
      let state = startCustomMission(makeDefendMission({ winTarget: 3 }));
      expect(state.holdTurns).toBe(0);

      for (let t = 0; t < 6; t++) {
        state = evaluateEndConditions({ ...state, turn: state.turn + 1 }, { type: 'TURN_END' });
        expect(state.holdTurns).toBe(0);
        expect(state.objectiveComplete).toBeFalsy();
        expect(state.phase).toBe('SALVAGERS');
      }
    });

    it('repart strictement de zéro si la zone est vidée en cours de décompte', () => {
      let state = startCustomMission(makeDefendMission({ winTarget: 3 }));
      // Entrer dans HOLD_ZONE (4,1)
      state = {
        ...state,
        salvagers: state.salvagers.map((s, idx) => (idx === 0 ? { ...s, x: 4, y: 1 } : s)),
      };
      state = evaluateEndConditions({ ...state, turn: 2 }, { type: 'TURN_END' });
      expect(state.holdTurns).toBe(1);
      state = evaluateEndConditions({ ...state, turn: 3 }, { type: 'TURN_END' });
      expect(state.holdTurns).toBe(2);
      expect(state.objectiveComplete).toBeFalsy();

      // Sortir de la zone : le résumé HUD avertit immédiatement du risque de RAZ
      const vacated: GameState = {
        ...state,
        salvagers: state.salvagers.map((s) => ({ ...s, x: 2, y: 1 })),
      };
      expect(getObjectiveSummary(vacated)).toContain('RAZ');

      // Fin de tour hors zone -> remise à zéro !
      state = evaluateEndConditions({ ...vacated, turn: 4 }, { type: 'TURN_END' });
      expect(state.holdTurns).toBe(0);
      expect(state.objectiveComplete).toBeFalsy();

      // Revenir en zone : doit tenir à nouveau 3 tours complets
      state = {
        ...state,
        salvagers: state.salvagers.map((s, idx) => (idx === 0 ? { ...s, x: 5, y: 2 } : s)),
      };
      state = evaluateEndConditions({ ...state, turn: 5 }, { type: 'TURN_END' });
      expect(state.holdTurns).toBe(1);
      state = evaluateEndConditions({ ...state, turn: 6 }, { type: 'TURN_END' });
      expect(state.holdTurns).toBe(2);
      state = evaluateEndConditions({ ...state, turn: 7 }, { type: 'TURN_END' });
      expect(state.holdTurns).toBe(3);
      expect(state.objectiveComplete).toBe(true);
      expect(state.phase).toBe('SALVAGERS');

      // Repli vers l'extraction -> victoire
      const extracted = evaluateEndConditions(
        {
          ...state,
          salvagers: state.salvagers.map((s, idx) => (idx === 0 ? { ...s, x: 1, y: 1 } : s)),
        },
        { type: 'MOVE' },
      );
      expect(extracted.phase).toBe('GAMEOVER');
      expect(extracted.gameOver?.victory).toBe(true);
    });

    it("supporte aussi l'extraction distante (isExtractionAtEntry === false) après T_hold", () => {
      const res = generateSegmentMap({
        seed: 44,
        level: 8,
        winType: 'DEFEND',
        isExtractionAtEntry: false,
      });
      expect(res.fallback).toBe(false);
      expect(res.mission.isExtractionAtEntry).toBe(false);
      let state = startCustomMission(res.mission, 44);
      const holdPt = res.mission.holdZoneTiles![0];
      const extPt = res.mission.extractionZone![0];

      // Tenir T_hold tours
      state = {
        ...state,
        salvagers: state.salvagers.map((s, idx) =>
          idx === 0 ? { ...s, x: holdPt.x, y: holdPt.y } : s,
        ),
      };
      for (let t = 0; t < res.mission.winTarget; t++) {
        state = evaluateEndConditions({ ...state, turn: state.turn + 1 }, { type: 'TURN_END' });
      }
      expect(state.objectiveComplete).toBe(true);
      expect(state.phase).toBe('SALVAGERS');

      // Rester sur ENTRY (tuile 4) ne gagne pas quand isExtractionAtEntry=false
      const entryTile = res.blueprint.entry.tiles[0];
      const onEntry = evaluateEndConditions(
        {
          ...state,
          salvagers: state.salvagers.map((s, idx) =>
            idx === 0 ? { ...s, x: entryTile.x, y: entryTile.y } : s,
          ),
        },
        { type: 'MOVE' },
      );
      expect(onEntry.phase).toBe('SALVAGERS');

      // Rejoindre extractionZone gagne
      const onExt = evaluateEndConditions(
        {
          ...onEntry,
          salvagers: onEntry.salvagers.map((s, idx) =>
            idx === 0 ? { ...s, x: extPt.x, y: extPt.y } : s,
          ),
        },
        { type: 'MOVE' },
      );
      expect(onExt.phase).toBe('GAMEOVER');
      expect(onExt.gameOver?.victory).toBe(true);
    });

    it('conserve SURVIVE_TURNS en tutoriel et impose le cycle extraction hors tutoriel', () => {
      const refSurvive = REFERENCE_MISSIONS.find((m) => m.winType === 'SURVIVE_TURNS')!;
      let state = startCustomMission(refSurvive);
      // Hors de la zone d'extraction (4), dépasser winTarget marque objectiveComplete sans clore
      state = {
        ...state,
        turn: refSurvive.winTarget + 1,
        salvagers: state.salvagers.map((s) => ({ ...s, x: 4, y: 2 })),
      };
      const mid = evaluateEndConditions(state, { type: 'TURN_END' });
      expect(mid.objectiveComplete).toBe(true);
      expect(mid.phase).toBe('SALVAGERS');

      // Rejoindre la zone d'extraction (8,5) conclut la victoire
      const won = evaluateEndConditions(
        {
          ...mid,
          salvagers: mid.salvagers.map((s, idx) => (idx === 0 ? { ...s, x: 8, y: 5 } : s)),
        },
        { type: 'MOVE' },
      );
      expect(won.phase).toBe('GAMEOVER');
      expect(won.gameOver?.victory).toBe(true);

      // En mode tutoriel, victoire immédiate conservée sans extraction
      const tutoSurvive = { ...refSurvive, id: 'tuto-survive', isTutorial: true };
      const tutoWon = evaluateEndConditions(
        {
          ...startCustomMission(tutoSurvive),
          turn: tutoSurvive.winTarget + 1,
          salvagers: state.salvagers.map((s) => ({ ...s, x: 4, y: 2 })),
        },
        { type: 'TURN_END' },
      );
      expect(tutoWon.phase).toBe('GAMEOVER');
      expect(tutoWon.gameOver?.victory).toBe(true);
    });
  });

  describe('2. PURGE — 1 à 3 secteurs infestés et rétrocompatibilité 1 secteur', () => {
    it('2 secteurs : purger le 1er ne gagne pas (ni ne double-compte) ; purger les 2 gagne', () => {
      const m = makeMultiPurgeMission();
      let state = startCustomMission(m);
      const torch = state.salvagers.find((s) => s.isTorch)!;
      expect(getObjectiveSummary(state)).toBe('Secteurs purgés : 0/2');

      // Purger secteur 1
      state = evaluateEndConditions(state, {
        type: 'TORCH',
        salvager: torch,
        tiles: m.infestedSectors![0].tiles,
      });
      expect(state.purgedSectors).toEqual(['sector-1']);
      expect(state.phase).toBe('SALVAGERS');
      expect(state.objectiveComplete).toBe(false);
      expect(getObjectiveSummary(state)).toBe('Secteurs purgés : 1/2');

      // Re-purger secteur 1 ne complète pas l'objectif
      state = evaluateEndConditions(state, {
        type: 'TORCH',
        salvager: torch,
        tiles: m.infestedSectors![0].tiles,
      });
      expect(state.purgedSectors).toEqual(['sector-1']);
      expect(state.phase).toBe('SALVAGERS');

      // Purger secteur 2 -> victoire
      const won = evaluateEndConditions(state, {
        type: 'TORCH',
        salvager: torch,
        tiles: m.infestedSectors![1].tiles,
      });
      expect(won.purgedSectors).toEqual(['sector-1', 'sector-2']);
      expect(won.phase).toBe('GAMEOVER');
      expect(won.gameOver?.victory).toBe(true);
    });

    it('2 secteurs avec isExtractionAtEntry=false exige le repli vers extractionZone après le 2e secteur', () => {
      const m = makeMultiPurgeMission({
        isExtractionAtEntry: false,
        extractionZone: [{ x: 2, y: 1 }],
      });
      let state = startCustomMission(m);
      const torch = state.salvagers.find((s) => s.isTorch)!;

      state = evaluateEndConditions(state, {
        type: 'TORCH',
        salvager: torch,
        tiles: m.infestedSectors![0].tiles,
      });
      expect(state.objectiveComplete).toBe(false);

      state = evaluateEndConditions(state, {
        type: 'TORCH',
        salvager: torch,
        tiles: m.infestedSectors![1].tiles,
      });
      expect(state.objectiveComplete).toBe(true);
      expect(state.phase).toBe('SALVAGERS');

      const extracted = evaluateEndConditions(
        {
          ...state,
          salvagers: state.salvagers.map((s, idx) => (idx === 0 ? { ...s, x: 2, y: 1 } : s)),
        },
        { type: 'MOVE' },
      );
      expect(extracted.phase).toBe('GAMEOVER');
      expect(extracted.gameOver?.victory).toBe(true);
    });

    it('conserve la victoire immédiate en tutoriel (tuto4) et la rétrocompatibilité 1 secteur sur mission1', () => {
      // tuto4 : victoire immédiate conservée
      const tutoState = startCustomMission(TUTORIAL_MISSIONS[3]);
      const tutoTorch = tutoState.salvagers.find((s) => s.isTorch)!;
      let tutoReactor = { x: 0, y: 0 };
      for (let y = 0; y < tutoState.rows; y++) {
        for (let x = 0; x < tutoState.cols; x++) {
          if (tutoState.grid[y][x] === 3) tutoReactor = { x, y };
        }
      }
      const tutoWon = evaluateEndConditions(tutoState, {
        type: 'TORCH',
        salvager: tutoTorch,
        tiles: [tutoReactor],
      });
      expect(tutoWon.phase).toBe('GAMEOVER');
      expect(tutoWon.gameOver?.victory).toBe(true);
      expect(tutoWon.gameOver?.message).toContain('Baie des Réacteurs');

      // mission1 (non-tutoriel) : 1 seul secteur synthétisé depuis les tuiles 3, suivi d'extraction
      const m1Base = startCustomMission(REFERENCE_MISSIONS[0]);
      const m1Out = {
        ...m1Base,
        salvagers: m1Base.salvagers.map((s) => ({ ...s, x: 6, y: 8 })),
      };
      const m1Torch = m1Out.salvagers.find((s) => s.isTorch)!;
      let m1Reactor = { x: 0, y: 0 };
      for (let y = 0; y < m1Out.rows; y++) {
        for (let x = 0; x < m1Out.cols; x++) {
          if (m1Out.grid[y][x] === 3) m1Reactor = { x, y };
        }
      }
      const m1Mid = evaluateEndConditions(m1Out, {
        type: 'TORCH',
        salvager: m1Torch,
        tiles: [m1Reactor],
      });
      expect(m1Mid.objectiveComplete).toBe(true);
      expect(m1Mid.phase).toBe('SALVAGERS');

      const m1Won = evaluateEndConditions(
        {
          ...m1Mid,
          salvagers: m1Mid.salvagers.map((s, idx) => (idx === 0 ? { ...s, x: 4, y: 8 } : s)),
        },
        { type: 'MOVE' },
      );
      expect(m1Won.phase).toBe('GAMEOVER');
      expect(m1Won.gameOver?.victory).toBe(true);
    });
  });

  describe('3. Génération — HOLD_ZONE (2..4 portes) et PURGE sur branches distinctes', () => {
    it('génère HOLD_ZONE conforme (3×3..4×4, 2..4 accès à portes, brèches proches, atteignable) sur tous paliers', () => {
      for (const level of [2, 6, 12, 25, 45]) {
        for (let seed = 1; seed <= 10; seed++) {
          const res = generateSegmentMap({ seed, level, winType: 'DEFEND' });
          expect(res.fallback, `DEFEND level=${level} seed=${seed}`).toBe(false);
          const m = res.mission;
          const hold = m.holdZoneTiles ?? [];
          expect(hold.length).toBeGreaterThanOrEqual(9);
          expect(hold.length).toBeLessThanOrEqual(16);
          const xs = hold.map((p) => p.x);
          const ys = hold.map((p) => p.y);
          expect(Math.max(...xs) - Math.min(...xs) + 1).toBeGreaterThanOrEqual(3);
          expect(Math.max(...xs) - Math.min(...xs) + 1).toBeLessThanOrEqual(4);
          expect(Math.max(...ys) - Math.min(...ys) + 1).toBeGreaterThanOrEqual(3);
          expect(Math.max(...ys) - Math.min(...ys) + 1).toBeLessThanOrEqual(4);

          const started = startCustomMission(m, seed);
          const holdSet = new Set(hold.map((p) => `${p.x},${p.y}`));
          const doorGroups = new Set<string>();
          for (const p of hold) {
            for (const [dx, dy] of [
              [0, -1],
              [1, 0],
              [0, 1],
              [-1, 0],
            ]) {
              const nx = p.x + dx;
              const ny = p.y + dy;
              if (
                ny < 0 ||
                ny >= started.rows ||
                nx < 0 ||
                nx >= started.cols ||
                started.grid[ny][nx] === 0
              ) {
                continue;
              }
              if (holdSet.has(`${nx},${ny}`)) continue;
              const k = `${Math.min(p.x, nx)},${Math.min(p.y, ny)}|${Math.max(p.x, nx)},${Math.max(p.y, ny)}`;
              const door = started.doors[k];
              expect(door, `accès sans porte sur HOLD_ZONE ${k}`).toBeDefined();
              doorGroups.add(door.pair && door.pair < k ? door.pair : k);
            }
          }
          expect(doorGroups.size).toBeGreaterThanOrEqual(2);
          expect(doorGroups.size).toBeLessThanOrEqual(4);

          const holdBfs = computeBfsDistances(started.grid, hold);
          const minEntryDist = Math.min(
            ...started.entryPoints.map((ep) => holdBfs.get(`${ep.x},${ep.y}`) ?? Infinity),
          );
          expect(minEntryDist).toBeLessThanOrEqual(22);

          const ap = computeMissionOptimalAp(m);
          expect(ap.reachable).toBe(true);
          expect(ap.ratio).toBeLessThanOrEqual(PA_OPT_MAX_RATIO);
        }
      }
    }, 30_000);

    it('génère 1 à 3 secteurs PURGE_ROOM disjoints, accessibles et sur des branches distinctes', () => {
      const seenCounts = new Set<number>();
      for (const level of [1, 6, 15, 30, 50]) {
        for (let seed = 1; seed <= 12; seed++) {
          const res = generateSegmentMap({ seed, level, winType: 'PURGE_ROOM' });
          expect(res.fallback, `PURGE level=${level} seed=${seed}`).toBe(false);
          const m = res.mission;
          const sectors = m.infestedSectors ?? [];
          expect(sectors.length).toBeGreaterThanOrEqual(1);
          expect(sectors.length).toBeLessThanOrEqual(3);
          if (level === 1) expect(sectors.length).toBe(1);
          else expect(sectors.length).toBeGreaterThanOrEqual(2);
          seenCounts.add(sectors.length);
          expect(m.winTarget).toBe(sectors.length);

          const started = startCustomMission(m, seed);
          const bfs = computeBfsDistances(
            started.grid,
            m.salvagers.map((s) => ({ x: s.x, y: s.y })),
          );
          const allTileKeys = new Set<string>();
          const secIdSets = sectors.map((sec) => {
            const ids = new Set<number>();
            for (const p of sec.tiles) {
              const k = `${p.x},${p.y}`;
              expect(allTileKeys.has(k)).toBe(false);
              allTileKeys.add(k);
              expect(bfs.has(k)).toBe(true);
              expect(started.grid[p.y][p.x]).toBe(3);
              ids.add(started.sections[p.y][p.x]);
            }
            return ids;
          });

          // Vérification topologique : paires de secteurs sur branches/sections distinctes (BFS >= 5)
          for (let i = 0; i < sectors.length; i++) {
            const secBfs = computeBfsDistances(started.grid, sectors[i].tiles);
            for (let j = i + 1; j < sectors.length; j++) {
              const minD = Math.min(
                ...sectors[j].tiles.map((p) => secBfs.get(`${p.x},${p.y}`) ?? Infinity),
              );
              expect(minD).toBeGreaterThanOrEqual(5);
              for (const id of secIdSets[j]) {
                expect(secIdSets[i].has(id)).toBe(false);
              }
            }
          }

          const ap = computeMissionOptimalAp(m);
          expect(ap.reachable).toBe(true);
          expect(ap.ratio).toBeLessThanOrEqual(PA_OPT_MAX_RATIO);
        }
      }
      expect(seenCounts.has(1)).toBe(true);
      expect(seenCounts.has(2)).toBe(true);
      expect(seenCounts.has(3)).toBe(true);
    }, 30_000);

    it('applique le plancher à 2 secteurs PURGE_ROOM hors palier 1 dans la validation et le fallback', () => {
      // Palier 1 (Initiation) : 1 secteur reste valide pour la découverte
      const t1 = generateSegmentMap({ seed: 1, level: 1, winType: 'PURGE_ROOM' }).mission;
      expect(t1.infestedSectors).toHaveLength(1);
      const t1Prof = computeDifficultyProfile(1);
      const t1Check = validateGeneratedMission(
        t1,
        {
          ...t1Prof,
          colsRange: [t1.map[0].length, t1.map[0].length],
          rowsRange: [t1.map.length, t1.map.length],
        },
        { mapBounds: SEGMENT_MAP_BOUNDS },
      );
      expect(t1Check.violations).toEqual([]);

      // Hors palier 1 (tier >= 2) : validateGeneratedMission rejette 1 secteur (ou infestedSectors absent)
      const t2Prof = computeDifficultyProfile(6);
      const invalidSingle = validateGeneratedMission(
        { ...t1, isProcedural: true },
        {
          ...t2Prof,
          colsRange: [t1.map[0].length, t1.map[0].length],
          rowsRange: [t1.map.length, t1.map.length],
        },
        { mapBounds: SEGMENT_MAP_BOUNDS },
      );
      expect(invalidSingle.valid).toBe(false);
      expect(invalidSingle.violations.some((v) => v.includes('secteurs infestés hors bornes'))).toBe(
        true,
      );

      // Fallback garanti : 1 secteur au palier 1, 2 secteurs valides sur branches distinctes aux paliers 2..5
      const fb1 = buildGuaranteedFallbackMission(1, computeDifficultyProfile(1), 'PURGE_ROOM');
      expect(fb1.infestedSectors).toHaveLength(1);
      for (const level of [4, 10, 20, 40]) {
        const prof = computeDifficultyProfile(level);
        const fb = buildGuaranteedFallbackMission(level, prof, 'PURGE_ROOM');
        expect(fb.infestedSectors).toHaveLength(2);
        expect(fb.winTarget).toBe(2);
        const W = fb.map[0].length;
        const H = fb.map.length;
        const v = validateGeneratedMission(fb, { ...prof, colsRange: [W, W], rowsRange: [H, H] });
        expect(v.violations, `fallback PURGE level=${level}`).toEqual([]);
      }
    });
  });

  describe('4. IA escouade — tenue de zone DEFEND, purge multi-secteurs et repli', () => {
    it("en DEFEND, le bot entre en HOLD_ZONE, y reste jusqu'à objectiveComplete puis extrait", () => {
      const m = generateSegmentMission({ seed: 22, level: 5, winType: 'DEFEND' });
      const started = startMission(
        createInitialState(0, m, 22),
        0,
        false,
        { rng: () => 0.5 },
        m,
      ).state;
      // Sans pression écrasante, vérifier étape par étape que le bot reste en zone jusqu'à T_hold puis sort
      let state: GameState = {
        ...started,
        spored: [],
        blips: [],
        entryPoints: [],
        blipReserve: [],
      };
      const holdSet = new Set(m.holdZoneTiles!.map((p) => `${p.x},${p.y}`));
      let sawObjectiveComplete = false;
      let exitedBeforeObjective = false;

      for (let turn = 0; turn < 14 && state.phase !== 'GAMEOVER'; turn++) {
        const hadObj = Boolean(state.objectiveComplete);
        const sTurn = playSalvagerTurn(state);
        state = sTurn.state;
        if (!hadObj && !state.objectiveComplete && (state.holdTurns ?? 0) > 0) {
          const anyInside = state.salvagers.some((u) => u.alive && holdSet.has(`${u.x},${u.y}`));
          if (!anyInside) exitedBeforeObjective = true;
        }
        if (state.phase === 'SPORED') {
          state = playSporedPhase(state).state;
        }
        if (state.objectiveComplete) sawObjectiveComplete = true;
      }

      expect(exitedBeforeObjective).toBe(false);
      expect(sawObjectiveComplete).toBe(true);
      expect(state.phase).toBe('GAMEOVER');
      expect(state.gameOver?.victory).toBe(true);

      // Aussi jouable de bout en bout avec les vrais renforts via runMatch
      const sim = runMatch({ mission: m, seed: 22 });
      expect(['VICTORY', 'DEFEAT']).toContain(sim.outcome);
    }, 20_000);

    it('en PURGE multi-secteurs, le bot purge le secteur le plus proche puis le suivant jusqu’à la victoire', () => {
      const m = makeMultiPurgeMission({ isExtractionAtEntry: false, extractionZone: [{ x: 1, y: 1 }] });
      const base = startCustomMission(m, 33);
      let state: GameState = { ...base, entryPoints: [], blipReserve: [] };
      const orderObserved: string[] = [];

      for (let turn = 0; turn < 16 && state.phase !== 'GAMEOVER'; turn++) {
        state = playSalvagerTurn(state).state;
        for (const id of state.purgedSectors ?? []) {
          if (!orderObserved.includes(id)) orderObserved.push(id);
        }
        if (state.phase === 'SPORED') {
          state = playSporedPhase(state).state;
        }
      }

      expect(orderObserved).toEqual(['sector-1', 'sector-2']);
      expect(state.objectiveComplete).toBe(true);
      expect(state.phase).toBe('GAMEOVER');
      expect(state.gameOver?.victory).toBe(true);
    }, 20_000);
  });

  describe('5. Sauvegardes — round-trip DEFEND/PURGE et rétrocompatibilité', () => {
    it('préserve holdZoneTiles, holdTurns et objectiveComplete sur un round-trip DEFEND', () => {
      const m = generateSegmentMission({ seed: 19, level: 6, winType: 'DEFEND' });
      let state = startCustomMission(m, 19);
      const holdPt = m.holdZoneTiles![0];
      state = {
        ...state,
        salvagers: state.salvagers.map((s, idx) =>
          idx === 0 ? { ...s, x: holdPt.x, y: holdPt.y } : s,
        ),
      };
      state = evaluateEndConditions({ ...state, turn: 2 }, { type: 'TURN_END' });
      expect(state.holdTurns).toBe(1);

      const raw = serializeGame(state, 1_700_000_000_000);
      const reloaded = parseSavedSession(raw)?.game;
      expect(reloaded).toBeDefined();
      expect(reloaded!.mission.holdZoneTiles).toEqual(m.holdZoneTiles);
      expect(reloaded!.holdTurns).toBe(1);

      // Après rechargement, continuer à tenir atteint objectiveComplete puis l'extraction gagne
      let cur = reloaded!;
      while (!cur.objectiveComplete) {
        cur = evaluateEndConditions({ ...cur, turn: cur.turn + 1 }, { type: 'TURN_END' });
      }
      expect(cur.objectiveComplete).toBe(true);
      const extPt = cur.mission.extractionZone![0];
      const won = evaluateEndConditions(
        {
          ...cur,
          salvagers: cur.salvagers.map((s, idx) =>
            idx === 0 ? { ...s, x: extPt.x, y: extPt.y } : s,
          ),
        },
        { type: 'MOVE' },
      );
      expect(won.phase).toBe('GAMEOVER');
      expect(won.gameOver?.victory).toBe(true);
    });

    it('préserve infestedSectors et purgedSectors sur un round-trip PURGE multi-secteurs', () => {
      const m = makeMultiPurgeMission();
      let state = startCustomMission(m, 51);
      const torch = state.salvagers.find((s) => s.isTorch)!;
      state = evaluateEndConditions(state, {
        type: 'TORCH',
        salvager: torch,
        tiles: m.infestedSectors![0].tiles,
      });
      expect(state.purgedSectors).toEqual(['sector-1']);

      const raw = serializeGame(state, 1_700_000_000_000);
      const reloaded = parseSavedSession(raw)?.game;
      expect(reloaded).toBeDefined();
      expect(reloaded!.mission.infestedSectors).toEqual(m.infestedSectors);
      expect(reloaded!.purgedSectors).toEqual(['sector-1']);

      const won = evaluateEndConditions(reloaded!, {
        type: 'TORCH',
        salvager: torch,
        tiles: m.infestedSectors![1].tiles,
      });
      expect(won.phase).toBe('GAMEOVER');
      expect(won.gameOver?.victory).toBe(true);
    });

    it('charge sans erreur une sauvegarde antérieure sans holdZoneTiles/holdTurns/infestedSectors/purgedSectors', () => {
      const legacyPurge = {
        ...REFERENCE_MISSIONS[0],
        infestedSectors: undefined,
      };
      const started = startCustomMission(legacyPurge, 12);
      const legacyState = {
        ...started,
        holdTurns: undefined,
        purgedSectors: undefined,
      };
      const raw = serializeGame(legacyState, 1_700_000_000_000);
      const reloaded = parseSavedSession(raw)?.game;
      expect(reloaded).toBeDefined();
      expect(reloaded!.mission.infestedSectors).toBeUndefined();
      expect(reloaded!.purgedSectors).toBeUndefined();

      const torch = reloaded!.salvagers.find((s) => s.isTorch)!;
      let reactorTile = { x: 0, y: 0 };
      for (let y = 0; y < reloaded!.rows; y++) {
        for (let x = 0; x < reloaded!.cols; x++) {
          if (reloaded!.grid[y][x] === 3) reactorTile = { x, y };
        }
      }
      const won = evaluateEndConditions(reloaded!, {
        type: 'TORCH',
        salvager: torch,
        tiles: [reactorTile],
      });
      expect(won.phase).toBe('GAMEOVER');
      expect(won.gameOver?.victory).toBe(true);
    });
  });

  describe('6. Rotation, libellés, icônes et URL', () => {
    it('exclut DEFEND du palier Initiation (contrats 1..3 et tier 1)', () => {
      expect(WIN_TYPE_WEIGHTS_BY_TIER[1].DEFEND).toBe(0);
      for (let n = 1; n <= 3; n++) {
        expect(proceduralWinType(n)).not.toBe('DEFEND');
      }
      for (let seed = 1; seed <= 40; seed++) {
        const wt = chooseWinTypeByTier(1, createRng(mixSeed(seed, 0x77a1)));
        expect(wt).not.toBe('DEFEND');
      }
      expect(ALL_PROCEDURAL_WIN_TYPES).toContain('DEFEND');
      expect(ALL_PROCEDURAL_WIN_TYPES).toContain('PURGE_ROOM');
    });

    it('expose des libellés, icônes distinctes et paramètres URL pour DEFEND et PURGE', () => {
      const allWinTypes: readonly WinType[] = [
        'PURGE_ROOM',
        'KILL_COUNT',
        'BOX_RETRIEVAL',
        'SURVIVE_TURNS',
        'REACH_EXIT',
        'ASSASSINATION',
        'SECURE',
        'DEFEND',
      ];
      for (const wt of allWinTypes) {
        expect(WIN_TYPE_LABELS[wt]).toBeTruthy();
        expect(getObjectiveIcon(wt)).toBeTruthy();
      }
      expect(new Set(allWinTypes.map((wt) => getObjectiveIcon(wt))).size).toBe(allWinTypes.length);
      expect(WIN_TYPE_LABELS.DEFEND).toBe('Défense de zone');

      const defendUrl = parseGameSeedParams('?seed=44&type=DEFEND');
      expect(defendUrl?.winType).toBe('DEFEND');
      expect(defendUrl?.isExtractionAtEntry).toBe(false);
      const resolvedDef = resolveUrlSeedMission(defendUrl!);
      expect(resolvedDef.mission.winType).toBe('DEFEND');
      expect(resolvedDef.mission.holdZoneTiles?.length).toBeGreaterThanOrEqual(9);

      const purgeUrl = parseGameSeedParams('?seed=55&type=PURGE&level=15');
      expect(purgeUrl?.winType).toBe('PURGE_ROOM');
      expect(purgeUrl?.isExtractionAtEntry).toBe(false);
      const resolvedPurge = resolveUrlSeedMission(purgeUrl!);
      expect(resolvedPurge.mission.winType).toBe('PURGE_ROOM');
      expect(resolvedPurge.mission.infestedSectors?.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('7. Échelonnement des renforts PURGE_ROOM multi-secteurs', () => {
    it('laisse tous les autres types de mission et PURGE_ROOM à 1 secteur strictement inchangés', () => {
      const otherTypes: readonly WinType[] = [
        'KILL_COUNT',
        'BOX_RETRIEVAL',
        'DEFEND',
        'ASSASSINATION',
        'SECURE',
        'SURVIVE_TURNS',
      ];
      for (const level of [1, 6, 12, 25, 47]) {
        const profile = computeDifficultyProfile(level);
        expect(resolvePurgeMultiSectorPoolCap(profile.tier, 1)).toBeNull();
        expect(resolveMissionReinforceBalance(profile, 'PURGE_ROOM', 1)).toEqual({
          reinforcePerTurn: profile.reinforcePerTurn,
          reinforceRampTurn: profile.reinforceRampTurn,
          maxActiveSpored: profile.maxActiveSpored,
        });
        for (const wt of otherTypes) {
          for (const sectors of [1, 2, 3]) {
            expect(resolveMissionReinforceBalance(profile, wt, sectors)).toEqual({
              reinforcePerTurn: profile.reinforcePerTurn,
              reinforceRampTurn: profile.reinforceRampTurn,
              maxActiveSpored: profile.maxActiveSpored,
            });
          }
        }
      }

      // Vérification sur des cartes générées non-PURGE_ROOM au palier 5 (niveau 45)
      const level5 = 45;
      const prof5 = computeDifficultyProfile(level5);
      for (const wt of ['KILL_COUNT', 'BOX_RETRIEVAL', 'DEFEND', 'ASSASSINATION', 'SECURE'] as const) {
        const m = generateSegmentMap({ seed: 5, level: level5, winType: wt }).mission;
        expect(m.balance?.reinforcePerTurn).toBe(prof5.reinforcePerTurn);
        expect(m.balance?.reinforceRampTurn).toBe(prof5.reinforceRampTurn);
        expect(m.balance?.maxActiveSpored).toBe(prof5.maxActiveSpored);
        expect(computeMissionCreaturePoolSpec(m).total).toBe(m.creaturePool!.total);
      }

      // Contrat #1 (PURGE_ROOM palier 1, 1 secteur) strictement inchangé
      const m1 = buildProceduralMission(1);
      const prof1 = computeDifficultyProfile(1);
      expect(m1.winType).toBe('PURGE_ROOM');
      expect(m1.infestedSectors).toHaveLength(1);
      expect(m1.balance?.reinforcePerTurn).toBe(prof1.reinforcePerTurn);
      expect(m1.balance?.reinforceRampTurn).toBe(prof1.reinforceRampTurn);
      expect(m1.balance?.maxActiveSpored).toBe(prof1.maxActiveSpored);
    }, 30_000);

    it('ralentit la montée en puissance et plafonne le vivier proportionnellement aux secteurs et au palier', () => {
      for (const level of [6, 15, 25, 47]) {
        const profile = computeDifficultyProfile(level);
        const r1 = resolveMissionReinforceBalance(profile, 'PURGE_ROOM', 1);
        const r2 = resolveMissionReinforceBalance(profile, 'PURGE_ROOM', 2);
        const r3 = resolveMissionReinforceBalance(profile, 'PURGE_ROOM', 3);

        expect(r2.reinforcePerTurn).toBe(1);
        expect(r3.reinforcePerTurn).toBe(1);
        expect(r2.reinforceRampTurn).toBeGreaterThan(r1.reinforceRampTurn);
        expect(r3.reinforceRampTurn).toBeGreaterThan(r2.reinforceRampTurn);
        expect(r2.maxActiveSpored).toBeLessThanOrEqual(r1.maxActiveSpored);
        expect(r3.maxActiveSpored).toBeLessThanOrEqual(r2.maxActiveSpored);
        expect(r3.maxActiveSpored).toBeGreaterThanOrEqual(6);

        const cap2 = resolvePurgeMultiSectorPoolCap(profile.tier, 2);
        const cap3 = resolvePurgeMultiSectorPoolCap(profile.tier, 3);
        if (profile.tier <= 2) {
          expect(cap2).toBeNull();
          expect(cap3).toBeNull();
        } else {
          expect(cap2).not.toBeNull();
          expect(cap3).not.toBeNull();
          expect(cap3!).toBeLessThan(cap2!);
          expect(cap3!).toBeGreaterThanOrEqual(12);
        }
      }

      // Vérifie les contrats cibles et témoins réels + fallback multi-secteurs
      for (const seed of [6, 12, 15, 21, 30, 47, 52, 69, 74]) {
        const m = buildProceduralMission(seed);
        const prof = computeDifficultyProfile(seed);
        const sectors = m.infestedSectors?.length ?? 1;
        expect(m.winType).toBe('PURGE_ROOM');
        expect(sectors).toBeGreaterThanOrEqual(2);
        const expected = resolveMissionReinforceBalance(prof, 'PURGE_ROOM', sectors);
        expect(m.balance?.reinforcePerTurn).toBe(expected.reinforcePerTurn);
        expect(m.balance?.reinforceRampTurn).toBe(expected.reinforceRampTurn);
        expect(m.balance?.maxActiveSpored).toBe(expected.maxActiveSpored);
        expect(computeMissionCreaturePoolSpec(m).total).toBe(m.creaturePool!.total);
        const cap = resolvePurgeMultiSectorPoolCap(prof.tier, sectors);
        if (cap !== null) {
          expect(m.creaturePool!.total).toBeLessThanOrEqual(cap);
        }
      }

      const fb5 = buildGuaranteedFallbackMission(47, computeDifficultyProfile(47), 'PURGE_ROOM');
      expect(fb5.infestedSectors).toHaveLength(2);
      expect(fb5.balance?.reinforcePerTurn).toBe(1);
      expect(fb5.balance?.reinforceRampTurn).toBe(11);
      expect(fb5.creaturePool!.total).toBeLessThanOrEqual(24);
    }, 30_000);

    it('limite effectivement les renforts en phase REINFORCE sur PURGE_ROOM palier 5 sans freiner ASSASSINATION palier 5', () => {
      const purge5 = buildProceduralMission(47); // PURGE_ROOM, palier 5, 2 secteurs
      const assas5 = buildProceduralMission(48); // ASSASSINATION, palier 5
      expect(purge5.winType).toBe('PURGE_ROOM');
      expect(assas5.winType).toBe('ASSASSINATION');

      const prepareTurn1 = (mission: MissionDef): GameState => {
        const started = startMission(
          createInitialState(0, mission, 123),
          0,
          false,
          { rng: () => 0.5 },
          mission,
        ).state;
        return {
          ...started,
          turn: 1,
          noise: 55,
          blips: [],
          spored: [],
          blipReserve: [],
        };
      };

      const afterPurge = stepAiTurn(initAiTurn(prepareTurn1(purge5)), { rng: () => 0.01 }).state;
      const afterAssas = stepAiTurn(initAiTurn(prepareTurn1(assas5)), { rng: () => 0.01 }).state;

      expect(afterPurge.blipReserve).toHaveLength(1);
      expect(afterAssas.blipReserve).toHaveLength(2);
    });
  });
});
