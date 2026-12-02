/**
 * Résolution du mode d'affichage du HUD supérieur selon la largeur du viewport.
 *
 * Trois paliers alignés sur les points de rupture du layout principal :
 * - \`compact\` (\`< 640 px\`) : deux lignes dédiées, libellé de phase court (\`ÉQUIPE\` / \`VERDURE\`),
 *   outils secondaires (y compris vitesse IA) regroupés dans le menu « … ».
 * - \`medium\` (\`640 px – 1023 px\`) : libellé de phase complet (\`VOTRE TOUR\` / \`PHASE SPORULÉE\`),
 *   compteurs complets, outils secondaires regroupés dans le menu « … », avec retour à la ligne
 *   souple (`flex-wrap`) si la largeur reste juste (ex. 640 px ou badge hors-ligne).
 * - `wide` (`>= 1024 px`) : barre complète sur une ligne avec tous les outils en accès direct
 *   (le bouton Journal est masqué car le panneau Télémétrie est visible dans la barre latérale).
 */

export type HudLayoutMode = 'compact' | 'medium' | 'wide';

/** Largeur maximale (incluse) du mode compact (mobile portrait). */
export const HUD_COMPACT_MAX_WIDTH = 639;

/** Largeur maximale (incluse) du mode intermédiaire (tablette / fenêtre réduite). */
export const HUD_MEDIUM_MAX_WIDTH = 1023;

export interface HudLayoutConfig {
  mode: HudLayoutMode;
  /** Style du libellé de phase : court (`ÉQUIPE`) ou complet (`VOTRE TOUR`). */
  phaseLabelStyle: 'short' | 'full';
  /** Affiche le titre complet de la mission (en plus du code) quand l'espace xl le permet. */
  showMissionTitle: boolean;
  /** Affiche le bouton de vitesse IA directement dans la barre (sinon dans le menu « … »). */
  showInlineAiSpeed: boolean;
  /** Affiche le bouton d'ouverture du Journal Télémétrie (masqué >= 1024 px car visible en sidebar). */
  showLogButton: boolean;
  /** Affiche tous les boutons secondaires directement dans la barre (sinon dans le menu « … »). */
  showInlineSecondaryTools: boolean;
  /** Force une disposition sur deux lignes distinctes (identité puis compteurs + outils). */
  forceTwoRows: boolean;
}

/**
 * Détermine le mode d'affichage du HUD à partir de la largeur du viewport en pixels.
 */
export function resolveHudLayoutMode(viewportWidth: number): HudLayoutMode {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= HUD_COMPACT_MAX_WIDTH) {
    return 'compact';
  }
  if (viewportWidth <= HUD_MEDIUM_MAX_WIDTH) {
    return 'medium';
  }
  return 'wide';
}

/**
 * Retourne la configuration d'affichage détaillée correspondant au mode du HUD.
 */
export function getHudLayoutConfig(mode: HudLayoutMode): HudLayoutConfig {
  switch (mode) {
    case 'compact':
      return {
        mode,
        phaseLabelStyle: 'short',
        showMissionTitle: false,
        showInlineAiSpeed: false,
        showLogButton: true,
        showInlineSecondaryTools: false,
        forceTwoRows: true,
      };
    case 'medium':
      return {
        mode,
        phaseLabelStyle: 'full',
        showMissionTitle: false,
        showInlineAiSpeed: true,
        showLogButton: true,
        showInlineSecondaryTools: false,
        forceTwoRows: false,
      };
    case 'wide':
      return {
        mode,
        phaseLabelStyle: 'full',
        showMissionTitle: true,
        showInlineAiSpeed: true,
        showLogButton: false,
        showInlineSecondaryTools: true,
        forceTwoRows: false,
      };
  }
}
