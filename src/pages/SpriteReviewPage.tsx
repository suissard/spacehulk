import { useEffect, useRef, useState } from 'react';
import { composeUnitSpec } from '../game/catalog';
import { ENEMY_PRESETS } from '../game/enemyProfile';
import type { Direction } from '../game/types';
import { composeUnitSvg } from '../paint/unitComposer';
import { BOARD_WALL_COLOR } from '../render/drawBoard';
import { buildExitSpriteReviewHref } from '../render/spriteReviewMode';
import {
  buildSpriteUrl,
  computeSpriteDrawRect,
  rasterizeSpriteAngles,
  SPRITE_CONTENT_BOUNDS,
  SPRITE_FILES,
  type SpriteContentBounds,
} from '../render/sprites';

type FloorTheme = 'deck' | 'breach' | 'objective';

const REVIEW_SIZES = [64, 128, 256] as const;
const DIRECTIONS: readonly { dir: Direction; label: string }[] = [
  { dir: 0, label: 'Nord (0)' },
  { dir: 1, label: 'Est (1)' },
  { dir: 2, label: 'Sud (2)' },
  { dir: 3, label: 'Ouest (3)' },
];

const LEGACY_BOUNDS: SpriteContentBounds = {
  viewBoxSize: 400,
  minX: 67.1,
  minY: 101,
  maxX: 332.9,
  maxY: 343,
};

interface SpriteSpecimen {
  id: string;
  label: string;
  subtitle: string;
  svgUrl?: string;
  svgText?: string;
  bounds: SpriteContentBounds;
  isLegacy?: boolean;
}

const STATIC_SPECIMENS: readonly SpriteSpecimen[] = [
  {
    id: 'legacy-spored',
    label: 'Ancien Sporulé (référence)',
    subtitle: 'public/sprites/spored-legacy.svg — à remplacer',
    svgUrl: buildSpriteUrl('sprites/spored-legacy.svg'),
    bounds: LEGACY_BOUNDS,
    isLegacy: true,
  },
  {
    id: 'spored',
    label: 'Sporulé (base)',
    subtitle: 'public/sprites/spored.svg — humain debout titubant, bras ballants, chapeaux sur épaules',
    svgUrl: buildSpriteUrl(SPRITE_FILES.spored),
    bounds: SPRITE_CONTENT_BOUNDS.spored,
  },
  {
    id: 'spored_creeper',
    label: 'Rampant Filandreux',
    subtitle: 'public/sprites/spored-creeper.svg — humain à quatre pattes, échine arquée, filaments traînants',
    svgUrl: buildSpriteUrl(SPRITE_FILES.spored_creeper),
    bounds: SPRITE_CONTENT_BOUNDS.spored_creeper,
  },
  {
    id: 'spored_brute',
    label: 'Souche Noueuse',
    subtitle: 'public/sprites/spored-brute.svg — masse humanoïde gonflée, deux jambes et deux bras visibles',
    svgUrl: buildSpriteUrl(SPRITE_FILES.spored_brute),
    bounds: SPRITE_CONTENT_BOUNDS.spored_brute,
  },
  {
    id: 'mycelium_mother',
    label: 'Mycète-Mère',
    subtitle: 'public/sprites/mycelium-mother.svg — large chapeau fongique, corps humain distendu porté par filaments',
    svgUrl: buildSpriteUrl(SPRITE_FILES.mycelium_mother),
    bounds: SPRITE_CONTENT_BOUNDS.mycelium_mother,
  },
  {
    id: 'salvager',
    label: 'Ferrailleur (référence)',
    subtitle: 'public/sprites/salvager.svg — étalon de proportion et de contraste',
    svgUrl: buildSpriteUrl(SPRITE_FILES.salvager),
    bounds: SPRITE_CONTENT_BOUNDS.salvager,
  },
];

function buildCatalogSpecimens(): SpriteSpecimen[] {
  return ENEMY_PRESETS.flatMap((preset) => {
    const resolved = composeUnitSpec(preset);
    if (!resolved.ok) return [];
    const svgText = composeUnitSvg(resolved, null);
    return [
      {
        id: `catalog:${preset.id}`,
        label: `${preset.name} (catalogue)`,
        subtitle: `bodyId=${preset.bodyId} · r=${preset.equipment.right ?? '-'} · l=${preset.equipment.left ?? '-'}${preset.equipment.backpack ? ` · bp=${preset.equipment.backpack}` : ''}`,
        svgText,
        bounds: resolved.body.contentBounds,
      },
    ];
  });
}

function drawRealBoardTileBackground(
  ctx: CanvasRenderingContext2D,
  size: number,
  floor: FloorTheme,
  parity = 0,
): void {
  const fill =
    floor === 'breach'
      ? '#14210c'
      : floor === 'objective'
        ? '#2b1c10'
        : parity % 2 === 0
          ? '#14181e'
          : '#101419';
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, size, size);

  // Grille industrielle identique à drawStaticBoardTiles
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, size - 1, size - 1);

  if (floor === 'objective') {
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.52)';
    ctx.strokeRect(2, 2, size - 4, size - 4);
  }
}

function loadSpecimenImage(specimen: SpriteSpecimen): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    let objectUrl: string | null = null;

    img.onload = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    };
    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      resolve(null);
    };

    if (specimen.svgText) {
      const blob = new Blob([specimen.svgText], { type: 'image/svg+xml;charset=utf-8' });
      objectUrl = URL.createObjectURL(blob);
      img.src = objectUrl;
    } else if (specimen.svgUrl) {
      img.src = specimen.svgUrl;
    } else {
      resolve(null);
    }
  });
}

function SpriteTileCanvas({
  image,
  bounds,
  size,
  dir,
  floor,
  label,
}: {
  image: HTMLImageElement | null;
  bounds: SpriteContentBounds;
  size: number;
  dir: Direction;
  floor: FloorTheme;
  label: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawRealBoardTileBackground(ctx, size, floor);

    if (image) {
      const frames = rasterizeSpriteAngles(image, size * dpr, bounds);
      const frame = frames?.[dir] ?? null;
      if (frame) {
        const rect = computeSpriteDrawRect(0, 0, size);
        ctx.drawImage(frame, rect.x, rect.y, rect.size, rect.size);
      }
    }
  }, [image, bounds, size, dir, floor]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={label}
      style={{ width: `${size}px`, height: `${size}px` }}
      className="block rounded border border-slate-700/70 shrink-0"
    />
  );
}

const CORRIDOR_ITEMS: readonly { id: string; tag: string }[] = [
  { id: 'legacy-spored', tag: 'Ancien' },
  { id: 'spored', tag: 'Sporulé' },
  { id: 'spored_creeper', tag: 'Rampant' },
  { id: 'spored_brute', tag: 'Souche' },
  { id: 'mycelium_mother', tag: 'Mère' },
  { id: 'salvager', tag: 'Ferrailleur' },
];

function CorridorComparisonStrip({
  images,
  floor,
  dir,
}: {
  images: Record<string, HTMLImageElement | null>;
  floor: FloorTheme;
  dir: Direction;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const tileSize = 64;
    const cols = CORRIDOR_ITEMS.length;
    const w = cols * tileSize;
    const h = tileSize + 24;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#030507';
    ctx.fillRect(0, 0, w, h);

    const wallT = Math.max(2, Math.floor(tileSize * 0.1));

    CORRIDOR_ITEMS.forEach((item, col) => {
      const px = col * tileSize;
      ctx.save();
      ctx.translate(px, 0);
      drawRealBoardTileBackground(ctx, tileSize, floor, col);
      // Murs nord et sud de coursive identiques à drawBoard.ts
      ctx.fillStyle = BOARD_WALL_COLOR;
      ctx.fillRect(0, 0, tileSize, wallT);
      ctx.fillRect(0, tileSize - wallT, tileSize, wallT);
      if (col === 0) ctx.fillRect(0, 0, wallT, tileSize);
      if (col === cols - 1) ctx.fillRect(tileSize - wallT, 0, wallT, tileSize);

      const specimen = STATIC_SPECIMENS.find((s) => s.id === item.id);
      const img = images[item.id];
      if (specimen && img) {
        const frames = rasterizeSpriteAngles(img, tileSize * dpr, specimen.bounds);
        const frame = frames?.[dir] ?? null;
        if (frame) {
          const rect = computeSpriteDrawRect(0, 0, tileSize);
          ctx.drawImage(frame, rect.x, rect.y, rect.size, rect.size);
        }
      }
      ctx.restore();

      ctx.fillStyle = item.id === 'legacy-spored' ? '#f87171' : '#cbd5e1';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(item.tag, px + tileSize / 2, tileSize + 16);
    });
  }, [images, floor, dir]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Comparaison directe en coursive à 64 px"
      style={{ width: `${CORRIDOR_ITEMS.length * 64}px`, height: '88px' }}
      className="block rounded-lg border border-slate-700 max-w-full"
    />
  );
}

export function SpriteReviewPage() {
  const [dir, setDir] = useState<Direction>(2);
  const [floor, setFloor] = useState<FloorTheme>('deck');
  const [images, setImages] = useState<Record<string, HTMLImageElement | null>>({});
  const [catalogSpecimens] = useState<SpriteSpecimen[]>(() => buildCatalogSpecimens());

  useEffect(() => {
    let cancelled = false;
    const all = [...STATIC_SPECIMENS, ...catalogSpecimens];
    void Promise.all(
      all.map(async (s) => [s.id, await loadSpecimenImage(s)] as const),
    ).then((loaded) => {
      if (cancelled) return;
      const next: Record<string, HTMLImageElement | null> = {};
      for (const [id, img] of loaded) {
        next[id] = img;
      }
      setImages(next);
    });
    return () => {
      cancelled = true;
    };
  }, [catalogSpecimens]);

  const legacySpecimen = STATIC_SPECIMENS[0];
  const legacyImage = images[legacySpecimen.id] ?? null;

  return (
    <div className="min-h-screen bg-[#08090a] text-slate-100 p-4 sm:p-6 space-y-6">
      <header className="max-w-7xl mx-auto flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800 pb-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-lime-400">
            Terra Nullius · Planche de contrôle visuelle (`?sprites=1`)
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-50">
            Comparatif des sprites — La Verdure (humains contaminés)
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Rendu rasterisé réel sur fond de carte (`#14181e` / `#101419` / `#14210c`), tailles 64, 128 et 256 px, 4 orientations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-slate-300 flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5">
            <span>Orientation :</span>
            <select
              value={dir}
              onChange={(e) => setDir(Number(e.target.value) as Direction)}
              className="bg-slate-950 text-slate-100 rounded px-1.5 py-0.5 border border-slate-700"
            >
              {DIRECTIONS.map((d) => (
                <option key={d.dir} value={d.dir}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs text-slate-300 flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5">
            <span>Fond :</span>
            <select
              value={floor}
              onChange={(e) => setFloor(e.target.value as FloorTheme)}
              className="bg-slate-950 text-slate-100 rounded px-1.5 py-0.5 border border-slate-700"
            >
              <option value="deck">Coursive (#14181e)</option>
              <option value="breach">Brèche fongique (#14210c)</option>
              <option value="objective">Salle objectif (#2b1c10)</option>
            </select>
          </label>

          <a
            href={buildExitSpriteReviewHref()}
            className="text-xs font-semibold px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100"
          >
            ← Retour au jeu
          </a>
        </div>
      </header>

      <section className="max-w-7xl mx-auto space-y-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300">
          1. Vue en coursive réelle (64 × 64 px) — lisibilité côte à côte
        </h2>
        <div className="overflow-x-auto pb-1">
          <CorridorComparisonStrip images={images} floor={floor} dir={dir} />
        </div>
      </section>

      <section className="max-w-7xl mx-auto space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-lime-300">
          2. Sprites statiques (`SPRITE_FILES`) — Ancien vs Nouveau à 64, 128 et 256 px
        </h2>
        <div className="space-y-4">
          {STATIC_SPECIMENS.filter((s) => !s.isLegacy).map((specimen) => {
            const img = images[specimen.id] ?? null;
            return (
              <article
                key={specimen.id}
                className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-100">{specimen.label}</h3>
                    <p className="text-xs text-slate-400 font-mono">{specimen.subtitle}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400 mr-1">4 orientations (64 px) :</span>
                    {DIRECTIONS.map((d) => (
                      <div key={d.dir} className="flex flex-col items-center gap-0.5">
                        <SpriteTileCanvas
                          image={img}
                          bounds={specimen.bounds}
                          size={64}
                          dir={d.dir}
                          floor={floor}
                          label={`${specimen.label} ${d.label}`}
                        />
                        <span className="text-[10px] text-slate-400">{d.label.split(' ')[0]}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-lime-300">
                      Nouveau sprite (64 / 128 / 256 px)
                    </div>
                    <div className="flex flex-wrap items-end gap-3">
                      {REVIEW_SIZES.map((sz) => (
                        <div key={sz} className="flex flex-col items-center gap-1">
                          <SpriteTileCanvas
                            image={img}
                            bounds={specimen.bounds}
                            size={sz}
                            dir={dir}
                            floor={floor}
                            label={`${specimen.label} ${sz}px`}
                          />
                          <span className="text-[11px] font-mono text-slate-400">{sz} px</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {specimen.id !== 'salvager' && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-rose-300">
                        Ancien sprite (`spored-legacy.svg`, pour comparaison)
                      </div>
                      <div className="flex flex-wrap items-end gap-3">
                        {REVIEW_SIZES.map((sz) => (
                          <div key={sz} className="flex flex-col items-center gap-1">
                            <SpriteTileCanvas
                              image={legacyImage}
                              bounds={LEGACY_BOUNDS}
                              size={sz}
                              dir={dir}
                              floor={floor}
                              label={`Ancien sprite ${sz}px`}
                            />
                            <span className="text-[11px] font-mono text-slate-500">{sz} px</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="max-w-7xl mx-auto space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-cyan-300">
          3. Compositions du catalogue (`ENEMY_PRESETS` avec appendices) — 64, 128 et 256 px
        </h2>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {catalogSpecimens.map((specimen) => {
            const img = images[specimen.id] ?? null;
            return (
              <article
                key={specimen.id}
                className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-2"
              >
                <h3 className="text-sm font-bold text-slate-100">{specimen.label}</h3>
                <p className="text-[11px] text-slate-400 font-mono">{specimen.subtitle}</p>
                <div className="flex flex-wrap items-end gap-3 pt-1">
                  {REVIEW_SIZES.map((sz) => (
                    <div key={sz} className="flex flex-col items-center gap-1">
                      <SpriteTileCanvas
                        image={img}
                        bounds={specimen.bounds}
                        size={sz}
                        dir={dir}
                        floor={floor}
                        label={`${specimen.label} ${sz}px`}
                      />
                      <span className="text-[11px] font-mono text-slate-400">{sz} px</span>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
