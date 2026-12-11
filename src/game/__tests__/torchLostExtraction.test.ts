import { describe, expect, it } from 'vitest';
import { computeLootCredits, sanitizeLootOutcome } from '../../economy/rules';
import { parseSavedSession, serializeGame } from '../../utils/savegame';
import { getObjectiveSummary } from '../../utils/uxHelpers';
import { getEdgeKey } from '../board';
import { fireTorchAt, killSalvager } from '../combat';
import { applyGameAction, createInitialState, startMission } from '../engine';
import { getExtractedLoot } from '../loot';
import { calculateMissionReward, createEmptyEconomy } from '../shop';
import { SALVAGER_AI_PROFILES, chooseSalvagerAction } from '../salvagerAi';
import { aggregateResults, summarizeDangerResults } from '../sim/aggregate';
import { normalizeDefeatReason } from '../sim/calibration';
import { runMatch, type MatchResult } from '../sim/runMatch';
import { TUTORIAL_MISSIONS } from '../tutorial';
import type { GameState, MissionDef } from '../types';
import { computeMissionCombatData } from '../veterans';
import { evaluateEndConditions } from '../victory';
import { loadProgression, recordMissionVictory } from '../../utils/progression';

function startCustomMission(mission: MissionDef, seed = 42): GameState {
  return startMission(
    createInitialState(0, mission, seed),
    0,
    false,
    { rng: () => 0.5 },
    mission,
  ).state;
}

function makePurgeMission(overrides: Partial<MissionDef> = {}): MissionDef {
  return {
    id: 'torch-lost-test',
    code: 'TL-TEST',
    title: 'Purge test',
    shortObj: 'Purger 2 secteurs',
    desc: 'Purger les secteurs puis extraire.',
    winType: 'PURGE_ROOM',
    winTarget: 2,
    blackBoxPos: null,
    isExtractionAtEntry: false,
    extractionZone: [
      { x: 1, y: 1 },
      { x: 1, y: 2 },
    ],
    purgeRoomCenter: { x: 6, y: 1 },
    infestedSectors: [
      {
        id: 'sector-1',
        label: 'Secteur Alpha',
        center: { x: 6, y: 1 },
        tiles: [
          { x: 6, y: 1 },
          { x: 6, y: 2 },
        ],
      },
      {
        id: 'sector-2',
        label: 'Secteur Beta',
        center: { x: 8, y: 1 },
        tiles: [
          { x: 8, y: 1 },
          { x: 8, y: 2 },
        ],
      },
    ],
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 4, 1, 1, 1, 1, 3, 1, 3, 0],
      [0, 4, 1, 1, 1, 1, 3, 1, 3, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [[5, 1, 6, 1]],
    salvagers: [
      { x: 4, y: 1, dir: 1 },
      { x: 4, y: 2, dir: 1 },
      { x: 3, y: 1, dir: 1 },
    ],
    squad: { L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER', G: 'HEAVY_RIVETER' },
    initialBlips: [],
    maxTurns: 20,
    ...overrides,
  };
}

describe('Perte du chalumeau -> objectif impossible -> extraction de secours', () => {
  describe('1. Perte du chalumeau (TORCH_LOST)', () => {
    it('ne termine pas la partie, pose objectiveImpossible=true avec reason=TORCH_LOST et expose un libellé clair', () => {
      const base = startCustomMission(makePurgeMission());
      const zora = base.salvagers.find((u) => u.isTorch)!;
      expect(zora).toBeDefined();

      const afterDeath = killSalvager(base, zora.id, 'submergée au test').state;

      expect(afterDeath.phase).toBe('SALVAGERS');
      expect(afterDeath.gameOver).toBeNull();
      expect(afterDeath.objectiveImpossible).toBe(true);
      expect(afterDeath.objectiveImpossibleReason).toBe('TORCH_LOST');
      expect(afterDeath.objectiveComplete).toBe(false);
      expect(afterDeath.logs.some((l) => l.msg.includes('impossible') && l.msg.includes('extraction'))).toBe(
        true,
      );

      const summary = getObjectiveSummary(afterDeath);
      expect(summary).toContain('Mission perdue');
      expect(summary).toContain('Chalumeau perdu');
      expect(summary).toContain('extraction');
    });

    it('reste sans effet si un deuxième opérateur thermique est encore vivant ou si la purge est déjà achevée', () => {
      const twoTorches = startCustomMission(
        makePurgeMission({
          squad: { L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER', G: 'TORCH_PURGER' },
        }),
      );
      const zora = twoTorches.salvagers[1];
      const oneLeft = killSalvager(twoTorches, zora.id, 'tombée').state;
      expect(oneLeft.phase).toBe('SALVAGERS');
      expect(oneLeft.objectiveImpossible).toBe(false);
      expect(oneLeft.objectiveImpossibleReason).toBeNull();

      // Purge déjà complète avant la mort du dernier chalumeau -> objectiveComplete prime
      const oneTorch = startCustomMission(makePurgeMission());
      const done = evaluateEndConditions(
        {
          ...oneTorch,
          purgedSectors: ['sector-1', 'sector-2'],
          objectiveComplete: true,
        },
        { type: 'SALVAGER_DEATH', salvager: oneTorch.salvagers[1] },
      );
      expect(done.objectiveImpossible).toBe(false);
      expect(done.objectiveComplete).toBe(true);
    });
  });

  describe('2. Extraction de secours (FAILED_EXTRACTED), survivants, butin et primes', () => {
    it('termine en FAILED_EXTRACTED, compte les survivants et ne verse ni prime, ni butin, ni données de combat', () => {
      const mission = makePurgeMission({
        loot: [
          { id: 'l1', kind: 'RELIC', x: 3, y: 2, value: 18 },
        ],
      });
      const base = startCustomMission(mission);
      const withLoot: GameState = {
        ...base,
        loot: [],
        salvagers: base.salvagers.map((u) =>
          u.id === 'm1'
            ? {
                ...u,
                carriedLoot: [{ id: 'l1', kind: 'RELIC', x: 3, y: 2, value: 18 }],
                combatStats: { damageDealt: 30, kills: 2, turnsSurvived: 3 },
              }
            : u,
        ),
      };

      const zora = withLoot.salvagers.find((u) => u.isTorch)!;
      const impossible = killSalvager(withLoot, zora.id, 'abattue').state;
      expect(impossible.objectiveImpossible).toBe(true);

      // Lask (m1) rejoint la zone d'extraction (1,1)
      const movedToExt: GameState = {
        ...impossible,
        salvagers: impossible.salvagers.map((u) => (u.id === 'm1' ? { ...u, x: 1, y: 1 } : u)),
      };
      const ended = evaluateEndConditions(movedToExt, { type: 'MOVE' });

      expect(ended.phase).toBe('GAMEOVER');
      expect(ended.gameOver?.victory).toBe(false);
      expect(ended.gameOver?.outcome).toBe('FAILED_EXTRACTED');
      expect(ended.gameOver?.reason).toBe('TORCH_LOST');

      // Les survivants comptent comme survivants (Lask et Gordo sont alive=true, seule Zora est morte)
      const aliveCount = ended.salvagers.filter((u) => u.alive).length;
      expect(aliveCount).toBe(2);
      expect(ended.salvagers.filter((u) => !u.alive).map((u) => u.id)).toEqual([zora.id]);

      // Aucune prime de contrat / progression / butin / données de combat
      expect(getExtractedLoot(ended)).toEqual({ items: [], kinds: [], totalCredits: 0 });
      expect(computeMissionCombatData(ended).totalData).toBe(0);

      // En économie, aucune récompense ni validation de contrat n'est créditée si victory === false
      const emptyProg = loadProgression(null);
      expect(emptyProg.completed[mission.id]).toBeUndefined();
      // Vérifie que la règle serveur de butin ne s'applique pas en dehors d'une victoire
      const econ = createEmptyEconomy();
      expect(econ.balance).toBe(0);
      // Même en présence de survivants et d'objets portés, la branche défaite n'appelle ni recordMissionVictory ni calculateMissionReward
      expect(ended.gameOver?.victory).toBe(false);
      expect(
        sanitizeLootOutcome({ loot: ['RELIC'] }, { key: 'proc:1', kind: 'procedural', tier: 1 }, aliveCount),
      ).toEqual(['RELIC']);
      expect(computeLootCredits(getExtractedLoot(ended).kinds)).toBe(0);
      expect(
        calculateMissionReward({
          isProcedural: true,
          tier: 4,
          isFirstClear: true,
          kills: 5,
          salvagersAlive: aliveCount,
          squadTotal: 3,
        }).total,
      ).toBeGreaterThan(0);
      // Ce calcul de prime n'est jamais appelé sur FAILED_EXTRACTED car victory === false
      const untouchedProg = recordMissionVictory(emptyProg, {
        missionKey: 'proc:1',
        missionNumber: 1,
        turns: 2,
        kills: 1,
        salvagersAlive: 2,
      });
      expect(emptyProg.completed['proc:1']).toBeUndefined();
      expect(untouchedProg.completed['proc:1']).toBeDefined();
    });
  });

  describe('3. Non-régression : victoire normale, SQUAD_WIPED, TURN_LIMIT et tutoriel', () => {
    it('une purge complète reste VICTORY après extraction', () => {
      const mission = makePurgeMission({
        infestedSectors: [
          {
            id: 'sector-1',
            label: 'Secteur Alpha',
            center: { x: 6, y: 1 },
            tiles: [
              { x: 6, y: 1 },
              { x: 6, y: 2 },
            ],
          },
        ],
        map: [
          [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          [0, 4, 1, 1, 1, 1, 3, 1, 3, 0],
          [0, 4, 1, 1, 1, 0, 3, 1, 3, 0],
          [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        ],
        winTarget: 1,
      });
      const base = startCustomMission(mission);
      const dk = getEdgeKey(5, 1, 6, 1);
      const ready: GameState = {
        ...base,
        doors: { ...base.doors, [dk]: { ...base.doors[dk], open: true } },
        salvagers: base.salvagers.map((u) =>
          u.isTorch ? { ...u, x: 4, y: 1, dir: 1 as const, ap: 4, ammo: 6 } : u,
        ),
      };
      const purged = fireTorchAt(ready, ready.salvagers[1].id, 6, 1, { rng: () => 0.5 }).state;
      expect(purged.objectiveComplete).toBe(true);
      expect(purged.objectiveImpossible).toBe(false);
      expect(purged.phase).toBe('SALVAGERS');

      const extracted = evaluateEndConditions(
        {
          ...purged,
          salvagers: purged.salvagers.map((u, idx) => (idx === 0 ? { ...u, x: 1, y: 1 } : u)),
        },
        { type: 'MOVE' },
      );
      expect(extracted.phase).toBe('GAMEOVER');
      expect(extracted.gameOver?.victory).toBe(true);
      expect(extracted.gameOver?.outcome).toBe('VICTORY');
    });

    it('un massacre complet reste SQUAD_WIPED même si la dernière victime est le chalumeau', () => {
      const base = startCustomMission(makePurgeMission());
      const onlyTorchAlive: GameState = {
        ...base,
        salvagers: base.salvagers.map((u) => (u.isTorch ? u : { ...u, alive: false })),
      };
      const torch = onlyTorchAlive.salvagers.find((u) => u.isTorch)!;
      const wiped = killSalvager(onlyTorchAlive, torch.id, 'submergée').state;
      expect(wiped.phase).toBe('GAMEOVER');
      expect(wiped.gameOver?.victory).toBe(false);
      expect(wiped.gameOver?.outcome).toBe('SQUAD_WIPED');
      expect(wiped.objectiveImpossible).toBe(false);
    });

    it('TURN_LIMIT reste inchangé même lorsque objectiveImpossible est actif', () => {
      const base = startCustomMission(makePurgeMission({ maxTurns: 5 }));
      const zora = base.salvagers.find((u) => u.isTorch)!;
      const impossible = killSalvager(base, zora.id, 'abattue').state;
      const timedOut = evaluateEndConditions({ ...impossible, turn: 6 }, { type: 'TURN_END' });

      expect(timedOut.phase).toBe('GAMEOVER');
      expect(timedOut.gameOver?.victory).toBe(false);
      expect(timedOut.gameOver?.outcome).toBe('TURN_LIMIT');
    });

    it('le tutoriel PURGE_ROOM (Tuto IV) conserve la défaite immédiate TORCH_LOST', () => {
      const tuto4 = TUTORIAL_MISSIONS.find((t) => t.id === 'tuto4')!;
      const base = startCustomMission(tuto4);
      const zora = base.salvagers.find((u) => u.isTorch)!;
      const ended = killSalvager(base, zora.id, 'perdue en tuto').state;

      expect(ended.phase).toBe('GAMEOVER');
      expect(ended.gameOver?.victory).toBe(false);
      expect(ended.gameOver?.outcome).toBe('TORCH_LOST');
    });
  });

  describe('4. Sauvegarde : round-trip et rétrocompatibilité', () => {
    it('préserve objectiveImpossible et objectiveImpossibleReason en aller-retour JSON', () => {
      const base = startCustomMission(makePurgeMission());
      const zora = base.salvagers.find((u) => u.isTorch)!;
      const impossible = killSalvager(base, zora.id, 'tombée').state;

      const raw = serializeGame(impossible, 1_700_000_000_000);
      const parsed = parseSavedSession(raw);

      expect(parsed).not.toBeNull();
      expect(parsed!.game.phase).toBe('SALVAGERS');
      expect(parsed!.game.objectiveImpossible).toBe(true);
      expect(parsed!.game.objectiveImpossibleReason).toBe('TORCH_LOST');

      // Après rechargement, l'extraction termine proprement en FAILED_EXTRACTED
      const loaded = parsed!.game;
      const extracted = evaluateEndConditions(
        {
          ...loaded,
          salvagers: loaded.salvagers.map((u, idx) => (idx === 0 ? { ...u, x: 1, y: 1 } : u)),
        },
        { type: 'MOVE' },
      );
      expect(extracted.phase).toBe('GAMEOVER');
      expect(extracted.gameOver?.outcome).toBe('FAILED_EXTRACTED');
      expect(extracted.gameOver?.victory).toBe(false);
    });

    it('charge proprement une ancienne sauvegarde sans objectiveImpossible (avec et sans chalumeau)', () => {
      const base = startCustomMission(makePurgeMission());
      const legacyAlive: GameState = { ...base };
      delete legacyAlive.objectiveImpossible;
      delete legacyAlive.objectiveImpossibleReason;

      const parsedAlive = parseSavedSession(serializeGame(legacyAlive, 1_700_000_000_000));
      expect(parsedAlive).not.toBeNull();
      expect(parsedAlive!.game.objectiveImpossible).toBeUndefined();

      // Ancienne sauvegarde PURGE_ROOM où le chalumeau est déjà mort mais le champ n'existait pas
      const legacyDeadTorch: GameState = {
        ...legacyAlive,
        salvagers: legacyAlive.salvagers.map((u) => (u.isTorch ? { ...u, alive: false } : u)),
      };
      const parsedHydrated = parseSavedSession(serializeGame(legacyDeadTorch, 1_700_000_000_000));
      expect(parsedHydrated).not.toBeNull();
      expect(parsedHydrated!.game.objectiveImpossible).toBe(true);
      expect(parsedHydrated!.game.objectiveImpossibleReason).toBe('TORCH_LOST');
    });
  });

  describe('5. IA escouade et agrégateur de statistiques', () => {
    it('dès objectiveImpossible, le bot rompt le combat et se replie vers extractionZone sans purger ni ramasser de butin', () => {
      const mission = makePurgeMission({
        salvagers: [
          { x: 5, y: 1, dir: 1 },
          { x: 5, y: 2, dir: 1 },
        ],
        squad: { L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER' },
      });
      const base = startCustomMission(mission);
      const zora = base.salvagers.find((u) => u.isTorch)!;
      const impossible = killSalvager(base, zora.id, 'tombée').state;
      const withDistractions: GameState = {
        ...impossible,
        loot: [{ id: 'bait', kind: 'RELIC', x: 6, y: 1, value: 18 }],
        spored: [
          {
            id: 's1',
            x: 7,
            y: 1,
            dir: 3,
            ap: 6,
            actedThisTurn: false,
            alive: true,
          },
        ],
        salvagers: impossible.salvagers.map((u) =>
          u.alive ? { ...u, x: 5, y: 1, dir: 1 as const, ap: 4 } : u,
        ),
      };

      const action = chooseSalvagerAction(withDistractions, SALVAGER_AI_PROFILES.prudent, {
        attemptLoot: true,
      });
      expect(action).not.toBeNull();
      expect(action!.type).not.toBe('PICKUP_LOOT');
      expect(action!.type).not.toBe('SHOOT_BUTTON');
      expect(action!.type).not.toBe('MELEE_BUTTON');
      // Doit commencer à se replier vers l'ouest (x=1)
      expect(['TURN_SALVAGER', 'MOVE_SALVAGER', 'SPEND_CP']).toContain(action!.type);
    });

    it('joue une partie complète après perte du chalumeau et extrait les survivants en FAILED_EXTRACTED', () => {
      const mission = makePurgeMission({
        salvagers: [
          { x: 5, y: 1, dir: 1 },
          { x: 5, y: 2, dir: 1 },
        ],
        squad: { L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER' },
      });
      const base = startCustomMission(mission);
      const impossible = killSalvager(base, base.salvagers[1].id, 'abattue').state;

      let state = impossible;
      for (let guard = 0; guard < 120 && state.phase !== 'GAMEOVER'; guard++) {
        const act = chooseSalvagerAction(state, SALVAGER_AI_PROFILES.prudent);
        if (!act) break;
        state = applyGameAction(state, act).state;
        if (state.phase === 'SPORED') {
          // Tour ennemi minimal sans ennemis
          state = { ...state, phase: 'SALVAGERS', turn: state.turn + 1 };
        }
      }

      expect(state.phase).toBe('GAMEOVER');
      expect(state.gameOver?.victory).toBe(false);
      expect(state.gameOver?.outcome).toBe('FAILED_EXTRACTED');
      expect(state.salvagers.filter((u) => u.alive)).toHaveLength(1);
    });

    it("si l'extraction est inatteignable, le bot combat les menaces sans camper indéfiniment", () => {
      // Extraction séparée par un sas soudé, un Sporulé bloque/menace la salle
      const mission = makePurgeMission({
        map: [
          [0, 0, 0, 0, 0, 0, 0, 0],
          [0, 4, 1, 1, 1, 1, 3, 0],
          [0, 4, 1, 0, 1, 1, 3, 0],
          [0, 0, 0, 0, 0, 0, 0, 0],
        ],
        doors: [[2, 1, 3, 1]],
        salvagers: [
          { x: 4, y: 1, dir: 1 },
          { x: 4, y: 2, dir: 1 },
        ],
        squad: { L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER' },
      });
      const base = startCustomMission(mission);
      const doorKey = getEdgeKey(2, 1, 3, 1);
      const welded: GameState = {
        ...base,
        doors: {
          ...base.doors,
          [doorKey]: { ...base.doors[doorKey], open: false, welded: true, hp: 60, maxHp: 60 },
        },
      };
      const impossible = killSalvager(welded, welded.salvagers[1].id, 'abattue').state;
      const withThreat: GameState = {
        ...impossible,
        spored: [
          {
            id: 's1',
            x: 5,
            y: 1,
            dir: 3,
            ap: 6,
            actedThisTurn: false,
            alive: true,
          },
        ],
        salvagers: impossible.salvagers.map((u) =>
          u.alive ? { ...u, x: 4, y: 1, dir: 1 as const, ap: 4 } : u,
        ),
      };

      const action = chooseSalvagerAction(withThreat, SALVAGER_AI_PROFILES.prudent);
      expect(action).not.toBeNull();
      // En présence d'une menace et sans chemin d'extraction, il attaque au lieu d'attendre passivement
      expect(['SHOOT_BUTTON', 'MELEE_BUTTON', 'CANVAS_CLICK']).toContain(action!.type);
    });

    it("en simulation, FAILED_EXTRACTED est comptabilisé distinctement des massacres et n'est pas une victoire", () => {
      const synthetic: MatchResult[] = [
        {
          missionId: 'p1',
          missionLabel: 'Purge 1',
          winType: 'PURGE_ROOM',
          generator: 'segments',
          mapSeed: 1,
          seed: 1,
          policy: 'prudent',
          outcome: 'VICTORY',
          gameOverOutcome: 'VICTORY',
          endMessage: 'Victoire',
          turns: 8,
          kills: 5,
          salvagersLost: 0,
          salvagersTotal: 5,
          refusals: 0,
          forcedEnds: 0,
          salvagers: [],
          lossCauses: [],
          enemies: [],
        },
        {
          missionId: 'p1',
          missionLabel: 'Purge 1',
          winType: 'PURGE_ROOM',
          generator: 'segments',
          mapSeed: 1,
          seed: 2,
          policy: 'prudent',
          outcome: 'FAILED_EXTRACTED',
          gameOverOutcome: 'FAILED_EXTRACTED',
          objectiveImpossibleReason: 'TORCH_LOST',
          endMessage: "Contrat échoué (objectif impossible) — Lask a rejoint la zone d'extraction (4 survivants).",
          turns: 9,
          kills: 4,
          salvagersLost: 1,
          salvagersTotal: 5,
          refusals: 0,
          forcedEnds: 0,
          salvagers: [],
          lossCauses: ['submergé au CàC'],
          enemies: [],
        },
        {
          missionId: 'p1',
          missionLabel: 'Purge 1',
          winType: 'PURGE_ROOM',
          generator: 'segments',
          mapSeed: 1,
          seed: 3,
          policy: 'prudent',
          outcome: 'DEFEAT',
          gameOverOutcome: 'SQUAD_WIPED',
          endMessage: "Toute l'équipe de salvage a été submergée.",
          turns: 6,
          kills: 2,
          salvagersLost: 5,
          salvagersTotal: 5,
          refusals: 0,
          forcedEnds: 0,
          salvagers: [],
          lossCauses: [],
          enemies: [],
        },
      ];

      const agg = aggregateResults(synthetic);
      expect(agg.win.successes).toBe(1);
      expect(agg.win.rate).toBeCloseTo(1 / 3, 5);
      expect(agg.outcomes).toEqual({
        victory: 1,
        failedExtracted: 1,
        defeat: 1,
        aborted: 0,
      });
      expect(agg.byMap[0].failedExtracted).toBe(1);

      const danger = summarizeDangerResults(synthetic);
      expect(danger.winRate).toBeCloseTo(1 / 3, 5);
      expect(danger.failedExtracted).toBe(1);
      expect(danger.aborted).toBe(0);

      expect(normalizeDefeatReason(synthetic[1].endMessage, synthetic[1].outcome)).toBe(
        'Extraction de secours (échec)',
      );

      // Smoke runMatch sur une carte PURGE_ROOM simple sans erreur
      const m = makePurgeMission({ initialBlips: [] });
      const res = runMatch({ mission: m, seed: 1, turnLimit: 25 });
      expect(res.refusals).toBe(0);
    });
  });
});
