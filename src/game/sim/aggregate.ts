/**
 * Agrégation des résultats de simulation : taux de victoire (avec intervalle de confiance),
 * durée, pertes, efficacité des armes, survie par dotation, causes de perte.
 */
import { getUnitPreset } from '../catalog/units';
import { LOADOUT_CATALOG } from '../squad';
import { RANGED_WEAPONS } from '../weapons';
import type { RangedWeaponId, WinType } from '../types';
import type { MatchResult } from './runMatch';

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
  outcomes?: { victory: number; defeat: number; aborted: number };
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
  const defeats = results.filter((r) => r.outcome === 'DEFEAT');
  const turnsHistogram: number[] = [];
  for (const r of finished) turnsHistogram[r.turns] = (turnsHistogram[r.turns] ?? 0) + 1;
  for (let i = 0; i < turnsHistogram.length; i++) turnsHistogram[i] ??= 0;
  const turnsVictory = turnsHistogram.map(() => 0);
  const turnsDefeat = turnsHistogram.map(() => 0);
  for (const r of victories) turnsVictory[r.turns]++;
  for (const r of defeats) turnsDefeat[r.turns]++;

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
    avgTurnsDefeat: avg(defeats.map((r) => r.turns)),
    avgLosses: avg(results.map((r) => r.salvagersLost)),
    avgKills: avg(results.map((r) => r.kills)),
    refusals: results.reduce((a, r) => a + r.refusals, 0),
    turnsHistogram,
    turnsVictory,
    turnsDefeat,
    outcomes: {
      victory: victories.length,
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
    ]
      .map(esc)
      .join(','),
  );
  return [header.join(','), ...rows].join('\n');
}
