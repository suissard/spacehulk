/**
 * Agrégation des résultats de simulation : taux de victoire (avec intervalle de confiance),
 * durée, pertes, efficacité des armes, survie par dotation, causes de perte.
 */
import { ARMOR_CATALOG, LOADOUT_REQUIRED_ARMOR } from '../armors';
import { BODY_CATALOG } from '../catalog/bodies';
import { EQUIPMENT_CATALOG } from '../catalog/equipment';
import { UNIT_PRESETS, getUnitPreset } from '../catalog/units';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  D100_ENEMY_MELEE_WEAPONS,
  D100_LAUNCHERS,
  D100_MELEE_WEAPONS,
} from '../d100/catalogs';
import { COVER_PENALTIES } from '../d100/cover';
import { adaptBlueprintToMissionDef, type AdaptBlueprintOptions } from '../generator/adapter';
import type { LevelBlueprint } from '../generator/blueprint';
import {
  CORRIDOR_BOUNDS,
  DIFFICULTY_BOUNDS,
  ENEMY_ROSTER_WEIGHTS,
  MAP_BOUNDS,
  SEGMENT_MAP_BOUNDS,
} from '../generator/difficulty';
import { WIN_TYPE_WEIGHTS_BY_TIER } from '../generator/naming';
import { LOOT_CATALOG } from '../lootCatalog';
import { LOADOUTS } from '../missions';
import { NOISE_DECAY_PER_TURN, NOISE_EMISSIONS, NOISE_SPAWN_PARAMS } from '../noise';
import { createRng, deriveSubSeed, hashString } from '../rng';
import { RULES } from '../rules';
import { SALVAGER_AI_PROFILES, type SalvagerAiPolicy } from '../salvagerAi';
import { LOADOUT_CATALOG } from '../squad';
import { MELEE_WEAPONS_CATALOG, RANGED_WEAPONS } from '../weapons';
import type { ArmorId, LoadoutId, MissionDef, RangedWeaponId, WinType } from '../types';
import { runMatch, type MatchResult } from './runMatch';
import { withStatOverrides, type StatOverrides } from './variants';

export interface RateWithCi {
  n: number;
  successes: number;
  rate: number;
  /** Intervalle de confiance de Wilson à 95 %. */
  low: number;
  high: number;
}

/** Intervalle de Wilson (95 %) : fiable même pour de petits échantillons ou des taux extrêmes. */
export function wilson(successes: number, n: number, z = 1.96): RateWithCi {
  if (n <= 0) return { n: 0, successes: 0, rate: 0, low: 0, high: 0 };
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return {
    n,
    successes,
    rate: p,
    low: Math.max(0, center - half),
    high: Math.min(1, center + half),
  };
}

export interface GroupStats {
  key: string;
  label: string;
  games: number;
  win: RateWithCi;
  failedExtracted?: number;
  avgTurns: number;
  avgLosses: number;
  avgKills: number;
  aborted: number;
}

export interface WeaponStats {
  id: string;
  label: string;
  /** Parties × porteurs. */
  carriers: number;
  shots: number;
  hits: number;
  kills: number;
  killsPerShot: number;
  jams: number;
  jamRate: number;
  overwatchShots: number;
  overwatchKills: number;
  /** Abattages moyens par porteur et par partie. */
  killsPerCarrier: number;
  friendlyKills: number;
}

export interface MeleeStats {
  id: string;
  label: string;
  fights: number;
  wins: number;
  losses: number;
  winRate: number;
}

/** Statistiques par type d'ennemi (preset de la Verdure). */
export interface EnemyTypeStats {
  id: string;
  label: string;
  spawned: number;
  /** Apparitions moyennes par partie. */
  perGame: number;
  killed: number;
  meleeFights: number;
  /** Ferrailleurs tués au corps-à-corps. */
  salvagersKilled: number;
  /** Part des corps-à-corps remportés par l'ennemi. */
  meleeLethality: number;
}

export interface LoadoutStats {
  id: string;
  label: string;
  carriers: number;
  survival: RateWithCi;
  avgKills: number;
}

export interface SimAggregate {
  games: number;
  win: RateWithCi;
  aborted: number;
  avgTurns: number;
  avgTurnsVictory: number;
  avgTurnsDefeat: number;
  avgLosses: number;
  avgKills: number;
  refusals: number;
  /** Répartition des durées : index = nombre de tours. */
  turnsHistogram: number[];
  /** Même répartition, séparée par issue (même longueur que `turnsHistogram`). */
  turnsVictory?: number[];
  turnsDefeat?: number[];
  outcomes?: { victory: number; failedExtracted: number; defeat: number; aborted: number };
  /** Par variante (composition / statistiques) — une seule entrée hors comparaison. */
  byVariant?: GroupStats[];
  /** Par profil d'IA. */
  byPolicy?: GroupStats[];
  byMap: GroupStats[];
  byWinType: GroupStats[];
  byOrigin: GroupStats[];
  weapons: WeaponStats[];
  melee: MeleeStats[];
  loadouts: LoadoutStats[];
  /** Par type d'ennemi (absent des rapports antérieurs aux compositions ennemies). */
  enemies?: EnemyTypeStats[];
  lossCauses: { cause: string; count: number }[];
}

export const WIN_TYPE_LABELS: Readonly<Record<WinType, string>> = {
  PURGE_ROOM: 'Purge de la Baie',
  KILL_COUNT: 'Abattages',
  BOX_RETRIEVAL: 'Boîte Noire',
  SURVIVE_TURNS: 'Survie',
  REACH_EXIT: 'Sortie',
  ASSASSINATION: 'Assassinat',
  SECURE: 'Sécurisation',
  DEFEND: 'Défense de zone',
};

const ORIGIN_LABELS: Readonly<Record<string, string>> = {
  classic: 'Contrats classiques (retirés)',
  campaign: 'Contrats du jeu',
  segments: 'Générateur à tronçons',
  editor: 'Cartes de l’éditeur',
};

const MELEE_LABELS: Readonly<Record<string, string>> = {
  HYDRAULIC_CLAW: 'Pince hydraulique',
  PLASMA_CUTTER: 'Découpeur plasma',
  BREACH_SAW: 'Scie de brèche',
  DUAL_SHEARS: 'Cisailles doubles',
  PNEUMATIC_RAM: 'Bélier pneumatique',
  CEM_PIKE: 'Pique CEM',
};

const avg = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function group(
  results: readonly MatchResult[],
  keyOf: (r: MatchResult) => string,
  labelOf: (r: MatchResult) => string,
): GroupStats[] {
  const buckets = new Map<string, MatchResult[]>();
  for (const r of results) {
    const k = keyOf(r);
    const list = buckets.get(k);
    if (list) list.push(r);
    else buckets.set(k, [r]);
  }
  return [...buckets.entries()]
    .map(([key, list]) => {
      const finished = list.filter((r) => r.outcome !== 'ABORTED');
      return {
        key,
        label: labelOf(list[0]),
        games: list.length,
        win: wilson(list.filter((r) => r.outcome === 'VICTORY').length, list.length),
        failedExtracted: list.filter((r) => r.outcome === 'FAILED_EXTRACTED').length,
        avgTurns: avg(finished.map((r) => r.turns)),
        avgLosses: avg(list.map((r) => r.salvagersLost)),
        avgKills: avg(list.map((r) => r.kills)),
        aborted: list.length - finished.length,
      };
    })
    .sort((a, b) => b.games - a.games || a.label.localeCompare(b.label));
}

export function aggregateResults(results: readonly MatchResult[]): SimAggregate {
  const finished = results.filter((r) => r.outcome !== 'ABORTED');
  const victories = results.filter((r) => r.outcome === 'VICTORY');
  const failedExtracted = results.filter((r) => r.outcome === 'FAILED_EXTRACTED');
  const defeats = results.filter((r) => r.outcome === 'DEFEAT');
  const allDefeats = results.filter(
    (r) => r.outcome === 'DEFEAT' || r.outcome === 'FAILED_EXTRACTED',
  );
  const turnsHistogram: number[] = [];
  for (const r of finished) turnsHistogram[r.turns] = (turnsHistogram[r.turns] ?? 0) + 1;
  for (let i = 0; i < turnsHistogram.length; i++) turnsHistogram[i] ??= 0;
  const turnsVictory = turnsHistogram.map(() => 0);
  const turnsDefeat = turnsHistogram.map(() => 0);
  for (const r of victories) turnsVictory[r.turns]++;
  for (const r of allDefeats) turnsDefeat[r.turns]++;

  const weapons = new Map<string, WeaponStats>();
  const melee = new Map<string, MeleeStats>();
  const loadouts = new Map<
    string,
    { label: string; carriers: number; survived: number; kills: number }
  >();
  const causes = new Map<string, number>();

  for (const r of results) {
    for (const cause of r.lossCauses) causes.set(cause, (causes.get(cause) ?? 0) + 1);
    for (const s of r.salvagers) {
      if (s.ranged) {
        const id = s.ranged;
        const w =
          weapons.get(id) ??
          ({
            id,
            label: RANGED_WEAPONS[id as RangedWeaponId]?.name ?? id,
            carriers: 0,
            shots: 0,
            hits: 0,
            kills: 0,
            killsPerShot: 0,
            jams: 0,
            jamRate: 0,
            overwatchShots: 0,
            overwatchKills: 0,
            killsPerCarrier: 0,
            friendlyKills: 0,
          } satisfies WeaponStats);
        w.carriers++;
        w.shots += s.shots + s.areaShots;
        w.hits += s.hits;
        w.kills += s.kills - s.meleeWins - s.cemKills;
        w.jams += s.jams;
        w.overwatchShots += s.overwatchShots;
        w.overwatchKills += s.overwatchKills;
        w.friendlyKills += s.friendlyKills;
        weapons.set(id, w);
      }
      if (s.melee) {
        const m = melee.get(s.melee) ?? {
          id: s.melee,
          label: MELEE_LABELS[s.melee] ?? s.melee,
          fights: 0,
          wins: 0,
          losses: 0,
          winRate: 0,
        };
        m.fights += s.meleeFights;
        m.wins += s.meleeWins;
        m.losses += s.meleeLosses;
        melee.set(s.melee, m);
      }
      const lid = s.loadout ?? 'INCONNUE';
      const l = loadouts.get(lid) ?? {
        label: s.loadout
          ? `${LOADOUT_CATALOG[s.loadout]?.roleLabel ?? lid} · ${LOADOUT_CATALOG[s.loadout]?.weaponLabel ?? ''}`
          : lid,
        carriers: 0,
        survived: 0,
        kills: 0,
      };
      l.carriers++;
      if (s.survived) l.survived++;
      l.kills += s.kills;
      loadouts.set(lid, l);
    }
  }
  for (const w of weapons.values()) {
    w.killsPerShot = w.shots ? w.kills / w.shots : 0;
    w.jamRate = w.shots ? w.jams / w.shots : 0;
    w.killsPerCarrier = w.carriers ? w.kills / w.carriers : 0;
  }
  for (const m of melee.values()) m.winRate = m.fights ? m.wins / m.fights : 0;

  const enemies = new Map<string, EnemyTypeStats>();
  for (const r of results) {
    for (const e of r.enemies ?? []) {
      let t = enemies.get(e.enemy);
      if (!t) {
        t = {
          id: e.enemy,
          label: getUnitPreset(e.enemy)?.name ?? e.enemy,
          spawned: 0,
          perGame: 0,
          killed: 0,
          meleeFights: 0,
          salvagersKilled: 0,
          meleeLethality: 0,
        };
        enemies.set(e.enemy, t);
      }
      t.spawned += e.spawned;
      t.killed += e.killed;
      t.meleeFights += e.meleeFights;
      t.salvagersKilled += e.salvagersKilled;
    }
  }
  for (const t of enemies.values()) {
    t.perGame = results.length ? t.spawned / results.length : 0;
    t.meleeLethality = t.meleeFights ? t.salvagersKilled / t.meleeFights : 0;
  }

  return {
    games: results.length,
    win: wilson(victories.length, results.length),
    aborted: results.length - finished.length,
    avgTurns: avg(finished.map((r) => r.turns)),
    avgTurnsVictory: avg(victories.map((r) => r.turns)),
    avgTurnsDefeat: avg(allDefeats.map((r) => r.turns)),
    avgLosses: avg(results.map((r) => r.salvagersLost)),
    avgKills: avg(results.map((r) => r.kills)),
    refusals: results.reduce((a, r) => a + r.refusals, 0),
    turnsHistogram,
    turnsVictory,
    turnsDefeat,
    outcomes: {
      victory: victories.length,
      failedExtracted: failedExtracted.length,
      defeat: defeats.length,
      aborted: results.length - finished.length,
    },
    byVariant: group(
      results,
      (r) => r.variant ?? 'Contrat',
      (r) => r.variant ?? 'Contrat',
    ),
    byPolicy: group(
      results,
      (r) => r.policy,
      (r) => r.policy,
    ),
    byMap: group(
      results,
      (r) => r.missionId,
      (r) => r.missionLabel,
    ),
    byWinType: group(
      results,
      (r) => r.winType,
      (r) => WIN_TYPE_LABELS[r.winType] ?? r.winType,
    ),
    byOrigin: group(
      results,
      (r) => r.generator ?? 'classic',
      (r) => ORIGIN_LABELS[r.generator ?? 'classic'] ?? String(r.generator),
    ),
    weapons: [...weapons.values()].sort((a, b) => b.carriers - a.carriers),
    melee: [...melee.values()].filter((m) => m.fights > 0).sort((a, b) => b.fights - a.fights),
    loadouts: [...loadouts.entries()]
      .map(([id, l]) => ({
        id,
        label: l.label,
        carriers: l.carriers,
        survival: wilson(l.survived, l.carriers),
        avgKills: l.carriers ? l.kills / l.carriers : 0,
      }))
      .sort((a, b) => b.carriers - a.carriers),
    enemies: [...enemies.values()].sort((a, b) => b.spawned - a.spawned),
    lossCauses: [...causes.entries()]
      .map(([cause, count]) => ({ cause, count }))
      .sort((a, b) => b.count - a.count),
  };
}

/** Export CSV (une ligne par partie) pour analyse externe. */
export function resultsToCsv(results: readonly MatchResult[]): string {
  const header = [
    'carte',
    'origine',
    'type',
    'graine_carte',
    'graine_des',
    'profil',
    'variante',
    'issue',
    'tours',
    'abattages',
    'pertes',
    'refus',
    'butin',
    'butin_valeur',
  ];
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = results.map((r) =>
    [
      r.missionLabel,
      r.generator,
      r.winType,
      r.mapSeed ?? '',
      r.seed,
      r.policy,
      r.variant ?? '',
      r.outcome,
      r.turns,
      r.kills,
      r.salvagersLost,
      r.refusals,
      r.lootTaken ?? 0,
      r.lootValue ?? 0,
    ]
      .map(esc)
      .join(','),
  );
  return [header.join(','), ...rows].join('\n');
}

// ---------------------------------------------------------------------------
// Empreinte d'équilibrage (balanceHash)
// ---------------------------------------------------------------------------

/** Tables qui déterminent l'équilibrage du jeu (hors libellés, commentaires et actifs visuels). */
export interface BalanceHashTables {
  rules: unknown;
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

function stripNameField<T extends { name?: string }>(record: Readonly<Record<string, T>>): Record<string, unknown> {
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

// ---------------------------------------------------------------------------
// Évaluateur de dangerosité D & filtrage de faisabilité
// ---------------------------------------------------------------------------

/** Pondérations de la formule de dangerosité D. */
export interface DangerWeights {
  /** Poids de l'échec `(1 - W)`. Défaut : `0.45`. */
  readonly defeat: number;
  /** Poids des pertes moyennes `L`. Défaut : `0.30`. */
  readonly losses: number;
  /** Poids du ratio de durée `T_ratio`. Défaut : `0.15`. */
  readonly turnRatio: number;
  /** Poids de l'intensité de combat normalisée `P_combat`. Défaut : `0.10`. */
  readonly combatIntensity: number;
}

export const DEFAULT_DANGER_WEIGHTS: Readonly<DangerWeights> = {
  defeat: 0.45,
  losses: 0.3,
  turnRatio: 0.15,
  combatIntensity: 0.1,
};

/** Seuils du filtrage de faisabilité. */
export interface FeasibilityThresholds {
  /** Taux de victoire minimal exigé (`W < minWinRate` → rejet). Défaut : `0.15`. */
  readonly minWinRate: number;
  /** Taux de victoire au-delà duquel la carte est triviale si les pertes sont négligeables. Défaut : `0.98`. */
  readonly maxWinRate: number;
  /** Taux de pertes minimal requis lorsque `W > maxWinRate` (`L < minLossRateWhenTrivial` → rejet). Défaut : `0.05`. */
  readonly minLossRateWhenTrivial: number;
}

export const DEFAULT_FEASIBILITY_THRESHOLDS: Readonly<FeasibilityThresholds> = {
  minWinRate: 0.15,
  maxWinRate: 0.98,
  minLossRateWhenTrivial: 0.05,
};

export const DEFAULT_EVALUATION_SIMULATIONS = 30;
export const DEFAULT_LOOT_ATTEMPT_RATIO = 0.5;
/** Référence de normalisation pour `P_combat` : 8 échanges de combat (tirs/CàC/CEM) par tour. */
export const DEFAULT_COMBAT_INTENSITY_REF = 8;

export type DangerRejectCode = 'TOO_PUNITIVE' | 'TOO_TRIVIAL' | 'NO_SIMULATIONS' | null;

export interface DangerSummaryOptions {
  weights?: Partial<DangerWeights>;
  thresholds?: Partial<FeasibilityThresholds>;
  /** Limite de tours autorisée pour `T_ratio` si `MatchResult.turnLimit` est absent (défaut `40`). */
  authorizedTurnLimit?: number;
  /** Plafond d'échanges par tour correspondant à `P_combat = 1` (défaut `8`). */
  combatIntensityRef?: number;
  /** Empreinte d'équilibrage pré-calculée. */
  balanceHash?: string;
}

export interface EvaluateMissionDangerOptions extends DangerSummaryOptions {
  /** Graine de base dont dérivent les sous-flux `SIM` et `LOOT`. */
  seed?: number;
  /** Nombre K de simulations à exécuter (défaut `30`). */
  simulations?: number;
  /** Politique d'IA escouade (défaut `SALVAGER_AI_PROFILES.prudent`). */
  policy?: SalvagerAiPolicy;
  /** Fenêtres de réaction actives pendant la phase Verdure (défaut `true`). */
  reactions?: boolean;
  /** Garde-fou max de tours par partie (si omis, ≥ 40 et > `mission.maxTurns`). */
  turnLimit?: number;
  /** Probabilité de tentative de récupération de butin par simulation (défaut `0.5`). */
  lootAttemptRatio?: number;
  squad?: Partial<Record<string, LoadoutId>>;
  squadArmors?: Partial<Record<string, ArmorId>>;
  stats?: StatOverrides;
  adaptOptions?: AdaptBlueprintOptions;
}

export interface MissionDangerEvaluation {
  /** Score de dangerosité D ∈ [0, 100]. Toujours calculé, même en cas de rejet. */
  dangerScore: number;
  /** Taux de victoire W ∈ [0, 1]. */
  winRate: number;
  /** Intervalle de confiance de Wilson (95 %) sur W (rappel indispensable pour petit N). */
  winRateCi: RateWithCi;
  /** Taux moyen de pertes L ∈ [0, 1] (`salvagersLost / salvagersTotal`). */
  lossRate: number;
  /** Ratio moyen de tours consommés sur la limite autorisée T_ratio ∈ [0, 1]. */
  turnRatio: number;
  /** Intensité moyenne de combat par tour normalisée P_combat ∈ [0, 1]. */
  combatIntensity: number;
  /** Durée moyenne estimée (en tours). */
  estimatedTurns: number;
  /** Nombre total d'objets de butin optionnel ramassés sur l'ensemble des simulations. */
  lootTaken: number;
  /** Valeur totale (en Crédits) du butin optionnel ramassé sur l'ensemble des simulations. */
  lootValue: number;
  /** Nombre de simulations ayant tenté le ramassage du butin. */
  lootAttempts: number;
  /** Part effective des simulations ayant tenté le ramassage du butin ∈ [0, 1]. */
  lootAttemptRate: number;
  /** Nombre N de simulations réellement exécutées. */
  simulations: number;
  /** Taille d'échantillon N (identique à `simulations`). */
  N: number;
  /** Échecs terminés par extraction de secours (`FAILED_EXTRACTED`). */
  failedExtracted?: number;
  /** Parties interrompues au garde-fou (`ABORTED`). */
  aborted: number;
  /** Vrai si la carte échoue au filtrage de faisabilité. */
  rejected: boolean;
  /** Raison explicite du rejet, ou `null` si acceptée. */
  rejectReason: string | null;
  /** Code normalisé du rejet, ou `null` si acceptée. */
  rejectCode: DangerRejectCode;
  /** Empreinte stable des tables d'équilibrage en vigueur. */
  balanceHash: string;
  /** Pondérations effectivement appliquées. */
  weights: DangerWeights;
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);

function resolveWeights(partial?: Partial<DangerWeights>): DangerWeights {
  return {
    defeat: partial?.defeat ?? DEFAULT_DANGER_WEIGHTS.defeat,
    losses: partial?.losses ?? DEFAULT_DANGER_WEIGHTS.losses,
    turnRatio: partial?.turnRatio ?? DEFAULT_DANGER_WEIGHTS.turnRatio,
    combatIntensity: partial?.combatIntensity ?? DEFAULT_DANGER_WEIGHTS.combatIntensity,
  };
}

function resolveThresholds(partial?: Partial<FeasibilityThresholds>): FeasibilityThresholds {
  return {
    minWinRate: partial?.minWinRate ?? DEFAULT_FEASIBILITY_THRESHOLDS.minWinRate,
    maxWinRate: partial?.maxWinRate ?? DEFAULT_FEASIBILITY_THRESHOLDS.maxWinRate,
    minLossRateWhenTrivial:
      partial?.minLossRateWhenTrivial ?? DEFAULT_FEASIBILITY_THRESHOLDS.minLossRateWhenTrivial,
  };
}

/**
 * Calcule le score de dangerosité `D ∈ [0, 100]` à partir des 4 métriques normalisées :
 * `D = 100 × ( w_defeat·(1−W) + w_losses·L + w_turnRatio·T_ratio + w_combat·P_combat )`.
 */
export function computeDangerScore(
  metrics: {
    winRate: number;
    lossRate: number;
    turnRatio: number;
    combatIntensity: number;
  },
  weights?: Partial<DangerWeights>,
): number {
  const w = resolveWeights(weights);
  const winRate = clamp01(metrics.winRate);
  const lossRate = clamp01(metrics.lossRate);
  const turnRatio = clamp01(metrics.turnRatio);
  const combatIntensity = clamp01(metrics.combatIntensity);
  const raw =
    100 *
    (w.defeat * (1 - winRate) +
      w.losses * lossRate +
      w.turnRatio * turnRatio +
      w.combatIntensity * combatIntensity);
  return Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
}

/** Évalue les règles de faisabilité (`W < 0.15` ou `W > 0.98 && L < 0.05`). */
export function evaluateFeasibility(
  winRate: number,
  lossRate: number,
  simulations: number,
  thresholds?: Partial<FeasibilityThresholds>,
): { rejected: boolean; rejectReason: string | null; rejectCode: DangerRejectCode } {
  if (simulations <= 0) {
    return {
      rejected: true,
      rejectCode: 'NO_SIMULATIONS',
      rejectReason: 'Aucune simulation exécutée (N = 0).',
    };
  }
  const t = resolveThresholds(thresholds);
  if (winRate < t.minWinRate) {
    return {
      rejected: true,
      rejectCode: 'TOO_PUNITIVE',
      rejectReason: `Carte trop punitive ou cassée (W = ${(winRate * 100).toFixed(1)} % < ${(t.minWinRate * 100).toFixed(1)} %).`,
    };
  }
  if (winRate > t.maxWinRate && lossRate < t.minLossRateWhenTrivial) {
    return {
      rejected: true,
      rejectCode: 'TOO_TRIVIAL',
      rejectReason: `Carte triviale sans tension (W = ${(winRate * 100).toFixed(1)} % > ${(t.maxWinRate * 100).toFixed(1)} % et L = ${(lossRate * 100).toFixed(1)} % < ${(t.minLossRateWhenTrivial * 100).toFixed(1)} %).`,
    };
  }
  return { rejected: false, rejectCode: null, rejectReason: null };
}

/**
 * Agrège un ensemble de `MatchResult` en métriques de dangerosité et verdict de faisabilité.
 * Utilisable aussi bien avec des résultats réels de `runMatch` qu'avec des résultats synthétiques.
 */
export function summarizeDangerResults(
  results: readonly MatchResult[],
  options: DangerSummaryOptions = {},
): MissionDangerEvaluation {
  const n = results.length;
  const weights = resolveWeights(options.weights);
  const combatRef =
    options.combatIntensityRef && options.combatIntensityRef > 0
      ? options.combatIntensityRef
      : DEFAULT_COMBAT_INTENSITY_REF;
  const defaultTurnLimit =
    options.authorizedTurnLimit && options.authorizedTurnLimit > 0 ? options.authorizedTurnLimit : 40;
  const balanceHash = options.balanceHash ?? computeBalanceHash();

  const victories = results.filter((r) => r.outcome === 'VICTORY').length;
  const failedExtracted = results.filter((r) => r.outcome === 'FAILED_EXTRACTED').length;
  const finished = results.filter((r) => r.outcome !== 'ABORTED');
  const winRateCi = wilson(victories, n);
  const winRate = winRateCi.rate;

  const lossRate = n
    ? clamp01(
        avg(
          results.map((r) =>
            r.salvagersTotal > 0 ? Math.min(1, r.salvagersLost / r.salvagersTotal) : 0,
          ),
        ),
      )
    : 0;

  const turnRatio = n
    ? clamp01(
        avg(
          results.map((r) => {
            const limit = r.turnLimit && r.turnLimit > 0 ? r.turnLimit : defaultTurnLimit;
            return r.turns / limit;
          }),
        ),
      )
    : 0;

  const combatIntensity = n
    ? clamp01(
        avg(
          results.map((r) => {
            if (r.turns <= 0 || r.salvagers.length === 0) return 0;
            const exchanges = r.salvagers.reduce(
              (sum, s) => sum + s.shots + s.areaShots + s.meleeFights + s.cemSurges,
              0,
            );
            return exchanges / r.turns / combatRef;
          }),
        ),
      )
    : 0;

  const estimatedTurns = finished.length
    ? avg(finished.map((r) => r.turns))
    : avg(results.map((r) => r.turns));

  const lootTaken = results.reduce((sum, r) => sum + (r.lootTaken ?? 0), 0);
  const lootValue = results.reduce((sum, r) => sum + (r.lootValue ?? 0), 0);
  const lootAttempts = results.filter((r) => r.lootAttempted).length;
  const lootAttemptRate = n > 0 ? lootAttempts / n : 0;

  const dangerScore = computeDangerScore(
    { winRate, lossRate, turnRatio, combatIntensity },
    weights,
  );
  const feasibility = evaluateFeasibility(winRate, lossRate, n, options.thresholds);

  return {
    dangerScore,
    winRate,
    winRateCi,
    lossRate,
    turnRatio,
    combatIntensity,
    estimatedTurns,
    lootTaken,
    lootValue,
    lootAttempts,
    lootAttemptRate,
    simulations: n,
    N: n,
    failedExtracted,
    aborted: n - finished.length,
    rejected: feasibility.rejected,
    rejectReason: feasibility.rejectReason,
    rejectCode: feasibility.rejectCode,
    balanceHash,
    weights,
  };
}

function isLevelBlueprint(input: MissionDef | LevelBlueprint): input is LevelBlueprint {
  return (
    typeof input === 'object' &&
    input !== null &&
    'version' in input &&
    'tiles' in input &&
    'doorEdges' in input
  );
}

/**
 * Évalue la dangerosité d'une `MissionDef` ou d'un `LevelBlueprint` par `K` simulations
 * *headless* déterministes (`K = 30` par défaut), avec sous-graines `SIM` et `LOOT` dérivées.
 */
export function evaluateMissionDanger(
  missionOrBlueprint: MissionDef | LevelBlueprint,
  options: EvaluateMissionDangerOptions = {},
): MissionDangerEvaluation {
  const mission = isLevelBlueprint(missionOrBlueprint)
    ? adaptBlueprintToMissionDef(missionOrBlueprint, {
        includeRewardsAsLoot: missionOrBlueprint.rewards.length > 0,
        ...options.adaptOptions,
      })
    : missionOrBlueprint;

  const simulations = Math.max(0, Math.floor(options.simulations ?? DEFAULT_EVALUATION_SIMULATIONS));
  const baseSeed = options.seed ?? mission.seed ?? hashString(mission.id);
  const lootAttemptRatio = clamp01(options.lootAttemptRatio ?? DEFAULT_LOOT_ATTEMPT_RATIO);
  const policy = options.policy ?? SALVAGER_AI_PROFILES.prudent;
  const reactions = options.reactions ?? true;

  const authorizedTurnLimit =
    options.authorizedTurnLimit ??
    (typeof mission.maxTurns === 'number' && mission.maxTurns > 0 ? mission.maxTurns : 40);
  const matchGuardTurnLimit =
    options.turnLimit ??
    Math.max(40, typeof mission.maxTurns === 'number' ? mission.maxTurns + 5 : 40);

  const results: MatchResult[] = [];
  for (let i = 0; i < simulations; i++) {
    const simSeed = deriveSubSeed(baseSeed, 'SIM', i);
    const lootSeed = deriveSubSeed(baseSeed, 'LOOT', i);
    const attemptLoot = createRng(lootSeed).next() < lootAttemptRatio;
    const res = runMatch({
      mission,
      seed: simSeed,
      policy,
      reactions,
      turnLimit: matchGuardTurnLimit,
      squad: options.squad,
      squadArmors: options.squadArmors,
      stats: options.stats,
      attemptLoot,
    });
    results.push({ ...res, turnLimit: authorizedTurnLimit });
  }

  const balanceHash =
    options.balanceHash ??
    withStatOverrides(options.stats, () => computeBalanceHash());

  return summarizeDangerResults(results, {
    ...options,
    authorizedTurnLimit,
    balanceHash,
  });
}
