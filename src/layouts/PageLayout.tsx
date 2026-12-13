import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router-dom';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export interface PageLayoutProps {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  badge?: ReactNode;
  breadcrumbs: readonly BreadcrumbItem[];
  actions?: ReactNode;
  maxWidthClass?: string;
  children?: ReactNode;
}

/**
 * Gabarit générique pour les pages de contenu (fil d'Ariane, en-tête de section,
 * actions contextuelles et zone de contenu). Ne contient aucune logique métier.
 */
export function PageLayout({
  title,
  breadcrumbs,
  actions,
  maxWidthClass = 'max-w-4xl',
  children,
}: PageLayoutProps) {
  const showBreadcrumbs = breadcrumbs.length > 1;
  const showTopStrip = showBreadcrumbs || Boolean(actions);

  return (
    <section
      data-layout="page"
      aria-labelledby="page-layout-title"
      className={`sh-page-enter mx-auto w-full ${maxWidthClass} space-y-3`}
    >
      <h1 id="page-layout-title" className="sr-only">
        {title}
      </h1>

      {showTopStrip && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {showBreadcrumbs ? (
            <nav
              aria-label="Fil d'Ariane"
              className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] flex-wrap"
            >
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <span
                    key={`${crumb.label}-${idx}`}
                    className="inline-flex items-center gap-1.5 min-w-0"
                  >
                    {idx > 0 && (
                      <span aria-hidden="true" className="text-slate-600">
                        /
                      </span>
                    )}
                    {crumb.to && !isLast ? (
                      <Link
                        to={crumb.to}
                        className="min-h-[44px] inline-flex items-center px-1.5 rounded hover:text-[var(--amber-300)] transition-colors"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      <span
                        aria-current={isLast ? 'page' : undefined}
                        className={isLast ? 'font-semibold text-[var(--amber-300)]' : ''}
                      >
                        {crumb.label}
                      </span>
                    )}
                  </span>
                );
              })}
            </nav>
          ) : (
            <span />
          )}

          {actions && <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div>}
        </div>
      )}

      {/* Surface de contenu */}
      <div className="space-y-3.5">{children ?? <Outlet />}</div>
    </section>
  );
}
