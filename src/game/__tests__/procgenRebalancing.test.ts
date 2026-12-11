import { describe, expect, it } from 'vitest';
import { createInitialState, startMission } from '../engine';
import {
  ALL_PROCEDURAL_WIN_TYPES,
  PA_OPT_MAX_RATIO,
  SEGMENT_MAP_BOUNDS,
  WIN_TYPE_WEIGHTS_BY_TIER,
  buildProceduralMissionDetailed,
  chooseWinTypeByTier,
  computeBfsDistances,
  computeDifficultyProfile,
  computeMissionOptimalAp,
  generateSegmentMap,
  proceduralWinType,
  validateGeneratedMission,
  type ProceduralWinType,
} from '../generator';
import { createRng, mixSeed } from '../rng';

const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('Rééquilibrage procgen : distribution, pondération et bornes par type', () => {
  it('pondère les types lourds par palier et exclut DEFEND/ASSASSINATION/SECURE en Initiation', () => {
    const t1 = WIN_TYPE_WEIGHTS_BY_TIER[1];
    expect(t1.DEFEND).toBe(0);
    expect(t1.ASSASSINATION).toBe(0);
    expect(t1.SECURE).toBe(0);

    for (let n = 1; n <= 3; n++) {
      expect(computeDifficultyProfile(n).tier).toBe(1);
      const wt = proceduralWinType(n);
      expect(wt).not.toBe('DEFEND');
      expect(wt).not.toBe('ASSASSINATION');
      expect(wt).not.toBe('SECURE');
    }

    // La part relative des types tactiques/lourds croît monotonement du palier 1 au palier 5.
    const heavyShare = (tier: number) => {
      const w = WIN_TYPE_WEIGHTS_BY_TIER[tier];
      const total = ALL_PROCEDURAL_WIN_TYPES.reduce((s, t) => s + w[t], 0);
      return (w.DEFEND + w.ASSASSINATION + w.SECURE) / total;
    };
    expect(heavyShare(1)).toBe(0);
    expect(heavyShare(2)).toBeGreaterThan(heavyShare(1));
    expect(heavyShare(3)).toBeGreaterThan(heavyShare(2));
    expect(heavyShare(4)).toBeGreaterThan(heavyShare(3));
    expect(heavyShare(5)).toBeGreaterThan(heavyShare(4));
    expect(heavyShare(5)).toBeCloseTo(3 / 6, 6);

    // generateSegmentMap sans winType suit la pondération du palier.
    for (let seed = 1; seed <= 40; seed++) {
      const rngWt = chooseWinTypeByTier(1, createRng(mixSeed(seed, 0x77a1)));
      expect(rngWt).not.toBe('DEFEND');
      expect(rngWt).not.toBe('ASSASSINATION');
      expect(rngWt).not.toBe('SECURE');
    }
    const lvl1Types = new Set<ProceduralWinType>();
    for (let seed = 1; seed <= 25; seed++) {
      lvl1Types.add(
        generateSegmentMap({ seed, level: 1 }).mission.winType as ProceduralWinType,
      );
    }
    expect(lvl1Types.has('DEFEND')).toBe(false);
    expect(lvl1Types.has('ASSASSINATION')).toBe(false);
    expect(lvl1Types.has('SECURE')).toBe(false);
  }, 30_000);

  it('distribue les 6 types de façon équilibrée sur 500 graines (aucun quasi-absent ni dominant)', () => {
    const counts: Record<ProceduralWinType, number> = {
      PURGE_ROOM: 0,
      KILL_COUNT: 0,
      BOX_RETRIEVAL: 0,
      DEFEND: 0,
      ASSASSINATION: 0,
      SECURE: 0,
    };
    const first50 = new Set<ProceduralWinType>();

    for (let n = 1; n <= 500; n++) {
      const wt = proceduralWinType(n);
      counts[wt]++;
      if (n <= 50) first50.add(wt);
    }

    expect(first50.size).toBe(6);
    for (const wt of ALL_PROCEDURAL_WIN_TYPES) {
      const freq = counts[wt] / 500;
      expect(freq, `fréquence trop faible pour ${wt}: ${counts[wt]}/500`).toBeGreaterThanOrEqual(0.1);
      expect(freq, `fréquence dominante pour ${wt}: ${counts[wt]}/500`).toBeLessThanOrEqual(0.25);
    }
  });

  it('valide les 500 contrats 1..500 sans fallback ni dépassement du plafond PA_opt', async () => {
    const seenTypes = new Set<ProceduralWinType>();
    for (let n = 1; n <= 500; n++) {
      if (n % 20 === 0) await yieldToEventLoop();
      const res = buildProceduralMissionDetailed(n);
      expect(res.fallback, `graine ${n} tombée en fallback`).toBe(false);
      const m = res.mission;
      seenTypes.add(m.winType as ProceduralWinType);

      const W = m.map[0]?.length ?? 0;
      const H = m.map.length;
      const profile = computeDifficultyProfile(n);
      const check = validateGeneratedMission(
        m,
        { ...profile, colsRange: [W, W], rowsRange: [H, H] },
        { mapBounds: SEGMENT_MAP_BOUNDS },
      );
      expect(check.violations, `graine ${n} (${m.winType}): ${check.violations.join('; ')}`).toEqual(
        [],
      );
      if (m.winType === 'PURGE_ROOM') {
        const sectors = m.infestedSectors ?? [];
        if (profile.tier <= 1) expect(sectors).toHaveLength(1);
        else expect(sectors.length, `graine ${n} tier=${profile.tier}`).toBeGreaterThanOrEqual(2);
      }
      expect(check.metrics.paOpt).toBeDefined();
      expect(check.metrics.paMaxMission).toBeDefined();
      expect(check.metrics.paOpt!).toBeLessThanOrEqual(
        PA_OPT_MAX_RATIO * check.metrics.paMaxMission! + 1e-9,
      );
    }
    expect(seenTypes.size).toBe(6);
  }, 120_000);

  it('garantit les bornes structurelles et PA_opt pour ASSASSINATION et SECURE sur tous les paliers', async () => {
    const sampleLevels = [2, 6, 12, 25, 60] as const;

    for (const level of sampleLevels) {
      const profile = computeDifficultyProfile(level);
      for (let seed = 1; seed <= 25; seed++) {
        if (seed % 10 === 0) await yieldToEventLoop();
        // 1. ASSASSINATION
        const aRes = generateSegmentMap({ seed, level, winType: 'ASSASSINATION' });
        expect(aRes.fallback, `ASSASSINATION level=${level} seed=${seed}`).toBe(false);
        const a = aRes.mission;
        const bossTiles = a.bossRoomTiles ?? [];
        expect(bossTiles.length).toBeGreaterThanOrEqual(16);
        const xs = bossTiles.map((p) => p.x);
        const ys = bossTiles.map((p) => p.y);
        expect(Math.max(...xs) - Math.min(...xs) + 1).toBeGreaterThanOrEqual(4);
        expect(Math.max(...ys) - Math.min(...ys) + 1).toBeGreaterThanOrEqual(4);
        expect(a.boss).toBeDefined();
        const escortCount = a.boss!.escort?.length ?? 0;
        expect(escortCount).toBeLessThanOrEqual(2);
        if (profile.tier <= 1) expect(escortCount).toBe(0);

        const aStarted = startMission(
          createInitialState(0, a),
          0,
          true,
          { rng: () => 0.5 },
          a,
        ).state;
        expect(aStarted.bossId).toBeTruthy();
        const matchingBosses = aStarted.spored.filter((s) => s.id === aStarted.bossId && s.alive);
        expect(matchingBosses).toHaveLength(1);

        const aBfs = computeBfsDistances(
          aStarted.grid,
          a.salvagers.map((s) => ({ x: s.x, y: s.y })),
        );
        expect(aBfs.get(`${a.boss!.x},${a.boss!.y}`)).toBeGreaterThanOrEqual(
          profile.minSpawnDistance,
        );
        const aAp = computeMissionOptimalAp(a);
        expect(aAp.reachable).toBe(true);
        expect(aAp.ratio).toBeLessThanOrEqual(PA_OPT_MAX_RATIO);

        // 2. SECURE
        const sRes = generateSegmentMap({ seed, level, winType: 'SECURE' });
        expect(sRes.fallback, `SECURE level=${level} seed=${seed}`).toBe(false);
        const s = sRes.mission;
        const sStarted = startMission(
          createInitialState(0, s),
          0,
          true,
          { rng: () => 0.5 },
          s,
        ).state;
        const eps = sStarted.entryPoints;
        expect(eps.length).toBeGreaterThanOrEqual(3);
        expect(eps.length).toBeLessThanOrEqual(5);
        expect(s.winTarget).toBeGreaterThanOrEqual(1);
        expect(s.winTarget).toBeLessThanOrEqual(eps.length);

        const sBfs = computeBfsDistances(
          sStarted.grid,
          s.salvagers.map((m) => ({ x: m.x, y: m.y })),
        );
        for (const ep of eps) {
          expect(sBfs.get(`${ep.x},${ep.y}`)).toBeGreaterThanOrEqual(profile.minSpawnDistance);
        }

        let minPairMan = Infinity;
        let maxPairMan = 0;
        for (let i = 0; i < eps.length; i++) {
          const epBfs = computeBfsDistances(sStarted.grid, [eps[i]]);
          for (let j = i + 1; j < eps.length; j++) {
            const man = Math.abs(eps[i].x - eps[j].x) + Math.abs(eps[i].y - eps[j].y);
            if (man < minPairMan) minPairMan = man;
            if (man > maxPairMan) maxPairMan = man;
            expect(epBfs.get(`${eps[j].x},${eps[j].y}`)).toBeGreaterThanOrEqual(5);
          }
        }
        expect(minPairMan).toBeGreaterThanOrEqual(3);
        expect(maxPairMan).toBeGreaterThanOrEqual(6);

        const sAp = computeMissionOptimalAp(s);
        expect(sAp.reachable).toBe(true);
        expect(sAp.ratio).toBeLessThanOrEqual(PA_OPT_MAX_RATIO);
      }
    }
  }, 120_000);
});
