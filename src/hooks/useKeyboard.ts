import { useEffect, useRef } from 'react';
import type { ActionableDoor } from '../game/board';
import type { GameAction, GamePhase, Marine, TargetMode } from '../game/types';

/** Bandeau tactique en attente d'une réponse (Espace y répond). */
export type KeyboardPrompt = 'COMMAND' | 'REACTION_CP' | 'REACTION_OVERWATCH' | 'PLACEMENT' | null;

interface UseKeyboardOptions {
  phase: GamePhase;
  isAnimating: boolean;
  prompt: KeyboardPrompt;
  disabled: boolean;
  targetMode: TargetMode;
  marines: Marine[];
  selectedMarineId: string;
  doorPickerChoices?: ActionableDoor[] | null;
  dispatch: (action: GameAction) => void;
  onUndo: () => void;
  onTogglePause: () => void;
  onEndTurn: () => void;
  onRequestToggleDoor?: () => void;
  onSelectDoorFromPicker?: (doorKey: string) => void;
  onCloseDoorPicker?: () => void;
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

function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  );
}

/** Actions de jeu directes associées à une touche (hors cas spéciaux). */
const KEY_ACTIONS: Record<string, GameAction> = {
  z: { type: 'MOVE_MARINE', moveType: 'FWD' },
  arrowup: { type: 'MOVE_MARINE', moveType: 'FWD' },
  s: { type: 'MOVE_MARINE', moveType: 'BACK' },
  arrowdown: { type: 'MOVE_MARINE', moveType: 'BACK' },
  w: { type: 'MOVE_MARINE', moveType: 'BACK_L' },
  x: { type: 'MOVE_MARINE', moveType: 'BACK_R' },
  a: { type: 'MOVE_MARINE', moveType: 'DIAG_L' },
  r: { type: 'MOVE_MARINE', moveType: 'DIAG_R' },
  q: { type: 'TURN_MARINE', deltaDir: -1 },
  arrowleft: { type: 'TURN_MARINE', deltaDir: -1 },
  d: { type: 'TURN_MARINE', deltaDir: 1 },
  arrowright: { type: 'TURN_MARINE', deltaDir: 1 },
  f: { type: 'FIRE_BUTTON' },
  t: { type: 'SHOOT_BUTTON' },
  o: { type: 'OVERWATCH' },
  e: { type: 'TOGGLE_DOOR', doorKey: null },
  g: { type: 'GUARD' },
  c: { type: 'SPEND_CP' },
  v: { type: 'TOGGLE_ENEMY_RANGE' },
};

const PREVENT_DEFAULT_KEYS = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright']);

export function useKeyboard(options: UseKeyboardOptions): void {
  // Les options changent à chaque rendu : on les lit via une ref pour n'abonner
  // l'écouteur qu'une seule fois.
  const optsRef = useRef(options);
  useEffect(() => {
    optsRef.current = options;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const o = optsRef.current;
      if (o.disabled || e.altKey || isTextField(e.target)) return;
      const k = e.key.toLowerCase();
      const playing = o.phase === 'MARINES' || o.phase === 'STEALERS';

      // Pause disponible pendant les deux phases
      if (k === 'p' && !e.ctrlKey && !e.metaKey && playing) {
        e.preventDefault();
        o.onTogglePause();
        return;
      }

      // Espace répond au bandeau tactique affiché (placement, réaction, Commandement)
      if (e.key === ' ' && o.prompt && !isInteractiveElement(e.target)) {
        e.preventDefault();
        const answer: Record<Exclude<KeyboardPrompt, null>, GameAction> = {
          COMMAND: { type: 'CONFIRM_CP' },
          REACTION_CP: { type: 'REACTION_PASS' },
          REACTION_OVERWATCH: { type: 'REACTION_CONFIRM_SHOOTERS' },
          PLACEMENT: { type: 'AUTO_PLACE_STEALERS' },
        };
        o.dispatch(answer[o.prompt]);
        return;
      }

      const reacting = o.prompt === 'REACTION_CP';
      if (!reacting && (o.phase !== 'MARINES' || o.isAnimating)) return;

      // Annuler : U ou Ctrl/Cmd+Z
      if ((k === 'z' && (e.ctrlKey || e.metaKey)) || (k === 'u' && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        o.onUndo();
        return;
      }
      if (e.ctrlKey || e.metaKey) return;

      if (e.key === 'Escape' && o.doorPickerChoices && o.doorPickerChoices.length > 0) {
        e.preventDefault();
        o.onCloseDoorPicker?.();
        return;
      }

      if (o.doorPickerChoices && o.doorPickerChoices.length > 0 && k >= '1' && k <= '9') {
        const chosen = o.doorPickerChoices[Number(k) - 1];
        if (chosen) {
          e.preventDefault();
          o.onSelectDoorFromPicker?.(chosen.key);
          return;
        }
      }

      if (e.key === 'Escape' && o.targetMode === 'FLAMER') {
        e.preventDefault();
        o.dispatch({ type: 'FIRE_BUTTON' });
        return;
      }
      if (e.key === 'Escape' && o.targetMode && o.targetMode !== 'FLAMER') {
        e.preventDefault();
        o.dispatch({ type: 'PSI_TARGET', mode: o.targetMode });
        return;
      }

      // Ne pas détourner Espace quand le joueur active un bouton au clavier
      if (e.key === ' ' && isInteractiveElement(e.target)) return;

      if (e.key === ' ') {
        e.preventDefault();
        if (!reacting) o.onEndTurn();
        return;
      }

      // Tab : Terminator vivant suivant (Maj+Tab : précédent)
      if (e.key === 'Tab') {
        const alive = o.marines.filter((m) => m.alive);
        if (alive.length === 0) return;
        e.preventDefault();
        const idx = alive.findIndex((m) => m.id === o.selectedMarineId);
        const step = e.shiftKey ? -1 : 1;
        const next = alive[(idx + step + alive.length) % alive.length];
        o.dispatch({ type: 'SELECT_MARINE', marineId: next.id });
        return;
      }

      if (k >= '1' && k <= '5') {
        const marine = o.marines[Number(k) - 1];
        if (marine && marine.alive) {
          o.dispatch({ type: 'SELECT_MARINE', marineId: marine.id });
        }
        return;
      }

      if (k === 'e' && o.onRequestToggleDoor) {
        e.preventDefault();
        o.onRequestToggleDoor();
        return;
      }

      const action = KEY_ACTIONS[k];
      if (action) {
        if (PREVENT_DEFAULT_KEYS.has(k)) e.preventDefault();
        o.dispatch(action);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
