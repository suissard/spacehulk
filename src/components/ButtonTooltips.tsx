import { useEffect, useRef, useState } from 'react';
import {
  TOOLTIP_MAX_WIDTH,
  computeTooltipPosition,
  type TooltipLayout,
} from '../utils/uxHelpers';

interface ActiveTooltip {
  text: string;
  layout: TooltipLayout;
}

/** Sélecteur CSS des éléments interactifs éligibles aux tooltips globaux. */
export const TOOLTIP_TARGET_SELECTOR =
  'button[data-tooltip], a[data-tooltip], [role="button"][data-tooltip], [tabindex="0"][data-tooltip]';

/**
 * Couche globale affichant un tooltip rapide et lisible au survol ou au focus clavier
 * de tout bouton ou lien portant l'attribut `data-tooltip`.
 */
export function ButtonTooltips() {
  const [tip, setTip] = useState<ActiveTooltip | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeTargetRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const hide = () => {
      clearTimer();
      activeTargetRef.current = null;
      setTip(null);
    };

    const showForElement = (el: HTMLElement, immediate: boolean) => {
      const text = el.getAttribute('data-tooltip');
      if (!text) return;
      clearTimer();
      activeTargetRef.current = el;

      const present = () => {
        if (!document.contains(el)) return;
        const freshText = el.getAttribute('data-tooltip');
        if (!freshText) return;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        setTip({
          text: freshText,
          layout: computeTooltipPosition(rect, window.innerWidth, window.innerHeight),
        });
      };

      if (immediate) {
        present();
      } else {
        timerRef.current = window.setTimeout(present, 140);
      }
    };

    const findTooltipButton = (target: EventTarget | null): HTMLElement | null => {
      if (!(target instanceof Element)) return null;
      return target.closest<HTMLElement>(TOOLTIP_TARGET_SELECTOR);
    };

    const onMouseOver = (e: MouseEvent) => {
      const btn = findTooltipButton(e.target);
      if (!btn) return;
      if (btn === activeTargetRef.current) return;
      showForElement(btn, false);
    };

    const onMouseOut = (e: MouseEvent) => {
      const btn = findTooltipButton(e.target);
      if (!btn) return;
      const nextBtn = findTooltipButton(e.relatedTarget);
      if (nextBtn === btn) return;
      if (nextBtn) {
        showForElement(nextBtn, false);
      } else {
        hide();
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const btn = findTooltipButton(e.target);
      if (!btn) return;
      showForElement(btn, true);
    };

    const onFocusOut = (e: FocusEvent) => {
      const btn = findTooltipButton(e.target);
      if (btn && btn === activeTargetRef.current) hide();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };

    document.addEventListener('mouseover', onMouseOver);
    document.addEventListener('mouseout', onMouseOut);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimer();
      document.removeEventListener('mouseover', onMouseOver);
      document.removeEventListener('mouseout', onMouseOut);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('scroll', hide, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  if (!tip) return null;

  const transform =
    tip.layout.placement === 'above' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)';

  return (
    <div
      role="tooltip"
      style={{
        left: `${tip.layout.left}px`,
        top: `${tip.layout.top}px`,
        transform,
        maxWidth: `${TOOLTIP_MAX_WIDTH}px`,
      }}
      className="fixed z-50 pointer-events-none px-2.5 py-1.5 rounded-lg bg-slate-950/95 border border-amber-400/75 text-[11px] font-medium leading-snug text-slate-100 text-center shadow-2xl"
    >
      {tip.text}
    </div>
  );
}
