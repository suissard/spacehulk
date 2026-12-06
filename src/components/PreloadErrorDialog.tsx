import { useEffect, useState } from 'react';
import {
  dismissPreloadError,
  isPreloadErrorPending,
  subscribePreloadError,
} from '../pwa/preloadErrorBus';
import { ConfirmDialog } from './ConfirmDialog';

export interface PreloadErrorDialogProps {
  onReload?: () => void;
}

/**
 * Modale autonome montée à la racine pour proposer le rechargement lorsqu'un chunk
 * haché a disparu du serveur (`vite:preloadError`), sans importer l'arbre applicatif.
 */
export function PreloadErrorDialog({
  onReload = () => window.location.reload(),
}: PreloadErrorDialogProps) {
  const [open, setOpen] = useState<boolean>(() => isPreloadErrorPending());

  useEffect(() => {
    return subscribePreloadError(setOpen);
  }, []);

  return (
    <ConfirmDialog
      open={open}
      titleId="preload-error-dialog-title"
      title="Mise à jour disponible"
      message="Une nouvelle version de l’application est disponible. Recharge la page pour continuer."
      confirmLabel="Recharger"
      cancelLabel="Plus tard"
      confirmVariant="valider"
      onConfirm={onReload}
      onCancel={dismissPreloadError}
    />
  );
}
