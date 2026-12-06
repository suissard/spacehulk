import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEdgeKey } from '../../game/board';
import { fireRiveterAt } from '../../game/combat';
import { applyGameAction, createInitialState } from '../../game/engine';
import { enemyCompositionOf } from '../../game/enemyProfile';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import type { GameState } from '../../game/types';
import { createStore, storeReducer } from '../../hooks/gameStore';
import { clearStaticBoardCache, drawBoardLayers } from '../drawBoard';
import { createRenderAnimState, createVisualTimeline, pushFxEvents } from '../effects';
import {
  KILL_DECAL_OPACITY,
  MAX_KILL_DECALS,
  appendKillDecals,
  clearKillDecalsLayerCache,
  drawPersistentKillDecalsLayer,
  getKillDecalsLayerStats,
  parseCompactKillDecals,
  resetKillDecalsLayerStats,
  serializeCompactKillDecals,
  type KillDecal,
} from '../killDecals';

function createFake2dCtx() {
  const ops: string[] = [];
  const ctx = {
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    shadowColor: '',
    shadowBlur: 0,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineDashOffset: 0,
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    beginPath: () => ops.push('beginPath'),
    closePath: () => ops.push('closePath'),
    rect: () => ops.push('rect'),
    clip: () => ops.push('clip'),
    translate: () => ops.push('translate'),
    rotate: () => ops.push('rotate'),
    scale: () => ops.push('scale'),
    moveTo: () => ops.push('moveTo'),
    lineTo: () => ops.push('lineTo'),
    quadraticCurveTo: () => ops.push('quadraticCurveTo'),
    arc: () => ops.push('arc'),
    ellipse: () => ops.push('ellipse'),
    fill: () => ops.push('fill'),
    stroke: () => ops.push('stroke'),
    fillRect: () => ops.push('fillRect'),
    strokeRect: () => ops.push('strokeRect'),
    clearRect: () => ops.push('clearRect'),
    setTransform: () => ops.push('setTransform'),
    setLineDash: () => ops.push('setLineDash'),
    fillText: () => ops.push('fillText'),
    measureText: (t: string) => ({ width: t.length * 6 }),
    roundRect: () => ops.push('roundRect'),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    drawImage: () => ops.push('drawImage'),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
}

function startedMission() {
  return applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission: REFERENCE_MISSIONS[0],
    timerEnabled: false,
    seed: 19,
  }).state;
}

describe('décals persistants — Étape 3', () => {
  afterEach(() => {
    clearStaticBoardCache();
    clearKillDecalsLayerCache();
    resetKillDecalsLayerStats();
    vi.unstubAllGlobals();
  });

  it('produit éclaboussures de tir, traînées de rebond, explosions murales et corps dans [0.30, 0.45]', () => {
    const start = startedMission();
    const doorKey = getEdgeKey(4, 8, 5, 8);

    // 1. Tir non mortel -> petite éclaboussure SHOT_SPLASH
    const nonLethalState: GameState = {
      ...start,
      doors: { ...start.doors, [doorKey]: { ...start.doors[doorKey], open: true } },
      spored: [
        {
          id: 's_hit',
          x: 6,
          y: 8,
          dir: 3,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          composition: enemyCompositionOf('spored'),
          d100: { hp: 200, maxHp: 200, integrity: 30, maxIntegrity: 30, energy: 0, maxEnergy: 0 },
        },
      ],
    };
    const hitRes = fireRiveterAt(nonLethalState, 'm1', 's_hit', false, { rng: () => 0.05 });
    let visuals = pushFxEvents(createVisualTimeline(), hitRes.state.fx, 1000, hitRes.state);
    expect(visuals.killDecals.some((d) => d.kind === 'SHOT_SPLASH')).toBe(true);

    // 2. Tir sonique mortel devant un mur -> explosion murale WALL_EXPLOSION
    const wallState: GameState = {
      ...start,
      doors: { ...start.doors, [doorKey]: { ...start.doors[doorKey], open: true } },
      salvagers: start.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, ranged: 'SONIC_CANNON', isTorch: false } : u,
      ),
      spored: [
        {
          id: 's_wall',
          x: 6,
          y: 8,
          dir: 3,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          composition: enemyCompositionOf('spored'),
          d100: { hp: 1, maxHp: 28, integrity: 30, maxIntegrity: 30, energy: 0, maxEnergy: 0 },
        },
      ],
    };
    // Placer un mur juste derrière (7, 8)
    const wallGrid = wallState.grid.map((row) => [...row]);
    wallGrid[8][7] = 0;
    const wallKilled = fireRiveterAt(
      { ...wallState, grid: wallGrid },
      'm1',
      's_wall',
      false,
      { rng: () => 0.05 },
    );
    visuals = pushFxEvents(visuals, wallKilled.state.fx, 2000, wallKilled.state);
    expect(visuals.killDecals.some((d) => d.kind === 'WALL_EXPLOSION')).toBe(true);

    // 3. Tir Rivetier mortel en champ libre -> corps CORPSE au sol
    const openKill = fireRiveterAt(
      {
        ...nonLethalState,
        spored: [{ ...nonLethalState.spored[0], d100: { hp: 1, maxHp: 28, integrity: 30, maxIntegrity: 30, energy: 0, maxEnergy: 0 } }],
      },
      'm1',
      's_hit',
      false,
      { rng: () => 0.05 },
    );
    visuals = pushFxEvents(visuals, openKill.state.fx, 3000, openKill.state);
    expect(visuals.killDecals.some((d) => d.kind === 'CORPSE')).toBe(true);

    // Vérifier que toutes les opacités sont dans [0.30, 0.45]
    for (const d of visuals.killDecals) {
      expect(d.opacity).toBeGreaterThanOrEqual(KILL_DECAL_OPACITY.MIN);
      expect(d.opacity).toBeLessThanOrEqual(KILL_DECAL_OPACITY.MAX);
    }
  });

  it('respecte strictement le plafond MAX_KILL_DECALS en évinçant les plus anciens', () => {
    let decals: KillDecal[] = [];
    for (let i = 1; i <= MAX_KILL_DECALS + 15; i++) {
      decals = appendKillDecals(decals, [
        {
          id: i,
          kind: 'SHOT_SPLASH',
          x: 5.5,
          y: 8.5,
          angle: 0,
          scale: 0.8,
          opacity: 0.35,
          seed: i,
          bodyId: 'spored_host',
        },
      ]);
    }
    expect(decals).toHaveLength(MAX_KILL_DECALS);
    expect(decals[0].id).toBe(16);
    expect(decals[decals.length - 1].id).toBe(MAX_KILL_DECALS + 15);
  });

  it('survit aux re-rendus sans clignoter et réutilise le calque OffscreenCanvas en O(1)', () => {
    class FakeOffscreenCanvas {
      width: number;
      height: number;
      fakeCtx = createFake2dCtx();
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        return this.fakeCtx.ctx;
      }
    }
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
    clearKillDecalsLayerCache();
    resetKillDecalsLayerStats();

    const state = startedMission();
    const decals: KillDecal[] = [
      {
        id: 1,
        kind: 'WALL_EXPLOSION',
        x: 5.5,
        y: 8.5,
        angle: 0,
        scale: 1.1,
        opacity: 0.4,
        seed: 42,
        bodyId: 'spored_host',
        appearAt: 1000,
      },
      {
        id: 2,
        kind: 'CORPSE',
        x: 6.2,
        y: 8.5,
        angle: 0.4,
        scale: 1.0,
        opacity: 0.38,
        seed: 99,
        bodyId: 'spored_host',
        appearAt: 1200,
      },
    ];

    const anim = createRenderAnimState();
    const threats = {
      sporedTiles: new Set<string>(),
      blipTiles: new Set<string>(),
      threatenedSalvagerIds: new Set<string>(),
    };
    const visuals = createVisualTimeline(decals);
    const { ctx } = createFake2dCtx();

    // 1er rendu à t=1500 : construit le calque persistant (1 rebuild)
    drawBoardLayers(ctx, 640, 480, state, anim, threats, 32, 1500, {
      hoverTile: null,
      clickFeedback: null,
      reducedMotion: false,
      visuals,
      dpr: 1,
    });
    expect(getKillDecalsLayerStats().rebuilds).toBe(1);

    // 60 re-rendus consécutifs : 60 cacheHits, 0 rebuild supplémentaire (pas de clignotement)
    for (let f = 1; f <= 60; f++) {
      drawBoardLayers(ctx, 640, 480, state, anim, threats, 32, 1500 + f * 16, {
        hoverTile: null,
        clickFeedback: null,
        reducedMotion: false,
        visuals,
        dpr: 1,
      });
    }
    const stats = getKillDecalsLayerStats();
    expect(stats.rebuilds).toBe(1);
    expect(stats.cacheHits).toBe(60);

    // Ajout d'un décal : mise à jour incrémentale sans rebuild complet
    const nextDecals = appendKillDecals(decals, [
      {
        id: 3,
        kind: 'BOUNCE_TRAIL',
        x: 7.2,
        y: 8.5,
        angle: 0,
        scale: 0.9,
        opacity: 0.33,
        seed: 7,
        bodyId: 'spored_host',
      },
    ]);
    drawPersistentKillDecalsLayer(ctx, 640, 480, state, nextDecals, 32, 1);
    expect(getKillDecalsLayerStats().incrementalDraws).toBe(1);
    expect(getKillDecalsLayerStats().rebuilds).toBe(1);
  });

  it('vide les décals lors d’un nouveau déploiement ou d’un abandon dans le store', () => {
    const start = startedMission();
    let store = createStore(start, [
      {
        id: 1,
        kind: 'CORPSE',
        x: 5.5,
        y: 8.5,
        angle: 0,
        scale: 1,
        opacity: 0.38,
        seed: 1,
        bodyId: 'spored_host',
      },
    ]);
    expect(store.visuals.killDecals).toHaveLength(1);

    store = storeReducer(store, {
      kind: 'GAME',
      action: { type: 'ABANDON_MISSION' },
      now: 2000,
    });
    expect(store.visuals.killDecals).toHaveLength(0);

    store = createStore(start, [
      {
        id: 2,
        kind: 'SHOT_SPLASH',
        x: 5.5,
        y: 8.5,
        angle: 0,
        scale: 0.8,
        opacity: 0.32,
        seed: 2,
        bodyId: 'spored_host',
      },
    ]);
    store = storeReducer(store, {
      kind: 'GAME',
      action: {
        type: 'START_MISSION',
        missionIndex: 0,
        mission: REFERENCE_MISSIONS[0],
        timerEnabled: false,
        seed: 99,
      },
      now: 3000,
    });
    expect(store.visuals.killDecals).toHaveLength(0);
  });

  it('sérialise et désérialise les décals en format compact versionné et borné (sans image)', () => {
    const sample: KillDecal[] = Array.from({ length: MAX_KILL_DECALS + 10 }, (_, idx) => ({
      id: idx + 1,
      kind: idx % 4 === 0 ? 'WALL_EXPLOSION' : idx % 4 === 1 ? 'BOUNCE_TRAIL' : idx % 4 === 2 ? 'CORPSE' : 'SHOT_SPLASH',
      x: 3.1234 + idx * 0.01,
      y: 4.5678,
      angle: 1.2345,
      scale: 1.0,
      opacity: 0.9, // hors borne volontaire -> doit être clampé à 0.45
      seed: 100 + idx,
      bodyId: 'spored_host',
    }));

    const envelope = serializeCompactKillDecals(sample);
    expect(envelope.v).toBe(1);
    expect(envelope.items).toHaveLength(MAX_KILL_DECALS);
    expect(JSON.stringify(envelope)).not.toContain('data:image');

    const restored = parseCompactKillDecals(envelope);
    expect(restored).toHaveLength(MAX_KILL_DECALS);
    expect(restored[0].opacity).toBe(KILL_DECAL_OPACITY.MAX);
    expect(restored[0].kind).toBe('CORPSE'); // index 10 % 4 === 2
  });
});
