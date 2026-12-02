import { MAX_SALVAGER_NAME_LENGTH, sanitizeSalvagerName } from '../domain/naming';
import { SQUAD_TEMPLATES } from '../game/missions';
import {
  createDefaultPalette,
  DEFAULT_SALVAGE_PALETTE,
  hashPalette,
  isDefaultPalette,
  mergePaletteWithDefaults,
  type PaintPalette,
} from './palette';

export { MAX_SALVAGER_NAME_LENGTH, sanitizeSalvagerName };
export const PAINT_STORAGE_KEY = 'terranullius.paint.v1';
export const PAINT_SCHEMA_VERSION = 1 as const;

export interface SalvagerPaintConfig {
  name: string;
  palette: PaintPalette;
}

export interface SquadPaintConfig {
  version: typeof PAINT_SCHEMA_VERSION;
  salvagers: Record<string, SalvagerPaintConfig>;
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

export function getDefaultSalvagerName(code: string): string {
  return DEFAULT_NAMES_BY_CODE[code] ?? 'Ferrailleur';
}

export function createDefaultSquadPaintConfig(): SquadPaintConfig {
  const salvagers: Record<string, SalvagerPaintConfig> = {};
  for (const tpl of SQUAD_TEMPLATES) {
    salvagers[tpl.code] = {
      name: tpl.name,
      palette: createDefaultPalette(),
    };
  }
  return {
    version: PAINT_SCHEMA_VERSION,
    salvagers,
  };
}

export function cloneSquadPaintConfig(config: SquadPaintConfig): SquadPaintConfig {
  const salvagers: Record<string, SalvagerPaintConfig> = {};
  for (const tpl of SQUAD_TEMPLATES) {
    const entry = config.salvagers[tpl.code];
    salvagers[tpl.code] = {
      name: sanitizeSalvagerName(entry?.name, tpl.name),
      palette: mergePaletteWithDefaults(entry?.palette),
    };
  }
  return {
    version: PAINT_SCHEMA_VERSION,
    salvagers,
  };
}

export function getSalvagerConfig(
  config: SquadPaintConfig,
  code: string,
): SalvagerPaintConfig {
  const existing = config.salvagers[code];
  if (existing) return existing;
  return {
    name: getDefaultSalvagerName(code),
    palette: { ...DEFAULT_SALVAGE_PALETTE },
  };
}

export function getSalvagerNamesByCode(config: SquadPaintConfig): Record<string, string> {
  const out: Record<string, string> = {};
  for (const tpl of SQUAD_TEMPLATES) {
    out[tpl.code] = getSalvagerConfig(config, tpl.code).name;
  }
  return out;
}

/**
 * Calcule une table `code -> paletteHash | null` (null si palette Fer-Rouille par défaut)
 * en dehors de la boucle de rendu pour éviter toute allocation en rAF.
 */
export function buildSalvagerPaletteHashes(
  config: SquadPaintConfig,
): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const tpl of SQUAD_TEMPLATES) {
    const pal = getSalvagerConfig(config, tpl.code).palette;
    out[tpl.code] = isDefaultPalette(pal) ? null : hashPalette(pal);
  }
  return out;
}

/**
 * Remplace les noms par défaut des Ferrailleurs (ex. « Zora », « Chef Lask »)
 * dans les textes de briefing ou de règles par les noms personnalisés en cours.
 */
export function formatTextWithSalvagerNames(text: string, config: SquadPaintConfig): string {
  let result = text;
  for (const tpl of SQUAD_TEMPLATES) {
    const customName = getSalvagerConfig(config, tpl.code).name;
    if (customName !== tpl.name && result.includes(tpl.name)) {
      result = result.split(tpl.name).join(customName);
    }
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
    const rawMap =
      obj.salvagers && typeof obj.salvagers === 'object' && !Array.isArray(obj.salvagers)
        ? (obj.salvagers as Record<string, unknown>)
        : null;
    if (!rawMap) {
      return createDefaultSquadPaintConfig();
    }

    const salvagers: Record<string, SalvagerPaintConfig> = {};

    for (const tpl of SQUAD_TEMPLATES) {
      const entry = rawMap[tpl.code];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        salvagers[tpl.code] = {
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
      salvagers[tpl.code] = {
        name: sanitizeSalvagerName(rec.name, tpl.name),
        palette: mergePaletteWithDefaults(rawPalette),
      };
    }

    return {
      version: PAINT_SCHEMA_VERSION,
      salvagers,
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
