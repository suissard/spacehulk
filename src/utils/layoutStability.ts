export const CURRENCY_GLYPH = '¤';

/**
 * Formate un compteur numérique (ou un ratio `valeur/max`) de manière déterministe
 * pour un rendu tabulaire stable sans décalage de largeur.
 */
export function formatTabularCounter(value: number, max?: number): string {
  const safeVal = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  if (max === undefined) {
    return String(safeVal);
  }
  const safeMax = Number.isFinite(max) ? Math.max(0, Math.floor(max)) : 0;
  return `${safeVal}/${safeMax}`;
}

/**
 * Formate un solde ou un prix en Crédits de Salvage avec espace insécable.
 */
export function formatCurrencyAmount(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  return `${safe}\u00A0${CURRENCY_GLYPH}`;
}

export interface TruncatedLabelResult {
  display: string;
  truncated: boolean;
  full: string;
}

/**
 * Tronque un libellé trop long avec ellipse `…` en conservant le texte complet pour `title`/`aria-label`.
 */
export function truncateLabel(text: string, maxChars: number): TruncatedLabelResult {
  const normalized = text.trim();
  const limit = Math.max(2, Math.floor(maxChars));
  if (normalized.length <= limit) {
    return { display: normalized, truncated: false, full: normalized };
  }
  return {
    display: `${normalized.slice(0, limit - 1).trimEnd()}…`,
    truncated: true,
    full: normalized,
  };
}

/**
 * Calcule une largeur CSS en `ch` suffisante pour contenir `maxSample` (ex. `99/99` → `6ch`)
 * afin que les passages de 9 → 10 ne déplacent aucun conteneur voisin.
 */
export function computeReservedChWidth(maxSample: string): string {
  const len = Math.max(1, maxSample.length);
  return `${len + 1}ch`;
}

export interface FixedApPips {
  filled: number;
  total: number;
  overflow: number;
}

/**
 * Retourne un nombre fixe de pastilles visuelles de PA (par défaut 4) quel que soit
 * le nombre de PA bonus issus des PC, évitant tout élargissement de la pilule PA.
 */
export function getFixedApPipCount(ap: number, totalSlots = 4): FixedApPips {
  const safeTotal = Math.max(1, Math.floor(totalSlots));
  const safeAp = Number.isFinite(ap) ? Math.max(0, Math.floor(ap)) : 0;
  return {
    filled: Math.min(safeTotal, safeAp),
    total: safeTotal,
    overflow: Math.max(0, safeAp - safeTotal),
  };
}
