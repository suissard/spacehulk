import { useEffect } from 'react';
import type { GameAction, GamePhase, Marine, TargetMode } from '../game/types';

interface UseKeyboardOptions {
  phase: GamePhase;
  isAnimating: boolean;
  disabled: boolean;
  targetMode: TargetMode;
  marines: Marine[];
  dispatch: (action: GameAction) => void;
}

function isInteractiveElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'BUTTON' ||
    tag === 'INPUT' ||
    tag === 'SELECT' ||
    tag === 'TEXTAREA' ||
    tag === 'A' ||
    target.isContentEditable
  );
}

export function useKeyboard({
  phase,
  isAnimating,
  disabled,
  targetMode,
  marines,
  dispatch,
}: UseKeyboardOptions): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disabled || phase !== 'MARINES' || isAnimating) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Escape' && targetMode === 'FLAMER') {
        e.preventDefault();
        dispatch({ type: 'FIRE_BUTTON' });
        return;
      }

      // Ne pas détourner Espace quand le joueur active un bouton au clavier
      if (e.key === ' ' && isInteractiveElement(e.target)) {
        return;
      }

      const k = e.key.toLowerCase();
      if (k >= '1' && k <= '5') {
        const marine = marines[Number(k) - 1];
        if (marine && marine.alive) {
          dispatch({ type: 'SELECT_MARINE', marineId: marine.id });
        }
      } else if (k === 'z' || k === 'arrowup') {
        e.preventDefault();
        dispatch({ type: 'MOVE_MARINE', moveType: 'FWD' });
      } else if (k === 's' || k === 'arrowdown') {
        e.preventDefault();
        dispatch({ type: 'MOVE_MARINE', moveType: 'BACK' });
      } else if (k === 'q' || k === 'arrowleft') {
        e.preventDefault();
        dispatch({ type: 'TURN_MARINE', deltaDir: -1, cost: 1 });
      } else if (k === 'd' || k === 'arrowright') {
        e.preventDefault();
        dispatch({ type: 'TURN_MARINE', deltaDir: 1, cost: 1 });
      } else if (k === 'f') {
        dispatch({ type: 'FIRE_BUTTON' });
      } else if (k === 'o') {
        dispatch({ type: 'OVERWATCH' });
      } else if (k === 'e') {
        dispatch({ type: 'TOGGLE_DOOR', doorKey: null });
      } else if (k === 'g') {
        dispatch({ type: 'GUARD' });
      } else if (k === ' ') {
        e.preventDefault();
        dispatch({ type: 'END_MARINE_TURN' });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, isAnimating, disabled, targetMode, marines, dispatch]);
}
