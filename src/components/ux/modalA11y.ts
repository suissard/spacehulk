export const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export interface FocusableElementLike {
  focus: (options?: { preventScroll?: boolean }) => void;
  getAttribute?: (name: string) => string | null;
  hasAttribute?: (name: string) => boolean;
  offsetParent?: Element | null;
  style?: { display?: string; visibility?: string };
  isConnected?: boolean;
}

export interface ModalContainerLike {
  querySelectorAll: (selector: string) => ArrayLike<FocusableElementLike>;
  focus: (options?: { preventScroll?: boolean }) => void;
  contains?: (other: never) => boolean;
}

export interface DocumentLike {
  activeElement: unknown;
  contains?: (other: never) => boolean;
  body?: { style?: { overflow?: string } } | null;
}

function isFocusableVisible(el: FocusableElementLike, activeElement: unknown): boolean {
  if (el.hasAttribute?.('disabled')) return false;
  if (el.getAttribute?.('aria-hidden') === 'true') return false;
  if (el.style?.display === 'none' || el.style?.visibility === 'hidden') return false;
  if (typeof el.offsetParent !== 'undefined' && el.offsetParent === null && el !== activeElement) {
    // Dans un navigateur réel, offsetParent === null sauf si position:fixed ou élément masqué ;
    // les tests synthétiques sans layout peuvent omettre offsetParent (undefined).
    return false;
  }
  return true;
}

/** Retourne les éléments focusables visibles dans le conteneur de la modale. */
export function getFocusableElements(
  container: ModalContainerLike | null,
  activeElement: unknown = null,
): FocusableElementLike[] {
  if (!container) return [];
  const raw = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR));
  return raw.filter((el) => isFocusableVisible(el, activeElement));
}

function isFocusTargetStillInDocument(target: unknown, doc: DocumentLike): boolean {
  if (!target || typeof target !== 'object') return false;
  const candidate = target as FocusableElementLike;
  if (typeof candidate.focus !== 'function') return false;
  if (typeof candidate.isConnected === 'boolean') return candidate.isConnected;
  const docContains = doc.contains as ((node: unknown) => boolean) | undefined;
  if (typeof docContains === 'function') return docContains.call(doc, target);
  return true;
}

/**
 * Active le cycle de vie d'accessibilité d'une modale :
 * - mémorise l'élément déclencheur actif ;
 * - verrouille le défilement de la page arrière (`body.style.overflow = 'hidden'`) ;
 * - place le focus initial à l'intérieur de la modale ;
 * - retourne un nettoyeur qui restaure le défilement et rend le focus au déclencheur.
 */
export function activateModalSession(
  container: ModalContainerLike | null,
  doc: DocumentLike,
  initialFocusEl?: FocusableElementLike | null,
): () => void {
  const previouslyFocused = doc.activeElement;
  const bodyStyle = doc.body?.style;
  const previousOverflow = bodyStyle ? bodyStyle.overflow : undefined;

  if (bodyStyle) {
    bodyStyle.overflow = 'hidden';
  }

  if (container) {
    const focusables = getFocusableElements(container, doc.activeElement);
    const target = initialFocusEl ?? focusables[0] ?? container;
    target.focus({ preventScroll: true });
  }

  return () => {
    if (bodyStyle && previousOverflow !== undefined) {
      bodyStyle.overflow = previousOverflow;
    }
    if (isFocusTargetStillInDocument(previouslyFocused, doc)) {
      (previouslyFocused as FocusableElementLike).focus({ preventScroll: true });
    }
  };
}

/**
 * Gère les touches clavier d'une modale (`Escape` pour fermer, `Tab`/`Shift+Tab`
 * pour piéger le focus dans le conteneur).
 */
export function handleModalKeyDown(
  e: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault' | 'stopPropagation'>,
  container: ModalContainerLike | null,
  onClose: (() => void) | undefined,
  activeElement: unknown,
): boolean {
  if (e.key === 'Escape') {
    if (onClose) {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return true;
    }
    return false;
  }

  if (e.key !== 'Tab' || !container) return false;

  const focusables = getFocusableElements(container, activeElement);
  if (focusables.length === 0) {
    e.preventDefault();
    container.focus({ preventScroll: true });
    return true;
  }

  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const containsFn = container.contains as ((node: unknown) => boolean) | undefined;
  const inside = containsFn ? containsFn.call(container, activeElement) : true;

  if (e.shiftKey) {
    if (!activeElement || activeElement === first || !inside) {
      e.preventDefault();
      last.focus();
      return true;
    }
  } else if (!activeElement || activeElement === last || !inside) {
    e.preventDefault();
    first.focus();
    return true;
  }

  return false;
}
