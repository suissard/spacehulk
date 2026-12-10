import type { ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';

export interface RootNavItem {
  to: string;
  label: string;
  shortLabel?: string;
  icon: string;
  badgeCount?: number;
  end?: boolean;
  mobileNav?: boolean;
  /** Desktop : icône seule (libellé en infobulle et pour les lecteurs d'écran). */
  iconOnly?: boolean;
  /** Autres chemins qui rendent l'entrée active (section à plusieurs pages, ex. Archives). */
  activePaths?: readonly string[];
}

function matchesActivePaths(pathname: string, paths: readonly string[] | undefined): boolean {
  if (!paths) return false;
  return paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export interface RootLayoutProps {
  brandTo?: string;
  brandCode?: string;
  brandTitle: string;
  brandSubtitle?: string;
  currencySlot?: ReactNode;
  navItems: readonly RootNavItem[];
  quickActions?: ReactNode;
  footerSlot?: ReactNode;
  children?: ReactNode;
}

/**
 * Chrome applicatif général (en-tête sticky, navigation principale desktop + mobile,
 * solde / accès rapides et pied optionnel). Indépendant de toute logique métier.
 */
export function RootLayout({
  brandTo = '/',
  brandCode = 'TN',
  brandTitle,
  brandSubtitle,
  currencySlot,
  navItems,
  quickActions,
  footerSlot,
  children,
}: RootLayoutProps) {
  const mobileNavItems = navItems.filter((item) => item.mobileNav !== false);
  const { pathname } = useLocation();

  return (
    <div
      data-layout="root"
      className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[radial-gradient(circle_at_top,#1f140d_0%,#0c0e10_48%,#08090a_100%)] text-[var(--text-primary)]"
    >
      {/* En-tête sticky mobile-first */}
      <header className="shrink-0 z-20 bg-slate-950/85 backdrop-blur-md border-b border-[var(--border-default)] safe-top safe-x">
        <div className="mx-auto w-full max-w-5xl px-3 sm:px-5 min-h-[56px] py-1.5 flex items-center justify-between gap-2">
          <Link to={brandTo} className="flex items-center gap-2.5 min-w-0 rounded-lg group">
            <span
              aria-hidden="true"
              className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-700 to-stone-950 border border-amber-400/70 flex items-center justify-center font-orbitron text-sm font-black text-amber-200 shadow-lg shrink-0 transition-transform group-hover:scale-105"
            >
              {brandCode}
            </span>
            <span className="min-w-0">
              <span className="block font-orbitron text-sm sm:text-lg font-black tracking-wider text-[var(--text-primary)] truncate leading-tight">
                {brandTitle}
              </span>
              {brandSubtitle && (
                <span className="block text-[11px] sm:text-xs text-[var(--amber-300)] font-semibold truncate leading-tight">
                  {brandSubtitle}
                </span>
              )}
            </span>
          </Link>

          {/* Navigation principale desktop */}
          <nav
            aria-label="Navigation principale"
            className="hidden md:flex items-center gap-1 mx-2"
          >
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={item.iconOnly ? item.label : undefined}
                className={({ isActive }) =>
                  `sh-nav-link min-h-[44px] px-2.5 py-1.5 rounded-lg border text-xs font-orbitron font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                    isActive || matchesActivePaths(pathname, item.activePaths)
                      ? 'sh-nav-link--active bg-amber-950/85 border-amber-400/90 text-amber-200 shadow-sm'
                      : 'bg-slate-900/60 border-transparent text-[var(--text-secondary)] hover:bg-slate-800/80 hover:text-[var(--text-primary)] hover:border-[var(--border-default)]'
                  }`
                }
              >
                <span aria-hidden="true">{item.icon}</span>
                <span className={item.iconOnly ? 'sr-only' : undefined}>
                  {item.shortLabel ?? item.label}
                </span>
                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span
                    aria-label={`${item.badgeCount} disponible${item.badgeCount > 1 ? 's' : ''}`}
                    className="px-1.5 py-0.5 rounded-full bg-cyan-900 border border-cyan-400 text-[11px] font-bold text-cyan-100 sh-tabular leading-none"
                  >
                    {item.badgeCount}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Monnaie & actions rapides */}
          <div className="flex items-center gap-1.5 shrink-0">
            {currencySlot}
            {quickActions}
          </div>
        </div>
      </header>

      {/* Contenu principal défilable */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden safe-x">
        <div className="mx-auto w-full max-w-5xl px-3 py-3 sm:px-5 sm:py-5 space-y-4">
          {children ?? <Outlet />}
          {footerSlot && <div className="pt-1">{footerSlot}</div>}
        </div>
      </div>

      {/* Barre de navigation mobile basse (cibles >= 44px, zéro débordement à 390px) */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden shrink-0 z-20 bg-slate-950/95 backdrop-blur-md border-t border-[var(--border-default)] safe-bottom safe-x"
      >
        <div
          className="grid gap-1 px-1.5 py-1"
          style={{
            gridTemplateColumns: `repeat(${Math.max(1, mobileNavItems.length)}, minmax(0, 1fr))`,
          }}
        >
          {mobileNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `sh-mobile-tab relative min-h-[48px] px-1 py-1 rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[11px] font-orbitron font-bold min-w-0 ${
                  isActive || matchesActivePaths(pathname, item.activePaths)
                    ? 'sh-mobile-tab--active bg-amber-950/85 border-amber-400/90 text-amber-200'
                    : 'bg-transparent border-transparent text-[var(--text-secondary)] hover:bg-slate-900/80'
                }`
              }
            >
              <span aria-hidden="true" className="text-sm leading-none">
                {item.icon}
              </span>
              <span className="truncate w-full text-center leading-tight">
                {item.shortLabel ?? item.label}
              </span>
              {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                <span
                  aria-label={`${item.badgeCount} disponible${item.badgeCount > 1 ? 's' : ''}`}
                  className="absolute top-0.5 right-1 px-1 min-w-[18px] h-[18px] rounded-full bg-cyan-900 border border-cyan-400 text-[11px] font-bold text-cyan-100 flex items-center justify-center sh-tabular leading-none"
                >
                  {item.badgeCount}
                </span>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
