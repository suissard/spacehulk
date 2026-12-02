import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { Outlet } from 'react-router-dom';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export interface ModalLayoutProps {
  title: string;
  subtitle?: string;
  titleId: string;
  descriptionId?: string;
  maxWidthClass?: string;
  borderClass?: string;
  headerActions?: ReactNode;
  onClose?: () => void;
  disableClose?: boolean;
  children?: ReactNode;
}

/**
 * Layout de route modale : affiche un contenu en surcouche sur un layout parent (`GameLayout`)
 * avec piège à focus, touche Échap, restauration du focus et fermeture sur l'arrière-plan.
 */
export function ModalLayout({
  title,
  subtitle,
  titleId,
  descriptionId,
  maxWidthClass = 'max-w-3xl',
  borderClass = 'border-[var(--amber-500)]',
  headerActions,
  onClose,
  disableClose = false,
  children,
}: ModalLayoutProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const container = dialogRef.current;
    if (container) {
      const focusables = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      const target = focusables[0] ?? container;
      target.focus({ preventScroll: true });
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!disableClose && onCloseRef.current) {
          e.preventDefault();
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);

      if (focusables.length === 0) {
        e.preventDefault();
        dialogRef.current.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!active || active === first || !dialogRef.current.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !dialogRef.current.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [disableClose]);

  const handleBackdropMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (!disableClose && e.target === e.currentTarget && onClose) {
      onClose();
    }
  };

  return (
    <div
      data-layout="modal"
      className="sh-modal-scrim sh-scrim-enter fixed inset-0 backdrop-blur-sm flex items-center justify-center z-50"
      onMouseDown={handleBackdropMouseDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        className={`sh-modal-surface sh-modal-enter w-full ${maxWidthClass} max-h-[90dvh] flex flex-col border ${borderClass} overflow-hidden`}
      >
        <div className="p-3 sm:p-4 bg-gradient-to-r from-amber-950/85 via-stone-900 to-slate-900 border-b border-amber-700/40 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-orbitron text-sm sm:text-base font-black text-[var(--text-primary)] tracking-wider leading-tight break-words"
            >
              {title}
            </h2>
            {subtitle && (
              <p
                id={descriptionId}
                className="text-xs text-[var(--amber-300)] font-semibold leading-snug break-words"
              >
                {subtitle}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {headerActions}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                disabled={disableClose}
                aria-label={`Fermer ${title}`}
                className="sh-btn sh-btn--neutre sh-btn--icon"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {children ?? <Outlet />}
        </div>
      </div>
    </div>
  );
}
