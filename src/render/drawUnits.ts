import { dirToAngle, getSelectedMarine } from '../game/board';
import { getActionCost } from '../game/actions';
import { getBolterHitChance, getFlamerKillChance, getMeleeWinChance } from '../game/combat';
import { selectEnemyThreats } from '../game/derived';
import {
  getMeleeTargetForMarine,
  hasLineOfSight,
} from '../game/pathfinding';
import { RULES } from '../game/rules';
import type { AllEnemyThreats, Direction, GameState, Marine } from '../game/types';
import { getMarineStatusInfo } from '../utils/uxHelpers';
import { drawBoardLayers } from './drawBoard';
import {
  applyShakeTransform,
  createVisualTimeline,
  drawClickFeedback,
  drawEffects,
  type RenderAnimState,
  type RenderUiOverlay,
} from './effects';
import {
  computeSpriteDrawRect,
  getUnitSpriteStore,
  normalizeAngleDelta,
  type UnitSpriteStore,
} from './sprites';

export function drawBlips(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  anim: RenderAnimState,
  tileSize: number,
  now: number,
  reducedMotion = false,
): void {
  const pulse = reducedMotion ? 0.3 : 0.26 + 0.08 * Math.sin(now / 200);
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
  dir: Direction = 2,
  sprites: UnitSpriteStore = getUnitSpriteStore(),
): void {
  const frame = sprites.getFrame('genestealer', dir);
  if (frame) {
    const rect = computeSpriteDrawRect(rx, ry, tileSize);
    ctx.drawImage(frame, rect.x, rect.y, rect.size, rect.size);
    return;
  }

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
  reducedMotion = false,
  sprites: UnitSpriteStore = getUnitSpriteStore(),
  variantKey?: string | null,
): void {
  const cx = (rx + 0.5) * tileSize;
  const cy = (ry + 0.5) * tileSize;
  const r = tileSize * 0.36;

  ctx.save();
  ctx.translate(cx, cy);

  // Alerte rouge si le Terminator est à portée d'attaque d'un Genestealer
  if (isThreatened) {
    const dangerPulse = reducedMotion ? 0.8 : 0.65 + 0.35 * Math.sin(now / 160);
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

  // Halo de sélection haute lisibilité (lisible à 1 m)
  if (isSelected) {
    const selPulse = reducedMotion ? 1 : 0.72 + 0.28 * Math.sin(now / 220);
    ctx.fillStyle = `rgba(251, 191, 36, ${0.16 * selPulse})`;
    ctx.beginPath();
    ctx.arc(0, 0, r + Math.max(5, tileSize * 0.16), 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, r + 3.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Cône de vision
  ctx.fillStyle = m.overwatch
    ? 'rgba(245, 158, 11, 0.26)'
    : isSelected
      ? 'rgba(251, 191, 36, 0.18)'
      : 'rgba(239, 68, 68, 0.10)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, tileSize * 0.85, angle - Math.PI / 4, angle + Math.PI / 4);
  ctx.closePath();
  ctx.fill();

  const frame = variantKey
    ? sprites.getFrame('terminator', m.dir, variantKey)
    : sprites.getFrame('terminator', m.dir);
  if (frame) {
    // Sprite pré-rasterisé (4 orientations en cache) avec rotation résiduelle pendant la transition
    const rect = computeSpriteDrawRect(rx, ry, tileSize);
    const half = rect.size / 2;
    const residual = normalizeAngleDelta(angle - dirToAngle(m.dir));
    if (Math.abs(residual) >= 0.005) {
      ctx.save();
      ctx.rotate(residual);
      ctx.drawImage(frame, -half, -half, rect.size, rect.size);
      ctx.restore();
    } else {
      ctx.drawImage(frame, -half, -half, rect.size, rect.size);
    }

    // Pastille d'initiale (coin supérieur gauche) pour préserver l'identification sans masquer le sprite
    const codeBadgeR = Math.max(4, tileSize * 0.14);
    const codeX = -tileSize * 0.34;
    const codeY = -tileSize * 0.34;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle =
      m.role === 'SERGEANT' ? '#fbbf24' : m.isFlamer ? '#f97316' : '#fca5a5';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(codeX, codeY, codeBadgeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.max(6, Math.floor(codeBadgeR * 1.3))}px Orbitron`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(m.code, codeX, codeY + 0.5);
  } else {
    // Repli procédural : armure Terminator Blood Angels + flèche directionnelle + initiale centrée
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
    ctx.moveTo(r + 3.5, 0);
    ctx.lineTo(r - 4, -4.5);
    ctx.lineTo(r - 4, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Initiale du Marine (L, Z, G, D, N)
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.max(9, Math.floor(tileSize * 0.34))}px Orbitron`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(m.code, 0, 1);
  }

  // Pastille d'état accessible (couleur + lettre : !, A, G, C)
  const statusInfo = getMarineStatusInfo(m);
  if (statusInfo.canvasColor) {
    const badgeR = Math.max(6, tileSize * 0.2);
    const bx = r * 0.78;
    const by = -r * 0.78;
    ctx.fillStyle = statusInfo.canvasColor;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (statusInfo.canvasSymbol && tileSize >= 18) {
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.max(7, Math.floor(badgeR * 1.25))}px Orbitron`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(statusInfo.canvasSymbol, bx, by + 0.5);
    }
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

    if (meleeTarget && meleeTarget.id === s.id && selMarine.ap >= getActionCost('MELEE')) {
      badgeText = `⚔${meleePct}%`;
      badgeColor = '#f59e0b';
    } else if (
      state.targetMode === 'FLAMER' &&
      hasLineOfSight(state, selMarine.x, selMarine.y, selMarine.dir, s.x, s.y, RULES.flamerRange)
    ) {
      badgeText = `🔥${getFlamerKillChance()}%`;
      badgeColor = '#f97316';
    } else if (
      !selMarine.isFlamer &&
      !selMarine.jammed &&
      selMarine.ap >= getActionCost('SHOOT') &&
      hasLineOfSight(state, selMarine.x, selMarine.y, selMarine.dir, s.x, s.y, RULES.bolterRange)
    ) {
      const isSustained = selMarine.sustainedTarget === s.id;
      badgeText = `${getBolterHitChance(isSustained)}%`;
      badgeColor = isSustained ? '#22c55e' : '#ef4444';
    }

    if (badgeText) {
      const pos = anim.positions[s.id] ?? { x: s.x, y: s.y };
      const cx = (pos.x + 0.5) * tileSize;
      const cy = (pos.y + 0.5) * tileSize;

      // Réticule autour de la cible valide
      ctx.save();
      ctx.strokeStyle = badgeColor;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(cx, cy, tileSize * 0.44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Badge de probabilité
      const py = pos.y * tileSize - 2;
      const fontSize = Math.max(8, Math.floor(tileSize * 0.28));
      ctx.font = `bold ${fontSize}px Orbitron`;
      const tw = ctx.measureText(badgeText).width + 6;
      const th = fontSize + 4;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.strokeStyle = badgeColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(cx - tw / 2, py - th / 2, tw, th, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, cx, py + 0.5);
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
  overlay?: RenderUiOverlay,
  sprites: UnitSpriteStore = getUnitSpriteStore(),
): void {
  if (!state.grid || state.grid.length === 0) return;

  const reducedMotion = overlay?.reducedMotion ?? false;
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  ctx.save();
  const visuals = overlay?.visuals ?? createVisualTimeline();
  applyShakeTransform(ctx, visuals, now, reducedMotion);

  const threats: AllEnemyThreats =
    state.showEnemyRange && state.started
      ? selectEnemyThreats(state)
      : {
          stealerTiles: new Set<string>(),
          blipTiles: new Set<string>(),
          threatenedMarineIds: new Set<string>(),
        };

  drawBoardLayers(ctx, canvasWidth, canvasHeight, state, anim, threats, tileSize, now, overlay);

  // 6. Blips
  drawBlips(ctx, state, anim, tileSize, now, reducedMotion);

  // 7. Genestealers
  for (const s of state.stealers) {
    if (!s.alive) continue;
    const pos = anim.positions[s.id] ?? { x: s.x, y: s.y };
    drawGenestealer(ctx, pos.x, pos.y, tileSize, s.dir, sprites);
  }

  // 8. Terminators Blood Angels (ou personnalisés via l'Atelier de peinture)
  const selMarine = getSelectedMarine(state);
  const variantKeys = overlay?.terminatorVariantKeys;
  for (const m of state.marines) {
    if (!m.alive) continue;
    const pos = anim.positions[m.id] ?? { x: m.x, y: m.y };
    const angle = anim.angles[m.id] ?? dirToAngle(m.dir);
    const isThreatened = threats.threatenedMarineIds.has(m.id);
    const variantKey = variantKeys ? variantKeys[m.code] : null;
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
      reducedMotion,
      sprites,
      variantKey,
    );
  }

  // 8b. Réticules et badges de pourcentage au-dessus des cibles valides
  drawTargetBadges(ctx, state, anim, tileSize);

  // 9. Effets visuels animés & retour de clic plateau
  drawEffects(ctx, visuals.effects, tileSize, now);
  drawClickFeedback(ctx, overlay?.clickFeedback ?? null, tileSize, now, reducedMotion);

  ctx.restore();
}
