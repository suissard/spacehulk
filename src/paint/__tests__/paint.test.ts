import { describe, expect, it } from 'vitest';
import REAL_SALVAGER_SVG from '../../../public/sprites/salvager.svg?raw';
import {
  CONSORTIUM_PRESETS,
  createDefaultPalette,
  DEFAULT_SALVAGE_PALETTE,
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
  MAX_SALVAGER_NAME_LENGTH,
  PAINT_STORAGE_KEY,
  parseSquadPaintConfig,
  sanitizeSalvagerName,
  saveSquadPaintConfig,
} from '../storage';
import { recolorSalvagerSvg } from '../svgRecolor';
import { composeSalvagerSvg, getSalvagerLoadoutId } from '../salvagerSvg';
import { LOADOUT_ORDER } from '../../game/squad';
import { makeSalvagerLoadoutVariantKey } from '../../render/sprites';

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
    expect(merged.yeux).toBe(DEFAULT_SALVAGE_PALETTE.yeux);
    expect(merged.contours).toBe(DEFAULT_SALVAGE_PALETTE.contours);
    expect(merged.ornements).toBe(DEFAULT_SALVAGE_PALETTE.ornements);
  });

  it('produces identical hash for identical palettes and distinct hashes for different palettes', () => {
    const p1 = createDefaultPalette();
    const p2 = mergePaletteWithDefaults({
      tronc: DEFAULT_SALVAGE_PALETTE.tronc.toUpperCase(), // casse différente mais même couleur
    });
    expect(hashPalette(p1)).toBe(hashPalette(p2));
    expect(isDefaultPalette(p1)).toBe(true);

    const p3: PaintPalette = { ...p1, casque: '#1d4ed8' };
    expect(hashPalette(p3)).not.toBe(hashPalette(p1));
    expect(isDefaultPalette(p3)).toBe(false);

    // Tous les préréglages de consortium ont des empreintes distinctes
    const presetHashes = new Set(CONSORTIUM_PRESETS.map((preset) => hashPalette(preset.palette)));
    expect(presetHashes.size).toBe(CONSORTIUM_PRESETS.length);
  });
});

describe('SVG palette substitution on salvager.svg', () => {
  it('replaces all palette variables, leaves zero unresolved var(--couleur-, and preserves SVG geometry', () => {
    // Palette unique avec 19 couleurs distinctes pour vérifier l'absence de collisions de noms
    const distinctPalette = PAINT_SLOTS.reduce((acc, def, idx) => {
      const hex = `#${(0x102030 + idx * 0x050709).toString(16).padStart(6, '0')}`;
      acc[def.slot] = hex;
      return acc;
    }, {} as PaintPalette);

    const produced = recolorSalvagerSvg(REAL_SALVAGER_SVG, distinctPalette);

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
    expect(countTag(produced, 'path')).toBe(countTag(REAL_SALVAGER_SVG, 'path'));
    expect(countTag(produced, 'use')).toBe(countTag(REAL_SALVAGER_SVG, 'use'));
    expect(countTag(produced, 'rect')).toBe(countTag(REAL_SALVAGER_SVG, 'rect'));
    expect(countTag(produced, 'circle')).toBe(countTag(REAL_SALVAGER_SVG, 'circle'));
    expect(countTag(produced, 'filter')).toBe(countTag(REAL_SALVAGER_SVG, 'filter'));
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
    config.salvagers.L = {
      name: 'Chef Danto',
      palette: { ...CONSORTIUM_PRESETS[1].palette },
    };
    config.salvagers.Z = {
      name: 'Soudeur Ignis',
      palette: { ...CONSORTIUM_PRESETS[3].palette },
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
    expect(parseSquadPaintConfig(JSON.stringify({ version: 99, salvagers: {} }))).toEqual(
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
      salvagers: {
        L: {
          name: '   ',
          palette: {
            tronc: '#123456',
            casque: 'invalid-color',
          },
        },
        Z: {
          name: '\u0000\u0007  Chef\t\nVulcanus   ExtraLongNameBeyond24Chars  ',
          palette: {
            armeGaucheEnergie: '#FF8800',
          },
        },
      },
    });

    const parsed = parseSquadPaintConfig(partialRaw);
    expect(parsed.salvagers.L.name).toBe('Chef Lask');
    expect(parsed.salvagers.L.palette.tronc).toBe('#123456');
    expect(parsed.salvagers.L.palette.casque).toBe(DEFAULT_SALVAGE_PALETTE.casque);
    expect(parsed.salvagers.L.palette.ornements).toBe(DEFAULT_SALVAGE_PALETTE.ornements);

    expect(parsed.salvagers.Z.name.length).toBeLessThanOrEqual(MAX_SALVAGER_NAME_LENGTH);
    expect(parsed.salvagers.Z.name).toBe('Chef Vulcanus ExtraLongN');
    expect(parsed.salvagers.Z.palette.armeGaucheEnergie).toBe('#ff8800');
    expect(parsed.salvagers.Z.palette.tronc).toBe(DEFAULT_SALVAGE_PALETTE.tronc);

    // Ferrailleurs absents du JSON sont complétés par défaut
    expect(parsed.salvagers.G.name).toBe('Gordo');
    expect(parsed.salvagers.D.name).toBe('Dax');
    expect(parsed.salvagers.N.name).toBe('Nori');

    expect(sanitizeSalvagerName('', 'Chef Lask')).toBe('Chef Lask');
    expect(sanitizeSalvagerName('\u0001\u001f', 'Zora')).toBe('Zora');
  });
});

describe('sliced Salvager SVG composition & 2300 consortiums', () => {
  it('offers extended consortium presets with distinct palettes', () => {
    expect(CONSORTIUM_PRESETS.length).toBeGreaterThanOrEqual(10);
    const orbital = CONSORTIUM_PRESETS.find((c) => c.id === 'acier-orbital');
    expect(orbital).toBeDefined();
    expect(orbital!.palette.tronc).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('assembles distinct valid SVGs with zero unresolved CSS color vars across all loadouts', () => {
    const orbital = CONSORTIUM_PRESETS.find((c) => c.id === 'acier-orbital')!.palette;
    const svgs = new Set<string>();

    for (const loadoutId of LOADOUT_ORDER) {
      const svg = composeSalvagerSvg(loadoutId, orbital);
      expect(svg).toContain('<svg');
      expect(svg).toContain('</svg>');
      expect(svg).not.toContain('var(--couleur-');
      expect(svg).not.toContain('<!-- SLOT:');
      expect(svg).toContain(orbital.tronc);
      svgs.add(svg);
    }

    expect(svgs.size).toBe(LOADOUT_ORDER.length);
  });

  it('derives loadout IDs and unique sprite cache keys per loadout + consortium palette', () => {
    expect(
      getSalvagerLoadoutId({ role: 'CEM_OP', isTorch: false, ranged: 'HEAVY_RIVETER', melee: 'CEM_PIKE' }),
    ).toBe('CEM_OPERATOR');
    expect(
      getSalvagerLoadoutId({ role: 'TORCH', isTorch: true, ranged: 'TORCH_PURGER', melee: 'HYDRAULIC_CLAW' }),
    ).toBe('TORCH_PURGER');
    expect(
      getSalvagerLoadoutId({ role: 'RAM', isTorch: false, ranged: null, melee: 'PNEUMATIC_RAM' }),
    ).toBe('RAM_SHIELD');

    const rustKey = makeSalvagerLoadoutVariantKey('TORCH_PURGER', DEFAULT_SALVAGE_PALETTE);
    const orbitalPalette = CONSORTIUM_PRESETS.find((c) => c.id === 'acier-orbital')!.palette;
    const orbitalKey = makeSalvagerLoadoutVariantKey('TORCH_PURGER', orbitalPalette);
    const acKey = makeSalvagerLoadoutVariantKey('ROTARY_AUTOCANNON', orbitalPalette);
    expect(new Set([rustKey, orbitalKey, acKey]).size).toBe(3);
  });
});
