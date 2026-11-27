import { SQUAD_TEMPLATES } from '../game/missions';
import {
  createDefaultPalette,
  DEFAULT_BLOOD_ANGELS_PALETTE,
  hashPalette,
  isDefaultPalette,
  mergePaletteWithDefaults,
  type PaintPalette,
} from './palette';

export const PAINT_STORAGE_KEY = 'spacehulk.paint.v1';
export const PAINT_SCHEMA_VERSION = 1 as const;
export const MAX_TERMINATOR_NAME_LENGTH = 24;

export interface TerminatorPaintConfig {
  name: string;
  palette: PaintPalette;
}

export interface SquadPaintConfig {
  version: typeof PAINT_SCHEMA_VERSION;
  terminators: Record<string, TerminatorPaintConfig>;
}

const DEFAULT_NAMES_BY_CODE: Readonly<Record<string, string>> = Object.freeze(
  SQUAD_TEMPLATES.reduce(
    (acc, tpl) => {
      acc[tpl.code] = tpl.name;
      return acc;
    },
    {} as Record<string, string>,
  ),
);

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

export function getDefaultTerminatorName(code: string): string {
  return DEFAULT_NAMES_BY_CODE[code] ?? 'Terminator';
}

export function createDefaultSquadPaintConfig(): SquadPaintConfig {
  const terminators: Record<string, TerminatorPaintConfig> = {};
  for (const tpl of SQUAD_TEMPLATES) {
    terminators[tpl.code] = {
      name: tpl.name,
      palette: createDefaultPalette(),
    };
  }
  return {
    version: PAINT_SCHEMA_VERSION,
    terminators,
  };
}

export function cloneSquadPaintConfig(config: SquadPaintConfig): SquadPaintConfig {
  const terminators: Record<string, TerminatorPaintConfig> = {};
  for (const tpl of SQUAD_TEMPLATES) {
    const entry = config.terminators[tpl.code];
    terminators[tpl.code] = {
      name: sanitizeTerminatorName(entry?.name, tpl.name),
      palette: mergePaletteWithDefaults(entry?.palette),
    };
  }
  return {
    version: PAINT_SCHEMA_VERSION,
    terminators,
  };
}

export function getTerminatorConfig(
  config: SquadPaintConfig,
  code: string,
): TerminatorPaintConfig {
  const existing = config.terminators[code];
  if (existing) return existing;
  return {
    name: getDefaultTerminatorName(code),
    palette: { ...DEFAULT_BLOOD_ANGELS_PALETTE },
  };
}

export function getTerminatorNamesByCode(config: SquadPaintConfig): Record<string, string> {
  const out: Record<string, string> = {};
  for (const tpl of SQUAD_TEMPLATES) {
    out[tpl.code] = getTerminatorConfig(config, tpl.code).name;
  }
  return out;
}

/**
 * Calcule une table `code -> paletteHash | null` (null si palette Blood Angels par défaut)
 * en dehors de la boucle de rendu pour éviter toute allocation en rAF.
 */
export function buildTerminatorPaletteHashes(
  config: SquadPaintConfig,
): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const tpl of SQUAD_TEMPLATES) {
    const pal = getTerminatorConfig(config, tpl.code).palette;
    out[tpl.code] = isDefaultPalette(pal) ? null : hashPalette(pal);
  }
  return out;
}

/**
 * Remplace les noms par défaut des Terminators (ex. « Frère Zael », « Sgt. Lorenzo »)
 * dans les textes de briefing ou de règles par les noms personnalisés en cours.
 */
export function formatTextWithTerminatorNames(text: string, config: SquadPaintConfig): string {
  let result = text;
  for (const tpl of SQUAD_TEMPLATES) {
    const customName = getTerminatorConfig(config, tpl.code).name;
    if (customName !== tpl.name && result.includes(tpl.name)) {
      result = result.split(tpl.name).join(customName);
    }
  }
  const sgtName = getTerminatorConfig(config, 'L').name;
  if (sgtName !== 'Sgt. Lorenzo' && result.includes('Sergent Lorenzo')) {
    result = result.split('Sergent Lorenzo').join(sgtName);
  }
  return result;
}

/**
 * Parse et assainit une chaîne JSON de personnalisation versionnée.
 * Tolère l'absence, la corruption JSON, une version inconnue, des palettes
 * partielles ou des valeurs invalides sans jamais lever d'exception.
 */
export function parseSquadPaintConfig(raw: string | null): SquadPaintConfig {
  if (!raw || typeof raw !== 'string') {
    return createDefaultSquadPaintConfig();
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createDefaultSquadPaintConfig();
    }
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== PAINT_SCHEMA_VERSION) {
      return createDefaultSquadPaintConfig();
    }
    if (
      !obj.terminators ||
      typeof obj.terminators !== 'object' ||
      Array.isArray(obj.terminators)
    ) {
      return createDefaultSquadPaintConfig();
    }

    const rawTerminators = obj.terminators as Record<string, unknown>;
    const terminators: Record<string, TerminatorPaintConfig> = {};

    for (const tpl of SQUAD_TEMPLATES) {
      const entry = rawTerminators[tpl.code];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        terminators[tpl.code] = {
          name: tpl.name,
          palette: createDefaultPalette(),
        };
        continue;
      }
      const rec = entry as Record<string, unknown>;
      const rawPalette =
        rec.palette && typeof rec.palette === 'object' && !Array.isArray(rec.palette)
          ? (rec.palette as Record<string, unknown>)
          : null;
      terminators[tpl.code] = {
        name: sanitizeTerminatorName(rec.name, tpl.name),
        palette: mergePaletteWithDefaults(rawPalette),
      };
    }

    return {
      version: PAINT_SCHEMA_VERSION,
      terminators,
    };
  } catch {
    return createDefaultSquadPaintConfig();
  }
}

function getDefaultStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadSquadPaintConfig(
  storage: Pick<Storage, 'getItem'> | null | undefined = getDefaultStorage(),
): SquadPaintConfig {
  if (!storage) return createDefaultSquadPaintConfig();
  try {
    return parseSquadPaintConfig(storage.getItem(PAINT_STORAGE_KEY));
  } catch {
    return createDefaultSquadPaintConfig();
  }
}

export function saveSquadPaintConfig(
  config: SquadPaintConfig,
  storage: Pick<Storage, 'setItem'> | null | undefined = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    const sanitized = cloneSquadPaintConfig(config);
    storage.setItem(PAINT_STORAGE_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    // QuotaExceededError, navigation privée ou stockage indisponible
    return false;
  }
}
