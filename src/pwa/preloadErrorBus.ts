type PreloadErrorListener = (open: boolean) => void;

let pending = false;
const listeners = new Set<PreloadErrorListener>();

function emit(open: boolean): void {
  for (const listener of listeners) {
    listener(open);
  }
}

export function notifyPreloadError(): void {
  pending = true;
  emit(true);
}

export function dismissPreloadError(): void {
  pending = false;
  emit(false);
}

export function isPreloadErrorPending(): boolean {
  return pending;
}

export function subscribePreloadError(listener: PreloadErrorListener): () => void {
  listeners.add(listener);
  if (pending) listener(true);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Intercepte `vite:preloadError` dès `main.tsx` sans bloquer le thread ni dépendre
 * de l'arbre React applicatif : si l'événement survient avant le montage du dialogue,
 * l'état `pending` reste actif et ouvre la modale dès l'abonnement.
 */
export function attachPreloadErrorListener(
  win: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
): () => void {
  const onPreloadError = (event: Event) => {
    event.preventDefault();
    notifyPreloadError();
  };
  win.addEventListener('vite:preloadError', onPreloadError);
  return () => {
    win.removeEventListener('vite:preloadError', onPreloadError);
  };
}
