import type { KeyboardEvent } from 'react';

/**
 * Navigation clavier WAI-ARIA (flèches Gauche/Droite/Haut/Bas, Début/Fin)
 * pour un `tablist` ou `radiogroup`.
 */
export function handleRovingKeyDown<T>(
  e: KeyboardEvent<HTMLElement>,
  items: readonly T[],
  currentIndex: number,
  onSelect: (item: T, nextIndex: number) => void,
): void {
  if (items.length <= 1) return;
  let nextIndex: number | null = null;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    nextIndex = (currentIndex + 1) % items.length;
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    nextIndex = (currentIndex - 1 + items.length) % items.length;
  } else if (e.key === 'Home') {
    nextIndex = 0;
  } else if (e.key === 'End') {
    nextIndex = items.length - 1;
  }
  if (nextIndex === null || nextIndex === currentIndex) return;
  e.preventDefault();
  onSelect(items[nextIndex], nextIndex);
  const container = e.currentTarget.parentElement;
  const siblings = container?.querySelectorAll<HTMLElement>('[role="tab"], [role="radio"]');
  siblings?.[nextIndex]?.focus();
}
