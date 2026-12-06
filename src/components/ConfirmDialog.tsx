import { useRef, type ReactNode } from 'react';
import type { ActionVariant } from '../utils/actionVariants';
import { ActionButton } from './ActionButton';
import { ModalDialog } from './ModalDialog';

export interface ConfirmDialogProps {
  open: boolean;
  titleId: string;
  title: ReactNode;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant?: ActionVariant;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Fenêtre de confirmation modale accessible (focus piégé, Échap, portail)
 * construite sur `ModalDialog` pour remplacer `window.confirm`.
 */
export function ConfirmDialog({
  open,
  titleId,
  title,
  message,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  confirmVariant = 'combat',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const descriptionId = `${titleId}-desc`;

  return (
    <ModalDialog
      open={open}
      onClose={onCancel}
      titleId={titleId}
      descriptionId={descriptionId}
      presentation="dialog"
      maxWidthClass="max-w-md"
      title={title}
      closeLabel={cancelLabel}
      initialFocusRef={cancelBtnRef}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            className="sh-btn sh-btn--neutre sh-btn--md"
          >
            {cancelLabel}
          </button>
          <ActionButton variant={confirmVariant} size="md" onClick={onConfirm}>
            {confirmLabel}
          </ActionButton>
        </div>
      }
    >
      <p id={descriptionId} className="text-sm leading-relaxed text-[var(--text-secondary)]">
        {message}
      </p>
    </ModalDialog>
  );
}
