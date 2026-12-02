import { mergePaletteWithDefaults, PAINT_SLOTS, type PaintPalette } from './palette';

function escapeRegexLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const STYLE_BLOCK_RE = /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/i;

/**
 * Produit une variante SVG recolorée d'un exosquelette de Ferrailleur :
 * 1. Met à jour de manière ciblée les déclarations `--couleur-…: #rrggbb;`
 *    strictement à l'intérieur du bloc `<style>…</style>`.
 * 2. Résout chaque référence `var(--couleur-…)` dans le reste du document
 *    afin qu'aucune variable CSS non résolue ne subsiste (garantissant la
 *    compatibilité universelle de rastérisation via `Blob` + `Image`), sans
 *    jamais altérer la géométrie (`<path>`, `<use>`, `<defs>`, `<filter>`).
 */
export function recolorSalvagerSvg(svgSource: string, palette: PaintPalette): string {
  const resolved = mergePaletteWithDefaults(palette);

  const styleMatch = STYLE_BLOCK_RE.exec(svgSource);
  let beforeStyle = '';
  let styleBlock = '';
  let afterStyle = svgSource;

  if (styleMatch) {
    const startIdx = styleMatch.index;
    const endIdx = startIdx + styleMatch[0].length;
    beforeStyle = svgSource.slice(0, startIdx);
    const openTag = styleMatch[1];
    let styleContent = styleMatch[2];
    const closeTag = styleMatch[3];
    afterStyle = svgSource.slice(endIdx);

    for (const def of PAINT_SLOTS) {
      const color = resolved[def.slot];
      const declRe = new RegExp(
        `(${escapeRegexLiteral(def.cssVar)})(\\s*:\\s*)#[0-9a-fA-F]{3,8}(\\s*;)`,
        'g',
      );
      styleContent = styleContent.replace(declRe, `$1$2${color}$3`);
    }

    styleBlock = `${openTag}${styleContent}${closeTag}`;
  }

  // Résoudre chaque var(--couleur-…) hors du bloc <style> par correspondance exacte du nom
  for (const def of PAINT_SLOTS) {
    const color = resolved[def.slot];
    const token = `var(${def.cssVar})`;
    if (beforeStyle.includes(token)) {
      beforeStyle = beforeStyle.split(token).join(color);
    }
    if (afterStyle.includes(token)) {
      afterStyle = afterStyle.split(token).join(color);
    }
  }

  return `${beforeStyle}${styleBlock}${afterStyle}`;
}
