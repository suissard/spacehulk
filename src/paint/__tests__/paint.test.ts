import { describe, expect, it } from 'vitest';
import REAL_TERMINATOR_SVG from '../../../public/sprites/terminator.svg?raw';
import {
  CHAPTER_PRESETS,
  createDefaultPalette,
  DEFAULT_BLOOD_ANGELS_PALETTE,
  hashPalette,
  isDefaultPalette,
  isValidHexColor,
  mergePaletteWithDefaults,
  PAINT_SLOTS,
  type PaintPalette,
} from '../palette';
import {
  createDefaultSquadPaintConfig,
  loadSquadPaintConfig,
  MAX_TERMINATOR_NAME_LENGTH,
  PAINT_STORAGE_KEY,
  parseSquadPaintConfig,
  sanitizeTerminatorName,
  saveSquadPaintConfig,
} from '../storage';
import { recolorTerminatorSvg } from '../svgRecolor';
import { composeTerminatorSvg, getMarineLoadoutId } from '../terminatorSvg';
import { LOADOUT_ORDER } from '../../game/squad';
import { makeTerminatorLoadoutVariantKey } from '../../render/sprites';

function countTag(svg: string, tagName: string): number {
  const re = new RegExp(`<${tagName}\\b`, 'g');
  return (svg.match(re) ?? []).length;
}

describe('paint palette validation and hashing', () => {
  it('validates strict #rrggbb hex values and merges partial palettes with defaults', () => {
    expect(isValidHexColor('#b91212')).toBe(true);
    expect(isValidHexColor('#AABBCC')).toBe(true);
    expect(isValidHexColor('#fff')).toBe(false);
    expect(isValidHexColor('b91212')).toBe(false);
    expect(isValidHexColor('rgb(255,0,0)')).toBe(false);
    expect(isValidHexColor('#12345g')).toBe(false);
    expect(isValidHexColor(null)).toBe(false);

    const merged = mergePaletteWithDefaults({
      tronc: '#112233',
      casque: '#ABCDEF',
      yeux: 'not-a-hex',
      contours: '#123',
    });
    expect(merged.tronc).toBe('#112233');
    expect(merged.casque).toBe('#abcdef');
    expect(merged.yeux).toBe(DEFAULT_BLOOD_ANGELS_PALETTE.yeux);
    expect(merged.contours).toBe(DEFAULT_BLOOD_ANGELS_PALETTE.contours);
    expect(merged.ornements).toBe(DEFAULT_BLOOD_ANGELS_PALETTE.ornements);
  });

  it('produces identical hash for identical palettes and distinct hashes for different palettes', () => {
    const p1 = createDefaultPalette();
    const p2 = mergePaletteWithDefaults({
      tronc: '#B91212', // casse différente mais même couleur
    });
    expect(hashPalette(p1)).toBe(hashPalette(p2));
    expect(isDefaultPalette(p1)).toBe(true);

    const p3: PaintPalette = { ...p1, casque: '#1d4ed8' };
    expect(hashPalette(p3)).not.toBe(hashPalette(p1));
    expect(isDefaultPalette(p3)).toBe(false);

    // Tous les préréglages de chapitre ont des empreintes distinctes
    const presetHashes = new Set(CHAPTER_PRESETS.map((preset) => hashPalette(preset.palette)));
    expect(presetHashes.size).toBe(CHAPTER_PRESETS.length);
  });
});

describe('SVG palette substitution on terminator.svg', () => {
  it('replaces all palette variables, leaves zero unresolved var(--couleur-, and preserves SVG geometry', () => {
    // Palette unique avec 19 couleurs distinctes pour vérifier l'absence de collisions de noms
    const distinctPalette = PAINT_SLOTS.reduce((acc, def, idx) => {
      const hex = `#${(0x102030 + idx * 0x050709).toString(16).padStart(6, '0')}`;
      acc[def.slot] = hex;
      return acc;
    }, {} as PaintPalette);

    const produced = recolorTerminatorSvg(REAL_TERMINATOR_SVG, distinctPalette);

    // Aucune variable CSS --couleur- non résolue ne doit subsister
    expect(produced).not.toContain('var(--couleur-');

    // Toutes les variables dans <style> ont reçu leur nouvelle valeur exacte
    const styleMatch = /<style\b[^>]*>([\s\S]*?)<\/style>/i.exec(produced);
    expect(styleMatch).not.toBeNull();
    const styleContent = styleMatch![1];
    for (const def of PAINT_SLOTS) {
      expect(styleContent).toContain(`${def.cssVar}: ${distinctPalette[def.slot]};`);
    }

    // Les noms préfixes (--couleur-arme-droite vs --couleur-arme-droite-metal) restent distincts
    expect(produced).toContain(`fill="${distinctPalette.armeDroite}"`);
    expect(produced).toContain(`fill="${distinctPalette.armeDroiteMetal}"`);
    expect(produced).toContain(`fill="${distinctPalette.yeux}"`);
    expect(produced).toContain(`fill="${distinctPalette.yeuxReflet}"`);

    // Le reste du document SVG est intact (nombre de balises géométriques inchangé)
    expect(countTag(produced, 'path')).toBe(countTag(REAL_TERMINATOR_SVG, 'path'));
    expect(countTag(produced, 'use')).toBe(countTag(REAL_TERMINATOR_SVG, 'use'));
    expect(countTag(produced, 'rect')).toBe(countTag(REAL_TERMINATOR_SVG, 'rect'));
    expect(countTag(produced, 'circle')).toBe(countTag(REAL_TERMINATOR_SVG, 'circle'));
    expect(countTag(produced, 'filter')).toBe(countTag(REAL_TERMINATOR_SVG, 'filter'));
  });
});

describe('paint configuration localStorage persistence', () => {
  it('round-trips a full customized squad configuration cleanly', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    const config = createDefaultSquadPaintConfig();
    config.terminators.L = {
      name: 'Frère Dante',
      palette: { ...CHAPTER_PRESETS[1].palette },
    };
    config.terminators.Z = {
      name: 'Pyromancien Ignis',
      palette: { ...CHAPTER_PRESETS[3].palette },
    };

    expect(saveSquadPaintConfig(config, storage)).toBe(true);
    expect(store.has(PAINT_STORAGE_KEY)).toBe(true);

    const reloaded = loadSquadPaintConfig(storage);
    expect(reloaded).toEqual(config);
  });

  it('recovers safely from corrupted JSON, unknown version, or storage errors', () => {
    const defaults = createDefaultSquadPaintConfig();
    expect(parseSquadPaintConfig(null)).toEqual(defaults);
    expect(parseSquadPaintConfig('{not-valid-json')).toEqual(defaults);
    expect(parseSquadPaintConfig('[]')).toEqual(defaults);
    expect(parseSquadPaintConfig(JSON.stringify({ version: 99, terminators: {} }))).toEqual(
      defaults,
    );

    const quotaStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadSquadPaintConfig(quotaStorage)).toEqual(defaults);
    expect(saveSquadPaintConfig(defaults, quotaStorage)).toBe(false);
  });

  it('merges partial palettes with defaults and falls back to default name on empty or control-only names', () => {
    const partialRaw = JSON.stringify({
      version: 1,
      terminators: {
        L: {
          name: '   ',
          palette: {
            tronc: '#123456',
            casque: 'invalid-color',
          },
        },
        Z: {
          name: '\u0000\u0007  Frère\t\nVulcanus   ExtraLongNameBeyond24Chars  ',
          palette: {
            armeGaucheEnergie: '#FF8800',
          },
        },
      },
    });

    const parsed = parseSquadPaintConfig(partialRaw);
    expect(parsed.terminators.L.name).toBe('Sgt. Lorenzo');
    expect(parsed.terminators.L.palette.tronc).toBe('#123456');
    expect(parsed.terminators.L.palette.casque).toBe(DEFAULT_BLOOD_ANGELS_PALETTE.casque);
    expect(parsed.terminators.L.palette.ornements).toBe(DEFAULT_BLOOD_ANGELS_PALETTE.ornements);

    expect(parsed.terminators.Z.name.length).toBeLessThanOrEqual(MAX_TERMINATOR_NAME_LENGTH);
    expect(parsed.terminators.Z.name).toBe('Frère Vulcanus ExtraLong');
    expect(parsed.terminators.Z.palette.armeGaucheEnergie).toBe('#ff8800');
    expect(parsed.terminators.Z.palette.tronc).toBe(DEFAULT_BLOOD_ANGELS_PALETTE.tronc);

    // Terminators absents du JSON sont complétés par défaut
    expect(parsed.terminators.G.name).toBe('Frère Goriel');
    expect(parsed.terminators.D.name).toBe('Frère Deino');
    expect(parsed.terminators.N.name).toBe('Frère Noctis');

    expect(sanitizeTerminatorName('', 'Sgt. Lorenzo')).toBe('Sgt. Lorenzo');
    expect(sanitizeTerminatorName('\u0001\u001f', 'Frère Zael')).toBe('Frère Zael');
  });
});

describe('sliced Terminator SVG composition & Space Marine chapters', () => {
  it('offers extended Space Marine chapters with authentic Deathwing bone-white Dark Angels armor', () => {
    expect(CHAPTER_PRESETS.length).toBeGreaterThanOrEqual(10);
    const deathwing = CHAPTER_PRESETS.find((c) => c.id === 'deathwing');
    expect(deathwing).toBeDefined();
    expect(deathwing!.name).toContain('Deathwing');
    expect(deathwing!.palette.tronc).toBe('#e5dcc5');
    expect(deathwing!.palette.bordureEpauliereDroite).toBe('#14532d');
  });

  it('assembles distinct valid SVGs with zero unresolved CSS color vars across all 8 loadouts', () => {
    const deathwing = CHAPTER_PRESETS.find((c) => c.id === 'deathwing')!.palette;
    const svgs = new Set<string>();

    for (const loadoutId of LOADOUT_ORDER) {
      const svg = composeTerminatorSvg(loadoutId, deathwing);
      expect(svg).toContain('<svg');
      expect(svg).toContain('</svg>');
      expect(svg).not.toContain('var(--couleur-');
      expect(svg).not.toContain('<!-- SLOT:');
      expect(svg).toContain(deathwing.tronc);
      svgs.add(svg);
    }

    expect(svgs.size).toBe(LOADOUT_ORDER.length);
  });

  it('derives loadout IDs and unique sprite cache keys per loadout + chapter palette', () => {
    expect(
      getMarineLoadoutId({ role: 'LIBRARIAN', isFlamer: false, ranged: 'STORM_BOLTER', melee: 'FORCE_AXE' }),
    ).toBe('LIBRARIAN');
    expect(
      getMarineLoadoutId({ role: 'FLAMER', isFlamer: true, ranged: 'HEAVY_FLAMER', melee: 'POWER_FIST' }),
    ).toBe('HEAVY_FLAMER');
    expect(
      getMarineLoadoutId({ role: 'HAMMER', isFlamer: false, ranged: null, melee: 'THUNDER_HAMMER' }),
    ).toBe('THUNDER_HAMMER');

    const baKey = makeTerminatorLoadoutVariantKey('HEAVY_FLAMER', DEFAULT_BLOOD_ANGELS_PALETTE);
    const dwPalette = CHAPTER_PRESETS.find((c) => c.id === 'deathwing')!.palette;
    const dwKey = makeTerminatorLoadoutVariantKey('HEAVY_FLAMER', dwPalette);
    const acKey = makeTerminatorLoadoutVariantKey('ASSAULT_CANNON', dwPalette);
    expect(new Set([baKey, dwKey, acKey]).size).toBe(3);
  });
});
