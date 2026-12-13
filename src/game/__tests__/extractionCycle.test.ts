import { describe, expect, it } from 'vitest';
import { parseSavedSession, serializeGame } from '../../utils/savegame';
import { getObjectiveSummary } from '../../utils/uxHelpers';
import { applyGameAction, createInitialState, startMission } from '../engine';
import {
  ALL_PROCEDURAL_WIN_TYPES,
  PA_OPT_MAX_RATIO,
  SEGMENT_MAP_BOUNDS,
  buildProceduralMission,
  computeDifficultyProfile,
  computeMissionOptimalAp,
  generateSegmentMap,
  generateSegmentMission,
  validateGeneratedMission,
} from '../generator';
import { hashMission } from '../rng';
import { SALVAGER_AI_PROFILES, chooseSalvagerAction } from '../salvagerAi';
import { runMatchDetailed } from '../sim/runMatch';
import { TUTORIAL_MISSIONS } from '../tutorial';
import type { GameState, MissionDef } from '../types';
import { evaluateEndConditions, requiresPostObjectiveExtraction } from '../victory';

function startCustomMission(mission: MissionDef, seed = 42): GameState {
  return startMission(
    createInitialState(0, mission, seed),
    0,
    false,
    { rng: () => 0.5 },
    mission,
  ).state;
}

function makeLinearMission(
  winType: MissionDef['winType'],
  overrides: Partial<MissionDef> = {},
): MissionDef {
  return {
    id: `cycle-${winType.toLowerCase()}`,
    code: `CYC-${winType.slice(0, 3)}`,
    title: `Contrat ${winType}`,
    shortObj: `Objectif ${winType}`,
    desc: `Accomplir ${winType} puis extraire.`,
    winType,
    winTarget: 1,
    blackBoxPos: null,
    isExtractionAtEntry: true,
    extractionZone: [
      { x: 1, y: 1 },
      { x: 1, y: 2 },
    ],
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 4, 1, 1, 1, 1, 1, 1, 0],
      [0, 4, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [[1, 1, 2, 1]],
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

function moveAllSalvagersTo(state: GameState, pos: { x: number; y: number }): GameState {
  return {
    ...state,
    salvagers: state.salvagers.map((s, i) =>
      s.alive ? { ...s, x: pos.x, y: pos.y + (i % 2) } : s,
    ),
  };
}

describe('Cycle générique objectif -> extraction', () => {
  describe('1. Cycle IN_PROGRESS -> OBJECTIVE_COMPLETE -> EXTRACTED pour tous les types', () => {
    it.each([true, false])(
      'PURGE_ROOM (isExtractionAtEntry=%s) exige extraction après purge des secteurs',
      (isExtractionAtEntry) => {
        const extractionZone = isExtractionAtEntry
          ? [
              { x: 1, y: 1 },
              { x: 1, y: 2 },
            ]
          : [
              { x: 7, y: 1 },
              { x: 7, y: 2 },
            ];
        const mission = makeLinearMission('PURGE_ROOM', {
          isExtractionAtEntry,
          extractionZone,
          purgeRoomCenter: { x: 4, y: 1 },
          infestedSectors: [
            {
              id: 'sec-1',
              label: 'Secteur Central',
              center: { x: 4, y: 1 },
              tiles: [
                { x: 4, y: 1 },
                { x: 4, y: 2 },
              ],
            },
          ],
          map: [
            [0, 0, 0, 0, 0, 0, 0, 0, 0],
            [0, 4, 1, 1, 3, 1, 1, 1, 0],
            [0, 4, 1, 1, 3, 1, 1, 1, 0],
            [0, 0, 0, 0, 0, 0, 0, 0, 0],
          ],
        });
        let state = moveAllSalvagersTo(startCustomMission(mission), { x: 4, y: 1 });
        // Purge de l'unique secteur pendant que toute l'escouade est hors zone d'extraction
        state = evaluateEndConditions(
          { ...state, purgedSectors: ['sec-1'] },
          { type: 'TORCH', salvager: state.salvagers[0], tiles: [{ x: 4, y: 2 }] },
        );
        expect(state.objectiveComplete).toBe(true);
        expect(state.phase).toBe('SALVAGERS');
        expect(state.gameOver).toBeNull();
        expect(getObjectiveSummary(state)).toBe("Objectif accompli — rejoindre la zone d'extraction");

        const target = extractionZone[0];
        const extracted = evaluateEndConditions(
          {
            ...state,
            salvagers: state.salvagers.map((s, idx) =>
              idx === 0 ? { ...s, x: target.x, y: target.y } : s,
            ),
          },
          { type: 'MOVE' },
        );
        expect(extracted.phase).toBe('GAMEOVER');
        expect(extracted.gameOver?.victory).toBe(true);
      },
    );

    it('KILL_COUNT ne termine pas au quota atteint hors zone, mais gagne à l’extraction', () => {
      const mission = makeLinearMission('KILL_COUNT', { winTarget: 3 });
      const base = moveAllSalvagersTo(startCustomMission(mission), { x: 5, y: 1 });

      const completed = evaluateEndConditions({ ...base, kills: 3 }, { type: 'KILL' });
      expect(completed.objectiveComplete).toBe(true);
      expect(completed.phase).toBe('SALVAGERS');
      expect(completed.gameOver).toBeNull();

      const extracted = evaluateEndConditions(
        {
          ...completed,
          salvagers: completed.salvagers.map((s, i) => (i === 0 ? { ...s, x: 1, y: 1 } : s)),
        },
        { type: 'MOVE' },
      );
      expect(extracted.phase).toBe('GAMEOVER');
      expect(extracted.gameOver?.victory).toBe(true);
    });

    it('SURVIVE_TURNS hors tutoriel bascule en phase d’extraction à la fin du compte', () => {
      const mission = makeLinearMission('SURVIVE_TURNS', {
        winTarget: 4,
        isExtractionAtEntry: false,
        extractionZone: [
          { x: 7, y: 1 },
          { x: 7, y: 2 },
        ],
      });
      const base = moveAllSalvagersTo(startCustomMission(mission), { x: 3, y: 1 });

      const completed = evaluateEndConditions({ ...base, turn: 5 }, { type: 'TURN_END' });
      expect(completed.objectiveComplete).toBe(true);
      expect(completed.phase).toBe('SALVAGERS');
      expect(completed.gameOver).toBeNull();

      const extracted = evaluateEndConditions(
        {
          ...completed,
          salvagers: completed.salvagers.map((s, i) => (i === 0 ? { ...s, x: 7, y: 1 } : s)),
        },
        { type: 'MOVE' },
      );
      expect(extracted.phase).toBe('GAMEOVER');
      expect(extracted.gameOver?.victory).toBe(true);
    });

    it('DEFEND valide l’objectif après T_hold tours puis gagne uniquement à l’extraction', () => {
      const mission = makeLinearMission('DEFEND', {
        winTarget: 2,
        holdZoneTiles: [
          { x: 4, y: 1 },
          { x: 4, y: 2 },
        ],
      });
      let state = moveAllSalvagersTo(startCustomMission(mission), { x: 4, y: 1 });
      state = evaluateEndConditions({ ...state, turn: 2 }, { type: 'TURN_END' });
      expect(state.holdTurns).toBe(1);
      expect(state.objectiveComplete).toBeFalsy();

      state = evaluateEndConditions({ ...state, turn: 3 }, { type: 'TURN_END' });
      expect(state.holdTurns).toBe(2);
      expect(state.objectiveComplete).toBe(true);
      expect(state.phase).toBe('SALVAGERS');
      expect(state.gameOver).toBeNull();

      const extracted = evaluateEndConditions(
        {
          ...state,
          salvagers: state.salvagers.map((s, i) => (i === 0 ? { ...s, x: 1, y: 1 } : s)),
        },
        { type: 'MOVE' },
      );
      expect(extracted.phase).toBe('GAMEOVER');
      expect(extracted.gameOver?.victory).toBe(true);
    });

    it('ASSASSINATION valide l’objectif à la mort du boss hors zone puis gagne à l’extraction', () => {
      const mission = makeLinearMission('ASSASSINATION', {
        boss: {
          presetId: 'spored_brute',
          x: 6,
          y: 1,
          dir: 3,
        },
        bossRoomTiles: [
          { x: 5, y: 1 },
          { x: 6, y: 1 },
          { x: 5, y: 2 },
          { x: 6, y: 2 },
        ],
      });
      const base = moveAllSalvagersTo(startCustomMission(mission), { x: 4, y: 1 });
      const boss = base.spored.find((st) => st.id === base.bossId);
      expect(boss).toBeDefined();

      const afterBossKill = evaluateEndConditions(
        {
          ...base,
          spored: base.spored.filter((st) => st.id !== boss!.id),
        },
        { type: 'KILL' },
      );
      expect(afterBossKill.objectiveComplete).toBe(true);
      expect(afterBossKill.phase).toBe('SALVAGERS');
      expect(afterBossKill.gameOver).toBeNull();

      const extracted = evaluateEndConditions(
        {
          ...afterBossKill,
          salvagers: afterBossKill.salvagers.map((s, i) => (i === 0 ? { ...s, x: 1, y: 1 } : s)),
        },
        { type: 'MOVE' },
      );
      expect(extracted.phase).toBe('GAMEOVER');
      expect(extracted.gameOver?.victory).toBe(true);
    });

    it('SECURE valide l’objectif au scellement de M_seal brèches puis gagne à l’extraction', () => {
      const mission = makeLinearMission('SECURE', {
        winTarget: 1,
        map: [
          [0, 0, 0, 0, 0, 0, 0, 0, 0],
          [0, 4, 1, 1, 1, 1, 1, 1, 0],
          [0, 4, 1, 1, 1, 1, 1, 1, 0],
          [0, 0, 0, 0, 0, 5, 0, 0, 0],
        ],
      });
      const base = moveAllSalvagersTo(startCustomMission(mission), { x: 5, y: 2 });
      const sealed = applyGameAction(base, {
        type: 'SEAL_SPAWN',
        entryPos: { x: 5, y: 3 },
      }).state;
      expect(sealed.sealedEntries).toHaveLength(1);
      expect(sealed.objectiveComplete).toBe(true);
      expect(sealed.phase).toBe('SALVAGERS');
      expect(sealed.gameOver).toBeNull();

      const extracted = evaluateEndConditions(
        {
          ...sealed,
          salvagers: sealed.salvagers.map((s, i) => (i === 0 ? { ...s, x: 1, y: 1 } : s)),
        },
        { type: 'MOVE' },
      );
      expect(extracted.phase).toBe('GAMEOVER');
      expect(extracted.gameOver?.victory).toBe(true);
    });

    it('BOX_RETRIEVAL exige le portage de la balise vers la zone d’extraction', () => {
      const mission = makeLinearMission('BOX_RETRIEVAL', {
        blackBoxPos: { x: 5, y: 1 },
        isExtractionAtEntry: false,
        extractionZone: [
          { x: 7, y: 1 },
          { x: 7, y: 2 },
        ],
      });
      const base = startCustomMission(mission);
      // Entrer en zone d'extraction SANS la balise ne gagne pas
      const withoutBox = evaluateEndConditions(
        moveAllSalvagersTo(base, { x: 7, y: 1 }),
        { type: 'MOVE' },
      );
      expect(withoutBox.phase).toBe('SALVAGERS');

      // Porter la balise puis rejoindre la zone distante gagne
      const carrying: GameState = {
        ...base,
        blackBoxPos: null,
        salvagers: base.salvagers.map((s, i) =>
          i === 0 ? { ...s, x: 7, y: 1, hasBlackBox: true } : s,
        ),
      };
      expect(getObjectiveSummary(carrying)).toContain("zone d'extraction");
      const won = evaluateEndConditions(carrying, { type: 'MOVE' });
      expect(won.phase).toBe('GAMEOVER');
      expect(won.gameOver?.victory).toBe(true);
    });
  });

  describe('2. Zone d’extraction toujours présente et génération des deux modes', () => {
    it('toute mission procédurale 1..60 possède une extractionZone valide et des deux modes', () => {
      let atEntry = 0;
      let distant = 0;

      for (let n = 1; n <= 60; n++) {
        const m = buildProceduralMission(n);
        expect(m.isTutorial).not.toBe(true);
        expect(typeof m.isExtractionAtEntry).toBe('boolean');
        expect(m.extractionZone?.length, `mission ${n}`).toBeGreaterThan(0);

        if (m.isExtractionAtEntry) atEntry++;
        else distant++;

        const w = m.map[0].length;
        const h = m.map.length;
        const check = validateGeneratedMission(
          m,
          { ...computeDifficultyProfile(n), colsRange: [w, w], rowsRange: [h, h] },
          { mapBounds: SEGMENT_MAP_BOUNDS },
        );
        expect(check.valid, `mission ${n}: ${check.violations.join('; ')}`).toBe(true);

        const pa = computeMissionOptimalAp(m);
        expect(pa.reachable, `mission ${n}`).toBe(true);
        expect(pa.ratio, `mission ${n}`).toBeLessThanOrEqual(PA_OPT_MAX_RATIO);
      }

      expect(atEntry).toBeGreaterThan(0);
      expect(distant).toBeGreaterThan(0);
    }, 30_000);

    it('le générateur produit les deux modes (entrée et distante) pour chacun des 6 types', () => {
      for (const winType of ALL_PROCEDURAL_WIN_TYPES) {
        let sawEntry = false;
        let sawDistant = false;
        for (let s = 1; s <= 40 && !(sawEntry && sawDistant); s++) {
          const m = generateSegmentMap({ seed: s * 17 + 3, level: 8, winType }).mission;
          expect(m.extractionZone?.length, `${winType} seed ${s}`).toBeGreaterThan(0);
          if (m.isExtractionAtEntry) sawEntry = true;
          else sawDistant = true;
        }
        expect(sawEntry, `${winType} doit générer isExtractionAtEntry=true`).toBe(true);
        expect(sawDistant, `${winType} doit générer isExtractionAtEntry=false`).toBe(true);
      }
    }, 30_000);
  });

  describe('3. Exception tutoriels : victoire immédiate conservée', () => {
    it('tous les tutoriels sont exemptés du repli et concluent sans extraction', () => {
      for (const tuto of TUTORIAL_MISSIONS) {
        expect(tuto.isTutorial).toBe(true);
        expect(requiresPostObjectiveExtraction(tuto)).toBe(false);
      }

      // Tuto 2 (KILL_COUNT) : victoire immédiate dès le quota
      const tuto2 = TUTORIAL_MISSIONS.find((t) => t.id === 'tuto2')!;
      const s2 = moveAllSalvagersTo(startCustomMission(tuto2), { x: 4, y: 1 });
      const w2 = evaluateEndConditions({ ...s2, kills: tuto2.winTarget }, { type: 'KILL' });
      expect(w2.phase).toBe('GAMEOVER');
      expect(w2.gameOver?.victory).toBe(true);

      // Tuto 4 (PURGE_ROOM) : victoire immédiate dès la purge du secteur
      const tuto4 = TUTORIAL_MISSIONS.find((t) => t.id === 'tuto4')!;
      const s4 = moveAllSalvagersTo(startCustomMission(tuto4), { x: 4, y: 1 });
      const sectorIds = (tuto4.infestedSectors ?? []).map((s) => s.id);
      const w4 = evaluateEndConditions(
        { ...s4, purgedSectors: sectorIds.length > 0 ? sectorIds : ['sector-1'] },
        { type: 'TORCH', salvager: s4.salvagers[0], tiles: [{ x: 5, y: 1 }] },
      );
      expect(w4.phase).toBe('GAMEOVER');
      expect(w4.gameOver?.victory).toBe(true);
    });
  });

  describe('4. Rétrocompatibilité des sauvegardes antérieures', () => {
    it('hydrate extractionZone et objectiveComplete sur une sauvegarde déjà accomplie et termine proprement', () => {
      const legacyMission: MissionDef = {
        ...makeLinearMission('KILL_COUNT', { winTarget: 2 }),
        extractionZone: undefined,
        isExtractionAtEntry: undefined,
      };
      const base = moveAllSalvagersTo(startCustomMission(legacyMission), { x: 5, y: 1 });
      const preCycleSavedState: GameState = {
        ...base,
        kills: 2,
        objectiveComplete: undefined,
      };
      const raw = serializeGame(preCycleSavedState, 1700000000000);
      const parsed = parseSavedSession(raw);

      expect(parsed).not.toBeNull();
      const loaded = parsed!.game;
      expect(loaded.phase).toBe('SALVAGERS');
      expect(loaded.objectiveComplete).toBe(true);
      expect(loaded.mission.extractionZone).toEqual([
        { x: 1, y: 1 },
        { x: 1, y: 2 },
      ]);
      expect(getObjectiveSummary(loaded)).toBe("Objectif accompli — rejoindre la zone d'extraction");
      expect(loaded.logs.some((l) => l.msg.includes("zone d'extraction"))).toBe(true);

      // Rejoindre la zone hydratée conclut proprement en victoire
      const won = evaluateEndConditions(
        {
          ...loaded,
          salvagers: loaded.salvagers.map((s, i) => (i === 0 ? { ...s, x: 1, y: 1 } : s)),
        },
        { type: 'MOVE' },
      );
      expect(won.phase).toBe('GAMEOVER');
      expect(won.gameOver?.victory).toBe(true);
    });

    it('reste sans blocage si une sauvegarde sans tuile 4 ni extractionZone a déjà objectiveComplete', () => {
      const edgeMission: MissionDef = {
        ...makeLinearMission('PURGE_ROOM'),
        extractionZone: undefined,
        isExtractionAtEntry: false,
        map: [
          [0, 0, 0, 0, 0],
          [0, 1, 1, 1, 0],
          [0, 0, 0, 0, 0],
        ],
        doors: [],
        salvagers: [{ x: 1, y: 1, dir: 1 }],
      };
      const base = startCustomMission(edgeMission);
      const raw = serializeGame({ ...base, objectiveComplete: true }, 1700000000000);
      const parsed = parseSavedSession(raw);
      expect(parsed).not.toBeNull();

      // Repli de sécurité d'extraction d'urgence pour ne jamais bloquer une sauvegarde orpheline
      const resolved = evaluateEndConditions(parsed!.game, { type: 'MOVE' });
      expect(resolved.phase).toBe('GAMEOVER');
      expect(resolved.gameOver?.victory).toBe(true);
    });
  });

  describe('5. IA d’escouade — repli vers l’extraction après objectif', () => {
    it('dès objectiveComplete, le bot privilégie la fuite vers extractionZone sans détour butin', () => {
      const mission = makeLinearMission('KILL_COUNT', {
        winTarget: 1,
        isExtractionAtEntry: false,
        extractionZone: [{ x: 1, y: 1 }],
        map: [
          [0, 0, 0, 0, 0, 0, 0, 0, 0],
          [0, 4, 1, 1, 1, 1, 1, 1, 0],
          [0, 1, 1, 1, 1, 1, 1, 1, 0],
          [0, 0, 0, 0, 0, 0, 0, 0, 0],
        ],
        doors: [],
        salvagers: [{ x: 4, y: 1, dir: 1 }],
      });
      const base = startCustomMission(mission);
      const withLootAndTarget: GameState = {
        ...base,
        kills: 1,
        objectiveComplete: true,
        loot: [
          {
            id: 'loot-bait',
            kind: 'RELIC',
            x: 5,
            y: 1,
            value: 40,
          },
        ],
        salvagers: base.salvagers.map((s) => ({ ...s, x: 4, y: 1, dir: 1, ap: 4 })),
      };

      const action = chooseSalvagerAction(withLootAndTarget, SALVAGER_AI_PROFILES.prudent, {
        attemptLoot: true,
      });
      expect(action).not.toBeNull();
      expect(action!.type).not.toBe('PICKUP_LOOT');
      expect(['MOVE_TO_TILE', 'MOVE_SALVAGER', 'TURN_SALVAGER']).toContain(action!.type);
      if (action!.type === 'MOVE_TO_TILE') {
        expect(action!.x).toBeLessThan(4);
      }
    });

    it('le bot termine et gagne les six types procéduraux jusqu’à l’extraction', () => {
      const candidateMatchSeeds = [32, 33, 34, 35, 36, 37, 38, 39, 40, 41];
      for (const winType of ALL_PROCEDURAL_WIN_TYPES) {
        const mission = generateSegmentMission({ seed: 23, level: 1, winType });
        let wonRes: ReturnType<typeof runMatchDetailed> | null = null;
        let lastRes: ReturnType<typeof runMatchDetailed> | null = null;
        for (const matchSeed of candidateMatchSeeds) {
          const res = runMatchDetailed({
            mission,
            seed: matchSeed,
            policy: SALVAGER_AI_PROFILES.prudent,
            reactions: true,
            turnLimit: (mission.maxTurns ?? 30) + 5,
          });
          lastRes = res;
          if (res.result.outcome === 'VICTORY') {
            wonRes = res;
            break;
          }
        }
        expect(
          wonRes?.result.outcome ?? lastRes?.result.outcome,
          `${winType}: ${lastRes?.result.endMessage}`,
        ).toBe('VICTORY');
        if (winType !== 'BOX_RETRIEVAL') {
          expect(wonRes!.finalState.objectiveComplete, winType).toBe(true);
        }
      }
    }, 30_000);
  });

  describe('6. Déterminisme strict', () => {
    it('mêmes entrées -> mêmes cartes (extraction entrée et distante) et mêmes parties', () => {
      for (const atEntry of [true, false]) {
        const a = generateSegmentMission({ seed: 2027, level: 8, isExtractionAtEntry: atEntry });
        const b = generateSegmentMission({ seed: 2027, level: 8, isExtractionAtEntry: atEntry });
        expect(a.isExtractionAtEntry).toBe(atEntry);
        expect(hashMission(a)).toBe(hashMission(b));
        expect(a.extractionZone).toEqual(b.extractionZone);
        expect(computeMissionOptimalAp(a)).toEqual(computeMissionOptimalAp(b));

        const simA = runMatchDetailed({
          mission: a,
          seed: 777,
          policy: SALVAGER_AI_PROFILES.prudent,
          reactions: true,
          turnLimit: (a.maxTurns ?? 25) + 5,
        });
        const simB = runMatchDetailed({
          mission: b,
          seed: 777,
          policy: SALVAGER_AI_PROFILES.prudent,
          reactions: true,
          turnLimit: (b.maxTurns ?? 25) + 5,
        });
        expect(simA.result).toEqual(simB.result);
        expect(simA.finalState.objectiveComplete).toBe(simB.finalState.objectiveComplete);
      }
    }, 30_000);
  });
});
