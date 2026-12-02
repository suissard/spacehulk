import { describe, expect, it, vi } from 'vitest';
import type { GameAction, Salvager } from '../../game/types';
import { handleGameKeyDown, type KeyEventLike, type UseKeyboardOptions } from '../useKeyboard';

function makeSalvager(id: string, alive = true): Salvager {
  return {
    id,
    code: id.toUpperCase(),
    name: `Ferrailleur ${id}`,
    x: 1,
    y: 1,
    dir: 1,
    ap: 4,
    alive,
    overwatch: false,
    guard: false,
    jammed: false,
    hasBlackBox: false,
    sustainedTarget: null,
    role: 'SALVAGER',
    ranged: 'HEAVY_RIVETER',
    melee: 'HYDRAULIC_CLAW',
    isTorch: false,
    ammo: 0,
    reloads: 0,
    cem: 0,
  } as unknown as Salvager;
}

function makeEvent(overrides: Partial<Omit<KeyEventLike, 'preventDefault'>> = {}) {
  const preventDefault = vi.fn();
  return {
    key: '',
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    target: null,
    ...overrides,
    preventDefault,
  };
}

function makeOpts(overrides: Partial<Omit<UseKeyboardOptions, 'dispatch'>> = {}) {
  const dispatch = vi.fn<(action: GameAction) => void>();
  return {
    phase: 'SALVAGERS' as const,
    isAnimating: false,
    prompt: null,
    disabled: false,
    targetMode: null,
    salvagers: [makeSalvager('m1', true), makeSalvager('m2', false), makeSalvager('m3', true)],
    selectedSalvagerId: 'm1',
    onUndo: vi.fn(),
    onTogglePause: vi.fn(),
    onEndTurn: vi.fn(),
    ...overrides,
    dispatch,
  };
}

describe('handleGameKeyDown (accessibilité clavier /jeu — B6)', () => {
  it('laisse Tab et Maj+Tab libres pour la navigation focus native', () => {
    const opts = makeOpts();
    const tabEv = makeEvent({ key: 'Tab' });
    const shiftTabEv = makeEvent({ key: 'Tab', shiftKey: true });

    expect(handleGameKeyDown(tabEv, opts)).toBe(false);
    expect(handleGameKeyDown(shiftTabEv, opts)).toBe(false);
    expect(tabEv.preventDefault).not.toHaveBeenCalled();
    expect(shiftTabEv.preventDefault).not.toHaveBeenCalled();
    expect(opts.dispatch).not.toHaveBeenCalled();
  });

  it('cycle les Ferrailleurs vivants avec N (suivant) et Maj+N (précédent)', () => {
    const opts = makeOpts({ selectedSalvagerId: 'm1' });

    // m1 -> m3 (m2 est hors combat, sauté)
    const nextEv = makeEvent({ key: 'n' });
    expect(handleGameKeyDown(nextEv, opts)).toBe(true);
    expect(nextEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(opts.dispatch).toHaveBeenLastCalledWith({ type: 'SELECT_SALVAGER', salvagerId: 'm3' });

    // Maj+N depuis m1 -> revient en boucle sur m3
    const prevEv = makeEvent({ key: 'N', shiftKey: true });
    expect(handleGameKeyDown(prevEv, opts)).toBe(true);
    expect(prevEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(opts.dispatch).toHaveBeenLastCalledWith({ type: 'SELECT_SALVAGER', salvagerId: 'm3' });

    // N depuis m3 -> boucle sur m1
    const wrapOpts = makeOpts({ selectedSalvagerId: 'm3' });
    const wrapEv = makeEvent({ key: 'n' });
    expect(handleGameKeyDown(wrapEv, wrapOpts)).toBe(true);
    expect(wrapOpts.dispatch).toHaveBeenCalledWith({ type: 'SELECT_SALVAGER', salvagerId: 'm1' });
  });

  it('conserve la sélection directe par 1..5 et ignore les champs de saisie', () => {
    const opts = makeOpts();
    expect(handleGameKeyDown(makeEvent({ key: '3' }), opts)).toBe(true);
    expect(opts.dispatch).toHaveBeenCalledWith({ type: 'SELECT_SALVAGER', salvagerId: 'm3' });

    const inputEv = makeEvent({ key: 'n', target: { tagName: 'INPUT' } });
    expect(handleGameKeyDown(inputEv, opts)).toBe(false);
    expect(inputEv.preventDefault).not.toHaveBeenCalled();
  });

  it('gère les déplacements, rotations, actions tactiques, pause et annulation (M9)', () => {
    const opts = makeOpts();
    expect(handleGameKeyDown(makeEvent({ key: 'ArrowUp' }), opts)).toBe(true);
    expect(opts.dispatch).toHaveBeenLastCalledWith({ type: 'MOVE_SALVAGER', moveType: 'FWD' });

    expect(handleGameKeyDown(makeEvent({ key: 'q' }), opts)).toBe(true);
    expect(opts.dispatch).toHaveBeenLastCalledWith({ type: 'TURN_SALVAGER', deltaDir: -1 });

    expect(handleGameKeyDown(makeEvent({ key: 'o' }), opts)).toBe(true);
    expect(opts.dispatch).toHaveBeenLastCalledWith({ type: 'OVERWATCH' });

    expect(handleGameKeyDown(makeEvent({ key: 'g' }), opts)).toBe(true);
    expect(opts.dispatch).toHaveBeenLastCalledWith({ type: 'GUARD' });

    expect(handleGameKeyDown(makeEvent({ key: 'f' }), opts)).toBe(true);
    expect(opts.dispatch).toHaveBeenLastCalledWith({ type: 'FIRE_BUTTON' });

    expect(handleGameKeyDown(makeEvent({ key: 'c' }), opts)).toBe(true);
    expect(opts.dispatch).toHaveBeenLastCalledWith({ type: 'SPEND_CP' });

    expect(handleGameKeyDown(makeEvent({ key: 'u' }), opts)).toBe(true);
    expect(opts.onUndo).toHaveBeenCalledTimes(1);

    expect(handleGameKeyDown(makeEvent({ key: 'z', ctrlKey: true }), opts)).toBe(true);
    expect(opts.onUndo).toHaveBeenCalledTimes(2);

    expect(handleGameKeyDown(makeEvent({ key: 'p' }), opts)).toBe(true);
    expect(opts.onTogglePause).toHaveBeenCalledTimes(1);
  });

  it('gère Espace (fin de tour, prompts tactiques, respect des boutons focalisés) et Échap (M9)', () => {
    const opts = makeOpts();
    // Espace sur bouton focalisé : laissé au navigateur
    expect(handleGameKeyDown(makeEvent({ key: ' ', target: { tagName: 'BUTTON' } }), opts)).toBe(
      false,
    );
    expect(opts.onEndTurn).not.toHaveBeenCalled();

    // Espace sans prompt → fin de tour
    expect(handleGameKeyDown(makeEvent({ key: ' ' }), opts)).toBe(true);
    expect(opts.onEndTurn).toHaveBeenCalledTimes(1);

    // Espace sur prompt COMMAND → CONFIRM_CP
    const cmdOpts = makeOpts({ prompt: 'COMMAND' });
    expect(handleGameKeyDown(makeEvent({ key: ' ' }), cmdOpts)).toBe(true);
    expect(cmdOpts.dispatch).toHaveBeenCalledWith({ type: 'CONFIRM_CP' });

    // Échap annule le ciblage TORCH ou ferme le sélecteur de porte
    const torchOpts = makeOpts({ targetMode: 'TORCH' });
    expect(handleGameKeyDown(makeEvent({ key: 'Escape' }), torchOpts)).toBe(true);
    expect(torchOpts.dispatch).toHaveBeenCalledWith({ type: 'FIRE_BUTTON' });

    const onCloseDoorPicker = vi.fn();
    const onSelectDoorFromPicker = vi.fn();
    const doorOpts = makeOpts({
      doorPickerChoices: [
        {
          key: '1,1|2,1',
          door: { x1: 1, y1: 1, x2: 2, y2: 1, open: false },
          label: 'Porte à l’est',
          actionLabel: 'Ouvrir',
          edgeCenter: { x: 1.5, y: 1 },
        },
      ],
      onCloseDoorPicker,
      onSelectDoorFromPicker,
    });
    expect(handleGameKeyDown(makeEvent({ key: '1' }), doorOpts)).toBe(true);
    expect(onSelectDoorFromPicker).toHaveBeenCalledWith('1,1|2,1');
    expect(handleGameKeyDown(makeEvent({ key: 'Escape' }), doorOpts)).toBe(true);
    expect(onCloseDoorPicker).toHaveBeenCalledTimes(1);
  });

  it('ignore toutes les touches lorsque disabled=true ou isAnimating=true (hors pause)', () => {
    const disabledOpts = makeOpts({ disabled: true });
    expect(handleGameKeyDown(makeEvent({ key: 'z' }), disabledOpts)).toBe(false);
    expect(handleGameKeyDown(makeEvent({ key: 'p' }), disabledOpts)).toBe(false);

    const animOpts = makeOpts({ isAnimating: true });
    expect(handleGameKeyDown(makeEvent({ key: 'z' }), animOpts)).toBe(false);
    expect(handleGameKeyDown(makeEvent({ key: 'p' }), animOpts)).toBe(true);
  });
});
