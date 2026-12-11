import { DIR_DX, DIR_DY, dirToAngle, getDirBetween, getEdgeKey } from '../game/board';
import { createRng, hashString, mixSeed } from '../game/rng';
import type { Direction, Door, MissionDef, Point, TileType } from '../game/types';

export interface EntryPointVisual {
  x: number;
  y: number;
  dirs: Direction[];
  variantSeed: number;
}

export interface EntryWallRimPatch {
  entryX: number;
  entryY: number;
  wallDir: Direction;
  variantSeed: number;
}

export interface EntryFloorPatch {
  x: number;
  y: number;
  dist: 1 | 2;
  fromDir: Direction;
  intensity: number;
  variantSeed: number;
}

export interface EntryInfestationData {
  entries: EntryPointVisual[];
  wallRims: EntryWallRimPatch[];
  floorPatches: EntryFloorPatch[];
}

/**
 * Détermine toutes les directions de contact (0=N, 1=E, 2=S, 3=O) d'une brèche fongique
 * vers les cases praticables adjacentes par lesquelles les Sporulés peuvent sortir.
 */
export function getEntryPointDirections(
  grid: TileType[][],
  x: number,
  y: number,
): Direction[] {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;

  const walkableDirs: Direction[] = [];
  const openDirs: Direction[] = [];

  for (let d = 0 as Direction; d < 4; d = (d + 1) as Direction) {
    const nx = x + DIR_DX[d];
    const ny = y + DIR_DY[d];
    if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
    const t = grid[ny][nx];
    if (t === 0) continue;
    openDirs.push(d);
    if (t !== 5) {
      walkableDirs.push(d);
    }
  }

  if (walkableDirs.length > 0) return walkableDirs;
  if (openDirs.length > 0) return openDirs;

  return [getDirBetween(x, y, Math.floor(cols / 2), Math.floor(rows / 2))];
}

/**
 * Retourne la direction principale d'émergence d'une brèche de la Verdure.
 */
export function getEntryPointDirection(
  grid: TileType[][],
  x: number,
  y: number,
): Direction {
  return getEntryPointDirections(grid, x, y)[0];
}

/**
 * Génère de façon déterministe les visuels des brèches fongiques (flèches vert acide)
 * ainsi que le mycélium et les flaques de spores vertes autour de chaque entrée.
 */
export function generateEntryInfestation(params: {
  mission: Pick<MissionDef, 'id' | 'seed'>;
  missionIndex: number;
  grid: TileType[][];
  doors: Record<string, Door>;
}): EntryInfestationData {
  const { mission, missionIndex, grid, doors } = params;
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  if (rows === 0 || cols === 0) {
    return { entries: [], wallRims: [], floorPatches: [] };
  }

  const baseSeed = mission.seed ?? hashString(`${mission.id}:${missionIndex}`);
  const rng = createRng(mixSeed(baseSeed, 0x5c91e3a7));

  const entries: EntryPointVisual[] = [];
  const wallRims: EntryWallRimPatch[] = [];
  const floorMap = new Map<string, EntryFloorPatch>();

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (grid[y][x] !== 5) continue;

      const dirs = getEntryPointDirections(grid, x, y);
      const variantSeed = Math.floor(rng.next() * 0xffffff);
      entries.push({ x, y, dirs, variantSeed });

      // Contamination fongique accrochée aux cloisons bordant l'alcôve de brèche
      for (let d = 0 as Direction; d < 4; d = (d + 1) as Direction) {
        const nx = x + DIR_DX[d];
        const ny = y + DIR_DY[d];
        const isWallOrBorder = nx < 0 || nx >= cols || ny < 0 || ny >= rows || grid[ny][nx] === 0;
        if (isWallOrBorder) {
          wallRims.push({
            entryX: x,
            entryY: y,
            wallDir: d,
            variantSeed: Math.floor(rng.next() * 0xffffff),
          });
        }
      }

      // Propagation organique des spores vertes et filaments sur 1 à 2 cases autour de la brèche
      const visited = new Set<string>([`${x},${y}`]);
      const queue: { pt: Point; dist: number; fromDir: Direction }[] = [];

      for (let d = 0 as Direction; d < 4; d = (d + 1) as Direction) {
        const nx = x + DIR_DX[d];
        const ny = y + DIR_DY[d];
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        if (grid[ny][nx] === 0 || grid[ny][nx] === 5) continue;
        if (doors[getEdgeKey(x, y, nx, ny)]) continue;
        const backDir = ((d + 2) % 4) as Direction;
        visited.add(`${nx},${ny}`);
        queue.push({ pt: { x: nx, y: ny }, dist: 1, fromDir: backDir });
      }

      while (queue.length > 0) {
        const curr = queue.shift()!;
        const key = `${curr.pt.x},${curr.pt.y}`;
        const dist = curr.dist as 1 | 2;

        // Toujours décorer la case seuil (dist 1) ; étendre à 68% des cases voisines (dist 2)
        if (dist === 1 || rng.next() < 0.68) {
          const intensity = dist === 1 ? 0.85 + rng.next() * 0.15 : 0.45 + rng.next() * 0.25;
          const existing = floorMap.get(key);
          if (!existing || dist < existing.dist) {
            floorMap.set(key, {
              x: curr.pt.x,
              y: curr.pt.y,
              dist,
              fromDir: curr.fromDir,
              intensity,
              variantSeed: Math.floor(rng.next() * 0xffffff),
            });
          }
        }

        if (curr.dist >= 2) continue;

        for (let d = 0 as Direction; d < 4; d = (d + 1) as Direction) {
          const nx = curr.pt.x + DIR_DX[d];
          const ny = curr.pt.y + DIR_DY[d];
          const nKey = `${nx},${ny}`;
          if (visited.has(nKey)) continue;
          if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
          if (grid[ny][nx] === 0 || grid[ny][nx] === 5) continue;
          if (doors[getEdgeKey(curr.pt.x, curr.pt.y, nx, ny)]) continue;
          visited.add(nKey);
          const backDir = ((d + 2) % 4) as Direction;
          queue.push({ pt: { x: nx, y: ny }, dist: curr.dist + 1, fromDir: backDir });
        }
      }
    }
  }

  return {
    entries,
    wallRims,
    floorPatches: Array.from(floorMap.values()),
  };
}

/**
 * Dessine les flaques fongiques et le mycélium rampant sur les cloisons
 * et les cases couloir entourant les points d'émergence des Sporulés.
 */
export function drawEntryInfestationAround(
  ctx: CanvasRenderingContext2D,
  data: EntryInfestationData,
  tileSize: number,
  fireTiles: Record<string, boolean>,
  blackBoxPos: Point | null,
): void {
  // 1. Mycélium vert agrippé aux cloisons/bordures entourant chaque brèche
  for (const rim of data.wallRims) {
    const subRng = createRng(rim.variantSeed);
    const cx = (rim.entryX + 0.5) * tileSize;
    const cy = (rim.entryY + 0.5) * tileSize;
    const angle = dirToAngle(rim.wallDir);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // Bord du mur situé à x = +tileSize * 0.5 ; on déborde légèrement à l'intérieur et sur la paroi
    const edgeX = tileSize * 0.5;
    const blobCount = 3;
    for (let i = 0; i < blobCount; i++) {
      const yOff = (i - 1) * tileSize * 0.25 + (subRng.next() - 0.5) * tileSize * 0.1;
      const rx = tileSize * (0.12 + subRng.next() * 0.12);
      const ry = tileSize * (0.14 + subRng.next() * 0.1);

      ctx.fillStyle = i % 2 === 0 ? 'rgba(63, 98, 18, 0.58)' : 'rgba(101, 163, 13, 0.45)';
      ctx.beginPath();
      ctx.ellipse(edgeX - tileSize * 0.02, yOff, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Filament mycélien rampant le long de la cloison vers l'intérieur de l'alcôve
      ctx.strokeStyle = 'rgba(132, 204, 22, 0.52)';
      ctx.lineWidth = Math.max(0.9, tileSize * 0.038);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(edgeX + tileSize * 0.05, yOff);
      ctx.quadraticCurveTo(
        edgeX - tileSize * 0.08,
        yOff + (subRng.next() - 0.5) * tileSize * 0.18,
        edgeX - tileSize * (0.16 + subRng.next() * 0.1),
        yOff + (subRng.next() - 0.5) * tileSize * 0.14,
      );
      ctx.stroke();
    }

    ctx.restore();
  }

  // 2. Flaques de spores fongiques et filaments verts autour de l'entrée (coursives adjacentes)
  for (const patch of data.floorPatches) {
    const key = `${patch.x},${patch.y}`;
    if (fireTiles[key]) continue;
    if (blackBoxPos && blackBoxPos.x === patch.x && blackBoxPos.y === patch.y) continue;

    const subRng = createRng(patch.variantSeed);
    const px = patch.x * tileSize;
    const py = patch.y * tileSize;
    const cx = (patch.x + 0.5) * tileSize;
    const cy = (patch.y + 0.5) * tileSize;
    const angle = dirToAngle(patch.fromDir);

    ctx.save();
    const clipPad = Math.max(2, tileSize * 0.05);
    ctx.beginPath();
    ctx.rect(
      px + clipPad,
      py + clipPad,
      Math.max(2, tileSize - clipPad * 2),
      Math.max(2, tileSize - clipPad * 2),
    );
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate(angle);

    const alphaScale = patch.dist === 1 ? 1 : 0.72;
    const poolRadius = tileSize * (patch.dist === 1 ? 0.28 : 0.2) * patch.intensity;

    // Flaque principale de spores vertes côté entrée (+X pointe vers la brèche d'origine)
    const poolX = tileSize * (patch.dist === 1 ? 0.18 : 0.08);
    const poolY = (subRng.next() - 0.5) * tileSize * 0.24;

    ctx.fillStyle = `rgba(63, 98, 18, ${0.42 * alphaScale})`;
    ctx.beginPath();
    ctx.ellipse(poolX, poolY, poolRadius * 1.25, poolRadius * 0.9, 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(101, 163, 13, ${0.38 * alphaScale})`;
    ctx.beginPath();
    ctx.ellipse(
      poolX - tileSize * 0.04,
      poolY + tileSize * 0.02,
      poolRadius * 0.85,
      poolRadius * 0.62,
      -0.3,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Reflet bioluminescent du mycélium
    ctx.fillStyle = `rgba(190, 242, 100, ${0.34 * alphaScale})`;
    ctx.beginPath();
    ctx.ellipse(
      poolX - tileSize * 0.06,
      poolY - tileSize * 0.02,
      Math.max(1, poolRadius * 0.34),
      Math.max(0.8, poolRadius * 0.2),
      -0.4,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Vrilles / filaments d'infestation rampant depuis le seuil vers la case
    const tendrils = patch.dist === 1 ? 3 : 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < tendrils; i++) {
      const startY = (i - (tendrils - 1) / 2) * tileSize * 0.22 + (subRng.next() - 0.5) * tileSize * 0.08;
      const startX = tileSize * 0.44;
      const midX = tileSize * (0.05 + subRng.next() * 0.16);
      const midY = startY + (subRng.next() - 0.5) * tileSize * 0.22;
      const endX = -tileSize * (0.08 + subRng.next() * (patch.dist === 1 ? 0.26 : 0.16));
      const endY = midY + (subRng.next() - 0.5) * tileSize * 0.18;

      ctx.strokeStyle = `rgba(101, 163, 13, ${0.52 * alphaScale})`;
      ctx.lineWidth = Math.max(1, tileSize * 0.042);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(midX, midY, endX, endY);
      ctx.stroke();

      // Spore / nodule vert au bout du filament
      ctx.fillStyle = `rgba(163, 230, 53, ${0.55 * alphaScale})`;
      ctx.beginPath();
      ctx.arc(endX, endY, Math.max(1, tileSize * 0.038), 0, Math.PI * 2);
      ctx.fill();
    }

    // Gouttelettes fongiques dispersées
    const drops = patch.dist === 1 ? 4 : 3;
    for (let i = 0; i < drops; i++) {
      const dx = (subRng.next() - 0.5) * tileSize * 0.72;
      const dy = (subRng.next() - 0.5) * tileSize * 0.72;
      const dr = Math.max(0.9, tileSize * (0.025 + subRng.next() * 0.032));
      ctx.fillStyle =
        i % 2 === 0
          ? `rgba(132, 204, 22, ${0.48 * alphaScale})`
          : `rgba(77, 124, 15, ${0.52 * alphaScale})`;
      ctx.beginPath();
      ctx.arc(dx, dy, dr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

/**
 * Dessine une zone d'ombre et des paires d'yeux sporulés bioluminescents
 * tapis dans l'obscurité pour une brèche désactivée (verrouillée en LdV ou inactive).
 */
export function drawDisabledEntryEyes(
  ctx: CanvasRenderingContext2D,
  entry: EntryPointVisual,
  tileSize: number,
  now: number,
  reducedMotion = false,
): void {
  const cx = (entry.x + 0.5) * tileSize;
  const cy = (entry.y + 0.5) * tileSize;
  const lookAngle = dirToAngle(entry.dirs[0] ?? 2);

  // Même animation de lueur et de clignement pour tous les points de spawn désactivés
  const blinkCycle = (now % 3800) / 3800;
  const isBlinking = !reducedMotion && blinkCycle >= 0.93 && blinkCycle <= 0.975;
  const pulse = reducedMotion ? 0.92 : 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(now / 420));

  ctx.save();
  ctx.translate(cx, cy);

  // Ombre profonde au cœur de l'entrée pour évoquer la brèche obscure
  const shadow = ctx.createRadialGradient(0, 0, tileSize * 0.05, 0, 0, tileSize * 0.46);
  shadow.addColorStop(0, 'rgba(2, 4, 10, 0.95)');
  shadow.addColorStop(0.68, 'rgba(8, 18, 6, 0.84)');
  shadow.addColorStop(1, 'rgba(16, 32, 10, 0.2)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(0, 0, tileSize * 0.46, 0, Math.PI * 2);
  ctx.fill();

  if (!isBlinking) {
    // 2 paires d'yeux contaminés brillant ensemble dans l'obscurité
    const pairs = [
      { forward: 0.06, side: -0.08, gap: 0.14, rx: 0.068, ry: 0.035, alpha: 1 },
      { forward: -0.14, side: 0.11, gap: 0.11, rx: 0.052, ry: 0.027, alpha: 0.82 },
    ] as const;

    for (const pair of pairs) {
      const offsetForward = pair.forward * tileSize;
      const offsetSide = pair.side * tileSize;
      const px = Math.cos(lookAngle) * offsetForward - Math.sin(lookAngle) * offsetSide;
      const py = Math.sin(lookAngle) * offsetForward + Math.cos(lookAngle) * offsetSide;

      const eyeGap = Math.max(2.2, tileSize * pair.gap);
      const eyeRx = Math.max(1.1, tileSize * pair.rx);
      const eyeRy = Math.max(0.7, tileSize * pair.ry);
      const shimmer = pulse * pair.alpha;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(lookAngle);

      for (const side of [-1, 1] as const) {
        const ey = side * (eyeGap * 0.5);
        const tilt = side * -0.28;

        // Halo lumineux vert acide autour de l'œil dans le noir
        ctx.fillStyle = `rgba(132, 204, 22, ${0.44 * shimmer})`;
        ctx.beginPath();
        ctx.arc(0, ey, eyeRx * 2.05, 0, Math.PI * 2);
        ctx.fill();

        // Œil infecté du Sporulé
        ctx.fillStyle = `rgba(190, 242, 100, ${0.96 * shimmer})`;
        ctx.beginPath();
        ctx.ellipse(0, ey, eyeRx, eyeRy, tilt, 0, Math.PI * 2);
        ctx.fill();

        // Éclat lumineux central
        ctx.fillStyle = `rgba(255, 255, 255, ${0.95 * shimmer})`;
        ctx.beginPath();
        ctx.arc(eyeRx * 0.15, ey, Math.max(0.55, eyeRy * 0.55), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Dessine la case de brèche fongique : lit de spores vertes, filaments de mycélium
 * et soit flèche(s) directionnelle(s) vert acide, soit des yeux tapis dans l'ombre
 * lorsque la brèche est désactivée.
 */
export function drawEntryTileVisual(
  ctx: CanvasRenderingContext2D,
  entry: EntryPointVisual,
  tileSize: number,
  now: number,
  reducedMotion = false,
  disabled = false,
): void {
  const cx = (entry.x + 0.5) * tileSize;
  const cy = (entry.y + 0.5) * tileSize;
  const subRng = createRng(entry.variantSeed);

  ctx.save();
  ctx.translate(cx, cy);

  // Halo organique vert au sol de la brèche
  const aura = ctx.createRadialGradient(0, 0, tileSize * 0.06, 0, 0, tileSize * 0.48);
  aura.addColorStop(0, disabled ? 'rgba(63, 98, 18, 0.24)' : 'rgba(132, 204, 22, 0.34)');
  aura.addColorStop(0.65, disabled ? 'rgba(26, 46, 5, 0.16)' : 'rgba(77, 124, 15, 0.22)');
  aura.addColorStop(1, 'rgba(26, 46, 5, 0.04)');
  ctx.fillStyle = aura;
  ctx.fillRect(-tileSize * 0.46, -tileSize * 0.46, tileSize * 0.92, tileSize * 0.92);

  // Petites flaques & gouttes de spores vertes sur les bords de la brèche
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + subRng.next() * 0.6;
    const dist = tileSize * (0.24 + subRng.next() * 0.14);
    const r = Math.max(1.2, tileSize * (0.055 + subRng.next() * 0.045));
    ctx.fillStyle = i % 2 === 0 ? 'rgba(101, 163, 13, 0.55)' : 'rgba(163, 230, 53, 0.42)';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, r, 0, Math.PI * 2);
    ctx.fill();
  }

  if (disabled) {
    ctx.restore();
    drawDisabledEntryEyes(ctx, entry, tileSize, now, reducedMotion);
    return;
  }

  // Flèche(s) vert acide orientée(s) vers chaque bord praticable en contact
  const pulse = reducedMotion ? 1 : 0.88 + 0.12 * Math.sin(now / 380 + entry.x + entry.y);

  if (entry.dirs.length === 1) {
    ctx.save();
    ctx.rotate(dirToAngle(entry.dirs[0]));

    const r = tileSize * 0.34;
    ctx.beginPath();
    ctx.moveTo(-r * 0.82, -r * 0.24);
    ctx.lineTo(r * 0.08, -r * 0.24);
    ctx.lineTo(r * 0.08, -r * 0.6);
    ctx.lineTo(r * 0.92, 0);
    ctx.lineTo(r * 0.08, r * 0.6);
    ctx.lineTo(r * 0.08, r * 0.24);
    ctx.lineTo(-r * 0.82, r * 0.24);
    ctx.lineTo(-r * 0.56, 0);
    ctx.closePath();

    ctx.fillStyle = `rgba(163, 230, 53, ${0.92 * pulse})`;
    ctx.fill();
    ctx.strokeStyle = '#1a2e05';
    ctx.lineWidth = Math.max(1.2, tileSize * 0.045);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(r * 0.2, -r * 0.34);
    ctx.lineTo(r * 0.72, 0);
    ctx.lineTo(r * 0.2, r * 0.34);
    ctx.strokeStyle = `rgba(236, 252, 203, ${0.75 * pulse})`;
    ctx.lineWidth = Math.max(0.8, tileSize * 0.025);
    ctx.stroke();
    ctx.restore();
  } else {
    // Plusieurs bords en contact : noyau central + une flèche par direction d'accès
    ctx.fillStyle = `rgba(101, 163, 13, ${0.9 * pulse})`;
    ctx.strokeStyle = '#1a2e05';
    ctx.lineWidth = Math.max(1, tileSize * 0.04);
    ctx.beginPath();
    ctx.arc(0, 0, tileSize * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    for (const d of entry.dirs) {
      ctx.save();
      ctx.rotate(dirToAngle(d));

      const startX = tileSize * 0.06;
      const tipX = tileSize * 0.43;
      const headBackX = tileSize * 0.22;
      const shaftHalf = tileSize * 0.065;
      const headHalf = tileSize * 0.165;

      ctx.beginPath();
      ctx.moveTo(startX, -shaftHalf);
      ctx.lineTo(headBackX, -shaftHalf);
      ctx.lineTo(headBackX, -headHalf);
      ctx.lineTo(tipX, 0);
      ctx.lineTo(headBackX, headHalf);
      ctx.lineTo(headBackX, shaftHalf);
      ctx.lineTo(startX, shaftHalf);
      ctx.closePath();

      ctx.fillStyle = `rgba(163, 230, 53, ${0.92 * pulse})`;
      ctx.fill();
      ctx.strokeStyle = '#1a2e05';
      ctx.lineWidth = Math.max(1, tileSize * 0.036);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(headBackX + tileSize * 0.04, -headHalf * 0.58);
      ctx.lineTo(tipX - tileSize * 0.05, 0);
      ctx.lineTo(headBackX + tileSize * 0.04, headHalf * 0.58);
      ctx.strokeStyle = `rgba(236, 252, 203, ${0.75 * pulse})`;
      ctx.lineWidth = Math.max(0.8, tileSize * 0.022);
      ctx.stroke();

      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Dessine une brèche scellée (barricade d'acier soudée en croix + loquet cyan/acier) :
 * visuellement distincte d'une brèche active verte et lisible même en mode épuré.
 */
export function drawSealedEntryVisual(
  ctx: CanvasRenderingContext2D,
  entry: Pick<EntryPointVisual, 'x' | 'y'>,
  tileSize: number,
  cleanMode = false,
): void {
  const cx = (entry.x + 0.5) * tileSize;
  const cy = (entry.y + 0.5) * tileSize;
  const half = tileSize * 0.42;

  ctx.save();
  ctx.translate(cx, cy);

  // Plaque d'obturation métallique sombre
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = Math.max(1.4, tileSize * 0.045);
  ctx.fillRect(-half, -half, half * 2, half * 2);
  ctx.strokeRect(-half, -half, half * 2, half * 2);

  // Deux poutrelles soudées en X
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = Math.max(2.2, tileSize * 0.11);
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(-half * 0.82, -half * 0.82);
  ctx.lineTo(half * 0.82, half * 0.82);
  ctx.moveTo(half * 0.82, -half * 0.82);
  ctx.lineTo(-half * 0.82, half * 0.82);
  ctx.stroke();

  // Cordon de soudure cyan/acier sur les poutrelles
  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = Math.max(1, tileSize * 0.03);
  ctx.beginPath();
  ctx.moveTo(-half * 0.78, -half * 0.78);
  ctx.lineTo(half * 0.78, half * 0.78);
  ctx.moveTo(half * 0.78, -half * 0.78);
  ctx.lineTo(-half * 0.78, half * 0.78);
  ctx.stroke();

  // Verrou central (reste net même en mode épuré)
  const lockR = Math.max(4, tileSize * (cleanMode ? 0.17 : 0.19));
  ctx.fillStyle = '#0369a1';
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = Math.max(1.2, tileSize * 0.038);
  ctx.beginPath();
  ctx.arc(0, 0, lockR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Barre horizontale de verrouillage « scellé »
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-lockR * 0.5, -lockR * 0.2, lockR, lockR * 0.42);

  ctx.restore();
}
