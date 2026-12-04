/**
 * Couleurs des graphiques du banc de simulation, validées sur le fond des panneaux (#16191d).
 * Palette catégorielle (ordre fixe, jamais recyclé) pour les variantes ; couleurs d'état
 * réservées aux issues, toujours accompagnées d'un libellé.
 */
export const SERIES_COLORS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#9085e9'];
export const MAX_SERIES = SERIES_COLORS.length;

export const OUTCOME_COLORS = {
  victory: '#0ca30c',
  defeat: '#e66767',
  aborted: '#64748b',
} as const;
