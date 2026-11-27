import { describe, expect, it } from 'vitest';
import { computeAmbientParams } from '../ambientTension';

describe('8-bit horror ambient music tension scaling', () => {
  it('transitions smoothly across all 3 audible tiers (CALM -> TENSION -> ASSAULT)', () => {
    const calm = computeAmbientParams(0, false);
    const tensionLow = computeAmbientParams(1, false);
    const tensionHigh = computeAmbientParams(3, false);
    const assaultLow = computeAmbientParams(4, false);
    const assaultHigh = computeAmbientParams(8, false);

    expect(calm.tier).toBe('CALM');
    expect(calm.arpActive).toBe(false);
    expect(calm.pulseActive).toBe(false);

    expect(tensionLow.tier).toBe('TENSION');
    expect(tensionHigh.tier).toBe('TENSION');
    expect(tensionLow.arpActive).toBe(true);
    expect(tensionLow.pulseActive).toBe(false);

    expect(assaultLow.tier).toBe('ASSAULT');
    expect(assaultHigh.tier).toBe('ASSAULT');
    expect(assaultLow.arpActive).toBe(true);
    expect(assaultLow.pulseActive).toBe(true);

    // Progression monotone du tempo, de la coupure du filtre et de l'intensité
    expect(calm.bpm).toBeLessThan(tensionLow.bpm);
    expect(tensionLow.bpm).toBeLessThan(tensionHigh.bpm);
    expect(tensionHigh.bpm).toBeLessThan(assaultLow.bpm);
    expect(assaultLow.bpm).toBeLessThan(assaultHigh.bpm);

    expect(calm.filterCutoffHz).toBeLessThan(tensionLow.filterCutoffHz);
    expect(tensionLow.filterCutoffHz).toBeLessThan(assaultLow.filterCutoffHz);
    expect(assaultHigh.intensity).toBe(1);
  });

  it('softens tempo, filter and disables assault pulse when prefers-reduced-motion is active', () => {
    const normalAssault = computeAmbientParams(6, false);
    const reducedAssault = computeAmbientParams(6, true);

    expect(reducedAssault.bpm).toBeLessThanOrEqual(76);
    expect(reducedAssault.filterCutoffHz).toBeLessThanOrEqual(620);
    expect(reducedAssault.pulseActive).toBe(false);
    expect(reducedAssault.bassGainDb).toBeLessThan(normalAssault.bassGainDb);
  });
});
