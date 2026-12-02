import { Suspense, type ReactNode } from 'react';
import { useAdminAccess } from '../hooks/useAdminAccess';
import type { AdminAccess } from '../net/adminAccess';
import { NotFoundPage } from '../pages/NotFoundPage';

function AdminLoading({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-panel)] p-6 text-center text-sm text-[var(--text-secondary)]"
    >
      {label}
    </div>
  );
}

/**
 * Rendu pur du garde : la page n'est montée (et son code chargé) que si l'accès est
 * accordé ; sinon le visiteur voit la 404 standard, sans indice sur l'existence de la page.
 */
export function AdminGuardView({ access, children }: { access: AdminAccess; children?: ReactNode }) {
  if (access === 'checking') return <AdminLoading label="Vérification des habilitations…" />;
  if (access !== 'granted') return <NotFoundPage />;
  return <Suspense fallback={<AdminLoading label="Chargement de l’outil…" />}>{children}</Suspense>;
}

/** Garde de route des outils d'administration. */
export function AdminGuard({ children }: { children?: ReactNode }) {
  const access = useAdminAccess();
  return <AdminGuardView access={access}>{children}</AdminGuardView>;
}
