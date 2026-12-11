import { getDoorStructure } from '../game/board';
import {
  createInitialSalvagerD100State,
  createInitialSporedD100State,
} from '../game/d100';
import { normalizeLegacySpored } from '../game/enemyProfile';
import { normalizeLootItems } from '../game/loot';
import { clampNoise, normalizeCreaturePoolState } from '../game/noise';
import type { GameState, ObjectiveImpossibleReason } from '../game/types';
import { isBossDefeated } from '../game/victory/assassination';
import { requiresPostObjectiveExtraction } from '../game/victory/extractAfterObjective';
import { areAllSectorsPurged } from '../game/victory/purgeRoom';
import { hasLivingTorchOperator } from '../game/victory/torchLost';
import {
  parseCompactKillDecals,
  serializeCompactKillDecals,
  type CompactKillDecalEnvelope,
  type KillDecal,
} from './killDecalsCodec';

/** Clé localStorage de la partie en cours. Changer `SAVE_VERSION` invalide les anciennes sauvegardes. */
export const SAVE_KEY = 'terranullius_save_v2';
export const LEGACY_SAVE_VERSION = 2;
export const SAVE_VERSION = 4;

export interface SaveSessionMeta {
  lentCodes?: readonly string[];
  lentArmorCodes?: readonly string[];
  killDecals?: readonly KillDecal[];
}

export interface SavedSession {
  game: GameState;
  lentCodes: string[];
  lentArmorCodes: string[];
  killDecals: KillDecal[];
}

export type SaveGameResult = { ok: true } | { ok: false; reason: 'quota' | 'unavailable' };

interface SaveEnvelope {
  version: number;
  savedAt: number;
  game: GameState;
  lentCodes?: string[];
  lentArmorCodes?: string[];
  killDecals?: CompactKillDecalEnvelope;
}

/** Une partie est sauvegardable tant qu'elle est en cours. */
export function isResumableGame(game: GameState): boolean {
  return game.started && (game.phase === 'SALVAGERS' || game.phase === 'SPORED');
}

function normalizeCodeList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string' || !item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

export function serializeGame(
  game: GameState,
  savedAt: number,
  meta?: SaveSessionMeta,
): string {
  const killDecals =
    meta?.killDecals && meta.killDecals.length > 0
      ? serializeCompactKillDecals(meta.killDecals)
      : undefined;
  const envelope: SaveEnvelope = {
    version: SAVE_VERSION,
    savedAt,
    game: { ...game, fx: [] },
    lentCodes: normalizeCodeList(meta?.lentCodes),
    lentArmorCodes: normalizeCodeList(meta?.lentArmorCodes),
    ...(killDecals ? { killDecals } : {}),
  };
  return JSON.stringify(envelope);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: unknown; message?: unknown; code?: unknown };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    (typeof e.message === 'string' && /quota/i.test(e.message))
  );
}

/**
 * Valide une sauvegarde brute et migre les sauvegardes v2 vers v3 sans perte.
 * Toute anomalie renvoie `null` (sauvegarde ignorée) plutôt que de charger un état incohérent.
 */
export function parseSavedSession(raw: string | null): SavedSession | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(data)) return null;
  const version = data.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < LEGACY_SAVE_VERSION || version > SAVE_VERSION) {
    return null;
  }
  if (!isObject(data.game)) return null;
  const g = data.game;
  const valid =
    g.started === true &&
    (g.phase === 'SALVAGERS' || g.phase === 'SPORED') &&
    Array.isArray(g.grid) &&
    g.grid.length > 0 &&
    Array.isArray(g.salvagers) &&
    Array.isArray(g.spored) &&
    Array.isArray(g.blips) &&
    Array.isArray(g.logs) &&
    isObject(g.doors) &&
    isObject(g.mission) &&
    Array.isArray((g.mission as Record<string, unknown>).map) &&
    typeof g.rngState === 'number' &&
    typeof g.turn === 'number' &&
    typeof g.turnTimeLimit === 'number' &&
    typeof g.timeLeft === 'number';
  if (!valid) return null;
  const game = g as unknown as GameState;
  const hydratedDoors = Object.fromEntries(
    Object.entries(game.doors).map(([key, door]) => {
      if (door.hp !== undefined && door.maxHp !== undefined) return [key, door];
      const { hp, maxHp } = getDoorStructure(door);
      return [key, { ...door, hp, maxHp }];
    }),
  );
  const hydratedMission = (() => {
    const rawZone = game.mission.extractionZone;
    const validZone = Array.isArray(rawZone)
      ? rawZone
          .filter(
            (p): p is { x: number; y: number } =>
              isObject(p) &&
              typeof p.x === 'number' &&
              typeof p.y === 'number' &&
              Number.isFinite(p.x) &&
              Number.isFinite(p.y),
          )
          .map((p) => ({ x: Math.floor(p.x), y: Math.floor(p.y) }))
      : undefined;
    const isExtractionAtEntry =
      typeof game.mission.isExtractionAtEntry === 'boolean'
        ? game.mission.isExtractionAtEntry
        : undefined;
    const rawBossRoom = game.mission.bossRoomTiles;
    const validBossRoom = Array.isArray(rawBossRoom)
      ? rawBossRoom
          .filter(
            (p): p is { x: number; y: number } =>
              isObject(p) &&
              typeof p.x === 'number' &&
              typeof p.y === 'number' &&
              Number.isFinite(p.x) &&
              Number.isFinite(p.y),
          )
          .map((p) => ({ x: Math.floor(p.x), y: Math.floor(p.y) }))
      : undefined;
    const rawHoldZone = game.mission.holdZoneTiles;
    const validHoldZone = Array.isArray(rawHoldZone)
      ? rawHoldZone
          .filter(
            (p): p is { x: number; y: number } =>
              isObject(p) &&
              typeof p.x === 'number' &&
              typeof p.y === 'number' &&
              Number.isFinite(p.x) &&
              Number.isFinite(p.y),
          )
          .map((p) => ({ x: Math.floor(p.x), y: Math.floor(p.y) }))
      : undefined;
    const rawSectors = game.mission.infestedSectors;
    const validSectors = Array.isArray(rawSectors)
      ? rawSectors
          .filter(
            (s): s is NonNullable<GameState['mission']['infestedSectors']>[number] =>
              isObject(s) &&
              typeof s.id === 'string' &&
              s.id.length > 0 &&
              typeof s.label === 'string' &&
              isObject(s.center) &&
              typeof s.center.x === 'number' &&
              typeof s.center.y === 'number' &&
              Array.isArray(s.tiles),
          )
          .map((s) => ({
            id: s.id,
            label: s.label,
            center: { x: Math.floor(s.center.x), y: Math.floor(s.center.y) },
            tiles: s.tiles
              .filter(
                (p): p is { x: number; y: number } =>
                  isObject(p) &&
                  typeof p.x === 'number' &&
                  typeof p.y === 'number' &&
                  Number.isFinite(p.x) &&
                  Number.isFinite(p.y),
              )
              .map((p) => ({ x: Math.floor(p.x), y: Math.floor(p.y) })),
          }))
          .filter((s) => s.tiles.length > 0)
      : undefined;
    if (
      validZone === undefined &&
      isExtractionAtEntry === undefined &&
      validBossRoom === undefined &&
      validHoldZone === undefined &&
      validSectors === undefined
    ) {
      return game.mission;
    }
    return {
      ...game.mission,
      ...(validZone !== undefined ? { extractionZone: validZone } : {}),
      ...(isExtractionAtEntry !== undefined ? { isExtractionAtEntry } : {}),
      ...(validBossRoom !== undefined ? { bossRoomTiles: validBossRoom } : {}),
      ...(validHoldZone !== undefined ? { holdZoneTiles: validHoldZone } : {}),
      ...(validSectors !== undefined ? { infestedSectors: validSectors } : {}),
    };
  })();

  const hydratedSealedEntries = Array.isArray(game.sealedEntries)
    ? game.sealedEntries
        .filter(
          (p): p is { x: number; y: number } =>
            isObject(p) &&
            typeof p.x === 'number' &&
            typeof p.y === 'number' &&
            Number.isFinite(p.x) &&
            Number.isFinite(p.y),
        )
        .map((p) => ({ x: Math.floor(p.x), y: Math.floor(p.y) }))
    : undefined;
  const hydratedBossId = typeof game.bossId === 'string' ? game.bossId : undefined;
  const hydratedHoldTurns =
    typeof game.holdTurns === 'number' && Number.isFinite(game.holdTurns) && game.holdTurns >= 0
      ? Math.floor(game.holdTurns)
      : undefined;
  const hydratedPurgedSectors = Array.isArray(game.purgedSectors)
    ? normalizeCodeList(game.purgedSectors)
    : undefined;
  const validImpossibleReasons = new Set<ObjectiveImpossibleReason>([
    'TORCH_LOST',
    'BLACK_BOX_LOST',
    'INSUFFICIENT_RESOURCES',
  ]);
  const hydratedImpossibleReason =
    typeof game.objectiveImpossibleReason === 'string' &&
    validImpossibleReasons.has(game.objectiveImpossibleReason as ObjectiveImpossibleReason)
      ? (game.objectiveImpossibleReason as ObjectiveImpossibleReason)
      : undefined;

  // Sauvegardes antérieures : normalisation des compositions, portes et hydratation d100.
  let hydratedGame: GameState = {
    ...game,
    mission: hydratedMission,
    ...(game.objectiveComplete === true ? { objectiveComplete: true } : {}),
    ...(game.objectiveImpossible === true
      ? {
          objectiveImpossible: true,
          objectiveImpossibleReason:
            hydratedImpossibleReason ??
            (hydratedMission.winType === 'PURGE_ROOM' ? 'TORCH_LOST' : null),
        }
      : game.objectiveImpossible === false
        ? {
            objectiveImpossible: false,
            ...(game.objectiveImpossibleReason === null ? { objectiveImpossibleReason: null } : {}),
          }
        : {}),
    ...(hydratedBossId !== undefined ? { bossId: hydratedBossId } : {}),
    ...(hydratedSealedEntries !== undefined ? { sealedEntries: hydratedSealedEntries } : {}),
    ...(hydratedHoldTurns !== undefined ? { holdTurns: hydratedHoldTurns } : {}),
    ...(hydratedPurgedSectors !== undefined ? { purgedSectors: hydratedPurgedSectors } : {}),
    doors: hydratedDoors,
    noise: typeof game.noise === 'number' ? clampNoise(game.noise) : 0,
    creaturePool: normalizeCreaturePoolState(game.creaturePool, game.mission),
    loot: normalizeLootItems(game.loot),
    salvagers: game.salvagers.map((m) => {
      const withD100 = m.d100 ? m : { ...m, d100: createInitialSalvagerD100State(m) };
      const withLoot = withD100.carriedLoot
        ? { ...withD100, carriedLoot: normalizeLootItems(withD100.carriedLoot) }
        : withD100;
      const cs = withLoot.combatStats;
      return cs
        ? {
            ...withLoot,
            combatStats: {
              damageDealt:
                typeof cs.damageDealt === 'number' && Number.isFinite(cs.damageDealt) && cs.damageDealt >= 0
                  ? Math.floor(cs.damageDealt)
                  : 0,
              kills:
                typeof cs.kills === 'number' && Number.isFinite(cs.kills) && cs.kills >= 0
                  ? Math.floor(cs.kills)
                  : 0,
              turnsSurvived:
                typeof cs.turnsSurvived === 'number' && Number.isFinite(cs.turnsSurvived) && cs.turnsSurvived >= 1
                  ? Math.floor(cs.turnsSurvived)
                  : Math.max(1, game.turn),
            },
          }
        : withLoot;
    }),
    spored: game.spored.map((st) => {
      const normalized = normalizeLegacySpored(st);
      return normalized.d100 ? normalized : { ...normalized, d100: createInitialSporedD100State(normalized) };
    }),
    fx: [],
  };

  // Rétrocompatibilité cycle d'extraction : une sauvegarde antérieure hors tutoriel
  // déjà au-delà du seuil d'objectif (ou sans tuile 4 exploitable) est hydratée pour
  // entrer proprement en phase d'extraction sans perdre l'équivalence exacte d'aller-retour JSON.
  if (requiresPostObjectiveExtraction(hydratedGame.mission)) {
    let becameObjectiveComplete = hydratedGame.objectiveComplete === true;
    let becameObjectiveImpossible = hydratedGame.objectiveImpossible === true;
    if (!hydratedGame.objectiveComplete && !hydratedGame.objectiveImpossible) {
      const wt = hydratedGame.mission.winType;
      const alreadyMet =
        (wt === 'PURGE_ROOM' && areAllSectorsPurged(hydratedGame)) ||
        (wt === 'KILL_COUNT' && hydratedGame.kills >= hydratedGame.mission.winTarget) ||
        (wt === 'SURVIVE_TURNS' && hydratedGame.turn > hydratedGame.mission.winTarget) ||
        (wt === 'DEFEND' &&
          (hydratedGame.holdTurns ?? 0) >= Math.max(1, hydratedGame.mission.winTarget)) ||
        (wt === 'ASSASSINATION' && isBossDefeated(hydratedGame)) ||
        (wt === 'SECURE' &&
          (hydratedGame.sealedEntries?.length ?? 0) >= hydratedGame.mission.winTarget);
      if (alreadyMet) {
        const entry = {
          id: hydratedGame.nextLogId,
          msg: "🎯 Objectif accompli ! Repliez l'escouade vers la zone d'extraction.",
          tone: 'objective' as const,
        };
        hydratedGame = {
          ...hydratedGame,
          objectiveComplete: true,
          logs: [entry, ...hydratedGame.logs].slice(0, 50),
          nextLogId: hydratedGame.nextLogId + 1,
        };
        becameObjectiveComplete = true;
      } else if (
        wt === 'PURGE_ROOM' &&
        hydratedGame.salvagers.some((m) => m.alive) &&
        !hasLivingTorchOperator(hydratedGame)
      ) {
        const entry = {
          id: hydratedGame.nextLogId,
          msg: "⚠️ Plus de Chalumeau Purgeur — objectif impossible ! Repliez l'escouade vers la zone d'extraction.",
          tone: 'alert' as const,
        };
        hydratedGame = {
          ...hydratedGame,
          objectiveImpossible: true,
          objectiveImpossibleReason: 'TORCH_LOST',
          logs: [entry, ...hydratedGame.logs].slice(0, 50),
          nextLogId: hydratedGame.nextLogId + 1,
        };
        becameObjectiveImpossible = true;
      }
    }

    if (
      hydratedGame.mission.isExtractionAtEntry !== false &&
      (!hydratedGame.mission.extractionZone || hydratedGame.mission.extractionZone.length === 0)
    ) {
      const deployTiles: { x: number; y: number }[] = [];
      for (let y = 0; y < hydratedGame.grid.length; y++) {
        const row = hydratedGame.grid[y] ?? [];
        for (let x = 0; x < row.length; x++) {
          if (row[x] === 4) deployTiles.push({ x, y });
        }
      }
      if (becameObjectiveComplete || becameObjectiveImpossible || deployTiles.length === 0) {
        const fallbackZone =
          deployTiles.length > 0
            ? deployTiles
            : hydratedGame.mission.salvagers.length > 0
              ? hydratedGame.mission.salvagers.map((s) => ({ x: s.x, y: s.y }))
              : hydratedGame.salvagers.filter((s) => s.alive).map((s) => ({ x: s.x, y: s.y }));
        if (fallbackZone.length > 0) {
          hydratedGame = {
            ...hydratedGame,
            mission: { ...hydratedGame.mission, extractionZone: fallbackZone },
          };
        }
      }
    }
  }
  return {
    game: hydratedGame,
    lentCodes: normalizeCodeList(data.lentCodes),
    lentArmorCodes: normalizeCodeList(data.lentArmorCodes),
    killDecals: parseCompactKillDecals(data.killDecals),
  };
}

export function parseSavedGame(raw: string | null): GameState | null {
  return parseSavedSession(raw)?.game ?? null;
}

export function loadSavedSession(): SavedSession | null {
  try {
    return parseSavedSession(window.localStorage.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}

export function loadSavedGame(): GameState | null {
  return loadSavedSession()?.game ?? null;
}

export function saveGame(
  game: GameState,
  savedAt = Date.now(),
  meta?: SaveSessionMeta,
): SaveGameResult {
  try {
    if (isResumableGame(game)) {
      window.localStorage.setItem(SAVE_KEY, serializeGame(game, savedAt, meta));
    } else {
      window.localStorage.removeItem(SAVE_KEY);
    }
    return { ok: true };
  } catch (err) {
    // Stockage indisponible (navigation privée / quota) : on joue sans propager d'exception.
    return { ok: false, reason: isQuotaExceededError(err) ? 'quota' : 'unavailable' };
  }
}

export function clearSavedGame(): void {
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
