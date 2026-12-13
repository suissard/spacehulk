/**
 * Empreinte d'équilibrage déterministe (`balanceHash`) isolée des modules de simulation
 * afin de pouvoir être vérifiée côté client (`MissionSelector`) sans embarquer les chunks admin.
 */
import { ARMOR_CATALOG, LOADOUT_REQUIRED_ARMOR } from './armors';
import { BODY_CATALOG } from './catalog/bodies';
import { EQUIPMENT_CATALOG } from './catalog/equipment';
import { UNIT_PRESETS } from './catalog/units';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  D100_ENEMY_MELEE_WEAPONS,
  D100_LAUNCHERS,
  D100_MELEE_WEAPONS,
} from './d100/catalogs';
import { COVER_PENALTIES } from './d100/cover';
import { SALVAGER_PRECISION_BONUS } from './d100/resolver';
import {
  CORRIDOR_BOUNDS,
  DIFFICULTY_BOUNDS,
  ENEMY_ROSTER_WEIGHTS,
  MAP_BOUNDS,
  SEGMENT_MAP_BOUNDS,
} from './generator/difficulty';
import { WIN_TYPE_WEIGHTS_BY_TIER } from './generator/naming';
import { LOOT_CATALOG } from './lootCatalog';
import { LOADOUTS, SQUAD_SLOTS } from './missions';
import { NOISE_DECAY_PER_TURN, NOISE_EMISSIONS, NOISE_SPAWN_PARAMS } from './noise';
import { hashString } from './rng';
import { RULES } from './rules';
import { MELEE_WEAPONS_CATALOG, RANGED_WEAPONS } from './weapons';

/** Tables qui déterminent l'équilibrage du jeu (hors libellés, commentaires et actifs visuels). */
export interface BalanceHashTables {
  rules: unknown;
  squadSize: number;
  armors: unknown;
  loadoutRequiredArmor: unknown;
  rangedWeapons: unknown;
  meleeWeapons: unknown;
  loadouts: unknown;
  d100Bodies: unknown;
  d100Armors: unknown;
  d100EnemyArmors: unknown;
  d100Launchers: unknown;
  d100Ammunitions: unknown;
  d100MeleeWeapons: unknown;
  d100EnemyMeleeWeapons: unknown;
  coverPenalties: unknown;
  salvagerPrecisionBonus: number;
  bodyStats: unknown;
  equipmentStats: unknown;
  unitPresets: unknown;
  enemyRosterWeights: unknown;
  difficultyBounds: unknown;
  mapBounds: unknown;
  segmentMapBounds: unknown;
  corridorBounds: unknown;
  winTypeWeightsByTier: unknown;
  noiseParams: unknown;
  noiseEmissions: unknown;
  noiseDecayPerTurn: number;
  lootCatalog: unknown;
}

function canonicalizeForHash(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonicalizeForHash);
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(value as Record<string, unknown>).sort()) {
    const v = (value as Record<string, unknown>)[k];
    if (v !== undefined && typeof v !== 'function') {
      out[k] = canonicalizeForHash(v);
    }
  }
  return out;
}

function stripNameField<T extends { name?: string }>(
  record: Readonly<Record<string, T>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    const { name: _name, ...rest } = v;
    void _name;
    out[k] = rest;
  }
  return out;
}

function buildDefaultBalanceTables(): BalanceHashTables {
  const armors: Record<string, unknown> = {};
  for (const [id, a] of Object.entries(ARMOR_CATALOG)) {
    armors[id] = {
      id: a.id,
      bodyId: a.bodyId,
      servoTier: a.servoTier,
      ap: a.ap,
      meleeBonus: a.meleeBonus,
      defenseDiceMod: a.defenseDiceMod,
      stabilizerBonus: a.stabilizerBonus,
      freeFirstTurn: a.freeFirstTurn,
      price: a.price,
      requiredLevels: a.requiredLevels,
    };
  }
  const rangedWeapons: Record<string, unknown> = {};
  for (const [id, w] of Object.entries(RANGED_WEAPONS)) {
    rangedWeapons[id] = {
      id: w.id,
      mode: w.mode,
      dice: w.dice,
      hit: w.hit,
      sustainedHit: w.sustainedHit,
      range: w.range,
      ammo: w.ammo,
      reloadAmmo: w.reloadAmmo,
      overwatch: w.overwatch,
      jam: w.jam,
      explodesOnReloadedTriple: w.explodesOnReloadedTriple,
      special: w.special,
      specialHit: w.specialHit ?? null,
      areaKill: w.areaKill ?? null,
      persistentFire: w.persistentFire ?? null,
    };
  }
  const meleeWeapons = MELEE_WEAPONS_CATALOG.map((m) => ({
    id: m.id,
    loadoutId: m.loadoutId,
    dice: m.dice,
    frontBonus: m.frontBonus,
    parry: m.parry,
    doorBonus: m.doorBonus,
    shieldFrontDefense: m.shieldFrontDefense,
    cemMax: m.cemMax ?? null,
  }));
  const loadouts: Record<string, unknown> = {};
  for (const [id, l] of Object.entries(LOADOUTS)) {
    loadouts[id] = {
      role: l.role,
      ranged: l.ranged,
      melee: l.melee,
      meleeBonus: l.meleeBonus,
      cemMax: l.cemMax ?? null,
    };
  }
  const bodyStats: Record<string, unknown> = {};
  for (const [id, b] of Object.entries(BODY_CATALOG)) {
    bodyStats[id] = {
      id: b.id,
      faction: b.faction,
      playable: b.playable,
      baseStats: b.baseStats,
      allowedSlots: b.allowedSlots,
      compatibilityTags: b.compatibilityTags,
    };
  }
  const equipmentStats: Record<string, unknown> = {};
  for (const [id, e] of Object.entries(EQUIPMENT_CATALOG)) {
    equipmentStats[id] = {
      id: e.id,
      faction: e.faction,
      compatibleSlots: e.compatibleSlots,
      requiredBodyTags: e.requiredBodyTags,
      prerequisite: e.prerequisite ?? null,
      stats: e.stats,
    };
  }
  const unitPresets: Record<string, unknown> = {};
  for (const [id, p] of Object.entries(UNIT_PRESETS)) {
    unitPresets[id] = {
      id: p.id,
      faction: p.faction,
      loadoutId: p.loadoutId ?? null,
      salvagerRole: p.salvagerRole ?? null,
      bodyId: p.bodyId,
      roleId: p.roleId,
      equipment: p.equipment,
      isMyceliumMother: Boolean(p.isMyceliumMother),
    };
  }
  const lootCatalog: Record<string, unknown> = {};
  for (const [id, l] of Object.entries(LOOT_CATALOG)) {
    lootCatalog[id] = {
      kind: l.kind,
      value: l.value,
      weight: l.weight,
      energyBoost: l.energyBoost,
    };
  }

  return {
    rules: RULES,
    squadSize: SQUAD_SLOTS.length,
    armors,
    loadoutRequiredArmor: LOADOUT_REQUIRED_ARMOR,
    rangedWeapons,
    meleeWeapons,
    loadouts,
    d100Bodies: stripNameField(D100_BODIES),
    d100Armors: stripNameField(D100_ARMORS),
    d100EnemyArmors: stripNameField(D100_ENEMY_ARMORS),
    d100Launchers: stripNameField(D100_LAUNCHERS),
    d100Ammunitions: stripNameField(D100_AMMUNITIONS),
    d100MeleeWeapons: stripNameField(D100_MELEE_WEAPONS),
    d100EnemyMeleeWeapons: stripNameField(D100_ENEMY_MELEE_WEAPONS),
    coverPenalties: COVER_PENALTIES,
    salvagerPrecisionBonus: SALVAGER_PRECISION_BONUS,
    bodyStats,
    equipmentStats,
    unitPresets,
    enemyRosterWeights: ENEMY_ROSTER_WEIGHTS,
    difficultyBounds: DIFFICULTY_BOUNDS,
    mapBounds: MAP_BOUNDS,
    segmentMapBounds: SEGMENT_MAP_BOUNDS,
    corridorBounds: CORRIDOR_BOUNDS,
    winTypeWeightsByTier: WIN_TYPE_WEIGHTS_BY_TIER,
    noiseParams: NOISE_SPAWN_PARAMS,
    noiseEmissions: NOISE_EMISSIONS,
    noiseDecayPerTurn: NOISE_DECAY_PER_TURN,
    lootCatalog,
  };
}

/**
 * Calcule une empreinte hexadécimale stable (64 bits FNV-1a) des tables d'équilibrage du jeu.
 * Change si et seulement si une valeur de règle/statistique/poids/borne change ; ignore les
 * commentaires, libellés cosmétiques, actifs SVG et tests.
 */
export function computeBalanceHash(overrides?: Partial<BalanceHashTables>): string {
  const base = buildDefaultBalanceTables();
  const payload = JSON.stringify(canonicalizeForHash({ ...base, ...overrides }));
  const h1 = hashString(payload).toString(16).padStart(8, '0');
  const h2 = hashString(`bal:${payload.length}:${payload}`).toString(16).padStart(8, '0');
  return `${h1}${h2}`;
}
