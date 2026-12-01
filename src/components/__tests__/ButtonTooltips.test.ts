import { describe, expect, it } from 'vitest';
import { computeTooltipPosition } from '../../utils/uxHelpers';
import { TOOLTIP_TARGET_SELECTOR } from '../ButtonTooltips';

describe('ButtonTooltips positioning', () => {
  it('targets buttons, links and role=button elements with data-tooltip (M11)', () => {
    expect(TOOLTIP_TARGET_SELECTOR).toContain('button[data-tooltip]');
    expect(TOOLTIP_TARGET_SELECTOR).toContain('a[data-tooltip]');
    expect(TOOLTIP_TARGET_SELECTOR).toContain('[role="button"][data-tooltip]');
  });

  it('places tooltip below a top HUD button and clamps horizontally within viewport edges', () => {
    const leftEdge = computeTooltipPosition(
      { left: 4, right: 48, top: 8, bottom: 52, width: 44 },
      1280,
      720,
    );
    expect(leftEdge.placement).toBe('below');
    expect(leftEdge.top).toBe(60);
    expect(leftEdge.left).toBe(128);

    const rightEdge = computeTooltipPosition(
      { left: 1230, right: 1274, top: 8, bottom: 52, width: 44 },
      1280,
      720,
    );
    expect(rightEdge.placement).toBe('below');
    expect(rightEdge.left).toBe(1152);
  });

  it('places tooltip above sidebar or bottom buttons', () => {
    const bottomBtn = computeTooltipPosition(
      { left: 900, right: 980, top: 620, bottom: 668, width: 80 },
      1280,
      720,
    );
    expect(bottomBtn.placement).toBe('above');
    expect(bottomBtn.top).toBe(612);
    expect(bottomBtn.left).toBe(940);
  });
});
