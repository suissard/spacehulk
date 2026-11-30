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
  eyebrow,
  subtitle,
  badge,
  breadcrumbs,
  actions,
  maxWidthClass = 'max-w-4xl',
  children,
}: PageLayoutProps) {
  return (
    <section
      data-layout="page"
      aria-labelledby="page-layout-title"
      className={`sh-page-enter mx-auto w-full ${maxWidthClass} space-y-3.5`}
    >
      {/* Fil d'Ariane accessible */}
      <nav aria-label="Fil d'Ariane" className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] flex-wrap">
        {breadcrumbs.map((crumb, idx) => {
          const isLast = idx === breadcrumbs.length - 1;
          return (
            <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5 min-w-0">
              {idx > 0 && (
                <span aria-hidden="true" className="text-slate-600">
                  /
                </span>
              )}
              {crumb.to && !isLast ? (
                <Link
                  to={crumb.to}
                  className="min-h-[32px] inline-flex items-center px-1.5 rounded hover:text-[var(--amber-300)] transition-colors truncate"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? 'page' : undefined}
                  className={`truncate ${isLast ? 'font-semibold text-[var(--amber-300)]' : ''}`}
                >
                  {crumb.label}
                </span>
              )}
            </span>
          );
        })}
      </nav>

      {/* En-tête de page unifié */}
      <header className="rounded-2xl border border-[var(--border-default)] bg-gradient-to-r from-red-950/90 via-slate-900/95 to-slate-950 p-3.5 sm:p-4 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          {eyebrow && (
            <p className="font-orbitron text-[11px] font-bold uppercase tracking-wider text-[var(--amber-300)] truncate">
              {eyebrow}
            </p>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            <h1
              id="page-layout-title"
              className="font-orbitron text-base sm:text-xl font-black tracking-wider text-[var(--text-primary)] truncate"
            >
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-snug">
              {subtitle}
            </p>
          )}
        </div>

        {actions && <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div>}
      </header>

      {/* Surface de contenu */}
      <div className="space-y-3.5">{children ?? <Outlet />}</div>
    </section>
  );
}
