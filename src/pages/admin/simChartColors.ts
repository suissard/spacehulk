/**
 * Couleurs des graphiques du banc de simulation, validées sur le fond des panneaux (#16191d).
 * Palette catégorielle (ordre fixe, jamais recyclé) pour les variantes ; couleurs d'état
 * réservées aux issues, toujours accompagnées d'un libellé.
 */
export const SERIES_COLORS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#9085e9'];
export const MAX_SERIES = SERIES_COLORS.length;

export const OUTCOME_COLORS = {
  victory: '#0ca30c',
  failedExtracted: '#f59e0b',
  defeat: '#e66767',
  aborted: '#64748b',
} as const;

/** Rampe séquentielle (valeurs : taux, moyennes) — sombre près du fond, claire = élevée. */
export const VALUE_RAMP = ['#13233a', '#184f95', '#2a78d6', '#5598e7', '#9ec5f4'];
/** Rampe séquentielle de l'impact (part de variance expliquée). */
export const IMPACT_RAMP = ['#221b10', '#5c3d0a', '#b45309', '#f59e0b', '#fde68a'];
/** Pôles divergents (corrélation) : favorable / défavorable, milieu neutre gris. */
export const DIVERGING = { positive: '#3987e5', negative: '#d95926', neutral: '#64748b' } as const;

const hex = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));

/** Couleur interpolée sur une rampe (t ∈ [0, 1]) et encre lisible par-dessus. */
export function rampColor(ramp: readonly string[], t: number): { fill: string; ink: string } {
  const x = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0)) * (ramp.length - 1);
  const i = Math.min(ramp.length - 2, Math.floor(x));
  const f = x - i;
  const [a, b] = [hex(ramp[i]), hex(ramp[i + 1])];
  const rgb = a.map((v, k) => Math.round(v + (b[k] - v) * f));
  const lum = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  return { fill: `rgb(${rgb.join(',')})`, ink: lum > 0.55 ? '#0b0b0b' : '#f8fafc' };
}
