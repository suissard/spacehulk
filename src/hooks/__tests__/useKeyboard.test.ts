import { describe, expect, it, vi } from 'vitest';
import type { GameAction, Marine } from '../../game/types';
import { handleGameKeyDown, type KeyEventLike, type UseKeyboardOptions } from '../useKeyboard';

function makeMarine(id: string, alive = true): Marine {
  return {
    id,
    code: id.toUpperCase(),
    name: `Frère ${id}`,
    x: 1,
    y: 1,
    dir: 1,
    ap: 4,
    alive,
    overwatch: false,
    guard: false,
    jammed: false,
    hasCat: false,
    sustainedTargetId: null,
    role: 'BOLTER',
    rangedWeapon: 'STORM_BOLTER',
    meleeWeapon: 'POWER_FIST',
    isFlamer: false,
    flamerAmmo: 0,
    assaultAmmo: 0,
    assaultReloads: 0,
    psiPoints: 0,
  } as unknown as Marine;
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
    phase: 'MARINES' as const,
    isAnimating: false,
    prompt: null,
    disabled: false,
    targetMode: null,
    marines: [makeMarine('m1', true), makeMarine('m2', false), makeMarine('m3', true)],
    selectedMarineId: 'm1',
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

  it('cycle les Terminators vivants avec N (suivant) et Maj+N (précédent)', () => {
    const opts = makeOpts({ selectedMarineId: 'm1' });

    // m1 -> m3 (m2 est mort, sauté)
    const nextEv = makeEvent({ key: 'n' });
    expect(handleGameKeyDown(nextEv, opts)).toBe(true);
    expect(nextEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(opts.dispatch).toHaveBeenLastCalledWith({ type: 'SELECT_MARINE', marineId: 'm3' });

    // Maj+N depuis m1 -> revient en boucle sur m3
    const prevEv = makeEvent({ key: 'N', shiftKey: true });
    expect(handleGameKeyDown(prevEv, opts)).toBe(true);
    expect(prevEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(opts.dispatch).toHaveBeenLastCalledWith({ type: 'SELECT_MARINE', marineId: 'm3' });

    // N depuis m3 -> boucle sur m1
    const wrapOpts = makeOpts({ selectedMarineId: 'm3' });
    const wrapEv = makeEvent({ key: 'n' });
    expect(handleGameKeyDown(wrapEv, wrapOpts)).toBe(true);
    expect(wrapOpts.dispatch).toHaveBeenCalledWith({ type: 'SELECT_MARINE', marineId: 'm1' });
  });

  it('conserve la sélection directe par 1..5 et ignore les champs de saisie', () => {
    const opts = makeOpts();
    expect(handleGameKeyDown(makeEvent({ key: '3' }), opts)).toBe(true);
    expect(opts.dispatch).toHaveBeenCalledWith({ type: 'SELECT_MARINE', marineId: 'm3' });

    const inputEv = makeEvent({ key: 'n', target: { tagName: 'INPUT' } });
    expect(handleGameKeyDown(inputEv, opts)).toBe(false);
    expect(inputEv.preventDefault).not.toHaveBeenCalled();
  });
});
