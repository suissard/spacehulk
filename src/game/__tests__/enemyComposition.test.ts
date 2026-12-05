import { describe, expect, it } from 'vitest';
import { checkSalvagerAction } from '../actions';
import {
  convertBlipToSpored,
  initAiTurn,
  resolveSporedFireStep,
  runAiTurnToCompletion,
} from '../ai';
import { computeSporedReach } from '../aiPlanning';
import { getEdgeKey } from '../board';
import { composeUnitSpec } from '../catalog';
import { computeMelee, fireRiveterAt, getMeleeOdds, getSporedMeleeDice } from '../combat';
import {
  DEFAULT_ENEMY_PRESET_ID,
  ENEMY_PRESETS,
  enemyCompositionOf,
  getDefaultEnemyProfile,
  getEnemyProfile,
  getEnemyProfileOf,
  MOTHER_ENEMY_PRESET_ID,
  normalizeLegacySpored,
} from '../enemyProfile';
import { getEnemyRosterWeights, pickWeightedPreset, rollEnemyPresetId } from '../enemyRoster';
import { applyGameAction, createInitialState, startMission } from '../engine';
import { ENEMY_ROSTER_WEIGHTS } from '../generator/difficulty';
import { getProceduralMission } from '../missions';
import { getGrapplingSpored, getVisibleSporedForSalvager } from '../pathfinding';
import { RULES } from '../rules';
import { aggregateResults } from '../sim/aggregate';
import { runMatch } from '../sim/runMatch';
import type { EnemyComposition, GameState, MissionDef, Spored } from '../types';
import { hitsNeeded } from '../weapons';
import { parseSavedGame, serializeGame } from '../../utils/savegame';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

function makeRng(rolls: number[]): () => number {
  let idx = 0;
  return () => ((rolls[idx++] ?? 1) - 0.5) / 6;
}

/** Contrat 1 : Lask (m1) en (4,8) face à l'est, coursive y=8 dégagée, sas ouverts. */
function corridor(): GameState {
  const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
    rng: makeRng([3]),
  }).state;
  const d1 = getEdgeKey(4, 8, 5, 8);
  const d2 = getEdgeKey(7, 8, 8, 8);
  return {
    ...base,
    doors: {
      ...base.doors,
      [d1]: { ...base.doors[d1], open: true },
      [d2]: { ...base.doors[d2], open: true },
    },
  };
}

function unit(id: string, x: number, y: number, presetId?: string, dir: Spored['dir'] = 3): Spored {
  return {
    id,
    x,
    y,
    dir,
    ap: 6,
    actedThisTurn: false,
    alive: true,
    ...(presetId ? { composition: enemyCompositionOf(presetId) } : {}),
  };
}

const profileOf = (presetId: string) => getEnemyProfileOf(enemyCompositionOf(presetId));

describe('profil ennemi calculé depuis le catalogue', () => {
  it('le Sporulé par défaut reproduit les règles historiques', () => {
    const p = getDefaultEnemyProfile();
    expect(getEnemyProfile({})).toBe(p);
    expect(p.presetId).toBe(DEFAULT_ENEMY_PRESET_ID);
    expect(p.ap).toBe(RULES.sporedAp);
    expect(p.meleeDice).toBe(RULES.dice.sporedMeleeDice);
    expect(p.meleeBonus).toBe(0);
    expect(p.meleeScoring).toBe('BEST');
    expect(p.backCost).toBe(RULES.sporedCosts.back);
    expect(p.hitsToKill).toBe(1);
    expect([p.immuneFire, p.immuneCem, p.immuneBlast, p.grapple, p.alpha]).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(p.sporeVeilRange).toBeNull();
    expect(p.definite).toBe('le Sporulé');
  });

  it('le Mycète-Mère est une composition au comportement inchangé', () => {
    const p = profileOf(MOTHER_ENEMY_PRESET_ID);
    expect(p.ap).toBe(6);
    expect(p.meleeDice).toBe(3);
    expect(p.meleeBonus).toBe(0);
    expect(p.meleeScoring).toBe('BEST_PLUS_WORST_FRONT');
    expect(p.hitsToKill).toBe(2);
    expect([p.immuneFire, p.immuneCem, p.immuneBlast, p.alpha]).toEqual([true, true, true, true]);
  });

  it('les nouveaux corps et appendices donnent des statistiques propres', () => {
    const creeper = profileOf('spored_creeper');
    expect([creeper.ap, creeper.meleeDice, creeper.backCost, creeper.hitsToKill]).toEqual([
      8, 2, 1, 1,
    ]);
    expect(creeper.sporeVeilRange).toBeNull();

    expect(profileOf('spored_creeper_veiled').sporeVeilRange).toBe(6);

    const grappler = profileOf('spored_grappler');
    expect(grappler.grapple).toBe(true);
    expect(grappler.ap).toBe(6);

    const brute = profileOf('spored_brute');
    expect([brute.ap, brute.meleeDice, brute.meleeBonus, brute.hitsToKill]).toEqual([4, 3, 1, 2]);
    expect(brute.grapple).toBe(true);
    expect(brute.immuneFire).toBe(false);
  });

  it('chaque composition fongique du catalogue est valide et a un nom distinct', () => {
    expect(ENEMY_PRESETS.length).toBeGreaterThanOrEqual(6);
    for (const preset of ENEMY_PRESETS) {
      expect(composeUnitSpec(preset).ok).toBe(true);
      expect(profileOf(preset.id).presetId).toBe(preset.id);
    }
    expect(new Set(ENEMY_PRESETS.map((p) => p.name)).size).toBe(ENEMY_PRESETS.length);
  });

  it('une composition libre valide reçoit son propre profil, une composition invalide retombe sur le défaut', () => {
    const custom: EnemyComposition = {
      bodyId: 'spored_brute',
      equipment: { right: 'fungal_tendrils_right', left: 'fungal_tendrils_left' },
    };
    const p = getEnemyProfileOf(custom);
    expect(p.presetId).toBeNull();
    expect(p.meleeBonus).toBe(0);
    expect(p.grapple).toBe(true);
    const broken = getEnemyProfileOf({
      bodyId: 'spored_host',
      equipment: { right: 'fungal_scythes_right' },
    });
    expect(broken.ap).toBe(RULES.sporedAp);
  });
});

describe('règles appliquées par profil', () => {
  // Pince hydraulique, sans Garde : aucune relance ne perturbe les dés imposés.
  const salvager = { ...corridor().salvagers[0], melee: 'HYDRAULIC_CLAW' as const, guard: false };

  it('mêlée : dés du corps, bonus des Éperons de face seulement', () => {
    const brute = profileOf('spored_brute');
    const front = computeMelee(
      { salvager, salvagerAttacks: false, salvagerFront: true, sporedFront: true, enemy: brute },
      [4],
      [4, 2, 1],
      () => 1,
    );
    expect(front.sporedScore).toBe(5);
    const flank = computeMelee(
      { salvager, salvagerAttacks: true, salvagerFront: true, sporedFront: false, enemy: brute },
      [3],
      [4, 2, 1],
      () => 1,
    );
    expect(flank.sporedScore).toBe(4);
    expect(
      getSporedMeleeDice({
        salvager,
        salvagerAttacks: true,
        salvagerFront: true,
        enemy: profileOf('spored_creeper'),
      }),
    ).toBe(2);
  });

  it('les cotes de mêlée dépendent du profil (Rampant plus faible, Souche plus forte)', () => {
    const ctx = {
      salvager,
      salvagerAttacks: true,
      salvagerFront: true,
      sporedFront: true,
    } as const;
    const base = getMeleeOdds(ctx).win;
    expect(getMeleeOdds({ ...ctx, enemy: profileOf('spored_creeper') }).win).toBeGreaterThan(base);
    expect(getMeleeOdds({ ...ctx, enemy: profileOf('spored_brute') }).win).toBeLessThan(base);
    expect(getMeleeOdds({ ...ctx, enemy: getDefaultEnemyProfile() }).win).toBe(base);
  });

  it('la Souche exige 2 touches simultanées, sauf arme anti-Alpha', () => {
    expect(hitsNeeded('HEAVY_RIVETER', 2)).toBe(2);
    expect(hitsNeeded('GRAVITY_LANCE', 2)).toBe(1);
    expect(hitsNeeded('HEAVY_RIVETER', 1)).toBe(1);
    const state: GameState = { ...corridor(), spored: [unit('s1', 9, 8, 'spored_brute')] };
    const one = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([6, 3]) });
    expect(one.state.spored[0].alive).toBe(true);
    const two = fireRiveterAt(state, 'm1', 's1', false, { rng: makeRng([6, 6]) });
    expect(two.state.spored[0].alive).toBe(false);
  });

  it('feu : un Rampant brûle, le Mycète-Mère traverse', () => {
    const base = corridor();
    const state: GameState = {
      ...base,
      fireTiles: { '9,8': true },
      spored: [unit('c', 9, 8, 'spored_creeper'), unit('m', 9, 8, MOTHER_ENEMY_PRESET_ID)],
    };
    expect(resolveSporedFireStep(state, 'c', 9, 8, makeRng([6])).killed).toBe(true);
    expect(resolveSporedFireStep(state, 'm', 9, 8, makeRng([6])).killed).toBe(false);
  });

  it('saisie : un Ferrailleur face à un agrippeur qui le regarde ne peut plus reculer', () => {
    const base = corridor();
    const grappled: GameState = { ...base, spored: [unit('g', 5, 8, 'spored_grappler', 3)] };
    expect(getGrapplingSpored(grappled, grappled.salvagers[0])?.id).toBe('g');
    const back = checkSalvagerAction(grappled, { ...grappled.salvagers[0], ap: 4 }, 'BACK');
    expect(back.ok).toBe(false);
    if (!back.ok) expect(back.reason).toMatch(/Agrippé/);

    // Griffes ordinaires, ou agrippeur tourné ailleurs : pas de saisie.
    const plain: GameState = { ...base, spored: [unit('s', 5, 8, undefined, 3)] };
    expect(getGrapplingSpored(plain, plain.salvagers[0])).toBeNull();
    const turned: GameState = { ...base, spored: [unit('g', 5, 8, 'spored_grappler', 1)] };
    expect(getGrapplingSpored(turned, turned.salvagers[0])).toBeNull();
  });

  it('voile de spores : un Rampant voilé n’est visable qu’à 6 cases ou moins', () => {
    const base = corridor();
    const far: GameState = { ...base, spored: [unit('v', 12, 8, 'spored_creeper_veiled')] };
    expect(getVisibleSporedForSalvager(far, far.salvagers[0])).toHaveLength(0);
    const near: GameState = { ...base, spored: [unit('v', 9, 8, 'spored_creeper_veiled')] };
    expect(getVisibleSporedForSalvager(near, near.salvagers[0]).map((s) => s.id)).toEqual(['v']);
    const plainFar: GameState = { ...base, spored: [unit('s', 12, 8, 'spored_creeper')] };
    expect(getVisibleSporedForSalvager(plainFar, plainFar.salvagers[0])).toHaveLength(1);
  });
});

describe('tirage des compositions à l’apparition', () => {
  const missionAt = (tier: number | null, extra: Partial<MissionDef> = {}) =>
    ({
      id: 'test',
      ...(tier ? { balance: { tier } } : {}),
      ...extra,
    }) as unknown as MissionDef;

  it('palier 1, tutoriel et contrat sans palier : uniquement le Sporulé par défaut', () => {
    for (const mission of [missionAt(1), missionAt(null), missionAt(4, { isTutorial: true })]) {
      expect(getEnemyRosterWeights(mission)).toEqual({ spored: 1 });
      for (let id = 1; id < 200; id++) {
        expect(rollEnemyPresetId({ enemySeed: 7, mission }, id)).toBe(DEFAULT_ENEMY_PRESET_ID);
      }
    }
  });

  it('est déterministe pour une même graine et varie avec la graine', () => {
    const mission = missionAt(5);
    const seq = (seed: number) =>
      Array.from({ length: 60 }, (_, i) => rollEnemyPresetId({ enemySeed: seed, mission }, i + 1));
    expect(seq(42)).toEqual(seq(42));
    expect(seq(42)).not.toEqual(seq(43));
  });

  it('respecte les poids du palier', () => {
    const mission = missionAt(5);
    const weights = ENEMY_ROSTER_WEIGHTS[5];
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    const counts: Record<string, number> = {};
    const n = 6000;
    for (let id = 1; id <= n; id++) {
      const p = rollEnemyPresetId({ enemySeed: 99, mission }, id);
      counts[p] = (counts[p] ?? 0) + 1;
    }
    for (const [id, w] of Object.entries(weights)) {
      expect(Math.abs(counts[id] / n - w / total)).toBeLessThan(0.03);
    }
    expect(pickWeightedPreset({ a: 0, spored_brute: 1 }, 0)).toBe('spored_brute');
  });

  it('les révélations d’un contrat de palier élevé sont reproductibles et ne consomment pas les dés', () => {
    const mission = getProceduralMission(40);
    expect(mission.balance?.tier).toBe(5);
    const start = (seed: number) =>
      applyGameAction(createInitialState(0, mission), {
        type: 'START_MISSION',
        missionIndex: 0,
        mission,
        timerEnabled: false,
        seed,
      }).state;
    const reveal = (s: GameState): GameState => {
      let cur = s;
      for (const b of s.blips) cur = convertBlipToSpored(cur, b.id, true, 'SPORED').state;
      return cur;
    };
    const a = reveal(start(5));
    const b = reveal(start(5));
    expect(a.spored).toEqual(b.spored);
    expect(a.rngState).toBe(start(5).rngState);
    for (const st of a.spored) expect(st.ap).toBe(getEnemyProfile(st).ap);
    expect(a.spored.length).toBeGreaterThan(0);
  });
});

describe('IA de la Verdure et simulation', () => {
  it('la portée d’activation suit les PA et le coût du recul du profil', () => {
    const base = corridor();
    const start = { x: 12, y: 8, dir: 1 as const };
    const brute = profileOf('spored_brute');
    const creeper = profileOf('spored_creeper');
    const reachBrute = computeSporedReach(base, start, brute.ap, false, {
      backCost: brute.backCost,
    });
    const reachCreeper = computeSporedReach(base, start, creeper.ap, false, {
      backCost: creeper.backCost,
    });
    const farthest = (nodes: { x: number }[]) =>
      Math.max(...nodes.map((n) => Math.abs(n.x - start.x)));
    expect(farthest(reachBrute)).toBeLessThan(farthest(reachCreeper));
    // Reculer d'une case (vers l'ouest, unité tournée vers l'est) : 2 PA pour le Sporulé, 1 pour le Rampant.
    const backStep = (nodes: { x: number; y: number; ap: number }[]) =>
      Math.min(...nodes.filter((n) => n.x === 11 && n.y === 8).map((n) => n.ap));
    expect(backStep(computeSporedReach(base, start, 6, false))).toBe(2);
    expect(backStep(computeSporedReach(base, start, 8, false, { backCost: 1 }))).toBe(1);
  });

  it('une Souche s’active avec ses 4 PA', () => {
    const base = corridor();
    const state: GameState = { ...base, blips: [], spored: [unit('b', 14, 8, 'spored_brute')] };
    const res = runAiTurnToCompletion(initAiTurn(state), { rng: makeRng([1, 1, 1, 1, 1, 1]) });
    const after = res.state.spored.find((s) => s.id === 'b')!;
    expect(Math.abs(after.x - 14) + Math.abs(after.y - 8)).toBeLessThanOrEqual(4);
  });

  it('la simulation compte les apparitions et abattages par type d’ennemi', () => {
    const compactTier5: MissionDef = {
      ...REFERENCE_MISSIONS[0],
      balance: getProceduralMission(40).balance,
    };
    const result = runMatch({ mission: compactTier5, seed: 3, turnLimit: 3 });
    const spawned = result.enemies.reduce((n, e) => n + e.spawned, 0);
    const killed = result.enemies.reduce((n, e) => n + e.killed, 0);
    expect(spawned).toBeGreaterThan(0);
    expect(result.enemies.length).toBeGreaterThanOrEqual(2);
    expect(killed).toBeLessThanOrEqual(result.kills);
    const agg = aggregateResults([result, result]);
    expect(agg.enemies?.reduce((n, e) => n + e.spawned, 0)).toBe(spawned * 2);
    const first = agg.enemies![0];
    expect(first.label).toBe(ENEMY_PRESETS.find((p) => p.id === first.id)?.name);
  });
});

describe('sauvegardes antérieures aux compositions', () => {
  it('convertit `myceliumMother: true` en composition du Mycète-Mère', () => {
    const legacy = { ...unit('m', 3, 3), myceliumMother: true } as Spored;
    const migrated = normalizeLegacySpored(legacy);
    expect('myceliumMother' in migrated).toBe(false);
    expect(getEnemyProfile(migrated).alpha).toBe(true);
    expect(normalizeLegacySpored(unit('s', 1, 1))).toEqual(unit('s', 1, 1));

    const game = { ...corridor(), spored: [legacy] };
    const loaded = parseSavedGame(serializeGame(game, 0));
    expect(loaded && getEnemyProfile(loaded.spored[0]).alpha).toBe(true);
  });
});
