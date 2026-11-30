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
});
