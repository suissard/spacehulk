import type {
  BodyDef,
  EquipmentDef,
  ResolvedUnitComposition,
  SpriteAnchor,
  UnitSpec,
} from '../game/catalog';
import { composeUnitSpec } from '../game/catalog';
import type { Direction } from '../game/types';
import {
  DEFAULT_BLOOD_ANGELS_PALETTE,
  DEFAULT_PALETTE_HASH,
  hashPalette,
  type PaintPalette,
} from '../paint/palette';
import { recolorTerminatorSvg } from '../paint/svgRecolor';

const VIEWBOX_SIZE = 400;

export interface UnitCompositionCacheKeyParams {
  bodyId: string;
  rightWeaponId?: string | null;
  leftWeaponId?: string | null;
  backpackId?: string | null;
  overlayId?: string | null;
  paletteHash?: string | null;
  angleIndex: number;
}

function normalizeAngleIdx(dir: number): Direction {
  if (!Number.isFinite(dir)) return 0;
  const idx = ((Math.trunc(dir) % 4) + 4) % 4;
  return (idx === 0 ? 0 : idx) as Direction;
}

/**
 * Construit une clé canonique de cache de composition par `(bodyId, armes, palette, angle)`.
 */
export function makeUnitCompositionCacheKey(params: UnitCompositionCacheKeyParams): string {
  const r = params.rightWeaponId ?? '-';
  const l = params.leftWeaponId ?? '-';
  const bp = params.backpackId ?? '-';
  const ov = params.overlayId ?? '-';
  const pal = params.paletteHash ?? DEFAULT_PALETTE_HASH;
  const angle = normalizeAngleIdx(params.angleIndex);
  return `${params.bodyId}|r:${r}|l:${l}|bp:${bp}|ov:${ov}|p:${pal}|a:${angle}`;
}

/**
 * Précalcule hors boucle d'animation les 4 clés de cache (Nord, Est, Sud, Ouest)
 * pour garantir zéro allocation par frame lors du rendu.
 */
export function makeUnitCompositionAngleKeys(
  spec: UnitSpec,
  palette?: PaintPalette | null,
): readonly [string, string, string, string] {
  const paletteHash = palette ? hashPalette(palette) : DEFAULT_PALETTE_HASH;
  const base = {
    bodyId: spec.bodyId,
    rightWeaponId: spec.equipment.right ?? null,
    leftWeaponId: spec.equipment.left ?? null,
    backpackId: spec.equipment.backpack ?? null,
    overlayId: spec.equipment.overlay ?? null,
    paletteHash,
  };
  return [
    makeUnitCompositionCacheKey({ ...base, angleIndex: 0 }),
    makeUnitCompositionCacheKey({ ...base, angleIndex: 1 }),
    makeUnitCompositionCacheKey({ ...base, angleIndex: 2 }),
    makeUnitCompositionCacheKey({ ...base, angleIndex: 3 }),
  ];
}

export interface AnchoredLayerTransform {
  dx: number;
  dy: number;
  rotationDeg: number;
  scale: number;
  isIdentity: boolean;
  svgTransformAttr: string | null;
}

/**
 * Calcule la transformation rigide permettant d'aligner le point d'ancrage
 * d'une arme sur la main correspondante du corps sans déformer le corps.
 */
export function computeAnchoredLayerTransform(
  bodyAnchor: SpriteAnchor,
  weaponAnchor: { x: number; y: number },
  viewBoxSize = VIEWBOX_SIZE,
): AnchoredLayerTransform {
  const bx = bodyAnchor.x * viewBoxSize;
  const by = bodyAnchor.y * viewBoxSize;
  const wx = weaponAnchor.x * viewBoxSize;
  const wy = weaponAnchor.y * viewBoxSize;
  const dx = bx - wx;
  const dy = by - wy;
  const rotationDeg = bodyAnchor.rotationDeg ?? 0;
  const scale = bodyAnchor.scale ?? 1;

  const isIdentity =
    Math.abs(dx) < 0.001 &&
    Math.abs(dy) < 0.001 &&
    Math.abs(rotationDeg) < 0.001 &&
    Math.abs(scale - 1) < 0.001;

  if (isIdentity) {
    return { dx: 0, dy: 0, rotationDeg: 0, scale: 1, isIdentity: true, svgTransformAttr: null };
  }

  const parts: string[] = [];
  if (Math.abs(rotationDeg) < 0.001 && Math.abs(scale - 1) < 0.001) {
    parts.push(`translate(${dx.toFixed(2)}, ${dy.toFixed(2)})`);
  } else {
    parts.push(`translate(${bx.toFixed(2)}, ${by.toFixed(2)})`);
    if (Math.abs(rotationDeg) >= 0.001) {
      parts.push(`rotate(${rotationDeg.toFixed(2)})`);
    }
    if (Math.abs(scale - 1) >= 0.001) {
      parts.push(`scale(${scale.toFixed(3)})`);
    }
    parts.push(`translate(${(-wx).toFixed(2)}, ${(-wy).toFixed(2)})`);
  }

  return {
    dx,
    dy,
    rotationDeg,
    scale,
    isIdentity: false,
    svgTransformAttr: parts.join(' '),
  };
}

export function extractSvgInner(rawSvg: string): string {
  const openStart = rawSvg.indexOf('<svg');
  if (openStart === -1) return rawSvg.trim();
  const openEnd = rawSvg.indexOf('>', openStart);
  const closeStart = rawSvg.lastIndexOf('</svg>');
  if (openEnd === -1 || closeStart === -1 || closeStart <= openEnd) {
    return rawSvg.trim();
  }
  return rawSvg.slice(openEnd + 1, closeStart).trim();
}

function hasValidSvgEnvelope(rawSvg: string | null | undefined): rawSvg is string {
  if (!rawSvg) return false;
  const openStart = rawSvg.indexOf('<svg');
  if (openStart === -1) return false;
  const openEnd = rawSvg.indexOf('>', openStart);
  const closeStart = rawSvg.lastIndexOf('</svg>');
  return openEnd !== -1 && closeStart > openEnd;
}

const SVG_ID_ATTR_RE = /\bid="([^"]+)"/g;

function escapeRegexChars(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function collectSvgIds(svg: string): Set<string> {
  const ids = new Set<string>();
  SVG_ID_ATTR_RE.lastIndex = 0;
  let match: RegExpExecArray | null = SVG_ID_ATTR_RE.exec(svg);
  while (match !== null) {
    ids.add(match[1]);
    match = SVG_ID_ATTR_RE.exec(svg);
  }
  return ids;
}

/**
 * Renomme de manière déterministe tout `id` défini dans un fragment SVG qui entre en
 * conflit avec `usedIds` (corps ou couches déjà injectées), en mettant à jour les
 * références internes (`url(#...)`, `href="#..."`, `xlink:href="#..."`) du fragment.
 * Les références vers les `<defs>` partagés du corps (non redéfinis dans le fragment)
 * restent intactes.
 */
export function scopeConflictingSvgIds(
  fragment: string,
  usedIds: Set<string>,
  prefix: string,
): string {
  if (!fragment) return fragment;
  const localIds = collectSvgIds(fragment);
  const renames = new Map<string, string>();

  for (const id of localIds) {
    if (usedIds.has(id)) {
      let candidate = `${prefix}${id}`;
      let suffix = 2;
      while (usedIds.has(candidate) || localIds.has(candidate)) {
        candidate = `${prefix}${id}-${suffix}`;
        suffix += 1;
      }
      renames.set(id, candidate);
      usedIds.add(candidate);
    } else {
      usedIds.add(id);
    }
  }

  if (renames.size === 0) return fragment;

  let scoped = fragment;
  for (const [oldId, newId] of renames) {
    const escaped = escapeRegexChars(oldId);
    scoped = scoped.replace(new RegExp(`\\bid="${escaped}"`, 'g'), `id="${newId}"`);
    scoped = scoped.replace(new RegExp(`url\\(#${escaped}\\)`, 'g'), `url(#${newId})`);
    scoped = scoped.replace(
      new RegExp(`((?:xlink:)?href=")#${escaped}(")`, 'g'),
      `$1#${newId}$2`,
    );
  }
  return scoped;
}

/**
 * Fallback vectoriel propre généré lorsque le SVG d'un corps manque.
 */
export function buildVectorFallbackBodySvg(body: BodyDef): string {
  const primary =
    body.faction === 'imperium' ? 'var(--couleur-tronc)' : body.fallbackVisual.primaryColor;
  const accent =
    body.faction === 'imperium' ? 'var(--couleur-ornements)' : body.fallbackVisual.accentColor;
  const rx = body.anchors.right.x * VIEWBOX_SIZE;
  const ry = body.anchors.right.y * VIEWBOX_SIZE;
  const lx = body.anchors.left.x * VIEWBOX_SIZE;
  const ly = body.anchors.left.y * VIEWBOX_SIZE;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
  <g id="fallback-body-${body.id}">
    <!-- SLOT:BACKPACK -->
    <rect x="${(rx - 12).toFixed(1)}" y="184" width="24" height="${Math.max(28, ry - 184).toFixed(1)}" rx="8" fill="${primary}" stroke="#090d16" stroke-width="2" />
    <rect x="${(lx - 12).toFixed(1)}" y="184" width="24" height="${Math.max(28, ly - 184).toFixed(1)}" rx="8" fill="${primary}" stroke="#090d16" stroke-width="2" />
    <!-- SLOT:ARME_DROITE -->
    <!-- SLOT:ARME_GAUCHE -->
    <ellipse cx="200" cy="182" rx="${body.fallbackVisual.shape === 'scout' ? 46 : 62}" ry="48" fill="${primary}" stroke="#090d16" stroke-width="3" />
    <circle cx="200" cy="222" r="${body.fallbackVisual.shape === 'scout' ? 22 : 26}" fill="${primary}" stroke="#090d16" stroke-width="2.5" />
    <polygon points="188,236 212,236 200,256" fill="${accent}" />
    <!-- SLOT:ROLE_OVERLAY -->
  </g>
</svg>`;
}

/**
 * Fallback vectoriel géométrique généré lorsqu'un SVG d'arme/équipement manque.
 */
export function buildVectorFallbackEquipmentSvg(
  equip: EquipmentDef,
  anchor: { x: number; y: number },
  viewBoxSize = VIEWBOX_SIZE,
): string {
  const cx = anchor.x * viewBoxSize;
  const cy = anchor.y * viewBoxSize;
  const c = equip.fallbackColor;

  switch (equip.fallbackShape) {
    case 'gun':
      return `<g id="fallback-${equip.id}"><rect x="${(cx - 14).toFixed(1)}" y="${(cy - 10).toFixed(1)}" width="28" height="68" rx="4" fill="${c}" stroke="#090d16" stroke-width="2" /><rect x="${(cx - 8).toFixed(1)}" y="${(cy + 58).toFixed(1)}" width="16" height="12" rx="2" fill="#94a3b8" stroke="#090d16" stroke-width="1.5" /></g>`;
    case 'blade':
      return `<g id="fallback-${equip.id}"><polygon points="${(cx - 6).toFixed(1)},${cy.toFixed(1)} ${(cx + 6).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + 74).toFixed(1)}" fill="${c}" stroke="#090d16" stroke-width="1.8" /></g>`;
    case 'hammer':
      return `<g id="fallback-${equip.id}"><rect x="${(cx - 4).toFixed(1)}" y="${cy.toFixed(1)}" width="8" height="54" fill="#94a3b8" stroke="#090d16" stroke-width="1.5" /><rect x="${(cx - 28).toFixed(1)}" y="${(cy + 46).toFixed(1)}" width="56" height="24" rx="4" fill="${c}" stroke="#090d16" stroke-width="2" /></g>`;
    case 'shield':
      return `<g id="fallback-${equip.id}"><path d="M ${(cx - 20).toFixed(1)} ${(cy - 6).toFixed(1)} L ${(cx + 20).toFixed(1)} ${(cy - 6).toFixed(1)} L ${(cx + 16).toFixed(1)} ${(cy + 44).toFixed(1)} L ${cx.toFixed(1)} ${(cy + 58).toFixed(1)} L ${(cx - 16).toFixed(1)} ${(cy + 44).toFixed(1)} Z" fill="${c}" stroke="#090d16" stroke-width="2" /></g>`;
    case 'claws':
      return `<g id="fallback-${equip.id}"><path d="M ${(cx - 12).toFixed(1)} ${cy.toFixed(1)} L ${(cx - 4).toFixed(1)} ${(cy + 54).toFixed(1)} M ${cx.toFixed(1)} ${cy.toFixed(1)} L ${cx.toFixed(1)} ${(cy + 58).toFixed(1)} M ${(cx + 12).toFixed(1)} ${cy.toFixed(1)} L ${(cx + 4).toFixed(1)} ${(cy + 54).toFixed(1)}" stroke="${c}" stroke-width="4" stroke-linecap="round" /></g>`;
    case 'pack':
      return `<g id="fallback-${equip.id}"><rect x="${(cx - 30).toFixed(1)}" y="${(cy - 14).toFixed(1)}" width="60" height="28" rx="6" fill="${c}" stroke="#090d16" stroke-width="2" /></g>`;
    case 'crest':
      return `<g id="fallback-${equip.id}"><polygon points="${cx.toFixed(1)},${(cy - 12).toFixed(1)} ${(cx + 12).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + 12).toFixed(1)} ${(cx - 12).toFixed(1)},${cy.toFixed(1)}" fill="${c}" stroke="#090d16" stroke-width="1.5" /></g>`;
    case 'fist':
    default:
      return `<g id="fallback-${equip.id}"><rect x="${(cx - 18).toFixed(1)}" y="${(cy - 8).toFixed(1)}" width="36" height="44" rx="8" fill="${c}" stroke="#090d16" stroke-width="2" /></g>`;
  }
}

function renderEquipmentLayerSvg(
  equip: EquipmentDef | null,
  bodyAnchor: SpriteAnchor | undefined,
  bodyHasSlotMarker: boolean,
  bodyHasSvg: boolean,
  usedIds: Set<string>,
  slotPrefix: string,
): string {
  if (!equip || !bodyAnchor) return '';

  // Si le corps utilise déjà ses membres natifs intégrés (ex. genestealer.svg) et que l'équipement
  // n'a pas de SVG propre, on évite de superposer un placeholder redondant sur ses griffes déjà dessinées.
  if (!equip.svgAsset && bodyHasSvg && !bodyHasSlotMarker) {
    return '';
  }

  const rawContent = hasValidSvgEnvelope(equip.svgAsset)
    ? extractSvgInner(equip.svgAsset)
    : buildVectorFallbackEquipmentSvg(equip, equip.anchorPoint);
  const scopedContent = scopeConflictingSvgIds(rawContent, usedIds, slotPrefix);

  const transform = computeAnchoredLayerTransform(bodyAnchor, equip.anchorPoint);
  if (transform.svgTransformAttr) {
    return `<g transform="${transform.svgTransformAttr}">${scopedContent}</g>`;
  }
  return scopedContent;
}

function injectSlotOrAppend(
  svg: string,
  marker: string,
  layerContent: string,
): string {
  if (svg.includes(marker)) {
    return svg.replace(marker, layerContent);
  }
  if (!layerContent) return svg;
  const closeIdx = svg.lastIndexOf('</svg>');
  if (closeIdx === -1) return `${svg}${layerContent}`;
  return `${svg.slice(0, closeIdx)}${layerContent}\n${svg.slice(closeIdx)}`;
}

/**
 * Assemble un SVG complet en couches (corps + dos + main droite + main gauche + rôle)
 * en plaçant chaque arme sur le point d'ancrage du corps et en appliquant la palette.
 */
export function composeUnitSvg(
  composition: ResolvedUnitComposition,
  palette?: PaintPalette | null,
): string {
  if (!composition.ok) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400"><circle cx="200" cy="200" r="110" fill="#475569" stroke="#0f172a" stroke-width="4" /></svg>`;
  }

  const { body, equipment } = composition;
  const bodyHasSvg = hasValidSvgEnvelope(body.svgAsset);
  let assembled = bodyHasSvg ? (body.svgAsset as string) : buildVectorFallbackBodySvg(body);
  const usedIds = collectSvgIds(assembled);

  const bpLayer = renderEquipmentLayerSvg(
    equipment.backpack,
    body.anchors.backpack,
    assembled.includes('<!-- SLOT:BACKPACK -->'),
    bodyHasSvg,
    usedIds,
    'slot-backpack-',
  );
  const rightLayer = renderEquipmentLayerSvg(
    equipment.right,
    body.anchors.right,
    assembled.includes('<!-- SLOT:ARME_DROITE -->'),
    bodyHasSvg,
    usedIds,
    'slot-right-',
  );
  const leftLayer = renderEquipmentLayerSvg(
    equipment.left,
    body.anchors.left,
    assembled.includes('<!-- SLOT:ARME_GAUCHE -->'),
    bodyHasSvg,
    usedIds,
    'slot-left-',
  );
  const overlayLayer = renderEquipmentLayerSvg(
    equipment.overlay,
    body.anchors.overlay,
    assembled.includes('<!-- SLOT:ROLE_OVERLAY -->'),
    bodyHasSvg,
    usedIds,
    'slot-overlay-',
  );

  assembled = injectSlotOrAppend(assembled, '<!-- SLOT:BACKPACK -->', bpLayer);
  assembled = injectSlotOrAppend(assembled, '<!-- SLOT:ARME_DROITE -->', rightLayer);
  assembled = injectSlotOrAppend(assembled, '<!-- SLOT:ARME_GAUCHE -->', leftLayer);
  assembled = injectSlotOrAppend(assembled, '<!-- SLOT:ROLE_OVERLAY -->', overlayLayer);

  if (palette) {
    return recolorTerminatorSvg(assembled, palette);
  }
  if (body.faction === 'imperium') {
    return recolorTerminatorSvg(assembled, DEFAULT_BLOOD_ANGELS_PALETTE);
  }
  return assembled;
}

/**
 * Helper raccourci : compose directement un `UnitSpec` en SVG.
 */
export function composeUnitSpecSvg(spec: UnitSpec, palette?: PaintPalette | null): string {
  return composeUnitSvg(composeUnitSpec(spec), palette);
}

/**
 * Repli vectoriel Canvas 2D synchrone (quand le cache pré-rasterisé n'est pas encore prêt).
 * Dessine le corps puis chaque arme aux coordonnées d'ancrage normalisées, tournés ensemble.
 */
export function drawProceduralComposedUnit(
  ctx: CanvasRenderingContext2D,
  composition: ResolvedUnitComposition,
  size: number,
  angleRad: number,
): void {
  if (!composition.ok || size <= 0) return;
  const { body, equipment } = composition;
  const r = size * 0.36 * body.scale;

  ctx.save();
  ctx.rotate(angleRad - Math.PI / 2);

  // Corps
  ctx.fillStyle = body.fallbackVisual.primaryColor;
  ctx.strokeStyle = body.fallbackVisual.accentColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Armes rapportées aux ancrages (main droite + main gauche)
  const handSlots = [
    { equip: equipment.right, anchor: body.anchors.right },
    { equip: equipment.left, anchor: body.anchors.left },
  ];
  for (const { equip, anchor } of handSlots) {
    if (!equip) continue;
    const ax = (anchor.x - 0.5) * size;
    const ay = (anchor.y - 0.5) * size;
    ctx.fillStyle = equip.fallbackColor;
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.2;
    ctx.fillRect(ax - size * 0.06, ay - size * 0.06, size * 0.12, size * 0.18);
    ctx.strokeRect(ax - size * 0.06, ay - size * 0.06, size * 0.12, size * 0.18);
  }

  ctx.restore();
}
