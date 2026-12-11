import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import { applyGameAction, createInitialState, startMission } from '../engine';
import type { GameState } from '../types';
import {
  GameLevelAdapter,
  MAX_LOCAL_REPAIRS,
  PA_OPT_MAX_RATIO,
  REWARD_DETOUR_BOUNDS,
  computeBfsDistances,
  computeCriticalPathDetours,
  computeDifficultyProfile,
  computeMissionOptimalAp,
  generateSegmentMap,
  hashBlueprint,
  repairBlueprint,
  validateBlueprint,
  validateGeneratedMission,
  type LevelBlueprint,
} from '../generator';
import { getProceduralMission } from '../missions';
import { hashMission } from '../rng';
import { chooseSalvagerAction } from '../salvagerAi';
import { evaluateEndConditions } from '../victory';
import { parseSavedSession, serializeGame } from '../../utils/savegame';
import { parseGameSeedParams, resolveUrlSeedMission } from '../../utils/gameUrlSeed';

const fixedRng = () => 0.5;

function startWithMission(mission: ReturnType<typeof GameLevelAdapter.toMissionDef>) {
  return startMission(createInitialState(0, mission), 0, false, { rng: fixedRng }, mission).state;
}

describe('Jalon 2 — LevelBlueprint, hashBlueprint et GameLevelAdapter', () => {
  it('garantit le déterminisme strict du blueprint, de son hash et de la MissionDef adaptée', () => {
    for (const isExtractionAtEntry of [true, false] as const) {
      for (const winType of ['BOX_RETRIEVAL', 'PURGE_ROOM', 'KILL_COUNT', 'SURVIVE_TURNS'] as const) {
        const a = generateSegmentMap({ seed: 42, level: 8, winType, isExtractionAtEntry });
        const b = generateSegmentMap({ seed: 42, level: 8, winType, isExtractionAtEntry });

        expect(a.fallback).toBe(false);
        expect(a.blueprint).toEqual(b.blueprint);
        expect(hashBlueprint(a.blueprint)).toBe(hashBlueprint(b.blueprint));
        expect(hashMission(a.mission)).toBe(hashMission(b.mission));
        expect(a.blueprint.extraction.isExtractionAtEntry).toBe(isExtractionAtEntry);

        // Sérialisable JSON aller-retour sans perte d'empreinte
        const roundTrip = JSON.parse(JSON.stringify(a.blueprint)) as LevelBlueprint;
        expect(hashBlueprint(roundTrip)).toBe(hashBlueprint(a.blueprint));

        // L'adaptateur produit exactement la même mission depuis le blueprint désérialisé
        expect(GameLevelAdapter.toMissionDef(roundTrip)).toEqual(a.mission);
      }
    }

    const atEntry = generateSegmentMap({
      seed: 42,
      level: 8,
      winType: 'BOX_RETRIEVAL',
      isExtractionAtEntry: true,
    });
    const distant = generateSegmentMap({
      seed: 42,
      level: 8,
      winType: 'BOX_RETRIEVAL',
      isExtractionAtEntry: false,
    });
    expect(hashBlueprint(atEntry.blueprint)).not.toBe(hashBlueprint(distant.blueprint));
  });

  it('modélise explicitement les arêtes de sas avec getEdgeKey et la dualité murs/portes', () => {
    const res = generateSegmentMap({ seed: 11, level: 10, winType: 'BOX_RETRIEVAL', isExtractionAtEntry: false });
    const bp = res.blueprint;
    expect(bp.doorEdges.length).toBeGreaterThan(0);
    for (const d of bp.doorEdges) {
      expect(d.key).toBe(getEdgeKey(...d.edge));
      if (d.kind === 'WIDE') {
        expect(d.twinKey).toBeDefined();
        expect(d.twinEdge).toBeDefined();
        expect(d.twinKey).toBe(getEdgeKey(...d.twinEdge!));
      }
    }
    expect(bp.entry.salvagers).toHaveLength(5);
    expect(bp.spawns.length).toBeGreaterThanOrEqual(2);
    expect(bp.rewards.length).toBeGreaterThanOrEqual(1);
  });
});

describe('Jalon 2 — Extraction duale (isExtractionAtEntry vrai et faux)', () => {
  it('BOX_RETRIEVAL avec isExtractionAtEntry=false refuse la victoire sur ENTRY (tuile 4) et l’accorde uniquement dans extractionZone', () => {
    const res = generateSegmentMap({
      seed: 42,
      level: 6,
      winType: 'BOX_RETRIEVAL',
      isExtractionAtEntry: false,
    });
    expect(res.fallback).toBe(false);
    expect(res.mission.isExtractionAtEntry).toBe(false);
    expect(res.mission.extractionZone).toBeDefined();
    expect(res.mission.extractionZone!.length).toBeGreaterThan(0);

    // Aucune case de la zone d'extraction distante ne doit être une case ENTRY (4)
    for (const p of res.mission.extractionZone!) {
      expect(res.mission.map[p.y][p.x]).not.toBe(4);
    }

    const base = startWithMission(res.mission);
    const entryTile = res.blueprint.entry.tiles[0];
    const extTile = res.mission.extractionZone![0];

    // Porteur de la Boîte Noire dans l'ancienne zone de déploiement (tuile 4) -> PAS de victoire
    const atOldEntry = {
      ...base,
      blackBoxPos: null,
      salvagers: base.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, x: entryTile.x, y: entryTile.y, hasBlackBox: true } : u,
      ),
    };
    const afterEntryMove = evaluateEndConditions(atOldEntry, { type: 'MOVE' });
    expect(afterEntryMove.phase).toBe('SALVAGERS');
    expect(afterEntryMove.gameOver).toBeNull();

    // Porteur dans la zone d'extraction distante -> VICTOIRE
    const atDistantExt = {
      ...base,
      blackBoxPos: null,
      salvagers: base.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, x: extTile.x, y: extTile.y, hasBlackBox: true } : u,
      ),
    };
    const afterExtMove = evaluateEndConditions(atDistantExt, { type: 'MOVE' });
    expect(afterExtMove.phase).toBe('GAMEOVER');
    expect(afterExtMove.gameOver?.victory).toBe(true);
  });

  it('BOX_RETRIEVAL avec isExtractionAtEntry=true conserve exactement le comportement historique sur tuile 4', () => {
    const mission = generateSegmentMap({
      seed: 3,
      level: 3,
      winType: 'BOX_RETRIEVAL',
      isExtractionAtEntry: true,
    }).mission;
    expect(mission.winType).toBe('BOX_RETRIEVAL');
    expect(mission.isExtractionAtEntry).toBe(true);
    const base = startWithMission(mission);
    const entryTile = mission.extractionZone![0];
    expect(base.grid[entryTile.y][entryTile.x]).toBe(4);

    const carrying = {
      ...base,
      blackBoxPos: null,
      salvagers: base.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, x: entryTile.x, y: entryTile.y, hasBlackBox: true } : u,
      ),
    };
    const res = evaluateEndConditions(carrying, { type: 'MOVE' });
    expect(res.phase).toBe('GAMEOVER');
    expect(res.gameOver?.victory).toBe(true);
  });

  it('PURGE_ROOM avec isExtractionAtEntry=false exige le repli vers la zone d’extraction après la purge', () => {
    const res = generateSegmentMap({
      seed: 17,
      level: 5,
      winType: 'PURGE_ROOM',
      isExtractionAtEntry: false,
    });
    expect(res.mission.isExtractionAtEntry).toBe(false);
    const base = startWithMission(res.mission);
    const sectors = res.mission.infestedSectors ?? [
      { id: 'legacy', label: 'Baie des Réacteurs', tiles: res.blueprint.objective.controlRoomTiles },
    ];
    const extTile = res.mission.extractionZone![0];

    // 1. La purge valide objectiveComplete sans clore la partie (après tous les secteurs)
    let purged = base;
    for (const sector of sectors) {
      purged = evaluateEndConditions(purged, {
        type: 'TORCH',
        salvager: purged.salvagers[1],
        tiles: [sector.tiles[0]],
      });
    }
    expect(purged.phase).toBe('SALVAGERS');
    expect(purged.objectiveComplete).toBe(true);
    expect(purged.gameOver).toBeNull();

    // 2. Rester sur ENTRY ne gagne pas
    const stillEntry = evaluateEndConditions(purged, { type: 'MOVE' });
    expect(stillEntry.phase).toBe('SALVAGERS');

    // 3. Rejoindre la zone d'extraction distante gagne
    const extracted = evaluateEndConditions(
      {
        ...purged,
        salvagers: purged.salvagers.map((u, idx) =>
          idx === 0 ? { ...u, x: extTile.x, y: extTile.y } : u,
        ),
      },
      { type: 'MOVE' },
    );
    expect(extracted.phase).toBe('GAMEOVER');
    expect(extracted.gameOver?.victory).toBe(true);
  });

  it('l’IA escouade (salvagerAi) guide le porteur vers la zone d’extraction distante même lorsqu’elle est éloignée', () => {
    const res = generateSegmentMap({
      seed: 11,
      level: 12,
      winType: 'BOX_RETRIEVAL',
      isExtractionAtEntry: false,
    });
    const base = startWithMission(res.mission);
    const extZone = res.mission.extractionZone!;
    const distFromExt = computeBfsDistances(res.mission.map, extZone);

    // Placer le porteur au point de la Boîte Noire (loin de l'extraction) sans ennemis bloquants
    const bb = res.mission.blackBoxPos!;
    const initialDist = distFromExt.get(`${bb.x},${bb.y}`)!;
    expect(initialDist).toBeGreaterThanOrEqual(8);

    let state: GameState = {
      ...base,
      spored: [],
      blips: [],
      entryPoints: [],
      commandPhase: false,
      blackBoxPos: null,
      selectedSalvagerId: base.salvagers[0].id,
      salvagers: base.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, x: bb.x, y: bb.y, hasBlackBox: true } : u,
      ),
    };

    // Simuler quelques tours de joueur : l'IA doit rapprocher puis extraire le porteur
    for (let step = 0; step < 80 && state.phase === 'SALVAGERS'; step++) {
      const action = chooseSalvagerAction(state);
      expect(action).not.toBeNull();
      if (!action) break;
      if (action.type === 'END_SALVAGER_TURN') {
        state = {
          ...state,
          turn: state.turn + 1,
          salvagers: state.salvagers.map((u) => ({
            ...u,
            ap: 4,
            activation: 'FRESH',
            overwatch: false,
            guard: false,
          })),
          cp: 5,
        };
        continue;
      }
      state = applyGameAction(state, action).state;
    }

    expect(state.phase).toBe('GAMEOVER');
    expect(state.gameOver?.victory).toBe(true);
    const carrier = state.salvagers.find((u) => u.hasBlackBox)!;
    expect(extZone.some((p) => p.x === carrier.x && p.y === carrier.y)).toBe(true);
  });
});

describe('Jalon 2 — Validation PA_opt, détour des récompenses et réparation locale', () => {
  it('rejette un blueprint dont PA_opt dépasse 0.65 × PA_max_mission et accepte un blueprint sain', () => {
    const res = generateSegmentMap({
      seed: 7,
      level: 6,
      winType: 'BOX_RETRIEVAL',
      isExtractionAtEntry: false,
    });
    const bp = res.blueprint;
    const profile = {
      ...computeDifficultyProfile(bp.level),
      colsRange: [bp.cols, bp.cols] as const,
      rowsRange: [bp.rows, bp.rows] as const,
    };

    // Cas sain
    const healthyBudget = computeMissionOptimalAp(res.mission);
    expect(healthyBudget.reachable).toBe(true);
    expect(healthyBudget.paOpt).toBeLessThanOrEqual(PA_OPT_MAX_RATIO * healthyBudget.paMaxMission);
    expect(validateBlueprint(bp, profile).valid).toBe(true);

    // Cas construit violant PA_opt <= 0.65 * PA_max_mission (délai trop court)
    const tightBp: LevelBlueprint = {
      ...bp,
      objective: { ...bp.objective, maxTurns: 6 },
      balance: { ...bp.balance, maxTurns: 6 },
    };
    const tightRes = validateBlueprint(tightBp, profile);
    expect(tightRes.valid).toBe(false);
    expect(tightRes.violations.some((v) => v.includes('PA_opt'))).toBe(true);
  });

  it('rejette une récompense dont le détour est < 4 ou > 12 cases et la répare si possible', () => {
    const res = generateSegmentMap({ seed: 10, level: 8, winType: 'BOX_RETRIEVAL' });
    const bp = res.blueprint;
    const profile = {
      ...computeDifficultyProfile(bp.level),
      colsRange: [bp.cols, bp.cols] as const,
      rowsRange: [bp.rows, bp.rows] as const,
    };
    const detours = computeCriticalPathDetours(bp);

    // Trouver une case directement sur le chemin critique (détour === 0 < 4)
    let onCritical: { x: number; y: number } | null = null;
    for (let y = 0; y < bp.rows && !onCritical; y++) {
      for (let x = 0; x < bp.cols; x++) {
        if (bp.tiles[y][x] === 1 && detours.get(`${x},${y}`) === 0) {
          onCritical = { x, y };
          break;
        }
      }
    }
    expect(onCritical).not.toBeNull();

    const badRewardBp: LevelBlueprint = {
      ...bp,
      rewards: [{ id: 'rw-bad', kind: 'RELIC', x: onCritical!.x, y: onCritical!.y, detourTiles: 0 }],
    };
    const invalid = validateBlueprint(badRewardBp, profile);
    expect(invalid.valid).toBe(false);
    expect(invalid.violations.some((v) => v.includes('détour récompense'))).toBe(true);

    const repaired = repairBlueprint(badRewardBp, profile);
    expect(repaired.valid).toBe(true);
    expect(repaired.repairs.length).toBe(1);
    expect(repaired.blueprint.rewards[0].detourTiles).toBeGreaterThanOrEqual(
      REWARD_DETOUR_BOUNDS.MIN_TILES,
    );
    expect(repaired.blueprint.rewards[0].detourTiles).toBeLessThanOrEqual(
      REWARD_DETOUR_BOUNDS.MAX_TILES,
    );
  });

  it('applique jusqu’à 3 réparations locales déterministes puis rejette au-delà de 3 défauts', () => {
    const res = generateSegmentMap({ seed: 12, level: 6, winType: 'PURGE_ROOM' });
    const healthy = res.blueprint;
    const profile = {
      ...computeDifficultyProfile(healthy.level),
      colsRange: [healthy.cols, healthy.cols] as const,
      rowsRange: [healthy.rows, healthy.rows] as const,
    };

    // Défaut 1 : supprimer la porte de sortie de déploiement (4 -> non-4)
    const deployKeys = new Set<string>();
    for (const dt of healthy.entry.tiles) {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = dt.x + dx;
        const ny = dt.y + dy;
        if (healthy.tiles[ny]?.[nx] && healthy.tiles[ny][nx] !== 4) {
          deployKeys.add(getEdgeKey(dt.x, dt.y, nx, ny));
        }
      }
    }
    const withoutDeployDoor: LevelBlueprint = {
      ...healthy,
      doorEdges: healthy.doorEdges.filter(
        (d) => !deployKeys.has(d.key) && (!d.twinKey || !deployKeys.has(d.twinKey)),
      ),
    };
    expect(validateBlueprint(withoutDeployDoor, profile).valid).toBe(false);
    const fixed1 = repairBlueprint(withoutDeployDoor, profile);
    expect(fixed1.valid).toBe(true);
    expect(fixed1.repairs.length).toBeGreaterThanOrEqual(1);
    expect(fixed1.repairs.length).toBeLessThanOrEqual(MAX_LOCAL_REPAIRS);

    // Défaut 2 : brèche placée trop près du déploiement (à côté du couloir de sortie)
    const bfs = computeBfsDistances(
      healthy.tiles,
      healthy.entry.salvagers.map((s) => ({ x: s.x, y: s.y })),
    );
    let nearWall: { x: number; y: number } | null = null;
    for (let y = 1; y < healthy.rows - 1 && !nearWall; y++) {
      for (let x = 1; x < healthy.cols - 1; x++) {
        if (healthy.tiles[y][x] !== 0) continue;
        const nbs = [
          { x: x + 1, y },
          { x: x - 1, y },
          { x, y: y + 1 },
          { x, y: y - 1 },
        ].filter((n) => healthy.tiles[n.y][n.x] === 1);
        const adj4 = [
          { x: x + 1, y },
          { x: x - 1, y },
          { x, y: y + 1 },
          { x, y: y - 1 },
        ].some((n) => healthy.tiles[n.y][n.x] === 4);
        if (nbs.length === 1 && !adj4) {
          const d = bfs.get(`${nbs[0].x},${nbs[0].y}`);
          if (d !== undefined && d >= 2 && d + 1 < profile.minSpawnDistance) {
            nearWall = { x, y };
            break;
          }
        }
      }
    }
    expect(nearWall).not.toBeNull();
    const nearSpawnTiles = healthy.tiles.map((r) => [...r]);
    nearSpawnTiles[nearWall!.y][nearWall!.x] = 5;
    const withNearSpawn: LevelBlueprint = {
      ...healthy,
      tiles: nearSpawnTiles,
      spawns: [...healthy.spawns, nearWall!],
    };
    const fixedSpawn = repairBlueprint(withNearSpawn, profile);
    expect(fixedSpawn.valid).toBe(true);
    expect(fixedSpawn.repairs.some((r) => r.includes('déplacement brèche'))).toBe(true);

    // > 3 défauts (ex. supprimer toutes les portes + mauvais détour) -> doit être rejeté
    const brokenMany: LevelBlueprint = {
      ...healthy,
      doorEdges: [],
      rewards: [],
    };
    const rejectedMany = repairBlueprint(brokenMany, profile);
    expect(rejectedMany.valid).toBe(false);
    expect(rejectedMany.repairs).toHaveLength(MAX_LOCAL_REPAIRS);

    // Vérifier aussi que validateGeneratedMission rejette une carte sans sas
    expect(validateGeneratedMission(GameLevelAdapter.toMissionDef(brokenMany), profile).valid).toBe(
      false,
    );
  });
});

describe('Jalon 2 — Sauvegardes rétrocompatibles et accès URL', () => {
  it('recharge sans perte une partie en cours sur une carte à extraction distante', () => {
    const res = generateSegmentMap({
      seed: 42,
      level: 6,
      winType: 'BOX_RETRIEVAL',
      isExtractionAtEntry: false,
    });
    const started = startWithMission(res.mission);
    const inProgress = {
      ...started,
      turn: 3,
      blackBoxPos: null,
      salvagers: started.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, hasBlackBox: true } : u,
      ),
    };

    const raw = serializeGame(inProgress, 123456);
    const parsed = parseSavedSession(raw);
    expect(parsed).not.toBeNull();
    expect(parsed!.game.mission.isExtractionAtEntry).toBe(false);
    expect(parsed!.game.mission.extractionZone).toEqual(res.mission.extractionZone);

    // Après rechargement, la victoire reste bloquée sur ENTRY et accordée sur extractionZone
    const entryTile = res.blueprint.entry.tiles[0];
    const extTile = res.mission.extractionZone![0];
    const onEntry = evaluateEndConditions(
      {
        ...parsed!.game,
        salvagers: parsed!.game.salvagers.map((u, idx) =>
          idx === 0 ? { ...u, x: entryTile.x, y: entryTile.y } : u,
        ),
      },
      { type: 'MOVE' },
    );
    expect(onEntry.phase).toBe('SALVAGERS');

    const onExt = evaluateEndConditions(
      {
        ...parsed!.game,
        salvagers: parsed!.game.salvagers.map((u, idx) =>
          idx === 0 ? { ...u, x: extTile.x, y: extTile.y } : u,
        ),
      },
      { type: 'MOVE' },
    );
    expect(onExt.phase).toBe('GAMEOVER');
    expect(onExt.gameOver?.victory).toBe(true);
  });

  it('recharge sans erreur une sauvegarde v2 dépourvue d’extractionZone et isExtractionAtEntry', () => {
    const legacyMission = getProceduralMission(3);
    const legacyState = startWithMission(legacyMission);
    const legacyPayload = {
      version: 2,
      savedAt: 1000,
      game: {
        ...legacyState,
        blackBoxPos: null,
        mission: {
          ...legacyState.mission,
          extractionZone: undefined,
          isExtractionAtEntry: undefined,
        },
        salvagers: legacyState.salvagers.map((u, idx) =>
          idx === 0 ? { ...u, hasBlackBox: true } : u,
        ),
      },
    };
    const parsed = parseSavedSession(JSON.stringify(legacyPayload));
    expect(parsed).not.toBeNull();
    const win = evaluateEndConditions(parsed!.game, { type: 'MOVE' });
    expect(win.phase).toBe('GAMEOVER');
    expect(win.gameOver?.victory).toBe(true);
  });

  it('parseGameSeedParams et resolveUrlSeedMission chargent une graine précise sans altérer le cas absent', () => {
    expect(parseGameSeedParams('')).toBeNull();
    expect(parseGameSeedParams('?foo=bar')).toBeNull();
    expect(parseGameSeedParams('?seed=abc')).toBeNull();

    const retrievalParams = parseGameSeedParams('?seed=42&type=RETRIEVAL');
    expect(retrievalParams).not.toBeNull();
    expect(retrievalParams!.seed).toBe(42);
    expect(retrievalParams!.winType).toBe('BOX_RETRIEVAL');
    expect(retrievalParams!.isExtractionAtEntry).toBe(false);

    const resolved = resolveUrlSeedMission(retrievalParams!);
    expect(resolved.mission.seed).toBe(42);
    expect(resolved.mission.winType).toBe('BOX_RETRIEVAL');
    expect(resolved.mission.isExtractionAtEntry).toBe(false);
    expect(resolved.mission.extractionZone?.length).toBeGreaterThan(0);

    // Même graine via URL sans type -> contrat de campagne exact
    const campaignParams = parseGameSeedParams('?seed=3');
    expect(campaignParams?.useCampaignContract).toBe(true);
    expect(resolveUrlSeedMission(campaignParams!).mission).toEqual(getProceduralMission(3));
  });
});
