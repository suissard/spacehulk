import { useEffect } from 'react';
import type { GameAction, GamePhase } from '../game/types';

interface UseKeyboardOptions {
  phase: GamePhase;
  isAnimating: boolean;
  disabled: boolean;
  dispatch: (action: GameAction) => void;
}

export function useKeyboard({ phase, isAnimating, disabled, dispatch }: UseKeyboardOptions): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disabled || phase !== 'MARINES' || isAnimating) return;
      const k = e.key.toLowerCase();
      if (k === 'z' || k === 'arrowup') {
        dispatch({ type: 'MOVE_MARINE', moveType: 'FWD' });
      } else if (k === 's' || k === 'arrowdown') {
        dispatch({ type: 'MOVE_MARINE', moveType: 'BACK' });
      } else if (k === 'q' || k === 'arrowleft') {
        dispatch({ type: 'TURN_MARINE', deltaDir: -1, cost: 1 });
      } else if (k === 'd' || k === 'arrowright') {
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
  }, [phase, isAnimating, disabled, dispatch]);
}
