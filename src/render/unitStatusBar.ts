import type { UnitD100State } from '../game/types';

export interface UnitHealthBarInput {
  readonly rx: number;
  readonly ry: number;
  readonly tileSize: number;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly d100?: UnitD100State;
}

export interface UnitHealthBarLayout {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly totalHeight: number;
  readonly hpHeight: number;
  readonly hpFillWidth: number;
  readonly hpRatio: number;
  readonly hpColor: string;
  readonly armorY: number | null;
  readonly armorHeight: number;
  readonly armorFillWidth: number;
  readonly armorRatio: number | null;
  readonly placedBelow: boolean;
}

const HP_COLOR_HEALTHY = '#22c55e';
const HP_COLOR_DAMAGED = '#f59e0b';
const HP_COLOR_CRITICAL = '#ef4444';
const ARMOR_FILL_COLOR = '#38bdf8';

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function resolveHpColor(hpRatio: number): string {
  if (hpRatio > 0.5) return HP_COLOR_HEALTHY;
  if (hpRatio > 0.25) return HP_COLOR_DAMAGED;
  return HP_COLOR_CRITICAL;
}

/**
 * Calcule la géométrie et les proportions de la barre de vie (et d'intégrité d'armure)
 * qui suit l'unité sélectionnée dans le repère Canvas 2D, avec clamp anti-débordement.
 */
export function computeUnitHealthBarLayout(
  input: UnitHealthBarInput,
): UnitHealthBarLayout | null {
  const { d100, rx, ry, tileSize, canvasWidth, canvasHeight } = input;
  if (!d100 || d100.maxHp <= 0 || tileSize <= 0) return null;

  const hpRatio = clamp01(d100.hp / d100.maxHp);
  const showArmor = d100.maxIntegrity > 0 && tileSize >= 20;
  const armorRatio = showArmor ? clamp01(d100.integrity / d100.maxIntegrity) : null;

  const width = Math.max(18, Math.round(tileSize * 0.78));
  const hpHeight = Math.max(4, Math.round(tileSize * 0.13));
  const armorGap = showArmor ? 1 : 0;
  const armorHeight = showArmor ? Math.max(2, Math.round(tileSize * 0.06)) : 0;
  const totalHeight = hpHeight + armorGap + armorHeight;

  const margin = 2;
  const maxX = Math.max(margin, Math.round(canvasWidth - width - margin));
  const rawX = Math.round((rx + 0.5) * tileSize - width / 2);
  const x = Math.max(margin, Math.min(maxX, rawX));

  const clearance = 3;
  const aboveY = Math.round(ry * tileSize - totalHeight - clearance);
  const placedBelow = aboveY < margin;
  const rawY = placedBelow
    ? Math.round((ry + 1) * tileSize + clearance)
    : aboveY;
  const maxY = Math.max(margin, Math.round(canvasHeight - totalHeight - margin));
  const y = Math.max(margin, Math.min(maxY, rawY));

  const hpFillWidth = hpRatio > 0 ? Math.max(1, Math.round(width * hpRatio)) : 0;
  const armorFillWidth =
    armorRatio !== null && armorRatio > 0
      ? Math.max(1, Math.round(width * armorRatio))
      : 0;

  return {
    x,
    y,
    width,
    totalHeight,
    hpHeight,
    hpFillWidth,
    hpRatio,
    hpColor: resolveHpColor(hpRatio),
    armorY: showArmor ? y + hpHeight + armorGap : null,
    armorHeight,
    armorFillWidth,
    armorRatio,
    placedBelow,
  };
}

/**
 * Dessine la barre de vie (et l'armure si lisible) de l'unité sélectionnée sur le Canvas 2D.
 * Conserve un fort contraste sur sol clair comme sur cloison sombre.
 */
export function drawSelectedUnitHealthBar(
  ctx: CanvasRenderingContext2D,
  input: UnitHealthBarInput,
): UnitHealthBarLayout | null {
  const layout = computeUnitHealthBarLayout(input);
  if (!layout) return null;

  ctx.save();
  // Fond sombre + double contour pour garantir la lisibilité sur sol clair comme sur cloison sombre
  ctx.fillStyle = 'rgba(8, 12, 18, 0.92)';
  ctx.fillRect(layout.x - 1, layout.y - 1, layout.width + 2, layout.totalHeight + 2);

  // Fond de jauge PV
  ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
  ctx.fillRect(layout.x, layout.y, layout.width, layout.hpHeight);

  if (layout.hpFillWidth > 0) {
    ctx.fillStyle = layout.hpColor;
    ctx.fillRect(layout.x, layout.y, layout.hpFillWidth, layout.hpHeight);
  }

  // Jauge fine d'intégrité d'armure sous la barre PV
  if (layout.armorY !== null) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
    ctx.fillRect(layout.x, layout.armorY, layout.width, layout.armorHeight);
    if (layout.armorFillWidth > 0) {
      ctx.fillStyle = ARMOR_FILL_COLOR;
      ctx.fillRect(layout.x, layout.armorY, layout.armorFillWidth, layout.armorHeight);
    }
  }

  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1;
  ctx.strokeRect(layout.x - 1, layout.y - 1, layout.width + 2, layout.totalHeight + 2);

  ctx.strokeStyle = 'rgba(226, 232, 240, 0.3)';
  ctx.lineWidth = 0.75;
  ctx.strokeRect(layout.x, layout.y, layout.width, layout.totalHeight);
  ctx.restore();

  return layout;
}
