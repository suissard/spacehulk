import { useEffect, useRef, type PointerEvent } from 'react';

export type GridPointerPhase = 'down' | 'move' | 'up' | 'hover' | 'leave';

/**
 * Canvas de grille éditable : redessine via `draw` et signale les gestes du pointeur en
 * coordonnées de cases (flottantes). Le glisser (bouton enfoncé) produit des `move`.
 */
export function GridCanvas({
  cols,
  rows,
  tile,
  draw,
  onPointer,
  label,
}: {
  cols: number;
  rows: number;
  tile: number;
  draw: (ctx: CanvasRenderingContext2D, tile: number) => void;
  onPointer: (fx: number, fy: number, phase: GridPointerPhase) => void;
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const down = useRef(false);
  /** Dernière position pendant un glisser : les positions intermédiaires sont interpolées. */
  const last = useRef<{ fx: number; fy: number } | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cols * tile;
    const h = rows * tile;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    draw(ctx, tile);
  }, [cols, rows, tile, draw]);

  const toGrid = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { fx: (e.clientX - rect.left) / tile, fy: (e.clientY - rect.top) / tile };
  };

  return (
    <canvas
      ref={ref}
      aria-label={label}
      className="touch-none select-none cursor-crosshair"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        down.current = true;
        const { fx, fy } = toGrid(e);
        last.current = { fx, fy };
        onPointer(fx, fy, 'down');
      }}
      onPointerMove={(e) => {
        const { fx, fy } = toGrid(e);
        if (!down.current) {
          onPointer(fx, fy, 'hover');
          return;
        }
        // Un geste rapide saute des cases : on rejoue la trajectoire par pas d'un tiers de case.
        const from = last.current ?? { fx, fy };
        const steps = Math.max(1, Math.ceil(Math.hypot(fx - from.fx, fy - from.fy) * 3));
        for (let i = 1; i <= steps; i++) {
          onPointer(
            from.fx + ((fx - from.fx) * i) / steps,
            from.fy + ((fy - from.fy) * i) / steps,
            'move',
          );
        }
        last.current = { fx, fy };
      }}
      onPointerUp={(e) => {
        down.current = false;
        last.current = null;
        const { fx, fy } = toGrid(e);
        onPointer(fx, fy, 'up');
      }}
      onPointerLeave={(e) => {
        const { fx, fy } = toGrid(e);
        if (!down.current) onPointer(fx, fy, 'leave');
      }}
    />
  );
}
