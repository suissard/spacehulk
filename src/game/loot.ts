import { chebyshev, getSpendableAp, getUnitAt } from './board';
import { appendEvent, appendFloatingText, appendLog } from './combat';
import { computeBfsDistances } from './generator/gridAnalysis';
import {
  LOOT_CATALOG,
  LOOT_KINDS,
  MAX_LOOT_ITEMS_PER_MISSION,
  computeLootCredits,
  isLootKind,
} from './lootCatalog';
import { canPassBetween } from './pathfinding';
import { createRng, hashString, mixSeed } from './rng';
import { RARITY_DEFS, getLootRarity, isResourceRarity, pickRarity } from './resources';
import { RULES } from './rules';
import type { GameState, LootItem, LootKind, MissionDef, Point, Salvager, SoundId, ToastTone } from './types';

export {
  LOOT_CATALOG,
  LOOT_KINDS,
  MAX_LOOT_ITEMS_PER_MISSION,
  MAX_LOOT_CREDITS_PER_MISSION,
  computeLootCredits,
  isLootKind,
  sanitizeLootList,
} from './lootCatalog';

const MIN_SPAWN_BFS_DISTANCE = 3;
const MIN_LOOT_SPACING = 3;

function pickLootKind(roll: number): LootKind {
  const totalWeight = LOOT_KINDS.reduce((sum, k) => sum + LOOT_CATALOG[k].weight, 0);
  let cursor = roll * totalWeight;
  for (const kind of LOOT_KINDS) {
    const w = LOOT_CATALOG[kind].weight;
    if (cursor < w) return kind;
    cursor -= w;
  }
  return 'SAMPLE';
}

function sanitizeExplicitLoot(items: readonly LootItem[]): LootItem[] {
  const out: LootItem[] = [];
  for (const item of items) {
    if (out.length >= MAX_LOOT_ITEMS_PER_MISSION) break;
    if (!item || !isLootKind(item.kind)) continue;
    const def = LOOT_CATALOG[item.kind];
    out.push({
      id: typeof item.id === 'string' && item.id ? item.id : `loot-${out.length + 1}`,
      kind: item.kind,
      ...(isResourceRarity(item.rarity) ? { rarity: item.rarity } : {}),
      x: Math.floor(item.x),
      y: Math.floor(item.y),
      value: def.value,
    });
  }
  return out;
}

/**
 * Place de manière 100 % déterministe (par carte et par graine de partie) les objets de butin
 * sur les cases praticables accessibles, sans consommer le PRNG principal de combat (`rngState`).
 */
export function generateMissionLoot(mission: MissionDef, matchSeed = 0): LootItem[] {
  if (mission.noLoot || mission.id.startsWith('duel_')) {
    return [];
  }
  if (Array.isArray(mission.loot)) {
    return sanitizeExplicitLoot(mission.loot);
  }
  if (mission.isTutorial) {
    return [];
  }

  const rows = mission.map.length;
  const cols = mission.map[0]?.length ?? 0;
  if (rows === 0 || cols === 0 || mission.salvagers.length === 0) return [];

  const excluded = new Set<string>();
  for (const sp of mission.salvagers) excluded.add(`${sp.x},${sp.y}`);
  if (mission.blackBoxPos) excluded.add(`${mission.blackBoxPos.x},${mission.blackBoxPos.y}`);
  if (mission.purgeRoomCenter) excluded.add(`${mission.purgeRoomCenter.x},${mission.purgeRoomCenter.y}`);
  for (const bp of mission.initialBlips) excluded.add(`${bp.x},${bp.y}`);

  const dist = computeBfsDistances(
    mission.map,
    mission.salvagers.map((s) => ({ x: s.x, y: s.y })),
  );

  const eligible: Point[] = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const tile = mission.map[y][x];
      if (tile !== 1 && (tile !== 3 || mission.winType === 'REACH_EXIT')) continue;
      if (excluded.has(`${x},${y}`)) continue;
      const d = dist.get(`${x},${y}`);
      if (d === undefined || d < MIN_SPAWN_BFS_DISTANCE) continue;
      eligible.push({ x, y });
    }
  }

  if (eligible.length < 6) return [];

  const targetCount =
    eligible.length < 18
      ? 1
      : Math.min(MAX_LOOT_ITEMS_PER_MISSION, Math.max(2, Math.floor(eligible.length / 22)));

  const baseSeed = mission.seed ?? hashString(mission.id);
  const lootSeed = mixSeed(baseSeed, (matchSeed >>> 0) ^ 0x4c4f4f54);
  const rng = createRng(lootSeed);
  const shuffled = rng.shuffle(eligible);

  const picked: Point[] = [];
  for (const minSpacing of [MIN_LOOT_SPACING, 1]) {
    for (const pt of shuffled) {
      if (picked.length >= targetCount) break;
      if (picked.some((p) => Math.abs(p.x - pt.x) + Math.abs(p.y - pt.y) < minSpacing)) continue;
      picked.push(pt);
    }
  }

  // Flux de rareté séparé : n'altère ni le placement ni la nature du butin existant.
  const rarityRng = createRng(mixSeed(lootSeed, 0x52415245));
  return picked.map((pt, idx) => {
    const kind = pickLootKind(rng.next());
    const def = LOOT_CATALOG[kind];
    return {
      id: `loot-${idx + 1}`,
      kind,
      rarity: pickRarity(rarityRng.next()),
      x: pt.x,
      y: pt.y,
      value: def.value,
    };
  });
}

export function normalizeLootItems(raw: unknown): LootItem[] {
  if (!Array.isArray(raw)) return [];
  const out: LootItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (!isLootKind(o.kind)) continue;
    if (typeof o.x !== 'number' || typeof o.y !== 'number') continue;
    if (!Number.isFinite(o.x) || !Number.isFinite(o.y)) continue;
    const def = LOOT_CATALOG[o.kind];
    out.push({
      id: typeof o.id === 'string' && o.id ? o.id : `loot-${out.length + 1}`,
      kind: o.kind,
      ...(isResourceRarity(o.rarity) ? { rarity: o.rarity } : {}),
      x: Math.floor(o.x),
      y: Math.floor(o.y),
      value: def.value,
    });
    if (out.length >= MAX_LOOT_ITEMS_PER_MISSION) break;
  }
  return out;
}

export interface LootPickupOutcome {
  state: GameState;
  picked: LootItem[];
  sounds: SoundId[];
  toast: string | null;
  toastTone: ToastTone;
}

/**
 * Vrai si `item` est à portée de ramassage de `salvager` (sur sa case ou sur une case adjacente
 * sans cloison ni sas fermé entre les deux).
 */
export function isLootInRangeForSalvager(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors'> &
    Partial<Pick<GameState, 'barrierTiles'>>,
  salvager: Pick<Salvager, 'x' | 'y' | 'alive'>,
  item: Pick<LootItem, 'x' | 'y'>,
): boolean {
  if (!salvager.alive) return false;
  if (item.x === salvager.x && item.y === salvager.y) return true;
  if (chebyshev(salvager.x, salvager.y, item.x, item.y) > 1) return false;
  return canPassBetween(state, salvager.x, salvager.y, item.x, item.y);
}

/**
 * Retourne les objets de butin au sol ramassables par `salvager` avec son budget actuel
 * (à portée et avec assez de PA/PC). Triés par proximité (case courante en premier).
 */
export function getActionableLootForSalvager(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors' | 'cp' | 'loot'> &
    Partial<Pick<GameState, 'barrierTiles' | 'reaction'>>,
  salvager: Salvager | null,
): LootItem[] {
  if (!salvager || !salvager.alive) return [];
  if (getSpendableAp(state, salvager) < RULES.salvagerCosts.pickupLoot) return [];
  const boardLoot = state.loot ?? [];
  if (boardLoot.length === 0) return [];
  return boardLoot
    .filter((item) => isLootInRangeForSalvager(state, salvager, item))
    .sort((a, b) => {
      const da = Math.abs(a.x - salvager.x) + Math.abs(a.y - salvager.y);
      const db = Math.abs(b.x - salvager.x) + Math.abs(b.y - salvager.y);
      return da - db;
    });
}

/** Position (en unités de case) de la pastille cliquable d'un butin sur le plateau. */
export function getLootPillPosition(
  state: Pick<GameState, 'salvagers' | 'spored' | 'blips'>,
  item: Pick<LootItem, 'x' | 'y'>,
): Point {
  const occupied = getUnitAt(state, item.x, item.y) !== null;
  return {
    x: item.x + 0.5,
    y: occupied ? item.y + 0.84 : item.y + 0.16,
  };
}

/** Hit-test sur les pastilles des objets de butin à portée (coordonnées flottantes en cases). */
export function findHitActionableLoot(
  tileFloatX: number,
  tileFloatY: number,
  state: Pick<GameState, 'salvagers' | 'spored' | 'blips'>,
  items: readonly LootItem[],
  hitRadiusTiles = 0.28,
): LootItem[] {
  const hits: { item: LootItem; dist: number }[] = [];
  for (const item of items) {
    const pos = getLootPillPosition(state, item);
    const dist = Math.hypot(tileFloatX - pos.x, tileFloatY - pos.y);
    if (dist <= hitRadiusTiles) {
      hits.push({ item, dist });
    }
  }
  hits.sort((a, b) => a.dist - b.dist);
  return hits.map((h) => h.item);
}

/**
 * Ramasse (via l'action `PICKUP_LOOT`, coût payé par l'appelant) l'objet de butin ciblé
 * (ou le plus proche à portée si `lootId` est omis), ainsi que tout autre objet sur sa case.
 */
export function collectLootAction(
  state: GameState,
  salvagerId: string,
  lootId?: string | null,
): LootPickupOutcome {
  const boardLoot = state.loot ?? [];
  if (boardLoot.length === 0) {
    return { state, picked: [], sounds: [], toast: null, toastTone: 'info' };
  }
  const mover = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  if (!mover) {
    return { state, picked: [], sounds: [], toast: null, toastTone: 'info' };
  }

  const targetItem = lootId
    ? boardLoot.find((item) => item.id === lootId && isLootInRangeForSalvager(state, mover, item))
    : boardLoot
        .filter((item) => isLootInRangeForSalvager(state, mover, item))
        .sort((a, b) => {
          const da = Math.abs(a.x - mover.x) + Math.abs(a.y - mover.y);
          const db = Math.abs(b.x - mover.x) + Math.abs(b.y - mover.y);
          return da - db;
        })[0];

  if (!targetItem) {
    return { state, picked: [], sounds: [], toast: null, toastTone: 'info' };
  }

  const picked = boardLoot.filter((item) => item.x === targetItem.x && item.y === targetItem.y);
  if (picked.length === 0) {
    return { state, picked: [], sounds: [], toast: null, toastTone: 'info' };
  }

  const remaining = boardLoot.filter((item) => item.x !== targetItem.x || item.y !== targetItem.y);
  let energyGain = 0;
  for (const item of picked) {
    energyGain += LOOT_CATALOG[item.kind].energyBoost;
  }

  let next: GameState = {
    ...state,
    loot: remaining,
    salvagers: state.salvagers.map((u) => {
      if (u.id !== mover.id) return u;
      const nextCarried = [...(u.carriedLoot ?? []), ...picked];
      const d100 =
        energyGain > 0 && u.d100 && u.d100.maxEnergy > 0
          ? { ...u.d100, energy: Math.min(u.d100.maxEnergy, u.d100.energy + energyGain) }
          : u.d100;
      return { ...u, carriedLoot: nextCarried, d100 };
    }),
  };

  const names = picked
    .map((item) => `${LOOT_CATALOG[item.kind].name} (${RARITY_DEFS[getLootRarity(item)].label})`)
    .join(', ');
  const valueGain = picked.reduce((sum, item) => sum + item.value, 0);
  const actualEnergyGain =
    energyGain > 0 && mover.d100 && mover.d100.maxEnergy > 0
      ? Math.min(mover.d100.maxEnergy, mover.d100.energy + energyGain) - mover.d100.energy
      : 0;
  const energyNote = actualEnergyGain > 0 ? ` (+${Math.round(actualEnergyGain)} ÉN)` : '';

  next = appendLog(
    next,
    `📦 ${mover.name} récupère : ${names} (+${valueGain} ¤ à l’extraction${energyNote}).`,
    'objective',
  );
  next = appendFloatingText(
    next,
    targetItem.x,
    targetItem.y,
    actualEnergyGain > 0 ? `+${valueGain} ¤ · +${Math.round(actualEnergyGain)} ÉN` : `+${valueGain} ¤`,
    LOOT_CATALOG[picked[0].kind].accentColor,
  );
  next = appendEvent(next, {
    kind: 'LOOT_PICKUP',
    salvagerId: mover.id,
    count: picked.length,
    value: valueGain,
  });

  return {
    state: next,
    picked,
    sounds: ['PING'],
    toast: `📦 Butin récupéré : ${names} (+${valueGain} ¤${energyNote}).`,
    toastTone: 'success',
  };
}

/**
 * Retourne le butin effectivement extrait à la fin d'un contrat :
 * uniquement en cas de victoire et uniquement le butin porté par des survivants.
 */
export function getExtractedLoot(
  state: Pick<GameState, 'gameOver' | 'salvagers'>,
): { items: LootItem[]; kinds: LootKind[]; totalCredits: number } {
  if (!state.gameOver?.victory) {
    return { items: [], kinds: [], totalCredits: 0 };
  }
  const items: LootItem[] = [];
  for (const s of state.salvagers) {
    if (!s.alive || !s.carriedLoot?.length) continue;
    for (const item of s.carriedLoot) {
      if (items.length >= MAX_LOOT_ITEMS_PER_MISSION) break;
      items.push(item);
    }
  }
  const kinds = items.map((i) => i.kind);
  return {
    items,
    kinds,
    totalCredits: computeLootCredits(kinds),
  };
}

/** Compte le butin porté par des survivants et le butin total du contrat. */
export function getLootCounters(
  state: Pick<GameState, 'loot' | 'salvagers'>,
): { onBoard: number; carriedAlive: number; total: number; carriedValue: number } {
  const onBoard = state.loot?.length ?? 0;
  let carriedAlive = 0;
  let carriedValue = 0;
  for (const s of state.salvagers) {
    if (!s.alive || !s.carriedLoot?.length) continue;
    carriedAlive += s.carriedLoot.length;
    for (const item of s.carriedLoot) carriedValue += item.value;
  }
  return {
    onBoard,
    carriedAlive,
    total: onBoard + carriedAlive,
    carriedValue,
  };
}

export function getSalvagerLootCount(salvager: Pick<Salvager, 'carriedLoot'> | null | undefined): number {
  return salvager?.carriedLoot?.length ?? 0;
}
