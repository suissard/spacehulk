import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ADMIN_NAV_ITEMS } from '../../domain/routes';

/**
 * Navigation entre outils admin, collée en haut du défilement.
 * Sur mobile, la barre du jeu ne contient pas les entrées admin : sans ceci,
 * changer d'outil impose de repasser par les Paramètres.
 */
export function AdminNav() {
  // Volontairement sans useLocation/<Link> : les pages admin sont aussi rendues
  // hors routeur (tests), et un lien classique suffit entre outils.
  const pathname = typeof window === 'undefined' ? '' : window.location.pathname;
  const base = pathname.includes('/admin/') ? pathname.slice(0, pathname.indexOf('/admin/')) : '';
  const activeRef = useRef<HTMLAnchorElement | null>(null);
  // Les 4 outils ne tiennent pas en 390px : on amène l'outil courant en vue.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);
  return (
    <nav
      aria-label="Outils d'administration"
      className="sticky top-0 z-30 -mx-1 flex gap-1.5 overflow-x-auto bg-[var(--surface-base)]/95 px-1 py-2 backdrop-blur"
    >
      {ADMIN_NAV_ITEMS.map((tool) => {
        const active = pathname.endsWith(tool.to);
        return (
          <a
            key={tool.to}
            href={`${base}${tool.to}`}
            ref={active ? activeRef : undefined}
            aria-current={active ? 'page' : undefined}
            className={`inline-flex min-h-[44px] shrink-0 items-center rounded-xl border px-3 text-sm font-bold transition ${
              active
                ? 'border-[var(--amber-500)] bg-[var(--amber-500)]/15 text-[var(--amber-200)]'
                : 'border-[var(--border-subtle)] bg-[var(--surface-panel)] text-[var(--text-secondary)]'
            }`}
          >
            <span aria-hidden="true">{tool.icon}</span> {tool.label}
          </a>
        );
      })}
    </nav>
  );
}

/** Panneau de section des outils admin. */
export function AdminPanel({
  title,
  actions,
  children,
  className = '',
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-panel)] p-3 space-y-3 sm:p-4 ${className}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-orbitron text-base font-bold text-[var(--amber-300)] sm:text-sm">
          {title}
        </h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

/** Champ de formulaire étiqueté. */
export function AdminField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-[var(--text-secondary)]">
      <span className="font-semibold text-[var(--text-primary)]">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>}
    </label>
  );
}

export const adminInputClass =
  'min-h-[44px] w-full min-w-0 rounded-lg border border-[var(--border-default)] bg-slate-950/70 px-2.5 text-base text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--amber-500)] sm:min-h-[40px] sm:text-sm';

/** Case à cocher étiquetée. */
export function AdminCheck({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    // Zone tactile = le label entier (≥44px de haut), pas seulement la case :
    // toucher le texte coche/décoche aussi.
    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-2 text-sm text-[var(--text-primary)] active:bg-white/5">
      <input
        type="checkbox"
        className="h-6 w-6 shrink-0 accent-[var(--amber-500)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  );
}

/** Tuile de statistique (valeur principale + détail). */
export function StatTile({
  label,
  value,
  detail,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/50 px-3 py-2 min-w-0">
      <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">{label}</div>
      <div className="font-orbitron text-lg font-bold text-[var(--text-primary)] sh-tabular">
        {value}
      </div>
      {detail && <div className="text-xs text-[var(--text-secondary)] sh-tabular">{detail}</div>}
    </div>
  );
}

export interface Column<T> {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  align?: 'left' | 'right';
}

/**
 * Conteneur de tableau défilable horizontalement, confiné à la largeur du
 * panneau. Sur mobile, un tableau large sans indice a l'air tronqué : on
 * affiche « Faire défiler » et un fondu à droite tant qu'il reste des
 * colonnes hors écran (détecté à la mesure, pas en dur).
 */
export function AdminTableScroll({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [scrollable, setScrollable] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setScrollable(el.scrollWidth > el.clientWidth + 4);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
  }, []);
  useEffect(() => {
    update();
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [update, children]);
  return (
    <div className={`space-y-1 ${className}`}>
      {scrollable && (
        <p aria-hidden="true" className="text-[11px] text-[var(--text-muted)] sm:hidden">
          ← Faire défiler le tableau →
        </p>
      )}
      <div className="relative">
        <div
          ref={ref}
          onScroll={update}
          className="overflow-x-auto rounded-lg [-webkit-overflow-scrolling:touch] [scrollbar-width:thin]"
        >
          {children}
        </div>
        {scrollable && !atEnd && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 rounded-r-lg bg-gradient-to-l from-black/55 to-transparent sm:hidden"
          />
        )}
      </div>
    </div>
  );
}

/** Tableau de données compact, défilable horizontalement. */
export function DataTable<T>({
  rows,
  columns,
  empty = 'Aucune donnée.',
}: {
  rows: readonly T[];
  columns: readonly Column<T>[];
  empty?: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-[var(--text-muted)]">{empty}</p>;
  return (
    <AdminTableScroll>
      <table className="w-full text-[13px] sh-tabular sm:text-xs">
        <thead>
          <tr className="text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
            {columns.map((c) => (
              <th
                key={c.key}
                className={`whitespace-nowrap px-2.5 py-2 font-semibold first:sticky first:left-0 first:z-10 first:bg-[var(--surface-panel)] first:shadow-[8px_0_8px_-8px_rgba(0,0,0,0.9)] ${c.align === 'right' ? 'text-right' : 'text-left'}`}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={i}
              className="border-b border-[var(--border-subtle)]/40 text-[var(--text-primary)]"
            >
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={`whitespace-nowrap px-2.5 py-2 first:sticky first:left-0 first:z-10 first:bg-[var(--surface-panel)] first:shadow-[8px_0_8px_-8px_rgba(0,0,0,0.9)] ${c.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </AdminTableScroll>
  );
}

/** Histogramme en barres verticales (SVG, sans dépendance). */
export function BarChart({
  values,
  labelOf,
  title,
}: {
  values: readonly number[];
  labelOf: (i: number) => string;
  title: string;
}) {
  const max = Math.max(1, ...values);
  const w = 100 / Math.max(1, values.length);
  return (
    <figure className="space-y-1">
      <svg
        viewBox="0 0 100 40"
        className="w-full h-28"
        role="img"
        aria-label={title}
        preserveAspectRatio="none"
      >
        {values.map((v, i) => {
          const h = (v / max) * 36;
          return (
            <rect
              key={i}
              x={i * w + w * 0.1}
              y={38 - h}
              width={w * 0.8}
              height={h}
              fill="var(--amber-400)"
              opacity={v ? 0.85 : 0.15}
            >
              <title>{`${labelOf(i)} : ${v}`}</title>
            </rect>
          );
        })}
        <line x1="0" y1="38" x2="100" y2="38" stroke="var(--border-default)" strokeWidth="0.3" />
      </svg>
      <figcaption className="flex justify-between text-[10px] text-[var(--text-muted)] sh-tabular">
        <span>{labelOf(0)}</span>
        <span>{title}</span>
        <span>{labelOf(values.length - 1)}</span>
      </figcaption>
    </figure>
  );
}
