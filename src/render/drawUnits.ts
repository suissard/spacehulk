import { dirToAngle, getSelectedMarine } from '../game/board';
import { getMeleeWinChance } from '../game/combat';
import {
  computeAllEnemyThreats,
  getMeleeTargetForMarine,
  hasLineOfSight,
} from '../game/pathfinding';
import type { AllEnemyThreats, GameState, Marine } from '../game/types';
import { drawBoardLayers } from './drawBoard';
import { applyShakeTransform, drawEffects, type RenderAnimState } from './effects';

export function drawBlips(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  anim: RenderAnimState,
  tileSize: number,
  now: number,
): void {
  const pulse = 0.26 + 0.08 * Math.sin(now / 200);
  for (const b of state.blips) {
    if (!b.alive) continue;
    const pos = anim.positions[b.id] ?? { x: b.x, y: b.y };
    const cx = (pos.x + 0.5) * tileSize;
    const cy = (pos.y + 0.5) * tileSize;

    ctx.save();
    ctx.fillStyle = 'rgba(34, 197, 94, 0.28)';
    ctx.beginPath();
    ctx.arc(cx, cy, tileSize * (pulse + 0.12), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(cx, cy, tileSize * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#052e16';
    ctx.font = `bold ${Math.max(8, Math.floor(tileSize * 0.3))}px Orbitron`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx, cy);
    ctx.restore();
  }
}

export function drawGenestealer(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  tileSize: number,
): void {
  const cx = (rx + 0.5) * tileSize;
  const cy = (ry + 0.5) * tileSize;
  const r = tileSize * 0.34;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#581c87';
  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Griffes stylisées
  ctx.strokeStyle = '#e9d5ff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, -r * 0.4);
  ctx.lineTo(r * 0.5, r * 0.4);
  ctx.moveTo(r * 0.5, -r * 0.4);
  ctx.lineTo(-r * 0.5, r * 0.4);
  ctx.stroke();
  ctx.restore();
}

export function drawTerminator(
  ctx: CanvasRenderingContext2D,
  m: Marine,
  rx: number,
  ry: number,
  angle: number,
  tileSize: number,
  isSelected: boolean,
  isThreatened: boolean,
  now: number,
): void {
  const cx = (rx + 0.5) * tileSize;
  const cy = (ry + 0.5) * tileSize;
  const r = tileSize * 0.36;

  ctx.save();
  ctx.translate(cx, cy);

  // Alerte rouge si le Terminator est à portée d'attaque d'un Genestealer
  if (isThreatened) {
    const dangerPulse = 0.65 + 0.35 * Math.sin(now / 160);
    ctx.fillStyle = `rgba(239, 68, 68, ${0.22 * dangerPulse})`;
    ctx.fillRect(-tileSize * 0.46, -tileSize * 0.46, tileSize * 0.92, tileSize * 0.92);

    ctx.fillStyle = `rgba(239, 68, 68, ${dangerPulse})`;
    ctx.shadowColor = '#ef4444';
    ctx.shadowBlur = 8;
    ctx.fillRect(
      -tileSize * 0.42,
      tileSize * 0.34,
      tileSize * 0.84,
      Math.max(3, tileSize * 0.12),
    );
    ctx.shadowBlur = 0;
  }

  // Halo de sélection
  if (isSelected) {
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 3.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Cône de vision discret
  ctx.fillStyle = m.overwatch ? 'rgba(245, 158, 11, 0.25)' : 'rgba(239, 68, 68, 0.10)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, tileSize * 0.85, angle - Math.PI / 4, angle + Math.PI / 4);
  ctx.closePath();
  ctx.fill();

  // Armure Terminator Blood Angels
  ctx.fillStyle = m.isFlamer ? '#c2410c' : '#b91c1c';
  ctx.strokeStyle = m.role === 'SERGEANT' ? '#fbbf24' : '#fca5a5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Flèche directionnelle (arme)
  ctx.save();
  ctx.rotate(angle);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(r + 3, 0);
  ctx.lineTo(r - 4, -4);
  ctx.lineTo(r - 4, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Initiale du Marine (L, Z, G, D, N)
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.max(9, Math.floor(tileSize * 0.34))}px Orbitron`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(m.code, 0, 1);

  // Pastille d'état (Alerte / Enrayé / Garde / CAT)
  let badgeBg: string | null = null;
  if (m.jammed) badgeBg = '#f59e0b';
  else if (m.overwatch) badgeBg = '#0284c7';
  else if (m.guard) badgeBg = '#2563eb';
  else if (m.hasCat) badgeBg = '#06b6d4';

  if (badgeBg) {
    ctx.fillStyle = badgeBg;
    ctx.beginPath();
    ctx.arc(r * 0.75, -r * 0.75, Math.max(5, tileSize * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawTargetBadges(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  anim: RenderAnimState,
  tileSize: number,
): void {
  const selMarine = getSelectedMarine(state);
  if (state.phase !== 'MARINES' || !selMarine || state.isAnimating) return;

  const meleeTarget = getMeleeTargetForMarine(state, selMarine);
  const meleePct = getMeleeWinChance(selMarine);

  for (const s of state.stealers) {
    if (!s.alive) continue;
    let badgeText: string | null = null;
    let badgeColor = '#ef4444';

    if (meleeTarget && meleeTarget.id === s.id && selMarine.ap >= 1) {
      badgeText = `⚔${meleePct}%`;
      badgeColor = '#f59e0b';
    } else if (
      state.targetMode === 'FLAMER' &&
      hasLineOfSight(state, selMarine.x, selMarine.y, selMarine.dir, s.x, s.y, 12)
    ) {
      badgeText = '🔥83%';
      badgeColor = '#f97316';
    } else if (
      !selMarine.isFlamer &&
      !selMarine.jammed &&
      selMarine.ap >= 1 &&
      hasLineOfSight(state, selMarine.x, selMarine.y, selMarine.dir, s.x, s.y, 18)
    ) {
      const isSustained = selMarine.sustainedTarget === s.id;
      badgeText = isSustained ? '56%' : '31%';
      badgeColor = isSustained ? '#22c55e' : '#ef4444';
    }

    if (badgeText) {
      const pos = anim.positions[s.id] ?? { x: s.x, y: s.y };
      const px = (pos.x + 0.5) * tileSize;
      const py = pos.y * tileSize - 2;
      ctx.save();
      const fontSize = Math.max(8, Math.floor(tileSize * 0.28));
      ctx.font = `bold ${fontSize}px Orbitron`;
      const tw = ctx.measureText(badgeText).width + 6;
      const th = fontSize + 4;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.strokeStyle = badgeColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px - tw / 2, py - th / 2, tw, th, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, px, py + 0.5);
      ctx.restore();
    }
  }
}

export function renderGameCanvas(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  state: GameState,
  anim: RenderAnimState,
  tileSize: number,
  now: number,
): void {
  if (!state.grid || state.grid.length === 0) return;

  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  ctx.save();
  applyShakeTransform(ctx, state, now);

  const threats: AllEnemyThreats =
    state.showEnemyRange && state.started
      ? computeAllEnemyThreats(state)
      : {
          stealerTiles: new Set<string>(),
          blipTiles: new Set<string>(),
          threatenedMarineIds: new Set<string>(),
        };

  drawBoardLayers(ctx, canvasWidth, canvasHeight, state, anim, threats, tileSize, now);

  // 6. Blips
  drawBlips(ctx, state, anim, tileSize, now);

  // 7. Genestealers
  for (const s of state.stealers) {
    if (!s.alive) continue;
    const pos = anim.positions[s.id] ?? { x: s.x, y: s.y };
    drawGenestealer(ctx, pos.x, pos.y, tileSize);
  }

  // 8. Terminators Blood Angels
  const selMarine = getSelectedMarine(state);
  for (const m of state.marines) {
    if (!m.alive) continue;
    const pos = anim.positions[m.id] ?? { x: m.x, y: m.y };
    const angle = anim.angles[m.id] ?? dirToAngle(m.dir);
    const isThreatened = threats.threatenedMarineIds.has(m.id);
    drawTerminator(
      ctx,
      m,
      pos.x,
      pos.y,
      angle,
      tileSize,
      Boolean(selMarine && m.id === selMarine.id),
      isThreatened,
      now,
    );
  }

  // 8b. Badges de pourcentage au-dessus des cibles valides
  drawTargetBadges(ctx, state, anim, tileSize);

  // 9. Effets visuels animés
  drawEffects(ctx, state, tileSize, now);

  ctx.restore();
}
