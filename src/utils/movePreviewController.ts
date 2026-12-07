import { canSalvagerAct } from '../game/actions';
import { getSelectedSalvager } from '../game/board';
import { planSalvagerMove, type MovePreviewResult } from '../game/movePreview';
import type { GameState, MoveType, Point } from '../game/types';

export type PointerInputMode = 'mouse' | 'touch';

export interface MovePreviewUiState {
  /** Destination armée par un premier clic/appui, en attente de confirmation. */
  armedTarget: Point | null;
  /** Case survolée à la souris (toujours `null` sur tactile). */
  hoveredTile: Point | null;
  /** Dernier mode de pointeur observé. */
  inputMode: PointerInputMode;
}

export interface ActiveMovePreview {
  preview: MovePreviewResult;
  armed: boolean;
  inputMode: PointerInputMode;
}

export type TilePressOutcome =
  | { kind: 'NONE' }
  | { kind: 'EXECUTE_ADJACENT'; moveType: MoveType; preview: MovePreviewResult }
  | { kind: 'CONFIRM_PATH'; target: Point; preview: MovePreviewResult }
  | { kind: 'PREVIEW_ARMED'; target: Point; preview: MovePreviewResult }
  | { kind: 'REJECTED'; target: Point; preview: MovePreviewResult };

export function createMovePreviewUiState(inputMode: PointerInputMode = 'mouse'): MovePreviewUiState {
  return {
    armedTarget: null,
    hoveredTile: null,
    inputMode,
  };
}

export function sameTile(a: Point | null | undefined, b: Point | null | undefined): boolean {
  return Boolean(a && b && a.x === b.x && a.y === b.y);
}

/** Met à jour la case survolée : sans effet sur tactile (le survol n'existe pas sur mobile). */
export function updateHoverTile(
  ui: MovePreviewUiState,
  tile: Point | null,
  inputMode: PointerInputMode,
): MovePreviewUiState {
  if (inputMode === 'touch') {
    if (ui.inputMode === 'touch' && ui.hoveredTile === null) return ui;
    return { ...ui, inputMode: 'touch', hoveredTile: null };
  }
  const nextHover = tile ? { x: tile.x, y: tile.y } : null;
  if (ui.inputMode === 'mouse' && sameTile(ui.hoveredTile, nextHover)) return ui;
  return { ...ui, inputMode: 'mouse', hoveredTile: nextHover };
}

export function clearArmedMoveTarget(ui: MovePreviewUiState): MovePreviewUiState {
  if (!ui.armedTarget) return ui;
  return { ...ui, armedTarget: null };
}

/**
 * Calcule l'aperçu de trajet actif (destination armée en priorité, sinon case survolée à la souris).
 * Ignore les cases occupées par un équipier (clic = sélection) ou un Sporulé ciblable.
 */
export function resolveActiveMovePreview(
  ui: MovePreviewUiState,
  state: GameState,
): ActiveMovePreview | null {
  if (!canSalvagerAct(state) || state.targetMode || state.placement) return null;
  const sel = getSelectedSalvager(state);
  if (!sel) return null;

  const armed = ui.armedTarget !== null;
  const candidate = ui.armedTarget ?? (ui.inputMode === 'mouse' ? ui.hoveredTile : null);
  if (!candidate) return null;
  if (candidate.x === sel.x && candidate.y === sel.y) return null;

  // Un clic sur un équipier vivant sélectionne l'équipier : ne pas masquer par un aperçu de trajet rouge.
  if (
    !armed &&
    state.salvagers.some((u) => u.alive && u.id !== sel.id && u.x === candidate.x && u.y === candidate.y)
  ) {
    return null;
  }

  // Un clic sur un Sporulé vivant reste une cible potentielle (reticule / infobulle).
  if (!armed && state.spored.some((s) => s.alive && s.x === candidate.x && s.y === candidate.y)) {
    return null;
  }

  const preview = planSalvagerMove(state, sel, candidate.x, candidate.y);
  if (preview.isSelf) return null;
  return { preview, armed, inputMode: ui.inputMode };
}

/**
 * Machine à états de validation d'un appui/clic sur une case de déplacement :
 * - pas adjacent déjà validable (`isImmediateAdjacentStep`) → exécution immédiate (rétrocompatibilité) ;
 * - trajet multi-étapes à la souris → 1er clic arme/affiche, 2e clic sur la même case confirme ;
 * - trajet multi-étapes sur tactile → 1er appui prévisualise (pas de survol), 2e appui confirme ;
 * - trajet impossible → armé/affiché en rouge avec raison explicite, jamais exécuté.
 */
export function handleMoveTilePress(
  ui: MovePreviewUiState,
  state: GameState,
  target: Point,
  inputMode: PointerInputMode,
): { nextUi: MovePreviewUiState; outcome: TilePressOutcome } {
  const baseUi: MovePreviewUiState =
    inputMode === 'touch'
      ? { ...ui, inputMode: 'touch', hoveredTile: null }
      : { ...ui, inputMode: 'mouse' };

  if (!canSalvagerAct(state) || state.targetMode || state.placement) {
    return { nextUi: clearArmedMoveTarget(baseUi), outcome: { kind: 'NONE' } };
  }
  const sel = getSelectedSalvager(state);
  if (!sel) {
    return { nextUi: clearArmedMoveTarget(baseUi), outcome: { kind: 'NONE' } };
  }

  const preview = planSalvagerMove(state, sel, target.x, target.y);
  if (preview.isSelf) {
    return { nextUi: clearArmedMoveTarget(baseUi), outcome: { kind: 'NONE' } };
  }

  // Rétrocompatibilité : un simple pas adjacent déjà validable s'exécute en un seul appui.
  if (
    preview.possible &&
    preview.isImmediateAdjacentStep &&
    preview.steps.length === 1 &&
    preview.steps[0].kind === 'MOVE'
  ) {
    return {
      nextUi: clearArmedMoveTarget(baseUi),
      outcome: { kind: 'EXECUTE_ADJACENT', moveType: preview.steps[0].moveType, preview },
    };
  }

  // Trajet impossible : afficher le chemin rouge et la raison sans déplacer.
  if (!preview.possible) {
    return {
      nextUi: { ...baseUi, armedTarget: { x: target.x, y: target.y } },
      outcome: { kind: 'REJECTED', target: { x: target.x, y: target.y }, preview },
    };
  }

  // Second appui sur la même destination armée : confirmation et exécution.
  if (sameTile(baseUi.armedTarget, target)) {
    return {
      nextUi: { ...baseUi, armedTarget: null },
      outcome: { kind: 'CONFIRM_PATH', target: { x: target.x, y: target.y }, preview },
    };
  }

  // Premier appui (souris ou tactile) : prévisualise et demande confirmation sans modale.
  return {
    nextUi: { ...baseUi, armedTarget: { x: target.x, y: target.y } },
    outcome: { kind: 'PREVIEW_ARMED', target: { x: target.x, y: target.y }, preview },
  };
}

/** Validation clavier (`Entrée`) de la destination armée ou survolée à la souris. */
export function confirmMovePreviewByKey(
  ui: MovePreviewUiState,
  state: GameState,
): { nextUi: MovePreviewUiState; target: Point; preview: MovePreviewResult } | null {
  if (!canSalvagerAct(state) || state.targetMode || state.placement) return null;
  const sel = getSelectedSalvager(state);
  if (!sel) return null;

  const candidate = ui.armedTarget ?? (ui.inputMode === 'mouse' ? ui.hoveredTile : null);
  if (!candidate) return null;

  const preview = planSalvagerMove(state, sel, candidate.x, candidate.y);
  if (!preview.possible || preview.steps.length === 0) return null;

  return {
    nextUi: { ...ui, armedTarget: null },
    target: { x: candidate.x, y: candidate.y },
    preview,
  };
}
