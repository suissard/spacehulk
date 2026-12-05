import { describe, expect, it, vi } from 'vitest';
import { createInitialState, startMission } from '../../game/engine';
import { renderGameCanvas } from '../../render/drawUnits';
import { createRenderAnimState, createVisualTimeline, pushFxEvents } from '../../render/effects';
import {
  CLEAN_MODE_TILE_MIN,
  CLEAN_MODE_VIEWPORT_MAX,
  loadCleanMode,
  loadCombatModel,
  resolveCleanMode,
  saveCleanMode,
  saveCombatModel,
} from '../preferences';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';

function makeMockCtx() {
  const texts: string[] = [];
  const noop = () => {};
  const target: Record<string, unknown> = {
    measureText: (t: string) => ({ width: t.length * 6 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    fillText: (t: string) => {
      texts.push(t);
    },
  };
  const ctx = new Proxy(target, {
    get(obj, prop: string) {
      if (prop in obj) return obj[prop];
      return noop;
    },
    set(obj, prop: string, val: unknown) {
      obj[prop] = val;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts };
}

describe('preferences: clean mode resolution and persistence', () => {
  it('resolves clean mode automatically for small viewports or small tiles, and respects overrides', () => {
    expect(resolveCleanMode('auto', CLEAN_MODE_VIEWPORT_MAX, 36)).toBe(true);
    expect(resolveCleanMode('auto', 375, 32)).toBe(true);
    expect(resolveCleanMode('auto', 1024, CLEAN_MODE_TILE_MIN - 1)).toBe(true);
    expect(resolveCleanMode('auto', 1024, CLEAN_MODE_TILE_MIN)).toBe(false);

    expect(resolveCleanMode('on', 1920, 48)).toBe(true);
    expect(resolveCleanMode('off', 360, 18)).toBe(false);
  });

  it('persists and reloads clean mode preference via localStorage', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    });
    try {
      expect(loadCleanMode()).toBe('auto');
      saveCleanMode('on');
      expect(loadCleanMode()).toBe('on');
      saveCleanMode('off');
      expect(loadCleanMode()).toBe('off');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('defaults combatModel to d100, persists d6, and falls back to d100 on invalid values', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    });
    try {
      expect(loadCombatModel()).toBe('d100');
      saveCombatModel('d6');
      expect(loadCombatModel()).toBe('d6');
      store.set('terranullius_combat_model_v1', 'invalid');
      expect(loadCombatModel()).toBe('d100');
      saveCombatModel('d100');
      expect(loadCombatModel()).toBe('d100');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('omits unit initials, AP cost numbers and secondary floating TEXT in cleanMode while keeping normal desktop rendering', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: () => 0.5,
    }).state;
    const now = 1000;
    const visuals = pushFxEvents(
      createVisualTimeline(),
      [
        {
          kind: 'EFFECT',
          effect: { type: 'TEXT', x: 4, y: 8, text: 'RATÉ', color: '#fff' },
          durationMs: 900,
        },
      ],
      now,
    );
    const anim = createRenderAnimState();

    const fullMock = makeMockCtx();
    renderGameCanvas(fullMock.ctx, 800, 600, base, anim, 36, now, {
      hoverTile: null,
      clickFeedback: null,
      reducedMotion: true,
      cleanMode: false,
      visuals,
    });
    expect(fullMock.texts).toContain('L');
    expect(fullMock.texts).toContain('RATÉ');

    const cleanMock = makeMockCtx();
    renderGameCanvas(cleanMock.ctx, 800, 600, base, anim, 36, now, {
      hoverTile: null,
      clickFeedback: null,
      reducedMotion: true,
      cleanMode: true,
      visuals,
    });
    expect(cleanMock.texts).not.toContain('L');
    expect(cleanMock.texts).not.toContain('RATÉ');
    expect(cleanMock.texts).not.toContain('1');
  });
});
