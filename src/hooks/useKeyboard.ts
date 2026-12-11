import { useEffect, useRef } from 'react';
import type { ActionableDoor } from '../game/board';
import type { GameAction, GamePhase, Salvager, TargetMode } from '../game/types';

/** Bandeau tactique en attente d'une réponse (Espace y répond). */
export type KeyboardPrompt =
  | 'COMMAND'
  | 'REACTION_CP'
  | 'REACTION_OVERWATCH'
  | 'REACTION_UNJAM'
  | 'PLACEMENT'
  | null;

export interface UseKeyboardOptions {
  phase: GamePhase;
  isAnimating: boolean;
  prompt: KeyboardPrompt;
  disabled: boolean;
  targetMode: TargetMode;
  salvagers: Salvager[];
  selectedSalvagerId: string;
  doorPickerChoices?: ActionableDoor[] | null;
  dispatch: (action: GameAction) => void;
  onUndo: () => void;
  onTogglePause: () => void;
  onEndTurn: () => void;
  onRequestToggleDoor?: () => void;
  onSelectDoorFromPicker?: (doorKey: string) => void;
  onCloseDoorPicker?: () => void;
  onConfirmMovePreview?: () => boolean;
  onCancelMovePreview?: () => boolean;
}

export interface KeyEventLike {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  target: EventTarget | { tagName?: string; isContentEditable?: boolean } | null;
  preventDefault: () => void;
}

function getTargetElement(
  target: KeyEventLike['target'],
): { tagName?: string; isContentEditable?: boolean } | null {
  if (!target || typeof target !== 'object') return null;
  if (typeof HTMLElement !== 'undefined' && target instanceof HTMLElement) return target;
  if ('tagName' in target || 'isContentEditable' in target) return target;
  return null;
}

function isInteractiveElement(target: KeyEventLike['target']): boolean {
  const el = getTargetElement(target);
  if (!el) return false;
  const tag = el.tagName?.toUpperCase();
  return (
    tag === 'BUTTON' ||
    tag === 'INPUT' ||
    tag === 'SELECT' ||
    tag === 'TEXTAREA' ||
    tag === 'A' ||
    Boolean(el.isContentEditable)
  );
}

function isTextField(target: KeyEventLike['target']): boolean {
  const el = getTargetElement(target);
  if (!el) return false;
  const tag = el.tagName?.toUpperCase();
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    Boolean(el.isContentEditable)
  );
}

/** Actions de jeu directes associées à une touche (hors cas spéciaux). */
const KEY_ACTIONS: Record<string, GameAction> = {
  z: { type: 'MOVE_SALVAGER', moveType: 'FWD' },
  arrowup: { type: 'MOVE_SALVAGER', moveType: 'FWD' },
  s: { type: 'MOVE_SALVAGER', moveType: 'BACK' },
  arrowdown: { type: 'MOVE_SALVAGER', moveType: 'BACK' },
  w: { type: 'MOVE_SALVAGER', moveType: 'BACK_L' },
  x: { type: 'MOVE_SALVAGER', moveType: 'BACK_R' },
  a: { type: 'MOVE_SALVAGER', moveType: 'DIAG_L' },
  r: { type: 'MOVE_SALVAGER', moveType: 'DIAG_R' },
  q: { type: 'TURN_SALVAGER', deltaDir: -1 },
  arrowleft: { type: 'TURN_SALVAGER', deltaDir: -1 },
  d: { type: 'TURN_SALVAGER', deltaDir: 1 },
  arrowright: { type: 'TURN_SALVAGER', deltaDir: 1 },
  f: { type: 'FIRE_BUTTON' },
  t: { type: 'SHOOT_BUTTON' },
  o: { type: 'OVERWATCH' },
  e: { type: 'TOGGLE_DOOR', doorKey: null },
  b: { type: 'WELD_DOOR', doorKey: null },
  g: { type: 'GUARD' },
  l: { type: 'PICKUP_LOOT', lootId: null },
  k: { type: 'SEAL_SPAWN', entryPos: null },
  c: { type: 'SPEND_CP' },
  v: { type: 'TOGGLE_ENEMY_RANGE' },
};

const PREVENT_DEFAULT_KEYS = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright']);

/**
 * Traite un événement clavier de `/jeu`.
 * Retourne `true` si la touche a été consommée, `false` si le navigateur doit
 * garder son comportement natif (notamment `Tab` / `Maj+Tab` pour la navigation focus).
 */
export function handleGameKeyDown(e: KeyEventLike, o: UseKeyboardOptions): boolean {
  if (o.disabled || e.altKey || isTextField(e.target)) return false;
  const k = e.key.toLowerCase();
  const playing = o.phase === 'SALVAGERS' || o.phase === 'SPORED';

  // Pause disponible pendant les deux phases
  if (k === 'p' && !e.ctrlKey && !e.metaKey && playing) {
    e.preventDefault();
    o.onTogglePause();
    return true;
  }

  // Espace répond au bandeau tactique affiché (placement, réaction, Commandement)
  if (e.key === ' ' && o.prompt && !isInteractiveElement(e.target)) {
    e.preventDefault();
    const answer: Record<Exclude<KeyboardPrompt, null>, GameAction> = {
      COMMAND: { type: 'CONFIRM_CP' },
      REACTION_CP: { type: 'REACTION_PASS' },
      REACTION_OVERWATCH: { type: 'REACTION_CONFIRM_SHOOTERS' },
      REACTION_UNJAM: { type: 'REACTION_PASS' },
      PLACEMENT: { type: 'AUTO_PLACE_SPORED' },
    };
    o.dispatch(answer[o.prompt]);
    return true;
  }

  const reacting = o.prompt === 'REACTION_CP';
  if (!reacting && (o.phase !== 'SALVAGERS' || o.isAnimating)) return false;

  // Annuler : U ou Ctrl/Cmd+Z
  if ((k === 'z' && (e.ctrlKey || e.metaKey)) || (k === 'u' && !e.ctrlKey && !e.metaKey)) {
    e.preventDefault();
    o.onUndo();
    return true;
  }
  if (e.ctrlKey || e.metaKey) return false;

  if (e.key === 'Escape' && o.doorPickerChoices && o.doorPickerChoices.length > 0) {
    e.preventDefault();
    o.onCloseDoorPicker?.();
    return true;
  }

  if (o.doorPickerChoices && o.doorPickerChoices.length > 0 && k >= '1' && k <= '9') {
    const chosen = o.doorPickerChoices[Number(k) - 1];
    if (chosen) {
      e.preventDefault();
      o.onSelectDoorFromPicker?.(chosen.key);
      return true;
    }
  }

  if (e.key === 'Escape' && o.targetMode === 'TORCH') {
    e.preventDefault();
    o.dispatch({ type: 'FIRE_BUTTON' });
    return true;
  }
  if (e.key === 'Escape' && o.targetMode && o.targetMode !== 'TORCH') {
    e.preventDefault();
    o.dispatch({ type: 'CEM_TARGET', mode: o.targetMode });
    return true;
  }

  if (e.key === 'Escape' && o.onCancelMovePreview?.()) {
    e.preventDefault();
    return true;
  }

  if (e.key === 'Enter' && !isInteractiveElement(e.target) && o.onConfirmMovePreview?.()) {
    e.preventDefault();
    return true;
  }

  // Ne pas détourner Espace quand le joueur active un bouton au clavier
  if (e.key === ' ' && isInteractiveElement(e.target)) return false;

  if (e.key === ' ') {
    e.preventDefault();
    if (!reacting) o.onEndTurn();
    return true;
  }

  // N : Ferrailleur vivant suivant (Maj+N : précédent). Tab/Maj+Tab restent libres pour le focus natif.
  if (k === 'n') {
    const alive = o.salvagers.filter((m) => m.alive);
    if (alive.length === 0) return false;
    e.preventDefault();
    const idx = alive.findIndex((m) => m.id === o.selectedSalvagerId);
    const step = e.shiftKey ? -1 : 1;
    const next = alive[(idx + step + alive.length) % alive.length];
    o.dispatch({ type: 'SELECT_SALVAGER', salvagerId: next.id });
    return true;
  }

  if (k >= '1' && k <= '5') {
    const salvager = o.salvagers[Number(k) - 1];
    if (salvager && salvager.alive) {
      o.dispatch({ type: 'SELECT_SALVAGER', salvagerId: salvager.id });
      return true;
    }
    return false;
  }

  if (k === 'e' && o.onRequestToggleDoor) {
    e.preventDefault();
    o.onRequestToggleDoor();
    return true;
  }

  const action = KEY_ACTIONS[k];
  if (action) {
    if (PREVENT_DEFAULT_KEYS.has(k)) e.preventDefault();
    o.dispatch(action);
    return true;
  }

  return false;
}

export function useKeyboard(options: UseKeyboardOptions): void {
  // Les options changent à chaque rendu : on les lit via une ref pour n'abonner
  // l'écouteur qu'une seule fois.
  const optsRef = useRef(options);
  useEffect(() => {
    optsRef.current = options;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      handleGameKeyDown(e, optsRef.current);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
