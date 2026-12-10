export type HistogramMetric = 'SALVAGER_HP' | 'TURNS';

export interface HistogramBin {
  readonly index: number;
  readonly from: number;
  readonly to: number;
  readonly label: string;
  readonly count: number;
}

/**
 * Découpe des valeurs brutes en classes contiguës sur `[0, axisMax]` afin que
 * les barres, la moyenne μ et la bande ± σ partagent la même échelle linéaire.
 */
export function buildHistogramBins(
  values: readonly number[],
  axisMax: number,
  targetBins = 10,
): { bins: HistogramBin[]; axisMax: number } {
  const safeMax = Math.max(1, Math.ceil(axisMax));
  const step = Math.max(1, Math.ceil(safeMax / targetBins));
  const binCount = Math.max(1, Math.ceil((safeMax + 1) / step));
  const effectiveMax = binCount * step - 1;

  const counts = Array.from({ length: binCount }, () => 0);
  for (const raw of values) {
    const clamped = Math.max(0, Math.min(effectiveMax, Math.round(raw)));
    const idx = Math.min(binCount - 1, Math.floor(clamped / step));
    counts[idx]++;
  }

  const bins: HistogramBin[] = counts.map((count, index) => {
    const from = index * step;
    const to = Math.min(effectiveMax, (index + 1) * step - 1);
    const label = from === to ? `${from}` : `${from}–${to}`;
    return { index, from, to, label, count };
  });

  return { bins, axisMax: effectiveMax + 1 };
}
