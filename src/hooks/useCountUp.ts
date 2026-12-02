import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../utils/juice';

/** Interpolation ease-out cubique (0 → 1). */
export function easeOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - (1 - c) ** 3;
}

/**
 * Valeur affichée qui « roule » vers `target` (compteur de machine à sous).
 * Démarre à `from` au montage (par défaut : `target`, donc pas d'animation initiale).
 */
export function useCountUp(target: number, durationMs = 650, from?: number): number {
  const [shown, setShown] = useState(from ?? target);
  const shownRef = useRef(shown);
  shownRef.current = shown;

  useEffect(() => {
    const start = shownRef.current;
    if (start === target) return;
    if (
      prefersReducedMotion() ||
      typeof window === 'undefined' ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      setShown(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = easeOutCubic((now - t0) / durationMs);
      setShown(Math.round(start + (target - start) * p));
      if (p < 1) raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [target, durationMs]);

  return shown;
}
