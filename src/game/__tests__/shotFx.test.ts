import { describe, expect, it, vi } from 'vitest';
import { EQUIPMENT_LIST } from '../catalog';
import { buildSalvagerTemplate } from '../missions';
import { SHOT_FX_PROFILES, resolveShotFx, shotDurationMs, toShotFxSpec } from '../shotFx';
import { drawEffects } from '../../render/effects';
import type { VisualEffect } from '../types';

const slot = { id: 'm1', code: 'L', name: 'Test' };

function mockCtx() {
  const gradient = { addColorStop: vi.fn() };
  const fns = ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'arc', 'fill', 'stroke', 'setLineDash'];
  const ctx: Record<string, unknown> = {
    createLinearGradient: vi.fn(() => gradient),
    createRadialGradient: vi.fn(() => gradient),
  };
  for (const f of fns) ctx[f] = vi.fn();
  return ctx as unknown as CanvasRenderingContext2D;
}

describe('profils de tir (apparence indépendante de la touche)', () => {
  it("donne un profil à chaque arme de tir du catalogue", () => {
    const ranged = EQUIPMENT_LIST.filter((e) => e.stats.rangedWeapon);
    expect(ranged.length).toBeGreaterThan(0);
    for (const e of ranged) expect(SHOT_FX_PROFILES[e.id], e.id).toBeDefined();
  });

  it('déduit le profil de la dotation, avec repli par famille d’arme', () => {
    expect(resolveShotFx(buildSalvagerTemplate(slot, 'ROTARY_AUTOCANNON')).id).toBe('rotary_autocannon');
    expect(resolveShotFx(buildSalvagerTemplate(slot, 'TORCH_PURGER')).id).toBe('torch_purger');
    expect(resolveShotFx(buildSalvagerTemplate(slot, 'BREACH_SAW')).id).toBe('heavy_riveter');
    // Ancienne sauvegarde sans dotation
    expect(resolveShotFx({ isTorch: false }).id).toBe('heavy_riveter');
    // Surcharge explicite
    expect(resolveShotFx({ ...buildSalvagerTemplate(slot, 'HEAVY_RIVETER'), shotFx: 'mag_rail' }).id).toBe('mag_rail');
  });

  it('garde des profils cohérents', () => {
    for (const p of Object.values(SHOT_FX_PROFILES)) {
      expect(p.count, p.id).toBeGreaterThanOrEqual(1);
      expect(p.spread, p.id).toBeGreaterThanOrEqual(0);
      expect(p.width, p.id).toBeGreaterThan(0);
      expect(p.color, p.id).toMatch(/^#[0-9a-f]{6}$/i);
      expect(shotDurationMs(p), p.id).toBeLessThan(1200);
    }
  });

  it('dessine chaque type de tir en vol et à l’impact sans erreur', () => {
    for (const p of Object.values(SHOT_FX_PROFILES)) {
      const total = shotDurationMs(p);
      const effect: VisualEffect =
        p.kind === 'FLAME'
          ? { type: 'TORCH_BURST', x1: 2, y1: 2, x2: 8, y2: 2, fx: toShotFxSpec(p), start: 0, expires: total }
          : {
              type: 'LASER',
              x1: 2,
              y1: 2,
              x2: 8,
              y2: 2,
              color: p.color,
              hit: true,
              fx: toShotFxSpec(p),
              start: 0,
              expires: total,
              burst: Array.from({ length: p.count }, (_, i) => ({
                ex: 8.5,
                ey: 2.5,
                delay: (i * p.cadenceMs) / total,
                hitWall: false,
                hitTarget: true,
              })),
            };
      for (const t of [0.05, 0.3, 0.6, 0.95]) {
        const ctx = mockCtx();
        drawEffects(ctx, [effect], 32, t * total);
        const spy = ctx as unknown as Record<'stroke' | 'fill', ReturnType<typeof vi.fn>>;
        expect(spy.stroke.mock.calls.length + spy.fill.mock.calls.length, `${p.id}@${t}`).toBeGreaterThan(0);
      }
    }
  });
});
