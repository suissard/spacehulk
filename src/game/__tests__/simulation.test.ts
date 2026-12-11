import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import { applyGameAction, createInitialState } from '../engine';
import { generateSegmentMission } from '../generator';
import { getProceduralMission } from '../missions';
import { aggregateResults, resultsToCsv, wilson } from '../sim/aggregate';
import { describeMapSource, expandJob, resolveMap, runTask, type SimJob } from '../sim/jobs';
import { createMatchStepper, normalizeLossCause, runMatch } from '../sim/runMatch';
import { SALVAGER_AI_PROFILES } from '../salvagerAi';
import { withStatOverrides } from '../sim/variants';
import { ARMOR_CATALOG } from '../armors';
import { RANGED_WEAPONS } from '../weapons';
import type { GameState } from '../types';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

function started(seed = 42): GameState {
  return applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission: REFERENCE_MISSIONS[0],
    timerEnabled: false,
    seed,
  }).state;
}

describe('événements de jeu structurés', () => {
  it('un tir émet un événement SHOT renvoyé à part, jamais conservé dans l’état', () => {
    const base = started();
    const d1 = getEdgeKey(4, 8, 5, 8);
    const state: GameState = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
      spored: [{ id: 's_far', x: 7, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    const res = applyGameAction(state, { type: 'FIRE_BUTTON' });
    const shots = res.events.filter((e) => e.kind === 'SHOT');
    expect(shots).toHaveLength(1);
    const shot = shots[0];
    if (shot.kind !== 'SHOT') throw new Error('type');
    expect(shot.salvagerId).toBe(state.selectedSalvagerId);
    expect(shot.kills).toBe(res.state.kills - state.kills);
    expect(res.state.events).toBeUndefined();
  });

  it('une action sans effet de jeu n’émet aucun événement', () => {
    const res = applyGameAction(started(), { type: 'TOGGLE_ENEMY_RANGE' });
    expect(res.events).toEqual([]);
  });
});

describe('partie simulée (IA contre IA)', () => {
  it('est déterministe et cohérente (abattages, pertes, refus)', () => {
    const mission = getProceduralMission(2);
    const a = runMatch({ mission, seed: 9 });
    const b = runMatch({ mission, seed: 9 });
    expect(a).toEqual(b);
    expect(['VICTORY', 'DEFEAT']).toContain(a.outcome);
    expect(a.refusals).toBe(0);
    expect(a.salvagersLost).toBe(a.salvagers.filter((s) => !s.survived).length);
    expect(a.lossCauses).toHaveLength(a.salvagersLost);
    // Les abattages attribués ne dépassent jamais le compteur de la partie.
    const attributed = a.salvagers.reduce((n, s) => n + s.kills, 0);
    expect(attributed).toBeLessThanOrEqual(a.kills);
    expect(a.salvagers.reduce((n, s) => n + s.shots, 0)).toBeGreaterThan(0);
  }, 30_000); // deux parties complètes : dépasse les 5 s par défaut sous charge

  it('change avec la graine des dés et respecte le profil d’IA', () => {
    const mission = REFERENCE_MISSIONS[1];
    const results = [1, 2, 3, 4].map((seed) =>
      runMatch({ mission, seed, policy: SALVAGER_AI_PROFILES.offensif }),
    );
    expect(
      new Set(results.map((r) => JSON.stringify([r.turns, r.kills, r.outcome]))).size,
    ).toBeGreaterThan(1);
    expect(results.every((r) => r.policy === 'offensif')).toBe(true);
  });

  it('arrête une partie trop longue au garde-fou (issue ABORTED)', () => {
    const r = runMatch({ mission: getProceduralMission(4), seed: 1, turnLimit: 1 });
    if (r.outcome === 'ABORTED') expect(r.endMessage).toContain('garde-fou');
    else expect(r.turns).toBeLessThanOrEqual(2);
  });

  it('le visionnage pas à pas aboutit au même résultat que le mode rapide', () => {
    const mission = generateSegmentMission({ seed: 21, level: 3 });
    const fast = runMatch({ mission, seed: 5 });
    const stepper = createMatchStepper({ mission, seed: 5 });
    let last = stepper.initial.state;
    for (let i = 0; i < 100000; i++) {
      const f = stepper.next();
      if (!f) break;
      last = f.state;
    }
    expect(
      last.phase === 'GAMEOVER'
        ? last.gameOver?.victory
          ? 'VICTORY'
          : last.gameOver?.outcome === 'FAILED_EXTRACTED'
            ? 'FAILED_EXTRACTED'
            : 'DEFEAT'
        : 'ABORTED',
    ).toBe(fast.outcome);
    expect(last.turn).toBe(fast.turns);
    expect(last.kills).toBe(fast.kills);
  });
});

describe('lots de simulation et agrégats', () => {
  const job: SimJob = {
    maps: [
      { kind: 'mission', mission: REFERENCE_MISSIONS[1] },
      { kind: 'campaign', number: 3 },
      { kind: 'segments', seed: 8, level: 4 },
    ],
    gamesPerMap: 2,
    baseSeed: 77,
    policies: ['prudent', 'offensif'],
  };

  it('découpe un lot en parties à graines déterministes et distinctes', () => {
    const tasks = expandJob(job);
    expect(tasks).toHaveLength(3 * 2 * 2);
    expect(expandJob(job)).toEqual(tasks);
    expect(new Set(tasks.map((t) => `${t.mapIndex}:${t.policy}:${t.seed}`)).size).toBe(
      tasks.length,
    );
    expect(tasks.map((t) => t.index)).toEqual(tasks.map((_, i) => i));
    expect(describeMapSource(job.maps[2])).toContain('graine 8');
    expect(resolveMap(job.maps[2])).toEqual(generateSegmentMission({ seed: 8, level: 4 }));
  });

  it('agrège taux de victoire, durées, armes et dotations', () => {
    const small: SimJob = { ...job, gamesPerMap: 1 };
    const cache = new Map();
    const results = expandJob(small).map((t) => runTask(small, t, cache));
    const agg = aggregateResults(results);
    expect(agg.games).toBe(results.length);
    expect(agg.win.successes).toBe(results.filter((r) => r.outcome === 'VICTORY').length);
    expect(agg.byOrigin.map((g) => g.key).sort()).toEqual(['campaign', 'classic', 'segments']);
    expect(agg.byMap.reduce((n, g) => n + g.games, 0)).toBe(results.length);
    expect(agg.turnsHistogram.reduce((n, v) => n + v, 0)).toBe(results.length - agg.aborted);
    expect(agg.weapons.length).toBeGreaterThan(0);
    for (const w of agg.weapons) {
      expect(w.killsPerShot).toBeGreaterThanOrEqual(0);
      expect(w.kills).toBeLessThanOrEqual(w.shots * 4);
    }
    expect(agg.loadouts.reduce((n, l) => n + l.carriers, 0)).toBe(
      results.reduce((n, r) => n + r.salvagersTotal, 0),
    );
    expect(agg.refusals).toBe(0);
    const csv = resultsToCsv(results).split('\n');
    expect(csv).toHaveLength(results.length + 1);
    expect(csv[0]).toContain('issue');
  }, 30000);

  it('joue chaque variante sur les mêmes graines et étiquette les résultats', () => {
    const variantJob: SimJob = {
      maps: [{ kind: 'mission', mission: REFERENCE_MISSIONS[0] }],
      gamesPerMap: 2,
      baseSeed: 5,
      policies: ['prudent'],
      variants: [
        { label: 'Base' },
        {
          label: 'Rivetiers aveugles',
          squad: { D: 'HEAVY_RIVETER' },
          squadArmors: { L: 'HEAVY' },
          stats: { weapons: { HEAVY_RIVETER: { range: 0 } } },
        },
      ],
    };
    const tasks = expandJob(variantJob);
    expect(tasks).toHaveLength(4);
    expect(tasks.filter((t) => t.variant === 0).map((t) => t.seed)).toEqual(
      tasks.filter((t) => t.variant === 1).map((t) => t.seed),
    );
    const results = tasks.map((t) => runTask(variantJob, t));
    expect(results.map((r) => r.variant)).toEqual([
      'Base',
      'Base',
      'Rivetiers aveugles',
      'Rivetiers aveugles',
    ]);
    const blind = results.filter((r) => r.variant === 'Rivetiers aveugles');
    for (const r of blind) {
      expect(r.salvagers.find((s) => s.code === 'D')?.loadout).toBe('HEAVY_RIVETER');
      expect(r.salvagers.find((s) => s.code === 'L')?.armor).toBe('HEAVY');
      for (const s of r.salvagers.filter((x) => x.ranged === 'HEAVY_RIVETER'))
        expect(s.hits).toBe(0);
    }
    const agg = aggregateResults(results);
    expect(agg.byVariant?.map((g) => g.games)).toEqual([2, 2]);
    expect(
      agg.outcomes &&
        agg.outcomes.victory +
          agg.outcomes.failedExtracted +
          agg.outcomes.defeat +
          agg.outcomes.aborted,
    ).toBe(4);
    // Les catalogues sont restaurés après la partie.
    expect(RANGED_WEAPONS.HEAVY_RIVETER.hit).not.toBe(7);
  }, 30000);

  it('restaure les catalogues même si la partie lève une exception', () => {
    const ap = ARMOR_CATALOG.LIGHT.ap;
    expect(() =>
      withStatOverrides({ armors: { LIGHT: { ap: 9 } } }, () => {
        expect(ARMOR_CATALOG.LIGHT.ap).toBe(9);
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(ARMOR_CATALOG.LIGHT.ap).toBe(ap);
  });

  it('intervalle de Wilson borné et resserré par la taille d’échantillon', () => {
    const small = wilson(5, 10);
    const big = wilson(500, 1000);
    expect(small.low).toBeGreaterThanOrEqual(0);
    expect(small.high).toBeLessThanOrEqual(1);
    expect(big.high - big.low).toBeLessThan(small.high - small.low);
    expect(wilson(0, 0).rate).toBe(0);
    expect(wilson(0, 20).low).toBe(0);
  });

  it('normalise les causes de perte', () => {
    expect(normalizeLossCause('submergé au CàC — 3 vs 5 [4,5,6] !')).toBe('submergé au CàC');
    expect(normalizeLossCause('calciné par le jet thermique de son équipier !')).toBe(
      'calciné par le jet thermique de son équipier',
    );
  });
});
