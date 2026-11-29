import { describe, expect, it } from 'vitest';
import {
  CURRENCY_GLYPH,
  computeReservedChWidth,
  formatCurrencyAmount,
  formatTabularCounter,
  getFixedApPipCount,
  truncateLabel,
} from '../../utils/layoutStability';

describe('layout stability formatting & width reservation helpers', () => {
  it('formats tabular counters and currency amounts consistently across 9 -> 10 transitions', () => {
    expect(formatTabularCounter(0)).toBe('0');
    expect(formatTabularCounter(9)).toBe('9');
    expect(formatTabularCounter(10)).toBe('10');
    expect(formatTabularCounter(9, 12)).toBe('9/12');
    expect(formatTabularCounter(10, 12)).toBe('10/12');
    expect(formatTabularCounter(-5, Number.NaN)).toBe('0/0');

    expect(formatCurrencyAmount(0)).toBe(`0\u00A0${CURRENCY_GLYPH}`);
    expect(formatCurrencyAmount(9)).toBe(`9\u00A0${CURRENCY_GLYPH}`);
    expect(formatCurrencyAmount(10)).toBe(`10\u00A0${CURRENCY_GLYPH}`);
    expect(formatCurrencyAmount(999)).toBe(`999\u00A0${CURRENCY_GLYPH}`);
  });

  it('reserves identical fixed ch width for counter ranges such as 9 -> 10 or 1/12 -> 10/12', () => {
    const singleDigitWidth = computeReservedChWidth('99');
    const ratioWidth = computeReservedChWidth('99/99');

    expect(singleDigitWidth).toBe('3ch');
    expect(ratioWidth).toBe('6ch');
    expect(computeReservedChWidth('10')).toBe(singleDigitWidth);
    expect(computeReservedChWidth('12/12')).toBe(ratioWidth);
  });

  it('truncates long names with ellipsis while preserving full label for tooltips/aria', () => {
    const short = truncateLabel('Sgt. Lorenzo', 20);
    expect(short).toEqual({
      display: 'Sgt. Lorenzo',
      truncated: false,
      full: 'Sgt. Lorenzo',
    });

    const longName = 'Frère Maximus Aurelius Victorius';
    const truncated = truncateLabel(longName, 16);
    expect(truncated.truncated).toBe(true);
    expect(truncated.full).toBe(longName);
    expect(truncated.display.endsWith('…')).toBe(true);
    expect(truncated.display.length).toBeLessThanOrEqual(16);
  });

  it('keeps AP pip slot count constant even when CP boosts AP beyond 4', () => {
    for (let ap = 0; ap <= 10; ap++) {
      const pips = getFixedApPipCount(ap, 4);
      expect(pips.total).toBe(4);
      expect(pips.filled).toBe(Math.min(4, ap));
      expect(pips.overflow).toBe(Math.max(0, ap - 4));
    }
  });
});
