import { describe, expect, it, vi } from 'vitest';
import {
  BODY_CATALOG,
  EQUIPMENT_CATALOG,
  UNIT_PRESETS,
  composeUnitSpec,
  resolveLoadoutToUnitSpec,
  resolveUnitPreset,
} from '../../game/catalog';
import { dirToAngle } from '../../game/board';
import { CHAPTER_PRESETS, DEFAULT_BLOOD_ANGELS_PALETTE, hashPalette } from '../../paint/palette';
import { drawComposedUnit } from '../drawUnits';
import {
  MAX_COMPOSED_FRAME_CACHE_ENTRIES,
  SpriteVariantLruCache,
  type RasterizedSpriteFrame,
  type UnitSpriteStore,
} from '../sprites';
import {
  composeUnitSvg,
  computeAnchoredLayerTransform,
  drawProceduralComposedUnit,
  makeUnitCompositionAngleKeys,
  makeUnitCompositionCacheKey,
  scopeConflictingSvgIds,
} from '../unitComposer';

function makeMockCtx() {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    drawImage: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
  };
}

describe('layered unit composition & per-angle cache keys', () => {
  it('produces deterministic, collision-free cache keys for (bodyId, weapons, palette, angle)', () => {
    const k0 = makeUnitCompositionCacheKey({
      bodyId: 'terminator_indomitus',
      rightWeaponId: 'storm_bolter',
      leftWeaponId: 'power_fist',
      paletteHash: 'aabbcc',
      angleIndex: 0,
    });
    const k1 = makeUnitCompositionCacheKey({
      bodyId: 'terminator_indomitus',
      rightWeaponId: 'storm_bolter',
      leftWeaponId: 'power_fist',
      paletteHash: 'aabbcc',
      angleIndex: 1,
    });
    const kWeaponDiff = makeUnitCompositionCacheKey({
      bodyId: 'terminator_indomitus',
      rightWeaponId: 'heavy_flamer',
      leftWeaponId: 'power_fist',
      paletteHash: 'aabbcc',
      angleIndex: 0,
    });
    const kBodyDiff = makeUnitCompositionCacheKey({
      bodyId: 'veteran_scout',
      rightWeaponId: 'storm_bolter',
      leftWeaponId: 'power_sword',
      paletteHash: 'aabbcc',
      angleIndex: 0,
    });
    const kPalDiff = makeUnitCompositionCacheKey({
      bodyId: 'terminator_indomitus',
      rightWeaponId: 'storm_bolter',
      leftWeaponId: 'power_fist',
      paletteHash: '112233',
      angleIndex: 0,
    });

    expect(new Set([k0, k1, kWeaponDiff, kBodyDiff, kPalDiff]).size).toBe(5);

    // Normalisation d'angle hors bornes (4 -> 0, -1 -> 3)
    expect(
      makeUnitCompositionCacheKey({
        bodyId: 'terminator_indomitus',
        rightWeaponId: 'storm_bolter',
        leftWeaponId: 'power_fist',
        paletteHash: 'aabbcc',
        angleIndex: 4,
      }),
    ).toBe(k0);

    // Pré-calcul des 4 clés d'orientation
    const keys = makeUnitCompositionAngleKeys(
      resolveLoadoutToUnitSpec('SERGEANT_SWORD'),
      DEFAULT_BLOOD_ANGELS_PALETTE,
    );
    expect(keys).toHaveLength(4);
    expect(new Set(keys).size).toBe(4);
    expect(keys[0]).toContain(hashPalette(DEFAULT_BLOOD_ANGELS_PALETTE));
  });

  it('enforces bounded LRU eviction for per-angle composed frames', () => {
    expect(MAX_COMPOSED_FRAME_CACHE_ENTRIES).toBe(48);
    const evicted: string[] = [];
    const cache = new SpriteVariantLruCache<string>(4, (k) => evicted.push(k));

    const keys = makeUnitCompositionAngleKeys(UNIT_PRESETS.scout_recon, null);
    for (let i = 0; i < 4; i++) {
      cache.set(keys[i], `frame_${i}`);
    }
    expect(cache.get(keys[0])).toBe('frame_0');
    cache.set('extra_key', 'frame_extra');
    expect(cache.size).toBe(4);
    expect(evicted).toEqual([keys[1]]);
  });

  it('computes rigid anchor alignment transforms without deforming the body', () => {
    const term = BODY_CATALOG.terminator_indomitus;
    const bolter = EQUIPMENT_CATALOG.storm_bolter;
    const identity = computeAnchoredLayerTransform(term.anchors.right, bolter.anchorPoint);
    expect(identity.isIdentity).toBe(true);
    expect(identity.svgTransformAttr).toBeNull();

    // Monter le storm_bolter (ancré sur Terminator) sur le corps Scout translate vers la main du Scout
    const scout = BODY_CATALOG.veteran_scout;
    const shifted = computeAnchoredLayerTransform(scout.anchors.right, bolter.anchorPoint);
    expect(shifted.isIdentity).toBe(false);
    expect(shifted.dx).toBeCloseTo((scout.anchors.right.x - bolter.anchorPoint.x) * 400);
    expect(shifted.dy).toBeCloseTo((scout.anchors.right.y - bolter.anchorPoint.y) * 400);
    expect(shifted.svgTransformAttr).toContain('translate(');
  });

  it('assembles valid SVGs for all 4 body archetypes and draws vector fallback when SVG is missing', () => {
    const deathwing = CHAPTER_PRESETS.find((c) => c.id === 'deathwing')!.palette;
    for (const presetId of ['terminator_sergeant', 'scout_recon', 'genestealer', 'broodlord']) {
      const comp = resolveUnitPreset(presetId);
      expect(comp.ok).toBe(true);
      const isImperium = presetId.startsWith('terminator') || presetId === 'scout_recon';
      const svg = composeUnitSvg(comp, isImperium ? deathwing : null);
      expect(svg).toContain('<svg');
      expect(svg).toContain('</svg>');
      if (isImperium) {
        expect(svg).not.toContain('var(--couleur-');
      }
      expect(svg).not.toContain('<!-- SLOT:');
    }

    // Fallback vectoriel lorsque le SVG du corps ET le SVG de l'arme manquent
    const comp = composeUnitSpec({
      bodyId: 'veteran_scout',
      roleId: 'TEST_FALLBACK',
      equipment: { right: 'bolt_carbine', left: 'combat_blade' },
    });
    expect(comp.ok).toBe(true);
    if (comp.ok) {
      const missingSvgComp = {
        ...comp,
        body: { ...comp.body, svgAsset: null },
        equipment: {
          ...comp.equipment,
          right: comp.equipment.right ? { ...comp.equipment.right, svgAsset: null } : null,
          left: comp.equipment.left ? { ...comp.equipment.left, svgAsset: null } : null,
        },
      };
      const fallbackSvg = composeUnitSvg(missingSvgComp, deathwing);
      expect(fallbackSvg).toContain('id="fallback-body-veteran_scout"');
      expect(fallbackSvg).toContain('id="fallback-bolt_carbine"');
      expect(fallbackSvg).toContain('id="fallback-combat_blade"');
      expect(fallbackSvg).not.toContain('var(--couleur-');
    }
  });

  it('draws composed units via zero-allocation angleKey lookup when cached, or rotated procedural fallback', () => {
    const comp = resolveUnitPreset('scout_recon');
    const keys = makeUnitCompositionAngleKeys(UNIT_PRESETS.scout_recon, null);
    const mockFrame = { width: 128, height: 128 } as unknown as RasterizedSpriteFrame;
    const getComposedFrame = vi.fn(() => mockFrame);
    const store: UnitSpriteStore = {
      getFrame: () => null,
      getComposedFrame,
      getStatus: () => 'ready',
    };

    const ctx = makeMockCtx();
    drawComposedUnit(
      ctx as unknown as CanvasRenderingContext2D,
      comp,
      2,
      3,
      40,
      1,
      dirToAngle(1),
      keys,
      store,
    );

    expect(getComposedFrame).toHaveBeenCalledWith(keys[1]);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);

    // Repli Canvas 2D synchrone quand le cache est vide : pivote avec l'angle et dessine corps + 2 armes
    const ctxFallback = makeMockCtx();
    drawProceduralComposedUnit(ctxFallback as unknown as CanvasRenderingContext2D, comp, 40, dirToAngle(0));
    expect(ctxFallback.rotate).toHaveBeenCalledTimes(1);
    expect(ctxFallback.arc).toHaveBeenCalledTimes(1);
    expect(ctxFallback.fillRect).toHaveBeenCalledTimes(2);
  });

  it('produces well-formed XML SVG without duplicate IDs and with body + equipment content for all 4 unit archetypes', () => {
    function assertValidXmlSvg(svg: string): { ids: string[] } {
      // Vérifie les blocs CDATA équilibrés puis retire commentaires et CDATA pour parser la hiérarchie XML
      const cdataOpens = (svg.match(/<!\[CDATA\[/g) ?? []).length;
      const cdataCloses = (svg.match(/\]\]>/g) ?? []).length;
      expect(cdataOpens).toBe(cdataCloses);

      const stripped = svg
        .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .trim();

      const tagRe = /<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>/g;
      const stack: string[] = [];
      let rootCount = 0;
      let match: RegExpExecArray | null = tagRe.exec(stripped);
      while (match !== null) {
        const [, isClose, tagName, , selfClosing] = match;
        if (isClose) {
          const popped = stack.pop();
          expect(popped).toBe(tagName);
        } else {
          if (stack.length === 0) {
            expect(tagName).toBe('svg');
            rootCount += 1;
          }
          if (!selfClosing) {
            stack.push(tagName);
          }
        }
        match = tagRe.exec(stripped);
      }
      expect(rootCount).toBe(1);
      expect(stack).toEqual([]);

      const ids = Array.from(stripped.matchAll(/\bid="([^"]+)"/g), (m) => m[1]);
      return { ids };
    }

    const cases: Array<{
      presetId: string;
      bodyMarker: string;
      equipmentMarkers: string[];
    }> = [
      {
        presetId: 'terminator_sergeant',
        bodyMarker: 'id="terminator"',
        equipmentMarkers: ['id="arme-droite"', 'id="arme-gauche"', 'id="role-sergeant"'],
      },
      {
        presetId: 'scout_recon',
        bodyMarker: 'id="scout-body"',
        equipmentMarkers: ['id="arme-droite"', 'id="arme-gauche"'],
      },
      {
        presetId: 'genestealer',
        bodyMarker: 'id="genestealer"',
        equipmentMarkers: [],
      },
      {
        presetId: 'broodlord',
        bodyMarker: 'id="broodlord-body"',
        equipmentMarkers: ['id="arme-droite"', 'id="arme-gauche"'],
      },
    ];

    for (const c of cases) {
      const comp = resolveUnitPreset(c.presetId);
      expect(comp.ok).toBe(true);
      const svg = composeUnitSvg(
        comp,
        c.presetId === 'terminator_sergeant' || c.presetId === 'scout_recon'
          ? DEFAULT_BLOOD_ANGELS_PALETTE
          : null,
      );
      const { ids } = assertValidXmlSvg(svg);
      expect(svg).toContain(c.bodyMarker);
      for (const marker of c.equipmentMarkers) {
        expect(svg).toContain(marker);
      }
      // Aucun id en double dans le document assemblé
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('prefixes conflicting IDs in equipment layers while preserving shared body defs references', () => {
    const used = new Set<string>(['ombrage-dome', 'geo-casque', 'arme-droite']);
    const fragment =
      '<g id="arme-droite"><defs><linearGradient id="ombrage-dome" /><path id="geo-casque" d="M0 0" /></defs>' +
      '<rect fill="url(#ombrage-dome)" /><use href="#geo-casque" xlink:href="#geo-casque" /><rect fill="url(#metal-acier)" /></g>';

    const scoped = scopeConflictingSvgIds(fragment, used, 'slot-right-');
    expect(scoped).toContain('id="slot-right-arme-droite"');
    expect(scoped).toContain('id="slot-right-ombrage-dome"');
    expect(scoped).toContain('fill="url(#slot-right-ombrage-dome)"');
    expect(scoped).toContain('href="#slot-right-geo-casque"');
    expect(scoped).toContain('xlink:href="#slot-right-geo-casque"');
    // Référence vers un <defs> du corps non redéfini localement : conservée intacte
    expect(scoped).toContain('fill="url(#metal-acier)"');

    // Vérification bout-en-bout via composeUnitSvg avec deux armes ayant des ids en conflit
    const baseComp = resolveUnitPreset('terminator_tactical');
    expect(baseComp.ok).toBe(true);
    if (baseComp.ok && baseComp.equipment.right && baseComp.equipment.left) {
      const collidingComp = {
        ...baseComp,
        equipment: {
          ...baseComp.equipment,
          right: {
            ...baseComp.equipment.right,
            svgAsset:
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="ombrage-dome" /></defs><g id="geo-casque"><rect x="10" y="10" width="20" height="20" fill="url(#ombrage-dome)" /></g></svg>',
          },
          left: {
            ...baseComp.equipment.left,
            svgAsset:
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><g id="geo-casque"><circle cx="20" cy="20" r="10" /></g></svg>',
          },
        },
      };
      const assembled = composeUnitSvg(collidingComp, DEFAULT_BLOOD_ANGELS_PALETTE);
      const ids = Array.from(assembled.matchAll(/\bid="([^"]+)"/g), (m) => m[1]);
      expect(new Set(ids).size).toBe(ids.length);
      expect(assembled).toContain('id="slot-right-geo-casque"');
      expect(assembled).toContain('id="slot-left-geo-casque"');
      expect(assembled).toContain('fill="url(#slot-right-ombrage-dome)"');
    }
  });

  it('falls back to procedural vector equipment when an equipment SVG is malformed', () => {
    const baseComp = resolveUnitPreset('terminator_tactical');
    expect(baseComp.ok).toBe(true);
    if (baseComp.ok && baseComp.equipment.right) {
      const brokenComp = {
        ...baseComp,
        equipment: {
          ...baseComp.equipment,
          right: {
            ...baseComp.equipment.right,
            svgAsset: '<svg broken-without-closing-tag',
          },
        },
      };
      const assembled = composeUnitSvg(brokenComp, DEFAULT_BLOOD_ANGELS_PALETTE);
      expect(assembled).toContain('id="fallback-storm_bolter"');
      expect(assembled).toContain('</svg>');
    }
  });
});
