import { DIR_DX, DIR_DY, getEdgeKey } from '../game/board';
import { createRng, hashString, mixSeed } from '../game/rng';
import type { Door, MissionDef, Point, TileType } from '../game/types';

export type DecalKind = 'SCRATCH_LONG' | 'SCRATCH_SHORT' | 'IMPACT' | 'BLOOD_SPLATTER';

export interface BoardDecal {
  x: number;
  y: number;
  /** Position relative dans la case [0.22..0.78] (loin des cloisons et portes). */
  offsetX: number;
  offsetY: number;
  angle: number;
  scale: number;
  /** Opacité volontairement faible [0.12..0.29] pour préserver la lisibilité tactique. */
  opacity: number;
  kind: DecalKind;
  /** Sous-graine déterministe pour la géométrie des gouttes / éclats. */
  variantSeed: number;
}

export const DECAL_LIMITS = {
  MAX_DENSITY: 0.32,
  MIN_OPACITY: 0.12,
  MAX_OPACITY: 0.29,
  DOOR_SAFE_MARGIN: 0.28,
} as const;

/**
 * Calcule l'intensité esthétique (0.25 -> 1.0) en fonction du numéro de mission.
 */
export function computeDecalIntensity(missionNumber: number): number {
  const n = Math.max(1, Math.floor(missionNumber));
  return Math.min(1, 0.25 + 0.75 * (1 - Math.exp(-(n - 1) / 18)));
}

/**
 * Génère la liste déterministe des griffures, impacts et traces de fluide organique discrètes
 * pour un secteur donné. Stable d'un rendu à l'autre et d'un rechargement à l'autre.
 */
export function generateBoardDecals(params: {
  mission: MissionDef;
  missionIndex: number;
  grid: TileType[][];
  doors: Record<string, Door>;
  blackBoxPos: Point | null;
}): BoardDecal[] {
  const { mission, missionIndex, grid, doors, blackBoxPos } = params;
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  if (rows === 0 || cols === 0) return [];

  const missionNum = mission.missionNumber ?? missionIndex + 1;
  const baseSeed = mission.seed ?? hashString(mission.id);
  const rng = createRng(mixSeed(baseSeed, 0x7a3d91b5));
  const intensity = computeDecalIntensity(missionNum);

  // Coordonnées à exclure (centre Salle de Purge / secteurs, zone à tenir, Boîte Noire)
  const excluded = new Set<string>();
  if (blackBoxPos) excluded.add(`${blackBoxPos.x},${blackBoxPos.y}`);
  for (const sec of mission.infestedSectors ?? []) {
    excluded.add(`${sec.center.x},${sec.center.y}`);
  }
  if (mission.holdZoneTiles && mission.holdZoneTiles.length > 0) {
    const hx = Math.round(
      mission.holdZoneTiles.reduce((a, p) => a + p.x, 0) / mission.holdZoneTiles.length,
    );
    const hy = Math.round(
      mission.holdZoneTiles.reduce((a, p) => a + p.y, 0) / mission.holdZoneTiles.length,
    );
    excluded.add(`${hx},${hy}`);
  }
  if (mission.purgeRoomCenter) {
    excluded.add(`${mission.purgeRoomCenter.x},${mission.purgeRoomCenter.y}`);
  } else if (mission.winType === 'PURGE_ROOM' || mission.winType === 'REACH_EXIT') {
    let sx = 0;
    let sy = 0;
    let cnt = 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (grid[y][x] === 3) {
          sx += x;
          sy += y;
          cnt++;
        }
      }
    }
    if (cnt > 0) {
      excluded.add(`${Math.round(sx / cnt)},${Math.round(sy / cnt)}`);
    }
  }

  // Recenser les cases éligibles (jamais sur cloison 0, jamais sur brèche fongique 5)
  const eligible: { x: number; y: number; doorMask: number }[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const t = grid[y][x];
      if (t === 0 || t === 5) continue;
      if (excluded.has(`${x},${y}`)) continue;

      // Vérifier les arêtes de portes adjacentes (bits 0=N, 1=E, 2=S, 3=O)
      let doorMask = 0;
      let doorEdges = 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIR_DX[d];
        const ny = y + DIR_DY[d];
        if (doors[getEdgeKey(x, y, nx, ny)]) {
          doorMask |= 1 << d;
          doorEdges++;
        }
      }
      // Ne jamais dessiner sur une case encadrée par 2 portes ou plus
      if (doorEdges >= 2) continue;

      eligible.push({ x, y, doorMask });
    }
  }

  if (eligible.length === 0) return [];

  // Densité strictement bornée [12% .. 32%] des cases éligibles
  const targetDensity = Math.min(DECAL_LIMITS.MAX_DENSITY, 0.12 + intensity * 0.2);
  const maxDecals = Math.min(
    Math.floor(eligible.length * DECAL_LIMITS.MAX_DENSITY),
    Math.max(2, Math.round(eligible.length * targetDensity)),
  );

  const selected = rng.shuffle(eligible).slice(0, maxDecals);
  const decals: BoardDecal[] = [];

  // Plus le numéro de contrat monte, plus les traces fongiques et impacts sont présents
  const bloodWeight = 0.16 + intensity * 0.18;
  const impactWeight = 0.18 + intensity * 0.1;
  const longScratchWeight = 0.34;

  for (const tile of selected) {
    // Marge de sécurité par rapport aux bords contenant une porte
    const minX = tile.doorMask & (1 << 3) ? 0.42 : 0.24;
    const maxX = tile.doorMask & (1 << 1) ? 0.58 : 0.76;
    const minY = tile.doorMask & (1 << 0) ? 0.42 : 0.24;
    const maxY = tile.doorMask & (1 << 2) ? 0.58 : 0.76;

    const offsetX = minX + rng.next() * (maxX - minX);
    const offsetY = minY + rng.next() * (maxY - minY);
    const angle = rng.next() * Math.PI * 2;
    const scale = 0.65 + rng.next() * 0.4;

    const roll = rng.next();
    let kind: DecalKind;
    if (roll < bloodWeight) {
      kind = 'BLOOD_SPLATTER';
    } else if (roll < bloodWeight + impactWeight) {
      kind = 'IMPACT';
    } else if (roll < bloodWeight + impactWeight + longScratchWeight) {
      kind = 'SCRATCH_LONG';
    } else {
      kind = 'SCRATCH_SHORT';
    }

    // Opacité discrète, légèrement croissante avec la mission mais plafonnée à 0.29
    const baseOpacity =
      kind === 'BLOOD_SPLATTER'
        ? 0.14 + intensity * 0.13
        : kind === 'IMPACT'
          ? 0.14 + intensity * 0.11
          : 0.13 + intensity * 0.12;
    const opacity = Math.min(
      DECAL_LIMITS.MAX_OPACITY,
      Math.max(DECAL_LIMITS.MIN_OPACITY, baseOpacity + (rng.next() - 0.5) * 0.04),
    );

    decals.push({
      x: tile.x,
      y: tile.y,
      offsetX,
      offsetY,
      angle,
      scale,
      opacity,
      kind,
      variantSeed: Math.floor(rng.next() * 0xffffff),
    });
  }

  return decals;
}

/**
 * Dessine une marque procédurale discrète sur le sol d'une tuile.
 */
export function drawBoardDecal(
  ctx: CanvasRenderingContext2D,
  decal: BoardDecal,
  tileSize: number,
): void {
  const cx = (decal.x + decal.offsetX) * tileSize;
  const cy = (decal.y + decal.offsetY) * tileSize;
  const s = tileSize * 0.28 * decal.scale;
  const subRng = createRng(decal.variantSeed);

  ctx.save();
  // Clipper strictement à l'intérieur de la tuile (marge 3px pour ne jamais mordre une porte)
  const clipPad = Math.max(3, tileSize * 0.1);
  ctx.beginPath();
  ctx.rect(
    decal.x * tileSize + clipPad,
    decal.y * tileSize + clipPad,
    Math.max(2, tileSize - clipPad * 2),
    Math.max(2, tileSize - clipPad * 2),
  );
  ctx.clip();

  ctx.translate(cx, cy);
  ctx.rotate(decal.angle);
  ctx.globalAlpha = decal.opacity;

  if (decal.kind === 'SCRATCH_LONG' || decal.kind === 'SCRATCH_SHORT') {
    const clawCount = decal.kind === 'SCRATCH_LONG' ? 3 : 2;
    const halfLen = decal.kind === 'SCRATCH_LONG' ? s * 1.15 : s * 0.65;
    const spacing = Math.max(1.5, s * 0.34);

    ctx.lineCap = 'round';
    for (let i = 0; i < clawCount; i++) {
      const yOff = (i - (clawCount - 1) / 2) * spacing;
      const lenFactor = 0.8 + subRng.next() * 0.35;
      const curve = (subRng.next() - 0.5) * s * 0.22;

      // Sillon sombre (métal entaillé)
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = Math.max(1, tileSize * 0.045);
      ctx.beginPath();
      ctx.moveTo(-halfLen * lenFactor, yOff);
      ctx.quadraticCurveTo(0, yOff + curve, halfLen * lenFactor, yOff * 0.85);
      ctx.stroke();

      // Reflet métallique très discret sur la lèvre de la griffure
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = Math.max(0.6, tileSize * 0.02);
      ctx.beginPath();
      ctx.moveTo(-halfLen * lenFactor * 0.85, yOff + 0.8);
      ctx.quadraticCurveTo(0, yOff + curve + 0.8, halfLen * lenFactor * 0.85, yOff * 0.85 + 0.8);
      ctx.stroke();
    }
  } else if (decal.kind === 'IMPACT') {
    // Impact de projectile / brûlure sur le pont blindé
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.6, s * 0.38), 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = Math.max(0.8, tileSize * 0.028);
    const cracks = 3 + Math.floor(subRng.next() * 3);
    for (let i = 0; i < cracks; i++) {
      const a = (i / cracks) * Math.PI * 2 + subRng.next() * 0.7;
      const r1 = s * 0.25;
      const r2 = s * (0.65 + subRng.next() * 0.45);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      ctx.stroke();
    }
  } else {
    // Tache de rouille / résidu fongique discret + micro-éclaboussures
    ctx.fillStyle = '#3f6212';
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(2, s * 0.55), Math.max(1.5, s * 0.36), 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#65a30d';
    const drops = 2 + Math.floor(subRng.next() * 3);
    for (let i = 0; i < drops; i++) {
      const a = subRng.next() * Math.PI * 2;
      const dist = s * (0.45 + subRng.next() * 0.65);
      const r = Math.max(0.8, s * (0.1 + subRng.next() * 0.14));
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
