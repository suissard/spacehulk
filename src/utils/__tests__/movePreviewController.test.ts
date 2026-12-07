import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../../game/board';
import { createInitialState, startMission } from '../../game/engine';
import type { GameState } from '../../game/types';
import {
  confirmMovePreviewByKey,
  createMovePreviewUiState,
  handleMoveTilePress,
  resolveActiveMovePreview,
  updateHoverTile,
} from '../movePreviewController';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';

function openCorridor(): GameState {
  const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
    rng: () => 0.5,
  }).state;
  const d1 = getEdgeKey(4, 8, 5, 8);
  const d2 = getEdgeKey(7, 8, 8, 8);
  return {
    ...base,
    doors: {
      ...base.doors,
      [d1]: { ...base.doors[d1], open: true },
      [d2]: { ...base.doors[d2], open: true },
    },
    salvagers: base.salvagers.map((m) =>
      m.id === 'm1' ? { ...m, x: 4, y: 8, dir: 1, ap: 4 } : { ...m, alive: false },
    ),
  };
}

describe('Axe 1 — Validation de prévisualisation souris vs mobile (tactile)', () => {
  it('souris : prévisualise au survol, un seul appui ne déplace pas, deux appuis confirment', () => {
    const s = openCorridor();
    let ui = createMovePreviewUiState('mouse');

    // Survol d'une destination à 3 cases : trace le chemin et le coût exact (3 PA)
    ui = updateHoverTile(ui, { x: 7, y: 8 }, 'mouse');
    const hovered = resolveActiveMovePreview(ui, s);
    expect(hovered).not.toBeNull();
    expect(hovered!.armed).toBe(false);
    expect(hovered!.preview.possible).toBe(true);
    expect(hovered!.preview.cost).toBe(3);

    // 1er clic souris : arme la destination mais NE DÉPLACE PAS
    const first = handleMoveTilePress(ui, s, { x: 7, y: 8 }, 'mouse');
    expect(first.outcome.kind).toBe('PREVIEW_ARMED');
    ui = first.nextUi;
    expect(ui.armedTarget).toEqual({ x: 7, y: 8 });

    // 2e clic souris sur la même destination : CONFIRME l'exécution
    const second = handleMoveTilePress(ui, s, { x: 7, y: 8 }, 'mouse');
    expect(second.outcome.kind).toBe('CONFIRM_PATH');
    if (second.outcome.kind === 'CONFIRM_PATH') {
      expect(second.outcome.target).toEqual({ x: 7, y: 8 });
      expect(second.outcome.preview.cost).toBe(3);
    }
    expect(second.nextUi.armedTarget).toBeNull();
  });

  it('souris : la touche Entrée confirme une destination survolée ou armée', () => {
    const s = openCorridor();
    const ui = updateHoverTile(createMovePreviewUiState('mouse'), { x: 6, y: 8 }, 'mouse');
    const confirmed = confirmMovePreviewByKey(ui, s);
    expect(confirmed).not.toBeNull();
    expect(confirmed!.target).toEqual({ x: 6, y: 8 });
    expect(confirmed!.preview.cost).toBe(2);
  });

  it('mobile (tactile) : le survol est ignoré, le 1er appui prévisualise, le 2e appui confirme', () => {
    const s = openCorridor();
    let ui = createMovePreviewUiState('touch');

    // Un événement de survol en mode tactile ne crée pas d'aperçu
    ui = updateHoverTile(ui, { x: 7, y: 8 }, 'touch');
    expect(ui.hoveredTile).toBeNull();
    expect(resolveActiveMovePreview(ui, s)).toBeNull();

    // 1er appui tactile : prévisualise sans déplacer
    const tap1 = handleMoveTilePress(ui, s, { x: 7, y: 8 }, 'touch');
    expect(tap1.outcome.kind).toBe('PREVIEW_ARMED');
    ui = tap1.nextUi;
    const active = resolveActiveMovePreview(ui, s);
    expect(active).not.toBeNull();
    expect(active!.armed).toBe(true);
    expect(active!.inputMode).toBe('touch');
    expect(active!.preview.cost).toBe(3);

    // 2e appui sur une AUTRE case : déplace la prévisualisation sans exécuter
    const tapOther = handleMoveTilePress(ui, s, { x: 6, y: 8 }, 'touch');
    expect(tapOther.outcome.kind).toBe('PREVIEW_ARMED');
    expect(tapOther.nextUi.armedTarget).toEqual({ x: 6, y: 8 });

    // 2e appui sur la même case (6,8) : confirme l'exécution
    const tapConfirm = handleMoveTilePress(tapOther.nextUi, s, { x: 6, y: 8 }, 'touch');
    expect(tapConfirm.outcome.kind).toBe('CONFIRM_PATH');
  });

  it('rétrocompatibilité : un pas adjacent déjà validable s’exécute en un seul appui', () => {
    const s = openCorridor();
    const ui = createMovePreviewUiState('mouse');
    const press = handleMoveTilePress(ui, s, { x: 5, y: 8 }, 'mouse');
    expect(press.outcome.kind).toBe('EXECUTE_ADJACENT');
    if (press.outcome.kind === 'EXECUTE_ADJACENT') {
      expect(press.outcome.moveType).toBe('FWD');
    }
  });

  it('refuse un déplacement impossible avec la raison explicite même après plusieurs appuis', () => {
    const s = openCorridor();
    let ui = createMovePreviewUiState('mouse');
    // (9,8) coûte 5 PA > 4 PA disponibles
    const first = handleMoveTilePress(ui, s, { x: 9, y: 8 }, 'mouse');
    expect(first.outcome.kind).toBe('REJECTED');
    if (first.outcome.kind === 'REJECTED') {
      expect(first.outcome.preview.reason).toContain('Pas assez de PA');
    }
    ui = first.nextUi;
    const second = handleMoveTilePress(ui, s, { x: 9, y: 8 }, 'mouse');
    expect(second.outcome.kind).toBe('REJECTED');
  });
});
