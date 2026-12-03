/** Dessin schématique de l'éditeur de cartes (canvas 2D, sans dépendance au rendu de jeu). */
import { getWideDoorTwinEdge } from '../../game/board';
import type { Point, TileType } from '../../game/types';
import type { EditorMap } from '../../editor/mapEditor';

export const TILE_COLORS: Readonly<Record<TileType, string>> = {
  0: '#0b0d10',
  1: '#3a4048',
  3: '#7c2d12',
  4: '#155e75',
  5: '#3f6212',
};

const DIR_ARROWS = ['▲', '▶', '▼', '◀'];

export interface EditorOverlay {
  hoverEdge?: [number, number, number, number] | null;
  hoverTile?: Point | null;
}

function edgeLine(ctx: CanvasRenderingContext2D, e: readonly number[], tile: number): void {
  const [x1, y1, x2, y2] = e;
  ctx.beginPath();
  if (y1 === y2) {
    const x = Math.max(x1, x2) * tile;
    ctx.moveTo(x, y1 * tile + 2);
    ctx.lineTo(x, (y1 + 1) * tile - 2);
  } else {
    const y = Math.max(y1, y2) * tile;
    ctx.moveTo(x1 * tile + 2, y);
    ctx.lineTo((x1 + 1) * tile - 2, y);
  }
  ctx.stroke();
}

/** Grille de tuiles seule (tronçons). */
export function drawTiles(ctx: CanvasRenderingContext2D, tiles: TileType[][], tile: number): void {
  tiles.forEach((row, y) =>
    row.forEach((t, x) => {
      ctx.fillStyle = TILE_COLORS[t] ?? '#000';
      ctx.fillRect(x * tile, y * tile, tile, tile);
      if (t === 5) {
        ctx.fillStyle = '#bef264';
        ctx.font = `bold ${Math.floor(tile * 0.5)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('B', x * tile + tile / 2, y * tile + tile / 2);
      }
    }),
  );
  ctx.strokeStyle = 'rgba(148,163,184,0.12)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= (tiles[0]?.length ?? 0); x++) {
    ctx.beginPath();
    ctx.moveTo(x * tile + 0.5, 0);
    ctx.lineTo(x * tile + 0.5, tiles.length * tile);
    ctx.stroke();
  }
  for (let y = 0; y <= tiles.length; y++) {
    ctx.beginPath();
    ctx.moveTo(0, y * tile + 0.5);
    ctx.lineTo((tiles[0]?.length ?? 0) * tile, y * tile + 0.5);
    ctx.stroke();
  }
}

export function drawBlackBox(ctx: CanvasRenderingContext2D, p: Point, tile: number): void {
  ctx.fillStyle = '#22d3ee';
  const s = tile * 0.5;
  ctx.fillRect(p.x * tile + (tile - s) / 2, p.y * tile + (tile - s) / 2, s, s);
}

/** Carte complète : tuiles, sas, Ferrailleurs, Échos, Boîte Noire et survol. */
export function drawEditorMap(
  ctx: CanvasRenderingContext2D,
  m: EditorMap,
  tile: number,
  overlay: EditorOverlay = {},
): void {
  drawTiles(ctx, m.map, tile);

  ctx.lineCap = 'round';
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = Math.max(3, tile * 0.18);
  for (const d of m.doors) edgeLine(ctx, d, tile);
  ctx.strokeStyle = '#38bdf8';
  for (const w of m.wideDoors) {
    edgeLine(ctx, w, tile);
    edgeLine(ctx, getWideDoorTwinEdge(w[0], w[1], w[2], w[3]), tile);
  }

  for (const b of m.initialBlips) {
    ctx.fillStyle = '#84cc16';
    ctx.beginPath();
    ctx.arc(b.x * tile + tile / 2, b.y * tile + tile / 2, tile * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  if (m.blackBoxPos) drawBlackBox(ctx, m.blackBoxPos, tile);

  m.salvagers.forEach((s, i) => {
    const cx = s.x * tile + tile / 2;
    const cy = s.y * tile + tile / 2;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(cx, cy, tile * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1c1917';
    ctx.font = `bold ${Math.floor(tile * 0.36)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${DIR_ARROWS[s.dir]}${i + 1}`, cx, cy);
  });

  if (overlay.hoverTile) {
    ctx.strokeStyle = 'rgba(253,230,138,0.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      overlay.hoverTile.x * tile + 1,
      overlay.hoverTile.y * tile + 1,
      tile - 2,
      tile - 2,
    );
  }
  if (overlay.hoverEdge) {
    ctx.strokeStyle = 'rgba(253,230,138,0.95)';
    ctx.lineWidth = Math.max(2, tile * 0.12);
    edgeLine(ctx, overlay.hoverEdge, tile);
  }
}
