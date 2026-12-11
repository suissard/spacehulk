import { LOOT_CATALOG } from '../lootCatalog';
import { computeMissionCreaturePoolSpec } from '../noise';
import type { LootItem, MissionDef } from '../types';
import type { LevelBlueprint } from './blueprint';

export interface AdaptBlueprintOptions {
  /** Surcharge de l'identifiant (ex. `proc-12` en campagne). */
  id?: string;
  /** Surcharge du code (ex. `CONTRAT #12` en campagne). */
  code?: string;
  /** Numéro de contrat en campagne. */
  missionNumber?: number;
  /** Contrat de campagne procédurale. */
  isProcedural?: boolean;
  /** Omet la propriété `generator` (utilisé pour les contrats de campagne). */
  omitGenerator?: boolean;
  /** Injecte les `REWARD` du blueprint comme `mission.loot` explicite (désactivé par défaut). */
  includeRewardsAsLoot?: boolean;
}

/**
 * Traduit un `LevelBlueprint` (grille + arêtes de sas + zones `ENTRY`/`EXTRACTION`/`SPAWN`/`REWARD`)
 * vers le format natif `MissionDef` consommé par le moteur, la simulation et l'interface.
 *
 * Par défaut (`includeRewardsAsLoot = false`), la conversion conserve à l'identique la forme
 * des `MissionDef` historiques afin de garantir la stricte non-régression des contrats 1..50.
 */
export function adaptBlueprintToMissionDef(
  bp: LevelBlueprint,
  options: AdaptBlueprintOptions = {},
): MissionDef {
  const doors: [number, number, number, number][] = [];
  const wideDoors: [number, number, number, number][] = [];
  for (const d of bp.doorEdges) {
    if (d.kind === 'WIDE') wideDoors.push([...d.edge] as [number, number, number, number]);
    else doors.push([...d.edge] as [number, number, number, number]);
  }

  const includeExtractionZone =
    !bp.extraction.isExtractionAtEntry ||
    bp.objective.winType === 'BOX_RETRIEVAL' ||
    bp.objective.winType === 'DEFEND';
  const extractionZone =
    includeExtractionZone && bp.extraction.tiles.length > 0
      ? bp.extraction.tiles.map((p) => ({ x: p.x, y: p.y }))
      : undefined;

  const missionBase: MissionDef = {
    id: options.id ?? `seg-${bp.seed}-${bp.level}`,
    code: options.code ?? `ÉPAVE ${bp.seed.toString(36).toUpperCase()}`,
    title: bp.title,
    shortObj: bp.shortObj,
    desc: bp.desc,
    winType: bp.objective.winType,
    winTarget: bp.objective.winTarget,
    blackBoxPos: bp.objective.blackBoxPos ? { ...bp.objective.blackBoxPos } : null,
    ...(extractionZone ? { extractionZone } : {}),
    ...(!bp.extraction.isExtractionAtEntry ? { isExtractionAtEntry: false } : {}),
    map: bp.tiles.map((row) => [...row]),
    doors,
    wideDoors,
    salvagers: bp.entry.salvagers.map((s) => ({ x: s.x, y: s.y, dir: s.dir })),
    initialBlips: bp.initialBlips.map((p) => ({ x: p.x, y: p.y })),
    seed: bp.seed,
    ...(options.missionNumber !== undefined ? { missionNumber: options.missionNumber } : {}),
    ...(options.isProcedural !== undefined ? { isProcedural: options.isProcedural } : {}),
    ...(options.omitGenerator ? {} : { generator: 'segments' as const }),
    maxTurns: bp.objective.maxTurns,
    balance: { ...bp.balance },
    purgeRoomCenter: bp.objective.purgeRoomCenter ? { ...bp.objective.purgeRoomCenter } : null,
    myceliumMother: bp.myceliumMother,
    ...(bp.objective.boss
      ? {
          boss: {
            ...bp.objective.boss,
            ...(bp.objective.boss.escort
              ? { escort: bp.objective.boss.escort.map((e) => ({ ...e })) }
              : {}),
          },
        }
      : {}),
    ...(bp.objective.bossRoomTiles?.length
      ? { bossRoomTiles: bp.objective.bossRoomTiles.map((p) => ({ x: p.x, y: p.y })) }
      : {}),
    ...(bp.objective.holdZoneTiles?.length
      ? { holdZoneTiles: bp.objective.holdZoneTiles.map((p) => ({ x: p.x, y: p.y })) }
      : {}),
    ...(bp.objective.infestedSectors?.length
      ? {
          infestedSectors: bp.objective.infestedSectors.map((sec) => ({
            id: sec.id,
            label: sec.label,
            center: { ...sec.center },
            tiles: sec.tiles.map((p) => ({ x: p.x, y: p.y })),
          })),
        }
      : {}),
  };

  const loot: LootItem[] | undefined = options.includeRewardsAsLoot
    ? bp.rewards.map((r) => ({
        id: r.id,
        kind: r.kind,
        x: r.x,
        y: r.y,
        value: LOOT_CATALOG[r.kind].value,
      }))
    : undefined;

  return {
    ...missionBase,
    ...(loot ? { loot } : {}),
    creaturePool: computeMissionCreaturePoolSpec(missionBase),
  };
}

/** Adaptateur explicite `LevelBlueprint` → `MissionDef`. */
export const GameLevelAdapter = {
  toMissionDef: adaptBlueprintToMissionDef,
} as const;
