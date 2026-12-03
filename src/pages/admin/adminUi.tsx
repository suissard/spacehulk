import type { ReactNode } from 'react';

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
      className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-panel)] p-4 space-y-3 ${className}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-orbitron text-sm font-bold text-[var(--amber-300)]">{title}</h2>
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
  'min-h-[36px] rounded-lg border border-[var(--border-default)] bg-slate-950/70 px-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--amber-500)]';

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
    <label className="inline-flex min-h-[32px] items-center gap-2 text-sm text-[var(--text-primary)] cursor-pointer">
      <input
        type="checkbox"
        className="h-4 w-4 accent-[var(--amber-500)]"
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
      <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)] truncate">
        {label}
      </div>
      <div className="font-orbitron text-lg font-bold text-[var(--text-primary)] sh-tabular">
        {value}
      </div>
      {detail && (
        <div className="text-[11px] text-[var(--text-secondary)] sh-tabular">{detail}</div>
      )}
    </div>
  );
}

export interface Column<T> {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  align?: 'left' | 'right';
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
    <div className="overflow-x-auto">
      <table className="w-full text-xs sh-tabular">
        <thead>
          <tr className="text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
            {columns.map((c) => (
              <th
                key={c.key}
                className={`py-1.5 px-2 font-semibold ${c.align === 'right' ? 'text-right' : 'text-left'}`}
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
                  className={`py-1.5 px-2 ${c.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
