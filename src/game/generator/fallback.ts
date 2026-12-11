import { computeMissionCreaturePoolSpec } from '../noise';
import { createRng, deriveSeed } from '../rng';
import type {
  InfestedSectorSpec,
  MissionBossSpec,
  MissionDef,
  MissionSalvagerSpawn,
  Point,
  TileType,
} from '../types';
import type { DifficultyProfile } from './difficulty';
import { chooseWinType, makeMissionTitle } from './naming';

/**
 * Gabarit paramétrique déterministe garanti valide, utilisé uniquement si toutes
 * les tentatives aléatoires échouent (filet de sécurité borné).
 */
export function buildGuaranteedFallbackMission(
  missionNumber: number,
  profile: DifficultyProfile,
): MissionDef {
  const rng = createRng(deriveSeed(missionNumber, 9999));
  const cols = Math.max(profile.colsRange[0], Math.min(profile.colsRange[1], 15));
  const rows = Math.max(profile.rowsRange[0], Math.min(profile.rowsRange[1], 11));
  const winType = chooseWinType(missionNumber, rng);

  const grid: TileType[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, (): TileType => 0),
  );

  const yTop = 1;
  const yMid = Math.floor(rows / 2);
  const yBot = rows - 2;
  const x1 = 4;
  const x2 = Math.floor((x1 + cols - 2) / 2);
  const x3 = cols - 2;

  // Déploiement 2×3 à l'Ouest
  for (let dy = -1; dy <= 1; dy++) {
    grid[yMid + dy][1] = 4;
    grid[yMid + dy][2] = 4;
  }
  const salvagers: MissionSalvagerSpawn[] = [
    { x: 2, y: yMid, dir: 1 },
    { x: 2, y: yMid - 1, dir: 1 },
    { x: 2, y: yMid + 1, dir: 1 },
    { x: 1, y: yMid, dir: 1 },
    { x: 1, y: yMid - 1, dir: 1 },
  ];

  // Couloirs garantis : 3 horizontaux + 3 verticaux formant coudes, T et croisement
  for (let x = 3; x <= x3; x++) grid[yMid][x] = 1;
  for (let x = x1; x <= x3; x++) {
    grid[yTop][x] = 1;
    grid[yBot][x] = 1;
  }
  for (let y = yTop; y <= yBot; y++) {
    grid[y][x1] = 1;
    grid[y][x2] = 1;
    grid[y][x3] = 1;
  }

  let purgeRoomCenter: Point | null = null;
  let blackBoxPos: Point | null = null;
  let boss: MissionBossSpec | null = null;
  let bossRoomTiles: Point[] | undefined;
  let holdZoneTiles: Point[] | undefined;
  let infestedSectors: InfestedSectorSpec[] | undefined;
  const doors: [number, number, number, number][] = [
    [2, yMid, 3, yMid],
    [x1, yMid, x1 + 1, yMid],
    [x2, yMid, x2 + 1, yMid],
    [x2, yTop, x2 + 1, yTop],
    [x2, yBot, x2 + 1, yBot],
  ];

  if (winType === 'PURGE_ROOM') {
    const sector1Tiles: Point[] = [];
    for (let y = 1; y <= 3; y++) {
      for (let x = cols - 4; x <= cols - 2; x++) {
        grid[y][x] = 3;
        sector1Tiles.push({ x, y });
      }
    }
    // Isoler les parois et ne laisser qu'une porte en bas de la salle de contrôle
    grid[1][cols - 5] = 0;
    grid[2][cols - 5] = 0;
    grid[3][cols - 5] = 0;
    grid[4][cols - 4] = 0;
    grid[4][cols - 2] = 0;
    for (let y = 4; y <= yMid; y++) grid[y][cols - 3] = 1;
    doors.push([cols - 3, 3, cols - 3, 4]);
    purgeRoomCenter = { x: cols - 3, y: 2 };
    infestedSectors = [
      { id: 'sector-1', label: 'Baie des Réacteurs', center: purgeRoomCenter, tiles: sector1Tiles },
    ];
  } else if (winType === 'DEFEND') {
    holdZoneTiles = [];
    for (let y = yMid - 1; y <= yMid + 1; y++) {
      for (let x = x2 - 1; x <= x2 + 1; x++) {
        grid[y][x] = 1;
        holdZoneTiles.push({ x, y });
      }
    }
    doors.push([x2 - 2, yMid, x2 - 1, yMid]);
    doors.push([x2 + 1, yMid, x2 + 2, yMid]);
    doors.push([x2, yMid - 2, x2, yMid - 1]);
    doors.push([x2, yMid + 1, x2, yMid + 2]);
  } else if (winType === 'BOX_RETRIEVAL') {
    blackBoxPos = { x: x3, y: yTop };
  } else if (winType === 'ASSASSINATION') {
    bossRoomTiles = [];
    for (let y = 1; y <= 4; y++) {
      for (let x = cols - 5; x <= cols - 2; x++) {
        grid[y][x] = 1;
        bossRoomTiles.push({ x, y });
      }
    }
    boss = {
      presetId: profile.tier >= 3 ? 'mycelium_mother' : 'spored_brute',
      x: cols - 3,
      y: 2,
      dir: 3,
    };
  }

  // Entrées périphériques éloignées
  const candidateEntries: Point[] = [
    { x: x2, y: 0 },
    { x: x2, y: rows - 1 },
    { x: x3, y: rows - 1 },
    { x: cols - 1, y: yMid },
    { x: cols - 1, y: yBot },
  ];
  const entries: Point[] = [];
  const targetEntries =
    winType === 'SECURE'
      ? Math.min(Math.max(3, profile.entryPointCount), candidateEntries.length)
      : Math.min(profile.entryPointCount, candidateEntries.length);
  for (const ep of candidateEntries) {
    if (entries.length >= targetEntries) break;
    if (grid[ep.y][ep.x] === 0) {
      grid[ep.y][ep.x] = 5;
      entries.push(ep);
    }
  }

  const initialBlips = entries.slice(0, Math.min(profile.initialBlipCount, entries.length));
  const textMeta = makeMissionTitle(missionNumber, winType, rng);
  const winTarget =
    winType === 'KILL_COUNT'
      ? profile.killTarget
      : winType === 'DEFEND'
        ? profile.defendTarget
        : winType === 'PURGE_ROOM'
          ? infestedSectors?.length ?? 1
          : winType === 'SECURE'
            ? entries.length
            : 1;
  const maxTurns = 18;
  const shortObj =
    winType === 'KILL_COUNT'
      ? `Abattre ${winTarget} Sporulés`
      : winType === 'DEFEND'
        ? `Tenir la zone ${winTarget} tours`
        : winType === 'SECURE'
          ? `Sceller ${winTarget}/${entries.length} brèches`
          : textMeta.shortObj;

  const extractionZone: Point[] | undefined =
    winType === 'BOX_RETRIEVAL' || winType === 'DEFEND'
      ? (() => {
          const pts: Point[] = [];
          for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
              if (grid[y][x] === 4) pts.push({ x, y });
            }
          }
          return pts;
        })()
      : undefined;

  const fallbackMission: MissionDef = {
    id: `proc-${missionNumber}`,
    code: `CONTRAT #${missionNumber}`,
    title: textMeta.title,
    shortObj,
    desc: textMeta.desc,
    winType,
    winTarget,
    blackBoxPos,
    ...(extractionZone ? { extractionZone } : {}),
    map: grid,
    doors,
    salvagers,
    initialBlips,
    seed: missionNumber,
    missionNumber,
    isProcedural: true,
    maxTurns,
    balance: {
      difficultyBudget: profile.difficultyBudget,
      tier: profile.tier,
      maxTurns,
      cpBonus: profile.cpBonus,
      reinforcePerTurn: profile.reinforcePerTurn,
      reinforceRampTurn: profile.reinforceRampTurn,
      maxBlipSize: profile.maxBlipSize,
      maxActiveSpored: profile.maxActiveSpored,
      minSpawnDistance: profile.minSpawnDistance,
    },
    purgeRoomCenter,
    ...(boss ? { boss, bossRoomTiles } : {}),
    ...(holdZoneTiles ? { holdZoneTiles } : {}),
    ...(infestedSectors ? { infestedSectors } : {}),
    myceliumMother: profile.tier >= 3,
  };
  return {
    ...fallbackMission,
    creaturePool: computeMissionCreaturePoolSpec(fallbackMission),
  };
}
