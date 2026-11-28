import { describe, expect, it } from 'vitest';
import {
  HUD_COMPACT_MAX_WIDTH,
  HUD_MEDIUM_MAX_WIDTH,
  getHudLayoutConfig,
  resolveHudLayoutMode,
} from '../hudLayout';

describe('hudLayout: responsive mode thresholds and configuration coherence', () => {
  it('resolves exact boundaries 639/640 and 1023/1024 across compact, medium, and wide modes', () => {
    expect(HUD_COMPACT_MAX_WIDTH).toBe(639);
    expect(HUD_MEDIUM_MAX_WIDTH).toBe(1023);

    expect(resolveHudLayoutMode(390)).toBe('compact');
    expect(resolveHudLayoutMode(639)).toBe('compact');

    expect(resolveHudLayoutMode(640)).toBe('medium');
    expect(resolveHudLayoutMode(700)).toBe('medium');
    expect(resolveHudLayoutMode(780)).toBe('medium');
    expect(resolveHudLayoutMode(900)).toBe('medium');
    expect(resolveHudLayoutMode(1023)).toBe('medium');

    expect(resolveHudLayoutMode(1024)).toBe('wide');
    expect(resolveHudLayoutMode(1100)).toBe('wide');
    expect(resolveHudLayoutMode(1280)).toBe('wide');
  });

  it('falls back safely to compact mode for non-finite or non-positive widths', () => {
    expect(resolveHudLayoutMode(0)).toBe('compact');
    expect(resolveHudLayoutMode(-100)).toBe('compact');
    expect(resolveHudLayoutMode(Number.NaN)).toBe('compact');
    expect(resolveHudLayoutMode(Number.POSITIVE_INFINITY)).toBe('compact');
  });

  it('returns coherent layout capabilities for each tier without contradicting sidebar breakpoints', () => {
    const compact = getHudLayoutConfig('compact');
    expect(compact).toEqual({
      mode: 'compact',
      phaseLabelStyle: 'short',
      showMissionTitle: false,
      showInlineAiSpeed: false,
      showLogButton: true,
      showInlineSecondaryTools: false,
      forceTwoRows: true,
    });

    const medium = getHudLayoutConfig('medium');
    expect(medium).toEqual({
      mode: 'medium',
      phaseLabelStyle: 'full',
      showMissionTitle: false,
      showInlineAiSpeed: true,
      showLogButton: true,
      showInlineSecondaryTools: false,
      forceTwoRows: false,
    });

    const wide = getHudLayoutConfig('wide');
    expect(wide).toEqual({
      mode: 'wide',
      phaseLabelStyle: 'full',
      showMissionTitle: true,
      showInlineAiSpeed: true,
      showLogButton: false,
      showInlineSecondaryTools: true,
      forceTwoRows: false,
    });
  });
});
