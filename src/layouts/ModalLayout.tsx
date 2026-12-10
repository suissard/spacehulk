import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Outlet } from 'react-router-dom';
import { activateModalSession, handleModalKeyDown } from '../components/ux/modalA11y';

function getPortalTarget(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.body ?? null;
}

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
 * avec portail `document.body`, feuille glissante mobile, verrouillage scroll, piège à focus,
 * touche Échap, restauration du focus et fermeture sur l'arrière-plan.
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
    const cleanupSession = activateModalSession(dialogRef.current, document);

    const onKeyDown = (e: KeyboardEvent) => {
      handleModalKeyDown(
        e,
        dialogRef.current,
        disableClose ? undefined : onCloseRef.current,
        document.activeElement,
      );
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      cleanupSession();
    };
  }, [disableClose]);

  const handleBackdropMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (!disableClose && e.target === e.currentTarget && onClose) {
      onClose();
    }
  };

  const overlay = (
    <div
      data-layout="modal"
      data-modal-scrim="true"
      data-presentation="sheet"
      className="sh-modal-scrim sh-modal-scrim--sheet sh-scrim-enter fixed inset-0 backdrop-blur-sm flex z-50"
      onMouseDown={handleBackdropMouseDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        className={`sh-modal-surface sh-modal-surface--sheet sh-sheet-enter w-full ${maxWidthClass} flex flex-col border ${borderClass} overflow-hidden`}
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

  const target = getPortalTarget();
  return target ? createPortal(overlay, target) : overlay;
}
