import { describe, expect, it, vi } from 'vitest';
import { celebratePurchase, flyCoins, haptic, retrigger, sparkBurst } from '../juice';
import { easeOutCubic } from '../../hooks/useCountUp';
import { streakLabel } from '../killStreak';
import { drawKillBurst } from '../../render/effects';

describe('juice : effets sans Web Animations API (dégradation silencieuse)', () => {
  it('ne lève jamais, même sans DOM ni cible', async () => {
    await expect(flyCoins(null, null)).resolves.toBeUndefined();
    expect(() => sparkBurst(null)).not.toThrow();
    expect(() => celebratePurchase(null)).not.toThrow();
    expect(() => haptic()).not.toThrow();
    expect(() => retrigger(null, 'x')).not.toThrow();
  });
});

describe('easeOutCubic', () => {
  it('borne et monotone', () => {
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(2)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });
});

describe('séries d’éliminations', () => {
  it('récompense les éliminations simultanées puis les séries du tour', () => {
    expect(streakLabel(1, 1)).toBeNull();
    expect(streakLabel(1, 2)).toBeNull();
    expect(streakLabel(2, 2)).toBe('DOUBLE ÉLIMINATION !');
    expect(streakLabel(3, 3)).toBe('TRIPLE ÉLIMINATION !');
    expect(streakLabel(5, 5)).toBe('CARNAGE !');
    expect(streakLabel(1, 3)).toBe('SÉRIE ×3 !');
  });
});

describe('drawKillBurst', () => {
  it('dessine onde de choc et gouttes, état du contexte restauré', () => {
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    drawKillBurst(ctx, 2, 3, '#a3e635', 0.1, 32);
    expect(ctx.save).toHaveBeenCalledTimes(1);
    expect(ctx.restore).toHaveBeenCalledTimes(1);
    expect((ctx.arc as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThanOrEqual(11);
  });
});
