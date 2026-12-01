/**
 * Module de domaine pur : assainissement des noms de Terminators (sans dépendance DOM/paint).
 */
export const MAX_TERMINATOR_NAME_LENGTH = 24;

// Caractères de contrôle C0/C1 (ASCII 0x00..0x1F, 0x7F..0x9F)
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F]/g;

/**
 * Assainit un nom de Terminator saisi par l'utilisateur :
 * - supprime les caractères de contrôle ;
 * - normalise les espaces et applique trim() ;
 * - borne la longueur à 24 caractères ;
 * - retombe sur `fallbackName` si le résultat est vide.
 */
export function sanitizeTerminatorName(raw: unknown, fallbackName: string): string {
  if (typeof raw !== 'string') return fallbackName;
  const cleaned = raw
    .replace(/[\t\n\r]+/g, ' ')
    .replace(CONTROL_CHARS_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TERMINATOR_NAME_LENGTH)
    .trim();
  return cleaned.length > 0 ? cleaned : fallbackName;
}
