import { useEffect, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { activateModalSession, handleModalKeyDown } from './ux/modalA11y';

export type ModalPresentation = 'sheet' | 'dialog';

/**
 * Cible du portail : `document.body`. Sans portail, une modale rendue dans un
 * ancêtre transformé (animations d'entrée de page) voyait son `position: fixed`
 * se résoudre par rapport à cet ancêtre : grand vide au-dessus de la feuille et
 * double défilement. Rendue côté serveur (tests de rendu), on retombe sur un
 * rendu en ligne pour rester testable.
 */
function getPortalTarget(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.body ?? null;
}

export interface ModalDialogProps {
  open: boolean;
  onClose?: () => void;
  titleId: string;
  descriptionId?: string;
  maxWidthClass?: string;
  borderClass?: string;
  /** 'sheet' (défaut) : feuille glissante pleine largeur sur mobile, centrée et bornée sur desktop. */
  presentation?: ModalPresentation;
  /** En-tête structuré optionnel : si fourni, gère titre, sous-titre et bouton fermer ≥ 44px. */
  title?: ReactNode;
  subtitle?: ReactNode;
  headerIcon?: ReactNode;
  headerBadge?: ReactNode;
  closeLabel?: string;
  showCloseButton?: boolean;
  /** Pied fixe optionnel sous le corps défilant (ex. bouton d'action principal). */
  footer?: ReactNode;
  /** Élément cible du focus initial à l'ouverture. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  children?: ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  titleId,
  descriptionId,
  maxWidthClass = 'max-w-lg',
  borderClass = 'border-[var(--border-default)]',
  presentation = 'sheet',
  title,
  subtitle,
  headerIcon,
  headerBadge,
  closeLabel = 'Fermer la fenêtre',
  showCloseButton = true,
  footer,
  initialFocusRef,
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const cleanupSession = activateModalSession(
      dialogRef.current,
      document,
      initialFocusRef?.current ?? null,
    );

    const onKeyDown = (e: KeyboardEvent) => {
      handleModalKeyDown(e, dialogRef.current, onCloseRef.current, document.activeElement);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      cleanupSession();
    };
  }, [open, initialFocusRef]);

  if (!open) return null;

  const handleBackdropMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && onClose) {
      onClose();
    }
  };

  const isSheet = presentation === 'sheet';
  const scrimModeClass = isSheet ? 'sh-modal-scrim--sheet' : 'sh-modal-scrim--dialog';
  const surfaceModeClass = isSheet
    ? 'sh-modal-surface--sheet sh-sheet-enter'
    : 'sh-modal-surface--dialog sh-modal-enter';

  const overlay = (
    <div
      data-modal-scrim="true"
      data-presentation={presentation}
      className={`sh-modal-scrim ${scrimModeClass} sh-scrim-enter fixed inset-0 backdrop-blur-sm flex z-50`}
      onMouseDown={handleBackdropMouseDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        className={`sh-modal-surface ${surfaceModeClass} w-full ${maxWidthClass} flex flex-col border ${borderClass} overflow-hidden`}
      >
        {title !== undefined ? (
          <>
            <header className="px-4 py-3 bg-gradient-to-r from-slate-900 via-stone-900 to-slate-950 border-b border-[var(--border-default)] flex items-start justify-between gap-3 shrink-0">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                {headerIcon && <div className="shrink-0 mt-0.5">{headerIcon}</div>}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2
                      id={titleId}
                      className="font-orbitron text-sm sm:text-base font-black text-[var(--text-primary)] leading-snug break-words"
                    >
                      {title}
                    </h2>
                    {headerBadge}
                  </div>
                  {subtitle && (
                    <p
                      id={descriptionId}
                      className="text-xs sm:text-sm text-[var(--amber-300)] font-semibold leading-snug break-words"
                    >
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>
              {showCloseButton && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={closeLabel}
                  className="sh-btn sh-btn--neutre sh-btn--icon shrink-0"
                >
                  ✕
                </button>
              )}
            </header>

            <div className="sh-modal-body p-4 space-y-4">{children}</div>

            {footer && (
              <footer className="px-4 py-3 bg-slate-950/95 border-t border-[var(--border-default)] shrink-0">
                {footer}
              </footer>
            )}
          </>
        ) : (
          children
        )}
      </div>
    </div>
  );

  const target = getPortalTarget();
  return target ? createPortal(overlay, target) : overlay;
}
