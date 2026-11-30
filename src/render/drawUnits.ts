import { dirToAngle, getSelectedMarine, getSpendableAp } from '../game/board';
import { canMarineAct, getActionCost } from '../game/actions';
import {
  UNIT_PRESETS,
  type ResolvedUnitComposition,
} from '../game/catalog';
import {
  getFlamerKillChance,
  getMeleeOdds,
  getRangedHitChance,
  getRangedWeapon,
} from '../game/combat';
import { selectEnemyThreats } from '../game/derived';
import {
  getMeleeTargetForMarine,
  hasLineOfSight,
  isDirectlyInFront,
} from '../game/pathfinding';
import { RULES } from '../game/rules';
import type { AllEnemyThreats, Direction, GameState, Marine, MarineRole } from '../game/types';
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
  orientationToAngleIndex,
  type UnitSpriteStore,
} from './sprites';
import {
  drawProceduralComposedUnit,
  makeUnitCompositionAngleKeys,
} from './unitComposer';

const BROODLORD_ANGLE_KEYS = makeUnitCompositionAngleKeys(UNIT_PRESETS.broodlord, null);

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
  composedAngleKey?: string | null,
): void {
  const frame =
    (composedAngleKey ? sprites.getComposedFrame?.(composedAngleKey) : null) ??
    sprites.getFrame('genestealer', dir);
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

/** Couleur d'identification de chaque équipement (pastille d'initiale). */
export const ROLE_COLORS: Record<MarineRole, string> = {
  SERGEANT: '#fbbf24',
  FLAMER: '#f97316',
  ASSAULT_CANNON: '#38bdf8',
  CLAWS: '#22d3ee',
  HAMMER: '#818cf8',
  LIBRARIAN: '#c084fc',
  MARINE: '#fca5a5',
};

/** Pictogramme d'équipement affiché sous la figurine (aucun pour le Fulgurant standard). */
export const ROLE_GLYPHS: Partial<Record<MarineRole, string>> = {
  SERGEANT: '★',
  FLAMER: '♨',
  ASSAULT_CANNON: '⊕',
  CLAWS: '≋',
  HAMMER: 'T',
  LIBRARIAN: 'Ψ',
};

/** Aura et pastille « α » du Genestealer Alpha. */
export function drawBroodlordAura(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  tileSize: number,
  now: number,
  reducedMotion = false,
): void {
  const cx = (rx + 0.5) * tileSize;
  const cy = (ry + 0.5) * tileSize;
  const pulse = reducedMotion ? 0.5 : 0.4 + 0.2 * Math.sin(now / 240);
  ctx.save();
  ctx.fillStyle = `rgba(250, 204, 21, ${pulse * 0.45})`;
  ctx.beginPath();
  ctx.arc(cx, cy, tileSize * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.stroke();
  const br = Math.max(5, tileSize * 0.15);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(cx + tileSize * 0.32, cy - tileSize * 0.32, br, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#422006';
  ctx.font = `bold ${Math.max(7, Math.floor(br * 1.4))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('α', cx + tileSize * 0.32, cy - tileSize * 0.32 + 0.5);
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
  cleanMode = false,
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

    // Pastille d'initiale (coin supérieur gauche) — masquée en mode épuré (visible dans SquadBar)
    if (!cleanMode) {
      const codeBadgeR = Math.max(4, tileSize * 0.14);
      const codeX = -tileSize * 0.34;
      const codeY = -tileSize * 0.34;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = ROLE_COLORS[m.role] ?? '#fca5a5';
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
    }
  } else {
    // Repli procédural : armure Terminator Blood Angels + flèche directionnelle + initiale centrée
    ctx.fillStyle = m.isFlamer ? '#c2410c' : '#b91c1c';
    ctx.strokeStyle = ROLE_COLORS[m.role] ?? '#fca5a5';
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

    // Initiale du Marine (L, Z, G, D, N) — masquée en mode épuré
    if (!cleanMode) {
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.max(9, Math.floor(tileSize * 0.34))}px Orbitron`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.code, 0, 1);
    }
  }

  // Pictogramme d'équipement (coin inférieur gauche) — masqué en mode épuré
  const glyph = ROLE_GLYPHS[m.role];
  if (!cleanMode && glyph && tileSize >= 18) {
    const gr = Math.max(4, tileSize * 0.13);
    const gx = -tileSize * 0.34;
    const gy = tileSize * 0.32;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = ROLE_COLORS[m.role];
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ROLE_COLORS[m.role];
    ctx.font = `bold ${Math.max(6, Math.floor(gr * 1.4))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, gx, gy + 0.5);
  }

  // Activation en cours (activation séquentielle) : anneau vert discontinu
  if (m.activation === 'ACTIVE' && !isSelected) {
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Pastille d'état accessible (couleur + lettre : !, A, G, C)
  // En mode épuré, seul le porteur du C.A.T. (objectif de mission) garde un repère discret.
  const statusInfo = getMarineStatusInfo(m);
  if (statusInfo.canvasColor && (!cleanMode || m.hasCat)) {
    const badgeR = cleanMode ? Math.max(4, tileSize * 0.14) : Math.max(6, tileSize * 0.2);
    const bx = r * 0.78;
    const by = -r * 0.78;
    ctx.fillStyle = statusInfo.canvasColor;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (!cleanMode && statusInfo.canvasSymbol && tileSize >= 18) {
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
  cleanMode = false,
): void {
  const selMarine = getSelectedMarine(state);
  if (!selMarine || !canMarineAct(state)) return;

  const meleeTarget = getMeleeTargetForMarine(state, selMarine);
  const budget = getSpendableAp(state, selMarine);
  const weapon = getRangedWeapon(selMarine);
  const canShoot =
    (weapon === 'STORM_BOLTER' || (weapon === 'ASSAULT_CANNON' && selMarine.ammo > 0)) &&
    !selMarine.jammed &&
    budget >= getActionCost('SHOOT');

  for (const s of state.stealers) {
    if (!s.alive) continue;
    let badgeText: string | null = null;
    let badgeColor = '#ef4444';

    if (
      state.targetMode === 'FLAMER' &&
      hasLineOfSight(state, selMarine.x, selMarine.y, selMarine.dir, s.x, s.y, RULES.flamerRange)
    ) {
      badgeText = s.broodlord ? '🔥 immunisé' : `🔥${getFlamerKillChance()}%`;
      badgeColor = '#f97316';
    } else if (meleeTarget && meleeTarget.id === s.id && budget >= getActionCost('MELEE')) {
      const odds = getMeleeOdds({
        marine: selMarine,
        marineAttacks: true,
        marineFront: true,
        stealerFront: isDirectlyInFront(state, s.x, s.y, s.dir, selMarine.x, selMarine.y),
        broodlord: Boolean(s.broodlord),
      });
      if (
        canShoot &&
        hasLineOfSight(state, selMarine.x, selMarine.y, selMarine.dir, s.x, s.y, RULES.bolterRange)
      ) {
        const isSustained = selMarine.sustainedTarget === s.id;
        const shootPct = getRangedHitChance(weapon, isSustained, s.broodlord ? 2 : 1);
        badgeText = `⚔${odds.win}% · ${shootPct}%`;
      } else {
        badgeText = `⚔${odds.win}%`;
      }
      badgeColor = '#f59e0b';
    } else if (
      canShoot &&
      hasLineOfSight(state, selMarine.x, selMarine.y, selMarine.dir, s.x, s.y, RULES.bolterRange)
    ) {
      const isSustained = selMarine.sustainedTarget === s.id;
      badgeText = `${getRangedHitChance(weapon, isSustained, s.broodlord ? 2 : 1)}%`;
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

      // Badge de probabilité (masqué en mode épuré pour ne pas recouvrir les cases voisines)
      if (!cleanMode) {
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
      }
      ctx.restore();
    }
  }
}

/**
 * Dessine une unité issue du registre déclaratif (`ResolvedUnitComposition`)
 * en utilisant la frame pré-rasterisée par `(bodyId, armes, palette, angle)`
 * sans allocation par frame, ou un repli vectoriel en couches.
 */
export function drawComposedUnit(
  ctx: CanvasRenderingContext2D,
  composition: ResolvedUnitComposition,
  rx: number,
  ry: number,
  tileSize: number,
  dir: Direction,
  angleRad: number,
  angleKeys: readonly [string, string, string, string],
  sprites: UnitSpriteStore = getUnitSpriteStore(),
): void {
  const angleIdx = orientationToAngleIndex(dir);
  const frame = sprites.getComposedFrame?.(angleKeys[angleIdx]) ?? null;
  const rect = computeSpriteDrawRect(rx, ry, tileSize);
  if (frame) {
    const residual = normalizeAngleDelta(angleRad - dirToAngle(dir));
    if (Math.abs(residual) >= 0.005) {
      ctx.save();
      ctx.translate(rect.centerX, rect.centerY);
      ctx.rotate(residual);
      ctx.drawImage(frame, -rect.size / 2, -rect.size / 2, rect.size, rect.size);
      ctx.restore();
    } else {
      ctx.drawImage(frame, rect.x, rect.y, rect.size, rect.size);
    }
    return;
  }

  ctx.save();
  ctx.translate(rect.centerX, rect.centerY);
  drawProceduralComposedUnit(ctx, composition, rect.size, angleRad);
  ctx.restore();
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
  const cleanMode = overlay?.cleanMode ?? false;
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  ctx.save();
  const visuals = overlay?.visuals ?? createVisualTimeline();
  applyShakeTransform(ctx, visuals, now, reducedMotion);

  const threats: AllEnemyThreats =
    state.showEnemyRange && state.started && !cleanMode
      ? selectEnemyThreats(state)
      : {
          stealerTiles: new Set<string>(),
          blipTiles: new Set<string>(),
          threatenedMarineIds: new Set<string>(),
        };

  drawBoardLayers(ctx, canvasWidth, canvasHeight, state, anim, threats, tileSize, now, overlay);

  // 6. Blips
  drawBlips(ctx, state, anim, tileSize, now, reducedMotion);

  // 7. Genestealers (l'Alpha est entouré d'une aura dorée et utilise son châssis dédié)
  for (const s of state.stealers) {
    if (!s.alive) continue;
    const pos = anim.positions[s.id] ?? { x: s.x, y: s.y };
    if (s.broodlord) {
      drawBroodlordAura(ctx, pos.x, pos.y, tileSize, now, reducedMotion);
      drawGenestealer(
        ctx,
        pos.x,
        pos.y,
        tileSize,
        s.dir,
        sprites,
        BROODLORD_ANGLE_KEYS[orientationToAngleIndex(s.dir)],
      );
    } else {
      drawGenestealer(ctx, pos.x, pos.y, tileSize, s.dir, sprites);
    }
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
      cleanMode,
    );
  }

  // 8b. Réticules et badges de pourcentage au-dessus des cibles valides
  drawTargetBadges(ctx, state, anim, tileSize, cleanMode);

  // 9. Effets visuels animés & retour de clic plateau
  drawEffects(ctx, visuals.effects, tileSize, now, cleanMode);
  drawClickFeedback(ctx, overlay?.clickFeedback ?? null, tileSize, now, reducedMotion);

  ctx.restore();
}
