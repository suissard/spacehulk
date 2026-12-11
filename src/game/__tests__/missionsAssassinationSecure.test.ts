import { describe, expect, it } from 'vitest';
import { checkSalvagerAction, getActionCost } from '../actions';
import { initAiTurn, runAiTurnToCompletion, stepAiTurn } from '../ai';
import { getEdgeKey } from '../board';
import { createInitialSporedD100State } from '../d100/adapter';
import { enemyCompositionOf, getEnemyProfile } from '../enemyProfile';
import { applyGameAction, createInitialState, startMission } from '../engine';
import { buildProceduralMission, computeBfsDistances } from '../generator';
import { generateSegmentMission } from '../generator/segments';
import { createRngStream } from '../rng';
import { RULES } from '../rules';
import {
  SALVAGER_AI_PROFILES,
  chooseSalvagerAction,
  playSalvagerTurn,
} from '../salvagerAi';
import type {
  GameState,
  MissionBalanceConfig,
  MissionDef,
  Point,
  Spored,
  TileType,
  WinType,
} from '../types';
import { evaluateEndConditions } from '../victory';
import { parseSavedSession, serializeGame } from '../../utils/savegame';
import { parseGameSeedParams } from '../../utils/gameUrlSeed';
import { getObjectiveIcon, getObjectiveSummary } from '../../utils/uxHelpers';
import { WIN_TYPE_LABELS, aggregateResults } from '../sim/aggregate';

function parseGrid(rows: string[]): TileType[][] {
  return rows.map((row) =>
    [...row].map((ch): TileType => {
      if (ch === '#') return 0;
      if (ch === '3') return 3;
      if (ch === '4') return 4;
      if (ch === '5') return 5;
      return 1;
    }),
  );
}

function makeSporedUnit(
  id: string,
  x: number,
  y: number,
  presetId = 'spored',
  alive = true,
): Spored {
  const composition = enemyCompositionOf(presetId);
  const profile = getEnemyProfile({ composition });
  return {
    id,
    x,
    y,
    dir: 3,
    ap: profile.ap,
    actedThisTurn: false,
    alive,
    composition,
    d100: createInitialSporedD100State({ composition }),
  };
}

const DEFAULT_BALANCE: MissionBalanceConfig = {
  difficultyBudget: 30,
  tier: 2,
  maxTurns: null,
  cpBonus: 0,
  reinforcePerTurn: 0,
  reinforceRampTurn: 99,
  maxBlipSize: 2,
  maxActiveSpored: 8,
  minSpawnDistance: 4,
};

function makeAssassinationMission(overrides?: Partial<MissionDef>): MissionDef {
  return {
    id: 'test-assassination',
    code: 'OP-ASSASSIN',
    title: 'Contrat Alpha',
    shortObj: 'Abattre la Cible Alpha',
    desc: 'Éliminer le spécimen Alpha.',
    winType: 'ASSASSINATION',
    winTarget: 1,
    blackBoxPos: null,
    map: parseGrid([
      '##########',
      '#44....5.#',
      '#44#..##.#',
      '#..#.....#',
      '#....##..#',
      '#........#',
      '##########',
    ]),
    doors: [],
    initialBlips: [],
    salvagers: [
      { x: 1, y: 1, dir: 1 },
      { x: 1, y: 2, dir: 1 },
    ],
    extractionZone: [
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 1, y: 2 },
      { x: 2, y: 2 },
    ],
    isExtractionAtEntry: true,
    boss: {
      x: 7,
      y: 4,
      dir: 3,
      presetId: 'spored_brute',
      escort: [{ x: 8, y: 4, dir: 3, presetId: 'spored' }],
    },
    bossRoomTiles: [
      { x: 5, y: 2 },
      { x: 6, y: 2 },
      { x: 7, y: 2 },
      { x: 8, y: 2 },
      { x: 5, y: 3 },
      { x: 6, y: 3 },
      { x: 7, y: 3 },
      { x: 8, y: 3 },
      { x: 5, y: 4 },
      { x: 6, y: 4 },
      { x: 7, y: 4 },
      { x: 8, y: 4 },
      { x: 5, y: 5 },
      { x: 6, y: 5 },
      { x: 7, y: 5 },
      { x: 8, y: 5 },
    ],
    balance: DEFAULT_BALANCE,
    noLoot: true,
    ...overrides,
  };
}

function makeSecureMission(
  overrides?: Partial<MissionDef>,
  balanceOverrides?: Partial<MissionBalanceConfig>,
): MissionDef {
  return {
    id: 'test-secure',
    code: 'OP-SECURE',
    title: 'Contrat Verrou',
    shortObj: 'Sceller 2 brèches',
    desc: 'Obturer les brèches actives.',
    winType: 'SECURE',
    winTarget: 2,
    blackBoxPos: null,
    map: parseGrid([
      '##########',
      '#44..5..5#',
      '#44......#',
      '#....#...#',
      '#...5#...#',
      '##########',
    ]),
    doors: [],
    initialBlips: [],
    salvagers: [
      { x: 4, y: 1, dir: 1 },
      { x: 4, y: 2, dir: 2 },
    ],
    extractionZone: [
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 1, y: 2 },
      { x: 2, y: 2 },
    ],
    isExtractionAtEntry: true,
    balance: {
      ...DEFAULT_BALANCE,
      reinforcePerTurn: 2,
      maxActiveSpored: 6,
      ...balanceOverrides,
    },
    noLoot: true,
    ...overrides,
  };
}

function startCustomMission(mission: MissionDef, seed = 42): GameState {
  return applyGameAction(createInitialState(0, mission), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission,
    timerEnabled: false,
    seed,
  }).state;
}

describe('Jalon 3a : missions ASSASSINATION et SECURE', () => {
  it('intègre les six types dès les graines 1..50 tout en excluant les types lourds en Initiation (1..3)', () => {
    for (let seed = 1; seed <= 3; seed++) {
      const m = buildProceduralMission(seed);
      expect(['PURGE_ROOM', 'BOX_RETRIEVAL', 'KILL_COUNT', 'SURVIVE_TURNS']).toContain(m.winType);
    }

    const earlyTypes = new Set<string>();
    for (let seed = 1; seed <= 50; seed++) {
      earlyTypes.add(buildProceduralMission(seed).winType);
    }
    expect(earlyTypes.has('ASSASSINATION')).toBe(true);
    expect(earlyTypes.has('SECURE')).toBe(true);
    expect(earlyTypes.size).toBe(6);

    expect(parseGameSeedParams('?seed=42&type=ASSASSINATION')?.winType).toBe('ASSASSINATION');
    expect(parseGameSeedParams('?seed=42&type=SECURE')?.winType).toBe('SECURE');
  }, 60_000);

  it('génère ASSASSINATION et SECURE de façon strictement déterministe (salle >= 4x4, boss, 3..5 brèches accessibles)', () => {
    const a1 = generateSegmentMission({ seed: 77, winType: 'ASSASSINATION' });
    const a2 = generateSegmentMission({ seed: 77, winType: 'ASSASSINATION' });
    expect(a1).toEqual(a2);
    expect(a1.boss).toBeDefined();
    expect(['mycelium_mother', 'spored_brute']).toContain(a1.boss!.presetId);
    expect((a1.bossRoomTiles ?? []).length).toBeGreaterThanOrEqual(16);

    const aStarted = startCustomMission(a1, 77);
    const aBfs = computeBfsDistances(
      aStarted.grid,
      a1.salvagers.map((s) => ({ x: s.x, y: s.y })),
    );
    expect(aBfs.get(`${a1.boss!.x},${a1.boss!.y}`)).toBeGreaterThanOrEqual(8);

    const s1 = generateSegmentMission({ seed: 88, winType: 'SECURE' });
    const s2 = generateSegmentMission({ seed: 88, winType: 'SECURE' });
    expect(s1).toEqual(s2);
    const sStarted = startCustomMission(s1, 88);
    expect(sStarted.entryPoints.length).toBeGreaterThanOrEqual(3);
    expect(sStarted.entryPoints.length).toBeLessThanOrEqual(5);
    expect(s1.winTarget).toBeGreaterThanOrEqual(2);
    expect(s1.winTarget).toBeLessThanOrEqual(sStarted.entryPoints.length);

    const sBfs = computeBfsDistances(
      sStarted.grid,
      s1.salvagers.map((s) => ({ x: s.x, y: s.y })),
    );
    for (const ep of sStarted.entryPoints) {
      expect(sBfs.has(`${ep.x},${ep.y}`)).toBe(true);
    }
    let maxPairDist = 0;
    for (let i = 0; i < sStarted.entryPoints.length; i++) {
      for (let j = i + 1; j < sStarted.entryPoints.length; j++) {
        const d =
          Math.abs(sStarted.entryPoints[i].x - sStarted.entryPoints[j].x) +
          Math.abs(sStarted.entryPoints[i].y - sStarted.entryPoints[j].y);
        if (d > maxPairDist) maxPairDist = d;
      }
    }
    expect(maxPairDist).toBeGreaterThanOrEqual(6);
  });

  describe('ASSASSINATION : suivi du boss et règles de victoire', () => {
    it('ne gagne pas tant que le boss survit (même si un autre ennemi meurt), et gagne dès que bossId meurt', () => {
      const m = makeAssassinationMission();
      const started = startCustomMission(m);
      expect(started.bossId).toBeTruthy();

      const boss = started.spored.find((s) => s.id === started.bossId);
      const escort = started.spored.find((s) => s.id !== started.bossId);
      expect(boss).toBeDefined();
      expect(getEnemyProfile(boss!).presetId).toBe('spored_brute');
      expect(escort).toBeDefined();

      // Une Mycète-Mère ordinaire (non bossId) + l'escorte meurent -> aucune victoire
      const decoyMother = makeSporedUnit('sp_decoy', 6, 3, 'mycelium_mother', false);
      const afterOtherKills: GameState = {
        ...started,
        kills: 2,
        spored: started.spored
          .map((s) => (s.id === escort!.id ? { ...s, alive: false } : s))
          .concat(decoyMother),
      };
      const stillPlaying = evaluateEndConditions(afterOtherKills, { type: 'KILL' });
      expect(stillPlaying.phase).toBe('SALVAGERS');
      expect(stillPlaying.gameOver).toBeNull();

      // Tuer le boss identifié par bossId déclenche immédiatement la victoire
      const afterBossKill: GameState = {
        ...stillPlaying,
        spored: stillPlaying.spored.map((s) =>
          s.id === started.bossId ? { ...s, alive: false } : s,
        ),
      };
      const endState = evaluateEndConditions(afterBossKill, { type: 'KILL' });
      expect(endState.phase).toBe('GAMEOVER');
      expect(endState.gameOver?.victory).toBe(true);
    });

    it("supporte le cycle objectif -> extraction distante quand isExtractionAtEntry === false", () => {
      const m = makeAssassinationMission({
        isExtractionAtEntry: false,
        extractionZone: [{ x: 8, y: 5 }],
      });
      const started = startCustomMission(m);
      const afterBossDead: GameState = {
        ...started,
        spored: started.spored.map((s) =>
          s.id === started.bossId ? { ...s, alive: false } : s,
        ),
      };
      const midState = evaluateEndConditions(afterBossDead, { type: 'KILL' });
      expect(midState.phase).toBe('SALVAGERS');
      expect(midState.gameOver).toBeNull();
      expect(midState.objectiveComplete).toBe(true);

      const extractedState: GameState = {
        ...midState,
        salvagers: midState.salvagers.map((u, idx) => (idx === 0 ? { ...u, x: 8, y: 5 } : u)),
      };
      const finalState = evaluateEndConditions(extractedState, { type: 'MOVE' });
      expect(finalState.phase).toBe('GAMEOVER');
      expect(finalState.gameOver?.victory).toBe(true);
    });
  });

  describe('SECURE : action SEAL_SPAWN, blocage effectif des renforts et victoire', () => {
    it("refuse SEAL_SPAWN avec un message explicite en cas d'éloignement, de PA insuffisants, de brèche déjà scellée ou occupée", () => {
      const started = startCustomMission(makeSecureMission());
      const active = started.salvagers.find((s) => s.id === started.selectedSalvagerId)!;

      // Hors de portée (brèche lointaine (8,1))
      const farCheck = checkSalvagerAction(started, active, 'SEAL_SPAWN', {
        entryPos: { x: 8, y: 1 },
      });
      expect(farCheck.ok).toBe(false);
      expect(!farCheck.ok ? farCheck.reason : '').toBeTruthy();

      const farRes = applyGameAction(started, { type: 'SEAL_SPAWN', entryPos: { x: 8, y: 1 } });
      expect(farRes.state.sealedEntries).toEqual([]);
      expect(farRes.state.logs[0]?.msg).toBeTruthy();

      // PA insuffisants (< 2 PA et 0 PC)
      const lowApState: GameState = {
        ...started,
        cp: 0,
        salvagers: started.salvagers.map((s) => (s.id === active.id ? { ...s, ap: 1 } : s)),
      };
      const lowApCheck = checkSalvagerAction(lowApState, lowApState.salvagers[0], 'SEAL_SPAWN', {
        entryPos: { x: 5, y: 1 },
      });
      expect(lowApCheck.ok).toBe(false);
      expect(!lowApCheck.ok ? lowApCheck.reason : '').toContain('PA');

      // Ennemi présent sur la brèche
      const enemyOnEntryState: GameState = {
        ...started,
        spored: [makeSporedUnit('sp_block', 5, 1)],
      };
      const blockedCheck = checkSalvagerAction(enemyOnEntryState, active, 'SEAL_SPAWN', {
        entryPos: { x: 5, y: 1 },
      });
      expect(blockedCheck.ok).toBe(false);
      expect(!blockedCheck.ok ? blockedCheck.reason : '').toBeTruthy();

      // Scellement valide puis refus si déjà scellée
      const sealedRes = applyGameAction(started, {
        type: 'SEAL_SPAWN',
        entryPos: { x: 5, y: 1 },
      });
      expect(sealedRes.state.sealedEntries).toEqual([{ x: 5, y: 1 }]);
      expect(sealedRes.state.salvagers[0].ap).toBe(active.ap - RULES.salvagerCosts.sealSpawn);
      expect(sealedRes.sounds).toContain('DOOR');

      const resealCheck = checkSalvagerAction(
        sealedRes.state,
        sealedRes.state.salvagers[0],
        'SEAL_SPAWN',
        { entryPos: { x: 5, y: 1 } },
      );
      expect(resealCheck.ok).toBe(false);
      expect(!resealCheck.ok ? resealCheck.reason : '').toContain('scellée');
    });

    it('sceller une brèche bloque effectivement REINFORCE et la réserve de blips dans ai.ts', () => {
      const m = makeSecureMission(
        {
          winTarget: 2,
          map: parseGrid([
            '##########',
            '#44..5...#',
            '#44......#',
            '#....#...#',
            '#....#...#',
            '##########',
          ]),
        },
        { reinforcePerTurn: 2 },
      );
      const started = startCustomMission(m);
      expect(started.entryPoints).toEqual([{ x: 5, y: 1 }]);

      const afterSeal = applyGameAction(
        {
          ...started,
          blipReserve: [{ id: 'res-1', count: 2, entryIndex: 0, availableTurn: 1 }],
        },
        { type: 'SEAL_SPAWN', entryPos: { x: 5, y: 1 } },
      ).state;
      expect(afterSeal.sealedEntries).toEqual([{ x: 5, y: 1 }]);

      // Passage au tour Verdure : la brèche scellée ne doit engendrer AUCUN renfort ni poser de blip de réserve
      const aiInit = initAiTurn({ ...afterSeal, phase: 'SPORED' });
      const rng = createRngStream(aiInit.rngState);
      const aiAfter = runAiTurnToCompletion(aiInit, { rng: rng.next }).state;
      expect(aiAfter.blips.filter((b) => b.alive)).toHaveLength(0);
      expect(aiAfter.spored.filter((s) => s.alive)).toHaveLength(0);
      expect(aiAfter.creaturePool.remaining).toBe(afterSeal.creaturePool.remaining);

      // Avec deux brèches (l'une scellée, l'autre active), seule la brèche active reçoit des renforts
      const twoEntriesBase = startCustomMission(
        makeSecureMission(
          {
            winTarget: 2,
            map: parseGrid([
              '##########',
              '#44..5..5#',
              '#44......#',
              '#....#...#',
              '#....#...#',
              '##########',
            ]),
          },
          { reinforcePerTurn: 1 },
        ),
      );
      const afterSealOne = applyGameAction(
        {
          ...twoEntriesBase,
          blipReserve: [{ id: 'res-2', count: 1, entryIndex: 0, availableTurn: 1 }],
        },
        { type: 'SEAL_SPAWN', entryPos: { x: 5, y: 1 } },
      ).state;
      let aiTwo = initAiTurn({ ...afterSealOne, phase: 'SPORED' });
      const rng2 = createRngStream(aiTwo.rngState);
      let steps = 0;
      while (aiTwo.ai && steps < 40) {
        const res = stepAiTurn(aiTwo, { rng: rng2.next });
        aiTwo = res.state;
        steps++;
        if (res.done) break;
      }
      expect(aiTwo.blips.some((b) => b.x === 5 && b.y === 1)).toBe(false);
    });

    it('déclenche la victoire SECURE uniquement quand M_seal brèches sont scellées', () => {
      const m = makeSecureMission({ winTarget: 2 });
      const started = startCustomMission(m);

      // Sceller la 1re brèche (5,1) -> pas encore gagné
      const r1 = applyGameAction(started, { type: 'SEAL_SPAWN', entryPos: { x: 5, y: 1 } });
      expect(r1.state.phase).toBe('SALVAGERS');
      expect(r1.state.gameOver).toBeNull();
      expect(r1.state.sealedEntries).toHaveLength(1);

      // Placer le 2e Ferrailleur adjacent à (4,4) et sceller la 2e brèche
      const secondId = started.salvagers[1].id;
      const movedState: GameState = {
        ...r1.state,
        salvagers: r1.state.salvagers.map((s) =>
          s.id === secondId ? { ...s, x: 4, y: 3, ap: 4 } : s,
        ),
      };
      const selected2 = applyGameAction(movedState, {
        type: 'SELECT_SALVAGER',
        salvagerId: secondId,
      }).state;
      const r2 = applyGameAction(selected2, { type: 'SEAL_SPAWN', entryPos: { x: 4, y: 4 } });
      expect(r2.state.sealedEntries).toHaveLength(2);
      expect(r2.state.objectiveComplete).toBe(true);
      expect(r2.state.phase).toBe('SALVAGERS');
      expect(r2.state.gameOver).toBeNull();

      // Repli d'un Ferrailleur vers la zone d'extraction -> victoire
      const extracted = evaluateEndConditions(
        {
          ...r2.state,
          salvagers: r2.state.salvagers.map((s, idx) =>
            idx === 0 ? { ...s, x: 1, y: 1 } : s,
          ),
        },
        { type: 'MOVE' },
      );
      expect(extracted.phase).toBe('GAMEOVER');
      expect(extracted.gameOver?.victory).toBe(true);
    });
  });

  describe("IA escouade (salvagerAi) : ciblage Boss et scellement SECURE", () => {
    it("cible le boss identifié dans ASSASSINATION même sans vision directe initiale", () => {
      const m = generateSegmentMission({ seed: 77, winType: 'ASSASSINATION' });
      let state = startCustomMission(m, 77);
      const bossBefore = state.spored.find((s) => s.id === state.bossId)!;
      const startMinDist = Math.min(
        ...state.salvagers.map((u) => Math.abs(u.x - bossBefore.x) + Math.abs(u.y - bossBefore.y)),
      );

      const firstDecision = chooseSalvagerAction(state, SALVAGER_AI_PROFILES.offensif);
      expect(firstDecision).not.toBeNull();
      expect(firstDecision!.type).not.toBe('END_TURN');

      for (let t = 0; t < 4 && state.phase !== 'GAMEOVER'; t++) {
        state = playSalvagerTurn(state, SALVAGER_AI_PROFILES.offensif).state;
        if (state.phase === 'SPORED') {
          const rng = createRngStream(state.rngState);
          state = runAiTurnToCompletion(state, { rng: rng.next }).state;
        }
      }

      const bossAfter = state.spored.find((s) => s.id === state.bossId);
      const minDistAfter = Math.min(
        ...state.salvagers
          .filter((u) => u.alive)
          .map((u) => Math.abs(u.x - bossBefore.x) + Math.abs(u.y - bossBefore.y)),
      );
      const bossDamagedOrApproached =
        !bossAfter?.alive ||
        (bossAfter.d100?.hp ?? 0) < (bossBefore.d100?.maxHp ?? 0) ||
        minDistAfter < startMinDist;
      expect(bossDamagedOrApproached).toBe(true);
    });

    it('se déplace vers les brèches actives et exécute SEAL_SPAWN en SECURE', () => {
      const m = makeSecureMission({ winTarget: 2 }, { reinforcePerTurn: 0 });
      let state = startCustomMission(m, 91);

      const firstDecision = chooseSalvagerAction(state, SALVAGER_AI_PROFILES.prudent);
      expect(firstDecision?.type).toBe('SEAL_SPAWN');

      for (let t = 0; t < 4 && state.phase !== 'GAMEOVER'; t++) {
        state = playSalvagerTurn(state, SALVAGER_AI_PROFILES.prudent).state;
        if (state.phase === 'SPORED') {
          const rng = createRngStream(state.rngState);
          state = runAiTurnToCompletion(state, { rng: rng.next }).state;
        }
      }

      expect((state.sealedEntries ?? []).length).toBeGreaterThanOrEqual(2);
      expect(state.phase).toBe('GAMEOVER');
      expect(state.gameOver?.victory).toBe(true);
    });
  });

  describe('Sauvegarde et rétrocompatibilité', () => {
    it("préserve bossId, bossRoomTiles et l'identité du boss après sérialisation/rechargement", () => {
      const m = makeAssassinationMission();
      const started = startCustomMission(m, 12);
      const raw = serializeGame(started, 1_700_000_000_000);
      const parsed = parseSavedSession(raw);
      expect(parsed).not.toBeNull();
      const reloaded = parsed!.game;

      expect(reloaded.bossId).toBe(started.bossId);
      expect(reloaded.mission.winType).toBe('ASSASSINATION');
      expect(reloaded.mission.bossRoomTiles?.length).toBe(m.bossRoomTiles!.length);

      const killedAfterReload: GameState = {
        ...reloaded,
        spored: reloaded.spored.map((s) =>
          s.id === reloaded.bossId ? { ...s, alive: false } : s,
        ),
      };
      const endState = evaluateEndConditions(killedAfterReload, { type: 'KILL' });
      expect(endState.phase).toBe('GAMEOVER');
      expect(endState.gameOver?.victory).toBe(true);
    });

    it('préserve sealedEntries après sérialisation/rechargement et bloque toujours les renforts', () => {
      const m = makeSecureMission({
        winTarget: 2,
        map: parseGrid([
          '##########',
          '#44..5..5#',
          '#44......#',
          '#....#...#',
          '#....#...#',
          '##########',
        ]),
      });
      const started = startCustomMission(m, 19);
      const sealedOnce = applyGameAction(
        {
          ...started,
          blipReserve: [{ id: 'res-save', count: 2, entryIndex: 0, availableTurn: 1 }],
        },
        { type: 'SEAL_SPAWN', entryPos: { x: 5, y: 1 } },
      ).state;

      const raw = serializeGame(sealedOnce, 1_700_000_000_000);
      const parsed = parseSavedSession(raw);
      expect(parsed).not.toBeNull();
      const reloaded = parsed!.game;

      expect(reloaded.mission.winType).toBe('SECURE');
      expect(reloaded.sealedEntries).toEqual([{ x: 5, y: 1 }]);

      const aiInit = initAiTurn({ ...reloaded, phase: 'SPORED' });
      const rng = createRngStream(aiInit.rngState);
      const aiAfter = runAiTurnToCompletion(aiInit, { rng: rng.next }).state;
      expect(aiAfter.blips.some((b) => b.x === 5 && b.y === 1)).toBe(false);
    });

    it('charge sans erreur une sauvegarde antérieure sans bossId ni sealedEntries', () => {
      const m = generateSegmentMission({ seed: 10, winType: 'KILL_COUNT' });
      const started = startMission(createInitialState(0, m), 0, true, { rng: () => 0.5 }, m).state;
      const legacyPayload = JSON.parse(serializeGame(started, 1_700_000_000_000)) as {
        version: number;
        savedAt: number;
        game: Record<string, unknown>;
      };
      delete legacyPayload.game.bossId;
      delete legacyPayload.game.sealedEntries;
      const reloaded = parseSavedSession(JSON.stringify(legacyPayload))!.game;
      expect(reloaded.bossId ?? null).toBeNull();
      expect(reloaded.sealedEntries ?? []).toEqual([]);
      expect(evaluateEndConditions(reloaded, { type: 'KILL' }).phase).toBe('SALVAGERS');
    });

    it('recharge sans erreur une ancienne sauvegarde dont la MissionDef diverge du générateur actuel', () => {
      // Contrat #5 produit désormais ASSASSINATION, mais une sauvegarde antérieure pouvait stocker SURVIVE_TURNS.
      const legacyMission: MissionDef = {
        ...generateSegmentMission({ seed: 5, level: 5, winType: 'SURVIVE_TURNS' }),
        id: 'proc-5',
        code: 'CONTRAT #5',
        seed: 5,
        missionNumber: 5,
        isProcedural: true,
      };
      const currentMission = buildProceduralMission(5);
      expect(currentMission.winType).not.toBe(legacyMission.winType);

      const started = startMission(
        createInitialState(0, legacyMission),
        4,
        true,
        { rng: () => 0.5 },
        legacyMission,
      ).state;
      const raw = serializeGame(started, 1_700_000_000_000);
      const reloaded = parseSavedSession(raw)?.game;
      expect(reloaded).toBeDefined();
      expect(reloaded!.mission.winType).toBe('SURVIVE_TURNS');
      expect(reloaded!.mission.map).toEqual(legacyMission.map);
      expect(reloaded!.bossId ?? null).toBeNull();
      expect(getObjectiveSummary(reloaded!)).toContain('Survivre');
      expect(evaluateEndConditions(reloaded!, { type: 'TURN_END' }).phase).toBe('SALVAGERS');
    });
  });

  it("vérifie le coût de scellement, les libellés, les icônes, les stats et le résumé d'objectif HUD", () => {
    expect(getActionCost('SEAL_SPAWN')).toBe(RULES.salvagerCosts.sealSpawn);
    const pt: Point = { x: 5, y: 1 };
    expect(getEdgeKey(pt.x, pt.y, pt.x + 1, pt.y)).toBe('5,1|6,1');

    const allWinTypes: readonly WinType[] = [
      'PURGE_ROOM',
      'KILL_COUNT',
      'BOX_RETRIEVAL',
      'SURVIVE_TURNS',
      'REACH_EXIT',
      'ASSASSINATION',
      'SECURE',
    ];
    for (const wt of allWinTypes) {
      expect(WIN_TYPE_LABELS[wt]).toBeTruthy();
      expect(getObjectiveIcon(wt)).toBeTruthy();
    }
    expect(new Set(allWinTypes.map((wt) => getObjectiveIcon(wt))).size).toBe(allWinTypes.length);
    expect(WIN_TYPE_LABELS.ASSASSINATION).toBe('Assassinat');
    expect(WIN_TYPE_LABELS.SECURE).toBe('Sécurisation');

    const agg = aggregateResults(
      allWinTypes
        .filter((wt) => wt !== 'REACH_EXIT')
        .map((wt, idx) => ({
          missionId: `m-${idx}`,
          missionLabel: `Mission ${idx}`,
          winType: wt,
          generator: 'segments' as const,
          mapSeed: idx + 1,
          seed: idx + 1,
          policy: 'prudent',
          outcome: 'VICTORY' as const,
          endMessage: 'ok',
          turns: 5,
          kills: 3,
          salvagersLost: 0,
          salvagersTotal: 5,
          refusals: 0,
          forcedEnds: 0,
          salvagers: [],
          lossCauses: [],
          enemies: [],
        })),
    );
    expect(agg.byWinType.map((g) => g.label).sort()).toEqual(
      ['Purge de la Baie', 'Abattages', 'Boîte Noire', 'Survie', 'Assassinat', 'Sécurisation'].sort(),
    );

    const aState = startCustomMission(makeAssassinationMission());
    expect(getObjectiveSummary(aState)).toContain('Cible Alpha');
    const sState = startCustomMission(makeSecureMission({ winTarget: 2 }));
    expect(getObjectiveSummary(sState)).toBe('Brèches scellées : 0/2');
  });
});
