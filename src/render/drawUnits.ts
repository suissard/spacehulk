import { dirToAngle, getSelectedSalvager, getSpendableAp } from '../game/board';
import { isDirectWeapon, weaponHasLimitedAmmo, weaponRange } from '../game/weapons';
import { canSalvagerAct, getActionCost } from '../game/actions';
import type { ResolvedUnitComposition } from '../game/catalog';
import { getRangedWeapon } from '../game/combat';
import {
  buildD100TargetPreview,
  getD100TorchHitChance,
  getVisibleStatusBadges,
} from '../game/d100';
import { selectEnemyThreats } from '../game/derived';
import {
  DEFAULT_ENEMY_COMPOSITION,
  enemyCompositionKey,
  getEnemyProfile,
  targetRangeAgainst,
} from '../game/enemyProfile';
import {
  getMeleeTargetForSalvager,
  hasLineOfSight,
} from '../game/pathfinding';
import type {
  AllEnemyThreats,
  Direction,
  EnemyComposition,
  GameState,
  Salvager,
  SalvagerRole,
  Spored,
  UnitD100State,
} from '../game/types';
import { getSalvagerStatusInfo } from '../utils/uxHelpers';
import { drawActionPills, drawBoardLayers } from './drawBoard';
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
  resolveEnemySpriteKind,
  type EnemySpriteKind,
  type UnitSpriteStore,
} from './sprites';
import { drawSelectedUnitHealthBar } from './unitStatusBar';
import { drawUnitWounds } from './unitWounds';
import {
  drawProceduralComposedUnit,
  makeUnitCompositionAngleKeys,
} from './unitComposer';

/** Clés d'angle des sprites composés par composition ennemie (calculées une fois, hors rAF). */
const enemyAngleKeys = new Map<string, readonly [string, string, string, string]>();

function enemyAngleKeysFor(composition: EnemyComposition): readonly [string, string, string, string] {
  const key = enemyCompositionKey(composition);
  let keys = enemyAngleKeys.get(key);
  if (!keys) {
    keys = makeUnitCompositionAngleKeys({ ...composition, roleId: 'SPORED' }, null);
    enemyAngleKeys.set(key, keys);
  }
  return keys;
}

/** Clé de sprite composé de l'unité pour son orientation. */
export function getSporedSpriteKey(s: Pick<Spored, 'composition' | 'dir'>): string {
  return enemyAngleKeysFor(s.composition ?? DEFAULT_ENEMY_COMPOSITION)[orientationToAngleIndex(s.dir)];
}

/** Type de sprite statique de l'unité (repli sur `'spored'` pour les hôtes génériques). */
export function getSporedSpriteKind(s: Pick<Spored, 'composition'>): EnemySpriteKind {
  return resolveEnemySpriteKind(s.composition?.bodyId);
}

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
    ctx.fillStyle = 'rgba(132, 204, 22, 0.28)';
    ctx.beginPath();
    ctx.arc(cx, cy, tileSize * (pulse + 0.12), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#84cc16';
    ctx.beginPath();
    ctx.arc(cx, cy, tileSize * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a2e05';
    ctx.font = `bold ${Math.max(8, Math.floor(tileSize * 0.3))}px Orbitron`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx, cy);
    ctx.restore();
  }
}

export function drawSpored(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  tileSize: number,
  dir: Direction = 2,
  sprites: UnitSpriteStore = getUnitSpriteStore(),
  composedAngleKey?: string | null,
  spriteKind: EnemySpriteKind = 'spored',
  scaleBoost = 1,
): void {
  const frame =
    (composedAngleKey ? sprites.getComposedFrame?.(composedAngleKey) : null) ??
    sprites.getFrame(spriteKind, dir) ??
    (spriteKind !== 'spored' ? sprites.getFrame('spored', dir) : null);
  if (frame) {
    const rect = computeSpriteDrawRect(rx, ry, tileSize);
    const drawSize = rect.size * scaleBoost;
    ctx.drawImage(
      frame,
      rect.centerX - drawSize / 2,
      rect.centerY - drawSize / 2,
      drawSize,
      drawSize,
    );
    return;
  }

  const cx = (rx + 0.5) * tileSize;
  const cy = (ry + 0.5) * tileSize;
  const r = tileSize * 0.34 * scaleBoost;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#3f6212';
  ctx.strokeStyle = '#84cc16';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Vrilles fongiques stylisées
  ctx.strokeStyle = '#bef264';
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
export const ROLE_COLORS: Record<SalvagerRole, string> = {
  FOREMAN: '#fbbf24',
  TORCH: '#f97316',
  AUTOCANNON: '#38bdf8',
  SHEARS: '#2dd4bf',
  RAM: '#60a5fa',
  CEM_OP: '#22d3ee',
  SALVAGER: '#cbd5e1',
};

/** Pictogramme d'équipement affiché sous l'unité (aucun pour la Riveteuse standard). */
export const ROLE_GLYPHS: Partial<Record<SalvagerRole, string>> = {
  FOREMAN: '★',
  TORCH: '♨',
  AUTOCANNON: '⊕',
  SHEARS: '≋',
  RAM: 'T',
  CEM_OP: '⚡',
};

/** Halo carmin, réticule de visée d'angle et écusson « BOSS » pour la cible d'ASSASSINATION. */
export function drawBossIndicator(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  tileSize: number,
  now: number,
  reducedMotion = false,
  cleanMode = false,
): void {
  const cx = (rx + 0.5) * tileSize;
  const cy = (ry + 0.5) * tileSize;
  const pulse = reducedMotion ? 0.85 : 0.65 + 0.35 * Math.sin(now / 260);
  const half = tileSize * 0.48;
  const corner = tileSize * 0.16;

  ctx.save();
  // Halo basal rouge-orangé distinct de l'aura verte de la Mycète-Mère
  ctx.fillStyle = `rgba(239, 68, 68, ${0.18 * pulse})`;
  ctx.beginPath();
  ctx.arc(cx, cy, tileSize * 0.52, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = `rgba(248, 113, 113, ${0.88 * pulse})`;
  ctx.lineWidth = Math.max(1.8, tileSize * 0.055);
  ctx.beginPath();
  ctx.arc(cx, cy, tileSize * 0.49, 0, Math.PI * 2);
  ctx.stroke();

  // Quatre crochets de ciblage aux coins
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = Math.max(1.6, tileSize * 0.05);
  ctx.beginPath();
  for (const sx of [-1, 1] as const) {
    for (const sy of [-1, 1] as const) {
      const x0 = cx + sx * half;
      const y0 = cy + sy * half;
      ctx.moveTo(x0, y0 - sy * corner);
      ctx.lineTo(x0, y0);
      ctx.lineTo(x0 - sx * corner, y0);
    }
  }
  ctx.stroke();

  // Pastille cible en haut à gauche de la case (toujours visible pour identifier le boss)
  const br = Math.max(5.5, tileSize * (cleanMode ? 0.14 : 0.16));
  const bx = cx - tileSize * 0.32;
  const by = cy - tileSize * 0.32;
  ctx.fillStyle = '#b91c1c';
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = Math.max(1.2, tileSize * 0.035);
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fef3c7';
  ctx.font = `bold ${Math.max(7, Math.floor(br * 1.25))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('✦', bx, by + 0.5);
  ctx.restore();
}

/** Aura bioluminescente et pastille « M » de la Mycète-Mère. */
export function drawMotherAura(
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
  ctx.fillStyle = `rgba(132, 204, 22, ${pulse * 0.42})`;
  ctx.beginPath();
  ctx.arc(cx, cy, tileSize * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#bef264';
  ctx.lineWidth = 2;
  ctx.stroke();
  const br = Math.max(5, tileSize * 0.15);
  ctx.fillStyle = '#a3e635';
  ctx.beginPath();
  ctx.arc(cx + tileSize * 0.32, cy - tileSize * 0.32, br, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1a2e05';
  ctx.font = `bold ${Math.max(7, Math.floor(br * 1.4))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('M', cx + tileSize * 0.32, cy - tileSize * 0.32 + 0.5);
  ctx.restore();
}

export function drawSalvager(
  ctx: CanvasRenderingContext2D,
  m: Salvager,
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

  // Alerte fongique si le Ferrailleur est à portée d'assaut d'un Sporulé
  if (isThreatened) {
    const dangerPulse = reducedMotion ? 0.8 : 0.65 + 0.35 * Math.sin(now / 160);
    ctx.fillStyle = `rgba(132, 204, 22, ${0.22 * dangerPulse})`;
    ctx.fillRect(-tileSize * 0.46, -tileSize * 0.46, tileSize * 0.92, tileSize * 0.92);

    ctx.fillStyle = `rgba(163, 230, 53, ${dangerPulse})`;
    ctx.shadowColor = '#84cc16';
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
      ? 'rgba(34, 211, 238, 0.18)'
      : 'rgba(56, 189, 248, 0.10)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, tileSize * 0.85, angle - Math.PI / 4, angle + Math.PI / 4);
  ctx.closePath();
  ctx.fill();

  const frame = variantKey
    ? sprites.getFrame('salvager', m.dir, variantKey)
    : sprites.getFrame('salvager', m.dir);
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
      ctx.fillStyle = 'rgba(12, 14, 16, 0.9)';
      ctx.strokeStyle = ROLE_COLORS[m.role] ?? '#cbd5e1';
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
    // Repli procédural : exosquelette industriel acier/rouille + flèche directionnelle + initiale centrée
    ctx.fillStyle = m.isTorch ? '#c2410c' : '#475569';
    ctx.strokeStyle = ROLE_COLORS[m.role] ?? '#cbd5e1';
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

    if (!cleanMode && m.code) {
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.max(9, Math.floor(tileSize * 0.34))}px Orbitron`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.code, 0, 1);
    }
  }

  // Marques de blessure procédurales sur le corps (avant les pastilles HUD)
  drawUnitWounds(
    ctx,
    {
      unitId: m.id,
      faction: 'salvager',
      rx,
      ry,
      tileSize,
      d100: m.d100,
    },
    true,
  );

  // Pictogramme d'équipement (coin inférieur gauche) — masqué en mode épuré
  const glyph = ROLE_GLYPHS[m.role];
  if (!cleanMode && glyph && tileSize >= 18) {
    const gr = Math.max(4, tileSize * 0.13);
    const gx = -tileSize * 0.34;
    const gy = tileSize * 0.32;
    ctx.fillStyle = 'rgba(12, 14, 16, 0.9)';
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

  // Activation en cours (activation séquentielle) : anneau cyan discontinu
  if (m.activation === 'ACTIVE' && !isSelected) {
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Pastille d'état accessible (couleur + lettre : !, A, G, B)
  // En mode épuré, seul le porteur de la Boîte Noire garde un repère discret.
  const statusInfo = getSalvagerStatusInfo(m);
  if (statusInfo.canvasColor && (!cleanMode || m.hasBlackBox)) {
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

/** Pastilles discrètes de statuts d100 dans le coin inférieur droit de l'unité. */
export function drawD100StatusPips(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  tileSize: number,
  d100: UnitD100State | undefined,
  cleanMode = false,
): void {
  const badges = getVisibleStatusBadges(d100);
  if (badges.length === 0) return;
  const shown = badges.slice(0, 2);
  const pipR = cleanMode ? Math.max(3.5, tileSize * 0.11) : Math.max(4.5, tileSize * 0.14);
  const cx = (rx + 0.5) * tileSize;
  const cy = (ry + 0.5) * tileSize;
  const baseX = cx + tileSize * 0.30;
  const baseY = cy + tileSize * 0.30;

  ctx.save();
  for (let i = 0; i < shown.length; i++) {
    const b = shown[i];
    const px = baseX - i * (pipR * 2.15);
    const py = baseY;
    ctx.fillStyle = b.color;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(px, py, pipR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (!cleanMode && tileSize >= 18) {
      ctx.fillStyle = '#0f172a';
      ctx.font = `bold ${Math.max(6, Math.floor(pipR * 1.25))}px Orbitron`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.shortSymbol, px, py + 0.5);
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
  const selSalvager = getSelectedSalvager(state);
  if (!selSalvager || !canSalvagerAct(state)) return;

  const meleeTarget = getMeleeTargetForSalvager(state, selSalvager);
  const budget = getSpendableAp(state, selSalvager);
  const weapon = getRangedWeapon(selSalvager);
  const shotRange = weaponRange(weapon);
  const canShoot =
    isDirectWeapon(weapon) &&
    !(weaponHasLimitedAmmo(weapon) && selSalvager.ammo <= 0) &&
    !selSalvager.jammed &&
    budget >= getActionCost('SHOOT');

  for (const s of state.spored) {
    if (!s.alive) continue;
    let badgeText: string | null = null;
    let badgeColor = '#f59e0b';

    if (
      state.targetMode === 'TORCH' &&
      hasLineOfSight(state, selSalvager.x, selSalvager.y, selSalvager.dir, s.x, s.y, shotRange)
    ) {
      badgeText = getEnemyProfile(s).immuneFire ? '🔥 immunisé' : `🔥${getD100TorchHitChance(selSalvager, s)}%`;
      badgeColor = '#f97316';
    } else if (meleeTarget && meleeTarget.id === s.id && budget >= getActionCost('MELEE')) {
      const meleePct = Math.round(buildD100TargetPreview(selSalvager, s, 'MELEE').preview.hitThreshold);
      if (
        canShoot &&
        hasLineOfSight(
          state,
          selSalvager.x,
          selSalvager.y,
          selSalvager.dir,
          s.x,
          s.y,
          targetRangeAgainst(s, shotRange),
        )
      ) {
        const shootPct = Math.round(
          buildD100TargetPreview(selSalvager, s, 'RANGED', { board: state }).preview.hitThreshold,
        );
        badgeText = `⚔${meleePct}% · ${shootPct}%`;
      } else {
        badgeText = `⚔${meleePct}%`;
      }
      badgeColor = '#f59e0b';
    } else if (
      canShoot &&
      hasLineOfSight(state, selSalvager.x, selSalvager.y, selSalvager.dir, s.x, s.y, targetRangeAgainst(s, shotRange))
    ) {
      const isSustained = selSalvager.sustainedTarget === s.id;
      const shootPct = Math.round(
        buildD100TargetPreview(selSalvager, s, 'RANGED', { board: state }).preview.hitThreshold,
      );
      badgeText = `${shootPct}%`;
      badgeColor = isSustained ? '#22d3ee' : '#f59e0b';
    } else if (
      canShoot &&
      getEnemyProfile(s).sporeVeilRange !== null &&
      hasLineOfSight(state, selSalvager.x, selSalvager.y, selSalvager.dir, s.x, s.y, shotRange)
    ) {
      // En vue mais voilé par les spores : hors de portée de tir.
      badgeText = '🌫 voilé';
      badgeColor = '#94a3b8';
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
        ctx.fillStyle = 'rgba(12, 14, 16, 0.94)';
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
  ctx.save();
  const visuals = overlay?.visuals ?? createVisualTimeline();
  applyShakeTransform(ctx, visuals, now, reducedMotion);

  const threats: AllEnemyThreats =
    state.showEnemyRange && state.started && !cleanMode
      ? selectEnemyThreats(state)
      : {
          sporedTiles: new Set<string>(),
          blipTiles: new Set<string>(),
          threatenedSalvagerIds: new Set<string>(),
        };

  drawBoardLayers(ctx, canvasWidth, canvasHeight, state, anim, threats, tileSize, now, overlay);

  // 6. Échos spores (Blips)
  drawBlips(ctx, state, anim, tileSize, now, reducedMotion);

  // 7. Sporulés : sprite composé (corps + appendices) ; aura bioluminescente du Mycète-Mère ; marqueur Boss
  for (const s of state.spored) {
    if (!s.alive) continue;
    const pos = anim.positions[s.id] ?? { x: s.x, y: s.y };
    const isBoss = Boolean(state.bossId && s.id === state.bossId);
    if (getEnemyProfile(s).alpha) drawMotherAura(ctx, pos.x, pos.y, tileSize, now, reducedMotion);
    if (isBoss) drawBossIndicator(ctx, pos.x, pos.y, tileSize, now, reducedMotion, cleanMode);
    drawSpored(
      ctx,
      pos.x,
      pos.y,
      tileSize,
      s.dir,
      sprites,
      getSporedSpriteKey(s),
      getSporedSpriteKind(s),
      isBoss ? 1.18 : 1,
    );
    drawUnitWounds(ctx, {
      unitId: s.id,
      faction: 'spored',
      rx: pos.x,
      ry: pos.y,
      tileSize,
      d100: s.d100,
    });
    drawD100StatusPips(ctx, pos.x, pos.y, tileSize, s.d100, cleanMode);
  }

  // 8. Ferrailleurs (couleurs Consortium personnalisées via l'Atelier de peinture)
  const selSalvager = getSelectedSalvager(state);
  const variantKeys = overlay?.salvagerVariantKeys;
  for (const m of state.salvagers) {
    if (!m.alive) continue;
    const pos = anim.positions[m.id] ?? { x: m.x, y: m.y };
    const angle = anim.angles[m.id] ?? dirToAngle(m.dir);
    const isThreatened = threats.threatenedSalvagerIds.has(m.id);
    const variantKey = variantKeys ? variantKeys[m.code] : null;
    drawSalvager(
      ctx,
      m,
      pos.x,
      pos.y,
      angle,
      tileSize,
      Boolean(selSalvager && m.id === selSalvager.id),
      isThreatened,
      now,
      reducedMotion,
      sprites,
      variantKey,
      cleanMode,
    );
    drawD100StatusPips(ctx, pos.x, pos.y, tileSize, m.d100, cleanMode);
  }

  // 8a. Barre de vie (et jauge d'armure) suivant le Ferrailleur sélectionné
  if (selSalvager && selSalvager.alive) {
    const selPos = anim.positions[selSalvager.id] ?? { x: selSalvager.x, y: selSalvager.y };
    drawSelectedUnitHealthBar(ctx, {
      rx: selPos.x,
      ry: selPos.y,
      tileSize,
      canvasWidth,
      canvasHeight,
      d100: selSalvager.d100,
    });
  }

  // 8b. Réticules et badges de pourcentage au-dessus des cibles valides
  drawTargetBadges(ctx, state, anim, tileSize, cleanMode);

  // 8c. Pastilles interactives au-dessus des portes et caisses de butin à portée
  drawActionPills(ctx, state, tileSize, now, reducedMotion, overlay);

  // 9. Effets visuels animés & retour de clic plateau
  drawEffects(ctx, visuals.effects, tileSize, now, cleanMode, reducedMotion);
  drawClickFeedback(ctx, overlay?.clickFeedback ?? null, tileSize, now, reducedMotion);

  ctx.restore();
}
